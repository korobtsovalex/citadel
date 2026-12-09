'use strict';
/* ================= SIM: правила по ТЗ ================= */

const BUILD = {
  keep:    {name:'Цитадель', cat:'none', cost:{}, time:0, hp:2500, fp:2, img:'castle', flip:false, scale:3.4, pop:5, vision:10, armor:5, repCost:{w:125,s:250}},
  house:   {name:'Хижина', cat:'econ', cost:{w:30}, time:8, hp:200, fp:1, img:'hizhina', flip:false, scale:.68, pop:5, vision:4, armor:5},
  store:   {name:'Склад/Амбар', cat:'econ', cost:{w:50}, time:10, hp:300, fp:1, img:'ambar', flip:false, scale:.8, vision:4, store:500, armor:5},
  // Ферма: период взмаха 7.1с (−30% к добыче еды, было 5с; rate не трогаем —
  // он задаёт и размер партии на сдачу, иначе потерялась бы лишняя возка)
  farm:    {name:'Ферма', cat:'econ', cost:{w:40}, time:10, hp:250, fp:1, img:'farm', flip:false, scale:.8, vision:4, workers:2, res:'f', rate:5, period:7.1, needT:TERRAIN.FERTILE, armor:5},
  // Лесопилка/каменоломня/рудник — ПУНКТЫ СДАЧИ: строятся в любом месте,
  // крестьяне сами рубят лес / добывают руду и приносят сюда. Ёмкости не имеют.
  sawmill: {name:'Лесопилка', cat:'econ', cost:{w:30}, time:8, hp:250, fp:1, img:'wood_cutter', flip:false, scale:.8, vision:4, dropFor:'w', armor:5},
  // miner.png — серые каменные блоки = каменоломня; stone_miner.png — вагонетка
  // с рудой = рудник (спрайты подписаны у поставщика наоборот)
  quarry:  {name:'Каменоломня', cat:'econ', cost:{w:50,s:10}, time:12, hp:400, fp:1, img:'miner', flip:false, scale:.8, vision:4, dropFor:'s', armor:5},
  ironsite:{name:'Рудник', cat:'econ', cost:{w:60,s:30}, time:15, hp:400, fp:1, img:'stone_miner', flip:false, scale:.8, vision:4, dropFor:'i', armor:5},
  barracks:{name:'Казармы', cat:'mil', cost:{w:80,s:40}, time:15, hp:600, fp:1, img:'kazarma', flip:false, scale:.95, vision:5, armor:5},
  // Кузница — открывает боевые улучшения (закалка/топоры/кладкая). Пока не
  // построена, кнопки апгрейдов закрыты.
  forge:   {name:'Кузница', cat:'mil', cost:{w:70,s:60,i:20}, time:16, hp:500, fp:1, img:'blacksmith', flip:false, scale:.9, vision:5, armor:5},
  siege:   {name:'Осадный лагерь', cat:'mil', cost:{w:120,s:50,i:30}, time:20, hp:500, fp:1, img:'osadniy', flip:false, scale:1.0, vision:5, armor:5},
  // img2 — альтернативная ориентация стены (поворот на 90°): wall ↔ wall_90
  wall:    {name:'Стена', cat:'def', cost:{w:10,s:20}, time:5, hp:500, fp:1, img:'wall', img2:'wall_90', flip:false, scale:.6, vision:4, armor:5},
  // Ворота: спрайт gate.png из 2 состояний (gate_f0 закрыты, gate_f1 открыты).
  // Открываются перед своими; врагам проход закрыт — нужно разрушить. HP меньше стены.
  gate:    {name:'Ворота', cat:'def', cost:{w:20,s:20}, time:6, hp:280, fp:1, img:'gate_f0', frames:true, flip:false, scale:.6, vision:5, armor:4},
  // Башня: лист tower4.png из 4 кадров — f0 без лучников, f1/f2/f3 с 1/2/3
  // лучниками на стене (кадр выбирается по числу лучников в гарнизоне).
  // Башня стреляет, только когда в ней гарнизон: заводить — ПКМ лучником по
  // своей башне, выводить — кнопкой в контекстной панели башни.
  tower:   {name:'Башня', cat:'def', cost:{w:40,s:80}, time:15, hp:800, fp:1, img:'tower4_f0', frames:true, flip:false, scale:.6, vision:9, armor:5, garrisonMax:2},
  // Канонирская башня: автономная тяжёлая артиллерия (без гарнизона). Ядро: 40 прямое +
  // 15 splash в 1.5 тайла раз в 5.6с; мёртвая зона 1.5 тайла у основания; бьёт и по воздуху (дракон).
  cannon:  {name:'Канонирская башня', cat:'def', cost:{w:60,s:120,i:50}, time:22, hp:1100, fp:1, img:'cannon_f0', frames:true, flip:false, scale:.6, vision:8, armor:6},
  // Лагерь (медпалатка): раненые бойцы восстанавливаются рядом с ним быстрее
  // (см. unitTick/CAMP_REGEN). Пассивная поддержка вместо «умри или иди домой».
  camp:    {name:'Лагерь', cat:'def', cost:{w:60,s:20}, time:10, hp:350, fp:1, img:'med', flip:false, scale:.9, vision:5, armor:4},
};
/* ЛАГЕРЬ: раненые в радиусе восстанавливаются быстрее пассивного регена
   (0.1 HP/с). 1 HP/с: из 30% до полного — около 2 минут простоя; в бою у
   лагеря всё равно гибельнее, чем подлечение — это тыловая поддержка. */
const CAMP_R=2.5, CAMP_REGEN=1.0;
function nearOwnCamp(u){
  for(const b of G.buildings){
    if(b.owner!==u.owner||b.type!=='camp'||!b.built) continue;
    const t=uTile(u);
    const nx=Math.max(b.tx,Math.min(t.x,b.tx+b.fp-1));
    const ny=Math.max(b.ty,Math.min(t.y,b.ty+b.fp-1));
    if((t.x-nx)*(t.x-nx)+(t.y-ny)*(t.y-ny)<=CAMP_R*CAMP_R) return true;
  }
  return false;
}

const UNIT = {
  // mass — «масса» для расталкивания: тяжёлые не уступают лёгким, таран не сдвинуть
  peasant:  {name:'Крестьянин', cost:{}, time:0, hp:40, dmg:6, as:.9, range:0, speed:1.9, armor:0, worker:true, sight:6, sprite:'settleman', scale:.05, sel:16, mass:.8},   // удар 6 (DPS ~6.7) — толпа крестьян реально отбивается
  spearman: {name:'Копейщик', cost:{f:20,w:15}, time:6, hp:80, dmg:12, as:1.2, range:0, speed:1.6, armor:2, sight:7, sprite:'spiker', scale:.052, sel:16, bonus:{swordsman:1.5}, mass:1},
  archer:   {name:'Лучник', cost:{f:25,w:25}, time:8, hp:60, dmg:10, as:1.5, range:5, speed:1.2, armor:1, sight:8, sprite:'asher', scale:.058, sel:16, bonus:{spearman:1.5}, mass:.9},
  swordsman:{name:'Мечник', cost:{f:40,i:30}, time:12, hp:180, dmg:20, as:1.4, range:0, speed:.75, armor:6, sight:7, sprite:'swordman', scale:.056, sel:18, rangedResist:.5, mass:1.5},
  // Лекарь: нанимается в Лагере (медпалатке), сам ищет раненых и лечит
  // заклинанием (кадры 4-7 листа). Не воюет (dmg 0) — держите его за линией фронта.
  medic:    {name:'Лекарь', cost:{f:60,w:20,i:15}, time:14, hp:70, dmg:0, as:2.4, range:2.4, speed:1.25, armor:1, sight:8, sprite:'medic', scale:.05, sel:16, mass:.9, healer:true, heal:22},
  ram:      {name:'Таран', cost:{f:50,w:80,i:20}, time:18, hp:350, dmg:80, as:2.5, range:0, speed:.5, armor:3, sight:5, sprite:'taran', scale:.055, sel:26, siegeOnly:true, bonus:{__building:2}, mass:3},
  catapult: {name:'Катапульта', cost:{f:60,w:100,i:40}, time:25, hp:200, dmg:40, as:4.0, range:6.4, speed:.5, armor:1, sight:9, sprite:'katalulta', flip:false, scale:.055, sel:26, aoe:1.3, bonus:{__building:1.5}, mass:3},   // бьёт и по войскам (навес, сплэш) — не только осадная
  dragon:   {name:'Дракон', cost:{}, time:0, hp:1350, dmg:45, splash:20, as:2.5, range:3, speed:1.2, armor:2, sight:12, sprite:'dragon', scale:.14, sel:20, flying:true},   // нейтральный босс «Налёт дракона»
};
// в воздухе может атаковать только дальний бой/осадные (лучник range>0, катапульта range>0, башни отдельно)
function canHitAir(u){ return UNIT[u.type] && UNIT[u.type].range>0; }
// служебная запись НЕ-юнита: урон ядра Канонирской башни (computeDamage/сплэш)
UNIT.cannon = {name:'Ядро', dmg:40, splash:15, as:5.6, range:7, speed:0, armor:0};   // выстрел раз в 5.6с (−50% скорости)

/* ================= СОБЫТИЕ «НАЛЁТ ДРАКОНА» =================
   Каждые 480–720с у ЦИТАДЕЛИ каждого игрока появляется свой дракон (нейтрал).
   Предупреждение и рёв за 5с. Полёт по прямой (игнорирует местность/стены),
   FSM: летит к Цитадели → в радиусе 3 тайлов дышит огнём (45 + splash 20 в 1.5 тайла).
   Получив урон — переключается на обидчика (кулдаун смены 4с, защита от кайта),
   после смерти цели возвращается к Цитадели. Бить его могут только лучники,
   катапульты и башни. Награда за убийство: +150 железа +150 камня.            */
const DRAGON_REWARD={i:150,s:150};
const DRAGON_AGGRO_CD=4;      // сек — кулдаун смены цели (анти-кайт)
function dragonSpawnPoint(k){
  // ~15 тайлов от Цитадели в сторону нейтральной зоны (на маленькой карте — пропорционально),
  // с разбросом ±55°; дракон летает — рельеф места спавна не важен
  const cc={x:MAP/2,y:MAP/2}; const kx=k.tx+0.5, ky=k.ty+0.5;
  const d0=Math.hypot(cc.x-kx,cc.y-ky);
  const r=Math.min(15, Math.max(12, d0*1.2));
  const base=Math.atan2(cc.y-ky,cc.x-kx);
  for(let a=0;a<24;a++){
    const ang=base+rnd(-0.95,0.95);
    const tx=Math.round(kx+Math.cos(ang)*r), ty=Math.round(ky+Math.sin(ang)*r);
    if(tx>=2&&ty>=2&&tx<MAP-2&&ty<MAP-2) return {tx,ty};
  }
  return {tx:clamp(Math.round(kx+ (MAP/2>kx?r:-r)),2,MAP-3), ty:clamp(ky,2,MAP-3)};
}
// вызвать ОДИН дракон к Цитадели игрока pid (используется и событием, и кнопкой теста)
function summonDragon(pid){
  const k=b0(pid); if(!k||k.hp<=0) return null;
  const p=dragonSpawnPoint(k); const u=addUnit(2,'dragon',p.tx,p.ty,null);
  u.home=null; u.flying=true; u._prey=pid;         // цель — Цитадель игрока pid
  u.order={kind:'fly', tid:k.id}; u.target=k; u._aggroCd=0;
  floaty(u.x,u.y-60,'ДРАКОН!','#ff7a4a');
  if(Game&&Game.sound) Game.sound.roar();
  return u;
}
function spawnDragons(){ for(const pid of [0,1]) summonDragon(pid); }
/* ================= ЦИКЛ ДЕНЬ/НОЧЬ =================
   nightFactor(): 0 — день, 1 — полночь; плавный косинусный цикл DAY_CYCLE сек
   (первый такт партии — всегда день: t=0). Ночью обзор −40% (computeFog), мир
   тонирован (render), а драконы прилетают на 30% чаще, если таймер обнуляется
   в ночи. Симуляция честная для обеих сторон: бот тоже теряет обзор. */
const DAY_CYCLE=150;   // сек полного цикла: ~полторы минуты дня, столько же сумерек/ночи
function nightFactor(){
  const t=(G.time%DAY_CYCLE)/DAY_CYCLE;
  const g=0.5-0.5*Math.cos(2*Math.PI*t);   // 0 в полнодень (t=0), 1 в полночь
  return clamp((g-0.5)*2,0,1);             // «ночь» только второй половины цикла: день остаётся днём
}
function dragonEventTick(dt){
  G.dragonTimer-=dt;
  // предупреждение за 5 секунд до появления (один раз на дракона события)
  if(G.dragonTimer<=5 && !G._dragonWarned){
    G._dragonWarned=true;
    for(const pid of [0,1]){
      const k=b0(pid); if(!k) continue;
      G.dragonWarn.push({pid, until:G.time+5.5});
      const c=buildingCenter(k);
      floaty(c.x,c.y-90,'Внимание! К вашему замку приближается дракон!','#ff7a4a');
    }
    if(Game&&Game.sound) Game.sound.roar();
  }
  if(G.dragonTimer<=0){
    // «ночь — время дракона»: интервал короче на треть, если обнулился в ночи
    G.dragonTimer=rnd(480,720)*(1-0.3*nightFactor());
    G._dragonWarned=false; spawnDragons();
  }
  G.dragonWarn=G.dragonWarn.filter(w=>G.time<w.until);
}
function dragonTick(u, dt){
  const def=UNIT.dragon;
  u._aggroCd=Math.max(0,(u._aggroCd||0)-dt);
  // актуальная цель: обидчик (пока жив) → иначе Цитадель «своей» жертвы
  let t=u.target;
  if(u._aggro){ const a=G.unitsById[u._aggro]||G.buildingsById[u._aggro]; if(a&&a.hp>0) t=a; else { u._aggro=null; t=null; } }
  if(!t||t.hp<=0){ t=G.buildingsById[u.order.tid]||b0(u._prey); u._aggro=null; }
  if(!t||t.hp<=0){
    // цитадель пала (конец партии) или цель исчезла — улетает за карту и исчезает
    u.x+=(u.x<0?-1:1)*def.speed*TILEPX*dt*3;
    if(u.x<-TILEPX*4||u.x>TILEPX*4*MAP) destroyEntity(u,null);
    return;
  }
  u.target=t;
  const c=entCenter(t);
  const d=Math.hypot(u.x-c.x,u.y-c.y);
  const rng=def.range*TILEPX;
  if(d>rng){
    // ПОЛЁТ по прямой — стены, лес и горы его не держат
    const step=def.speed*TILEPX*dt;
    u.x+=(c.x-u.x)/d*step; u.y+=(c.y-u.y)/d*step;
    if(Math.abs(c.x-u.x)>3) u.facing=c.x<u.x?-1:1;
    u.anim='walk';
  } else {
    // ОГНЕННОЕ ДЫХАНИЕ: 45 урона цели + splash 20: по юнитам врага — в 1.5 тайла,
    // по ЗДАНИЯМ — огонь долетает до 3 тайлов от точки удара
    u.anim='attack'; u.moving=false;
    if(Math.abs(c.x-u.x)>3) u.facing=c.x<u.x?-1:1;
    if(u.atkCd<=0){
      u.atkCd=def.as;
      sndFx('breath');
      const owner=t.owner;   // жертва дракона (владелец цели)
      applyHit('dragon',2,t,false,u);
      const spl=1.5*TILEPX;
      const hitT=pxToTile(c.x,c.y);   // точка удара в тайлах — для радиуса по зданиям
      // splash ЖЖЁТ САМУ ЖЕРТВУ и её построение (лупит по её юнитам в 1.5 тайла) —
      // плотная куча лучников вокруг башни наказывается, чужие отряды не задевает
      for(const e of G.units.slice()){
        if(e===t||e.owner!==owner||e.hp<=0||e.flying) continue;
        if(Math.hypot(e.x-c.x,e.y-c.y)<=spl) dragonSplash(e,owner);
      }
      for(const bb of G.buildings.slice()){
        if(bb===t||bb.owner!==owner||bb.hp<=0) continue;
        const bc=buildingCenter(bb);
        // здания: огонь долетает до 3 КЛЕТОК от точки удара (в тайловых координатах —
        // в изометрии пиксельная дистанция по оси ≠ тайловая)
        const bt2=pxToTile(bc.x,bc.y);
        if(Math.hypot(bt2.x-hitT.x,bt2.y-hitT.y)<=3) dragonSplash(bb,owner);
      }
    }
  }
}
function dragonSplash(e,owner){
  const dmg=Math.max(1, UNIT.dragon.splash-armorOf(e));
  e.hp-=dmg; if(isBuilding(e)) e.lastHit=G.time;
  const c=entCenter(e); floaty(c.x,c.y-26,'-'+dmg,'#ff9a4a');
  if(e.hp<=0) destroyEntity(e,2);   // урон нейтральный: статистики убийцы нет
}

// нейтральная сторона (разбойники): без экономики/победа-поражения — только данные для unitTick
const NEUTRAL = {id:2,isBot:false,name:'Разбойники',res:{w:0,s:0,i:0,f:1},popMax:0,trainQ:[],gatherMult:1};
const RESN = {w:'Дерево', s:'Камень', i:'Железо', f:'Еда'};
const START_RES = {w:200, s:100, i:50, f:150};
const BASE_CAP = 1000;
const PEASANT_INTERVAL = 15;
const AUTO_PEASANT_CAP = 10;                       // авто-прирост Цитадели — только до 10 крестьян
const PEASANT_RECRUIT = {cost:{f:50}, time:10};    // ручное «Привлечь крестьянина»
function canRecruitPeasant(pid){
  const p=G.players[pid];
  if(p.res.f<=0 || !canAfford(pid,PEASANT_RECRUIT.cost)) return false;
  if(!b0(pid)) return false;
  return totalSouls(pid)+p.trainQ.length < p.popMax;   // жильё/лимит населения по-прежнему нужен
}
function recruitPeasant(pid){
  if(!canRecruitPeasant(pid)) return false;
  const p=G.players[pid];
  payCost(pid,PEASANT_RECRUIT.cost);
  p.trainQ.push({type:'peasant', left:PEASANT_RECRUIT.time, src:b0(pid).id});
  return true;
}
const FOOD_PER_UNIT = 0.1;   // 1 еда / 10 сек на душу
const PROJ_SPEED = 12;
const TILEPX = TW/2;         // ~32 px на тайл по оси
// Ограничение месторождений: каждый тайл леса/скал/жилы имеет запас («жизнь»).
// Крестьянин добывает строго из тайла, к которому его поставили; тайл с нулевым
// запасом превращается в траву (объект исчезает). Здания-сдатчики (лесопилка,
// каменоломня, рудник) ЁМКОСТИ НЕ ИМЕЮТ — в них просто сдают добытое.
// Ферма (пашня) не истощается.

