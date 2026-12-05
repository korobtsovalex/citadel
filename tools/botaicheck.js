'use strict';
/* Интеллект атаки бота: не ломятся толпой в одну точку —
   подавление огневых точек, таран к ближайшему зданию, охват кольцом,
   диверсия лучников в тыл при перевесе сил. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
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
  G.bot.state='attack'; G.bot.timer=1e9; };
const flat=(cx,cy)=>{ for(let dy=-12;dy<=12;dy++)for(let dx=-12;dx<=12;dx++){ const i=(cy+dy)*MAP+(cx+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;} } };
const kc=()=>{ const k=G.keep0; return {x:k.tx+(k.fp-1)/2,y:k.ty+(k.fp-1)/2}; };

/* 1. охват: 8 мечников — приказы разнесены, НЕ одна точка донжона */
clean(); flat(P0_BASE[0],P0_BASE[1]);
let musk=[]; for(let i=0;i<8;i++) musk.push(addUnit(1,'swordsman',P0_BASE[0]-6,P0_BASE[1]-6,null));
botAssignAttack(musk);
{ const pts=musk.map(u=>[u.order.tx,u.order.ty]);
  const uniq=new Set(pts.map(p=>p.join(',')));
  const c=kc(); const nearAll=pts.every(p=>Math.abs(p[0]-c.x)<=1&&Math.abs(p[1]-c.y)<=1);
  r.push((uniq.size>=6&&!nearAll?'PASS':'FAIL:uniq='+uniq.size+' nearAll='+nearAll)+'  1 siege ring: 8 swordsmen get >=6 distinct assault points'); }
{ const am=musk.filter(u=>u.order.kind==='amove').length;
  r.push((am===8?'PASS':'FAIL:amove='+am)+'  1b ring units use attack-move (self-target en route)'); }

/* 2. подавление: канонирская башня цела и строит — часть армии выделена на неё */
clean(); flat(P0_BASE[0],P0_BASE[1]);
const cn=addBuilding(0,'cannon',P0_BASE[0]+3,P0_BASE[1],null); cn.built=true;
musk=[]; for(let i=0;i<8;i++) musk.push(addUnit(1,'swordsman',P0_BASE[0]-6,P0_BASE[1]-6,null));
botAssignAttack(musk);
{ const onCn=musk.filter(u=>u.order.kind==='attack'&&u.order.tid===cn.id).length;
  r.push((onCn>=1&&onCn<=5?'PASS':'FAIL:onCannon='+onCn)+'  2 suppression: 1..5 of 8 assigned to cannon tower');
  const rest=musk.filter(u=>u.order.kind!=='attack'||u.order.tid!==cn.id);
  r.push((rest.length>=3?'PASS':'FAIL:rest='+rest.length)+'  2b rest of army still pushes the keep'); }

/* 2c. молчащая башня (без гарнизона) НЕ цель подавления */
clean(); flat(P0_BASE[0],P0_BASE[1]);
const tw=addBuilding(0,'tower',P0_BASE[0]+3,P0_BASE[1]+2,null); tw.built=true;
musk=[]; for(let i=0;i<6;i++) musk.push(addUnit(1,'swordsman',P0_BASE[0]-6,P0_BASE[1]-6,null));
botAssignAttack(musk);
{ const onTw=musk.filter(u=>u.order.kind==='attack'&&u.order.tid===tw.id).length;
  r.push((onTw===0?'PASS':'FAIL:onChange='+onTw)+'  2c empty tower (no garrison) is not a suppression target'); }

/* 3. таран — ближайшее здание, а не центр донжона */
clean(); flat(P0_BASE[0],P0_BASE[1]);
const wl=addBuilding(0,'wall',P0_BASE[0]-3,P0_BASE[1]-1,null); wl.built=true;
const rm=addUnit(1,'ram',P0_BASE[0]-6,P0_BASE[1]-6,null);
botAssignAttack([rm]);
r.push((rm.order.kind==='attack'&&rm.order.tid===wl.id?'PASS':'FAIL:'+rm.order.kind+' '+rm.order.tid)+'  3 ram breaches nearest building (wall), not keep');

