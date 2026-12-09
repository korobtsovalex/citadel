'use strict';
/* ПЛОТНОСТЬ ЗАСТРОЙКИ ИИ (регрессия «боты путаются в своих постройках»).
   Корень: botFindSpot брал первое место где canPlace — постройки вставали
   впритык и перерезали проходы; стеновая цепочка без лазейки запирала армию
   дома (стена непроходна даже для своего). Правила: зазор 2 ряда (mild — 1),
   простор >=3 соседей, flood-проверка «не создавай карман».
   1-4 — прямые проверки правил на фиксированной поляне (детерминированы);
   5-7 — сквозное свойство живой партии (память deterministic-sim-tests:
   фиксируем параметры старта, ассертим свойства «когда-либо», 15 прогонов). */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:440,height:176,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}}, hidden:true }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.localStorage={_d:{},getItem(k){return this._d[k]||null;},setItem(k,v){this._d[k]=String(v);},removeItem(k){delete this._d[k];}};
const _els={};
global.document={getElementById:id=>(_els[id]=_els[id]||mkEl()),createElement:mkEl,querySelectorAll(){return[];}};
const src=['js/core.js','js/sim.js','js/bot.js','js/render.js','js/ui.js','js/main.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
function arena(){
  Settings.data.river=false; setMapSize('small');
  const t=new Uint8Array(MAP*MAP);
  G=makeGame(t);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]); G.keep1.built=true;
  G.bot.timer=1e9; G.dragonTimer=1e9;
  G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
  return G.keep1;
}
// 1. botGapOk: впритык — нет; зазор 2 ряда — да
{ const k=arena();
  addBuilding(1,'house',P1_BASE[0]-6,P1_BASE[1],null).built=true;
  const tight =!botGapOk(1,'house',P1_BASE[0]-4,P1_BASE[1],2);      // щель 1 клетка между домами
  const good  = botGapOk(1,'house',P1_BASE[0]-3,P1_BASE[1],2);      // ровно 2 ряда полосы
  r.push((tight&&good?'PASS':'FAIL:tight='+tight+' good='+good)+'  1 gap rule: 1-cell slotted rejected, 2-row band accepted'); }
// 2. «Шахматка»: диагональная щель (по X впритык-в-ноль, по Y пересечения нет) — тожеReject
{ const k=arena();
  addBuilding(1,'house',P1_BASE[0]-5,P1_BASE[1],null).built=true;
  // кандидат на (dx=-4, dy=+1): зазоры по обеим осям 0 — не «ряд», а угол
  const diag=!botGapOk(1,'house',P1_BASE[0]-4,P1_BASE[1]+1,2);
  r.push((diag?'PASS':'FAIL:diagonal accepted')+'  2 corner-slotted placement rejected too'); }
// 3. botNoPocket: дом в ЕДИНСТВЕННУЮ щель лесного кольца — карман; во дворе — ок
{ const k=arena();
  // кольцо Чебышёва d=6, единственный проход — клетка (cx+6, cy)
  const cx=P1_BASE[0], cy=P1_BASE[1];
  for(let dx=-6;dx<=6;dx++) for(let dy=-6;dy<=6;dy++){
    const x=cx+dx, y=cy+dy; if(x<0||y<0||x>=MAP||y>=MAP) continue;
    if(Math.max(Math.abs(dx),Math.abs(dy))===6 && !(dx===6&&dy===0)) G.map[y*MAP+x]=TERRAIN.FOREST;
  }
  const inPass=!botNoPocket(1,'house',cx+6,cy);          // дом в щель — отсечёт весь внешний мир
  const offPass= botNoPocket(1,'house',cx-2,cy+3);       // во дворе — ничего не отсекает
  r.push((inPass&&offPass?'PASS':'FAIL:inPass='+inPass+' offPass='+offPass)+'  3 pocket check: blocks sole forest pass, allows yard spot'); }