/* ---------- утилиты ---------- */
function isBuilding(e){ return e && e.fp!==undefined; }
function buildingCenter(b){ const t=tileToPx(b.tx+(b.fp-1)/2, b.ty+(b.fp-1)/2); return {x:t.x, y:t.y+TH/2}; }
// «дверь разгрузки» донжона — ТЫЛЬНАЯ сторона (от противника к своему углу),
// за блокирующим кольцом: крестьяне обходят замок и сдают ресурсы с другой стороны.
// ВАЖНО: точка лежит ВНЕ кольца (+1 тайл во все стороны, см. addBuilding) —
// иначе цель внутри блокировки, путь к ней не строится и крестьянин разгружается
// где стоит (с фронта). P0: кольцо tx-1..tx+fp -> дверь tx-2; P1 — зеркально.
function keepDropDoor(k, pid){
  const d=(pid===0)?-2:k.fp+1;
  return {tx:k.tx+d, ty:k.ty+d};
}
function entCenter(e){ return isBuilding(e)?buildingCenter(e):{x:e.x, y:e.y}; }
function armorOf(e){ return isBuilding(e) ? (BUILD[e.type].armor||0) : UNIT[e.type].armor; }
/* ---------- ЛАНДШАФТ (ТЗ-5) ----------
   Лес и скалы непроходимы, но их КРАЙ — реальная тактическая позиция:
   • укрываешься впритык к лесу — стрелковый урон по тебе меньше на 25%;
   • стоишь плечом к скале/жиле — «возвышенность», обзор +2 тайла.
   Симметрично: правило честное и для игрока, и для бота. */
const FOREST_COVER=0.25, HIGH_GROUND_VIS=2;
/* Мораль (ТЗ-6): <30% HP — срыв и отход к донжону на 6с, ускоренным шагом;
   повторный срыв возможен только после восстановления выше 55%. */
const MORALE_RUN=6, MORALE_SPRINT=1.35;
function terrainAtTile(x,y){ return (x<0||y<0||x>=MAP||y>=MAP) ? -1 : G.map[y*MAP+x]; }
function adjacentTo(u, kind){ const t=uTile(u), cx=Math.round(t.x), cy=Math.round(t.y);
  return terrainAtTile(cx+1,cy)===kind||terrainAtTile(cx-1,cy)===kind||
         terrainAtTile(cx,cy+1)===kind||terrainAtTile(cx,cy-1)===kind; }
function nearForest(u){ return adjacentTo(u,TERRAIN.FOREST); }
// возвышенность — соседство со скалой ИЛИ железной жилой (обе каменные гряды)
function onHighGround(u){ const t=uTile(u), cx=Math.round(t.x), cy=Math.round(t.y);
  const k=terrainAtTile(cx+1,cy), k2=terrainAtTile(cx-1,cy), k3=terrainAtTile(cx,cy+1), k4=terrainAtTile(cx,cy-1);
  return k===TERRAIN.ROCK||k2===TERRAIN.ROCK||k3===TERRAIN.ROCK||k4===TERRAIN.ROCK||
         k===TERRAIN.IRON||k2===TERRAIN.IRON||k3===TERRAIN.IRON||k4===TERRAIN.IRON; }

/* ---------- ПОГОДА (ТЗ-12) ----------
   Ясно / дождь / туман, меняются случайно раз в ~минуту. Эффекты глобальные
   и одинаковые для обеих сторон (честно): дождь режет дальность стрелков и
   скорость, туман — обзор. Зонтик/крыша не помогают — это поле боя. */
function weatherVision(){ return (G.weather && G.weather.kind==='fog') ? 0.5 : 1; }
function weatherSpeed(){ return (G.weather && G.weather.kind==='rain') ? 0.85 : 1; }
function weatherRangeMul(){ return (G.weather && G.weather.kind==='rain') ? 0.8 : 1; }
function weatherTick(dt){
  const w=G.weather; if(!w) return;
  w.timer-=dt;
  if(w.timer<=0){
    const kinds=['clear','clear','clear','rain','fog'];   // чаще ясно, чтобы непогода была событием
    w.kind=kinds[rnd(0,kinds.length-1)|0]; w.timer=rnd(45,95);
    if(w.kind==='rain') banner('Дождь: стрелки бьют ближе, всё вязнет в грязи','#8fb7d6',3.5);
    else if(w.kind==='fog') banner('Туман: обзор резко хуже у обеих сторон','#c9cfd6',3.5);
  }
}
function b0(pid){ return pid===0 ? G.keep0 : G.keep1; }
function storageCap(pid){ let cap=BASE_CAP; for(const b of G.buildings) if(b.owner===pid&&b.built&&BUILD[b.type].store) cap+=BUILD[b.type].store; return cap; }
function addResource(pid,res,amt){ const p=G.players[pid]; const m=p.gatherMult||1; p.res[res]=Math.min(storageCap(pid), p.res[res]+amt*m); }
function canAfford(pid,cost){ const r=G.players[pid].res; return (!cost.w||r.w>=cost.w)&&(!cost.s||r.s>=cost.s)&&(!cost.i||r.i>=cost.i)&&(!cost.f||r.f>=cost.f); }
function payCost(pid,cost){ const r=G.players[pid].res; if(cost.w)r.w-=cost.w; if(cost.s)r.s-=cost.s; if(cost.i)r.i-=cost.i; if(cost.f)r.f-=cost.f; }

/* ---------- создание ---------- */
// «Жизнь» тайла-месторождения (ед. ресурса). Баланс: здание вырабатывает своё
// окружение за 4–6 минут активной работы — экономика выталкивает игрока
// осваивать карту (в матче 15–25 мин истощение реально и заметно).
//  лес      150 ед. на тайл (соло-рубщик ~2 ед./с ≈ минута на тайл)
//  скалы    100 ед. (сдать можно только в каменоломню)
//  железо    70 ед. (дефицитнее — кончается первым; сдача только в рудник)
// Месторождение кончается — тайл становится травой. Ферма (пашня) не истощается.
const TILE_YIELD = { 2:150, 3:100, 4:70 };  // лес/скалы/железо: ед. ресурса на тайл
function makeGame(map){
  const dep=new Float32Array(MAP*MAP);
  for(let i=0;i<MAP*MAP;i++) dep[i]=TILE_YIELD[map[i]]||0;
  return {
    map, deposit:dep, _groundDirty:false,
    time:0, over:false, winner:null, nextId:1,
    banner:null,   // крупная экранная плашка фазы партии (рисует render.js): {text,color,until,dur}
    // Фаза ОСАДЫ бота (машинное состояние — см. bot.js/botSiege):
    //   phase 'none' → армия заново нарастает; при готовности бот выставляет
    //   лагерь-сбор ('rally'), предупреждает игрока, затем идёт на штурм ('assault').
    //   После отражения (армия редет) — снова 'none': получается волна за волной.
    siege:{phase:'none', rally:null, timer:0, warned:false, wave:0, nextWave:0},
    ruins:[],   // «Древние каменоломни» — захватываемые точки (см. placeRuins/ruinsTick)
    treasures:[],   // Сундуки сокровищ — разовая награда за стойку у сундука (см. treasureTick)
    bandits:null,  // Лагерь Разбойников в центре (placeBanditCamp/banditCampTick)
    dragonTimer:rnd(480,720), dragonWarn:[],   // событие «Налёт дракона»: таймер + предупреждения за 5с
    up:{0:{blade:0,tools:0,masonry:0},1:{blade:0,tools:0,masonry:0}},   // улучшения Кузницы
    buildingAt:new Int32Array(MAP*MAP),
    buildings:[], buildingsById:{}, units:[], unitsById:{}, projs:[], floaties:[], booms:[],
    // визуал разрушений: rubble — щебень на месте снесённого здания (лежит до
    // конца матча, перекрывается новой постройкой), shards/puffs — частицы,
    // dying — «гибнущие» здания: спрайт проседает в дым ~1с, затем оседает щебень
    rubble:[], shards:[], puffs:[], dying:[],
    keep0:null, keep1:null,
    players:{
      0:{id:0,isBot:false,name:'Вы',res:{w:200,s:100,i:50,f:150},popMax:5,peasantTimer:PEASANT_INTERVAL,trainQ:[],supplyBonus:0,fogExplored:new Uint8Array(MAP*MAP),fogVisible:new Uint8Array(MAP*MAP)},
      1:{id:1,isBot:true,name:'Противник',res:{w:200,s:100,i:50,f:150},popMax:5,peasantTimer:PEASANT_INTERVAL,trainQ:[],supplyBonus:0,fogExplored:new Uint8Array(MAP*MAP),fogVisible:new Uint8Array(MAP*MAP)},
    },
    bot:{state:'econ',timer:0},
    stats:{0:{built:0,killed:0,lost:0,wallsBuilt:0},1:{built:0,killed:0,lost:0,wallsBuilt:0}},
    // история матча для графика финального экрана: сэмпл раз в HIST_DT сек
    // {t, e0/e1 — суммарные ресурсы, a0/a1 — армии}. Пустой до первого сэмпла.
    hist:[], histNext:0,
    // погода поля: kind 'clear'|'rain'|'fog', timer — до следующей смены
    weather:{kind:'clear', timer:rnd(40,80)},
  };
}
function addBuilding(pid, type, tx, ty){
  const def=BUILD[type];
  // «Каменная кладка»: стены и башни строятся с +30% maxHp за уровень
  const hpMul=(pid<2 && (type==='wall'||type==='tower'||type==='cannon')) ? 1+0.3*(G.up[pid].masonry||0) : 1;
  const b={id:G.nextId++, type, owner:pid, tx, ty, fp:def.fp, hp:def.hp*hpMul, maxHp:def.hp*hpMul,
    built:type==='keep', buildLeft:type==='keep'?0:def.time, lastHit:-99, _cd:0, up:0, upT:0,   // up — уровень усиления башни/канонирки (FORT_UP); upT — оставшееся время стройки усиления
    rot:def.img2 ? (G.players[pid].isBot ? (Math.random()<.5?1:0) : ((typeof Game!=='undefined'&&Game.wallRot)|0)) : 0};   // ориентация стены/ворот
  G.buildings.push(b); G.buildingsById[b.id]=b;
  if(G) G.pathVer=(G.pathVer||0)+1;   // все проложенные пути устарели — новое здание могло встать поперёк
  for(let x=tx;x<tx+def.fp;x++) for(let y=ty;y<ty+def.fp;y++) G.buildingAt[y*MAP+x]=b.id;
  // донжон: арт заметно больше логических 2×2 — добавляем блокирующее кольцо
  // (+1 тайл во все стороны), чтобы юниты не проходили сквозь стены крепости
  if(type==='keep'){
    for(let x=tx-1;x<=tx+def.fp;x++) for(let y=ty-1;y<=ty+def.fp;y++){
      if(x<0||y<0||x>=MAP||y>=MAP) continue;
      const i=y*MAP+x; if(!G.buildingAt[i]) G.buildingAt[i]=-b.id;   // отрицательный id = только блокирует
    }
  }
  if(def.pop) G.players[pid].popMax+=def.pop;
  if(pid<2 && type==='wall') G.stats[pid].wallsBuilt++;
  if(pid<2 && type==='tower') G.stats[pid].towers=(G.stats[pid].towers||0)+1;   // «победа без башен» считается по постройкам за матч
  if(pid<2 && b.built) G.stats[pid].built++;
  return b;
}
function addUnit(pid, type, tx, ty, homeB){
  const def=UNIT[type];
  const pt=tileToPx(tx,ty);
  const u={id:G.nextId++, type, owner:pid, x:pt.x, y:pt.y, hp:def.hp, maxHp:def.hp,
    order:{kind:'idle'}, path:null, needsPath:true, pathTimer:Math.random()*.5, target:null, atkCd:0,
    facing:1, anim:'idle', animT:Math.random()*10, frame:0, carry:null, jobB:null, workT:0,
    home:homeB||b0(pid), _healCd:0};
  G.units.push(u); G.unitsById[u.id]=u;
  return u;
}
function peasantCount(pid){ let n=0; for(const u of G.units) if(u.type==='peasant'&&u.owner===pid) n++; return n; }
function armyCount(pid){ let n=0; for(const u of G.units) if(u.owner===pid&&!UNIT[u.type].worker) n++; return n; }
function totalSouls(pid){ return peasantCount(pid)+armyCount(pid); }

/* ---------- размещение зданий ---------- */
function hasAdjacentTile(tx,fp,ty,type){
  for(let x=tx-1;x<=tx+fp;x++) for(let y=ty-1;y<=ty+fp;y++){
    if(x<0||y<0||x>=MAP||y>=MAP) continue;
    if(x>=tx&&x<tx+fp&&y>=ty&&y<ty+fp) continue;
    if(G.map[y*MAP+x]===type) return true;
  }
  return false;
}
function terrainUnder(tx,fp,ty,type){
  for(let x=tx;x<tx+fp;x++) for(let y=ty;y<ty+fp;y++) if(G.map[y*MAP+x]===type) return true;
  return false;
}
// Правила размещения построек. Любое строение можно ставить ТОЛЬКО в пределах
// BUILD_PEASANT_R клеток от своего крестьянина (расстояние по тайлам от любой
// клетки фундамента до крестьянина). Так стройка привязана к присутствию рабочих.
const BUILD_PEASANT_R=5;
function peasantNearSite(pid,tx,ty,fp){
  const r2=BUILD_PEASANT_R*BUILD_PEASANT_R;
  for(const u of G.units){
    if(u.type!=='peasant'||u.owner!==pid||u.hp<=0) continue;
    const t=uTile(u);
    // ближайшая точка прямоугольника фундамента к тайлу крестьянина
    const nx=Math.max(tx,Math.min(t.x,tx+fp-1));
    const ny=Math.max(ty,Math.min(t.y,ty+fp-1));
    const dx=t.x-nx, dy=t.y-ny;
    if(dx*dx+dy*dy<=r2) return true;
  }
  return false;
}
// Место физически пригодно (границы, свободно, рельеф) — БЕЗ учёта присутствия
// рабочего. Отдельно от canPlace, чтобы UI мог подсказать «нужен крестьянин рядом»,
// отличив его от занятости/рельефа.
function placeTerrainOk(type,tx,ty){
  const def=BUILD[type];
  if(tx<0||ty<0||tx+def.fp>MAP||ty+def.fp>MAP) return false;
  for(let x=tx;x<tx+def.fp;x++) for(let y=ty;y<ty+def.fp;y++){
    if(G.buildingAt[y*MAP+x]) return false;
    const t=G.map[y*MAP+x];
    if(t===TERRAIN.FOREST||t===TERRAIN.ROCK||t===TERRAIN.IRON||t===TERRAIN.WATER) return false;
  }
  if(def.needT && !terrainUnder(tx,def.fp,ty,def.needT)) return false;
  return true;
}
function canPlace(pid,type,tx,ty){
  if(!placeTerrainOk(type,tx,ty)) return false;
  if(!peasantNearSite(pid,tx,ty,BUILD[type].fp)) return false;
  return true;
}
function tryPlace(pid,type,tx,ty){
  // «Выживание»: добыча ресурсов закрыта — экономические добытчики не строятся
  if(G.noGather && pid===0 && (type==='farm'||type==='sawmill'||type==='quarry'||type==='ironsite')){
    const p=tileToPx(tx,ty); floaty(p.x,p.y-40,'Добыча закрыта: ресурсы — за круги','#ff9b9b');
    return null;
  }
  if(!canPlace(pid,type,tx,ty) || !canAfford(pid,BUILD[type].cost)) return null;
  payCost(pid,BUILD[type].cost);
  const b=addBuilding(pid,type,tx,ty);
  if(Game&&Game.sound) Game.sound.click();
  // переназначить свободных крестьян (только простаивающих: добыча/ремонт/приказы — вечные)
  for(const u of G.units) if(u.type==='peasant'&&u.owner===pid&&u.jobB==null&&u.order.kind==='idle') assignWorker(u);
  return b;
}

/* ---------- найм ---------- */
const UNIT_REQ = {spearman:'barracks', archer:'barracks', swordsman:'barracks', ram:'siege', catapult:'siege', medic:'camp'};

/* ================= СНАБЖЕНИЕ АРМИИ (очки найма) =================
   Армия ограничена не только едой/жильём: «снабжение» растёт со временем
   (+1 каждые SUPPLY_INTERVAL секунд партии). Ранний «олл-ин» и поздние орды
   из 200 юнитов одинаково невозможны; тяжёлые юниты стоят дороже лёгких. */
const SUPPLY_BASE=10, SUPPLY_INTERVAL=30, SUPPLY_MAX=30;
const SUPPLY_COST={spearman:1, archer:1, swordsman:2, ram:3, catapult:3, medic:2};
function supplyCap(pid){
  const bonus=(G.players[pid]&&G.players[pid].supplyBonus)||0;
  return Math.min(SUPPLY_MAX, SUPPLY_BASE+Math.floor(G.time/SUPPLY_INTERVAL)+bonus);
}
function armySupply(pid){
  let s=0;
  for(const u of G.units) if(u.owner===pid&&u.hp>0&&!UNIT[u.type].worker) s+=SUPPLY_COST[u.type]||1;
  for(const q of G.players[pid].trainQ) s+=SUPPLY_COST[q.type]||1;
  return s;
}

