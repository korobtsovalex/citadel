'use strict';
/* Кузница-здание (Ф-2): боевые улучшения закрыты, пока Кузница не построена;
   открыты после; applyUpgrade не даёт купить в обход UI. Фон заглушён. */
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
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
G.players[0].res={w:9999,s:9999,i:9999,f:9999};

/* 1. Без Кузницы: forgeReady=false, upgradeInfo ок=false+needForge, applyUpgrade=false */
r.push((forgeReady(0)===false?'PASS':'FAIL:ready')+'  1 no forge -> not ready');
{ const inf=upgradeInfo(0,'blade');
  r.push((inf.ok===false && inf.needForge===true?'PASS':'FAIL:'+JSON.stringify(inf))+'  2 blade gated (needForge)'); }
r.push((applyUpgrade(0,'blade')===false?'PASS':'FAIL:bought')+'  3 applyUpgrade refused without forge');
const lv4=(G.up[0]||{}).blade||0;
r.push((lv4===0?'PASS':'FAIL:up set')+'  4 upgrade level untouched');

/* 2. Строим Кузницу (ещё не достроенную -> built=false) — всё ещё закрыто */
{ const f=addBuilding(0,'forge',P0_BASE[0]+4,P0_BASE[1]+4,G.keep0);
  r.push((forgeReady(0)===false?'PASS':'FAIL:unbuilt ready')+'  5 unbuilt forge does not unlock');
  f.built=true;
  r.push((forgeReady(0)===true?'PASS':'FAIL:built not ready')+'  6 built forge unlocks'); }

/* 3. После постройки: blade ок, покупка проходит, уровень растёт */
{ const inf=upgradeInfo(0,'blade');
  r.push((inf.ok===true && !inf.needForge?'PASS':'FAIL:'+JSON.stringify(inf))+'  7 blade available after forge');
  const iBefore=G.players[0].res.i;
  r.push((applyUpgrade(0,'blade')===true?'PASS':'FAIL:no buy')+'  8 buy succeeds');
  r.push((G.up[0].blade===1?'PASS':'FAIL:lv='+G.up[0].blade)+'  9 level -> 1');
  r.push((G.players[0].res.i<iBefore?'PASS':'FAIL:paid')+'  10 cost deducted'); }

/* 4. Кузница бота не влияет на игрока (гейт по pid) */
r.push((forgeReady(1)===false?'PASS':'FAIL:bot leak')+'  11 per-player gate');

/* 5. Второй уровень blade требует Кузницу повторно (гейт не «одноразовый») */
{ // снесём кузницу -> апгред снова закрыт (уровень не сбрасывается, но покупка — нет)
  const f=G.buildings.find(b=>b.type==='forge'); destroyEntity(f,null);
  r.push((forgeReady(0)===false?'PASS':'FAIL:still ready')+'  12 forge gone -> re-gated');
  r.push((applyUpgrade(0,'blade')===false?'PASS':'FAIL:bought again')+'  13 second level blocked without forge');
  r.push((G.up[0].blade===1?'PASS':'FAIL:lv changed')+'  14 existing level persists'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
