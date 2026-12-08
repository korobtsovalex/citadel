'use strict';
/* Режим «ВЫЖИВАНИЕ: волны» — регрессия.
   Старт: донжон противника снят БЕЗ game-over, добыча закрыта (G.noGather),
   стартовый набор ровно SURV.START, фазы prep(180с)->wave->prep(60с),
   волна = бюджет 6+3.2·N юнитов у вражеской базы с amove к нашей;
   разгром -> круг+1, очки (формула), подачка ресурсов и отряда;
   еда бота полна (волна не голодает); финал -> «КРЕПОСТЬ ПАЛА», рекорд.
   Детерминирован: таймеры prep укорочены напрямую, состав волны проверяется
   по бюджету (внутри — Math.random намеренно). */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:440,height:176,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}}, hidden:true }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.localStorage={_d:{},getItem(k){return this._d[k]||null;},setItem(k,v){this._d[k]=String(v);},removeItem(k){delete this._d[k];}};
const _els={};
global.document={getElementById:id=>(_els[id]=_els[id]||mkEl()),createElement:mkEl,querySelectorAll(){return[];}};
const src=['js/core.js','js/sim.js','js/bot.js','js/render.js','js/ui.js','js/main.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;

startSurvival();
r.push((!G.over?'PASS':'FAIL:over at start')+'  1 bot keep removed WITHOUT triggering victory');
{ const S=G._surv;
  const flags=!G.keep1 && G.survMode && G.noGather && S && S.round===0 && S.phase==='prep'
        && Math.abs(S.timer-SURV.PREP_FIRST)<0.01 && SURV.PREP_FIRST===180;
  r.push((flags?'PASS':'FAIL:mode flags')+'  2 survival flags: no bot base, gather off, prep 180s'); }
{ const p=G.players[0];
  const ok=p.res.w===SURV.START.w&&p.res.s===SURV.START.s&&p.res.i===SURV.START.i&&p.res.f===SURV.START.f;
  const pes=G.units.filter(u=>u.owner===0&&u.type==='peasant').length;
  const fighters=G.units.filter(u=>u.owner===0&&!UNIT[u.type].worker).length;
  r.push((ok&&pes===3&&fighters===0?'PASS':'FAIL:res '+JSON.stringify(p.res)+' pes='+pes+' f='+fighters)+'  3 start kit exact (no free army)'); }
// добыча закрыта: экономические добытчики не ставятся (даже на идеальном
// рельефе при деньгах и крестьянине), военную стену — можно; крестьяне не gather
{ G.players[0].res={w:999,s:999,i:999,f:999};
  const i52=(P0_BASE[1]+2)*MAP+(P0_BASE[0]+5);
  G.map[i52]=TERRAIN.FERTILE; G.deposit[i52]=0; G.buildingAt[i52]=0;
  const farm=tryPlace(0,'farm',P0_BASE[0]+5,P0_BASE[1]+2);
  G.map[i52]=TERRAIN.GRASS; G.buildingAt[i52]=0;
  const wall=tryPlace(0,'wall',P0_BASE[0]+5,P0_BASE[1]+2);
  r.push((farm===null&&wall?'PASS':'FAIL:farm='+!!farm+' wall='+!!wall)+'  4 farm refused on perfect tile, wall allowed');
  const wu=addUnit(0,'peasant',P0_BASE[0]+3,P0_BASE[1]+3,G.keep0); assignWorker(wu);
  r.push((wu.order.kind!=='gather'?'PASS':'FAIL:'+wu.order.kind)+'  5 peasants never sent to gather in survival');
  if(wall) destroyEntity(wall,null); }
// prep -> wave: укорачиваем таймер, прокручиваем
{ Game.surv.timer=2;
  for(let s=0;s<30*3;s++){ simTick(1/30); survivalTick(1/30); }
  const S=G._surv;
  const wave=G.units.filter(u=>u.owner===1&&u.hp>0);
  const ids=new Set(S.waveIds);
  const amove=wave.filter(u=>u.order.kind==='amove').length;
  const n0=SURV.waveBudget(1);
  r.push((S.phase==='wave'&&ids.size===wave.length&&wave.length>=Math.floor(n0)&&amove===wave.length
          ?'PASS':'FAIL:phase='+S.phase+' n='+wave.length+'/'+n0+' amove='+amove)+'  6 wave 1 spawns (budget 6+) amoving to player');
  r.push((wave.every(u=>Math.hypot(u.x-tileToPx(P1_BASE[0],P1_BASE[1]).x,u.y-tileToPx(P1_BASE[0],P1_BASE[1]).y)<10*TILEPX)?'PASS':'FAIL:spawn far from bot base')+'  7 wave spawns at the enemy base');
  r.push((G.players[1].res.f>9000?'PASS':'FAIL:f='+G.players[1].res.f)+'  8 attacker food topped (no famine slowdown)'); }
// разгром волны -> круг+1, очки по формуле, подачка ресурсов и отряда
{ const S=G._surv;
  const p=G.players[0]; p.res.w=0; p.res.s=0; p.res.i=0; p.res.f=1000;
  const army0=G.units.filter(u=>u.owner===0&&!UNIT[u.type].worker).length;
  const lost0=G.stats[0].lost;
  for(const id of S.waveIds.slice()){ const u=G.unitsById[id]; if(u&&u.hp>0){ u.hp=0; destroyEntity(u,null); } }
  survivalTick(1/30);
  const dur=G.time-S.waveStart, lost=G.stats[0].lost-lost0;
  const expect=survivalRoundScore(1,lost,dur);
  const army1=G.units.filter(u=>u.owner===0&&!UNIT[u.type].worker).length;
  r.push((S.round===1&&S.score===expect&&S.phase==='prep'&&Math.abs(S.timer-SURV.PREP)<0.01
          ?'PASS':'FAIL:round='+S.round+' score='+S.score+'/'+expect+' phase='+S.phase+' t='+S.timer)+'  9 round cleared: score by formula, prep 60s');
  r.push((p.res.w>=SURV.grant(1).w-1&&p.res.s>=SURV.grant(1).s-1&&p.res.i>=SURV.grant(1).i-1
          ?'PASS':'FAIL:grant '+p.res.w+'/'+p.res.s+'/'+p.res.i)+'  10 resources granted after the round');
  r.push((army1>army0?'PASS':'FAIL:army '+army0+'->'+army1)+'  11 reinforcement squad arrives'); }
// формула очков: база 100·N, бонус потерь до 50, бонус скорости до 180
{ const a=survivalRoundScore(1,0,0), b=survivalRoundScore(1,8,120), c=survivalRoundScore(3,0,120);
  r.push((a===330&&b===100&&c===350?'PASS':'FAIL:'+a+'/'+b+'/'+c)+'  12 score formula: 100·N + ≤50 losses + ≤180 speed');
  r.push((SURV.waveBudget(4)>SURV.waveBudget(3)&&SURV.waveBudget(3)>SURV.waveBudget(2)?'PASS':'FAIL:escalation')+'  13 waves get strictly stronger');
  const comp=survivalWaveComp(9);
  r.push((comp.length>=1?'PASS':'FAIL:empty comp')+'  14 late composition exists ('+comp.length+' units)'); }
// бот-экономика мертва: за долгое время у него НЕТ построек
{ for(let s=0;s<30*90;s++){ simTick(1/30); survivalTick(1/30); }
  const bb=G.buildings.filter(b=>b.owner===1).length;
  r.push((bb===0?'PASS':'FAIL:bot buildings='+bb)+'  15 enemy never rebuilds an economy'); }
// финал: падение нашей Цитадели -> end-экран режима, рекорд записан
{ const S=G._surv;
  r.push((!G.over?'PASS':'FAIL:premature over')+'  16 still running after 90s of idle ticks');
  S.score=777;
  G.keep0.hp=1; destroyEntity(G.keep0,1);
  const win=G.over&&G.winner===1;
  onGameOver();
  const rec=JSON.parse(localStorage.getItem('castle.records')||'{}');
  const stats=document.getElementById('endStats').innerHTML;
  r.push((win?'PASS':'FAIL:over='+G.over+' winner='+G.winner)+'  17 keep falls -> defeat');
  r.push((rec.survival&&rec.survival.score===777?'PASS':'FAIL:rec='+JSON.stringify(rec.survival))+'  18 best score stored as record');
  r.push((String(stats).indexOf('кругов')>=0&&String(stats).indexOf('Очки')>=0?'PASS':'FAIL:stats='+String(stats).slice(0,60))+'  19 end screen shows rounds & score'); }
console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
