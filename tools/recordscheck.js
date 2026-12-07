'use strict';
/* Рекорды (ТЗ-17) и drag-цепочка стены (ТЗ-13 — суть: стена ставится
   непрерывной линией через tryPlace без конфликтов). main.js грузится целиком
   (с заглушками DOM), recordResults — чистая функция поверх G/Game/Records. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
const src=['js/core.js','js/sim.js','js/bot.js','js/render.js','js/ui.js','js/main.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;
setMapSize('medium');
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
Game.difficulty='normal';
//Records стартует с чистых данных (localStorage в vm нет — save/load no-op)

/* --- 1. Быстрая победа: первая — рекорд, более поздняя — нет, более ранняя — обновляет --- */
G.time=120; G.siege.wave=0; G.stats[0]={built:0,killed:0,lost:5,wallsBuilt:0};
let a1=recordResults(true,G.stats[0]);
r.push((a1.some(x=>/Самая быстрая/.test(x.label)&&x.isNew)?'PASS':'FAIL:'+JSON.stringify(a1))+'  1 first win sets fastWin');
G.time=200;
let a2=recordResults(true,G.stats[0]);
r.push((a2.some(x=>/Быстрая победа/.test(x.label)&&!x.isNew)&&Records.data.fastWin.normal===120?'PASS':'FAIL:'+JSON.stringify(a2)+' fw='+Records.data.fastWin.normal)+'  1b slower win keeps record');
G.time=90;
recordResults(true,G.stats[0]);
r.push((Records.data.fastWin.normal===90?'PASS':'FAIL:fw='+Records.data.fastWin.normal)+'  1c faster win updates');

/* --- 2. Сложности раздельны: easy-рекорд не портится нормальным --- */
Game.difficulty='easy'; G.time=300; G.stats[0].lost=5;
recordResults(true,G.stats[0]);
Game.difficulty='normal'; G.time=150; G.stats[0].lost=5;
recordResults(true,G.stats[0]);
r.push((Records.data.fastWin.easy===300 && Records.data.fastWin.normal===90?'PASS':'FAIL:'+JSON.stringify(Records.data.fastWin))+'  2 per-difficulty records');

/* --- 3. Победа без потерь --- */
G.difficulty='normal'; G.time=200; G.stats[0].lost=0;
let a3=recordResults(true,G.stats[0]);
r.push((a3.some(x=>/без потерь/.test(x.label)&&x.isNew)&&Records.data.flawless && Records.data.flawless.t===200?'PASS':'FAIL:'+JSON.stringify(a3))+'  3 flawless win recorded');
G.time=150; G.stats[0].lost=3;
recordResults(true,G.stats[0]);
r.push((Records.data.flawless.t===200?'PASS':'FAIL:f='+JSON.stringify(Records.data.flawless))+'  3b losses don\\'t touch flawless');

/* --- 4. Волны: рекорд переживания; поражение тоже считает волны, но не fastWin --- */
G.siege.wave=3; G.stats[0].lost=4;
let a4=recordResults(false,G.stats[0]);
r.push((Records.data.waves===3 && a4.some(x=>/новый рекорд/.test(x.label))?'PASS':'FAIL:'+JSON.stringify(a4)+' w='+Records.data.waves)+'  4 loss records waves survived');
const fwBefore=JSON.stringify(Records.data.fastWin);
G.siege.wave=1;
recordResults(false,G.stats[0]);
r.push((JSON.stringify(Records.data.fastWin)===fwBefore && Records.data.waves===3?'PASS':'FAIL')+'  4b loss never touches fastWin, lower wave ignored');

/* --- 5. Drag-стена: цепочка из 7 секций линией ставится без конфликтов --- */
{ const flat=(cx,cy)=>{ for(let dx=-2;dx<=9;dx++)for(let dy=-2;dy<=2;dy++){ const i=(cy+dy)*MAP+(cx+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;} } };
  flat(20,20);
  G.players[0].res={w:9999,s:9999,i:9999,f:9999};
  // рабочие вдоль линии протяжки (правило: стройка ≤3 клеток от крестьянина)
  addUnit(0,'peasant',21,21,G.keep0);
  addUnit(0,'peasant',26,21,G.keep0);
  let placed=0, fail=-1;
  for(let k=0;k<7;k++){ const b=tryPlace(0,'wall',20+k,20); if(b)placed++; else { fail=k; break; } }
  r.push((placed===7?'PASS':'FAIL:placed='+placed+' at '+fail)+'  5 wall chain 7 tiles drag-able');
  // повторная попытка на занятый тайл — null (drag не должен «накладывать» стены)
  r.push((tryPlace(0,'wall',21,20)===null?'PASS':'FAIL:stacked')+'  5b occupied tile refused');
  // дальше 3 клеток от любого крестьянина — строить нельзя
  r.push((tryPlace(0,'wall',29,18)===null?'PASS':'FAIL:far-built')+'  5c beyond 3 tiles of any peasant -> refused');
}
/* --- 6. Правило «стройка ≤3 клеток от крестьянина» --- */
{ const cx=15, cy=38;   // чистый угол: в границах MAP=52, подальше от обеих баз
  const flat=()=>{ for(let dx=-2;dx<=9;dx++)for(let dy=-2;dy<=2;dy++){ const i=(cy+dy)*MAP+(cx+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;G.buildingAt[i]=0;} } };
  flat();
  G.players[0].res={w:9999,s:9999,i:9999,f:9999};
  addUnit(0,'peasant',cx,cy,G.keep0);
  // в пределах 3 (по ближайшей клетке фундамента) — можно
  r.push((tryPlace(0,'wall',cx+2,cy+1)!==null?'PASS':'FAIL:near refused')+'  6 site within 3 tiles -> allowed');
  // ровно грань: dx=2,dy=2 → 2.83 — можно
  r.push((tryPlace(0,'wall',cx+2,cy+2)!==null?'PASS':'FAIL:diag refused')+'  6b diagonal edge allowed');
  // дальше 3 — нельзя (dx=5)
  r.push((tryPlace(0,'wall',cx+5,cy)===null?'PASS':'FAIL:far allowed')+'  6c beyond 3 tiles -> refused');
  // чужой крестьянин НЕ считается: свой далеко (6), враг рядом — всё равно отказ
  addUnit(1,'peasant',cx+6,cy,null);
  r.push((tryPlace(0,'wall',cx+6,cy)===null?'PASS':'FAIL:enemy worker counted')+'  6d enemy peasant does not count');
  // а свой рабочий рядом — можно (тот же тайл, теперь есть свой в радиусе)
  addUnit(0,'peasant',cx+7,cy,G.keep0);
  r.push((tryPlace(0,'wall',cx+6,cy)!==null?'PASS':'FAIL:own worker ignored')+'  6e own peasant in range -> allowed');
}
console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
