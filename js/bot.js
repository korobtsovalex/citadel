'use strict';
/* ================= BOT: Экономика / Оборона / Штурм (по ТЗ) ================= */
/* Сложность задаётся в Game.difficulty; бот = игрок 1. */

const BOT_DIFF = {
  easy:   {think:5,   gather:0.8,  buildSiege:false, atkNeed:9,
           siegeFirst:300, siegeExtra:6, rallyS:22, waveGap:90,  maxWaves:1},
  normal: {think:3,   gather:1.0,  buildSiege:true,  atkNeed:6,
           siegeFirst:240, siegeExtra:4, rallyS:20, waveGap:60,  maxWaves:3},
  hard:   {think:2,   gather:1.25, buildSiege:true,  atkNeed:6,
           siegeFirst:150, siegeExtra:2, rallyS:12, waveGap:25,  maxWaves:99},
};
/* Профиль осады по сложности (ТЗ-4):
   siegeFirst — когда первая волна (сек); siegeExtra — насколько армия должна
   превысить atkNeed для штурма; rallyS — стоянка лагерем; waveGap — передышка
   между волнами; maxWaves — сколько волн водит бот (hard — почти без передышки
   и волнами без конца). easy осаду по сути не водит (buildSiege:false). */

function botApplyDifficulty(diff){
  const d=BOT_DIFF[diff]||BOT_DIFF.normal;
  G.bot.think=d.think; G.bot.gatherMult=d.gather; G.bot.buildSiege=d.buildSiege; G.bot.atkNeed=d.atkNeed;
  G.bot.siegeFirst=d.siegeFirst; G.bot.siegeExtra=d.siegeExtra; G.bot.rallyS=d.rallyS;
  G.bot.waveGap=d.waveGap; G.bot.maxWaves=d.maxWaves;
  G.players[1].gatherMult=d.gather;   // применяется в addResource
  G.players[0].gatherMult=1;
  G.bot.timer=1;
}

/* --- половина карты бота: тайлы с tx+ty >= MAP --- */
function onBotHalf(tx,ty){ return (tx+ty)>=MAP; }
function enemiesOnBotHalf(){
  let n=0;
  for(const u of G.units){ if(u.owner===0 && !UNIT[u.type].worker){ const t=pxToTile(u.x,u.y); if(onBotHalf(t.x,t.y)) n++; } }
  return n;
}

function botKeepHpFrac(){ const k=b0(1); return k? k.hp/k.maxHp : 0; }
function botArmy(){ const a=[]; for(const u of G.units) if(u.owner===1&&!UNIT[u.type].worker) a.push(u); return a; }
function botCountType(t){ let n=0; for(const u of G.units) if(u.owner===1&&u.type===t) n++; for(const q of G.players[1].trainQ) if(q.type===t) n++; return n; }
function botHasBuilt(type){ return !!hasBuilt(1,type); }

/* --- поиск места под постройку: спираль вокруг базы --- */
function botFindSpot(type, maxR){
  const k=b0(1); if(!k) return null;
  const cx=k.tx+(k.fp-1)/2, cy=k.ty+(k.fp-1)/2;
  const off=[];
  for(let r=2;r<=maxR;r++) for(let a=0;a<r*8;a++){
    const ang=a/(r*8)*Math.PI*2;
    off.push([Math.round(cx+Math.cos(ang)*r), Math.round(cy+Math.sin(ang)*r)]);
  }
  for(const [x,y] of off){ if(canPlace(1,type,x,y)) return [x,y]; }
  return null;
}
/* место для стены — кольцом вокруг донжона */
function botFindWallSpot(){
  const k=b0(1); if(!k) return null;
  const x0=k.tx-4, x1=k.tx+k.fp+3, y0=k.ty-4, y1=k.ty+k.fp+3;
  const cand=[];
  for(let x=x0;x<=x1;x++) for(let y=y0;y<=y1;y++){
    const ring=(x<=x0+1||x>=x1-1||y<=y0+1||y>=y1-1);
    if(ring && canPlace(1,'wall',x,y)) cand.push([x,y]);
  }
  if(!cand.length) return null;
  return cand[ri(0,cand.length-1)];
}

