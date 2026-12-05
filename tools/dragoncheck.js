'use strict';
/* Проверка события «Налёт Дракона»: предупреждение, спавн, полёт сквозь
   рельеф/стены, матрица целей (только дальний бой), дыхание 45+splash 20,
   aggro с кулдауном 4с, возврат к Цитадели, награда +150⛏ +150🪨 */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
setMapSize('medium');
let r=[];
const clean=()=>{ let map=genMap(); G=makeGame(map);
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  G.players[0].peasantTimer=99999; G.players[1].peasantTimer=99999; };

/* --- 1. предупреждение за 5 секунд --- */
clean(); G.dragonTimer=5.05; G._dragonWarned=false;
simTick(1/30*2);
r.push((G._dragonWarned&&G.dragonWarn.length===2?'PASS':'FAIL:warned='+G._dragonWarned+' n='+G.dragonWarn.length)
      +'  1 warning 5s ahead (both keeps)');
r.push((G.dragonWarn.every(w=>G.time<w.until)?'PASS':'FAIL')+'  2 warn windows expire');

/* --- 3. спавн: 2 нейтральных дракона, ~15 тайлов от цитаделей --- */
clean(); G.dragonTimer=0.01; G._dragonWarned=true;
simTick(1/30);
const drs=G.units.filter(u=>u.type==='dragon');
r.push((drs.length===2&&drs.every(u=>u.owner===2&&u.flying)?'PASS':'FAIL:n='+drs.length)
      +'  3 spawn: 2 neutral flying dragons');
if(drs.length===2){
  const kOk=drs.every(u=>{ const k=b0(u._prey); const t=pxToTile(u.x,u.y);
    const d=Math.hypot(t.x-k.tx,t.y-k.ty); return d>=11&&d<=16.5; });
  r.push((kOk?'PASS':'FAIL')+'  4 spawn 15 tiles (11..16) from own Citadel');
  const tm=Math.min(15,Math.max(12,Math.hypot(MAP/2-P0_BASE[0],MAP/2-P0_BASE[1])*1.2));
  r.push((tm===15?'PASS':'FAIL:tm='+tm)+'  5 spawn radius proportional (medium=>15)');
}

/* --- 6. полёт по прямой сквозь стены и горы --- */
clean();
const d0=addUnit(2,'dragon',P0_BASE[0]+10,P0_BASE[1]+10,null); d0.flying=true; d0._prey=0;
d0.order={kind:'fly',tid:G.keep0.id}; d0.target=G.keep0;
// стена + гора строго на линии полёта
addBuilding(0,'wall',P0_BASE[0]+5,P0_BASE[1]+5).built=true;
G.map[(P0_BASE[1]+5)*MAP+(P0_BASE[0]+6)]=TERRAIN.ROCK;
const c0=buildingCenter(G.keep0), c1={x:d0.x,y:d0.y};
const dd0=Math.hypot(c1.x-c0.x,c1.y-c0.y);
let crossed=false, mono=true, prev=dd0;
for(let i=0;i<30*8;i++){ unitTick(d0,1/30);
  const dd=Math.hypot(d0.x-c0.x,d0.y-c0.y);
  if(dd>prev+1) mono=false; prev=dd;
  const tt=pxToTile(d0.x,d0.y);
  if(Math.abs(tt.x-(P0_BASE[0]+5))<=1&&Math.abs(tt.y-(P0_BASE[1]+5))<=1) crossed=true;
}
r.push((crossed?'PASS':'FAIL')+'  6 flight ignores walls/mountains (crossed line)');
r.push((mono&&prev<dd0?'PASS':'FAIL:mono='+mono) +'  7 distance strictly decreases (no detour)');

/* --- 8-9. дыхание: 45 по цели + splash 20 только по СВОИМ жертве --- */
clean();
const k=G.keep0, kc=buildingCenter(k);
const d1=addUnit(2,'dragon',0,0,null); d1.flying=true; d1._prey=0;
d1.order={kind:'fly',tid:k.id}; d1.target=k;
d1.x=kc.x+2*TILEPX; d1.y=kc.y;           // в 2 тайлах — внутри radiuys 3
const ally=addUnit(0,'archer',0,0,k); ally.x=kc.x+20; ally.y=kc.y+10;   // свой лучник ЖЕРТВЫ рядом
const foe =addUnit(1,'archer',0,0,null); foe.x=kc.x-20; foe.y=kc.y+10;  // чужой — не должен гореть
const hpK=k.hp, hpA=ally.hp, hpF=foe.hp;
d1.atkCd=0; unitTick(d1,1/30);
r.push((k.hp<hpK?'PASS':'FAIL')+'  8 breath damages Citadel (main hit)');
r.push((ally.hp<hpA?'PASS':'FAIL')+'  9a splash burns victim own stack');
r.push((foe.hp===hpF?'PASS':'FAIL:foe '+hpF+'->'+foe.hp)+'  9b splash spares other players');
r.push((d1.anim==='attack'&&d1.frame>=4&&d1.frame<=5?'PASS':'FAIL:anim='+d1.anim+' f='+d1.frame)+'  10 fire-breath frames 4-5 (last two slides removed)');
// слайды 6-7 (пепел/дым) не должны появляться нигде в цикле дыхания
{ let bad=0; for(let i=0;i<200;i++){ d1.animT=i*0.013; const f=frameOf(d1); if(f<4||f>5) bad++; }
  r.push((bad===0?'PASS':'FAIL:bad='+bad)+'  10c breath cycle never shows frames 6-7'); }
