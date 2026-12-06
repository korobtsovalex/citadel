'use strict';
/* Проверка: крестьянин сдаёт ношу в донжон с ТЫЛЬНОЙ стороны (от противника),
   обходя замок, а не разгружается вплотную с фронта. Детерминирован: фон
   (бот/дракон/найм) заглушён, поле фиксированное. */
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

/* СЦЕНАРИЙ 1: крестьянин с ношей стоит ПЕРЕД замком (со стороны противника,
   tx+3). Склад — донжон. Он обязан обойти замок и выгрузиться в тылу. */
const u=addUnit(0,'peasant',P0_BASE[0]+3,P0_BASE[1]+3,G.keep0);
u.carry={res:'w',amt:9};
u._store=G.keep0.id;
u.order={kind:'deliver'}; u.path=null; u.needsPath=true;

// 1. «дверь» лежит вне блокирующего кольца донжона — к ней возможен путь
const dd=keepDropDoor(G.keep0,0);
r.push((tilePassable(dd.tx,dd.ty,0)?'PASS':'FAIL:door '+dd.tx+','+dd.ty+' blocked')+'  1 rear drop door is reachable');

// 2. до первой разгрузки крестьянин НЕ разгружается на фронте: в момент сдачи он
//    должен быть в тыльном квадранте относительно центра 2x2
let delivered=false, dx=0,dy=0;
const w0=G.players[0].res.w;
for(let i=0;i<30*40;i++){ simTick(1/30);
  if(G.players[0].res.w>w0){ delivered=true; const t=pxToTile(u.x,u.y); dx=Math.round(t.x); dy=Math.round(t.y); break; } }
r.push((delivered?'PASS':'FAIL:not delivered (order='+u.order.kind+')')+'  2 wood eventually delivered');
if(delivered){
  const rx=dx-(G.keep0.tx+0.5), ry=dy-(G.keep0.ty+0.5);
  r.push((rx<=0&&ry<=0?'PASS':'FAIL:dumped at '+dx+','+dy+' rel '+rx+','+ry) + '  3 delivered from the REAR side (not the front)');
} else r.push('FAIL:skipped (no delivery)  3 rear-side check');

/* СЦЕНАРИЙ 3: крестьянин УЖЕ в тылу — сдаёт сразу, без лишнего кружения */
const u2=addUnit(0,'peasant',dd.tx,dd.ty,G.keep0);
u2.carry={res:'w',amt:9};
u2._store=G.keep0.id; u2.order={kind:'deliver'}; u2.path=null; u2.needsPath=true;
const w2=G.players[0].res.w;
let t2=0; for(;t2<30*10&&G.players[0].res.w<=w2;t2++) simTick(1/30);
r.push((G.players[0].res.w>w2?'PASS':'FAIL:rear peasant not delivering ('+(t2/30).toFixed(1)+'s)')+'  4 peasant at the rear door delivers promptly');

/* СЦЕНАРИЙ 5: донжон бота (P1, зеркальный угол) — дверь тоже вне кольца */
const dd1=keepDropDoor(G.keep1,1);
r.push((tilePassable(dd1.tx,dd1.ty,1)?'PASS':'FAIL:P1 door '+dd1.tx+','+dd1.ty) + '  5 bot keep drop door reachable (mirrored)');

// 6. обычная лесопилка (не донжон) — сдача как раньше, по близости к зданию
const saw=addBuilding(0,'sawmill',P0_BASE[0]+5,P0_BASE[1]+6,G.keep0); saw.built=true;
const u3=addUnit(0,'peasant',P0_BASE[0]+6,P0_BASE[1]+7,G.keep0);
u3.carry={res:'w',amt:9}; u3._store=saw.id; u3.order={kind:'deliver'}; u3.path=null; u3.needsPath=true;
const w3=G.players[0].res.w; let t3=0;
for(;t3<30*20&&G.players[0].res.w<=w3;t3++) simTick(1/30);
r.push((G.players[0].res.w>w3?'PASS':'FAIL:sawmill delivery stuck')+'  6 non-keep delivery unaffected ('+(t3/30).toFixed(1)+'s)');

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
