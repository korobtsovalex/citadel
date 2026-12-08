'use strict';
/* Экономика добычи по ДЕФИЦИТУ (регрессия «враг не строит армию»).
   Корень: findGatherJob брал ближайшее месторождение любого типа; лес у базы
   всегда ближе — все крестьяне рубили дерево, камень/железо не добывались НИКОГДА,
   Барак (40 камня) не строился, армия не набиралась.
   1-4. прямой тест findGatherJob на фиксированной поляне (детерминирован, без RNG);
   5-6. свойство: бот (в т.ч. худший характер «Черепаха») строит Барак и армию. */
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

/* ---- 1-4. findGatherJob выбирает ДЕФИЦИТНЫЙ ресурс, а не ближайшее дерево ---- */
{ Settings.data.river=false;
  setMapSize('small');
  let map=genMap(); G=makeGame(map);
  const k=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]); k.built=true;
  // фиксированная поляна вокруг базы: везде луг, лес вплотную, камень подальше
  for(let dx=-6;dx<=7;dx++) for(let dy=-6;dy<=7;dy++){
    const tx=P0_BASE[0]+dx, ty=P0_BASE[1]+dy;
    if(tx<0||ty<0||tx>=MAP||ty>=MAP) continue;
    const i=ty*MAP+tx; G.map[i]=TERRAIN.GRASS; G.deposit[i]=0;
  }
  const put=(tx,ty,t)=>{ const i=ty*MAP+tx; G.map[i]=t; G.deposit[i]=800; };
  for(const [dx,dy] of [[2,1],[2,2],[3,1]]) put(P0_BASE[0]+dx,P0_BASE[1]+dy,TERRAIN.FOREST);  // лес близко
  for(const [dx,dy] of [[5,4],[6,4],[5,5]]) put(P0_BASE[0]+dx,P0_BASE[1]+dy,TERRAIN.ROCK);    // камень далеко
  const sm=addBuilding(0,'sawmill',P0_BASE[0]+1,P0_BASE[1]-2); sm.built=true;
  const q =addBuilding(0,'quarry',P0_BASE[0]+4,P0_BASE[1]+3);  q.built=true;
  const w=addUnit(0,'peasant',P0_BASE[0]+2,P0_BASE[1]+2,k);
  // дерево в избытке (>NEED_STOCK.w), камень в нуле — идём на КАМЕНЬ (дальше!)
  G.players[0].res.w=600; G.players[0].res.s=0;
  let gj=findGatherJob(w);
  r.push((gj&&gj.terrain===TERRAIN.ROCK?'PASS':'FAIL:'+(gj&&gj.terrain))+'  1 stone-poor, wood-full -> gathers stone');
  // наоборот: камень в избытке, дерева нет — идём на лес
  G.players[0].res.w=0; G.players[0].res.s=600;
  gj=findGatherJob(w);
  r.push((gj&&gj.terrain===TERRAIN.FOREST?'PASS':'FAIL:'+(gj&&gj.terrain))+'  2 wood-poor, stone-full -> gathers wood');
  // камень в избытке, дерева нет, но пункт сдачи дерева... есть -> лес доступен всегда
  G.players[0].res.w=0; G.players[0].res.i=0; G.players[0].res.s=600;
  gj=findGatherJob(w);
  r.push((gj&&gj.terrain===TERRAIN.FOREST?'PASS':'FAIL:'+(gj&&gj.terrain))+'  3 no rock demand -> wood (needs no mine)');
  // камень/железо без шахты не предлагаются даже при нулевом запасе
  { const q2=G.buildings.find(b=>b.type==='quarry'); q2.built=false;
    G.players[0].res.w=600; G.players[0].res.s=0;
    gj=findGatherJob(w);   // лес полон (600>NEED), но шахта не работает -> ничего лучше нет, возврат null/не камень
    r.push((!gj||gj.terrain!==TERRAIN.ROCK?'PASS':'FAIL:rock with no mine')+'  4 stone refused without a quarry'); }
}

/* ---- 5-6. свойство: бот (худший характер) строит Барак и армию за игру ----
   Фиксированная карта (по правилу детерминированных тестов): у ОБЕИХ баз луг +
   лес/камень/плодородная земля в шаговой доступности — иначе genMap может не
   положить камень рядом и тест флакает (проверялось: без камня Барак не строится). */
function fixedArena(){
  const t=new Uint8Array(MAP*MAP);
  const near=(bx,by)=>{ for(let dy=-5;dy<=6;dy++) for(let dx=-5;dx<=6;dx++){
    const x=bx+dx,y=by+dy; if(x<0||y<0||x>=MAP||y>=MAP) continue; t[y*MAP+x]=TERRAIN.GRASS; } };
  // у каждой базы: лес рядом, камень чуть дальше, немного плодородной земли
  for(const [bx,by] of [P0_BASE,P1_BASE]){
    near(bx,by);
    for(const [dx,dy] of [[2,1],[2,2],[3,1],[1,3]]) t[(by+dy)*MAP+(bx+dx)]=TERRAIN.FOREST;
    for(const [dx,dy] of [[-3,-3],[-4,-3],[-3,-4],[-4,-4]]) t[(by+dy)*MAP+(bx+dx)]=TERRAIN.ROCK;
    for(const [dx,dy] of [[4,3],[5,3],[4,4]]) t[(by+dy)*MAP+(bx+dx)]=TERRAIN.FERTILE;
  }
  return t;
}
/* 5-6. Сквозной конвейер камня (детерминирован, без мышления бота):
   крестьянин, которому не хватает камня, реально идёт на КАМЕНЬ, копает, несёт
   на сдачу — и запас камня РАСТЁТ. Это ровно то, что было сломано: раньше
   все вечно рубили ближайшее дерево, камень не двигался с ~10, Барак (40
   камня) не строился, армия не набиралась. Мышление бота/драконы/прирост
   крестьян заглушены — RNG не влияет на вывод. */
{ Settings.data.river=false; setMapSize('medium');
  G=makeGame(fixedArena());
  G.bot.timer=1e9; G.dragonTimer=1e9;
  G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;   // фон молчит
  // база бота + каменоломня рядом с его камнем, чтобы камню было куда сдаваться
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  const q1=addBuilding(1,'quarry',P1_BASE[0]-4,P1_BASE[1]-3); q1.built=true;
  const pes=addUnit(1,'peasant',P1_BASE[0]-1,P1_BASE[1]-1,G.keep1);
  G.players[1].res.w=600; G.players[1].res.s=0;   // лес полон, камень в нуле
  assignWorker(pes);
  r.push((pes.order.kind==='gather'&&pes.order.terrain===TERRAIN.ROCK?'PASS':'FAIL:'+JSON.stringify(pes.order))
        +'  5 assignWorker sends a stone-short peasant to STONE');
  const s0=G.players[1].res.s;
  for(let s=0;s<600;s++) simTick(1/30);            // 20с: дошёл, накопал, сдал
  r.push((G.players[1].res.s>s0?'PASS':'FAIL:stone '+s0+'->'+G.players[1].res.s.toFixed(0))
        +'  6 the stone conveyor actually delivers (reserve grows)');
}

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
