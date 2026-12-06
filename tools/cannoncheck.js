'use strict';
/* Канонирская башня: автономный огонь (без гарнизона), ядро 40 прямое + splash 15
   в радиусе 1.5 тайла, мёртвая зона <1.5 тайла, дальность 7, бьёт воздух (дракон),
   приоритет осадным; характеристики по ТЗ (баланс: 5.6с между выстрелами). */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
// BUILD_TABS живёт в js/ui.js (вне sim-песочницы) — читаем исходник и экранируем в строку
const uiSrc=fs.readFileSync(path.join(root,'js/ui.js'),'utf8');
const defLine=(uiSrc.match(/def:\s*\{[^}]*\}/)||[''])[0];
const defOK=/items:\[[^\]]*'cannon'[^\]]*\]/.test(defLine);
const harness=`
setMapSize('medium');
let r=[];
r.push((${defOK}?'PASS':'FAIL:cannon not in def tab items')+'  3 in Defense tab');
const clean=()=>{ let map=genMap(); G=makeGame(map);
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  G.players[0].peasantTimer=99999; G.players[1].peasantTimer=99999;
  G.bot.state='econ'; G.bot.timer=1e9; };
const flat=(cx,cy)=>{ for(let dx=-10;dx<=10;dx++)for(let dy=-10;dy<=10;dy++){ const i=(cy+dy)*MAP+(cx+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;} } };

/* 1. таблица баланса по ТЗ */
const C=BUILD.cannon;
r.push((C.cost.w===60&&C.cost.s===120&&C.cost.i===50&&C.time===22&&C.hp===1100&&C.armor===6?'PASS':'FAIL:'+JSON.stringify(C.cost)+' '+C.hp+'/'+C.armor)+'  1 stats 60w/120s/50i, 22s, 1100hp, armor6');
r.push((UNIT.cannon.dmg===40&&UNIT.cannon.splash===15&&UNIT.cannon.as===5.6&&UNIT.cannon.range===7?'PASS':'FAIL')+'  2 cannon 40dmg/15splash/5.6s/7rng');

/* 4. автономна: стреляет БЕЗ гарнизона сразу после постройки */
clean(); flat(20,20);
const c1=addBuilding(0,'cannon',20,20,null); c1.built=true;
addUnit(1,'swordsman',20+4,20,null);
let shot=false;
for(let i=0;i<30*6 && !shot;i++){ simTick(1/30); if(G.projs.some(p=>p.type==='cannon'&&p.owner===0)) shot=true; }
r.push((shot?'PASS':'FAIL')+'  4 fires autonomously without garrison');
r.push((towerGarrison(c1)===0?'PASS':'FAIL')+'  4b no garrison involved');

/* 5. прямое попадание = dmg − броня: копейщик (80hp, armor2) теряет 38 */
clean(); flat(20,20);
const c2=addBuilding(0,'cannon',20,20,null); c2.built=true;
const sp=addUnit(1,'spearman',24,20,null);
const spHp=sp.hp;
for(let i=0;i<30*8 && spHp-sp.hp===0;i++) simTick(1/30);
{ const want=Math.max(1,UNIT.cannon.dmg-UNIT.spearman.armor);   // 40-2=38
  r.push((spHp-sp.hp===want?'PASS':'FAIL:lost '+(spHp-sp.hp)+' want '+want)+'  5 direct hit = dmg - armor on spearman'); }

/* 6. splash 35: сосед в <1.5 тайла получает урон, дальний — нет (до первого взрыва)
   внимание: «ближе к башне» в изометрии считается в пикселях — цель ставим самой близкой */
clean(); flat(20,20);
const c3=addBuilding(0,'cannon',20,20,null); c3.built=true;
addUnit(1,'swordsman',24,20,null);                     // ближайшая цель (px-дистанция)
const near=addUnit(1,'spearman',24.5,20,null);         // ~0.5 тайла от точки взрыва — в круге
const far =addUnit(1,'spearman',27,20,null);           // 3 тайла от цели — вне круга
const nearHp0=near.hp, farHp0=far.hp;
for(let i=0;i<30*8;i++){ simTick(1/30); if(G.booms.length) break; }   // первое ядро
r.push((near.hp<nearHp0?'PASS':'FAIL:near='+near.hp)+'  6 splash damages enemy within 1.5 tiles');
r.push((far.hp===farHp0?'PASS':'FAIL:far='+far.hp)+'  6b beyond splash radius unharmed');

/* 7. мёртвая зона: враг вплотную (<1.5 тайла) — башня молчит */
clean(); flat(20,20);
const c4=addBuilding(0,'cannon',20,20,null); c4.built=true;
addUnit(1,'spearman',20.6,20.6,null);   // вплотную к основанию
let fired=false;
for(let i=0;i<30*8;i++){ simTick(1/30); if(G.projs.some(p=>p.type==='cannon')) fired=true; }
r.push((!fired?'PASS':'FAIL:выстрелила в упор')+'  7 dead zone at base: no shot at <1.5 tiles');

/* 8. дальность 7: цель в 6 тайлах — бьёт; в 8 — нет */
clean(); flat(20,20);
const c5=addBuilding(0,'cannon',20,20,null); c5.built=true;
const inR=addUnit(1,'spearman',26,20,null);
let shot8=false; for(let i=0;i<30*8 && !shot8;i++){ simTick(1/30); if(G.projs.some(p=>p.type==='cannon'&&p.tgt===inR)) shot8=true; }
r.push((shot8?'PASS':'FAIL')+'  8a hits at 6 tiles');
clean(); flat(20,20);
const c6=addBuilding(0,'cannon',20,20,null); c6.built=true;
addUnit(1,'spearman',28,20,null);
let shot9=false; for(let i=0;i<30*8 && !shot9;i++){ simTick(1/30); if(G.projs.some(p=>p.type==='cannon')) shot9=true; }
r.push((!shot9?'PASS':'FAIL')+'  8b out of range at 8 tiles');

/* 9. бьёт ДРАКОНА: прямое попадание минус common-броня дракона */
clean(); flat(20,20);
const c7=addBuilding(0,'cannon',20,20,null); c7.built=true;
const drg=addUnit(2,'dragon',24,20,null); drg.flying=true; drg._prey=1;   // летит к чужой цитадели
const drHp=drg.hp;
for(let i=0;i<30*3.2;i++){ simTick(1/30); if(drHp-drg.hp>0) break; }      // до первого попадания
r.push((drg.hp<drHp?'PASS':'FAIL')+'  9 cannon hits flying dragon');
{ const direct=Math.max(1,UNIT.cannon.dmg-2);   // броня дракона 2
  r.push((drHp-drg.hp===direct?'PASS':'FAIL:lost '+(drHp-drg.hp)+' want '+direct)+'  9b direct hit = dmg - armor(2)'); }

/* 10. приоритет осадным: рядом катапульта и мечник — ядро летит в катапульту */
clean(); flat(20,20);
const c8=addBuilding(0,'cannon',20,20,null); c8.built=true;
addUnit(1,'swordsman',24,20.2,null);
const cat=addUnit(1,'catapult',25.5,20,null);
for(let i=0;i<30*8 && cat.hp>0;i++) simTick(1/30);
r.push((cat.hp<UNIT.catapult.hp?'PASS':'FAIL:cat='+cat.hp)+'  10 prioritizes siege unit (catapult hit)');

/* 11. splash НЕ задевает союзников башни: свой юнит ВНУТРИ круга взрыва цел.
   Оба юнита — осадные (siegeOnly не автоагрят): иначе с правилом «стойкие
   вступают в бой в 4 тайлах» они сошлись бы врукопашную и потеряли HP не от
   сплэша. Ядро приоритетом бьёт таран (центр взрыва), splash поражает только
   врагов — союзник владельца башни (owner 0) обязан выжить в круге splash. */
clean(); flat(20,20);
const c9=addBuilding(0,'cannon',20,20,null); c9.built=true;
addUnit(1,'ram',24,20,null);                            // цель ядра = центр взрыва
const ally=addUnit(0,'catapult',24,21.25,null);         // свой, в круге splash; siegeOnly — не затевает бой
const allyHp=ally.hp;
for(let i=0;i<30*8;i++){ simTick(1/30); if(G.booms.length) break; }
r.push((ally.hp===allyHp?'PASS':'FAIL:ally='+ally.hp)+'  11 splash spares own units');

/* 12. «Каменная кладка» усиливает и канонирскую (+30%) */
clean();
G.up[0].masonry=1;
const cB=addBuilding(0,'cannon',30,30,null);
r.push((Math.round(cB.hp)===Math.round(1100*1.3)?'PASS':'FAIL:hp='+cB.hp)+'  12 masonry +30% applies to cannon tower');

/* 13. кадр выстрела: после залпа _anim>0 (рисуется cannon_f1) */
clean(); flat(20,20);
const c11=addBuilding(0,'cannon',20,20,null); c11.built=true;
addUnit(1,'spearman',24,20,null);
let animSet=false;
for(let i=0;i<30*8;i++){ simTick(1/30); if(c11._anim>0) animSet=true; }
r.push((animSet?'PASS':'FAIL:anim='+c11._anim)+'  13 firing frame flag set after shot');

/* 14. взрыв добавляется в G.booms при попадании ядра */
clean(); flat(20,20);
const c10=addBuilding(0,'cannon',20,20,null); c10.built=true;
addUnit(1,'spearman',24,20,null);
let boomed=false;
for(let i=0;i<30*10;i++){ simTick(1/30); if(G.booms.length) boomed=true; }
r.push((boomed?'PASS':'FAIL')+'  14 explosion effect spawned on impact');

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
