'use strict';
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const fs=require('fs'),vm=require('vm');
let src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n');
const harness=`
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
for(let i=0;i<5;i++) assignWorker(addUnit(1,'peasant',P1_BASE[0]+Math.random()*2,P1_BASE[1]+Math.random()*2,G.keep1));
botApplyDifficulty(process.argv[2]||'normal');
const p=G.players[1]; const dt=1/30;
// speed: give bot resources so it builds army fast
for(let step=0; step<30*300 && !G.over; step++){
  if(step%30===0){ p.res.w=200; p.res.f=300; p.res.s=200; } // infinite res for test
  simTick(dt);
  if(step%(30*20)===0 && armyCount(1)>0){
    const a=G.units.filter(u=>u.owner===1&&!UNIT[u.type].worker);
    const pos=a.slice(0,4).map(u=>{ const t=uTile(u); return u.order.kind+'@'+t.x.toFixed(0)+','+t.y.toFixed(0)+(u.target?' tgt'+(u.target.type||'keep')+(u.target.hp|0):''); });
    console.log('t='+Math.floor(G.time)+' st='+G.bot.state+' n='+a.length+' keepHP='+G.keep0.hp+' '+pos.join(' | '));
  }
}
console.log('over:'+G.over+' keep0HP:'+(G.keep0?G.keep0.hp:'GONE'));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e && e.stack); }
