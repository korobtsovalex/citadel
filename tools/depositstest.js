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
botApplyDifficulty('easy'); G.bot.think=99999; // solo player test
const p=G.players[0]; p.res.w=300; p.res.s=300; p.res.f=1000; p.res.i=100;
// place a sawmill adjacent to a forest tile
let saw=null, fTile=null;
for(let y=0;y<MAP&&!saw;y++) for(let x=0;x<MAP&&!saw;x++){
  if(map[y*MAP+x]===TERRAIN.FOREST){
    // free tile above the forest?
    for(let a=0;a<40;a++){ const nx=x+Math.round(Math.cos(a/40*6.283)), ny=y+Math.round(Math.sin(a/40*6.283));
      if(canPlace(0,'sawmill',nx,ny)){ saw=tryPlace(0,'sawmill',nx,ny); fTile=[x,y]; break; } }
  }
}
if(!saw){ console.log('FAIL: could not place sawmill'); }
else{
  console.log('sawmill at '+saw.tx+','+saw.ty+' forest tile '+fTile);
  for(const u of G.units) if(u.type==='peasant') assignWorker(u);
  console.log('workers assigned:', G.units.filter(u=>u.jobB===saw.id).length);
  const dt=1/30; const w0=p.res.w;
  let sawBefore=G.map[fTile[1]*MAP+fTile[0]];
  for(let step=0; step<30*1200; step++){ simTick(dt);
    if(step%(30*120)===0){
      console.log('t='+Math.floor(G.time)+' wood='+Math.round(p.res.w)+' forestDeposit='+Math.round(G.deposit[fTile[1]*MAP+fTile[0]])+
        ' tileType='+G.map[fTile[1]*MAP+fTile[0]]+' balance('+saw.type+')='+Math.round(depositBalance(saw))+
        ' sawExists='+!!G.buildingsById[saw.id]);
    }
  }
  console.log('FINAL sawExists:', !!G.buildingsById[saw.id], ' (want false after depletion)',' wood='+(p.res.w|0));
  // how much wood was gained?
  console.log('wood gained total: '+Math.round(p.res.w-w0));
}
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e && e.stack); }