function canTrainUnit(pid,type){
  const def=UNIT[type]; if(def.worker) return false;
  const need=UNIT_REQ[type]; if(need && !hasBuilt(pid,need)) return false;
  if(G.players[pid].res.f<=0) return false;
  // нужен свободный крестьянин, которого найм «заберёт» (каждый в очереди резервирует одного)
  if(peasantCount(pid) - G.players[pid].trainQ.length < 1) return false;
  if(armySupply(pid)+(SUPPLY_COST[type]||1) > supplyCap(pid)) return false;   // снабжение исчерпано
  if(!canAfford(pid,def.cost)) return false;
  return true;
}
function hasBuilt(pid,type){ for(const b of G.buildings) if(b.owner===pid&&b.type===type&&b.built) return b; return null; }
function trainStart(pid, unitType){
  if(!canTrainUnit(pid,unitType)) return false;
  const p=G.players[pid], def=UNIT[unitType];
  payCost(pid,def.cost);
  const src=hasBuilt(pid, UNIT_REQ[unitType]) || b0(pid);
  p.trainQ.push({type:unitType, left:def.time, src:src.id});
  return true;
}
function queueTick(p, dt){
  if(!p.trainQ.length) return;
  const famine=p.res.f<=0;
  const item=p.trainQ[0];
  item.left-=dt*(famine?0.4:1);
  if(item.left<=0){
    p.trainQ.shift();
    const home=G.buildingsById[item.src]||b0(p.id);
    // спавн ПЕРЕД зданием через 1 пустую клетку (в изометрии передний угол — вниз экрана, там
    // юнит рисуется поверх здания и его видно); у донжона — за блокирующим кольцом.
    const fx=home.tx+home.fp, fy=home.ty+home.fp;
    const pad=home.type==='keep'?1:0;
    const gap=home.type==='keep'?0:1;   // между зданием и воином — 1 свободная клетка
    let sx=fx+pad+gap, sy=fy+pad+gap;
    if(!tilePassable(sx,sy,p.id)){
      for(const [dx,dy] of [[1,0],[0,1],[2,0],[0,2],[-1,1],[1,-1],[2,1],[1,2],[3,0],[0,3]]){
        if(tilePassable(fx+pad+gap+dx,fy+pad+gap+dy,p.id)){ sx=fx+pad+gap+dx; sy=fy+pad+gap+dy; break; }
      }
    }
    // джиттер только «вперёд к зрителю» (+tx/+ty): иначе юнит оказывается за
    // передним краем фундамента и здание рисует его с собой сверху (его не видно)
    const u=addUnit(p.id,item.type, sx+rnd(0,.45), sy+rnd(0,.45), home);
    if(UNIT[item.type].worker){
      // привлечённый крестьянин (кнопка Цитадели): сразу идёт работать
      assignWorker(u);
    } else {
      // найм воина забирает крестьянина: удаляем одного свободного
      let freed=false;
      for(const v of G.units){ if(v.owner===p.id&&v.type==='peasant'&&v.jobB==null){ destroySilent(v); freed=true; break; } }
      if(!freed){ for(const v of G.units){ if(v.owner===p.id&&v.type==='peasant'){ v.jobB=null; destroySilent(v); break; } } }
      if(p.id===1){ u.order={kind:'gather', tx:home.tx, ty:home.ty+home.fp+1}; u.needsPath=true; }
    }
  }
}
function clearBuildingTiles(e){
  // чистим и блокирующее кольцо донжона (хранится как -id)
  const ring=e.type==='keep'?1:0;
  for(let x=e.tx-ring;x<e.tx+e.fp+ring;x++) for(let y=e.ty-ring;y<e.ty+e.fp+ring;y++){
    if(x<0||y<0||x>=MAP||y>=MAP) continue;
    if(G.buildingAt[y*MAP+x]===e.id||G.buildingAt[y*MAP+x]===-e.id) G.buildingAt[y*MAP+x]=0;
  }
}
function destroySilent(e){
  if(isBuilding(e)){
    clearBuildingTiles(e);
    if(e.type==='tower') releaseGarrison(e);   // гарнизон выходит наружу
    G.buildings=G.buildings.filter(b=>b!==e); delete G.buildingsById[e.id];
    G.pathVer=(G.pathVer||0)+1;   // снос/смерть здания тоже открывает новые маршруты
  } else { G.units=G.units.filter(u=>u!==e); delete G.unitsById[e.id]; }
}

/* ---------- приказы ---------- */
function issueMove(units, tx, ty, attackMove){
  const n=units.length, cols=Math.ceil(Math.sqrt(n));
  units.forEach((u,i)=>{
    const cx=Math.round(tx)+(i%cols)-(cols>>1);
    const cy=Math.round(ty)+((i/cols)|0)-(cols>>1);
    u.target=null;
    if(attackMove){ u.order={kind:'amove', tx:cx, ty:cy}; }
    else if(u.type==='peasant'){ u.order={kind:'move', tx:cx, ty:cy}; u.jobB=null; u._back=null; }
    else u.order={kind:'move', tx:cx, ty:cy};
    u.path=null; u.needsPath=true;
  });
}
function issueAttackUnits(units, target){
  for(const u of units){
    // осадные орудия атакуют только здания/стены (по ТЗ)
    if(UNIT[u.type].siegeOnly && !isBuilding(target)) continue;
    // в воздухе бьёт только дальний бой/осадные; ближним приказ игнорируем
    if(!isBuilding(target) && target.flying && !canHitAir(u)) continue;
    u.order={kind:'attack', tid:target.id}; u.target=target; u.path=null; u.needsPath=true;
  }
}
function issueStand(units){ for(const u of units){ u.garrisonB=null; u.order={kind:'stand'}; u.target=null; u.path=null; u.needsPath=true; } }
/* --- гарнизон башни: лучник заходит внутрь (становится невидимым), башня стреляет --- */
function towerGarrison(b){ let n=0; for(const u of G.units) if(u.garrisonB===b.id) n++; return n; }
/* Вместимость гарнизона башни = её уровень усиления: ур.1 — 1 лучник,
   ур.2 — 2, ур.3 — 3 (см. усиление башен). Прочие здания — как в BUILD.
   Раньше «в лоб» читать BUILD[..].garrisonMax нельзя: оно не учитывало уровень. */
