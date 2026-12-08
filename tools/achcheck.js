'use strict';
/* Достижения (Ф-8) и числа урона (Ф-2): проверка условий медалей по статистике
   финала, «однажды полученное — остаётся», крупные удары получают big-росчерк,
   серии по одной цели складываются в один текст. Детерминирован:Records чистится
   вручную, фон заглушён. */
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
setMapSize('medium');
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
Records.data.ach={};

/* 1.conditions: каждая медаль загорается ровно на своём подвиге */
{ G.stats[0].dragons=1;
  let a=checkAchievements(false);
  r.push((a.some(x=>/Убийца дракона/.test(x.label)&&x.isNew)?'PASS':'FAIL:'+JSON.stringify(a))+'  1 dragon kill lights the medal');
  // повтор — не «новая» (уже в Records)
  a=checkAchievements(false);
  r.push((!a.some(x=>/Убийца дракона/.test(x.label))?'PASS':'FAIL:repeat new')+'  2 earned medal is not re-awarded');
  G.stats[0].dragons=0; }
{ G.stats[0].wallsBuilt=20;
  let a=checkAchievements(false);
  r.push((a.some(x=>/Каменная стена/.test(x.label))?'PASS':'FAIL:walls')+'  3 twenty wall sections -> stonewall');
  G.stats[0].wallsBuilt=5; }
{ G._minorT=600;
  let a=checkAchievements(false);
  r.push((a.some(x=>/Крепкий орешек/.test(x.label))?'PASS':'FAIL:underdog')+'  4 ten minutes outnumbered -> underdog');
  G._minorT=590;
  a=checkAchievements(false);
  r.push((!a.some(x=>/Крепкий орешек/.test(x.label))?'PASS':'FAIL:590s counts')+'  5 590s is not enough'); }
{ G.stats[0].towers=0;
  let a=checkAchievements(true);
  r.push((a.some(x=>/Без единой башни/.test(x.label))?'PASS':'FAIL:notowers-win')+'  6 win with no towers -> notowers');
  let a2=checkAchievements(false);
  r.push((!a2.some(x=>/Без единой башни/.test(x.label)&&x.isNew)?'PASS':'FAIL:loss counts')+'  7 the same with a loss does not count'); }

/* 8.Учёт в симуляции: снос дракона добавляет счётчик, ночь — стаж меньшинства */
{ G.stats[0].dragons=0;
  const dr=addUnit(2,'dragon',30,30,null);
  destroyEntity(dr,0);
  r.push((G.stats[0].dragons===1?'PASS':'FAIL:d='+G.stats[0].dragons)+'  8 dragon kill counted in stats');
  const w1=addUnit(1,'spearman',40,40,null), w2=addUnit(1,'spearman',41,40,null);
  // 10 секунд сим-времени, врагов 2 против 0 моих военных -> стаж растёт
  for(let i=0;i<300;i++) simTick(1/30);
  r.push(((G._minorT||0)>=10?'PASS':'FAIL:minor='+G._minorT)+'  9 outnumbered streak accrues while simming');
  addUnit(0,'spearman',35,35,null); addUnit(0,'spearman',36,35,null); addUnit(0,'spearman',37,35,null);
  for(let i=0;i<330;i++) simTick(1/30);   // дождаться ближайшего сэмплера (раз в 10с)
  r.push((G._minorT===0?'PASS':'FAIL:reset='+G._minorT)+'  10 streak resets once army is not smaller');
  for(const u of G.units.slice()) if(u.owner===1) destroyEntity(u,null); }

/* 11.Числа урона (dmgFloaty): малый удар — обычный текст, серия складывается,
      росчерк >=40 становится «big», догоревший — уступает место новому */
{ const vic=addUnit(1,'spearman',30,30,null);
  G.floaties.length=0;
  dmgFloaty(vic,12,false);
  const f1=G.floaties[G.floaties.length-1];
  r.push((f1&&f1.text==='-12'&&f1.big===false?'PASS':'FAIL:'+JSON.stringify(f1&&f1.text))+'  11 small hit -> plain number');
  dmgFloaty(vic,12,false);   // серия по той же цели — тот же росчерк, сумма
  r.push((G.floaties.length===1&&f1.text==='-24'?'PASS':'FAIL:n='+G.floaties.length+' t='+f1.text)+'  12 series merges into one float');
  dmgFloaty(vic,20,true);    // 44 суммарно — порог big
  r.push((f1.big===true&&f1.text==='-44'?'PASS':'FAIL:big='+f1.big+' t='+f1.text)+'  13 accumulated damage upgrades to big');
  f1.life=0.3;               // «догоревший» росчерк — новая серия с нуля
  dmgFloaty(vic,9,false);
  const f2=G.floaties[G.floaties.length-1];
  r.push((f2!==f1&&f2.text==='-9'?'PASS':'FAIL:'+f2.text)+'  14 expired streak starts a new one');
  // вторая цель — свой отдельный росчерк, серии не «слипаются» между жертвами
  const vic2=addUnit(1,'spearman',31,30,null);
  dmgFloaty(vic2,7,false);
  r.push((G.floaties.length===3&&f2.text==='-9'?'PASS':'FAIL:cross-target merge')+'  15 separate targets keep separate numbers'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
