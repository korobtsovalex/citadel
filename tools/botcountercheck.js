'use strict';
/* Контрпик бота (ТЗ-10): подбор найма против доминирующего ВИДИМОГО типа
   игрока. Ветераны в разведке (ТЗ-11): порог атаки растёт, если разведчик
   видел ранги. Детерминирован: фон заглушён, туман выставлен вручную. */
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
botApplyDifficulty('normal');          // включает scoutTimer/recon для разведки
const clearFog1=()=>G.players[1].fogVisible.fill(0);
function placeEnemy(type,n,tx,ty,rank){
  const out=[];
  for(let i=0;i<n;i++){ const u=addUnit(0,type,tx+i*1.1,ty,null); if(rank)u.rank=rank; out.push(u); }
  return out;
}

/* сцены изолированы: killEnemies() снимает юнитов P0 между сценариями */
const killEnemies=()=>{ for(const u of G.units.slice()) if(u.owner===0) destroyEntity(u,null); };

/* 1. Пустой туман / мелкая армия — контрпика нет */
clearFog1();
r.push((botEnemyCounter()===null?'PASS':'FAIL:'+botEnemyCounter())+'  1 nothing visible -> no counter');
{ const e=placeEnemy('archer',2,20,20); for(const u of e){const t=uTile(u); revealCircleOn(G.players[1].fogVisible,t.x,t.y,2);} }
r.push((botEnemyCounter()===null?'PASS':'FAIL:'+botEnemyCounter())+'  1b army <3 -> no counter');
killEnemies();

/* 2. Доминируют лучники -> мечники (rangedResist) */
clearFog1();
{ const e=placeEnemy('archer',6,20,20).concat(placeEnemy('spearman',1,25,25));
  for(const u of e){const t=uTile(u); revealCircleOn(G.players[1].fogVisible,t.x,t.y,2);} }
r.push((botEnemyCounter()==='swordsman'?'PASS':'FAIL:'+botEnemyCounter())+'  2 visible archers -> swordsman');

/* 3. Доминируют мечники -> копейщики (bonus 1.5) */
killEnemies(); clearFog1();
{ const e=placeEnemy('swordsman',5,20,20).concat(placeEnemy('archer',1,25,25));
  for(const u of e){const t=uTile(u); revealCircleOn(G.players[1].fogVisible,t.x,t.y,2);} }
r.push((botEnemyCounter()==='spearman'?'PASS':'FAIL:'+botEnemyCounter())+'  3 visible swordsmen -> spearman');

/* 4. Доминируют копейщики -> лучники */
killEnemies(); clearFog1();
{ const e=placeEnemy('spearman',6,20,20);
  for(const u of e){const t=uTile(u); revealCircleOn(G.players[1].fogVisible,t.x,t.y,2);} }
r.push((botEnemyCounter()==='archer'?'PASS':'FAIL:'+botEnemyCounter())+'  4 visible spearmen -> archer');
killEnemies(); clearFog1();

/* 5. Скрытые (в тумане) не считаются: армия есть, туман пуст */
clearFog1();
r.push((botEnemyCounter()===null?'PASS':'FAIL:'+botEnemyCounter())+'  5 enemies hidden in fog -> no counter');

/* 6. Контрпик применяется в найме: defense-фаза с деньгами -> мечник в очереди */
{
  clearFog1();
  const e=placeEnemy('archer',6,20,20);
  for(const u of e){const t=uTile(u); revealCircleOn(G.players[1].fogVisible,t.x,t.y,2);}
  G.players[1].res={w:500,s:500,i:500,f:500};
  addUnit(1,'peasant',P1_BASE[0],P1_BASE[1],G.keep1);          // найму нужен свободный крестьянин
  const bar=addBuilding(1,'barracks',P1_BASE[0]-4,P1_BASE[1]-4,G.keep1); bar.built=true;
  G.players[1].trainQ.length=0;
  G.bot.state='defense';
  botThinkDefense();
  r.push((G.players[1].trainQ.length===1 && G.players[1].trainQ[0].type==='swordsman'?'PASS':'FAIL:q='+JSON.stringify(G.players[1].trainQ.map(x=>x.type)))+'  6 defense hires counter (swordsman vs archers)');
  killEnemies(); clearFog1();
}

/* 7. Ветераны в разведке: порог атаки выше при видимых рангах (рядом со скаутом) */
{
  clearFog1();
  G.bot.recon={army:6, vet:0, t:G.time};
  const base=botEffNeed();
  G.bot.recon={army:6, vet:2, t:G.time};
  const withVet=botEffNeed();
  r.push((withVet===base+2?'PASS':'FAIL:base='+base+' vet='+withVet)+'  7 recon veterans raise threshold (+2)');
  G.bot.recon={army:6, vet:0, t:G.time-200};
  r.push((botEffNeed()===(G.bot.atkNeed||6)?'PASS':'FAIL')+'  7b stale recon ignored (veterans too)');
}

/* 8. Скаут видит ранг только в упор: ветеран далеко -> vet=0, в пределах зрения -> vet=1 */
{
  G.bot.recon={army:null, vet:0, t:-999};
  const vet1=addUnit(0,'swordsman',P0_BASE[0]+2,P0_BASE[1]+2,G.keep0); vet1.rank=1;
  const sc=addUnit(1,'archer',0,0,G.keep1);   // угол карты: армия у базы в радиусе 10 считается,
                                              // ветеран в 9 тайлах — за зрением лучника (8)
  G.bot.scout=sc; G.bot.scoutTimer=0; G.bot.state='econ';
  botScoutTick(0.01);
  r.push((G.bot.recon.army>=1 && G.bot.recon.vet===0?'PASS':'FAIL:army='+G.bot.recon.army+' vet='+G.bot.recon.vet)+'  8 veteran out of scout sight -> vet stays 0');
  const p=tileToPx(P0_BASE[0]+2,P0_BASE[1]+2); sc.x=p.x; sc.y=p.y;   // подошёл вплотную
  G.bot.recon={army:null, vet:0, t:-999};
  botScoutTick(0.01);
  r.push((G.bot.recon.vet===1?'PASS':'FAIL:vet='+G.bot.recon.vet)+'  8b scout beside veteran -> vet recorded');
}

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