function garrisonCap(b){
  if(b && b.type==='tower') return (b.up||0)+1;
  return b ? (BUILD[b.type].garrisonMax||0) : 0;
}
function issueGarrison(archers, b){
  const max=garrisonCap(b); let put=0;
  for(const u of archers){
    if(u.type!=='archer'||u.owner!==b.owner||u.garrisonB) continue;
    if(towerGarrison(b)>=max) break;
    u.garrisonB=b.id; u.target=null; u.carry=null; u.path=null;
    u.order={kind:'garrison', bid:b.id}; put++;
  }
  return put>0;
}
function releaseGarrison(b){
  // вывести гарнизон на ближайший проходимый тайл у башни
  for(const u of G.units) if(u.garrisonB===b.id){
    u.garrisonB=null; u.order={kind:'idle'}; u.path=null; u.needsPath=true;
    outer: for(let r=1;r<=4;r++) for(let dx=-r;dx<=r;dx++) for(let dy=-r;dy<=r;dy++){
      if(Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
      const tx=b.tx+dx, ty=b.ty+dy;
      if(tilePassable(tx,ty,u.owner)){ const p=tileToPx(tx,ty); u.x=p.x; u.y=p.y; break outer; }   // та же конвенция, что у stepAlong
    }
  }
}
function issuePatrol(units, tx, ty){
  for(const u of units){
    const s=uTile(u);
    // патруль между текущей позицией и указанной точкой
    u.order={kind:'patrol', ax:Math.round(s.x), ay:Math.round(s.y), bx:tx, by:ty, alt:0};
    u.target=null; u.path=null; u.needsPath=true;
  }
}

/* ---------- поиск пути / движение ---------- */
function uTile(u){ return pxToTile(u.x,u.y); }
function ensurePath(u){
  const o=u.order;
  let tx,ty;
  if(o.kind==='attack'||o.kind==='defend'){
    const t=u.target||(o.tid!=null?G.unitsById[o.tid]:null);
    if(!t||t.hp<=0){ if(o.kind==='defend') return; u.target=null; u.order={kind:'idle'}; return; }
    u.target=t;
    if(isBuilding(t)){ tx=t.tx; ty=t.ty; } else { const tt=pxToTile(t.x,t.y); tx=Math.round(tt.x); ty=Math.round(tt.y); }
  } else if(o.kind==='move'||o.kind==='amove'){ tx=o.tx; ty=o.ty; }
  else if(o.kind==='flee'){ tx=o.tx; ty=o.ty; }   // паника: марш к знамени
  else if(o.kind==='patrol'){
    if(u.target && u.target.hp>0){ if(isBuilding(u.target)){tx=u.target.tx;ty=u.target.ty;} else {const tt=pxToTile(u.target.x,u.target.y); tx=Math.round(tt.x); ty=Math.round(tt.y);} }
    else { tx=o.alt?o.bx:o.ax; ty=o.alt?o.by:o.ay; }
  }
  else if(o.kind==='work'){ const b=G.buildingsById[u.jobB]; if(!b){assignWorker(u);return;} tx=b.tx; ty=b.ty; }
  else if(o.kind==='gather'){ tx=o.ti%MAP; ty=(o.ti/MAP)|0; }
  else if(o.kind==='deliver'){ const b=G.buildingsById[u._store]; if(!b){u.order={kind:'idle'};return;}
    if(b.type==='keep'){ const dd=keepDropDoor(b,u.owner); tx=dd.tx; ty=dd.ty; }   // выгрузка с ТЫЛЬНОЙ стороны замка
    else { tx=b.tx; ty=b.ty; } }
  else if(o.kind==='repair'){ const b=G.buildingsById[o.bid]; if(!b){u.order={kind:'idle'};return;} tx=b.tx+b.fp; ty=b.ty+b.fp; }   // цель — тайл перед зданием
  else if(o.kind==='guard'){ tx=o.hx; ty=o.hy; }
  else if(o.kind==='heal'){
    // лекарь: идти к раненому; цель умерла/вылечился — сброс на поиск
    const t=u.target||(o.tid!=null?G.unitsById[o.tid]:null);
    if(!t||t.hp<=0||t.hp>=t.maxHp){ u.target=null; u.order={kind:'idle'}; return; }
    u.target=t; const tt=pxToTile(t.x,t.y); tx=Math.round(tt.x); ty=Math.round(tt.y);
  }
  else if(o.kind==='hold'){ tx=o.tx; ty=o.ty; }   // осада: марш к точке сбора
  else if(o.kind==='kite'){
    // кайтинг: точка «в 2 тайлах прочь от цели» — переплетается заново при каждом
    // ensurePath, поэтому лучник пятится именно ОТ преследователя, а не по фиксированной точке
    const t=u.target||(o.tid!=null?G.unitsById[o.tid]:null);
    if(!t||t.hp<=0){ u.target=null; u.order={kind:'idle'}; return; }
    u.target=t; const c=entCenter(t);
    let dx=u.x-c.x, dy=u.y-c.y; const d=Math.hypot(dx,dy)||1;
    const et=pxToTile(c.x+dx/d*2*TILEPX, c.y+dy/d*2*TILEPX);
    tx=Math.round(et.x); ty=Math.round(et.y);
  }
  else return;
  const s=uTile(u);
  const path=findPath(s.x, s.y, tx, ty, u.owner);
  if(path && path.length>1){ u.path=path.slice(1); } else { u.path=[]; }
  u._pv=G.pathVer|0;   // метка «путь сплетён на текущей версии карты» (см. stepAlong)
  u.needsPath=false; u.pathTimer=rnd(1.2,1.8);
}
// стоит ли юнит В непроходимой клетке (здание построили поверх / протолкнули)? — вытолкнуть
function unstickUnit(u){
  const s0=uTile(u);
  if(tilePassable(s0.x,s0.y,u.owner)) return false;
  for(let r=1;r<=3;r++)
    for(let dx=-r;dx<=r;dx++) for(let dy=-r;dy<=r;dy++){
      if(Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;   // только периметр текущего кольца
      if(tilePassable(s0.x+dx,s0.y+dy,u.owner)){
        const p=tileToPx(s0.x+dx,s0.y+dy); u.x=p.x; u.y=p.y;
        u.path=null; u.needsPath=true; return true;
      }
    }
  return true;   // выбраться некуда (полностью замурован) — не толкаемся
}
/* Коллизия юнит↔здание: юнит не входит в здание и не стоит вплотную к нему —
   его корпус в буфере BLD_CLEAR тайла от фундаментов. Блокировка тайлов
   (tilePassable) не спасает: в изометрии центр тайла основания ≠ центр экрана,
   юнит «впритык» визуально внутри спрайта. Выталкивание — чистая позиция,
   порядок юнитов не важен (здания неподвижны). Гарнизон башни стоит «внутри»
   намеренно — его не трогаем. Донжон уже блокирует кольцо +1 тайла, этого
   достаточно (у его стены толкатель упрётся в свою же блокировку). */
const BLD_CLEAR=0.5;   // тайлов
function buildingCollision(){
  const bs=G.buildings;
  if(!bs.length) return;
  for(const u of G.units){
    if(u.garrisonB||u.flying||(UNIT[u.type]&&UNIT[u.type].flying)||u.hp<=0) continue;
    const t=uTile(u);
    for(const b of bs){
      if(b.owner===u.owner&&b.type==='gate') continue;   // свои ворота юнит проходит сам
      // ближайшая точка «прямоугольника влияния» фундамента к позиции юнита (в тайлах)
      // «Прямоугольник фундамента» по КРАЯМ тайлов (тайл 1×1 с центром на целой
      // координате): соседний центр стоит ровно в BLD_CLEAR от края — естественная
      // точка покоя у стены, её не трогаем; всё, что ближе — выталкиваем наружу.
      const X0=b.tx-0.5, X1=b.tx+b.fp-0.5, Y0=b.ty-0.5, Y1=b.ty+b.fp-0.5;
      const rx=clamp(t.x,X0,X1), ry=clamp(t.y,Y0,Y1);       // ближайшая точка прямоугольника
      const vx=t.x-rx, vy=t.y-ry, d=Math.hypot(vx,vy);
      let fx, fy;
      if(d<1e-6){
        // Юнит В прямоугольнике (здание поставили поверх) — вытолкнуть к ближайшей
        // грани и встать на BLD_CLEAR от неё (как снаружи, иначе бы залип внутри).
        const dl=t.x-X0, dr=X1-t.x, dtp=t.y-Y0, db=Y1-t.y, m=Math.min(dl,dr,dtp,db);
        if(m===dl){ fx=X0-BLD_CLEAR; fy=t.y; }
        else if(m===dr){ fx=X1+BLD_CLEAR; fy=t.y; }
        else if(m===dtp){ fx=t.x; fy=Y0-BLD_CLEAR; }
        else { fx=t.x; fy=Y1+BLD_CLEAR; }
      } else {
        if(d>=BLD_CLEAR-1e-4) continue;                     // далеко или ровно на границе покоя — не дёргаем
        const s=(BLD_CLEAR-d)/d;                            // масштаб до контакта (без овершутов)
        fx=t.x+vx*s; fy=t.y+vy*s;
      }
      // не протараним сквозь непроходимое (чужая стена/башня/лес/вода): иначе бойца
      // закинет через забор в закрытый двор. Не выходит по нормали — скользим по
      // осям; не выходит никак — в этом тике стоит как есть (упрётся в препятствие).
      const free=(qx,qy)=>tilePassable(Math.round(qx),Math.round(qy),u.owner);
      if(free(fx,fy)){ const p=tileToPx(fx,fy); u.x=p.x; u.y=p.y; }
      else if(free(fx,t.y)){ const p=tileToPx(fx,t.y); u.x=p.x; u.y=p.y; }
      else if(free(t.x,fy)){ const p=tileToPx(t.x,fy); u.x=p.x; u.y=p.y; }
      else continue;
      u.path=null; u.needsPath=true;                        // маршрут сквозь здание неактуален
    }
  }
}
function stepAlong(u, dt, speedTiles){
  // юнит оказался внутри здания/камня — вытолкнуть наружу и переплести путь
  if(unstickUnit(u)){ u.anim='idle'; return false; }
  if(!u.path||!u.path.length){ u.anim='idle'; return true; }
  // здание построили/снесли ПОСЛЕ прокладки пути — маршрут устарел, переплести
  if(u._pv!==(G.pathVer|0)){ u._pv=G.pathVer|0; u.needsPath=true; u.path=null; return false; }
  const node=u.path[0];
  // узел пути стал непроходим (стеной перекрыли)? — не идём сквозь здание, переплетаем
  if(!tilePassable(node[0],node[1],u.owner)){ u.needsPath=true; u.path=null; return false; }
  const pt=tileToPx(node[0],node[1]);
  let dx=pt.x-u.x, dy=pt.y-u.y; const d=Math.hypot(dx,dy);
  const step=speedTiles*TILEPX*dt;
  if(d<=step||d<1){
    u.x=pt.x; u.y=pt.y; u.path.shift();
    if(u.path.length && !tilePassable(u.path[0][0],u.path[0][1],u.owner)){ u.needsPath=true; u.path=null; return false; }
    if(!u.path.length){ return true; }
  } else {
    // движение посимвольно: юнит физически не входит в занятую/запрещённую клетку
    const nx=u.x+dx/d*step, ny=u.y+dy/d*step;
    const nt=pxToTile(nx,ny);
    if(tilePassable(Math.round(nt.x),Math.round(nt.y),u.owner)){ u.x=nx; u.y=ny; }
    else {
      // скользим вдоль препятствия по свободной оси, вместо «залезания на спрайт»
      const t1=pxToTile(nx,u.y), t2=pxToTile(u.x,ny);
      if(tilePassable(Math.round(t1.x),Math.round(t1.y),u.owner)) u.x=nx;
      else if(tilePassable(Math.round(t2.x),Math.round(t2.y),u.owner)) u.y=ny;
      else { u.needsPath=true; u.path=null; }   // тупик — переплести маршрут
    }
    if(Math.abs(dx)>2) u.facing=dx<0?-1:1; u.anim='walk';
  }
  return false;
}

/* ---------- урон ---------- */
function floaty(x,y,text,color){ G.floaties.push({x,y,text,color,life:1.1}); }
/* Числа урона (Ф-2): удары по ОДНОЙ цели складываются в один «росчерк», пока
   он ещё виден — в свалке из 20 юнитов вместо каши минусов читается суммарный
   урон по каждому. Новый росчерк начинается, когда прошлый догорает (<0.35с),
   то есть после паузы ~0.75с — «залп» и «одиночный удар» различимы. */
function dmgFloaty(def,dmg,isRanged){
  const c=entCenter(def);
  const f=def._df;
  if(f&&f.life>0.35){ f.amt+=dmg; f.text='-'+f.amt; f.big=f.amt>=40; f.x=c.x; f.y=c.y-22; return; }
  const nf={x:c.x,y:c.y-22,text:'-'+dmg,color:isRanged?'#ffd77a':'#ff6b5e',life:1.1,amt:dmg,big:dmg>=40};
  G.floaties.push(nf); def._df=nf;
}
// крупная экранный плашкой по центру (фаза партии); рисует render.js поверх тумана
function banner(text,color,dur){ G.banner={text, color:color||'#ffd77a', dur:dur||4, t0:G.time}; }
/* Боевые звуки с ТРОТТЛИНГОМ: в бою эффекты идут пачками (десятки ударов в
   тик) — не даём им наложить друг на друга. Минимальный зазор по каждому
   эффекту; время — игровое (G.time), на паузе звуки и не должны играть. */
const SND_GAP={hit:0.09, shoot:0.06, siege:0.55, breath:1.3, die:0.10, coin:0.6};
function sndFx(name){
  if(!G || !Game || !Game.sound || !Game.sound[name]) return;
  if(G.time-(SND_GAP['_'+name]||-9) < SND_GAP[name]) return;
  SND_GAP['_'+name]=G.time;
  Game.sound[name]();
}
function computeDamage(attType, def){
  const a=UNIT[attType];
  let dmg=a.dmg, mult=1;
  if(a.bonus){
    if(isBuilding(def) && a.bonus.__building) mult=Math.max(mult,a.bonus.__building);
    else if(!isBuilding(def) && a.bonus[def.type]) mult=Math.max(mult,a.bonus[def.type]);
  }
  let final=Math.max(1, dmg*mult - armorOf(def));
  if(!isBuilding(def) && a.range>0 && UNIT[def.type].rangedResist) final*=(1-UNIT[def.type].rangedResist);
  return Math.max(1, Math.round(final));
}
// «Закалка клинков»: +20% к итоговому урону пехоты за уровень (осадные — нет)
function bladeMul(attType,owner){
  return (owner<2 && INFANTRY[attType]) ? 1+0.2*(G.up[owner].blade||0) : 1;
}
function applyHit(attType, owner, def, isRanged, from){
  if(def.hp<=0) return;
  // матрица целей: дракон В ВОЗДУХЕ — по нему бьёт только дальний бой и осадные
  if(def.flying){ const adef=UNIT[attType]; if(!adef||!(adef.range>0)) return; }
  // ветеранский бонус урона (+10% за ранг) — за самим атакующим юнитом
  let dmg=Math.max(1,Math.round(computeDamage(attType, def)*bladeMul(attType,owner)*vetMul(from)*fortPowerMul(from)));
  // ЛАНДШАФТ: укрытие впритык к лесу режет ДАЛЬНИЙ урон (в упор не спрячешься)
  if(!isBuilding(def) && isRanged && nearForest(def)) dmg=Math.max(1,Math.round(dmg*(1-FOREST_COVER)));
  def.hp-=dmg;
  if(isBuilding(def)) def.lastHit=G.time;
  dmgFloaty(def,dmg,isRanged);
  if(def.type!=='dragon') sndFx('hit');   // звук попадания (троттлинг общий)
  // дракон «даёт сдачу»: цель меняется на обидчика, кулдаун смены 4с (анти-кайт
  // двумя лучниками) — пока он не истёк, добивает текущего
  if(def.flying && from && !isBuilding(from) && from.owner!==def.owner && from.hp>0){
    if((def._aggroCd||0)<=0){ def._aggro=from.id; def._aggroCd=DRAGON_AGGRO_CD; }
  }
  // крестьянин отвечает на удар: отбивается от обидчика, а после — возвращается к работе
  // (на дракона не кидается — ближним до воздуха не достать)
  if(from && !isBuilding(def) && !isBuilding(from) && def.type==='peasant' && !from.flying &&
     from.owner!==def.owner && from.hp>0 && def.order.kind!=='attack' && def.order.kind!=='defend'){
    const o=def.order;
    def._retalBack={kind:o.kind, ti:o.ti, terrain:o.terrain, bid:o.bid};   // работу не теряем
    def.order={kind:'defend', tid:from.id};
    def.path=null; def.needsPath=true;
  }
  // боевой юнит отвечает на удар: набрасывается на обидчика, а если прямо сейчас
  // есть враг ближе обидчика — бьёт ближайшего (стоит/ждёт/patrol-стойка)
  if(from && !isBuilding(def) && !isBuilding(from) && def.type!=='peasant' &&
     from.owner!==def.owner && from.hp>0 && (canHitAir(def)||!from.flying) &&
     (def.order.kind==='idle'||def.order.kind==='stand'||def.order.kind==='move'||def.order.kind==='guard'||def.order.kind==='hold')){
    let tgt=from, dT=Math.hypot(from.x-def.x,from.y-def.y);
    for(const e of G.units){
      if(e===from||e.hp<=0||e.garrisonB||e.owner===def.owner||e===def) continue;
      const d=Math.hypot(e.x-def.x,e.y-def.y);
      if(d<dT){dT=d;tgt=e;}
    }
    def.order={kind:'attack', tid:tgt.id}; def.target=tgt;
    def.path=null; def.needsPath=true;
  }
  // ОТВЕТ «ОСАЖДАЮЩЕГО»: юнит, вцепившийся в здание/башню, переключается на
  // полевой ЮНИТ, который его ударил — защита способна отогнать штурмующих от
  // стен (в первую очередь тараны и катапульты, иначе они беспомощны).
  // Границы правила: в бою юнит-против-юнита цель НЕ меняем (добиваем выбранного,
  // см. тест 5 retaliatecheck); выстрел башни (from = здание) осадного от стены
  // НЕ отрывает — иначе гарнизонная башня сама «уводила» бы тараны с ворот.
  if(from && !isBuilding(def) && !isBuilding(from) && def.type!=='peasant' &&
     from.owner!==def.owner && from.hp>0 && (canHitAir(def)||!from.flying) &&
     def.order.kind==='attack' && def.target && isBuilding(def.target) && def.target.hp>0){
    def.order={kind:'attack', tid:from.id}; def.target=from;
    def.path=null; def.needsPath=true;
  }
  // РАЗБОЙНИКИ (охрана лагеря, owner 2) отвечают ТОМУ, кто их бьёт, — даже когда
  // уже сцепились с другим (классический кайт «подстрелить одного»), и по выстрелам
  // вражеской башни. Кулдаун смены 3с — анти-кайт: перекидывать охраны с лучника на
  // лучника каждые полсекунды не выйдет. Домой к лагерю их по-прежнему возвращает
  // правило «оторвался больше чем на 9 тайлов» (banditCampTick).
  if(def.owner===2 && def.hp>0 &&
     (def.order.kind==='guard'||def.order.kind==='attack') && (def._swCd||0)<=0 && (def._aggro||0)<=0){
    // Ответ прямому обидчику; splash-урон (снаряд без from, напр. катапульта) —
    // ближайшему боевому юниту атакующего в 9 тайлах, иначе охрана «терпит» и не отвечает.
    let src=(from && from.hp>0 && from.owner!==2) ? from : null;
    if(!src && owner>=0 && owner!==2){
      let bd=9*TILEPX;
      for(const e of G.units){
        if(e.owner!==owner||e.hp<=0||e.type==='peasant') continue;
        const d=Math.hypot(e.x-def.x,e.y-def.y); if(d<bd){bd=d;src=e;}
      }
    }
    if(src){
      def.order={kind:'attack', tid:src.id}; def.target=src;
      def.path=null; def.needsPath=true; def._swCd=BANDIT_SWITCH_CD; def._aggro=0;
    }
  }
  if(def.hp<=0){
    // ВЕТЕРАНСТВО: боевой юнит, убивший вражеского юнита, получает очко.
    // 3/7/12 убийств = ранги I/II/III: +10/20/30% урона и +10% maxHp за ранг
    // (повышение лечит на столько же). Крестьяне и драконы опыта не берут.
    if(from && !isBuilding(from) && !from.flying && from.owner<2 && def.owner!==from.owner &&
       !isBuilding(def) && !UNIT[from.type].worker){
      from.kills=(from.kills||0)+1;
      const r=veteranRank(from.kills);
      if(r>(from.rank||0)){
        from.rank=r;
        const bonus=UNIT[from.type].hp*0.1;
        from.maxHp+=bonus; from.hp=Math.min(from.maxHp, from.hp+bonus);
        floaty(from.x,from.y-44,'Ранг '+['','I','II','III'][r]+'!','#ffd77a');
      }
    }
    destroyEntity(def, owner);
  }
}
function veteranRank(kills){ return kills>=12?3 : kills>=7?2 : kills>=3?1 : 0; }
function vetMul(u){ return (u && u.rank) ? 1+0.1*u.rank : 1; }
/* Визуал разрушения здания (ТЗ-9, Ф-13): здание НЕ исчезает мгновенно — его
   спрайт на ~1с проседает в дым (G.dying, см. drawDying в render.js), и лишь
   затем на место ложится щебень (G.rubble — лежит до конца матча, перекрывается
   новой постройкой). В момент удара: осколки разлетаются, пыль поднимается.
   Чистая графика: на симуляцию/проходимость не влияет (тайлы сняты сразу). */
const DIE_TIME=1.0;                 // длительность просадки спрайта, сек
function settleRubble(c,fp){        // щебень оседает в конце просадки
  const n=Math.min(14,4+fp*fp*3);
  for(let k=0;k<n;k++){
    G.rubble.push({x:c.x+rnd(-1,1)*TW*0.5*fp, y:c.y+rnd(-1,1)*TH*0.5*fp,
                   r:rnd(2.5,6), a:rnd(0,6.283), c:Math.random()<.5?'#6b655c':'#837c70'});
  }
}
function spawnRubble(b){
  const c=buildingCenter(b);
  // «гибнущее» здание: снимок для отрисовки просадки (сам объект уже удалён из G.buildings)
  G.dying.push({type:b.type, owner:b.owner, tx:b.tx, ty:b.ty, fp:b.fp,
                rot:b.rot, open:b.open, x:c.x, y:c.y, t:0, _p:0});
  for(let k=0;k<Math.min(10,4+b.fp*2);k++){
    const ang=rnd(-Math.PI,0), sp=rnd(40,140);
    G.shards.push({x:c.x, y:c.y-10, vx:Math.cos(ang)*sp, vy:Math.sin(ang)*sp, r:rnd(1.5,3.5), t:0,
                   c:Math.random()<.35?'#c9bfab':'#57524a'});
  }
  for(let k=0;k<3+Math.round(b.fp*0.5);k++){
    G.puffs.push({x:c.x+rnd(-1,1)*TW*0.3*b.fp, y:c.y-6, vy:rnd(-26,-14), r:rnd(6,12), t:0});
  }
}
/* Шаг анимации смерти: дым из-под проседающего спрайта; по истечении DIE_TIME
   щебень оседает. Вызывается из frame() (main.js) сырым dt — анимация доигрывается
   и после конца матча: Донжон рушится уже под финальным экраном. */
function dyingTick(dt){
  if(!G||!G.dying) return;
  for(const d of G.dying){
    d.t+=dt; d._p+=dt;
    if(d.t<DIE_TIME && d._p>0.11){ d._p=0;
      G.puffs.push({x:d.x+rnd(-1,1)*TW*0.35*d.fp, y:d.y-6-10*(1-d.t/DIE_TIME),
                    vy:rnd(-30,-16), r:rnd(5,11), t:0});
    }
    if(d.t>=DIE_TIME) settleRubble(d, d.fp);
  }
  G.dying=G.dying.filter(d=>d.t<DIE_TIME);
  // после конца матча simTick не идёт — частицы «доигрывают» здесь, иначе застынут в воздухе
  if(G.over){
    for(const s of G.shards){ s.t+=dt; s.vy+=340*dt; s.x+=s.vx*dt; s.y+=s.vy*dt; }
    G.shards=G.shards.filter(s=>s.t<1.1);
    for(const p of G.puffs){ p.t+=dt; p.y+=p.vy*dt; p.r+=14*dt; }
    G.puffs=G.puffs.filter(p=>p.t<1.2);
    for(const bo of G.booms) bo.t+=dt;
    G.booms=G.booms.filter(bo=>bo.t<0.45);
  }
}
function destroyEntity(e, killerPid){
  if(isBuilding(e)){
    const pid=e.owner, def=BUILD[e.type];
    clearBuildingTiles(e);
    if(e.type==='tower') releaseGarrison(e);   // лучники выходят из разрушенной башни
    if(def.pop) G.players[pid].popMax=Math.max(0,G.players[pid].popMax-def.pop);
    G.buildings=G.buildings.filter(b=>b!==e); delete G.buildingsById[e.id];
    G.pathVer=(G.pathVer||0)+1;   // снос/смерть здания тоже открывает новые маршруты
    for(const u of G.units) if(u.jobB===e.id){ u.jobB=null; assignWorker(u); }
    if(killerPid!=null&&killerPid<2) G.stats[killerPid].killed++;
    if(e.type==='keep'){ G.over=true; G.winner=killerPid!=null?(killerPid<2?killerPid:(pid===0?1:0)):(pid===0?1:0); }
    // прорыв обороны: рухнули Ворота или Стена — игрок обязан узнать об этом сразу
    // (в дуэли ботов «игрока» нет — не спамим чужими баннерами наблюдателя)
    if(e.type==='gate' && pid===0 && killerPid!==0 && !G.duelMode) banner('ВОРОТА ПРОБИТЫ!','#ff5949',4);
    else if(e.type==='wall' && pid===0 && killerPid!==0 && !G.duelMode && G.time>=(G._wallBanner||0)){
      G._wallBanner=G.time+30;   // не спамить: при разборе стены баннер раз в 30с
      banner('Стена разрушена — враг внутри!','#ff8a5a',3.5);
    }
    if(Game&&Game.sound) Game.sound.boom();
    spawnRubble(e);   // щебень + обломки + пыль на месте здания (см. render.js)
  } else {
    const pid=e.owner, def=UNIT[e.type];
    G.units=G.units.filter(u=>u!==e); delete G.unitsById[e.id];
    sndFx('die');
    // нейтралы (owner=2) не фигурируют в статистике игроков
    if(killerPid!=null&&killerPid<2) G.stats[killerPid].killed++;
    if(pid<2) G.stats[pid].lost++;
    // награда за убитого ДРАКОНА: +150 железа +150 камня
    if(e.type==='dragon' && killerPid!=null && killerPid<2){
      addResource(killerPid,'i',DRAGON_REWARD.i); addResource(killerPid,'s',DRAGON_REWARD.s);
      floaty(e.x,e.y-46,'ДРАКОН УБИТ! +150⛏ +150🪨','#ffd77a');
      G.stats[killerPid].dragons=(G.stats[killerPid].dragons||0)+1;   // достижение «Убийца дракона»
    }
  }
}

/* ---------- месторождения: «жизнь» тайлов ---------- */
function drainTile(i,amt){
  const take=Math.min(amt,G.deposit[i]);
  G.deposit[i]-=take;
  if(G.deposit[i]<=0.01){ G.map[i]=TERRAIN.GRASS; G._groundDirty=true; }
  return take;
}
// лес/горы непроходимы: чтобы добывать тайл, к нему нужен свободный сосед (встать вплотную)
function hasOpenNeighbor(tx,ty){
  for(let dx=-1;dx<=1;dx++) for(let dy=-1;dy<=1;dy++){
    if(!dx&&!dy) continue;
    if(tilePassable(tx+dx,ty+dy,-1)) return true;
  }
  return false;
}
// перенацелить добычу на ближайший ДОСТУПНЫЙ тайл того же типа (глубина рощи/горы — издалека не добраться)
function gatherTargetFor(i){
  const terrain=G.map[i];
  if(G.deposit[i]<=0) return -1;
  const tx=i%MAP, ty=(i/MAP)|0;
  if(hasOpenNeighbor(tx,ty)) return i;
  for(let r=2;r<=6;r++){
    let bd=1e18,bi=-1;
    const x0=Math.max(0,tx-r),x1=Math.min(MAP-1,tx+r),y0=Math.max(0,ty-r),y1=Math.min(MAP-1,ty+r);
    for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){
      if(Math.max(Math.abs(x-tx),Math.abs(y-ty))!==r) continue;
      const j=y*MAP+x;
      if(G.map[j]!==terrain||G.deposit[j]<=0||!hasOpenNeighbor(x,y)) continue;
      const d=dist2(x,y,tx,ty); if(d<bd){bd=d;bi=j;}
    }
    if(bi>=0) return bi;
  }
  return -1;
}
// ближайшее живое месторождение нужного типа от точки (px)
function findGatherTile(pid, terrain, x, y, maxR){
  const c=pxToTile(x,y); const cx=c.x, cy=c.y;
  let best=-1,bd=1e18;
  const x0=Math.max(0,Math.floor(cx-maxR)),x1=Math.min(MAP-1,Math.ceil(cx+maxR));
  const y0=Math.max(0,Math.floor(cy-maxR)),y1=Math.min(MAP-1,Math.ceil(cy+maxR));
  for(let ty=y0;ty<=y1;ty++) for(let tx=x0;tx<=x1;tx++){
    const i=ty*MAP+tx;
    if(G.map[i]!==terrain || G.deposit[i]<=0) continue;
    if(!hasOpenNeighbor(tx,ty)) continue;   // в глубине горы/леса не добыть — нужен подход
    const d=dist2(tx,ty,cx,cy);
    if(d<bd){bd=d;best=i;}
  }
  return best;
}
// нормы добычи крестьянином тайла нужного типа
// period — сек между взмахами. Лес: −30% к темпу рубки (было 3с; rate менять
// нельзя — он задаёт и размер партии на сдачу, крестьяне чаще летали бы к складу).
const GATHER_DEF = {
  [TERRAIN.FOREST]:{res:'w', rate:2,   period:4.3},
  [TERRAIN.ROCK]  :{res:'s', rate:2,   period:4},
  [TERRAIN.IRON]  :{res:'i', rate:1.5, period:5},
};
// пункт сдачи для ресурса (здание строится в любом месте, ёмкости не имеет)
const DROP_TYPE = {w:'sawmill', s:'quarry', i:'ironsite'};
function nearestDrop(u, res){
  const t=DROP_TYPE[res]; let best=null,bd=1e18;
  for(const b of G.buildings){
    if(b.owner!==u.owner||b.type!==t||!b.built) continue;
    const c=buildingCenter(b); const d=dist2(u.x,u.y,c.x,c.y);
    if(d<bd){bd=d;best=b;}
  }
  return best;
}

/* ---------- крестьянин: работа/добыча -> доставка -> обратно ---------- */
function freeWorkersAt(b){ let n=0; for(const u of G.units) if(u.type==='peasant'&&u.jobB===b.id) n++; return n; }
// куда крестьянин сдаёт ресурс: дерево — в лесопилку, если есть, иначе в амбар/донжон;
// камень и железо — ТОЛЬКО в каменоломню/рудник (в замок нельзя)
function dropFor(u, res){
  if(res==='f') return nearestStore(u);           // еда — всегда в амбар/донжон
  if(res==='w') return nearestDrop(u,'w')||nearestStore(u);   // дерево — в лесопилку, иначе в амбар/донжон
  return nearestDrop(u,res);                      // камень/железо — только в каменоломню/рудник
}
// ближайшее живое месторождение, которое есть куда сдать (для авто-назначения)
/* Целевые запасы: пока ресурса в кладовых меньше — его добыча «желанна».
   Без этого выбора добыча = ближайшее месторождение: лес у базы всегда ближе,
   все крестьяне рубят дерево до потолка, камень с железом не добываются НИКОГДА
   (даже с построенной шахтой) — Барак (40 камня) не строится, армия не набирается. */
const NEED_STOCK={w:200,s:180,i:120};
function findGatherJob(u){
  const pid=u.owner, res0=G.players[pid].res;
  // проход 1 — только «дефицитные» ресурсы (ниже целевого запаса) и с работающим
  // пунктом сдачи; если всё в избытке — проход 2: ближайшее что есть (лес вечный)
  for(const wantOnly of [true,false]){
    let best=-1,bt=-1,bd=1e18;
    for(const terrain of [TERRAIN.FOREST,TERRAIN.ROCK,TERRAIN.IRON]){
      const res=GATHER_DEF[terrain].res;
      if(res!=='w' && !hasBuilt(pid,DROP_TYPE[res])) continue;
      if(wantOnly && res0[res]>=NEED_STOCK[res]) continue;
      const i=findGatherTile(pid,terrain,u.x,u.y,14);
      if(i<0) continue;
      const px=tileToPx(i%MAP,(i/MAP)|0);
      const d=Math.hypot(px.x-u.x,px.y-u.y);
      if(d<bd){bd=d;best=i;bt=terrain;}
    }
    if(best>=0) return {ti:best,terrain:bt};
  }
  return null;
}
// (балл — просто расстояние до тайла: путь туда+обратно у всех примерно пропорционален)
// приказ игрока: встать на постоянную добычу тайла (пока не дадут другую работу)
function issueGather(units, tx, ty){
  let i=(ty|0)*MAP+(tx|0);
  const terrain=G.map[i];
  const gdef=GATHER_DEF[terrain];
  if(!gdef || G.deposit[i]<=0) return false;
  // указали на тайл в глубине рощи/горы — переставляем на ближайший доступный край того же типа
  const tgt=gatherTargetFor(i);
  if(tgt<0) return false;
  i=tgt;
  for(const u of units){
    if(u.type!=='peasant') continue;
    if(terrain!==TERRAIN.FOREST && !hasBuilt(u.owner,DROP_TYPE[gdef.res])){
      floaty(u.x,u.y-30, gdef.res==='s'?'Нужна каменоломня!':'Нужен рудник!','#ffb27a');
      return false;
    }
    u.jobB=null; u.carry=null;
    u.order={kind:'gather', ti:i, terrain};
    u.path=null; u.needsPath=true;
  }
  return true;
}
function assignWorker(u){
  let best=null,bestScore=1e9;
  const foodLow=G.players[u.owner].res.f<90;
  for(const b of G.buildings){
    if(b.owner!==u.owner) continue;
    const def=BUILD[b.type]; if(!def.workers) continue;
    if(freeWorkersAt(b)>=def.workers) continue;
    const c=buildingCenter(b); const d=Math.sqrt(dist2(u.x,u.y,c.x,c.y));
    // при нехватке еды ферма — вне конкуренции; вообще еда немного приоритетнее
    let score=d-(b.built?0:6);
    if(def.res==='f') score-= foodLow?80:12;
    if(score<bestScore){bestScore=score;best=b;}
  }
  u.carry=null;
  if(best){ u.jobB=best.id; u.order={kind:'work'}; }
  else if(G.noGather && u.owner===0){
    // «Выживание»: рубить/копать запрещено — крестьяне строят и чинят, но не добывают
    u.jobB=null; u.order={kind:'idle'};
  }
  else {
    // мест на фермах нет — идти рубить/копать (лес доступен всегда, камень/железо — если есть шахта)
    const gj=findGatherJob(u);
    if(gj){ u.jobB=null; u.order={kind:'gather', ti:gj.ti, terrain:gj.terrain}; }
    else { u.jobB=null; u.order={kind:'idle'}; }
  }
  u.path=null; u.needsPath=true;
}
function nearestStore(u){
  let best=null,bd=1e18;
  for(const b of G.buildings){
    if(b.owner!==u.owner||!b.built) continue;
    if(b.type!=='store'&&b.type!=='keep') continue;
    const c=buildingCenter(b); const d=dist2(u.x,u.y,c.x,c.y);
    if(d<bd){bd=d;best=b;}
  }
  return best;
}
// завершение партии: отнести на склад
function beginDeliver(u){
  const s=dropFor(u,u.carry.res);
  if(!s){
    // сдавать некуда (камня/железа без шахты не бывает — но на всякий случай держим в ноше)
    u.order={kind:'hold'}; u.path=null; u.needsPath=true; return;
  }
  u._store=s.id; u._back=u._back||(G.buildingsById[u.jobB]?{kind:'work'}:null);
  u.order={kind:'deliver'}; u.path=null; u.needsPath=true;
}
function backToJob(u){
  let o=u._back||(G.buildingsById[u.jobB]?{kind:'work'}:{kind:'idle'});
  u._back=null;
  // добыча могла истощиться, пока крестьянин носил партию на сдачу: тайл стал
  // лугом. Не вооружать приказом на мёртвую клетку (зомби-ордер на тик) — как
  // в repairBackToJob: цель нежива → собрать работу заново.
  if(o.kind==='gather' && (G.map[o.ti]!==o.terrain || G.deposit[o.ti]<=0)){ assignWorker(u); return; }
  u.order=o; u.workT=0; u.path=null; u.needsPath=true;
}
// приказ ремонта: крестьяне чинят своё повреждённое здание (ПКМ по нему)
function issueRepair(units, b){
  let n=0;
  for(const u of units){
    if(u.type!=='peasant'||u.owner!==b.owner||u.garrisonB) continue;
    const o=u.order;
    if(!u._back){   // запоминаем постоянную работу, к которой вернуться после починки
      if(o.kind==='gather') u._back={kind:'gather', ti:o.ti, terrain:o.terrain};
      else if(o.kind==='work') u._back={kind:'work'};
    }
    u.order={kind:'repair', bid:b.id};
    u.path=null; u.needsPath=true; u.workT=0; n++;
  }
  return n;
}
// куда крестьянина вернуть после починки/ремонтов (вечная работа — добыча или ферма)
function repairBackToJob(u){
  const b=u._back; u._back=null; u.target=null;
  if(b&&b.kind==='gather'&&G.map[b.ti]===b.terrain&&G.deposit[b.ti]>0){ u.order=b; }
  else if(b&&b.kind==='work'&&G.buildingsById[u.jobB]&&BUILD[G.buildingsById[u.jobB].type].workers){ u.order=b; }
  else assignWorker(u);
  u.path=null; u.needsPath=true;
}
const REPAIR_RATE=10;   // HP/сек на крестьянина

/* Починка ПЛАТНАЯ: полный ремонт стоит ровно столько же ресурсов, сколько ушло
   на постройку — списывается пропорционально восстановленному HP (и крестьянами,
   и пассивным восстановлением). Цитадель построена бесплатно — для неё задана
   отдельная цена ремонта (по пропорции башни: ~0,05🪵 + 0,1🪨 за HP). */
function repairCostOf(b){ return BUILD[b.type].repCost || BUILD[b.type].cost; }
function payRepair(b, wantHp){
  const c=repairCostOf(b); const p=G.players[b.owner];
  if(!p||!c) return wantHp;
  let hp=wantHp;
  for(const k of ['w','s','i','f']){ if(!c[k]) continue; hp=Math.min(hp, p.res[k]*b.maxHp/c[k]); }
  if(hp<=0) return 0;
  for(const k of ['w','s','i','f']){ if(!c[k]) continue; p.res[k]-=c[k]*hp/b.maxHp; }
  return hp;
}

/* ============================================================
   НЕЙТРАЛЬНЫЕ ОБЪЕКТЫ КАРТЫ
   ============================================================ */
const RUIN_R=150;       // радиус захвата древней каменоломни, px
const RUIN_HOLD=5;      // сколько секунд стоять своими, чтобы поднять флаг
const RUIN_PERIOD=5;    // раз в 5 секунд
const RUIN_YIELD=5;     // +5 железа ИЛИ +10 камня (что нужнее)
const BAND_TOWER_R=9;
const BANDIT_SWITCH_CD=3;   // сек — анти-кайт: разбойник отвечает обидчику, но цель меняет не чаще раза в 3с   // башня в центре — давит на лагерь разбойников
function isNeutralUnit(u){ return u.owner===2; }

function findRuinSpot(){
  const k0=b0(0), k1=b0(1);
  for(let a=0;a<500;a++){
    const tx=ri(5,MAP-6), ty=ri(5,MAP-6), i=ty*MAP+tx;
    if(G.map[i]!==TERRAIN.GRASS||G.buildingAt[i]) continue;
    // не ближе 1/4 карты от обеих стартовых баз
    if(Math.hypot(tx-k0.tx,ty-k0.ty)<MAP/4) continue;
    if(Math.hypot(tx-k1.tx,ty-k1.ty)<MAP/4) continue;
    if(Math.hypot(tx-(MAP>>1),ty-(MAP>>1))<9) continue;   // не совмещать с лагерем разбойников
    return {tx,ty};
  }
  return null;
}
function placeRuins(){
  G.ruins=[];
  const s=findRuinSpot(); if(!s) return;
  G.ruins.push({x:tileToPx(s.tx,s.ty).x, y:tileToPx(s.tx,s.ty).y+TH/2,
                tx:s.tx, ty:s.ty, owner:null, holdPid:null, hold:0, t:0});
}
function ruinsTick(dt){
  for(const r of G.ruins){
    let c0=0,c1=0;
    for(const u of G.units){
      if(u.hp<=0||isNeutralUnit(u)||u.garrisonB) continue;   // разбойники не «стоят» за флаг
      if(Math.hypot(u.x-r.x,u.y-r.y)>RUIN_R) continue;
      if(u.owner===0)c0++; else if(u.owner===1)c1++;
    }
    // захват: у точки стоят ТОЛЬКО ваши — 5 секунд подряд
    if(c0>0&&c1>0){ r.holdPid=null; r.hold=0; }
    else if(c0>0||c1>0){
      const pid=c0>0?0:1;
      if(r.holdPid!==pid){ r.holdPid=pid; r.hold=0; }
      r.hold+=dt;
      if(r.hold>=RUIN_HOLD) r.owner=pid;   // флаг сменился на наш цвет
    }
    else { r.holdPid=null; r.hold=0; }
    // доход
    if(r.owner===null) continue;
    r.t+=dt;
    if(r.t>=RUIN_PERIOD){
      r.t-=RUIN_PERIOD;
      const res=G.players[r.owner].res;
      if(res.i<res.s){ addResource(r.owner,'i',RUIN_YIELD); floaty(r.x,r.y-40,'+'+RUIN_YIELD+'⛏','#bfe3ff'); }
      else           { addResource(r.owner,'s',RUIN_YIELD*2); floaty(r.x,r.y-40,'+'+(RUIN_YIELD*2)+'🪨','#e8e2d2'); }
    }
  }
}

/* ---------- Лагерь Разбойников (центр карты) ---------- */
const BAND_TYPE=['spearman','archer','spearman','swordsman'];
const BAND_BONUS={w:150,s:120,i:80,f:120};
const FREE_SQUAD=['swordsman','swordsman','archer','archer'];
function placeBanditCamp(){
  const cx=MAP>>1, cy=MAP>>1;
  // поляна под лагерь: центр и соседние тайлы делаем проходимыми лугами
  for(let dx=-3;dx<=3;dx++) for(let dy=-3;dy<=3;dy++){
    const tx=cx+dx,ty=cy+dy;
    if(tx<1||ty<1||tx>=MAP-1||ty>=MAP-1) continue;
    const i=ty*MAP+tx;
    G.map[i]=TERRAIN.GRASS; G.deposit[i]=0;
  }
  const c=tileToPx(cx,cy);
  G.bandits={x:c.x,y:c.y+TH/2,tx:cx,ty:cy,cleared:false,guardIds:[]};
  // 4 разносоставных охранника вокруг центра (нейтральный игрок 2)
  const ring=[[0,-1.4],[1.4,0],[0,1.4],[-1.4,0]];
  for(let k=0;k<BAND_TYPE.length;k++){
    const hx=cx+ring[k][0], hy=cy+ring[k][1];
    const u=addUnit(2,BAND_TYPE[k],hx,hy,null);
    u.order={kind:'guard', hx, hy, radius:(UNIT[BAND_TYPE[k]].range>0?5:2.5)};
    u._post=[hx,hy];   // пост запоминаем: после боя/откатов страж возвращается именно сюда
    G.bandits.guardIds.push(u.id);
  }
}
function banditCampAlive(b){ for(const id of b.guardIds){ const u=G.unitsById[id]; if(u&&u.hp>0) return true; } return false; }
function banditCampTick(dt){
  const b=G.bandits; if(!b||b.cleared) return;
  if(!banditCampAlive(b)){
    b.cleared=true;
    // победитель = кто стоит у разграбленного лагеря (ближайший не-нейтрал), иначе 0
    let killer=0,bd=1e18;
    for(const u of G.units){
      if(u.owner===2||u.hp<=0) continue;
      const d=Math.hypot(u.x-b.x,u.y-b.y); if(d<bd){bd=d;killer=u.owner;}
    }
    const p=G.players[killer];
    for(const k in BAND_BONUS) p.res[k]=Math.min(storageCap(killer), p.res[k]+BAND_BONUS[k]);
    floaty(b.x,b.y-56,'Лагерь разбойников зачищен!','#ffd77a');
    floaty(b.x,b.y-34,'+150🪵 +120🪨 +80⛏ +120🍞','#b6ff9b');
    // Награда приходит к ПОБЕДИТЕЛЮ ДОМОЙ, а не остаётся в центре добычей для врага
    const k=b0(killer);
    if(k){
      const ring2=[[0,-1],[1,0],[0,1],[-1,0]];
      for(let i=0;i<FREE_SQUAD.length;i++){
        const u=addUnit(killer,FREE_SQUAD[i],k.tx+ring2[i][0],k.ty+ring2[i][1],k);
        u.order={kind:'idle'};
      }
      floaty(k.x,k.y-40,'+ тяжёлый отряд!','#b6ff9b');
    }
    return;
  }
  // поведение охраны: aggro в радиусе лагеря; домой страж возвращается по СОБСТВЕННОМУ
  // удалению от поста (иначе его утаскивают за целью через всю карту)
  for(const id of b.guardIds){
    const u=G.unitsById[id]; if(!u||u.hp<=0) continue;
    u._aggro=(u._aggro||0)-dt;
    u._swCd=Math.max(0,(u._swCd||0)-dt);   // кулдаун смены цели «отвечай обидчику»
    const def=UNIT[u.type];
    const o=u.order;
    if(o.kind==='guard'){
      if(u._aggro>0) continue;
      const rT=(def.range>0?def.range:3)*TILEPX;
      let tgt=null,tbd=1e18;
      for(const e of G.units){
        if(e.owner===2||e.hp<=0||e.garrisonB) continue;
        const dc=Math.hypot(e.x-b.x,e.y-b.y);
        if(dc>BAND_TOWER_R*TILEPX) continue;          // засада только у лагеря
        const d=Math.hypot(u.x-e.x,u.y-e.y); if(d<rT&&d<tbd){tbd=d;tgt=e;}
      }
      if(tgt){ u.order={kind:'attack', tid:tgt.id}; u.target=tgt; u.path=null; u.needsPath=true; }
    } else if(o.kind==='attack'){
      const t=u.target;
      const lost=!t||t.hp<=0||(!G.unitsById[t.id]&&!G.buildingsById[t.id]);
      const px=u._post?u._post[0]:b.tx, py=u._post?u._post[1]:b.ty;
      // пост хранится в ТАЙЛАХ, координаты юнита — в пикселях: сравниваем в пикселях
      const pc=tileToPx(px,py);
      const drift=Math.hypot(u.x-pc.x,u.y-pc.y);
      if(lost||drift>9*TILEPX){
        u.order={kind:'guard', hx:px, hy:py, radius:(def.range>0?5:2.5)};
        u.target=null; u.path=null; u.needsPath=true; u._aggro=4;
      }
    } else {
      // после гибели цели unitTick оставляет 'idle' — страж обязан вернуться на пост
      const px=u._post?u._post[0]:b.tx, py=u._post?u._post[1]:b.ty;
      u.order={kind:'guard', hx:px, hy:py, radius:(def.range>0?5:2.5)};
      u.target=null; u.path=null; u.needsPath=true;
    }
  }
}

/* ================= СУНДУКИ СОКРОВИЩ (третья нейтральная цель) =================
   На карте 2 сундука (точечно-симметрично). Стоит ЛЮБОМУ вашему юниту КОСНУТЬСЯ
   сундука — он сразу переключается на кадр «открыт», через 0.5с исчезает с
   золотой вспышкой, а подобравшему начисляется +150⛏ +150🪨. Кто первый дотронулся
   — тот и забрал: сундук исчезает навсегда. */
const CHEST_R=0.8, CHEST_GONE=0.5, CHEST_YIELD={i:150,s:150};
function placeTreasures(){
  G.treasures=[];
  const k0=b0(0), k1=b0(1);
  const spots=[];
  for(let a=0;a<600 && spots.length<2;a++){
    const tx=ri(6,MAP-7), ty=ri(6,MAP-7), i=ty*MAP+tx;
    if(G.map[i]!==TERRAIN.GRASS||G.buildingAt[i]) continue;
    if(Math.hypot(tx-k0.tx,ty-k0.ty)<MAP/5||Math.hypot(tx-k1.tx,ty-k1.ty)<MAP/5) continue;
    if(Math.hypot(tx-(MAP>>1),ty-(MAP>>1))<8) continue;   // не влезать в лагерь разбойников
    if(spots.some(s=>Math.hypot(tx-s.tx,ty-s.ty)<8)) continue;
    spots.push({tx,ty});
  }
  // зеркальный парный: если нашли только один — добавляем точечно-симметричную пару
  if(spots.length===1){
    const m={tx:MAP-1-spots[0].tx, ty:MAP-1-spots[0].ty}, i=m.ty*MAP+m.tx;
    if(G.map[i]===TERRAIN.GRASS&&!G.buildingAt[i]
       &&Math.hypot(m.tx-(MAP>>1),m.ty-(MAP>>1))>=8) spots.push(m);
  }
  for(const s of spots){
    const p=tileToPx(s.tx,s.ty);
    G.treasures.push({tx:s.tx, ty:s.ty, x:p.x, y:p.y+TH/2, opened:false, openT:0});
  }
}
function treasureTick(dt){
  for(const c of G.treasures){
    if(c.opened){                          // «открыт»: 0.5с кадр f1, затем исчезает
      c.openT+=dt;
      if(c.openT>=CHEST_GONE && !c.gone){
        c.gone=true;
        G.booms.push({x:c.x,y:c.y-8,t:0});   // та же вспышка/дым, что у ядер
      }
      continue;
    }
    // подбор по касанию: любой живой негарнизонный юнит в радиусе — забрал
    for(const u of G.units){
      if(u.hp<=0||u.owner>1||u.garrisonB||isBuilding(u)) continue;
      if(Math.hypot(u.x-c.x,u.y-c.y)>CHEST_R*TILEPX) continue;
      c.opened=true; c.openT=0;
      addResource(u.owner,'i',CHEST_YIELD.i);
      addResource(u.owner,'s',CHEST_YIELD.s);
      floaty(c.x,c.y-52,'СУНДУК ПОДОБРАН!','#ffd77a');
      floaty(c.x,c.y-30,'+150⛏ +150🪨','#b6ff9b');
      sndFx('coin');
      break;
    }
  }
  // исчезнувшие сундуки убираем из списка (после отыгрыша вспышки)
  G.treasures=G.treasures.filter(c=>!c.gone);
}

/* ================= КУЗНИЦА: апгрейды =================
   blade   1–3: +20% урона пехоты (копейщик/лучник/мечник — осадные НЕ трогает)
   tools   1   : +25% скорости добычи дерева и камня (железо — нет)
   masonry 1   : +30% maxHp ВСЕХ стен и башен (включая уже построенные)     */
// стоимость кузнечных апгрейдов удвоена (баланс): цены ×2 по каждому ресурсу
const UPGRADES = {
  blade:  {name:'Закалка клинков', max:3, cost:l=>({i:120+l*80,f:80+l*40}),   desc:l=>`+${(l+1)*20}% урона пехоте`},
  tools:  {name:'Топоры и кирки',  max:1, cost:()=>({w:160,i:80}),           desc:()=>'+25% добычи дерева/камня'},
  masonry:{name:'Каменная кладка', max:1, cost:()=>({s:240}),               desc:()=>'+30% HP стен и башен'},
};
const INFANTRY={spearman:1,archer:1,swordsman:1};
// Боевые улучшения доступны только после постройки Кузницы. Отдельный хелпер,
// чтобы UI мог сказать «сначала постройте Кузницу», а не показывать мёртвую кнопку.
function forgeReady(pid){ return !!hasBuilt(pid,'forge'); }
function upgradeInfo(pid,key){
  const def=UPGRADES[key]; const lv=(G.up[pid]||{})[key]||0;
  if(!def||lv>=def.max) return {ok:false,lv,maxed:true,cost:null};
  if(!forgeReady(pid)) return {ok:false,lv,maxed:false,cost:def.cost(lv),needForge:true};
  return {ok:canAfford(pid,def.cost(lv)), lv, maxed:false, cost:def.cost(lv)};
}
/* ================= УКРЕПЛЕНИЕ БАШЕН (пер-building) =================
   Башню и Канонирскую башню можно улучшать на месте до 3 уровня (не через
   Кузницу — каждое строение качается отдельно). За каждый уровень:
   дальность выстрела +10%, мощь +15%. Цена следующего уровня на 60% выше
   предыдущего: cost(lv)=base·1.6^lv. Улучшение не чинит HP — только боёвка. */
const FORT_UP = {
  tower:  {name:'Башня',        base:{s:60,i:40},  max:3},
  cannon: {name:'Канонирская башня', base:{s:100,i:80}, max:3},
};
const FORT_UP_TIME=10;   // усиление занимает 10с: платим по кнопке, уровень — по готовности
function fortUpCost(type, lv){          // lv 0..max-1 → цена перехода на lv+1
  const d=FORT_UP[type]; if(!d) return null;
  const m=Math.pow(1.6, lv);
  const c={}; for(const k in d.base) c[k]=Math.round(d.base[k]*m);
  return c;
}
function fortUpInfo(b){
  const d=b&&FORT_UP[b.type]; if(!d) return {ok:false, maxed:true};
  const lv=b.up||0; if(lv>=d.max) return {ok:false, lv, maxed:true, cost:null};
  const cost=fortUpCost(b.type, lv);
  if(b.upT>0) return {ok:false, lv, maxed:false, cost, busy:true};   // уже строится
  return {ok:canAfford(b.owner,cost), lv, maxed:false, cost};
}
// Старт усиления: оплата сразу, рост уровня — через FORT_UP_TIME секунд
// (достраивается в buildingTick; гибель здания во время стройки теряет работу).
function applyFortUp(b){
  if(!b||!FORT_UP[b.type]||b.upT>0) return false;
  const inf=fortUpInfo(b); if(!inf.ok) return false;
  payCost(b.owner, inf.cost); b.upT=FORT_UP_TIME;
  return true;
}
const fortRangeMul = b => 1+0.1*((b&&b.up)||0);
const fortPowerMul = from => (from&&from.fp!==undefined&&(from.type==='tower'||from.type==='cannon')) ? 1+0.15*(from.up||0) : 1;

function applyUpgrade(pid,key){
  if(!forgeReady(pid)) return false;   // улучшения закрыты без Кузницы
  const inf=upgradeInfo(pid,key);
  if(!inf.ok||inf.maxed) return false;
  payCost(pid,UPGRADES[key].cost(inf.lv));
  G.up[pid][key]=inf.lv+1;
  if(key==='masonry'){
    // «Каменная кладка» действует и на уже стоящие укрепления: +30% к текущему запасу,
    // и починка сразу поднимает HP (иначе покупать на повреждённой невыгодно)
    for(const bb of G.buildings) if(bb.owner===pid&&(bb.type==='wall'||bb.type==='tower'||bb.type==='cannon')){
      bb.maxHp=BUILD[bb.type].hp*1.3; bb.hp=Math.min(bb.maxHp,bb.hp+BUILD[bb.type].hp*0.3);
    }
  }
  return true;
}
function peasantTick(u, dt, famine){
  const speed=UNIT.peasant.speed*(famine?0.7:1)*weatherSpeed();
  const o=u.order;
  // ------- работа на здании с рабочими слотами (ферма) -------
  if(o.kind==='work'){
    const b=G.buildingsById[u.jobB];
    if(!b||!BUILD[b.type].workers){ assignWorker(u); return; }
    const c=buildingCenter(b); const d=Math.hypot(u.x-c.x,u.y-c.y);
    if(d<TILEPX*1.6){   // здание блокирует свои тайлы — путь заканчивается на соседнем
      u.anim=(Math.floor(u.animT*3)%2===0)?3:4; u.moving=false;
      u.workT-=dt;
      if(u.workT<=0){
        const bdef=BUILD[b.type];
        u.workT=bdef.period*(famine?2:1);
        if(!u.carry) u.carry={res:bdef.res, amt:0};
        u.carry.amt+=bdef.rate;      // пашня не истощается
        if(u.carry.amt>=bdef.rate*3) beginDeliver(u);   // партия из 3 урожаев
      }
      return;
    }
    if(u.needsPath||u.pathTimer<=0||!u.path) ensurePath(u);
    stepAlong(u,dt,speed); return;
  }
  // ------- ремонт своего повреждённого здания -------
  if(o.kind==='repair'){
    const b=G.buildingsById[o.bid];
    if(!b||b.hp<=0){ repairBackToJob(u); return; }
    if(b.hp>=b.maxHp){ repairBackToJob(u); return; }   // починено — к прежней работе
    const c=buildingCenter(b); const d=Math.hypot(u.x-c.x,u.y-c.y);
    const atDoor=(!u.path||!u.path.length)&&d<TILEPX*(b.fp===2?4.2:2.8);
    if(d<TILEPX*(b.fp===2?3.0:1.6)||atDoor){
      u.anim=(Math.floor(u.animT*3)%2===0)?3:4; u.moving=false;   // кадры «молот»
      if(Math.abs(c.x-u.x)>3) u.facing=c.x<u.x?-1:1;
      // ремонт платный: ресурсы списываются пропорционально восстановленному HP
      const got=payRepair(b, REPAIR_RATE*dt);
      if(got>0){
        b.hp=Math.min(b.maxHp, b.hp+got); u._repStall=0;
        u.workT-=dt;
        if(u.workT<=0){ u.workT=1; floaty(c.x,c.y-26,'+ремонт','#8be08b'); }
      } else {
        // ресурсов не хватает — предупреждаем и через 4с прекращаем бесполезный труд
        u._repStall=(u._repStall||0)+dt;
        u.workT-=dt;
        if(u.workT<=0){ u.workT=1; floaty(c.x,c.y-26,'Нужны ресурсы!','#ff9a4a'); }
        if(u._repStall>4) repairBackToJob(u);
      }
      return;
    }
    if(u.needsPath||u.pathTimer<=0||!u.path) ensurePath(u);
    stepAlong(u,dt,speed); return;
  }
  // ------- добыча из конкретного тайла-месторождения -------
  if(o.kind==='gather'){
    const ti=o.ti;
    if(G.map[ti]!==o.terrain || G.deposit[ti]<=0){
      // тайл выработан: ищем живой рядом того же типа, иначе — общая пересборка
      const alt=findGatherTile(u.owner,o.terrain,u.x,u.y,10);
      if(alt>=0){ o.ti=alt; u.path=null; u.needsPath=true; return; }
      assignWorker(u); return;
    }
    const tp=tileToPx(ti%MAP,(ti/MAP)|0); const cx=tp.x, cyy=tp.y+TH/2;
    const d=Math.hypot(u.x-cx,u.y-cyy);
    // лес/горы непроходимы: крестьянин встаёт на соседний тайл — радиус покрывает соседний ромб
    if(d<TILEPX*1.75){
      const gdef=GATHER_DEF[o.terrain];
      u.anim=(Math.floor(u.animT*(gdef.period<4?3:2.4))%2===0)?3:4; u.moving=false;
      u.workT-=dt;
      if(u.workT<=0){
        // «Усиленные топоры и кирки»: +25% ДОБЫЧИ ЗА ВЗМАХ дерева/камня (железо — нет).
        // Бонус в объёме за взмах, а не в темпе: партии «2+2+2=6» становятся
        // «2.5×3≈8» — рост виден по всплывающим цифрам при сдаче (в темпе — нет).
        const toolMul=(o.terrain===TERRAIN.FOREST||o.terrain===TERRAIN.ROCK)?1+0.25*(G.up[u.owner].tools||0):1;
        u.workT=gdef.period*(famine?2:1);
        const got=drainTile(ti,gdef.rate*toolMul);   // ровно столько, сколько осталось в тайле
        if(got<=0){ const alt=findGatherTile(u.owner,o.terrain,u.x,u.y,10);
          if(alt>=0){ o.ti=alt; u.path=null; u.needsPath=true; } else assignWorker(u); return; }
        if(!u.carry) u.carry={res:gdef.res, amt:0};
        u.carry.amt+=got;
        if(u.carry.amt>=gdef.rate*3){ u._back={kind:'gather', ti:o.ti, terrain:o.terrain}; beginDeliver(u); }
      }
      return;
    }
    if(u.needsPath||u.pathTimer<=0||!u.path) ensurePath(u);
    // A* схлопывает путь в пустой, когда округлённый старт совпал с округлённой
    // целью (юнит стоит МЕЖДУ центрами тайлов, впритык к лесу): ближайшая
    // проходимая клетка уже «наша», но её ЦЕНТР ещё вне пиксельного радиуса
    // добычи (центр ромба леса смещён к зрителю на TH/2). stepAlong с пустым
    // путём стоит idle → вечный голод у самой кромки. Довести до центра
    // ближайшей проходимой клетки мишени напрямую (там радиус срабатывает).
    if(!u.path||!u.path.length){
      const txi=ti%MAP, tyi=(ti/MAP)|0;
      let bx=null,by=null,bd=1e18;
      for(let dx=-1;dx<=1;dx++) for(let dy=-1;dy<=1;dy++){
        if(!dx&&!dy) continue;
        const nx=txi+dx, ny=tyi+dy;
        if(!tilePassable(nx,ny,u.owner)) continue;
        const np=tileToPx(nx,ny), dd=Math.hypot(np.x-u.x,np.y-u.y);
        if(dd<bd){bd=dd;bx=nx;by=ny;}
      }
      if(bx!=null){
        const np=tileToPx(bx,by), ddx=np.x-u.x, ddy=np.y-u.y, dist=Math.hypot(ddx,ddy);
        const st=speed*TILEPX*dt;
        if(dist<=st||dist<0.5){ const pp=tileToPx(bx,by); u.x=pp.x; u.y=pp.y; }
        else { u.x+=ddx/dist*st; u.y+=ddy/dist*st; u.anim='walk'; if(Math.abs(ddx)>2) u.facing=ddx<0?-1:1; }
        return;
      }
    }
    stepAlong(u,dt,speed); return;
  }
  // ------- ждём, пока не построят шахту (камень/железо без рудника не сдать) -------
  if(o.kind==='hold'){
    if(!u.carry){ backToJob(u); return; }
    u.anim='idle';
    const s=dropFor(u,u.carry.res);
    if(s){ u._store=s.id; u.order={kind:'deliver'}; u.path=null; u.needsPath=true; }
    return;
  }
  // ------- доставка на склад (лесопилка/амбар/донжон/шахта) -------
  if(o.kind==='deliver'){
    const s=G.buildingsById[u._store];
    if(!s||!u.carry){ if(u.carry)u.carry=null; backToJob(u); return; }
    const c=buildingCenter(s); const d=Math.hypot(u.x-c.x,u.y-c.y);
    // у донжона «дверь» — тыльная сторона (от карты к своему углу): крестьяне
    // обходят замок и выгружают ресурсы с другой от противника стороны
    let okArrive;
    if(s.type==='keep'){
      // дверь тыльная; «пришли» = вплотную к двери ИЛИ путь реально сплетён и
      // закончился рядом (needsPath=false && путь пуст). Первая доставка ещё до
      // первого ensurePath (path=null, needsPath=true) НЕ считается приходом —
      // иначе крестьянин выгружается с фронта, не обходя замок;
      okArrive=false;
      if(!u.needsPath){
        const dd=keepDropDoor(s,u.owner), dp=tileToPx(dd.tx,dd.ty);
        // радиус «у двери» = чуть больше тайла. Прежние 1.6 накрывали ПОДХОД:
        // крестьянин выгружался в ~1.4 тайла от двери (ближе к фронту) и тест
        // «сдал именно у тыльной двери» падал ~3 из 6 прогонов. 1.1 обязывает
        // дойти вплотную; второй клик (путь пустой) остаётся страховкой тупика.
        okArrive=Math.hypot(u.x-dp.x,u.y-dp.y)<TILEPX*1.1 ||
                 ((!u.path||!u.path.length)&&d<TILEPX*4.2);
      }
    }
    else okArrive=d<TILEPX*1.6||((!u.path||!u.path.length)&&d<TILEPX*3.6);
    if(okArrive){
      addResource(u.owner,u.carry.res,u.carry.amt); floaty(c.x,c.y-18,'+'+Math.round(u.carry.amt),'#b6ff9b');
      u.carry=null; u.workT=0;
      // если возвращаемся на добычу ресурса, которого уже ДОСТАТОЧНО, — пересобрать
      // работу: иначе крестьянин вечно рубит лес у потолка, а камень простаивает
      const bk=u._back;
      if(bk&&bk.kind==='gather'){
        const cres=GATHER_DEF[bk.terrain].res;
        if(G.players[u.owner].res[cres]>=NEED_STOCK[cres]) assignWorker(u);
        else backToJob(u);
      } else backToJob(u);
      return;
    }
    if(u.needsPath||u.pathTimer<=0||!u.path) ensurePath(u);
    stepAlong(u,dt,speed); return;
  }
  // приказ атаки для крестьянина: преследовать и бить в ближнем бою
  if(o.kind==='attack'){
    if(!u.target||u.target.hp<=0){ u.target=null; assignWorker(u); return; }
    const c=entCenter(u.target); const d=Math.hypot(u.x-c.x,u.y-c.y);
    if(inRangeAttack(u,u.target).ok){
      u.anim='attack'; u.carry=null;
      if(Math.abs(c.x-u.x)>3) u.facing=c.x<u.x?-1:1;
      if(u.atkCd<=0){ u.atkCd=UNIT.peasant.as; applyHit('peasant',u.owner,u.target,false,u); }
      return;
    }
    if(u.needsPath||!u.path||u.pathTimer<=0) ensurePath(u);
    if(!u.path||!u.path.length){ u.pathTimer=0.5; }
    stepAlong(u,dt,speed); return;
  }
  // ОТВЕТ НА АТАКУ: крестьянин бьёт обидчика, а закончив — возвращается
  // ровно к той же работе (тайл добычи/ферма/доставка), в которую его поставили
  if(o.kind==='defend'){
    const back=()=>{
      const b=u._retalBack; u._retalBack=null; u.target=null;
      if(b&&b.kind==='gather'&&G.map[b.ti]===b.terrain&&G.deposit[b.ti]>0){ u.order=b; }
      else if(b&&b.kind==='repair'&&G.buildingsById[b.bid]&&G.buildingsById[b.bid].hp<G.buildingsById[b.bid].maxHp){ u.order=b; }
      else if(b&&b.kind==='deliver'&&u.carry&&G.buildingsById[u._store]){ u.order={kind:'deliver'}; }
      else if(b&&b.kind==='work'&&G.buildingsById[u.jobB]&&BUILD[G.buildingsById[u.jobB].type].workers){ u.order={kind:'work'}; }
      else assignWorker(u);
      u.path=null; u.needsPath=true;
    };
    const t=G.unitsById[o.tid];
    if(!t||t.hp<=0||t.garrisonB){ back(); return; }
    const c=entCenter(t); const d=Math.hypot(u.x-c.x,u.y-c.y);
    if(d>TILEPX*14){ back(); return; }            // не убегаем за врагом через всю карту
    if(inRangeAttack(u,t).ok){
      u.anim='attack';
      if(Math.abs(c.x-u.x)>3) u.facing=c.x<u.x?-1:1;
      if(u.atkCd<=0){ u.atkCd=UNIT.peasant.as; applyHit('peasant',u.owner,t,false,u); }
      return;
    }
    u.target=t;
    if(u.needsPath||!u.path||u.pathTimer<=0) ensurePath(u);
    if(!u.path||!u.path.length){ u.pathTimer=0.5; }
    stepAlong(u,dt,speed); return;
  }
  // move / idle
  if(o.kind==='move'){ if(u.needsPath||!u.path||u.pathTimer<=0) ensurePath(u); if(stepAlong(u,dt,speed)) u.order={kind:'idle'}; return; }
  u.anim='idle';
}

/* ---------- боевые юниты ---------- */
function findNearestEnemyUnit(u, rTiles){
  let best=null,bd=1e18; const r=rTiles*TILEPX;
  for(const e of G.units){
    if(e.owner===u.owner||e.hp<=0||e.garrisonB) continue;   // гарнизон невидим
    if(e.flying && !(UNIT[u.type].range>0)) continue;       // ближним воздух не цель; лучники автоцелью достают дракона
    const d=Math.hypot(u.x-e.x,u.y-e.y);
    if(d<r&&d<bd){bd=d;best=e;}
  }
  return best;
}
function findNearestEnemyBuilding(u, rTiles){
  let best=null,bd=1e18; const r=rTiles*TILEPX;
  for(const b of G.buildings){
    if(b.owner===u.owner) continue;
    const c=buildingCenter(b); const d=Math.hypot(u.x-c.x,u.y-c.y);
    if(d<r&&d<bd){bd=d;best=b;}
  }
  return best;
}
// сколько атакующих УЖЕ долбят эту постройку (для размазывания штурма по фронту)
function assignedAttackers(bid){ let n=0; for(const u of G.units) if(u.hp>0&&u.order.kind==='attack'&&u.order.tid===bid) n++; return n; }
/* «Упёрся — ломи»: цель за кольцом стены недостижима (пути нет). Ближайшее
   ДОСТИЖИМОЕ вражеское здание (проходимость проверяем настоящим поиском пути)
   + штраф за каждого уже атакующего — толпа размазывается по фронту, а не
   бурит одну секцию все вместе и не осциллирует «нет пути → стой → снова нет». */
function blockedEngageTarget(u){
  const s=uTile(u); let best=null,bs=1e18;
  for(const b of G.buildings){
    if(b.owner===u.owner||b.hp<=0||b===u.target) continue;
    const c=buildingCenter(b); const d=Math.hypot(u.x-c.x,u.y-c.y);
    if(d>12*TILEPX) continue;
    const sc=d+assignedAttackers(b.id)*2.2*TILEPX;
    if(sc>=bs) continue;
    if(!findPath(Math.round(s.x),Math.round(s.y),b.tx,b.ty,u.owner)) continue;   // окружен изнутри — не цель
    bs=sc; best=b;
  }
  return best;
}
// цель для attack-move по приоритету: 1) воины 2) боевые башни 3) крестьяне 4) прочие здания
function pickAttackTarget(u, rUnits, rBuild){
  let war=null,warD=1e18, pes=null,pesD=1e18, tow=null,towD=1e18, bld=null,bldD=1e18;
  const ru=rUnits*TILEPX, rb=rBuild*TILEPX;
  for(const e of G.units){
    if(e.owner===u.owner||e.hp<=0||e.garrisonB) continue;
    if(e.flying && !(UNIT[u.type].range>0)) continue;   // ближним воздух не цель (дракон — только для лучников/катапульт)
    const d=Math.hypot(u.x-e.x,u.y-e.y);
    if(d>ru) continue;
    if(e.type==='peasant'){ if(d<pesD){pesD=d;pes=e;} }
    else if(d<warD){warD=d;war=e;}   // разбойники (owner=2) — тоже «воин»: attack-move зачищает лагерь за награду
  }
  for(const b of G.buildings){
    if(b.owner===u.owner) continue;
    const c=buildingCenter(b); const d=Math.hypot(u.x-c.x,u.y-c.y);
    if(d>rb) continue;
    if(b.type==='tower'){ if(d<towD){towD=d;tow=b;} }
    else if(d<bldD){bldD=d;bld=b;}
  }
  return war||tow||pes||bld;
}
function inRangeAttack(u, tgt){
  const def=UNIT[u.type];
  if(isBuilding(tgt)){
    // дистанция до «блокирующего прямоугольника» здания (донжон — с кольцом +1),
    // иначе изометрический центр 2×2 недостижим для осадных у стен
    const pad=tgt.type==='keep'?1:0;
    const s=uTile(u); const rt=def.range>0?def.range:1;
    const x0=tgt.tx-pad-rt-0.5, x1=tgt.tx+tgt.fp+pad+rt-0.5;
    const y0=tgt.ty-pad-rt-0.5, y1=tgt.ty+tgt.fp+pad+rt-0.5;
    const cx=clamp(s.x,x0,x1), cy=clamp(s.y,y0,y1);
    // стойка вплотную к блокирующему кольцу (дистанция до границы ~0.7 тайла) уже «в радиусе»
    const ok=Math.hypot(s.x-cx,s.y-cy)<=0.75;
    const c=entCenter(tgt);
    return {d:Math.hypot(u.x-c.x,u.y-c.y), ok};
  }
  const c=entCenter(tgt);
  const d=Math.hypot(u.x-c.x,u.y-c.y);
  // дождь укорачивает дальний бой (мокрая тетива/видимость); в упор не влияет
  const rad = def.range>0 ? def.range*TILEPX*weatherRangeMul() : TILEPX*0.9;
  return {d, ok:d<=rad+6};
}
function combatTick(u, dt, famine){
  const def=UNIT[u.type];
  const speed=def.speed*(famine?0.7:1)*weatherSpeed();
  let o=u.order;

  // лучник в башне: стоит в невидимом гарнизоне, стреляет через buildingTick башни
  if(o.kind==='garrison'){
    const b=G.buildingsById[o.bid];
    if(!b||b.type!=='tower'||b.owner!==u.owner||towerGarrison(b)>garrisonCap(b)){ u.garrisonB=null; u.order={kind:'idle'}; u.path=null; u.needsPath=true; return; }
    u.anim='idle'; return;
  }

  /* ---------- МОРАЛЬ (ТЗ-6) ----------
   Боец, чьё здоровье рухнуло ниже 30%, теряет стойкость и отходит к знамени
   (своему донжону) перегруппироваться. Паника ОДНОКРАТНАЯ: снова «сдаться»
   юнит может, лишь оправившись выше 55% HP — иначе раненый бегал бы туда-сюда.
   Исключения (осознанные): осадные орудия стоят насмерть, дракон не знает
   страха, крестьяне живут своей логикой, нейтральные разбойники возвращаются
   к посту (см. banditCampTick). Симметрично: правило действует на обе армии. */
  if(u.owner<2 && !def.siegeOnly && !def.healer && !u.flying){
    const frac=u.hp/u.maxHp;
    if(frac<0.30 && !u._panicked){ u._panicked=true; u._panicT=MORALE_RUN;
      floaty(u.x,u.y-46,'отступаю!','#ffcf6b'); }
    if(frac>0.55) u._panicked=false;   // ожил — снова уязвим к срыву
    if(u._panicT>0){
      u._panicT-=dt;
      const k=b0(u.owner);
      const arrived=k && Math.hypot(u.x-buildingCenter(k).x, u.y-buildingCenter(k).y) < TILEPX*3;
      if(!k || arrived || u._panicT<=0){
        // дошли / выдохлись / знамени нет — перегруппировка на месте (стойка).
        // Важно: снимаем приказ flee, иначе «повисший» flee не обрабатывается ниже.
        u._panicT=0; u.order={kind:'stand'}; u.target=null; u.path=null; u.needsPath=true;
      } else {
        u.order={kind:'flee', tx:k.tx, ty:k.ty}; u.target=null;
        if(u.needsPath||u.pathTimer<=0||!u.path) ensurePath(u);
        stepAlong(u,dt,speed*MORALE_SPRINT); u.anim='walk'; return;
      }
    }
  }


  // ОХРАНА лагеря: стоит на посту; aggro задаёт banditCampTick. После отрыва —
  // возвращается к посту (иначе расходится по карте и лагерь «пустеет»)
  if(o.kind==='guard'){
    const c=tileToPx(o.hx,o.hy);
    if(Math.hypot(u.x-c.x,u.y-c.y)>6){
      if(u.needsPath||u.pathTimer<=0||!u.path) ensurePath(u);
      if(!u.path||!u.path.length){ const p=tileToPx(Math.round(o.hx),Math.round(o.hy)); u.x+=(p.x-u.x)*0.02; u.y+=(p.y-u.y)*0.02; }
      stepAlong(u,dt,speed); return;
    }
    u.anim='idle'; u.moving=false; return;
  }
  // attack-move: приоритет целей — воины, боевые башни, крестьяне, потом здания
  if(o.kind==='amove'&&!def.healer){   // лекарь не воюет — он лечит (см. healer-ветку ниже)
    const t=pickAttackTarget(u, def.range>0?def.range:1.4, def.range>0?def.range+2:2.0);
    if(t){ u.order={kind:'attack', tid:t.id}; u.target=t; u.path=null; u.needsPath=true; o=u.order; }
  }
  if(o.kind==='attack'&&!def.healer){
    // цель «потеряна»: умерла ИЛИ здание уже снесено (hp у удалённого здания не обнуляется)
    if(!u.target||u.target.hp<=0||(!G.unitsById[u.target.id]&&!G.buildingsById[u.target.id])){ u.order={kind:'idle'}; u.target=null; return; }
    // КАЙТИНГ ЛУЧНИКА: враг ближнего боя подошёл ближе 1 тайла — отход на 2 тайла
    // с повторной атакой (сам отход ведёт блок 'kite' ниже). Скорость отхода ×2:
    // лучник (1.2) медленнее копейщика (1.6) — без рывка оторваться невозможно.
    if(u.type==='archer' && !isBuilding(u.target) && !u.target.flying &&
       UNIT[u.target.type].range===0){
      const tc=entCenter(u.target);
      if(Math.hypot(u.x-tc.x,u.y-tc.y) < TILEPX){
        u.order={kind:'kite', tid:u.target.id}; u.path=null; u.needsPath=true; return;
      }
    }
    const r=inRangeAttack(u,u.target);
    if(r.ok){
      u.anim='attack'; u.moving=false;
      const c=entCenter(u.target); if(Math.abs(c.x-u.x)>4) u.facing=c.x<u.x?-1:1;
      if(u.atkCd<=0){ u.atkCd=def.as;
        if(def.range>0) fireProjectile(u,u.target); else applyHit(u.type,u.owner,u.target,false,u);
      }
      return;
    }
    if(u.needsPath||u.pathTimer<=0||!u.path) ensurePath(u);
    if(!u.path||!u.path.length){ u.pathTimer=0.5; }
    stepAlong(u,dt,speed); return;
  }
  // Кайтинг: пятимся ОТ преследователя прямым вектором (без A* к фиксированной
  // точке — она осциллировала и залипала). Оторвались на 2 тайла — снова атака;
  // уперлись в препятствие/угол (свободен только боковой сдвиг) — принимаем бой.
  if(o.kind==='kite'){
    const t=u.target||(o.tid!=null?G.unitsById[o.tid]:null);
    if(!t||t.hp<=0){ u.target=null; u.order={kind:'idle'}; return; }
    u.target=t;
    const c=entCenter(t);
    const dx=u.x-c.x, dy=u.y-c.y; const d=Math.hypot(dx,dy)||1;
    if(d>=2*TILEPX){ u.order={kind:'attack', tid:t.id}; u.path=null; u.needsPath=true; o=u.order; }
    else{
      const flee=speed*2;                 // рывок отхода: лучник медленнее копейщика
      const stepLen=flee*TILEPX*dt;
      const nx=u.x+dx/d*stepLen, ny=u.y+dy/d*stepLen;
      let moved=false;
      const tt=pxToTile(nx,ny);
      if(tilePassable(Math.round(tt.x),Math.round(tt.y),u.owner)){ u.x=nx; u.y=ny; moved=true; }
      else{
        const t1=pxToTile(nx,u.y), t2=pxToTile(u.x,ny);   // скользим вдоль свободной оси
        if(tilePassable(Math.round(t1.x),Math.round(t1.y),u.owner)){ u.x=nx; moved=true; }
        else if(tilePassable(Math.round(t2.x),Math.round(t2.y),u.owner)){ u.y=ny; moved=true; }
      }
      if(moved){ u.anim='walk'; u.moving=true; if(Math.abs(dx)>2) u.facing=dx<0?-1:1; return; }
      // отступить некуда — стоим и принимаем бой (лучник ближнего боя не гибнет пассивно)
      u.order={kind:'attack', tid:t.id}; u.path=null; u.needsPath=true; o=u.order;
    }
  }
  /* ---------- ЛЕКАРЬ: сам ищет раненого, доходит и лечит (Ф-лекарь) ----------
     Не воюет: dmg 0, целей не выбирает (автоагрессия выключена ниже), не паникует.
     Приказ движения (move/amove/hold) для него главнее: марш по приказу, а раненых
     чинит по пути. Идёт к самому пострадавшему (% HP) своему бойцу в радиусе
     поиска, в пределах HEAL_R кастует (22 HP за каст, кадры 4-7). */
  if(def.healer && o.kind!=='move' && o.kind!=='amove' && o.kind!=='hold'){
    if(u._healCd>0) u._healCd-=dt;
    const HEAL_R=def.range, SEARCH=11;
    let t=u.target||(o.tid!=null?G.unitsById[o.tid]:null);
    if(!t||t.hp<=0||t.hp>=t.maxHp||t.owner!==u.owner) t=null;
    if(!t){
      let best=null, bf=2;   // минимальная доля HP
      for(const e of G.units){
        if(e.owner!==u.owner||e.hp<=0||e.garrisonB||UNIT[e.type].worker) continue;
        if(e===u||e.hp>=e.maxHp) continue;
        if(Math.hypot(e.x-u.x,e.y-u.y)>SEARCH*TILEPX) continue;
        const f=e.hp/e.maxHp;
        if(f<bf){ bf=f; best=e; }
      }
      t=best;
      if(t){ u.target=t; u.order={kind:'heal', tid:t.id}; u.path=null; u.needsPath=true; }
    }
    if(!t){ u.anim='idle'; u.moving=false; return; }
    const c=entCenter(t); const d=Math.hypot(u.x-c.x,u.y-c.y);
    if(d<=HEAL_R*TILEPX){
      u.anim='cast'; u.moving=false; if(Math.abs(c.x-u.x)>4) u.facing=c.x<u.x?-1:1;
      if(u._healCd<=0){
        u._healCd=def.as;
        t.hp=Math.min(t.maxHp, t.hp+def.heal);
        floaty(t.x,t.y-30,'+'+def.heal,'#7de07d');
        if(t.hp>=t.maxHp){ u.target=null; u.order={kind:'idle'}; }
      }
      return;
    }
    if(u.needsPath||!u.path||u.pathTimer<=0) ensurePath(u);
    if(!u.path||!u.path.length){ u.pathTimer=0.4; }
    stepAlong(u,dt,speed); return;
  }
  if(o.kind==='move'||o.kind==='amove'){
    if(u.needsPath||!u.path||u.pathTimer<=0) ensurePath(u);
    if(!u.path||!u.path.length){
      // «Упёрся — ломи»: у attack-move цель за стеной (пути НЕТ). Раньше юнит
      // впадал в idle и толпа столпилась у замка, ничего не ломая. Теперь —
      // крушим ближайшее ДОСТИЖИМОЕ вражеское здание; штраф за «уже долбящих»
      // размазывает штурм по фронту стены, а не бурит одну секцию.
      if(o.kind==='amove' && (u._blkT||0)<=0){
        const bt=blockedEngageTarget(u);
        if(bt){ u.order={kind:'attack', tid:bt.id}; u.target=bt; u.path=null; u.needsPath=true; return; }
        u._blkT=1;   // ничего достижимого вокруг — присмотреться через секунду
      }
      u.order={kind:'idle'}; return;
    }
    if(stepAlong(u,dt,speed)) u.order={kind:'idle'}; return;
  }
  if(o.kind==='gather'){ if(u.needsPath||!u.path||u.pathTimer<=0) ensurePath(u); if(stepAlong(u,dt,speed)){u.order={kind:'idle'};} return; }
  // ОСАДНЫЙ ЛАГЕРЬ: марш к точке сбора; на месте — стоянка, в наступление сами
  // не идём (в отличие от 'stand'), но на удар отвечаем (см. applyHit)
  if(o.kind==='hold'){
    const c=tileToPx(o.tx,o.ty);
    // допуск 1.6 тайла: сам тайл сбора может быть занят зданием — путь ведёт к соседу
    if(Math.hypot(u.x-c.x,u.y-c.y)<TILEPX*1.6){ u.anim='idle'; u.moving=false; return; }
    if(u.needsPath||!u.path||u.pathTimer<=0) ensurePath(u);
    stepAlong(u,dt,speed); return;
  }
  if(o.kind==='patrol'){
    // перехват ближайшего врага рядом с маршрутом, затем возврат к патрулю
    if(!u.target || u.target.hp<=0){
      const t=findNearestEnemyUnit(u, def.range>0?def.range+1:2);
      if(t){ u.target=t; u.path=null; u.needsPath=true; }
    }
    if(u.target && u.target.hp>0){
      const r=inRangeAttack(u,u.target);
      if(r.ok){ u.anim='attack'; const c=entCenter(u.target); if(Math.abs(c.x-u.x)>4)u.facing=c.x<u.x?-1:1;
        if(u.atkCd<=0){ u.atkCd=def.as; if(def.range>0)fireProjectile(u,u.target); else applyHit(u.type,u.owner,u.target,false,u); } return; }
      if(u.needsPath||!u.path||u.pathTimer<=0) ensurePath(u);
      if(!u.path||!u.path.length){ u.target=null; u.pathTimer=0.5; }
      stepAlong(u,dt,speed); return;
    }
    if(u.needsPath||!u.path||u.pathTimer<=0) ensurePath(u);
    if(stepAlong(u,dt,speed)){ // дошли до точки — идём обратно
      o.alt=o.alt?0:1;
      const s=uTile(u); const path=findPath(s.x,s.y,o.alt?o.bx:o.ax,o.alt?o.by:o.ay,u.owner);
      u.path=(path&&path.length>1)?path.slice(1):[]; u.needsPath=false; u._pv=G.pathVer|0;
    } return;
  }
  if(o.kind==='stand'&&!def.healer){   // лекарь не «вступает в бой»
    // стоя в обороне, юнит сам вступает в бой с врагом, вошедшим в 4 тайла
    // (дальше — по своей дальности: лучник стреляет со своей дистанции атаки)
    const t=findNearestEnemyUnit(u, Math.max(4, def.range>0?def.range:1.2));
    if(t){ const r=inRangeAttack(u,t);
      if(r.ok){ u.anim='attack'; u.moving=false; if(u.atkCd<=0){u.atkCd=def.as; if(def.range>0)fireProjectile(u,t); else applyHit(u.type,u.owner,t,false,u);} return; }
    }
    u.anim='idle'; u.moving=false; return;
  }
  // idle: автооборона (не для осадных) — враг в 4 тайлах вступает в бой сам,
  // дальний бой стреляет со своей дистанции (если она больше)
  if(!def.siegeOnly && !def.healer){
    const t=findNearestEnemyUnit(u, Math.max(4, def.range>0?def.range:1.2));
    if(t){ u.order={kind:'attack', tid:t.id}; u.target=t; u.path=null; u.needsPath=true; return; }
  }
  u.anim='idle'; u.moving=false;
}
function fireProjectile(u,tgt){
  const c=entCenter(tgt);
  const p={x:u.x,y:u.y-14, tgt, owner:u.owner, type:u.type, life:2.5, z:0, scale:1, src:u};
  if(u.type==='catapult'){
    // навесной бросок: летит по прямой к цели, но «поднимается» синусом —
    // визуально имитируется ростом масштаба снаряда 100% -> 160% -> 100%
    p.arc=true; p.dist0=Math.max(1, Math.hypot(c.x-p.x,c.y-p.y));
    p.x=u.x; p.y=u.y-30;
    sndFx('siege');
  } else sndFx('shoot');
  G.projs.push(p);
}
function projTick(p, dt){
  p.life-=dt;
  if(p.life<=0){ p.dead=true; return; }
  const tgt=p.tgt;
  if(!tgt||tgt.hp<=0){ p.dead=true; return; }
  const c=entCenter(tgt); const tx=c.x, ty=c.y-(isBuilding(tgt)?18:6);
  const dx=tx-p.x, dy=ty-p.y; const d=Math.hypot(dx,dy); const step=PROJ_SPEED*TILEPX*dt;
  if(d<=step){ p.dead=true;
    if(p.type==='cannon'){
      // ядро: прямой удар 40 (через common-броню) + splash 15 всем врагам в 1.5 тайла
      applyHit('cannon',p.owner,tgt,true,p.src);
      for(const e of G.units.slice()){
        if(e===tgt||e.owner===p.owner||e.hp<=0||e.garrisonB) continue;
        if(Math.hypot(e.x-tx,e.y-ty)<=1.5*TILEPX){
          const sd=Math.max(1,Math.round((UNIT.cannon.splash-armorOf(e))*fortPowerMul(p.src)));
          e.hp-=sd; floaty(e.x,e.y-24,'-'+sd,'#ff9a4a');
          if(e.hp<=0) destroyEntity(e,p.owner);
        }
      }
      if(Game&&Game.sound) Game.sound.boom();   // гул взрыва ядра
      G.booms.push({x:tx,y:ty,t:0});            // вспышка/дым в точке падения
      return;
    }
    applyHit(p.type,p.owner,tgt,true,p.src);
    const aoe=UNIT[p.type].aoe;
    if(aoe){ for(const e of G.units){ if(e===tgt||e.owner===p.owner||e.hp<=0)continue; if(Math.hypot(e.x-tx,e.y-ty)<aoe*TILEPX) applyHit(p.type,p.owner,e,true); } }
  } else {
    p.x+=dx/d*step; p.y+=dy/d*step;
    if(p.arc){
      const t=clamp(1-d/p.dist0,0,1);           // прогресс перелёта 0..1
      const lift=Math.sin(Math.PI*t);            // 0 -> 1 -> 0 (парабола)
      p.z=lift; p.scale=1+0.6*lift;              // 100% -> 160% -> 100%
    }
  }
}

/* ---------- здания ---------- */
function buildingTick(b, dt){
  if(!b.built){ b.buildLeft-=dt; if(b.buildLeft<=0){ b.built=true; G.stats[b.owner].built++; if(Game&&Game.sound)Game.sound.click();
    for(const u of G.units) if(u.type==='peasant'&&u.owner===b.owner&&u.jobB==null&&u.order.kind==='idle') assignWorker(u); } return; }
  // усиление строится FORT_UP_TIME секунд (оплачено по кнопке) — растёт уровень
  if(b.upT>0){ b.upT-=dt;
    if(b.upT<=0){ b.upT=0; b.up=(b.up||0)+1;
      const c=buildingCenter(b); floaty(c.x,c.y-40,'Ур.'+(b.up+1),'#ffd77a'); }
  }
  // ворота: приоткрываются, когда к ним подходит свой юнит/крестьянин; врагам ход закрыт
  // (tilePassable пропускает в ворота только владельца — враг обязан их разрушить)
  if(b.type==='gate'){
    const c=buildingCenter(b); const r2=(TILEPX*2.6)*(TILEPX*2.6);
    let open=false;
    for(const u of G.units){ if(u.owner!==b.owner||u.hp<=0) continue;
      if(dist2(u.x,u.y,c.x,c.y)<r2){ open=true; break; } }
    b.open=open;
  }
  // пассивное восстановление тоже платное (те же ресурсы, что и постройка)
  const plR=G.players[b.owner];
  if(b.hp<b.maxHp && G.time-b.lastHit>12 && plR && plR.res.f>0){
    const got=payRepair(b, 5*dt);
    if(got>0) b.hp=Math.min(b.maxHp,b.hp+got);
  }
  // КАНОНИРСКАЯ башня: автономна сразу после постройки (гарнизон не нужен).
  // Ядро: прямое попадание 40 + splash 15 в радиусе 1.5 тайла; бьёт по
  // земле и по воздуху (дракон). Мёртвая зона — ближе 1.5 тайла к основанию.
  if(b.type==='cannon'){
    b._cd-=dt;
    const c=buildingCenter(b);
    const RMIN=1.5*TILEPX, RMAX=7*fortRangeMul(b)*TILEPX;   // дальность +10% за уровень
    if(b._cd<=0){
      let best=null,bd=1e18;
      for(const e of G.units){
        if(e.owner===b.owner||e.hp<=0||e.garrisonB) continue;
        const d=Math.hypot(c.x-e.x,c.y-e.y);
        if(d<RMIN||d>RMAX) continue;              // мёртвая зона и потолок дальности
        // приоритет осадным (таран/катапульта), затем дракон, затем прочие
        const pr=(e.type==='ram'||e.type==='catapult')?0:(e.flying?1:2);
        const bp=best?(best.type==='ram'||best.type==='catapult'?0:(best.flying?1:2)):3;
        if(pr<bp||(pr===bp&&d<bd)){bd=d;best=e;}
      }
      if(best){ b._cd=UNIT.cannon.as; b._anim=0.5;      // кадр выстрела ~полсекунды
        G.projs.push({x:c.x,y:c.y-52,tgt:best,owner:b.owner,type:'cannon',life:3,arc:true,ball:true,src:b,dist0:Math.max(1,Math.hypot(c.x-best.x,c.y-best.y))});
      }
    }
    if(b._anim>0) b._anim-=dt;                       // авто-возврат к кадру «заряжена»
    return;
  }
  if(b.type==='tower'){
    // без гарнизона башня молчит; каждый лучник в ней — свой выстрел
    const g=towerGarrison(b);
    if(g<=0) return;
    b._cd-=dt; const rng=5*1.3*TILEPX;
    if(b._cd<=0){ const c=buildingCenter(b); let best=null,bd=1e18;
      for(const e of G.units){ if(e.owner===b.owner||e.hp<=0||e.garrisonB)continue; const d=Math.hypot(c.x-e.x,c.y-e.y); if(d<rng&&d<bd){bd=d;best=e;} }
      // башня стреляет: src — сама башня, чтобы «ответка на выстрел» работала и у разбойников
    if(best){ b._cd=1.5/g; for(let i=0;i<g;i++) G.projs.push({x:c.x+(i?6:-6),y:c.y-46,tgt:best,owner:b.owner,type:'archer',life:2.5,src:b}); }
    }
  }
}

/* ---------- туман войны ---------- */
function revealCircle(fog,cx,cy,r){
  const x0=Math.max(0,Math.floor(cx-r)),x1=Math.min(MAP-1,Math.ceil(cx+r));
  const y0=Math.max(0,Math.floor(cy-r)),y1=Math.min(MAP-1,Math.ceil(cy+r));
  for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){ if(dist2(x,y,cx,cy)<=r*r+1) fog[y*MAP+x]=1; }
}
function computeFog(pid){
  if(G.duelMode) return;   // «Дуэль ботов»: наблюдательский туман — всё открыто (стоит 1 с начала матча)
  const p=G.players[pid]; p.fogVisible.fill(0);
  // ночью обзор режет обеим сторонам одинаково (0.6×) — честный туман;
  // ПОГОДА: туман поля режет ещё сильнее (×0.5); со скалы/жилы — обзор +2 тайла
  const n=(1-0.4*nightFactor())*weatherVision();
  for(const b of G.buildings) if(b.owner===pid){ const def=BUILD[b.type]; const t=tileToPx(b.tx+(b.fp-1)/2,b.ty+(b.fp-1)/2); revealCircleOn(p.fogVisible, pxToTile(t.x,t.y).x, pxToTile(t.x,t.y).y, (def.vision||5)*n); }
  for(const u of G.units) if(u.owner===pid){ const t=uTile(u); const bonus=u.flying?0:(onHighGround(u)?HIGH_GROUND_VIS:0); revealCircleOn(p.fogVisible,t.x,t.y,((UNIT[u.type].sight||6)+bonus)*n); }
  for(let i=0;i<p.fogExplored.length;i++) if(p.fogVisible[i]) p.fogExplored[i]=1;
}
function revealCircleOn(fog,cx,cy,r){
  const x0=Math.max(0,Math.floor(cx-r)),x1=Math.min(MAP-1,Math.ceil(cx+r));
  const y0=Math.max(0,Math.floor(cy-r)),y1=Math.min(MAP-1,Math.ceil(cy+r));
  for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) if(dist2(x,y,cx,cy)<=r*r+1) fog[y*MAP+x]=1;
}

