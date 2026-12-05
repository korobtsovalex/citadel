'use strict';
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10}); }, set:()=>true}); }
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
botApplyDifficulty('easy'); G.bot.think=99999;
const p=G.players[0]; p.res.w=300; p.res.s=300; p.res.f=1000; p.res.i=100;
// place sawmill right next to base where a forest exists nearby; else first forest
let saw=null;
outer:
for(let r=2;r<=6;r++) for(let a=0;a<48;a++){
  const x=Math.round(P0_BASE[0]+Math.cos(a/48*6.283)*r), y=Math.round(P0_BASE[1]+Math.sin(a/48*6.283)*r);
  if(canPlace(0,'sawmill',x,y)){ saw=tryPlace(0,'sawmill',x,y); break outer; }
}
if(!saw){ console.log('no spot near base; search whole map');
  outer2:
  for(let y=0;y<MAP;y++) for(let x=0;x<MAP;x++){
    if(map[y*MAP+x]===TERRAIN.FOREST){ for(let a=0;a<40;a++){ const nx=x+Math.round(Math.cos(a/40*6.283)), ny=y+Math.round(Math.sin(a/40*6.283));
      if(canPlace(0,'sawmill',nx,ny)){ saw=tryPlace(0,'sawmill',nx,ny); break outer2; } } }
  }
}
console.log('saw at',saw&&saw.tx,saw&&saw.ty,'dist to keep(tiles)=',Math.hypot(saw.tx-7,saw.ty-7).toFixed(1));
for(const u of G.units) if(u.type==='peasant') assignWorker(u);
const ws=G.units.filter(u=>u.jobB===saw.id);
console.log('workers', ws.map(u=>u.id));
const dt=1/30;
for(let step=0; step<30*400; step++){ simTick(dt);
  if(step%(30*30)===0){
    console.log('t='+Math.floor(G.time)+' wood='+Math.round(p.res.w)+' dep='+Math.round(G.deposit[(saw.ty-1)*MAP+saw.tx])+'/'+G.deposit.filter((d,i)=>G.map[i]===2&&d>0).length+
      ' tiles | '+ws.map(u=>{ const b=G.buildingsById[u.jobB]; return 'u'+u.id+':'+u.order.kind+'(job'+u.jobB+(b?'':'!')+');carry='+(u.carry?u.carry.amt:'-')+';path='+(u.path?u.path.length:'n'); }).join(' '));
  }
}
console.log('end: saw alive='+!!G.buildingsById[saw.id]+' wood='+(p.res.w|0));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e && e.stack); }