/* 4. диверсия: перевес сил (army>=need+4) -> до 3 лучников идут в тыл к экономической */
clean(); flat(P0_BASE[0],P0_BASE[1]);
// экономическая постройка ДАЛЬНЕ всех от донжона — на другом краю половины игрока 0
const farFarm=addBuilding(0,'farm',P0_BASE[0]-9,P0_BASE[1]-9,null); farFarm.built=true;
G.bot.atkNeed=6;
let units=[];
// спавним у своей базы: до тыловой фермы далеко — диверсант не «уже на месте»
for(let i=0;i<5;i++) units.push(addUnit(1,'swordsman',P1_BASE[0],P1_BASE[1],null));
for(let i=0;i<6;i++) units.push(addUnit(1,'archer',P1_BASE[0],P1_BASE[1],null));
botAssignAttack(units);
{ const divers=units.filter(u=>u.type==='archer'&&u.order.kind==='amove'&&Math.hypot(u.order.tx-farFarm.tx,u.order.ty-farFarm.ty)<2).length;
  r.push((divers>=1&&divers<=3?'PASS':'FAIL:divers='+divers)+'  4 diversion: 1..3 archers to enemy rear at surplus'); }
{ // без перевеса (мало армии) диверсий нет
  clean(); flat(P0_BASE[0],P0_BASE[1]);
  const f2=addBuilding(0,'farm',P0_BASE[0]-9,P0_BASE[1]-9,null); f2.built=true;
  let u2=[]; for(let i=0;i<4;i++) u2.push(addUnit(1,'archer',P0_BASE[0]-4,P0_BASE[1]-4,null));
  botAssignAttack(u2);
  const dv2=u2.filter(u=>u.order.kind==='amove'&&Math.hypot(u.order.tx-(f2.tx),u.order.ty-(f2.ty))<2).length;
  r.push((dv2===0?'PASS':'FAIL:dv2='+dv2)+'  4b no diversion when army is below surplus'); }

/* 5. равномерность подавления: две cannon-башни — штурмующие делятся, а не в одну */
clean(); flat(P0_BASE[0],P0_BASE[1]);
const cA=addBuilding(0,'cannon',P0_BASE[0]+3,P0_BASE[1],null); cA.built=true;
const cB=addBuilding(0,'cannon',P0_BASE[0],P0_BASE[1]+3,null); cB.built=true;
musk=[]; for(let i=0;i<8;i++) musk.push(addUnit(1,'swordsman',P0_BASE[0]-6,P0_BASE[1]-6,null));
botAssignAttack(musk);
{ const a=musk.filter(u=>u.order.kind==='attack'&&u.order.tid===cA.id).length;
  const b=musk.filter(u=>u.order.kind==='attack'&&u.order.tid===cB.id).length;
  r.push((a>=1&&b>=1?'PASS':'FAIL:A='+a+' B='+b)+'  5 suppression spreads across both forts (A='+a+',B='+b+')'); }

/* 6. живая игра: state->attack, 10 юнитов не собираются в 1 тайл у донжона */
clean(); flat(P0_BASE[0],P0_BASE[1]);
G.bot.state='econ'; G.bot.timer=0; G.bot.atkNeed=6;
for(let i=0;i<10;i++) addUnit(1,'swordsman',P1_BASE[0],P1_BASE[1],null);
for(let i=0;i<30*120;i++){ simTick(1/30); if(G.bot.state==='attack') break; }
r.push((G.bot.state==='attack'?'PASS':'FAIL:state='+G.bot.state)+'  6 live: bot transitions to attack with army');
// дать дойти и распределиться
for(let i=0;i<30*90;i++) simTick(1/30);
{ const alive=G.units.filter(u=>u.owner===1&&u.type==='swordsman');
  let maxStack=0; const cell={};
  for(const u of alive){ const t=pxToTile(u.x,u.y); const k=Math.round(t.x)+','+Math.round(t.y); cell[k]=(cell[k]||0)+1; if(cell[k]>maxStack)maxStack=cell[k]; }
  const anyAtKeep=alive.some(u=>{const c=kc(); const t=pxToTile(u.x,u.y); return Math.hypot(t.x-c.x,t.y-c.y)<2.2;});
  r.push((alive.length>0&&maxStack<=5?'PASS':'FAIL:alive='+alive.length+' stack='+maxStack)+'  6b no single-tile pile of >=6 bodies (max stack '+maxStack+')'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
