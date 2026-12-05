'use strict';
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const fs=require('fs'),vm=require('vm');
let src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n');
// instrument consumption line
src=src.replace("p.res.f=Math.max(0, p.res.f - totalSouls(pid)*FOOD_PER_UNIT*dt);",
  "global.__cons=(global.__cons||0); if(pid===0)global.__cons+=totalSouls(pid)*FOOD_PER_UNIT*dt; p.res.f=Math.max(0, p.res.f - totalSouls(pid)*FOOD_PER_UNIT*dt);");
src=src.replace("function addResource(pid,res,amt){","global.__prod=(global.__prod||0); function addResource(pid,res,amt){ if(res==='food'&&pid===0)global.__prod+=amt;");
const harness=`
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
for(let i=0;i<5;i++) assignWorker(addUnit(0,'peasant',P0_BASE[0]+Math.random()*2,P0_BASE[1]+Math.random()*2,G.keep0));
botApplyDifficulty('normal'); G.bot.think=99999;
const p=G.players[0]; const dt=1/30;
global.__cons=0; global.__prod=0;
const f0=p.res.f;
for(let step=0; step<30*60; step++){ simTick(dt);
  if(countBuilt(0,'farm')<2 && step%30===0){ const k=G.keep0;
    for(let a=0;a<48;a++){ const x=Math.round(k.tx+1+Math.cos(a/48*6.283)*5), y=Math.round(k.ty+1+Math.sin(a/48*6.283)*5); if(canPlace(0,'farm',x,y)){ tryPlace(0,'farm',x,y); break; } } }
}
console.log('60s: foodDrop='+(f0-p.res.f).toFixed(1)+' production='+(global.__prod|0)+' consumption='+(global.__cons|0).toFixed(1)+' souls='+totalSouls(0));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e && e.stack); }