/* ============ РАЗУМ АТАКИ: цель выбираем, толпу рассеиваем ============
   Раньше вся армия шла в центр вражеского донжона: толпа в одной точке
   гибнет от орудий/башен/урона по площади. Теперь бот думает:
   - подавление: пушки и башни с гарнизоном выбивают колонну — на них уходит
     до половины армии, цель берётся та, куда уже послали меньше штурмующих;
     молчащие башни (без гарнизона) не трогаем — они не стреляют;
   - тараны — к ближайшему вражескому зданию (стены на пути), катапульты —
     к ближайшей обороне, а без неё к донжону (дальность 6.4 перестреливает);
   - ближний бой охватывает: каждому юниту своя точка атаки ровно по кольцу
     вокруг донжона (attack-move сам подберёт цели по пути);
   - при перевесе (армия >= atkNeed+4) до 3 лучников уходят в тыл врага к самой
     дальней экономической постройке — ломают экономику и стягивают оборону. */
function botSuppress(){
  return G.buildings.filter(b=>b.owner===0&&b.built&&b.hp>0&&(b.type==='cannon'||(b.type==='tower'&&towerGarrison(b)>0)));
}
function botEnemyEcon(){
  return G.buildings.filter(b=>b.owner===0&&b.built&&b.hp>0&&['farm','sawmill','quarry','ironsite','store'].includes(b.type));
}
/* сколько штурмующих бота УЖЕ заняты этой постройкой (для равномерного дележа) */
function botAssignedTo(bid){ let n=0; for(const u of G.units) if(u.owner===1&&u.order.kind==='attack'&&u.order.tid===bid) n++; return n; }
/* ближайший проходимый тайл к (tx,ty) — точка охвата не должна быть внутри стены */
function botFreeAround(tx,ty){
  for(let r=0;r<=4;r++) for(let dx=-r;dx<=r;dx++) for(let dy=-r;dy<=r;dy++){
    if(Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
    if(tilePassable(tx+dx,ty+dy,1)) return [tx+dx,ty+dy];
  }
  return [tx,ty];
}
function botNearestOf(u,list){ let best=null,bd=1e18;
  for(const b of list){ const c=buildingCenter(b); const d=Math.hypot(u.x-c.x,u.y-c.y); if(d<bd){bd=d;best=b;} } return best; }

/* ============ ОСАДА: волны штурма ============
   Простого «все в атаку» не хватает ощущения осады. Теперь бот водит ВОЛНЫ:
   1) армия выросла (и лагерь построен, и время >= 4:00) — марш к точке сбора
      в 8 тайлах от Цитадели игрока (за радиусом башен и канонирок) и стоянка
      лагерем ('hold'): юниты не лезут по одному, только самооборона;
   2) за 5с до штурма — предупреждение, затем общий штурм с ролями
      (ботAssignAttack: тараны — в ПЕРВУЮ ОЧЕРЕДЬ по воротам, потом стены;
      катапульты — по обороне с дистанции; пехота — охват кольцом);
   3) армия редет ниже порога — отбой: «осада снята», бот снова наращивает
      силы и через некоторое время приходит следующая волна.
   Прорыв: разрушенные Ворота/Стены игрок видит по баннеру (см. destroyEntity). */
const SIEGE_FIRST=240;      // сек — осады раньше 4:00 не бывает (профиль сложности может переопределить)
const SIEGE_EXTRA=4;        // армия >= atkNeed+EXTRA — готова к штурму (fallback)
const SIEGE_RALLY_S=20;     // стоянка лагерем до сигнала штурма (fallback)
const SIEGE_GAP_S=60;       // передышка между волнами (fallback)
function botRallyPoint(){
  const pk=b0(0), bk=b0(1); if(!pk) return null;
  const px=pk.tx+(pk.fp-1)/2, py=pk.ty+(pk.fp-1)/2;
  const bx=bk?bk.tx+(bk.fp-1)/2:MAP, by=bk?bk.ty+(bk.fp-1)/2:MAP;
  let dx=bx-px, dy=by-py; const d=Math.hypot(dx,dy)||1; dx/=d; dy/=d;
  const rr=(pk.fp-1)/2+8;   // за дальностью башни (6.5) и канонирки (7)
  return botFreeAround(Math.round(px+dx*rr), Math.round(py+dy*rr));
}
function issueHold(u,pt){ if(!pt) return; u.order={kind:'hold', tx:pt[0], ty:pt[1]}; u.target=null; u.path=null; u.needsPath=true; }
function botSiegeTick(dt){
  const s=G.siege; if(!s) return;
  const ek=b0(0); if(!ek) return;
  const army=botArmy().length, need=G.bot.atkNeed||6;
  if(s.phase==='none'){
    // условия старта волны — из профиля сложности; после отбоя предыдущей волны
    // действует передышка nextWave; лимит maxWaves ограничивает напор (hard — ∞)
    if(G.bot.state!=='defense' && G.time>=(G.bot.siegeFirst||SIEGE_FIRST) && G.time>=s.nextWave &&
       s.wave < (G.bot.maxWaves||99) && botHasBuilt('siege') && army>=need+(G.bot.siegeExtra!=null?G.bot.siegeExtra:SIEGE_EXTRA)){
      s.phase='rally'; s.timer=G.bot.rallyS||SIEGE_RALLY_S; s.warned=false; s.wave++;
      s.rally=botRallyPoint();
      // лучников в башнях не срываем: иначе уйдёт приказ 'garrison', а garrisonB
      // останется — невидимый юнит зашагает по карте
      for(const u of botArmy()) if(!u.garrisonB) issueHold(u,s.rally);
      banner('ОСАДА: противник выставляет лагерь у ваших стен','#ffb27a',5);
      if(Game&&Game.sound) Game.sound.horn();
    }
    return;
  }
  if(s.phase==='rally'){
    // пополнение, подошедшее к базе, марширует к лагерю (уже стоящие у лагеря
    // не дёргаем: иначе каждый тик переплетались бы пути у всей толпы)
    const rp=tileToPx(s.rally[0],s.rally[1]);
    for(const u of botArmy()){
      const k=u.order.kind;
      if((k==='idle'||k==='gather') && Math.hypot(u.x-rp.x,u.y-rp.y)>TILEPX*3) issueHold(u,s.rally);
    }
    if(!s.warned && s.timer<=5){ s.warned=true;
      banner('Из осадного лагеря слышен боевой рог...','#ff8a5a',4.5);
      if(Game&&Game.sound) Game.sound.horn();
    }
    s.timer-=dt;
    if(s.timer<=0){
      s.phase='assault'; s.timer=0;
      banner('ШТУРМ! Осада — волна '+s.wave,'#ff5949',5);
      if(Game&&Game.sound) Game.sound.roar();
      botAssignAttack(botArmy());
    }
    return;
  }
  if(s.phase==='assault'){
    s.timer+=dt;
    // армия тает — отбой; передышка waveGap (профиль) до следующей волны.
    // На харде волна может и не отступить (армия восстанавливается) — тогда
    // «волна» просто продолжается, а штурмующие подкрепляются из тыла.
    if(s.timer>45 && army<need-2){
      s.phase='none'; s.rally=null; s.nextWave=G.time+(G.bot.waveGap||SIEGE_GAP_S);
      banner(s.wave>=(G.bot.maxWaves||99)?'Осада снята — противник отходит!':'Противник перегруппировывается — жди новую волну...','#8be08b',4);
    }
  }
}

/* Раздать приказ атаки списку юнитов (обычно — простаивающим). */
function botAssignAttack(units){
  const ek=b0(0); if(!ek||!units.length) return;
  G.bot._atkSeed=(G.bot._atkSeed||0)+0.35;           // точки охвата не повторяются между волнами
  const eb=G.buildings.filter(b=>b.owner===0&&b.built&&b.hp>0);
  if(!eb.length){ issueMove(units,ek.tx,ek.ty,true); return; }
  const army=botArmy().length, need=G.bot.atkNeed||6;
  const list=units.slice();
  // --- диверсия в тыл: экономическая постройка дальше всего от донжона ---
  if(army>=need+4){
    const econ=botEnemyEcon();
    if(econ.length){
      const kc=buildingCenter(ek);
      econ.sort((a,b)=>{ const ca=buildingCenter(a),cb=buildingCenter(b);
        return Math.hypot(cb.x-kc.x,cb.y-kc.y)-Math.hypot(ca.x-kc.x,ca.y-kc.y); });
      const tgt=econ[0], tc=buildingCenter(tgt);
      let n=0;
      for(let i=list.length-1;i>=0&&n<3;i--){
        const u=list[i];
        if(u.type!=='archer'||u.flying) continue;
        if(Math.hypot(u.x-tc.x,u.y-tc.y)<=UNIT.archer.range*TILEPX) continue;   // уже на месте — не дёргаем
        issueMove([u],tgt.tx,tgt.ty,true); list.splice(i,1); n++;
      }
    }
  }
  // --- раздача остальным ---
  // ВОРОТА — приоритет таранов: пророчим брешь в обороне (иначе таран упрётся в стену)
  const gates=eb.filter(b=>b.type==='gate'&&b.hp>0);
  list.forEach((u,i)=>{
    if(u.type==='ram'){
      // 1) Ворота; 2) иначе ближайшее здание (стена на пути); 3) донжон
      let t=gates.length?botNearestOf(u,gates):null;
      if(!t) t=findNearestEnemyBuilding(u,999)||ek;
      issueAttackUnits([u],t); return;
    }
    if(u.type==='catapult'){                  // катапультa: ближайшая оборона, иначе донжон
      const forts=eb.filter(b=>b.type==='cannon'||b.type==='tower');
      issueAttackUnits([u], forts.length?botNearestOf(u,forts):ek); return;
    }
    // подавление огневых точек — до половины армии, равномерно по башням:
    // цель = ближайшая с поправкой «+2 тайла за каждого уже посланного»
    const forts=botSuppress();
    if(forts.length){
      const cap=Math.floor(army*0.5)+1;
      let want=0; for(const b of forts) want+=botAssignedTo(b.id);
      if(want<cap){
        let best=null,bs=1e18;
        for(const b of forts){ const c=buildingCenter(b);
          const s=Math.hypot(u.x-c.x,u.y-c.y)+botAssignedTo(b.id)*2*TILEPX;
          if(s<bs){bs=s;best=b;} }
        if(best){ issueAttackUnits([u],best); return; }
      }
    }
    // охват: своя точка на кольце вокруг донжона (attack-move сам подберёт цели)
    const cx=ek.tx+(ek.fp-1)/2, cy=ek.ty+(ek.fp-1)/2;
    const ang=(i/Math.max(1,list.length))*Math.PI*2+G.bot._atkSeed;
    const rr=(ek.fp-1)/2+1.6;
    const pt=botFreeAround(Math.round(cx+Math.cos(ang)*rr),Math.round(cy+Math.sin(ang)*rr));
    issueMove([u],pt[0],pt[1],true);
  });
}

/* --- проверка состояний (раз в интервал мышления) --- */
function botCheckState(){
  const army=botArmy().length;
  const need = G.bot.atkNeed||6;
  let st='econ';
  if(enemiesOnBotHalf()>=3 || botKeepHpFrac()<0.7) st='defense';
  else if(army>=need || (G.time>300 && army>=need-2)) st='attack';
  if(st!==G.bot.state){
    G.bot.state=st;
    if(st==='attack'){
      // разумный штурм: каждому юниту своя роль и своя точка атаки.
      // Когда ОСАДА возможна (лагерь + время), армию НЕ бросаем сразу —
      // волну ведёт botSiegeTick: сбор лагерем, предупреждение, общий штурм.
      if(!(botHasBuilt('siege') && G.time>=(G.bot.siegeFirst||SIEGE_FIRST))) botAssignAttack(botArmy());
    } else if(st==='defense'){
      // дом под ударом — осадный лагерь сворачиваем (штурм уже в деле — тот продолжается)
      if(G.siege && G.siege.phase==='rally'){ G.siege.phase='none'; G.siege.rally=null; }
      // все юниты атакуют ближайшего врага на своей половине
      for(const u of botArmy()){
        const t=findNearestEnemyUnit(u, 20);
        if(t) issueAttackUnits([u],t); else { issueStand([u]); }
      }
    }
  }
}

/* --- действия по таблице приоритетов --- */
function botBuildOrTrain(type){
  if(type==='wall'){ const s=botFindWallSpot(); if(s) return tryPlace(1,'wall',s[0],s[1]); return null; }
  const maxR=(type==='farm')?10:14;
  const s=botFindSpot(type,maxR);
  if(s) return tryPlace(1,type,s[0],s[1]);
  return null;
}

function botThinkEcon(){
  const p=G.players[1];
  const farms=countBuilt(1,'farm');
  // Еда — приоритет жизни: без фермы экономика рушится. Строим рано и держим >=2.
  if((farms<1 || p.res.f<80) && p.res.w>=40){ if(botBuildOrTrain('farm')) return true; }
  if(countBuilt(1,'sawmill')<2 && p.res.w>=30){ if(botBuildOrTrain('sawmill')) return true; }
  if(farms<2 && p.res.f<110 && p.res.w>=40){ if(botBuildOrTrain('farm')) return true; }
  if(countBuilt(1,'quarry')<1 && p.res.w>=50 && p.res.s>=10){ if(botBuildOrTrain('quarry')) return true; }
  // дома под население (выше приоритета: без жилья и авто-прирост, и «Привлечь» стоят)
  if(p.res.w>=30 && totalSouls(1)>=p.popMax-1){ if(botBuildOrTrain('house')) return true; }
  if(!botHasBuilt('barracks') && p.res.w>=80 && p.res.s>=40){ if(botBuildOrTrain('barracks')) return true; }
  if(countBuilt(1,'ironsite')<1 && p.res.w>=60 && p.res.s>=30){ if(botBuildOrTrain('ironsite')) return true; }
  // склад при заполнении
  if(p.res.w>storageCap(1)*0.8){ if(botBuildOrTrain('store')) return true; }
  // крестьяне: авто-прирост замка только до 10 — дальше бот сам «Привлекает» за еду.
  // НИЖЕ найма воинов: вербовка не должна съедать продовольственный бюджет армии.
  if(p.res.f>=60 && peasantCount(1)-p.trainQ.length>=1){ if(trainStart(1,'spearman')) return true; }
  if(peasantCount(1)+p.trainQ.length<13 && canRecruitPeasant(1) && p.res.f>=150){ if(recruitPeasant(1)) return true; }
  return false;
}
/* Бот чинит укрепления (ТЗ-2): под осадой игрок может латать стену крестьянами,
   бот — нет, и оборона «текла». Раз в шаг обороны: самое пострадавшее своё
   укрепление (Цитадель/стена/башня/канонирка/ворота) ниже 60% — отправить до 3
   свободных крестьян чинить, если хватает ресурсов. Рабочих не отрывать надолго:
   берём простаивающих, при их отсутствии — до 2 добытчиков (issueRepair сам
   вернёт их к работе после починки). */
function botRepairDamaged(){
  const p=G.players[1]; if(!p) return;
  const fort=['keep','wall','tower','cannon','gate'];
  let dmg=null,best=1;
  for(const b of G.buildings){
    if(b.owner!==1||!b.built||!fort.includes(b.type)) continue;
    const frac=b.hp/b.maxHp; if(frac<best){best=frac;dmg=b;}
  }
  if(!dmg||best>=0.6) return;
  // бригада уже латает это же укрепление — не дёргать каждый шаг мысли
  for(const u of G.units) if(u.owner===1&&u.order.kind==='repair'&&u.order.bid===dmg.id) return;
  const rc=repairCostOf(dmg); const miss=1-best;
  const need={}; for(const k of ['w','s','i','f']) if(rc[k]) need[k]=Math.ceil(rc[k]*miss*0.5); // латаем половину разрыва за раз
  if(!canAfford(1,need)) return;
  const idle=G.units.filter(u=>u.owner===1&&u.type==='peasant'&&!u.garrisonB&&u.order.kind==='idle');
  const crew=idle.slice(0,3);
  if(crew.length<2){ // простаивающих мало — добираем до 2 добытчиков (вернутся сами)
    const workers=G.units.filter(u=>u.owner===1&&u.type==='peasant'&&!u.garrisonB&&u.order.kind!=='idle'&&!crew.includes(u));
    crew.push(...workers.slice(0,2-crew.length));
  }
  if(crew.length) issueRepair(crew,dmg);
}
function botThinkDefense(){
  const p=G.players[1];
  // P0(починка): самое битое укрепление —латать крестьянами, если есть чем
  botRepairDamaged();
  // P0: башни без лучников — завести гарнизон из свободных лучников
  const towers=G.buildings.filter(b=>b.owner===1&&b.type==='tower'&&b.built);
  for(const t of towers){
    if(towerGarrison(t)>=(BUILD.tower.garrisonMax||0)) continue;
    const free=botArmy().filter(u=>u.type==='archer'&&(u.order.kind==='idle'||u.order.kind==='stand'));
    if(free.length){ issueGarrison(free,t); }
  }
  // P1: стена разрушена (построено больше, чем стоит целых) и хватает камня -> Стена
  const walls=G.buildings.filter(b=>b.owner===1&&b.type==='wall').length;
  if(G.stats[1].wallsBuilt>walls && p.res.s>=20 && p.res.w>=10){ if(botBuildOrTrain('wall')) return true; }
  // P2: Лучник
  if(trainStart(1,'archer')) return true;
  // P3: Копейщик или Мечник
  if(trainStart(1,'swordsman')) return true;
  if(trainStart(1,'spearman')) return true;
  // подкрепление экономики обороны: башня у донжона
  if(countBuilt(1,'tower')<2 && p.res.s>=80 && p.res.w>=40){ const s=botFindSpot('tower',6); if(s) return tryPlace(1,'tower',s[0],s[1]); }
  // жильё и крестьяне даже в фазе штурма: без них армия «сдыхается» (каждый найм — минус крестьянин)
  if(p.res.w>=30 && totalSouls(1)>=p.popMax-1){ if(botBuildOrTrain('house')) return true; }
  if(peasantCount(1)+p.trainQ.length<12 && canRecruitPeasant(1) && p.res.f>=150){ if(recruitPeasant(1)) return true; }
  return false;
}
function botThinkAttack(){
  const p=G.players[1];
  botRepairDamaged();   // пока армия штурмует, база под ответным огнём — латать
  // приоритет выживания: еда в опасности -> строим ферму и выходим из штурма по ресурсам
  if(countBuilt(1,'farm')<2 && p.res.f<120 && p.res.w>=40){ if(botBuildOrTrain('farm')) return true; }
  // P1: есть Таран в очереди/на поле -> 2 Мечников прикрытия
  const rams=botCountType('ram')+botCountType('catapult');
  if(rams>0){
    let ok=trainStart(1,'swordsman'); ok=trainStart(1,'swordsman')||ok;
    if(ok) return true;
  }
  // P2: Таран (если есть Лагерь и ресурсы)
  if(G.bot.buildSiege && botHasBuilt('siege') && trainStart(1,'ram')) return true;
  // P3: тратить лишние ресурсы на Лучников и Копейщиков
  if(trainStart(1,'archer')) return true;
  if(trainStart(1,'spearman')) return true;
  if(trainStart(1,'swordsman')) return true;
  // жильё/крестьяне: армия тратит людей — пополняем и дом, и приток
  if(p.res.w>=30 && totalSouls(1)>=p.popMax-1){ if(botBuildOrTrain('house')) return true; }
  if(peasantCount(1)+p.trainQ.length<12 && canRecruitPeasant(1) && p.res.f>=150){ if(recruitPeasant(1)) return true; }
  // построил лагерь, если ещё нет
  if(G.bot.buildSiege && !botHasBuilt('siege') && botBuildOrTrain('siege')) return true;
  if(!botHasBuilt('barracks') && botBuildOrTrain('barracks')) return true;
  return false;
}
function countBuilt(pid,type){ let n=0; for(const b of G.buildings) if(b.owner===pid&&b.type===type) n++; return n; }

function botThink(){
  botCheckState();
  // одно «первое доступное действие» из таблицы
  if(G.bot.state==='econ') botThinkEcon();
  else if(G.bot.state==='defense') botThinkDefense();
  else botThinkAttack();
}

/* --- управление войсками между мыслями --- */
function botControl(){
  const army=botArmy();
  if(!army.length) return;
  const s=G.siege;
  if(G.bot.state==='attack'){
    const idle=army.filter(u=>u.order.kind==='idle');
    if(s && (s.phase==='rally'||s.phase==='assault')){
      // марш к лагерю ведёт botSiegeTick; в прорыве простаивающие (цель умерла)
      // получают новую роль/точку атаки
      if(s.phase==='assault' && idle.length) botAssignAttack(idle);
    } else if(idle.length){
      // классика без осадной машины (ранняя партия, нет Лагеря) — как раньше;
      // если осада возможна — ждём роста армии для волны, по одному не лезем
      if(botHasBuilt('siege') && G.time>=(G.bot.siegeFirst||SIEGE_FIRST)){
        const bk=b0(1);
        if(bk){ const p=botFreeAround(bk.tx-2,bk.ty-2); for(const u of idle) issueHold(u,p); }
      } else botAssignAttack(idle);
    }
  } else if(G.bot.state==='defense'){
    // добить/перехватить ближайшего врага
    for(const u of army){
      if(u.order.kind==='idle'||u.order.kind==='stand'){
        const t=findNearestEnemyUnit(u,25);
        if(t) issueAttackUnits([u],t); else issueStand([u]);
      }
    }
  }
  // econ: юниты стоят в точке сбора (агр в combatTick их не трогает, пока не атакуют)
}

function updateBot(dt){
  if(!G || G.over) return;
  G.bot.timer-=dt;
  botSiegeTick(dt);
  botControl();
  if(G.bot.timer<=0){ G.bot.timer=G.bot.think||3; botThink(); }
}
