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
const dt=1/30;
let spawned=false, wave=0;
for(let step=0; step<30*420 && !G.over; step++){
  simTick(dt);
  // wave attacks with sieges every 60s
  if(G.time>10 && G.time-wave>=55){
    wave=G.time;
    const r=P1_BASE[0]-6;
    addUnit(0,'ram',r,P1_BASE[1]); addUnit(0,'catapult',r-1,P1_BASE[1]+1);
    for(let i=0;i<4;i++) addUnit(0,'spearman',r+1,P1_BASE[1]+2+i);
    addUnit(0,'archer',r-2,P1_BASE[1]+2);
    const army=G.units.filter(u=>u.owner===0&&!UNIT[u.type].worker);
    issueMove(army, P1_BASE[0]+0.5, P1_BASE[1]+0.5, true);
  }
  if(step%(30*45)===0 && G.time>10){
    const keepHp=G.keep1?G.keep1.hp:'X';
    console.log('t='+Math.floor(G.time)+' keepHP='+keepHp+' wallsHP='+G.buildings.filter(b=>b.owner===1&&b.type==='wall').map(b=>b.hp|0).join('/')+' B1='+G.buildings.filter(b=>b.owner===1).length+' p0army='+armyCount(0)+' p1army='+armyCount(1)+' '+(G.over?'*** OVER '+G.winner:''));
  }
}
console.log('FINAL over:'+G.over+' winner:'+G.winner);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e && e.stack); }
