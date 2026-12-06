'use strict';
/* Проверка: «осаждающий» (приказ attack на ЗДАНИЕ) отвечает на удар полевым
   ЮНИТОМ — переключается на обидчика; но: в бою юнит-против-юнита цель не
   меняет, выстрел башни/канонирки от стены не отрывает, крестьяне — мимо. */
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
/* детерминированная поляна (см. retaliatecheck): случайный genMap + unstickUnit */
for(let ty=12;ty<=45;ty++) for(let tx=12;tx<=45;tx++){ const i=ty*MAP+tx; G.map[i]=TERRAIN.GRASS; G.deposit[i]=0; }
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
let r=[];
function clean(){ const old=G.units; G.units=[]; for(const u of old) delete G.unitsById[u.id]; }
function wall(){ const w=addBuilding(0,'wall',32,30,null); w.built=true; return w; }

// 1. таран ломит стену — мечник бьёт таран → таран переключается на мечника
{
  clean(); const w=wall();
  const ram=addUnit(1,'ram',31,30,null); ram.order={kind:'attack',tid:w.id}; ram.target=w;
  const sw=addUnit(0,'swordsman',30,30,null);
  applyHit('swordsman',0,ram,false,sw);
  r.push((ram.order.kind==='attack'&&ram.target===sw?'PASS':'FAIL:'+(ram.target&&ram.target.type))+'  1 besieger switches to the unit that hit it');
}
// 2. выстрел башни (from = здание) осадного от стены НЕ отрывает
{
  clean(); const w=wall();
  const ram=addUnit(1,'ram',31,30,null); ram.order={kind:'attack',tid:w.id}; ram.target=w;
  const tow=addBuilding(0,'tower',30,33,null); tow.built=true;
  applyHit('archer',0,ram,true,tow);
  r.push((ram.target===w?'PASS':'FAIL:'+ram.target.type)+'  2 tower shot does NOT pull besieger off the wall');
}
// 3. в бою юнит-против-юнита цель НЕ меняется (прежняя семантика добивания)
{
  clean();
  const s1=addUnit(1,'spearman',30,30,null);
  const s2=addUnit(0,'spearman',30.5,30,null); s1.order={kind:'attack',tid:s2.id}; s1.target=s2;
  const s3=addUnit(0,'spearman',30,30.6,null);
  applyHit('spearman',0,s1,false,s3);
  r.push((s1.target===s2?'PASS':'FAIL:switched')+'  3 unit-vs-unit fight keeps its target');
}
// 4. крестьянина новое правило не касается: явный приказ игрока «ломать здание»
//    сохраняется (его ответка-на-удар работает только вне приказов attack/defend)
{
  clean(); const w=wall();
  const pes=addUnit(1,'peasant',31,30,null); pes.order={kind:'attack',tid:w.id}; pes.target=w;
  const sw=addUnit(0,'swordsman',30,30,null);
  applyHit('swordsman',0,pes,false,sw);
  r.push((pes.order.kind==='attack'&&pes.target===w?'PASS':'FAIL:'+pes.order.kind+' '+(pes.target&&pes.target.type))+'  4 peasant obeys explicit attack order');
}
// 5. реальный бой: переключившийся таран бьёт мечника, стена больше не получает урона
{
  clean(); const w=wall();
  const ram=addUnit(1,'ram',31,30,null); ram.order={kind:'attack',tid:w.id}; ram.target=w;
  const sw=addUnit(0,'swordsman',30,30,null); sw.order={kind:'attack',tid:ram.id}; sw.target=ram;
  applyHit('swordsman',0,ram,false,sw);          // ответка — переключение
  const wHp=w.hp; let swHit=false;
  for(let i=0;i<300 && ram.hp>0 && sw.hp>0;i++){ simTick(1/30); if(sw.hp<UNIT.swordsman.hp) swHit=true; }
  r.push((swHit?'PASS':'FAIL')+'  5a switched ram fights the defender');
  r.push((w.hp===wHp?'PASS':'FAIL:wall lost '+(wHp-w.hp))+'  5b wall stops taking damage while ram is engaged');
}
// 6. симметрично: наш таран у стены врага отвечает на удар его защитника
{
  clean();
  const w1=addBuilding(1,'wall',30,30,null); w1.built=true;
  const ram=addUnit(0,'ram',31,30,null); ram.order={kind:'attack',tid:w1.id}; ram.target=w1;
  const def=addUnit(1,'spearman',32,30,null);
  applyHit('spearman',1,ram,false,def);
  r.push((ram.target===def?'PASS':'FAIL:'+(ram.target&&ram.target.type))+'  6 works for the player\\'s ram too');
}
// 7. мечник врага, атакующий НАШУ башню, отвечает на удар нашего копейщика
{
  clean();
  const t0=addBuilding(0,'tower',32,30,null); t0.built=true;
  const seige=addUnit(1,'swordsman',32,31,null); seige.order={kind:'attack',tid:t0.id}; seige.target=t0;
  const sp=addUnit(0,'spearman',33,31,null);
  applyHit('spearman',0,seige,false,sp);
  r.push((seige.target===sp?'PASS':'FAIL:'+(seige.target&&seige.target.type))+'  7 melee besieger of a tower reacts too');
}
// 8. цель-здание умерла — юнит не «залипает»: обычный путь (idle/автоцель) работает
{
  clean(); const w=wall();
  const ram=addUnit(1,'ram',31,30,null); ram.order={kind:'attack',tid:w.id}; ram.target=w;
  w.hp=0; destroyEntity(w,1);
  for(let i=0;i<30;i++) simTick(1/30);
  r.push((ram.order.kind==='idle'?'PASS':'FAIL:'+ram.order.kind)+'  8 dead building target falls back to idle');
}
console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
