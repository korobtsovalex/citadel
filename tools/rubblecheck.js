'use strict';
/* Проверка визуала разрушений (ТЗ-9): при сносе здания появляется щебень,
   осколки/пыль разлетаются и гаснут, при этом проходимость на месте сноса
   возвращается (визуал — чистая графика). Детерминирован: фон заглушён. */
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

// ставим свою стену иносим её
// рабочее присутствие: крестьянин рядом с кандидатом (правило: стройка ≤3 клеток)
function freeSpot(){
  for(let k=0;k<60;k++){ const x=P0_BASE[0]+3+k, y=P0_BASE[1]+1+(k%5);
    if(!tilePassable(x,y,0)) continue;
    if(tilePassable(x+1,y,0)) addUnit(0,'peasant',x+1,y,G.keep0);
    else if(tilePassable(x,y+1,0)) addUnit(0,'peasant',x,y+1,G.keep0);
    if(canPlace(0,'wall',x,y)) return [x,y]; }
  throw 'no spot';
}
const [wx,wy]=freeSpot();
const wall=addBuilding(0,'wall',wx,wy,G.keep0); wall.built=true;
r.push((G.rubble.length===0?'PASS':'FAIL:'+G.rubble.length)+'  1 no rubble before destruction');

destroyEntity(wall,1);
r.push((G.rubble.length>=4?'PASS':'FAIL:rubble='+G.rubble.length)+'  2 rubble spawned on destroy');
r.push((G.shards.length>=4?'PASS':'FAIL:shards='+G.shards.length)+'  3 shards fly out');
r.push((G.puffs.length>=4?'PASS':'FAIL:puffs='+G.puffs.length)+'  4 dust puffs spawn');
// щебень — на тайлах снесённой стены (±1 тайл)
let near=true;
for(const rb of G.rubble){ const t=pxToTile(rb.x,rb.y-TH/2);
  if(Math.abs(Math.round(t.x)-wx)>1||Math.abs(Math.round(t.y)-wy)>1){ near=false; break; } }
r.push((near?'PASS':'FAIL:rubble offset')+'  5 rubble stays at the building site');
// проходимость вернулась (визуал не блокирует)
r.push((tilePassable(wx,wy,-1)?'PASS':'FAIL:tile blocked')+'  6 tile passable again (visual only)');

// частицы гаснут, щебень остаётся
for(let i=0;i<30*3;i++) simTick(1/30);
r.push((G.shards.length===0?'PASS':'FAIL:shards='+G.shards.length)+'  7 shards expired');
r.push((G.puffs.length===0?'PASS':'FAIL:puffs='+G.puffs.length)+'  8 puffs expired');
r.push((G.rubble.length>0?'PASS':'FAIL:rubble gone')+'  9 rubble persists (scars the field)');

// снос большого здания даёт больше щебня, чем снос стены
const tw=addBuilding(0,'tower',wx+3,wy,G.keep0); tw.built=true;
const nBefore=G.rubble.length;
destroyEntity(tw,1);
r.push((G.rubble.length>nBefore?'PASS':'FAIL:added='+G.rubble.length+' '+nBefore)+'  10 each destruction adds rubble');

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
