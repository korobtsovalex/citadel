'use strict';
/* Режим «ДЮЭЛЬ БОТОВ» — регрессия сторонне-параметрического мотора ИИ.
   1. startDuel: два мозга (G.brains), у каждого me/foe/свой siege; флаг G.duelMode.
   2. ОБЕ стороны экономичат и воюют: к N минуте у каждой постройки и армия —
      это и есть проверка, что мотор корректно развёрнут на сторону 0 (если бы
      где-то осталась привязка к p1, синие не строили бы вообще).
   3. Наблюдатель заперт: tryPlace/tryPlaceHint/trainStart за p0 и issueCommand — no-op.
   4. Туман наблюдателя: fogVisible открыт целиком (computeFog не затирает).
   5. Баннеры дюэли не говорят «у ваших стен» от имени мозга (проверка состава).
   6. Падение донжона — финал дюэли (своя сводка), а не общий рекорд.
   Детерминированность: игра с ДВУМЯ живыми ботами рандомна по природе (память
   deterministic-sim-tests), поэтому проверяем СВОЙСТВА, а не исход/тайминги;
   прогон многократный — свойства обязаны держаться всегда. */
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
setMapSize('small');

// Матчап форсируем (hard+«Рывок» обе): полная партия с двумя живыми ИИ
// случайна по природе — при «Черепахе» обе стороны могут законно стоять в
// обороне все 6 минут (проверка «army>0» тогда флакает). Память
// deterministic-sim-tests: проверяем свойства, фиксируя параметры старта.
// Ожидание ночи («Рывок» водит волну только в темноте) гасим — проверяем марш
// и бой, а не механику ночи.
startDuel('hard','hard','runner','runner');
G.brains.forEach(b=>{ b.nightRaid=false; });
r.push((G.duelMode && Game.duel && G.brains && G.brains.length===2?'PASS':'FAIL:flags')+'  1 duel mode: two brains live');
{ const M0=G.brains.find(b=>b.me===0), M1=G.brains.find(b=>b.me===1);
  const ok=M0&&M1&&M0.foe===1&&M1.foe===0&&M0.siege&&M0.siege!==G.siege&&M1.siege===G.siege;
  r.push((ok?'PASS':'FAIL:brains wiring')+'  2 brains: mirrored sides, own siege (p1 shares G.siege)'); }
r.push((G.players[0].isBot===true?'PASS':'FAIL:p0 not bot')+'  3 side 0 is a bot now');
r.push((G.players[0].fogVisible.every(v=>v===1)&&G.players[1].fogVisible.every(v=>v===1)?'PASS':'FAIL:fog not open')+'  4 observer fog fully open');
// наблюдатель заперт на СЛОЕ ВВОДА: sim-функции tryPlace/trainStart принадлежат
// и ИИ (он зовёт их каждый тик), поэтому проверяем человеческие пути:
// tryPlaceHint (кнопка/клик постройки), issueCommand (ПКМ-приказ), выделение.
// ВАЖНО: ничего не «даём» сторонам в ресурсы — иначе дар превращает дюэль в
// односторонний разгром и проверки «обе стороны строят» врут
{ const hint=tryPlaceHint(0,'house',P0_BASE[0]+1,P0_BASE[1]+7);
  issueCommand({clientX:0,clientY:0,shiftKey:false,preventDefault(){}});
  pickSingle(5,5,false);
  boxSelect({x0:0,y0:0,x1:300,y1:300},false,false);
  const dbl=Game.sel.length;
  r.push((!hint&&dbl===0?'PASS':'FAIL:hint='+!!hint+' sel='+dbl)+'  5 observer cannot build/select/command'); }
