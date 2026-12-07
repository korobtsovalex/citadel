'use strict';
/* Ночной штурм «Рывка» (ТЗ-9): бот с nightRaid держит волну до ночи
   (nightFactor>=0.5), остальные личности штурмуют в любое время.
   Детерминированно: фон заглушён, G.time выставляется руками. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;
setMapSize('medium');
function fresh(){
  let map=genMap(); G=makeGame(map);
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  G.dragonTimer=1e9;
  G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
}
// армия готова к штурму: осадный построен, юнитов больше порога
function armBot(){
  botApplyDifficulty('normal');
  const sg=addBuilding(1,'siege',P1_BASE[0]-4,P1_BASE[1]-4,G.keep1); sg.built=true;
  for(let i=0;i<16;i++){ const u=addUnit(1,'swordsman',P1_BASE[0]-2,P1_BASE[1]-2,null); u.order={kind:'idle'}; }
  G.bot.recon={army:null,t:-999};
  G.bot.state='econ';
  G.siege.nextWave=0;
}

/* 1. «Рывок» (nightRaid): днём волна НЕ стартует, ночью — стартует */
fresh(); armBot();
G.bot.persona='runner'; botPickPersona();
r.push((G.bot.nightRaid===true?'PASS':'FAIL:no flag')+'  1 runner sets nightRaid');
{ // день: G.time так, чтобы nightFactor<0.5 (t%150 < 50)
  G.time=10;  G.bot.siegeFirst=0;
  r.push((nightFactor()<0.5?'PRE':'BAD-PREP day')+'  .   (prep: is day)');
  botSiegeTick(1);
  r.push((G.siege.phase==='none'?'PASS':'FAIL:'+G.siege.phase+' at day')+'  2 night-raid bot holds wave in daylight');
  // ночь: t%150=75 → nightFactor=1
  G.time=75;
  r.push((nightFactor()>=0.5?'PRE':'BAD-PREP night')+'  .   (prep: is night)');
  botSiegeTick(1);
  r.push((G.siege.phase==='rally'?'PASS':'FAIL:'+G.siege.phase+' at night')+'  3 night-raid bot strikes at night');
  r.push((G.siege.wave===1?'PASS':'FAIL:wave='+G.siege.wave)+'  4 wave counted once'); }

/* 5. «Жадина» (no nightRaid): штурмует и днём, не ждёт темноты */
fresh(); armBot();
G.bot.persona='hoarder'; botPickPersona();
r.push((G.bot.nightRaid===false?'PASS':'FAIL:hoarder flag')+'  5 hoarder has no nightRaid');
{ G.time=10; G.bot.siegeFirst=0;
  r.push((nightFactor()<0.5?'PRE':'BAD-PREP')+'  .   (prep: is day)');
  botSiegeTick(1);
  r.push((G.siege.phase==='rally'?'PASS':'FAIL:'+G.siege.phase+' at day')+'  6 non-nightRaid strikes in daylight'); }

/* 7. «Черепаха» — тоже без ночного ожидания (совместимость с прежним) */
fresh(); armBot();
G.bot.persona='turtler'; botPickPersona();
{ G.time=10; G.bot.siegeFirst=0;
  botSiegeTick(1);
  r.push((G.siege.phase==='rally'?'PASS':'FAIL:'+G.siege.phase)+'  7 turtler strikes any time'); }

/* 8. без persona (только botApplyDifficulty) — поведение как прежде: день не блокирует */
fresh(); armBot();   // persona не выставлена
{ G.time=10; G.bot.siegeFirst=0;
  botSiegeTick(1);
  r.push((G.siege.phase==='rally'?'PASS':'FAIL:'+G.siege.phase+' (no persona should be time-based)')+'  8 no-persona unaffected by night gate'); }

/* 9. ожидание ночи не «съедает» волну: армия не рассредоточена, готова в бою */
fresh(); armBot();
G.bot.persona='runner'; botPickPersona();
{ G.time=10; G.bot.siegeFirst=0;
  botSiegeTick(1);  // день — держит
  const ready=G.units.filter(u=>u.owner===1&&u.order.kind==='idle').length;
  G.time=75;
  botSiegeTick(1);  // ночь — пошёл
  const marching=G.units.filter(u=>u.owner===1&&(u.order.kind==='hold')).length;
  r.push((ready>=12?'PASS':'FAIL:ready='+ready)+'  9 army held together through the wait');
  r.push((marching>=1?'PASS':'FAIL:marching='+marching)+'  10 at night army issues rally orders'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
