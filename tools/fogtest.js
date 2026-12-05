'use strict';
const vm=require('vm'), fs=require('fs');
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10}); }, set:()=>true}); }
const sandbox={ console, window:{addEventListener(){},innerWidth:1280,innerHeight:720},
  document:{getElementById(){return{classList:{add(){},remove(){},toggle(){}},style:{},getContext:mkCtx,appendChild(){},children:[],getBoundingClientRect(){return{left:0,top:0}}};},createElement(){return sandbox.document.getElementById();},querySelectorAll(){return[];}},
  Game:{sound:null,cam:{x:0,y:0,zoom:1},sel:[]} };
vm.createContext(sandbox);
vm.runInContext(src+`
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
for(let i=0;i<5;i++) assignWorker(addUnit(0,'peasant',P0_BASE[0]+Math.random()*2,P0_BASE[1]+Math.random()*2,G.keep0));
for(let i=0;i<5;i++) assignWorker(addUnit(1,'peasant',P1_BASE[0]+Math.random()*2,P1_BASE[1]+Math.random()*2,G.keep1));
botApplyDifficulty('normal'); computeFog(0); computeFog(1);
// player's own base should be visible; enemy base hidden
const ownVis=G.players[0].fogVisible[G.keep0.ty*MAP+G.keep0.tx];
const enemyVis=G.players[0].fogVisible[G.keep1.ty*MAP+G.keep1.tx];
const enemyExp=G.players[0].fogExplored[G.keep1.ty*MAP+G.keep1.tx];
console.log('own base visible (want 1):', ownVis);
console.log('enemy base visible (want 0):', enemyVis, 'explored (want 0):', enemyExp);
// send a scout to enemy base, then it should become visible
const sc=addUnit(0,'peasant',P0_BASE[0],P0_BASE[1],G.keep0);
issueMove([sc], P1_BASE[0], P1_BASE[1]);
for(let s=0;s<30*300;s++) simTick(1/30);
const visAfter=G.players[0].fogVisible[G.keep1.ty*MAP+G.keep1.tx];
const expAfter=G.players[0].fogExplored[G.keep1.ty*MAP+G.keep1.tx];
console.log('after scout reaches: visible:',visAfter,'explored:',expAfter,'scoutTile=',uTile(sc).x.toFixed(0)+','+uTile(sc).y.toFixed(0));
// stability: count total objects created
console.log('units alive:',G.units.length,'buildings:',G.buildings.length,'errors: none thrown');
`, sandbox, {filename:'fog.js'});
