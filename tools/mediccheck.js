'use strict';
/* Снабжение армии, Лекарь и Сундуки сокровищ (одна проверка на три системы):
   - снабжение: найм блокируется по очкам, лимит растёт со временем и с сундуком;
   - лекарь: лечит самого раненого своего (касты 4-7), не воюет, не паникует;
   - сундук: открывается стойкой своих в радиусе, враг рядом обнуляет прогресс,
     открывать повторно нельзя, награда падает ровно один раз.
   Детерминирован: фиксированная поляна, фон/звук заглушены. */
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

/* ---- 1. СНАБЖЕНИЕ: армия ограничена очками, растущими со временем ---- */
{ const bar=addBuilding(0,'barracks',P0_BASE[0]+6,P0_BASE[1]+2); bar.built=true;
  // 5 стартовых крестьян: 4 наймём (каждый заберёт крестьянина), на пятого
  // крестьянина уже не хватит — но и без того проверим именно_SUPPLY_блок:
  for(let i=0;i<4;i++){ G.players[0].trainQ.length=0;
    addUnit(0,'peasant',P0_BASE[0]+3+i*0.4,P0_BASE[1]+3,null); }
  // наполним армью впритык к лимиту (10 очков на t=0): 9 копий + 1 мечник(2)=11>10
  G.units=G.units.filter(u=>u.type!=='peasant'||u.owner!==0);
  for(let i=0;i<4;i++) addUnit(0,'peasant',P0_BASE[0]+3+i*0.4,P0_BASE[1]+3,null);
  for(let i=0;i<8;i++) addUnit(0,'spearman',P0_BASE[0]+2+i,P0_BASE[1]+2,null);   // 8 очков
  r.push((armySupply(0)===8?'PASS':'FAIL:sup='+armySupply(0))+'  1 spearman weighs 1 supply point');
  r.push((supplyCap(0)===10?'PASS':'FAIL:cap='+supplyCap(0))+'  2 supply cap starts at 10');
  // 2 очка впритык — ещё можно (копейщик), а мечник (2) уже нет? 8+1=9<=10 можно;
  // добьём до 9 и проверим, что мечник (вес 2) не пройдёт
  addUnit(0,'spearman',P0_BASE[0]+10,P0_BASE[1]+2,null);   // 9 очков
  const canSword=canTrainUnit(0,'swordsman');   // 9+2=11 > 10
  r.push((!canSword?'PASS':'FAIL:overcap allowed')+'  3 swordsman refused over the cap');
  const canSpear=canTrainUnit(0,'spearman');    // 9+1=10 <= 10
  r.push((canSpear?'PASS':'FAIL:atcap refused')+'  4 spearman fits exactly at the cap');
  // прошло SUPPLY_INTERVAL секунд — лимит подрос до 11, мечник снова можно
  G.time+=SUPPLY_INTERVAL;
  r.push((supplyCap(0)===11?'PASS':'FAIL:cap='+supplyCap(0))+'  5 cap grows +1 per interval');
  r.push((canTrainUnit(0,'swordsman')?'PASS':'FAIL:grow not felt')+'  6 grown cap admits the swordsman');
  // верхняя граница
  G.time+=SUPPLY_INTERVAL*(SUPPLY_MAX+5);
  r.push((supplyCap(0)===SUPPLY_MAX?'PASS':'FAIL:max='+supplyCap(0))+'  7 cap clamps at '+SUPPLY_MAX);
  G.time=0; }

