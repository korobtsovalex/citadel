'use strict';
/* Лагерь (Ф-7): раненые свои юниты лечатся рядом с лагерем быстрее пассивного
   регена; в стороне — как раньше; голод останавливает; чужой лагерь не лечит.
   Фиксированная поляна, фон заглушён — детерминированно. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;
setMapSize('medium');
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
// чистая поляна вдали от баз
const CX=15, CY=38;
for(let dx=-2;dx<=12;dx++)for(let dy=-2;dy<=4;dy++){ const i=(CY+dy)*MAP+(CX+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;G.buildingAt[i]=0;} }

/* базовый реген: без лагеря 10с -> ~+1.0 HP */
{ const u=addUnit(0,'swordsman',CX,CY,G.keep0); u.hp=100; u.order={kind:'idle'};
  for(let i=0;i<30*10;i++) unitTick(u,1/30);
  const d=u.hp-100;
  r.push((d>0.8 && d<1.3?'PASS':'FAIL:passive='+d.toFixed(2))+'  1 passive regen unchanged (~+1/10s)'); }

/* лагерь рядом: за 10с сильно больше пассивного */
{ const camp=addBuilding(0,'camp',CX+1,CY,G.keep0); camp.built=true;
  const u=addUnit(0,'swordsman',CX,CY,G.keep0); u.hp=100; u.order={kind:'idle'};
  for(let i=0;i<30*10;i++) unitTick(u,1/30);
  const d=u.hp-100;
  r.push((d>=8?'PASS':'FAIL:camp regen='+d.toFixed(2))+'  2 camp heals fast (>=+8/10s)'); }

/* радиус: за CAMP_R+1 клетку — только пассивный */
{ const camp=G.buildings.find(b=>b.type==='camp');
  const u=addUnit(0,'swordsman',CX+1+Math.ceil(CAMP_R)+1,CY,G.keep0); u.hp=100; u.order={kind:'idle'};
  for(let i=0;i<30*10;i++) unitTick(u,1/30);
  const d=u.hp-100;
  r.push((d<2?'PASS':'FAIL:outside='+d.toFixed(2))+'  3 outside camp radius -> passive only'); }

/* строящийся лагерь НЕ лечит */
{ const c2=addBuilding(0,'camp',CX+8,CY,G.keep0);   // built=false
  const u=addUnit(0,'swordsman',CX+8,CY,G.keep0); u.hp=100; u.order={kind:'idle'};
  for(let i=0;i<30*10;i++) unitTick(u,1/30);
  r.push((u.hp-100<2?'PASS':'FAIL:unbuilt='+ (u.hp-100).toFixed(2))+'  4 unbuilt camp does not heal'); }

/* чужой лагерь своих врагов не лечит... и наших от чужого не растёт */
{ addBuilding(1,'camp',CX,CY+3,G.keep1).built=true;
  const u=addUnit(0,'swordsman',CX,CY+3,G.keep0); u.hp=100; u.order={kind:'idle'};
  for(let i=0;i<30*10;i++) unitTick(u,1/30);
  r.push((u.hp-100<2?'PASS':'FAIL:enemy camp='+ (u.hp-100).toFixed(2))+'  5 enemy camp does not heal ours'); }

/* голод: еду в ноль -> даже у лагеря реген стоит */
{ const u=addUnit(0,'swordsman',CX,CY,G.keep0); u.hp=100; u.order={kind:'idle'};
  G.players[0].res.f=0;
  for(let i=0;i<30*10;i++) unitTick(u,1/30);
  G.players[0].res.f=500;
  r.push((Math.abs(u.hp-100)<0.01?'PASS':'FAIL:famine grew '+ (u.hp-100).toFixed(2))+'  6 famine stops regen'); }

/* лечение до maxHp и не выше */
{ const u=addUnit(0,'swordsman',CX,CY,G.keep0); u.hp=u.maxHp-1; u.order={kind:'idle'};
  for(let i=0;i<30*20;i++) unitTick(u,1/30);
  r.push((Math.abs(u.hp-u.maxHp)<0.001?'PASS':'FAIL:hp='+u.hp+' max='+u.maxHp)+'  7 heals to max, no overflow'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