/* ---------- экономика ---------- */
function economyTick(dt){
  for(const pid of [0,1]){
    const p=G.players[pid];
    p.res.f=Math.max(0, p.res.f - totalSouls(pid)*FOOD_PER_UNIT*dt);
    const famine=p.res.f<=0;
    // прирост крестьян: голод останавливает, избыток еды (+300) ускоряет в 2 раза.
    // АВТО — только пока крестьян меньше 10: дальше замок их не производит,
    // игрок (или бот) «Привлечь крестьянина» в Цитадели — за еду и по времени.
    p.peasantTimer-=dt*(famine?0:(p.res.f>300?2:1));
    if(p.peasantTimer<=0 && peasantCount(pid)<AUTO_PEASANT_CAP && totalSouls(pid)+p.trainQ.length < p.popMax && !famine){
      const k=b0(pid);
      if(k){
        // спавн ЗА блокирующим кольцом донжона (art-стены), в сторону центра карты
        const dir=pid===0?1:-1, cxx=k.tx+(k.fp-1)/2, cyy=k.ty+(k.fp-1)/2;
        addUnit(pid,'peasant', cxx+dir*(k.fp+0.6+rnd(0,1)), cyy+dir*(k.fp+0.6+rnd(0,1)), k);
      }
      p.peasantTimer=PEASANT_INTERVAL;
    }
    queueTick(p,dt);
    // периодический ребаланс: свободные крестьяне идут работать
    p._rebal=(p._rebal||0)-dt;
    if(p._rebal<=0){ p._rebal=3;
      for(const u of G.units) if(u.type==='peasant'&&u.owner===pid&&u.order.kind==='idle'&&!u.jobB) assignWorker(u);
    }
  }
}

