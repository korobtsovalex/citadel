'use strict';
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const fs=require('fs'),vm=require('vm');
let src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n');
src=src.replace("function addResource(pid,res,amt){ const p=G.players[pid]; const m=p.gatherMult||1; p.res[res]=Math.min(storageCap(pid), p.res[res]+amt*m); }",
  "function addResource(pid,res,amt){ const p=G.players[pid]; const m=p.gatherMult||1; const before=p.res[res]; p.res[res]=Math.min(storageCap(pid), p.res[res]+amt*m); if(pid===0&&res==='food') console.log('addRes before='+before.toFixed(1)+' amt='+amt+' m='+m+' cap='+storageCap(pid)+' => '+p.res[res].toFixed(1)); }");
const harness=`
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
console.log('storageCap(0)=',storageCap(0));
const p0=addUnit(0,'peasant',P0_BASE[0]+0.5,P0_BASE[1]+0.5,G.keep0);
botApplyDifficulty('normal'); G.bot.think=99999;
const p=G.players[0]; const dt=1/30;
let farm=null;
for(let r=1;r<=8&&!farm;r++) for(let a=0;a<40;a++){ const x=Math.round(P0_BASE[0]+Math.cos(a/40*6.283)*r), y=Math.round(P0_BASE[1]+Math.sin(a/40*6.283)*r); if(canPlace(0,'farm',x,y)){ farm=tryPlace(0,'farm',x,y); break; } }
assignWorker(p0);
for(let step=0; step<30*60; step++) simTick(dt);
console.log('food end='+(p.res.f|0));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e && e.stack); }
