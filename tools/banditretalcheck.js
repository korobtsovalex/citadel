'use strict';
/* Проверка: разбойники отвечают тем, кто их атакует —
   в т.ч. когда уже сцепились с другим, и по выстрелам башни;
   анти-кайт 3с; после смерти обидчика — домой; лагерь не «уходит» с поста. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
setMapSize('medium');
let r=[];
const clean=()=>{ let map=genMap(); G=makeGame(map);
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  G.players[0].peasantTimer=99999; G.players[1].peasantTimer=99999;
  placeBanditCamp(); };
const guards=()=>G.bandits.guardIds.map(id=>G.unitsById[id]).filter(u=>u&&u.hp>0);

/* 1. разбойника в режиме guard бьют → он идёт на обидчика */
clean();
let g=guards()[0];
const gt=pxToTile(g.x,g.y);
const attacker=addUnit(0,'spearman',gt.x+1,gt.y,null);
applyHit('spearman',0,g,false,attacker);
r.push((g.order.kind==='attack'&&g.order.tid===attacker.id?'PASS':'FAIL:'+g.order.kind+'/'+g.order.tid+' want '+attacker.id)+'  1 guard retaliates at attacker');

/* 2. разбойник УЖЕ драчается с A, бьёт B → переключается на B */
clean();
g=guards()[0];
{ const t=pxToTile(g.x,g.y);
  var A=addUnit(0,'swordsman',t.x+0.6,t.y,null);
  var B=addUnit(0,'swordsman',t.x+2.5,t.y,null); }
g.order={kind:'attack', tid:A.id}; g.target=A;   // уже «сцепился»
applyHit('swordsman',0,g,false,B);               // ударил B
r.push((g.order.kind==='attack'&&g.order.tid===B.id?'PASS':'FAIL:t='+(g.target&&g.target.id)+' want '+B.id)+'  2 engaged bandit switches to new attacker');

/* 3. анти-кайт: сразу после смены ещё один удар C — в кулдаун 3с цель НЕ скачет */
const gt2=pxToTile(g.x,g.y);
const C2=addUnit(0,'archer',gt2.x+3,gt2.y,null);
applyHit('archer',0,g,true,C2);   // удар во время кулдауна смены
r.push((g.order.tid===B.id?'PASS':'FAIL:t='+g.order.tid)+'  3 anti-kite: 3s switch cooldown');
// после кулдауна — отвечает последнему обидчику
for(let i=0;i<30*3.2;i++){ g._swCd=Math.max(0,g._swCd-1/30); }
applyHit('archer',0,g,true,C2);
r.push((g.order.tid===C2.id?'PASS':'FAIL:t='+g.order.tid)+'  4 after cooldown answers attacker');

/* 4. выстрел башни (снаряд без юнита-стрелка, src=башня) → разбойники идут на башню */
clean();
g=guards().find(u=>u.type==='spearman')||guards()[0];
const tw=addBuilding(1,'tower',G.bandits.tx+4,G.bandits.ty,G.keep1); tw.built=true;
const ar=addUnit(1,'archer',G.bandits.tx+4,G.bandits.ty+1,tw); ar.garrisonB=tw.id;
// выстрел башни: как в buildingTick — src = сама башня
const bhp=g.hp;
applyHit('archer',1,g,true,tw);
r.push((g.hp<bhp?'PASS':'FAIL')+'  5a tower shot damages bandit');
r.push((g.order.kind==='attack'&&g.target===tw?'PASS':'FAIL:'+g.order.kind+' t='+(g.target&&g.target.type))+'  5b bandit retaliates at tower');

/* 5. обидчик погиб → разбойник возвращается к посту (guard) */
destroyEntity(tw,null);
for(let i=0;i<30*2;i++) banditCampTick(1/30);
r.push((g.order.kind==='guard'?'PASS':'FAIL:'+g.order.kind)+'  6 attacker dead -> back to post');

/* 5b. ЖИВОЙ прогон: ответ не должен «сбрасываться» на guard каждый кадр.
       Регрессия: drift считался пиксели-против-тайлов и охрана мгновенно
       убегала домой, никогда не дерясь. Ставим лучника в 7 тайлах, стреляем —
       охрана должна ДОГНАТЬ (в пределах 9 тайлов от поста), а не вернуться. */
clean();
G.bot.timer=1e9; G.dragonTimer=1e9;   // фон глушим: иначе ИИ-юниты отвлекают охрану
{ const g2=guards()[0], t=pxToTile(g2.x,g2.y);
  const a=addUnit(0,'archer',t.x+7,t.y,null);
  applyHit('archer',0,g2,true,a);
  const d0=Math.hypot(g2.x-a.x,g2.y-a.y);
  let closed=0;
  for(let i=0;i<30*14;i++){ simTick(1/30);
    if(a.hp<=0||g2.hp<=0) break;
    closed=Math.max(closed, d0-Math.hypot(g2.x-a.x,g2.y-a.y)); }
  // цель: охрана СОКРАЩАЕТ дистанцию минимум на 3 тайла (реально преследует,
  // а не «убегает домой» как при регрессии drift-пиксели-vs-тайлы). Полное
  // касание не требуется: лучник кайтит и/или убивает преследователя.
  r.push((closed>=3*TILEPX?'PASS':'FAIL:closed='+(closed/TILEPX).toFixed(1)+' ghp='+g2.hp.toFixed(0)+' ahp='+a.hp.toFixed(0))+'  6b live chase closes distance'); }

/* 5c. splash-урон без from (катапультный камень) — охрана отвечает
       ближайшему боевому юниту стрелявшего в 9 тайлах */
clean();
{ const g3=guards()[0], t=pxToTile(g3.x,g3.y);
  const thrower=addUnit(0,'catapult',t.x+2,t.y+2,null);
  applyHit('catapult',0,g3,true,undefined);
  r.push((g3.order.kind==='attack'&&g3.target===thrower?'PASS':'FAIL:'+g3.order.kind+' tgt='+(g3.target&&g3.target.type))+'  6c splash (no from) -> nearest attacker'); }

/* 6. без провокации у лагеря тихо: разбойники сидят на постах */
clean();
for(let i=0;i<30*10;i++) simTick(1/30);
r.push((guards().every(u=>u.order.kind==='guard')?'PASS':'FAIL:'+guards().map(u=>u.order.kind).join(','))+'  7 unprooked bandits stay on guard');

/* 7. награда за зачистку по-прежнему выдаётся */
clean();
for(const id of G.bandits.guardIds.slice()) destroyEntity(G.unitsById[id],0);
banditCampTick(1/30);
r.push((G.bandits.cleared?'PASS':'FAIL')+'  8 camp clear still works');

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
