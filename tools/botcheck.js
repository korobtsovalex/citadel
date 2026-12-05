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
for(let i=0;i<5;i++) assignWorker(addUnit(0,'peasant',P0_BASE[0]+Math.random()*2,P0_BASE[1]+Math.random()*2,G.keep0));
for(let i=0;i<5;i++) assignWorker(addUnit(1,'peasant',P1_BASE[0]+Math.random()*2,P1_BASE[1]+Math.random()*2,G.keep1));
botApplyDifficulty('normal');
const p=G.players[1]; const dt=1/30;
for(let step=0; step<30*420 && !G.over; step++){ simTick(dt);
  if(step%(30*45)===0) console.log('t='+Math.floor(G.time)+' P1[w'+(p.res.w|0)+' f'+(p.res.f|0)+' pop'+totalSouls(1)+'/'+p.popMax+' ar'+armyCount(1)+' st='+G.bot.state+' q='+p.trainQ.length+'] P0keepHP='+(G.keep0?G.keep0.hp:'GONE')+' B1='+G.buildings.filter(b=>b.owner===1).length+' '+(G.over?'OVER '+G.winner:''));
}
console.log('FINAL:'+G.over+' winner:'+G.winner+' botArmy:'+armyCount(1)+' botB:'+G.buildings.filter(b=>b.owner===1).map(b=>b.type).join(','));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e && e.stack); }