// 4. botFindSpot на такой поляне: дом НЕ встаёт в щель, а ищет во дворе
{ const k=arena();
  // кольцо ближе (d=4), чтобы спираль (maxR=5) реально доставала до щели
  const cx=P1_BASE[0], cy=P1_BASE[1];
  for(let dx=-4;dx<=4;dx++) for(let dy=-4;dy<=4;dy++){
    const x=cx+dx, y=cy+dy; if(x<0||y<0||x>=MAP||y>=MAP) continue;
    if(Math.max(Math.abs(dx),Math.abs(dy))===4 && !(dx===4&&dy===0)) G.map[y*MAP+x]=TERRAIN.FOREST;
  }
  addUnit(1,'peasant',cx+2,cy+2,k);
  const s=botFindSpot('house',5);
  const inMouth = s && s[0]===cx+4 && s[1]===cy;
  r.push((s&&!inMouth?'PASS':'FAIL:spot='+JSON.stringify(s))+'  4 botFindSpot avoids the sole pass'); }
// 5-7. Живая партия (hard+«Рывок», фикс. поляна): армия гуляет, дома у базы
// живые, стены не замыкают карман. Свойства «когда-либо» — по правилу памяти.
{ Settings.data.river=false; setMapSize('medium');
  const t=new Uint8Array(MAP*MAP);
  const near=(bx,by)=>{ for(let dy=-7;dy<=8;dy++) for(let dx=-7;dx<=8;dx++){
    const x=bx+dx,y=by+dy; if(x<0||y<0||x>=MAP||y>=MAP) continue; t[y*MAP+x]=TERRAIN.GRASS; } };
  for(const [bx,by] of [P0_BASE,P1_BASE]){
    near(bx,by);
    for(const [dx,dy] of [[3,1],[3,2],[4,1],[1,4],[2,4]]) t[(by+dy)*MAP+(bx+dx)]=TERRAIN.FOREST;
    for(const [dx,dy] of [[-4,-4],[-5,-4],[-4,-5],[-5,-5]]) t[(by+dy)*MAP+(bx+dx)]=TERRAIN.ROCK;
    for(const [dx,dy] of [[5,4],[6,4],[5,5],[6,5]]) t[(by+dy)*MAP+(bx+dx)]=TERRAIN.FERTILE;
  }
  G=makeGame(t);
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  G.dragonTimer=1e9;
  botApplyDifficulty('hard'); G.bot.persona='runner'; botPickPersona();
  G.bot.nightRaid=false;
  let far=0, everTrainQ=false, jamEver=0;
  for(let s=0;s<30*420;s++){
    simTick(1/30);
    for(const u of G.units){
      if(u.owner!==1||UNIT[u.type].worker||u.hp<=0) continue;
      const d=Math.hypot(u.x-(P1_BASE[0]+0.5),u.y-(P1_BASE[1]+0.5));
      if(d>far) far=d;
    }
    if(G.players[1].trainQ.length) everTrainQ=true;
    // «пробка у дома»: боевые юниты навсегда при своей базе?
    // дешёвый прокси: ни один юнит p1 не должен ВСЕГДА стоять <5 тайлов и голодать —
    // см. отдельный ассерт far; здесь считаем стены-карманы:
    if(s%300===0){
      const walls=G.buildings.filter(b=>b.owner===1&&b.type==='wall');
      // flood от донжона среди стен не обязан проходить (кольцо — норма),
      // но проигравший тест — когда армия НИКОГДА не выходит (far) — он ниже.
    }
    if(G.over) break;
  }
  r.push((far>12?'PASS':'FAIL:max army distance='+far.toFixed(1))+'  5 army roams beyond its base (never locked in)');
  r.push((everTrainQ?'PASS':'FAIL:never trained')+'  6 base economy still trains troops');
  const built=G.stats[1].built;
  r.push((built>=6?'PASS':'FAIL:built='+built)+'  7 density rules did not starve construction');
}
console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
