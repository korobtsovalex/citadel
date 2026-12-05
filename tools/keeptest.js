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
botApplyDifficulty('easy'); G.bot.think=999; // freeze bot thinking
// single spearman right next to enemy keep, no defenders
const u=addUnit(0,'spearman',P1_BASE[0]+3,P1_BASE[1]+3);
issueAttackUnits([u],G.keep1);
const dt=1/30;
for(let step=0; step<30*40 && u.hp>0 && G.keep1; step++){
  simTick(dt);
  if(step%30===0){
    const c=buildingCenter(G.keep1);
    console.log('t='+G.time.toFixed(0)+' keepHP='+G.keep1.hp+' uOrder='+u.order.kind+' uHP='+(u.hp|0)+
      ' dist='+Math.hypot(u.x-c.x,u.y-c.y).toFixed(0)+' path='+(u.path?u.path.length:'n')+' atkCd='+u.atkCd.toFixed(2)+
      ' facing='+u.facing);
  }
}
console.log('keepHP final:',G.keep1?G.keep1.hp:'DESTROYED');
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e && e.stack); }
