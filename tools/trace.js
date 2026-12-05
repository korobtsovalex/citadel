'use strict';
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const fs=require('fs'),vm=require('vm');
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n');
const harness=`
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
// fertile tiles near base?
let fert=[]; for(let y=0;y<MAP;y++)for(let x=0;x<MAP;x++){ if(map[y*MAP+x]===TERRAIN.FERTILE){ const d=Math.hypot(x-P0_BASE[0],y-P0_BASE[1]); if(d<6) fert.push([x,y,Math.round(d)]);} }
console.log('fertile near P0 base:',fert.length, fert.slice(0,6));
for(let i=0;i<5;i++) assignWorker(addUnit(0,'peasant',P0_BASE[0]+Math.random()*2,P0_BASE[1]+Math.random()*2,G.keep0));
botApplyDifficulty('normal');
const p=G.players[0]; p.res.w=300;
// place farm on a fertile tile that canPlace accepts
let placed=null;
for(const [x,y] of fert){ if(canPlace(0,'farm',x,y)){ placed=tryPlace(0,'farm',x,y); if(placed){console.log('farm placed at',x,y); break;} } }
if(!placed){ console.log('!! could not place farm on fertile'); }
const dt=1/30;
const u0=G.units.find(u=>u.owner===0&&u.type==='peasant');
const f0=p.res.f, w0=p.res.w;
for(let step=0; step<30*40; step++){ simTick(dt);
  if(step%30===0 && step<25*30) console.log('t='+G.time.toFixed(0)+' w='+p.res.w.toFixed(1)+' f='+p.res.f.toFixed(1)+
   ' order='+u0.order.kind+' jobB='+u0.jobB+' carry='+JSON.stringify(u0.carry)+' path='+(u0.path?u0.path.length:'null')+
   ' bWorkers='+G.units.filter(u=>u.jobB!=null).length);
}
console.log('farm built:', !!G.buildings.find(b=>b.type==='farm'&&b.built));
console.log('food delta over 40s:', (p.res.f-f0).toFixed(0));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e && e.stack); }
