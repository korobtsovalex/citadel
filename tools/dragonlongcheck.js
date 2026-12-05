'use strict';
/* Смоук: полный матч с РАННИМ налётом дракона (таймер сдвинут на 40с) —
   дракон спавнится в живой игре, летит, дышит, не ломает цикл/ботов;
   второй цикл события тоже стартует. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:{roar(){},click(){},place(){},boom(){},resume(){}},cam:{x:0,y:0,zoom:1},sel:[]};   // как в игре: со звуком
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
setMapSize('medium');
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
for(let i=0;i<5;i++) assignWorker(addUnit(0,'peasant',P0_BASE[0]+2.2,P0_BASE[1]+2.2,G.keep0));
for(let i=0;i<5;i++) assignWorker(addUnit(1,'peasant',P1_BASE[0]-1.2,P1_BASE[1]-1.2,G.keep1));
botApplyDifficulty('normal');
G.dragonTimer=40;   // первый налёт на 40-й секунде, дальше — по графику 480..720с
let spawned=0, breathed=false, warned=false; const seen=new Set();
for(let step=0; step<30*160 && !G.over; step++){
  simTick(1/30);
  if(G.dragonWarn.length&&!warned) warned=true;
  for(const u of G.units) if(u.type==='dragon'){ if(!seen.has(u.id)){seen.add(u.id); spawned++;} if(u.anim==='attack') breathed=true; }
}
let r=[];
r.push((warned?'PASS':'FAIL')+'  1 warning fired in live match');
r.push((spawned===2?'PASS':'FAIL:n='+spawned)+'  2 both dragons spawned live');
r.push((breathed?'PASS':'FAIL')+'  3 dragon breathed in live match');
r.push((G.dragonTimer>100?'PASS':'FAIL:t='+G.dragonTimer)+'  4 next-event timer rerolled');
r.push((G.over||G.time>=159?'PASS':'FAIL')+'  5 match loop healthy to the end');
console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