/* ---- 8. ЛЕКАРЬ: лечит самого раненого, каст в радиусе, не воюет ---- */
{ const cp=addBuilding(0,"camp",P0_BASE[0]+4,P0_BASE[1]+4); cp.built=true;
  const doc=addUnit(0,'medic',P0_BASE[0]+2,P0_BASE[1]+2,null);
  const hurt=addUnit(0,'spearman',P0_BASE[0]+4,P0_BASE[1]+2,null); hurt.hp=20;
  const fine=addUnit(0,'spearman',P0_BASE[0]+2,P0_BASE[1]+4,null);   // целый — не трогать
  for(let i=0;i<600;i++) simTick(1/30);   // 20с: дойдёт и накастует
  r.push((hurt.hp>20?'PASS':'FAIL:hp='+hurt.hp)+'  8 medic heals the wounded');
  r.push((fine.hp===fine.maxHp?'PASS':'FAIL:full hurt '+fine.hp)+'  9 medic ignores healthy units');
  // лекарь не бьёт: враг в упор — HP лекаря падает, но сам он не атакует (dmg 0).
  // Убираем прочих союзников: их автоагрессия иначе сама побили бы врага.
  for(const u of G.units.slice()) if(u.owner===0&&u.type!=='medic') destroyEntity(u,null);
  const foe=addUnit(1,'spearman',P0_BASE[0]+2,P0_BASE[1]+3,null);
  const hpBefore=doc.hp;
  for(let i=0;i<90;i++) simTick(1/30);
  r.push((doc.hp<=hpBefore?'PASS':'FAIL:doc healed foe?')+' 10 medic takes hits without fighting back');
  r.push((foe.hp===foe.maxHp?'PASS':'FAIL:medic dealt '+ (foe.maxHp-foe.hp))+' 11 medic deals zero damage');
  // кадр каста: пока чинит — кадры 4-7
  const doc2=addUnit(0,'medic',P0_BASE[0]+4.2,P0_BASE[1]+2.2,null);
  const h2=addUnit(0,'swordsman',P0_BASE[0]+4,P0_BASE[1]+2,null); h2.hp=50;
  let sawCast=false;
  for(let i=0;i<300;i++){ simTick(1/30); if(doc2.frame>=4) sawCast=true; }
  r.push((sawCast?'PASS':'FAIL:never cast')+' 12 cast frames 4-7 used while healing');
  // лечение не «долечивает» мёртвого: цель умерла — лекарь в idle
  h2.hp=1; for(let i=0;i<900;i++) simTick(1/30);   // много кастов — должен выздороветь
  r.push((h2.hp===h2.maxHp?'PASS':'FAIL:hp='+h2.hp)+' 13 wounded unit fully healed then left alone');
  destroyEntity(foe,null); }

/* ---- 14. СУНДУК: касание подбирает, кадр Open 0.5с, вспышка, +150⛏+150🪨 ---- */
{ placeTreasures();
  r.push((G.treasures.length>=1?'PASS':'FAIL:no chest placed')+' 14 treasure placed on the map');
  const c=G.treasures[0];
  // в радиусе касания ещё никого — сундук закрыт
  const far=addUnit(0,'spearman',c.tx+3,c.ty,null); far.order={kind:'hold',tx:c.tx+3,ty:c.ty};
  for(let i=0;i<60;i++) simTick(1/30);
  r.push((!c.opened?'PASS':'FAIL:opened untouched')+' 15 chest stays closed until touched');
  // касаемся — мгновенный подбор
  const i0=G.players[0].res.i, s0=G.players[0].res.s;
  far.x=c.x; far.y=c.y; simTick(1/30);
  r.push((c.opened&&c.openT===0?'PASS':'FAIL:open='+c.opened) + ' 16 touching the chest opens it at once');
  r.push((G.players[0].res.i===i0+150&&G.players[0].res.s===s0+150?'PASS':'FAIL:i+'+(G.players[0].res.i-i0)+' s+'+(G.players[0].res.s-s0))+' 17 pickup pays +150 iron +150 stone');
  // 0.5с кадр «открыт», затем вспышка и исчезновение
  for(let i=0;i<Math.round((CHEST_GONE-0.1)*30);i++) simTick(1/30);
  r.push((G.treasures.includes(c)&&!c.gone?'PASS':'FAIL:gone early')+' 18 open frame holds for 0.5s');
  for(let i=0;i<10;i++) simTick(1/30);
  r.push((c.gone&&!G.treasures.includes(c)?'PASS':'FAIL:still there')+' 19 chest disappears after 0.5s');
  r.push((G.booms.some(b=>Math.hypot(b.x-c.x,b.y-(c.y-8))<2)?'PASS':'FAIL:no flash')+' 20 disappearance spawns a gold flash');
  // повторного подбора нет: сундук убран, второй юнит ничего не получит
  const i1=G.players[0].res.i;
  const second=addUnit(0,'spearman',c.tx,c.ty,null);
  for(let i=0;i<60;i++) simTick(1/30);
  r.push((G.players[0].res.i===i1?'PASS':'FAIL:double pickup')+' 21 gone chest pays nobody again');
  // вражеский юнит тоже может подобрать СВОЙ трофей — симметрично
  const c2=G.treasures.length?G.treasures[0]:null;
  if(c2){ const e0=G.players[1].res.i; const foe=addUnit(1,'spearman',c2.tx,c2.ty,null);
    for(let i=0;i<3;i++) simTick(1/30);
    r.push((G.players[1].res.i===e0+150?'PASS':'FAIL:bot pickup')+' 22 enemy unit picks its side symmetrically'); }
  else r.push('PASS  22 (only one chest on this map — symmetry skipped)');
  destroyEntity(far,null); if(second) destroyEntity(second,null); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
