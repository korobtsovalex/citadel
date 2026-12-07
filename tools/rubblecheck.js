'use strict';
/* Проверка визуала разрушений (ТЗ-9, Ф-13): снос здания запускает ~1с анимацию
   смерти (G.dying — спрайт проседает), щебень оседает только в конце; осколки/пыль
   разлетаются и гаснут, проходимость возвращается сразу (визуал — чистая графика).
   После конца матча анимация доигрывается через dyingTick (в frame() main.js).
   Детерминирован: фон заглушён. */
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
r.push((G.rubble.length===0&&G.dying.length===0?'PASS':'FAIL:'+G.rubble.length+'/'+G.dying.length)+'  1 no rubble/dying before destruction');

destroyEntity(wall,1);
r.push((G.dying.length===1?'PASS':'FAIL:dying='+G.dying.length)+'  2 destruction starts dying snapshot');
r.push((G.dying[0].type==='wall'&&G.dying[0].tx===wx&&G.dying[0].ty===wy?'PASS':'FAIL:snap')+'  3 snapshot keeps type and tile');
r.push((G.rubble.length===0?'PASS':'FAIL:rubble='+G.rubble.length)+'  4 rubble is delayed during the collapse');
r.push((G.shards.length>=4?'PASS':'FAIL:shards='+G.shards.length)+'  5 shards fly out');
r.push((G.puffs.length>=1?'PASS':'FAIL:puffs='+G.puffs.length)+'  6 dust puffs spawn');
// проходимость вернулась немедленно (визуал не блокирует)
r.push((tilePassable(wx,wy,-1)?'PASS':'FAIL:tile blocked')+'  7 tile passable at once (visual only)');

// середина анимации: здание ещё «гибнет», щебня нет
for(let i=0;i<15;i++) simTick(1/30);   // 0.5с
r.push((G.dying.length===1&&G.dying[0].t>0.4?'PASS':'FAIL:t='+(G.dying[0]&&G.dying[0].t))+'  8 mid-collapse: still dying, animated');
r.push((G.rubble.length===0?'PASS':'FAIL:rubble='+G.rubble.length)+'  9 still no rubble at 0.5s');
// конец анимации: щебень оседает, снимок снимается
for(let i=0;i<18;i++) simTick(1/30);   // ещё 0.6с => > DIE_TIME
r.push((G.dying.length===0?'PASS':'FAIL:dying='+G.dying.length)+'  10 dying cleared after collapse');
r.push((G.rubble.length>=4?'PASS':'FAIL:rubble='+G.rubble.length)+'  11 rubble settles at the end');
// щебень — на тайлах снесённой стены (±1 тайл)
let near=true;
for(const rb of G.rubble){ const t=pxToTile(rb.x,rb.y-TH/2);
  if(Math.abs(Math.round(t.x)-wx)>1||Math.abs(Math.round(t.y)-wy)>1){ near=false; break; } }
r.push((near?'PASS':'FAIL:rubble offset')+'  12 rubble stays at the building site');

// частицы гаснут, щебень остаётся
for(let i=0;i<30*2;i++) simTick(1/30);
r.push((G.shards.length===0?'PASS':'FAIL:shards='+G.shards.length)+'  13 shards expired');
r.push((G.puffs.length===0?'PASS':'FAIL:puffs='+G.puffs.length)+'  14 puffs expired');
r.push((G.rubble.length>0?'PASS':'FAIL:rubble gone')+'  15 rubble persists (scars the field)');

// снос большого здания даёт больше щебня, чем снос стены
const tw=addBuilding(0,'tower',wx+3,wy,G.keep0); tw.built=true;
const nBefore=G.rubble.length;
destroyEntity(tw,1);
for(let i=0;i<33;i++) simTick(1/30);   // далаять анимацию до оседания
r.push((G.rubble.length>nBefore?'PASS':'FAIL:added='+G.rubble.length+' '+nBefore)+'  16 each destruction adds rubble');

// конец матча: simTick стоит, но dyingTick (как в frame()) доигрывает падение Донжона
G.over=false;
const keep=addBuilding(1,'keep',P1_BASE[0]+8,P1_BASE[1]+8); keep.built=true;
destroyEntity(keep,0);                 // G.over=true внутри destroyEntity
r.push((G.over===true&&G.dying.length>=1?'PASS':'FAIL:over='+G.over+' dying='+G.dying.length)+'  17 keep death -> over + dying');
const rbBefore=G.rubble.length;
for(let i=0;i<40;i++) dyingTick(1/30); // сырой шаг без simTick — как после финала
r.push((G.dying.length===0?'PASS':'FAIL:dying='+G.dying.length)+'  18 collapse finishes after game over');
r.push((G.rubble.length>rbBefore?'PASS':'FAIL:settled='+G.rubble.length+' '+rbBefore)+'  19 rubble settles post-match');
let st=0; for(const s of G.shards) if(s.t<0.2) st++;
r.push((st===0?'PASS':'FAIL:stuck='+st)+'  20 particles keep decaying after game over');

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