/* ---------- боевые заряды / глобальный тик ---------- */
// Кадры спрайта (5 на лист): 0 = стоит, 1-2 = идёт (цикл), 3-4 = атакует (цикл).
// Крестьянин «на работе» получает.anim===число (3/4) — машинист машет инструментом.
function frameOf(u){
  if(u.flying){
    // дракон: кадры 0-3 полёт, 4-5 огненное дыхание (2 последних слайда листа —
    // «пепел/дым» — по ТЗ не показываем; цикл дыхания вдвое медленнее)
    if(u.anim==='attack') return 4+(Math.floor(u.animT*4)%2);
    return Math.floor(u.animT*4)%4;
  }
  if(typeof u.anim==='number') return clamp(u.anim,0,4);
  if(u.anim==='cast') return 4+(Math.floor(u.animT*4)%4);   // лекарь: каст 4-7 (ряд «зелье вверх»)
  if(u.anim==='walk') return 1+(Math.floor(u.animT*5)%2);
  if(u.anim==='attack') return 3+(Math.floor(u.animT*4)%2);
  return 0;
}
function unitTick(u, dt){
  const pl=G.players[u.owner]||NEUTRAL;   // нейтралы (owner=2) без экономики — заглушка
  const famine=pl.res.f<=0;
  u.animT+=dt; u.atkCd-=dt; u.pathTimer-=dt;
  if(u._blkT>0) u._blkT-=dt;   // троттлинг «упёрся — ломи» (см. amove-обработчик)
  // ДРАКОН: полёт по прямой игнорирует местность, стены и расталкивание
  if(u.flying){ dragonTick(u,dt); u.frame=frameOf(u); return; }
  /* ГОЛОД бьёт по телу: когда еда на нуле, каждые 10 секунд юнит теряет 1%
     здоровья (от максимума). Долгая блокада продовольствия приводит к потерям
     даже без боя; раненые (HP и так низок) умирают быстрее. Ели — таймер
     сытости обнуляется, отсчёт начинается заново. Не трогает драконов (выше
     ранний return) и нейтралов (owner≥2: разбойники/драконы). */
  if(famine && u.owner<2 && u.hp>0){
    u._starvT=(u._starvT||0)+dt;
    if(u._starvT>=10){
      u._starvT-=10;
      u.hp-=u.maxHp*0.01;
      if(u.hp<=0){ floaty(u.x,u.y-30,'голод','#c9a06a'); destroyEntity(u,null); return; }
    }
  } else u._starvT=0;
  // здание построили поверх юнита (или втолкнули) — вытолкнуть на свободную клетку
  if(!u.garrisonB) unstickUnit(u);
  // Регенерация: пассивно +1 HP / 10с (как раньше); рядом со своим Лагерем
  // (≤ CAMP_R тайлов) — быстрее. Голод (нет еды) останавливает реген.
  if(u.hp>0 && u.hp<u.maxHp && !famine){
    const rate = (u.owner<2 && nearOwnCamp(u)) ? CAMP_REGEN : 0.1;
    u.hp=Math.min(u.maxHp, u.hp+rate*dt);
  }
  if(u.type==='peasant') peasantTick(u,dt,famine); else combatTick(u,dt,famine);
  u.frame=frameOf(u);
  if(u.garrisonB) return;   // лучники в башне не участвуют в расталкивании (они «внутри»)
  /* Расталкивание с УЧЁТОМ МАССЫ: сдвиг юнита обратно пропорционален его
     собственной массе — таран/катапульта (mass 3) не сдвинут peasant (0.8),
     мечник расталкивает копейщиков, плотная толпа при штурме перестаёт
     складываться в кашу. Перпендикулярный «разъезд» для своих — встречные
     потоки расходятся за пару тиков, а не таранят друг друга. */
  const sep=UNIT[u.type].sel+6;
  const myMass=UNIT[u.type].mass||1;
  let vx=0,vy=0;
  for(const e of G.units){
    if(e===u||e.hp<=0||e.garrisonB||e.flying) continue;
    const dx=u.x-e.x, dy=(u.y-e.y)*2;      // экранный Y — это «глубина»: жёстче расталкиваем по X
    const d2=dx*dx+dy*dy;
    if(d2<0.001||d2>=sep*sep) continue;
    const d=Math.sqrt(d2), w=1-d/sep, inv=1/d;
    // доля сдвига u: чем тяжелее сосед e, тем сильнее уходит u (у тяжёлого доля мала)
    const share=(UNIT[e.type].mass||1)/(myMass+(UNIT[e.type].mass||1));
    vx+=dx*inv*w*share; vy+=dy*inv*w*share*0.35;
    if(e.owner===u.owner){                 // своим добавляем боковой сдвиг — встречные расходятся, а не таранят
      const lane=(u.id&1)?1:-1;
      vx+=-dy*inv*w*0.4*lane; vy+=dx*inv*w*0.14*lane;
    }
  }
  if(vx||vy){
    const k=sep*0.45;
    const nx=clamp(u.x+vx*k,-2050,2050), ny=clamp(u.y+vy*k,-60,2100);
    // не вталкивать в здания: если новая клетка занята — только вдоль свободной оси
    const t=pxToTile(nx,ny);
    if(tilePassable(Math.round(t.x),Math.round(t.y),u.owner)){ u.x=nx; u.y=ny; }
    else {
      const tx=pxToTile(nx,u.y), ty=pxToTile(u.x,ny);
      if(tilePassable(Math.round(tx.x),Math.round(tx.y),u.owner)) u.x=nx;
      else if(tilePassable(Math.round(ty.x),Math.round(ty.y),u.owner)) u.y=ny;
    }
  }
}
function simTick(dt){
  if(G.over) return;
  G.time+=dt;
  economyTick(dt);
  ruinsTick(dt);
  banditCampTick(dt);
  treasureTick(dt);
  dragonEventTick(dt);
  for(const b of G.buildings) buildingTick(b,dt);
  const snap=G.units.slice(); for(const u of snap) if(G.unitsById[u.id]) unitTick(u,dt);
  buildingCollision();   // юниты не входят в здания: буфер BLD_CLEAR от фундаментов
  for(const p of G.projs) projTick(p,dt);
  G.projs=G.projs.filter(p=>!p.dead);
  for(const f of G.floaties) f.life-=dt;
  G.floaties=G.floaties.filter(f=>f.life>0);
  for(const bo of G.booms) bo.t+=dt;
  G.booms=G.booms.filter(bo=>bo.t<0.45);
  for(const s of G.shards){ s.t+=dt; s.vy+=340*dt; s.x+=s.vx*dt; s.y+=s.vy*dt; }
  G.shards=G.shards.filter(s=>s.t<1.1);
  for(const p of G.puffs){ p.t+=dt; p.y+=p.vy*dt; p.r+=14*dt; }
  G.puffs=G.puffs.filter(p=>p.t<1.2);
  dyingTick(dt);   // просадка гибнущих зданий (G.over-ветка здесь не сработает — выход выше)
  computeFog(0); computeFog(1);
  weatherTick(dt);
  updateBot(dt);
  // сэмпл истории матча (график финального экрана) — раз в 10 секунд
  if(G.time>=G.histNext){
    G.histNext=G.time+10;
    const eco=pid=>{const p=G.players[pid];return p.res.w+p.res.s+p.res.i+p.res.f;};
    G.hist.push({t:Math.round(G.time), e0:Math.round(eco(0)), e1:Math.round(eco(1)), a0:armyCount(0), a1:armyCount(1)});
    while(G.hist.length>400) G.hist.shift();   // потолок памяти: 400 точек = ~час игры
    // «в меньшинстве» — непрерывный стаж: армия противника больше моей (достижение Ф-8)
    if(armyCount(0)<armyCount(1)) G._minorT=(G._minorT||0)+10; else G._minorT=0;
  }
}
