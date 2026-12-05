'use strict';
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0, height:0, innerHTML:'', textContent:'', children:[], childElementCount:0, dataset:{}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window = { addEventListener(){}, innerWidth:1280, innerHeight:720 };
global.document = { getElementById:mkEl, createElement:mkEl, querySelectorAll(){return [];} };
global.Game={sound:null, cam:{x:0,y:0,zoom:1}, sel:[]};
const fs=require('fs'), vm=require('vm');
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n');
const harness=`
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
for(let i=0;i<5;i++) assignWorker(addUnit(0,'peasant',P0_BASE[0]+Math.random()*2,P0_BASE[1]+Math.random()*2,G.keep0));
for(let i=0;i<5;i++) assignWorker(addUnit(1,'peasant',P1_BASE[0]+Math.random()*2,P1_BASE[1]+Math.random()*2,G.keep1));
botApplyDifficulty('normal'); computeFog(0);computeFog(1);
const plan=[[3,'farm'],[8,'sawmill'],[16,'barracks'],[30,'sawmill'],[45,'house'],[60,'quarry'],[75,'ironsite'],[95,'farm']];
let planIdx=0, err=0; const dt=1/30;
function tryBuild(pid,type,cx,cy){ for(let r=1;r<=12;r++) for(let a=0;a<32;a++){ const x=Math.round(cx+Math.cos(a/32*6.283)*r), y=Math.round(cy+Math.sin(a/32*6.283)*r); const b=tryPlace(pid,type,x,y); if(b)return b; } return null; }
try{
  for(let step=0; step<60*7*30; step++){
    simTick(dt); const t=G.time;
    while(planIdx<plan.length && t>=plan[planIdx][0]){ tryBuild(0,plan[planIdx][1],P0_BASE[0]+1,P0_BASE[1]+1); planIdx++; }
    if(t>20 && Math.floor(t)%8===0 && G.players[0].trainQ.length<2){ trainStart(0,'spearman'); trainStart(0,'archer'); trainStart(0,'swordsman'); }
    if(t>150 && step%900===0){ const army=G.units.filter(u=>u.owner===0&&!UNIT[u.type].worker); if(army.length>=3){ const ek=G.keep1; issueMove(army, ek.tx+3, ek.ty+3, true);} }
    if(step%(60*30)===0)
      console.log('t='+Math.floor(t)+'s P0[w'+(G.players[0].res.w|0)+' f'+(G.players[0].res.f|0)+' pop'+totalSouls(0)+'/'+G.players[0].popMax+' ar'+armyCount(0)+' B'+G.buildings.filter(b=>b.owner===0).length+'] P1[f'+(G.players[1].res.f|0)+' pop'+totalSouls(1)+'/'+G.players[1].popMax+' ar'+armyCount(1)+' B'+G.buildings.filter(b=>b.owner===1).length+' st='+G.bot.state+'] u'+G.units.length+' '+(G.over?'OVER '+G.winner:''));
  }
}catch(e){ err++; console.error('ERROR at t='+G.time, e && e.stack); }
console.log('done err:'+err+' over:'+G.over+' winner:'+G.winner);
console.log('B1:',G.buildings.filter(b=>b.owner===1).map(b=>b.type).join(','));
console.log('B0:',G.buildings.filter(b=>b.owner===0).map(b=>b.type).join(','));
console.log('army0:'+armyCount(0)+' army1:'+armyCount(1));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e && e.stack); }
