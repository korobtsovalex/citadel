'use strict';
/* Проверка: стоящие свои вступают в бой с врагом в 4 тайлах; лучник стреляет
   со своей дистанции; лучник кайтит ближний бой (отход <1 тайла -> 2 тайла ->
   повторная атака). */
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
for(let ty=12;ty<=45;ty++) for(let tx=12;tx<=45;tx++){ const i=ty*MAP+tx; G.map[i]=TERRAIN.GRASS; G.deposit[i]=0; }
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
let r=[];
function clean(){ const old=G.units; G.units=[]; for(const u of old) delete G.unitsById[u.id]; }

// 1. мечник стоит (idle), враг проходит в 3 тайлах — вступает в бой
{
  clean();
  const sw=addUnit(0,'swordsman',30,30,null); sw.order={kind:'idle'};
  const en=addUnit(1,'spearman',33,30,null); en.order={kind:'move',tx:12,ty:30};  // просто идёт мимо
  let engaged=false;
  for(let i=0;i<120 && !engaged;i++){ simTick(1/30); if(en.hp<UNIT.spearman.hp||sw.order.kind==='attack') engaged=true; }
  r.push((engaged?'PASS':'FAIL:order='+sw.order.kind+' hp='+(UNIT.spearman.hp-en.hp).toFixed(0))+'  1 idle melee engages passerby within 4 tiles');
}
// 2. враг СТОИТ в 6 тайлах (вне порога 4) — idle-мечник не срывается и не атакует
{
  clean();
  const sw=addUnit(0,'swordsman',30,30,null); sw.order={kind:'idle'};
  const en=addUnit(1,'spearman',36,30,null); en.order={kind:'idle'};   // тоже idle, не идёт
  let engaged=false;
  for(let i=0;i<90;i++){ simTick(1/30); if(sw.order.kind==='attack'||en.hp<UNIT.spearman.hp) engaged=true; }
  r.push((!engaged&&en.hp===UNIT.spearman.hp?'PASS':'FAIL:engaged='+engaged)+'  2 no engage beyond 4-tile threshold');
}
// 2b. stand-лучник стреляет в зоне своей атаки (5 тайлов), не подпуская врага
{
  clean();
  const ar=addUnit(0,'archer',30,30,null); ar.order={kind:'stand'};
  // враг на ~4 ЭФФЕКТИВНЫХ тайлах (изометрия: тайл-разница 3.6 ≈ экранн. 4.0 тайла;
  // внутри и порога 4, и радиуса атаки лучника 5)
  const en=addUnit(1,'spearman',33.6,30,null); en.order={kind:'stand'};
  let shot=false;
  for(let i=0;i<150 && !shot;i++){ simTick(1/30); if(en.hp<UNIT.spearman.hp) shot=true; }
  r.push((shot?'PASS':'FAIL')+'  2b standing archer shoots within its 5-tile range');
}
// 3. кайтинг: копейщик прижался к лучнику (<1 тайла) -> лучник отходит на 2 тайла
{
  clean();
  const ar=addUnit(0,'archer',30,30,null); ar.order={kind:'idle'};
  const sp=addUnit(1,'spearman',30.7,30,null);   // вплотную (<1 тайла)
  ar.order={kind:'attack',tid:sp.id}; ar.target=sp;
  let kited=false, maxD=0;
  for(let i=0;i<180;i++){ simTick(1/30);
    const d=Math.hypot(ar.x-sp.x,ar.y-sp.y); if(d>maxD) maxD=d;
    if(maxD>=1.9*TILEPX){ kited=true; break; } }
  r.push((kited?'PASS':'FAIL:maxD='+(maxD/TILEPX).toFixed(2)+' тайла')+'  3 archer kites away to 2 tiles when closed under 1');
}
// 4. откэйтив — повторная атака: после отрыва лучник снова стреляет
{
  clean();
  const ar=addUnit(0,'archer',30,30,null);
  const sp=addUnit(1,'spearman',30.7,30,null);
  ar.order={kind:'attack',tid:sp.id}; ar.target=sp;
  let shotAfterKite=false, kited=false;
  for(let i=0;i<420;i++){ simTick(1/30);
    if(!kited && Math.hypot(ar.x-sp.x,ar.y-sp.y)>=1.9*TILEPX) kited=true;
    if(kited && ar.order.kind==='attack'){ shotAfterKite=true; break; } }
  r.push((shotAfterKite?'PASS':'FAIL:kited='+kited+' order='+ar.order.kind)+'  4 archer re-attacks after kiting away');
}
// 5. кайтят только ближний бой: кавалерии-нет, дракона лучник не «убегает» от автобоя
//    (летающий не инициирует kite)
{
  clean();
  const ar=addUnit(0,'archer',30,30,null);
  const dr=addUnit(2,'dragon',31,30,null); dr.flying=true; dr._prey=1; dr.order={kind:'fly',tid:G.keep1.id};
  ar.order={kind:'attack',tid:dr.id}; ar.target=dr;
  let fled=false;
  for(let i=0;i<90;i++){ simTick(1/30); if(ar.order.kind==='kite') fled=true; }
  r.push((!fled?'PASS':'FAIL:улетел от дракона')+'  5 flying enemies do not trigger kiting');
}
// 6. мечник НЕ кайтит (только лучники)
{
  clean();
  const sw=addUnit(0,'swordsman',30,30,null);
  const en=addUnit(1,'spearman',30.7,30,null);
  sw.order={kind:'attack',tid:en.id}; sw.target=en;
  let kited=false;
  for(let i=0;i<60;i++){ simTick(1/30); if(sw.order.kind==='kite') kited=true; }
  r.push((!kited?'PASS':'FAIL')+'  6 melee units never kite');
}
console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
