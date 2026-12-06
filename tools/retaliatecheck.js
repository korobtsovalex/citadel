'use strict';
/* Проверка: боевой юнит отвечает на удар — обидчику или ближайшему врагу */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
/* ДЕТЕРМИНИРОВАННОСТЬ: genMap() случайный, и в зоне тестов иногда вырастает
   лес/скалы — тогда unstickUnit разводит юнитов по разным проходимым клеткам,
   путь друг к другу не строится и «реальный бой» (тест 7) не случается.
   Выравниваем широкую поляну под все сценарии (20,20 и 25..40) — как flat()
   в cannoncheck. Фоновые системы, которые могут менять мир во время теста,
   глушим: бот-мышление, прирост крестьян, событие «Налёт дракона». */
for(let ty=12;ty<=45;ty++) for(let tx=12;tx<=45;tx++){ const i=ty*MAP+tx; G.map[i]=TERRAIN.GRASS; G.deposit[i]=0; }
G.bot.timer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
G.dragonTimer=1e9;
let r=[];
function clean(){
  // вычистить юнитов прошлых сценариев, иначе они попадают в «ближайший враг»
  const old=G.units; G.units=[];
  for(const u of old) delete G.unitsById[u.id];
}
function fresh(){
  clean();
  // все тестовые юниты подальше от баз
  const v=addUnit(1,'spearman',30,30,G.keep1);   // жертва (игрок 1)
  return v;
}
// 1. idle-юнит отвечает genau обидчику
{
  const v=fresh();
  const a1=addUnit(0,'swordsman',31,30,G.keep0);
  v.order={kind:'idle'};
  applyHit('swordsman',0,v,false,a1);
  r.push((v.order.kind==='attack'&&v.target===a1?'PASS':'FAIL:'+v.order.kind+'/'+(v.target&&v.target.type))+'  1 idle unit retaliates at attacker');
}
// 2. stand-юнит отвечает
{
  const v=fresh(); v.order={kind:'stand'};
  const a2=addUnit(0,'archer',33,30,G.keep0);
  applyHit('spearman',0,v,false,a2);
  r.push((v.order.kind==='attack'&&v.target===a2?'PASS':'FAIL:'+v.order.kind+' '+v.target.type)+'  2 stand unit retaliates');
}
// 3. move-юнит (марш) останавливается и отвечает
{
  const v=fresh(); v.order={kind:'move',tx:40,ty:40};
  const a3=addUnit(0,'spearman',31,31,G.keep0);
  applyHit('spearman',0,v,false,a3);
  r.push((v.order.kind==='attack'&&v.target===a3?'PASS':'FAIL:'+v.order.kind+' '+v.target.type)+'  3 marching unit retaliates');
}
// 4. если ДРУГОЙ враг ближе обидчика — бьёт ближайшего
{
  const v=fresh();
  const far=addUnit(0,'swordsman',34,30,G.keep0);        // обидчик дальше
  const near=addUnit(0,'archer',30,31,G.keep0);          // другой враг ближе
  v.order={kind:'idle'};
  applyHit('swordsman',0,v,false,far);
  r.push((v.target===near?'PASS':'FAIL:target='+(v.target===far?'far':'other'))+'  4 retaliates at NEAREST enemy when closer');
}
// 5. атакующий в бою НЕ срывается на нового обидчика (цель добивается)
{
  const v=fresh();
  const a5=addUnit(0,'spearman',31,30,G.keep0);
  v.order={kind:'attack',tid:a5.id}; v.target=a5;
  const a5b=addUnit(0,'archer',30,31,G.keep0);
  applyHit('spearman',0,v,false,a5b);
  r.push((v.target===a5?'PASS':'FAIL:switched')+'  5 engaged fighter keeps its target');
}
// 6. amove не сбивается (сам подберёт цель по приоритету)
{
  const v=fresh(); v.order={kind:'amove',tx:25,ty:25};
  const a6=addUnit(0,'spearman',31,30,G.keep0);
  applyHit('spearman',0,v,false,a6);
  r.push((v.order.kind==='amove'?'PASS':'FAIL:'+v.order.kind)+'  6 attack-move keeps amove order');
}
// 7. ответ приводит к реальному бою: юниты дерутся до смерти одного
{
  const v=fresh();
  const a7=addUnit(0,'spearman',30.5,30,G.keep0);
  v.order={kind:'idle'};
  applyHit('spearman',0,v,false,a7);
  let fight=false;
  for(let i=0;i<600 && v.hp>0 && a7.hp>0;i++){ simTick(1/30); if(a7.hp<UNIT.spearman.hp) fight=true; }
  r.push((fight?'PASS':'FAIL')+'  7 retaliation leads to real combat');
}
// 8. нейтрал-разбойник отвечает игроку
{
  const bnd=addUnit(2,'spearman',20,20,null); bnd.order={kind:'guard',hx:20,hy:20,radius:2.5};
  const pl=addUnit(0,'swordsman',21,20,G.keep0);
  applyHit('swordsman',0,bnd,false,pl);
  r.push((bnd.order.kind==='attack'&&bnd.target===pl?'PASS':'FAIL:'+bnd.order.kind)+'  8 bandit retaliates too');
}
console.log(r.join('\\n'));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
