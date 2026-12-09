'use strict';
/* Проверка: лес/горы непроходимы — юниты обходят; добыча работает с соседнего тайла */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
// Детерминированная поляна (правило deterministic-sim-tests): genMap + живые
// боты давали флаг «мечник не доходит» — бот p1 со временем строился в лесной
// полосе и перекрывал коридор. Плоский луг, фон заглушён, лес задан явно ниже.
let map=new Uint8Array(MAP*MAP); G=makeGame(map);   // средний MAP=52 по умолчанию
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
G.bot.timer=1e9; G.dragonTimer=1e9; G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
let r=[];
// полоса леса через всю середину: тайлы (26..28, 10..42) = FOREST с запасом
for(let ty=10;ty<=42;ty++) for(let tx=26;tx<=28;tx++){ G.map[ty*MAP+tx]=TERRAIN.FOREST; G.deposit[ty*MAP+tx]=150; }
// у целевого тайла (26,26) и у старта (20,26) гарантируем свободные тайлы (в случайной карте там горы/лес)
for(let tx=18;tx<=25;tx++){ G.map[26*MAP+tx]=TERRAIN.GRASS; G.buildingAt[26*MAP+tx]=0; }
for(const [dx,dy] of [[-1,0],[0,-1],[1,0],[0,1]]){ const tx=26+dx,ty=26+dy; G.map[ty*MAP+tx]=TERRAIN.GRASS; G.buildingAt[ty*MAP+tx]=0; }
// 1. прямой путь (20,26)→(34,26) не пересекает лес
const p=findPath(20,26,34,26,0);
let through=false;
if(p) for(const [x,y] of p){ for(let tx=26;tx<=28;tx++) if(x===tx&&y>=10&&y<=42) through=true; }
r.push((p&&!through?'PASS':'FAIL:'+(p?'crosses forest':'null'))+'  1 path walks AROUND forest wall');
// 2. цель внутри глухого леса — путь либо на соседний свободный, либо null (глухо)
const p2=findPath(20,26,27,26,0);
const okEnd=!p2 || !((p2[p2.length-1][0]>=26&&p2[p2.length-1][0]<=28));
r.push((okEnd?'PASS':'FAIL')+'  2 goal inside forest -> adjacent or null');
// 3. крестьянин реально доходит и добывает дерево (не входя в непроходимый лес)
const pes=addUnit(0,'peasant',20,26,G.keep0);
issueGather([pes],26,26);
let arrived=false, inForest=false;
for(let i=0;i<6000;i++){ simTick(1/30);
  if(pes.carry&&pes.carry.amt>0){arrived=true;break;}
  const t=pxToTile(pes.x,pes.y), tt=G.map[((Math.round(t.y))*MAP+Math.round(t.x))|0];
  if(tt===TERRAIN.FOREST||tt===TERRAIN.ROCK) inForest=true;
}
r.push((arrived&&!inForest?'PASS':'FAIL:arrived='+arrived+' inForest='+inForest)+'  3 peasant harvests forest from outside');
// 4. горы: камень непроходим
G.map[30*MAP+20]=TERRAIN.ROCK; G.deposit[30*MAP+20]=100;
r.push((!tilePassable(20,30,0)?'PASS':'FAIL')+'  4 rock impassable');
// 5. вырубили тайл до нуля — он стал лугом и проходим
const ti=26*MAP+26; // нет: лесной тайл цель была (26,26)
const tgt=(26)*MAP+26;
G.deposit[tgt]=0; G.map[tgt]=TERRAIN.GRASS;
r.push((tilePassable(26,26,0)?'PASS':'FAIL')+'  5 depleted tile becomes walkable grass');
// 6. выделенный отряд не застревает: мечник идёт сквозь лесную зону в обход и доходит
const sw=addUnit(0,'swordsman',20,15,G.keep0);
sw.order={kind:'move',tx:34,ty:15}; sw.path=null; sw.needsPath=true;
let reached=false;
for(let i=0;i<6000;i++){ simTick(1/30); const t=pxToTile(sw.x,sw.y); if(Math.abs(t.x-34)<1.6&&Math.abs(t.y-15)<1.6){reached=true;break;} }
r.push((reached?'PASS':'FAIL:at '+sw.x.toFixed(0)+','+sw.y.toFixed(0))+'  6 unit reaches goal around forest');
console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