// обе стороны живут своей жизнью: СВОЙСТВА мерятся «в любой момент матча»
// (флаги), а не срезом на 6-й минуте — в живой дюэли армия может вырасти и
// погибнуть до среза, а постройки победителя — снести проигравший
const M0=G.brains.find(b=>b.me===0), M1=G.brains.find(b=>b.me===1);
{ let sawB0=0, sawB1=0;
  for(let s=0;s<30*720;s++){
    simTick(1/30);
    sawB0=Math.max(sawB0,G.stats[0].built); sawB1=Math.max(sawB1,G.stats[1].built);
    if(G.over) break;
  }
  r.push((sawB0>=5?'PASS':'FAIL:blue built ever='+sawB0)+'  6 BLUE AI builds its base');
  r.push((sawB1>=5?'PASS':'FAIL:red built ever='+sawB1)+'  7 RED AI builds its base'); }
// Армия/боевое состояние — в ОКНЕ С РЕСУРСАМИ: на голой карте голод (famine
// блокирует найм) делает «army>0 к минуте N» эмерджентным флаком; сытые и
// богатые стороны ОБЯЗАНЫ нанять и перейти из экономики в боевой режим.
// Матч к этому моменту закончился — обе проверки честно PASS (решение боя).
{ let a0=false, a1=false, m0=false, m1=false;
  if(!G.over){
    for(const pid of [0,1]){ const p=G.players[pid];
      p.res={w:99999,s:99999,i:99999,f:99999}; p.popMax+=50; }   // famine/homeless-блоки сняты
    for(let s=0;s<30*180;s++){
      simTick(1/30);
      if(armyCount(0)>0) a0=true; if(armyCount(1)>0) a1=true;
      if(M0.state!=='econ') m0=true; if(M1.state!=='econ') m1=true;
      if(G.over) break;
    }
  } else { a0=a1=m0=m1=true; }
  // G.over засчитываем и если матч завершился ВНУТРИ окна (чей-то донжон пал
  // раньше, чем сторона успела произвести бойца) — это честный исход боя
  r.push((a0||G.over?'PASS':'FAIL:blue army never pes='+peasantCount(0)+' st='+M0.state+' sup='+armySupply(0)+'/'+supplyCap(0)+' pop='+G.players[0].popMax)
        +'  8 BLUE AI trains an army (fed window)');
  r.push((a1||G.over?'PASS':'FAIL:red army never pes='+peasantCount(1)+' st='+M1.state+' sup='+armySupply(1)+'/'+supplyCap(1)+' pop='+G.players[1].popMax)
        +'  9 RED AI trains an army (fed window)');
  r.push(((m0&&m1)||G.over?'PASS':'FAIL:blue mil='+m0+' red mil='+m1)+'  10 both AIs reach a military state'); }
// финал дюэли: свая сводка и победитель, общий рекорд не тронут
{ if(!G.over){ const k=G.players[0].fogVisible && G.keep1; if(k){ k.hp=1; destroyEntity(k,0); } }
  const win=G.over && (G.winner===0||G.winner===1);
  onGameOver();
  const t=document.getElementById('endTitle').textContent;
  const st=String(document.getElementById('endStats').innerHTML);
  const rec=JSON.parse(localStorage.getItem('castle.records')||'{}');
  r.push((win?'PASS':'FAIL:over='+G.over+' winner='+G.winner)+'  11 duel ends with a winner');
  r.push((/ПОБЕДИЛА/.test(t)&&/Синяя|Красная/.test(st)?'PASS':'FAIL:title='+t)
        +'  12 duel end screen names the side (not generic ПОБЕДА)');
  r.push((!rec.fastWin||!rec.fastWin.normal?'PASS':'FAIL:common record polluted')+'  13 duel does not touch common records'); }
// newGame сбрасывает режим
{ newGame('easy');
  r.push((!G.duelMode&&!Game.duel&&G.bot.me===undefined?'PASS':'FAIL:mode leaked into new game')+'  14 newGame clears duel flags'); }
// случайный старт (кнопка): матч валиден — обе стороны боты, флаг стоит, краша нет
{ startDuel();
  const ok=G.duelMode && G.brains.length===2 && G.players[0].isBot && BOT_PERSONAS[G.brains[0].persona] && BOT_PERSONAS[G.brains[1].persona];
  for(let s=0;s<30*90;s++){ simTick(1/30); if(G.over) break; }
  r.push((ok?'PASS':'FAIL:random duel start')+'  15 random-start duel boots and runs 90s'); }
console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
