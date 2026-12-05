'use strict';
/* Проверка: Цитадель автоматически производит крестьян только до 10;
   дальше — ручное «Привлечь крестьянина» за еду (recruitPeasant),
   найм воина по-прежнему забирает крестьянина. */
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
  // расчистим окрестности базы — иначе случайный рельеф иногда блокирует спавн крестьян
  for(let dx=-3;dx<=6;dx++)for(let dy=-3;dy<=6;dy++){ const i=(P0_BASE[1]+dy)*MAP+(P0_BASE[0]+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;} }
  G.players[0].res={w:500,s:500,i:500,f:5000};
  G.players[0].popMax=50;   // жилья хватает — проверяем именно КАП 10, а не дома
  G.bot.timer=1e9;          // бот спит: тест экономики P0, а не матча
  for(let i=0;i<5;i++) addUnit(0,'peasant',P0_BASE[0]+3+i*0.6,P0_BASE[1]+3,G.keep0); };

/* 1. авто-прирост доходит до 10 и ОСТАНАВЛИВАЕТСЯ */
clean();
for(let i=0;i<30*400;i++) simTick(1/30);
r.push((peasantCount(0)===10?'PASS':'FAIL:n='+peasantCount(0))+'  1 auto-growth stops at 10');

/* 2. ниже 10 — идёт автоматически (без кнопки) */
clean();
const n0=peasantCount(0);
for(let i=0;i<30*60;i++) simTick(1/30);   // 60с = 4 тика прироста
r.push((peasantCount(0)>n0&&peasantCount(0)<=10?'PASS':'FAIL:'+n0+'->'+peasantCount(0))+'  2 below cap grows automatically');

/* 3. recruitPeasant: платно (еда), queued, спавнится крестьянин, никто не умирает */
clean();
// доведём до 10
for(let i=0;i<30*400;i++) simTick(1/30);
const before=peasantCount(0), f0=G.players[0].res.f;
const ok=recruitPeasant(0);
r.push((ok&&G.players[0].trainQ.length===1&&G.players[0].res.f<=f0-50?'PASS':'FAIL:ok='+ok+' f-'+(f0-G.players[0].res.f))+'  3 recruit queues for 50 food');
const souls0=G.units.length;
for(let i=0;i<30*12;i++) simTick(1/30);
r.push((peasantCount(0)===before+1?'PASS':'FAIL:'+before+'->'+peasantCount(0))+'  4 peasant arrives after 10s');
r.push((G.units.length>=souls0?'PASS':'FAIL')+'  5 recruiting does NOT consume a peasant');

/* 6. упирается в жильё: popMax мал — refuse */
G.players[0].popMax=peasantCount(0);   // все души уже заняты
r.push((!recruitPeasant(0)?'PASS':'FAIL')+'  6 no recruit without housing');
G.players[0].popMax=50;

/* 7. нет еды — refuse */
G.players[0].res.f=10;
r.push((!recruitPeasant(0)?'PASS':'FAIL')+'  7 no recruit without food');
G.players[0].res.f=5000;

/* 8. найм ВОИНА по-прежнему забирает крестьянина */
clean();
for(let i=0;i<30*400;i++) simTick(1/30);
const bar=addBuilding(0,'barracks',P0_BASE[0]+4,P0_BASE[1]+3,G.keep0); bar.built=true;
const pc=peasantCount(0);
trainStart(0,'spearman');
for(let i=0;i<30*10;i++) simTick(1/30);
const spear=G.units.find(u=>u.type==='spearman'&&u.owner===0);
r.push((spear&&peasantCount(0)<=pc?'PASS':'FAIL:pc='+peasantCount(0)+' was '+pc)+'  8 warrior hire consumes peasant');

/* 9. крестьянин из кнопки сразу идёт работать (idle->добыча/работа) */
clean();
for(let i=0;i<30*400;i++) simTick(1/30);
recruitPeasant(0);
for(let i=0;i<30*12;i++) simTick(1/30);
const fresh=G.units.filter(u=>u.type==='peasant'&&u.owner===0).sort((a,b)=>b.id-a.id)[0];
r.push((fresh&&fresh.order.kind!=='idle'?'PASS':'FAIL:o='+(fresh&&fresh.order.kind))+'  9 recruited peasant goes to work');

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