// цикл дыхания вдвое медленнее: смена кадра каждые 0.25с (animT*4; было *8)
{ d1.animT=0; const fA=frameOf(d1); d1.animT=0.24; const fB=frameOf(d1); d1.animT=0.26; const fC=frameOf(d1);
  r.push((fA===fB&&fC!==fA?'PASS':'FAIL:'+fA+','+fB+','+fC)+'  10b breath anim slowed x2 (0.25s/frame)'); }
r.push((Math.abs(d1.atkCd-2.5)<0.2?'PASS':'FAIL:cd='+d1.atkCd)+'  11 attack speed 2.5s');

/* --- 11b. огонь долетает до зданий на 3 клетки (в тайлах) --- */
clean();
{
  const kk=G.keep0, kc2=buildingCenter(kk);
  const d11=addUnit(2,'dragon',0,0,null); d11.flying=true; d11._prey=0;
  d11.order={kind:'fly',tid:kk.id}; d11.target=kk;
  d11.x=kc2.x; d11.y=kc2.y;   // прямо над центром цитадели — удар по ней
  // свои здания жертвы на 2 и на 4 клетки от точки удара
  const inNear=addBuilding(0,'wall',P0_BASE[0]+1,P0_BASE[1],G.keep0); inNear.built=true;   // +1..+2 tiles
  const outFar=addBuilding(0,'wall',P0_BASE[0]+5,P0_BASE[1],G.keep0); outFar.built=true;   // 4+ tiles
  d11.atkCd=0; unitTick(d11,1/30);
  r.push((inNear.hp<BUILD.wall.hp?'PASS':'FAIL:near='+inNear.hp)+'  11b fire reaches building within 3 tiles');
  r.push((outFar.hp===BUILD.wall.hp?'PASS':'FAIL:far='+outFar.hp)+'  11c building beyond 3 tiles unharmed');
}

/* --- 12-15. матрица целей: ближним воздух не бить --- */
clean();
const dz=addUnit(2,'dragon',10,10,null); dz.flying=true; dz._prey=0;
dz.order={kind:'fly',tid:G.keep0.id}; dz.target=G.keep0;
const hp0=dz.hp;
applyHit('swordsman',0,dz,false,addUnit(0,'swordsman',10,10,null));
applyHit('spearman',0,dz,false,addUnit(0,'spearman',10,10,null));
r.push((dz.hp===hp0?'PASS':'FAIL:'+hp0+'->'+dz.hp)+'  12 melee cannot damage air');
const arch=addUnit(0,'archer',10,10,null);
applyHit('archer',0,dz,true,arch);
r.push((dz.hp<hp0?'PASS':'FAIL')+'  13 archer damages dragon');
r.push((dz._aggro===arch.id?'PASS':'FAIL:aggro='+dz._aggro)+'  14 aggro on attacker');
// анти-кайт: второй лучник в пределах 4с цель НЕ перебивает
const arch2=addUnit(0,'archer',10,10,null);
applyHit('archer',0,dz,true,arch2);
r.push((dz._aggro===arch.id?'PASS':'FAIL:switched='+dz._aggro)+'  15 anti-kite: 4s switch cooldown');
// после кулдауна — переключается
for(let i=0;i<30*4.2;i++) dragonTick(dz,1/30);
applyHit('archer',0,dz,true,arch2);
r.push((dz._aggro===arch2.id?'PASS':'FAIL:aggro='+dz._aggro)+'  16 after cooldown switches attacker');
// обидчик погиб — возврат к Цитадели
destroyEntity(arch2,2);
dragonTick(dz,1/30);
r.push((dz.target===G.keep0?'PASS':'FAIL:t='+dz.target)+'  17 attacker dead -> back to Citadel');

