'use strict';
/* Учебные миссии (Ф-10): конфигурация сценария, события-рейды, проверка целей,
   победа по списку, условие «пережито 4 волны», отсутствие миссии — no-op.
   Детерминированно: G собирается вручную, фон заглушён, DOM — заглушки с кэшем. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:440,height:176,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}}, hidden:true }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
const _els={};
global.document={getElementById:id=>(_els[id]=_els[id]||mkEl()),createElement:mkEl,querySelectorAll(){return[];}};
const src=['js/core.js','js/sim.js','js/bot.js','js/render.js','js/ui.js','js/main.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;
setMapSize('medium');
function freshG(){
  let map=genMap(); G=makeGame(map);
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  G.bot.timer=1e9; G.dragonTimer=1e9;
  G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
}

/* 1. Конфигурация drill: цели, волны бота=0, дракон выключен */
freshG();
{ const M=applyMissionConfig('drill');
  r.push((M && M.key==='drill' && M.goals.length===4 && M.over===false?'PASS':'FAIL:'+JSON.stringify(M&&M.key))+'  1 config: goals present');
  r.push((G.bot.maxWaves===0 && G.dragonTimer===1e9?'PASS':'FAIL:mw='+G.bot.maxWaves+' dt='+G.dragonTimer)+'  2 waves off, dragon off');
  r.push((Game.mission===M?'PASS':'FAIL:not set')+'  3 Game.mission bound'); }

/* 4. Цели build/army/kill: false -> действия -> true */
{ r.push((missionGoalDone('farm')===false?'PASS':'FAIL:farm early')+'  4 farm goal false initially');
  const f=addBuilding(0,'farm',P0_BASE[0]+6,P0_BASE[1]+6,G.keep0); f.built=true;
  r.push((missionGoalDone('farm')===true?'PASS':'FAIL:farm built')+'  5 farm goal true after build');
  addUnit(0,'swordsman',P0_BASE[0]+2,P0_BASE[1]+4,G.keep0);
  addUnit(0,'archer',P0_BASE[0]+3,P0_BASE[1]+4,G.keep0);
  r.push((missionGoalDone('army')===false?'PASS':'FAIL:army 2')+'  6 army goal false at 2');
  addUnit(0,'spearman',P0_BASE[0]+4,P0_BASE[1]+4,G.keep0);
  r.push((missionGoalDone('army')===true?'PASS':'FAIL:army 3')+'  7 army goal true at 3');
  G.stats[0].killed=3; r.push((missionGoalDone('kill')===false?'PASS':'FAIL:kill 3')+'  8 kill goal false at 3');
  G.stats[0].killed=4; r.push((missionGoalDone('kill')===true?'PASS':'FAIL:kill 4')+'  9 kill goal true at 4');
  const bar=addBuilding(0,'barracks',P0_BASE[0]+7,P0_BASE[1]+7,G.keep0); bar.built=true;   // 4-я цель drill
}

/* 10. missionTick: все цели выполнены -> G.over/winner=0, миссия закрыта */
{ const M=Game.mission;
  missionTick(2);   // один «проход» проверки целей (tickT>=1)
  r.push((G.over===true && G.winner===0 && M.over===true?'PASS':'FAIL:over='+G.over+' w='+G.winner+' m='+M.over)+'  10 all goals -> scenario win'); }

/* 11. Событие-рейд: по времени сценария у базы бота спавнятся лучники-разведчики */
freshG();
{ const M=applyMissionConfig('drill');
  const before=G.units.filter(u=>u.owner===1).length;
  G.time=45; missionTick(1);
  const raiders=G.units.filter(u=>u.owner===1&&u.type==='archer');
  r.push((raiders.length===4?'PASS':'FAIL:raiders='+raiders.length)+'  11 t=45 spawns 4 raiders');
  const amove=raiders.filter(u=>u.order.kind==='amove').length;
  r.push((amove===4?'PASS':'FAIL:amove='+amove)+'  12 raiders march attack-move');
  // событие не повторяется: ещё проход на том же времени — новых нет
  missionTick(1);
  r.push((G.units.filter(u=>u.owner===1&&u.type==='archer').length===4?'PASS':'FAIL:respawn')+'  13 event fires once'); }

