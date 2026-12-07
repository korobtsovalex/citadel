'use strict';
/* Мораль (ТЗ-6): боец <30% HP отходит к донжону и стоит там; повторный срыв
   только после восстановления >55%; осадные/драконы/нейтралы не паникуют.
   Детерминированно: фон заглушён, урон наносится вручную. */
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
G.keep1=addBuilding(1,'keep',P1_BASE[1]?P1_BASE[0]:P1_BASE[0],P1_BASE[1]);
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
const clear=(cx,cy)=>{ for(let dx=-3;dx<=6;dx++)for(let dy=-3;dy<=3;dy++){ const i=(cy+dy)*MAP+(cx+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;G.buildingAt[i]=0;} } };
clear(30,38);

/* 1. здоровый юнит не паникует: приказ атака сохраняется */
{ const u=addUnit(0,'spearman',34,38,G.keep0); u.order={kind:'stand'};
  for(let i=0;i<30;i++) unitTick(u,1/30);
  r.push(((u._panicT===undefined||u._panicT<=0)&&u.order.kind==='stand'?'PASS':'FAIL:'+u.order.kind)+'  1 healthy no panic'); }

/* 2. урон ниже 30% -> срыв: flee к знамени (донжону игрока) */
{ const u=addUnit(0,'swordsman',34,38,G.keep0); u.order={kind:'stand'};
  u.hp=u.maxHp*0.2;                 // 20% — за порогом
  unitTick(u,1/30);
  r.push((u._panicT>0?'PASS':'FAIL:no panicT')+'  2 low hp triggers panic');
  r.push((u.order.kind==='flee'?'PASS':'FAIL:'+u.order.kind)+'  3 order=flee while panicking');
  // знамя игрока — P0_BASE; юнит должен двигаться К нему (дистанция уменьшается)
  const kc=buildingCenter(G.keep0);
  const d0=Math.hypot(u.x-kc.x,u.y-kc.y);
  for(let i=0;i<30*8;i++) unitTick(u,1/30);
  const d1=Math.hypot(u.x-kc.x,u.y-kc.y);
  r.push((d1<d0-20?'PASS':'FAIL:d0='+d0.toFixed(0)+' d1='+d1.toFixed(0))+'  4 fleeing toward keep');
  // дошёл/выдохся -> стойка, не 'flee' навсегда
  r.push((u.order.kind!=='flee'?'PASS':'FAIL:still flee')+'  5 panic ends (stand/idle)'); }

/* 6. повторный срыв: пока <55% — НЕ паникует дважды; после лечения выше 55% — снова может */
{ const u=addUnit(0,'spearman',34,38,G.keep0); u.order={kind:'stand'};
  u.hp=u.maxHp*0.2; unitTick(u,1/30);
  r.push((u._panicked===true&&u._panicT>0?'PASS':'FAIL:first panic')+'  6 first panic flagged');
  // во время паники снова мало HP — нового срыва (таймера) не запускаем повторно
  u._panicT=0; u.order={kind:'stand'}; u.hp=u.maxHp*0.1; unitTick(u,1/30);
  r.push((u._panicT<=0?'PASS':'FAIL:re-panic while flagged')+'  7 no re-panic below recovery');
  // вылечили выше 55% — флаг снят; снова ниже 30% — новый срыв
  u.hp=u.maxHp*0.6; unitTick(u,1/30);
  r.push((u._panicked===false?'PASS':'FAIL:flag not cleared')+'  8 recovered clears flag');
  u.hp=u.maxHp*0.1; unitTick(u,1/30);
  r.push((u._panicT>0?'PASS':'FAIL:no second panic')+'  9 can panic again after recovery'); }

/* 10. осадное орудие стоит насмерть: 10% HP — без паники */
{ const u=addUnit(0,'ram',34,38,G.keep0); u.order={kind:'stand'}; u.hp=u.maxHp*0.1;
  for(let i=0;i<30;i++) unitTick(u,1/30);
  r.push((u._panicT===undefined||u._panicT<=0?'PASS':'FAIL:ram panicked')+'  10 siege stands to death'); }

/* 11. дракон (flying) не паникует: dragonTick свой путь */
{ const u=addUnit(0,'dragon',34,38,G.keep0); u.flying=true; u.order={kind:'idle'}; u.hp=u.maxHp*0.1;
  unitTick(u,1/30);
  r.push((u._panicT===undefined||u._panicT<=0?'PASS':'FAIL:dragon panicked')+'  11 dragon no panic'); }

/* 12. нейтральный разбойник (owner 2) не «флиит» — остаётся в guard-логике */
{ const u=addUnit(2,'spearman',34,38,null); u.order={kind:'stand'}; u.hp=u.maxHp*0.1;
  unitTick(u,1/30);
  r.push((u.order.kind!=='flee'?'PASS':'FAIL:bandit fled')+'  12 bandit does not flee'); }

/* 13. паника симметрична: юнит бота тоже отходит к своему донжону */
{ const u=addUnit(1,'spearman',34,38,G.keep1); u.order={kind:'stand'}; u.hp=u.maxHp*0.2;
  unitTick(u,1/30);
  r.push((u.order.kind==='flee'&&u._panicT>0?'PASS':'FAIL:bot panic '+u.order.kind)+'  13 bot unit panics too'); }

/* 14. после конца паники юнит снова дерётся (stand + рядом враг -> attack) */
{ const u=addUnit(0,'spearman',P0_BASE[0]+2,P0_BASE[1]+2,G.keep0); u.order={kind:'stand'};
  u.hp=u.maxHp*0.2; unitTick(u,1/30);       // срыв, но он уже у знамени -> стойка
  u._panicT=0; u.order={kind:'stand'};       // форсируем завершение
  const e=addUnit(1,'spearman',P0_BASE[0]+3,P0_BASE[1]+2,null);
  for(let i=0;i<30*4 && !G.over;i++) simTick(1/30);
  r.push((e.hp<UNIT.spearman.hp?'PASS':'FAIL:no fight after panic')+'  14 fights again after panic ends'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