/* --- 18-19. приказы и автоцели: ближние игнорируют дракона --- */
clean();
const dz2=addUnit(2,'dragon',P0_BASE[0]+6,P0_BASE[1]+6,null); dz2.flying=true; dz2._prey=0;
dz2.order={kind:'fly',tid:G.keep0.id}; dz2.target=G.keep0; dz2._prey=1; dz2.target=G.keep1; dz2.order={kind:'fly',tid:G.keep1.id};
const sw=addUnit(0,'swordsman',P0_BASE[0]+6.2,P0_BASE[1]+6.2,null);
const ar=addUnit(0,'archer',P0_BASE[0]+6.4,P0_BASE[1]+6.4,null);
issueAttackUnits([sw],dz2);
r.push((sw.order.kind!=='attack'?'PASS':'FAIL:sw='+sw.order.kind)+'  18 attack-order on air ignored for melee');
issueAttackUnits([ar],dz2);
r.push((ar.order.kind==='attack'&&ar.order.tid===dz2.id?'PASS':'FAIL:ar='+ar.order.kind)+'  19 attack-order works for archer');
// автоцель ближнего не липнет к воздуху
const sw2=addUnit(0,'swordsman',P0_BASE[0]+6,P0_BASE[1]+6,null);
const near=findNearestEnemyUnit(sw2, 8);
r.push((near!==dz2?'PASS':'FAIL')+'  20 auto-target ignores air for melee');
// лучник ИДЕЙ — сам открывает огонь по дракону (автозащита)
const dtz=pxToTile(dz2.x,dz2.y);
const arA=addUnit(0,'archer',dtz.x+1,dtz.y,null);
const nearA=findNearestEnemyUnit(arA, UNIT.archer.range);
r.push((nearA===dz2?'PASS':'FAIL:nearA='+nearA)+'  20b archer auto-targets dragon');

/* --- 21. крестьянин не «сдаётся» и не кидается на дракона --- */
clean();
const pes=addUnit(0,'peasant',P0_BASE[0]+3,P0_BASE[1]+3,G.keep0); pes.order={kind:'idle'};
const drg=addUnit(2,'dragon',P0_BASE[0]+4,P0_BASE[1]+4,null); drg.flying=true;
applyHit('dragon',2,pes,false,drg);
r.push((!pes._retalBack?'PASS':'FAIL')+'  21 peasant does not retaliate at air');

/* --- 22. награда за убийство --- */
clean();
const i0=G.players[0].res.i, s0=G.players[0].res.s;
const k0=G.players[1].res.i;
const dr2=addUnit(2,'dragon',10,10,null); dr2.flying=true; dr2._prey=0;
dr2.hp=1; applyHit('archer',0,dr2,true,addUnit(0,'archer',10,10,null));
r.push((G.players[0].res.i===i0+150&&G.players[0].res.s===s0+150?'PASS':'FAIL:i+'+(G.players[0].res.i-i0)+' s+'+(G.players[0].res.s-s0))
      +'  22 reward +150 iron +150 stone to killer');
r.push((G.players[1].res.i===k0?'PASS':'FAIL')+'  23 other player gets nothing');
r.push((G.stats[0].killed===1?'PASS':'FAIL:k='+G.stats[0].killed)+'  24 kill counted in stats');

/* --- 25. HP/броня по ТЗ --- */
const D=UNIT.dragon;
r.push((D.hp===1350&&D.armor===2&&D.as===2.5&&D.range===3&&D.dmg===45&&D.splash===20?'PASS':'FAIL:hp='+D.hp)+'  25 stats 1350hp(+50%)/2armor/2.5s/3rng/45+20');

/* --- 26. ручная кнопка (клавиша O): summonDragon(0) --- */
clean();
const n0=G.units.filter(u=>u.type==='dragon').length;
const su=summonDragon(0);
r.push((su&&su.type==='dragon'&&su.flying&&su.owner===2?'PASS':'FAIL')+'  26 summonDragon makes a flying neutral dragon');
r.push((G.units.filter(u=>u.type==='dragon').length===n0+1?'PASS':'FAIL:summoned only 1')+'  27 summons exactly one (to MY keep)');
{ const t=pxToTile(su.x,su.y); const dd=Math.hypot(t.x-G.keep0.tx,t.y-G.keep0.ty);
  r.push((dd>=11&&dd<=16.5?'PASS':'FAIL:d='+dd)+'  28 summoned ~15 tiles from my Citadel'); }
r.push((su.target===G.keep0?'PASS':'FAIL:t='+(su.target&&su.target.type))+'  29 flies at my Citadel');
for(let i=0;i<30*20;i++) unitTick(su,1/30);   // долетает и начинает дышать
r.push((su.target===G.keep0&&su.hp===1350?'PASS':'FAIL')+'  30 dragon survives flight, still targets keep');

console.log(r.join('\\n'));
const fails=r.filter(x=>x.startsWith('FAIL'));
if(fails.length){ process.exit(1); }
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