/* 14. «survive»: волна 4 ещё в штурме — не готово; отбита (phase none) — готово */
freshG(); applyMissionConfig('hold');
{ r.push((missionGoalDone('survive')===false?'PASS':'FAIL:survive early')+'  14 survive false at 0 waves');
  G.siege.wave=4; G.siege.phase='assault';
  r.push((missionGoalDone('survive')===false?'PASS':'FAIL:survive mid')+'  15 survive false while 4th assaulting');
  G.siege.phase='none';
  r.push((missionGoalDone('survive')===true?'PASS':'FAIL:survive done')+'  16 survive true after repelled'); }

/* 17. Миссия camp: зачистка лагеря + кузница */
freshG(); placeBanditCamp(); applyMissionConfig('camp');
{ r.push((missionGoalDone('camp')===false?'PASS':'FAIL:camp early')+'  17 camp goal false with guards alive');
  for(const id of G.bandits.guardIds.slice()) destroyEntity(G.unitsById[id],0);
  banditCampTick(1/30);
  r.push((missionGoalDone('camp')===true?'PASS':'FAIL:camp cleared')+'  18 camp goal true after clearing');
  const fo=addBuilding(0,'forge',P0_BASE[0]+6,P0_BASE[1]+6,G.keep0); fo.built=true;
  const M=Game.mission; missionTick(2);
  r.push((G.over===true && M.done.camp && M.done.forge?'PASS':'FAIL:over='+G.over+' '+JSON.stringify(M.done))+'  19 both goals -> win'); }

/* 20. Без миссии missionTick — безопасный no-op */
freshG(); Game.mission=null;
{ missionTick(5);
  r.push((G.over===false?'PASS':'FAIL:no-mission over')+'  20 no mission -> tick no-op'); }

/* 21. Вызов «5 волн на сложном»: цель survive5, рекорд пишется только при полном прохождении */
freshG(); applyMissionConfig('holdHard');
{ r.push((MISSIONS.holdHard && MISSIONS.holdHard.diff==='hard' && MISSIONS.holdHard.record===true?'PASS':'FAIL:def')+'  21 holdHard is hard+record');
  r.push((G.bot.nightRaid===false?'PASS':'FAIL:nightgate on')+'  22 wave mission ignores night-gate');
  r.push((missionGoalDone('survive5')===false?'PASS':'FAIL:early')+'  23 survive5 false at 0 waves');
  G.siege.wave=4; G.siege.phase='none';
  r.push((missionGoalDone('survive5')===false?'PASS':'FAIL:4 waves')+'  24 survive5 still false at 4 waves');
  G.siege.wave=5; G.siege.phase='assault';
  r.push((missionGoalDone('survive5')===false?'PASS':'FAIL:still fighting')+'  25 survive5 false while 5th assaulting');
  G.siege.phase='none';
  const M=Game.mission; missionTick(2);
  r.push((G.over===true && G.winner===0 && M.over===true?'PASS':'FAIL:win over='+G.over+' m='+M.over)+'  26 all 5 waves repelled -> win');
  // рекорд: первая победа пишется, более поздняя — не перезаписывает лучшее
  const tWin=Math.floor(G.time);
  const a1=recordMissionTime(M, true);
  r.push((Records.data.holdHard===tWin && a1.some(x=>x.isNew)?'PASS':'FAIL:'+JSON.stringify(a1)+' v='+Records.data.holdHard)+'  27 first clear sets record');
  G.time=tWin+300;
  const a2=recordMissionTime(M, true);
  r.push((Records.data.holdHard===tWin && a2.some(x=>!x.isNew)?'PASS':'FAIL:overwrote v='+Records.data.holdHard)+'  28 slower clear keeps best');
  // поражение напоминает рекорд, но не пишет его
  G.winner=1;
  const a3=recordMissionTime(M, false);
  r.push((Records.data.holdHard===tWin && a3.some(x=>/Рекорд вызова/.test(x.label))?'PASS':'FAIL:loss rec')+'  29 loss shows record, does not write'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
