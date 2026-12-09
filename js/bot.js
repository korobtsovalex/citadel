'use strict';
/* ================= BOT: Экономика / Оборона / Штурм (по ТЗ) ================= */
/* Сложность задаётся в Game.difficulty; бот = игрок 1.

   СТОРОННЕ-ПАРАМЕТРИЧЕСКИЙ МОТОР. Каждая функция читает текущий «мозг» G.bot
   через три геттера: botMe() — сторона мозга, botFoe() — враг, botSiege() —
   его осадная машина. Обычный бой: G.bot — единственный мозг p1 (без me/foe —
   геттеры дают 0/1/G.siege: поведение байт-в-байт прежнее, тесты, создающие
   G.bot вручную, живы). «Дуэль ботов»: G.duelMode + G.brains=[M0,M1], мотор
   прогоняется по очереди за каждую сторону, G.bot = текущий мозг. */
function botMe(){ return (G.bot && G.bot.me!=null) ? G.bot.me : 1; }
function botName(){ return botMe()===0 ? 'СИНЯЯ' : 'КРАСНАЯ'; }   // имя стороны для баннеров дуэли
function botFoe(){ return (G.bot && G.bot.foe!=null) ? G.bot.foe : 0; }
function botSiege(){ return (G.bot && G.bot.siege) || G.siege; }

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

/* ЛИЧНОСТИ бота (ТЗ-13): характер поверх сложности — выбирается случайно при
   newGame и держится всю партию. Личность меняет приоритеты строек, порог
   атаки и темп осады:
   turtler  «Черепаха» — укрепления, башни, поздние немногочисленные волны;
   runner   «Раннер»   — дешёвая пехота, ранний и частый напор, слабая экономика;
   hoarder  «Жадина»   — second-economy: фермы/склады/каменоломни, длинные волны
                        позднего крупного кулака.
   Значения — ДЕЛЬТЫ к профилю сложности (складываются), так что «лёгкий
   раннер» остаётся лёгким, а «сложная черепаха» — сложной. */
const BOT_PERSONAS = {
  turtler: {name:'Черепаха', atkNeed:+3, siegeFirst:+90,  waveGap:+30, maxWaves:-1, towers:4, walls:true,  spear:0.15, archer:0.3},
  runner:  {name:'Рывок',    atkNeed:-2, siegeFirst:-60,  waveGap:-20, towers:1,    walls:false, spear:0.45, archer:0.2, swordsman:0.1, nightRaid:true},
  hoarder: {name:'Жадина',   atkNeed:+1, siegeFirst:+45,  waveGap:0,   maxWaves:+2, towers:2,   walls:true, farms:1,    extraSiege:true},
};
function botApplyDifficulty(diff){
  const d=BOT_DIFF[diff]||BOT_DIFF.normal;
  G.bot.think=d.think; G.bot.gatherMult=d.gather; G.bot.buildSiege=d.buildSiege; G.bot.atkNeed=d.atkNeed;
  G.bot.siegeFirst=d.siegeFirst; G.bot.siegeExtra=d.siegeExtra; G.bot.rallyS=d.rallyS;
  G.bot.waveGap=d.waveGap; G.bot.maxWaves=d.maxWaves;
  G.players[botMe()].gatherMult=d.gather;   // применяется в addResource
  G.players[botFoe()].gatherMult=1;
  G.bot.recon={army:null, t:-999};   // разведданные: последняя увиденная армия P0 и когда
  G.bot.scout=null;                  // активный разведчик
  G.bot.scoutTimer=60;               // первую вылазку — через минуту
  G.bot.timer=1;
}
/* Выбор личности (newGame) — ОТДЕЛЬНО от сложности: многие смоук-тесты зовут
   только botApplyDifficulty и должны сохранять «прежнее» поведение, поэтому
   без выставленной G.bot.persona все правила ниже — как до фичи. */
function botPickPersona(){
  let pn=G.bot.persona;
  if(!pn || !BOT_PERSONAS[pn]){                 // уже задана (тест/сид) — держим, иначе случайно
    const keys=Object.keys(BOT_PERSONAS);
    pn=keys[ri(0,keys.length-1)];
  }
  G.bot.persona=pn;
  const q=BOT_PERSONAS[pn];
  G.bot.atkNeed=Math.max(4,(G.bot.atkNeed||6)+(q.atkNeed||0));
  G.bot.siegeFirst=Math.max(90,(G.bot.siegeFirst||240)+(q.siegeFirst||0));
  G.bot.waveGap=Math.max(15,(G.bot.waveGap||60)+(q.waveGap||0));
  if(q.maxWaves) G.bot.maxWaves=Math.max(1,(G.bot.maxWaves||1)+q.maxWaves);
  // правила строек/найма личности (без вызова — прежние дефолты ниже по коду)
  G.bot.mix={spear:q.spear||0, archer:q.archer||0, swordsman:q.swordsman||0};
  G.bot.towers=q.towers||2;
  G.bot.wantWalls=!!q.walls;
  G.bot.wantFarms=q.farms||0;
  G.bot.extraSiege=!!q.extraSiege;
  G.bot.nightRaid=!!q.nightRaid;   // «Рывок»: назначает волну только под покровом ночи
}

/* --- половина карты мозга: для p1 это tx+ty>=MAP, для p0 — зеркально (<MAP) --- */
function onBotHalf(tx,ty){ return botMe()===0 ? (tx+ty)<MAP : (tx+ty)>=MAP; }
function enemiesOnBotHalf(){
  let n=0;
  for(const u of G.units){ if(u.owner===botFoe() && !UNIT[u.type].worker){ const t=pxToTile(u.x,u.y); if(onBotHalf(t.x,t.y)) n++; } }
  return n;
}

function botKeepHpFrac(){ const k=b0(botMe()); return k? k.hp/k.maxHp : 0; }
function botArmy(){ const a=[]; for(const u of G.units) if(u.owner===botMe()&&!UNIT[u.type].worker&&!UNIT[u.type].healer) a.push(u); return a; }
function botCountType(t){ let n=0; for(const u of G.units) if(u.owner===botMe()&&u.type===t) n++; for(const q of G.players[botMe()].trainQ) if(q.type===t) n++; return n; }
function botHasBuilt(type){ return !!hasBuilt(botMe(),type); }

/* ============ ПЛОТНОСТЬ ЗАСТРОЙКИ (анти-пробка) ============
   Прежний поиск брал ПЕРВОЕ место, где canPlace — а canPlace знает только про
   занятость тайлов и крестьянина. Бот тыкал постройки впритык и перекрывал
   проходы: юниты рождались в карманах, в коридорах шириной 1 клетку встречные
   не расходятся (оба бока упираются в стены), а стеновая цепочка без лазейки
   запирала армию дома (стена непроходна даже для своего владельца).
   Правила — только для ИИ-мотора, человек строит как строил:
   - полоса: между своими постройками держим 2 ряда свободных клеток; у стен и
     ворот исключение: цепочка вплотную — это их смысл;
   - простор: у фундамента свободны >=3 соседних клеток (не в щель);
   - карманы: блокировка кандидата НЕ ДОЛЖНА отсекать от базы клетки, которые
     раньше были ей доступны (flood в окне ±10 вокруг донжона: без кандидата и
     с ним; «потерянные» клетки = созданный карман/пробка).
   Яруси отката (strict → mild → одна canPlace): в тесноте бот построит хуже,
   но своё — правила не должны превращать экономику в ноль. */
function botGapOk(pid,type,tx,ty,minGap){
  if(type==='wall'||type==='gate') return true;   // укрепления плетутся вплотную
  const fp=BUILD[type].fp;
  // свободный зазор между прямоугольниками по оси; -1 = проекции пересеклись
  const gap=(a1,a2,b1,b2)=> a2<b1 ? b1-a2-1 : b2<a1 ? a1-b2-1 : -1;
  for(const b of G.buildings){
    if(b.owner!==pid||b.hp<=0) continue;
    if(b.type==='wall'||b.type==='gate') continue;
    const gx=gap(tx,tx+fp-1,b.tx,b.tx+b.fp-1);
    const gy=gap(ty,ty+fp-1,b.ty,b.ty+b.fp-1);
    // по СТРОГО горизонтальной оси зазор >= minGap, ИЛИ по вертикальной:
    // иначе два дома «в шахматку» оставляют диагональную щель — юниты в ней встанут
    if(!(gx>=minGap||gy>=minGap)) return false;
  }
  return true;
}
function botOpenAround(pid,type,tx,ty){
  const fp=BUILD[type].fp, free=(x,y)=>tilePassable(x,y,pid);
  let n=0;
  for(let dx=-1;dx<=fp;dx++) for(let dy=-1;dy<=fp;dy++){
    if(dx>=0&&dx<fp&&dy>=0&&dy<fp) continue;       // сам фундамент не считаем
    if(free(tx+dx,ty+dy)) n++;
  }
  return n;
}
/* Flood-проверка «не создай карман»: все клетки окна, доступные базе сейчас,
   обязаны остаться доступными и с кандидатом (кроме самого его фундамента).
   Допуск 2 клетки — шум у края окна. База уже в тисках (<16 клеток) — не
   мучить: там лучше строить как попало, чем не строить вовсе. */
function botNoPocket(pid,type,tx,ty){
  const k=b0(pid); if(!k) return true;
  const fp=BUILD[type].fp, W=10;
  const x0=clamp(k.tx-W,0,MAP), x1=clamp(k.tx+k.fp+W,0,MAP);
  const y0=clamp(k.ty-W,0,MAP), y1=clamp(k.ty+k.fp+W,0,MAP);
  if(x1-x0<6||y1-y0<6) return true;
  const cand=(x,y)=> x>=tx&&x<tx+fp&&y>=ty&&y<ty+fp;
  let seed=null;
  for(let r=0;r<=4&&!seed;r++) for(let dx=-r;dx<=r&&!seed;dx++) for(let dy=-r;dy<=r&&!seed;dy++){
    if(Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
    const x=k.tx+k.fp+dx, y=k.ty+k.fp+dy;
    if(x>=x0&&y>=y0&&x<x1&&y<y1&&!cand(x,y)&&tilePassable(x,y,pid)) seed=[x,y];
  }
  if(!seed) return true;
  const WW=x1-x0, H=y1-y0;
  const flood=(withCand)=>{
    const seen=new Uint8Array(WW*H);
    const st=[seed]; seen[(seed[1]-y0)*WW+(seed[0]-x0)]=1;
    let n=0;
    while(st.length){
      const c=st.pop(); n++;
      for(const d of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=c[0]+d[0], ny=c[1]+d[1];
        if(nx<x0||ny<y0||nx>=x1||ny>=y1) continue;
        const j=(ny-y0)*WW+(nx-x0);
        if(seen[j]) continue; seen[j]=1;
        if((withCand&&cand(nx,ny))||!tilePassable(nx,ny,pid)) continue;
        st.push([nx,ny]);
      }
    }
    return seen;
  };
  const a=flood(false), b=flood(true);
  let base=0, lost=0;
  for(let i=0;i<a.length;i++){
    if(!a[i]) continue; base++;
    if(!b[i]) lost++;      // клетка была достижима и стала недоступна (не под фундаментом — там tilePassable=false и в a тоже)
  }
  if(base<16) return true;
  return lost<=2;
}
/* --- поиск места под постройку: спираль вокруг базы --- */
function botFindSpot(type, maxR){
  const k=b0(botMe()); if(!k) return null;
  const cx=k.tx+(k.fp-1)/2, cy=k.ty+(k.fp-1)/2;
  const off=[];
  for(let r=2;r<=maxR;r++) for(let a=0;a<r*8;a++){
    const ang=a/(r*8)*Math.PI*2;
    off.push([Math.round(cx+Math.cos(ang)*r), Math.round(cy+Math.sin(ang)*r)]);
  }
  const okStrict=s=>canPlace(botMe(),type,s[0],s[1]) && botGapOk(botMe(),type,s[0],s[1],2)
                  && botOpenAround(botMe(),type,s[0],s[1])>=3 && botNoPocket(botMe(),type,s[0],s[1]);
  const okMild=s=>canPlace(botMe(),type,s[0],s[1]) && botGapOk(botMe(),type,s[0],s[1],1)
               && botNoPocket(botMe(),type,s[0],s[1]);
  for(const s of off){ if(okStrict(s)) return s; }
  for(const s of off){ if(okMild(s)) return s; }
  for(const s of off){ if(canPlace(botMe(),type,s[0],s[1])) return s; }   // совсем тесно — строим хотя бы так
  return null;
}
/* место для стены — кольцом вокруг донжона */
function botFindWallSpot(){
  const k=b0(botMe()); if(!k) return null;
  const x0=k.tx-4, x1=k.tx+k.fp+3, y0=k.ty-4, y1=k.ty+k.fp+3;
  const cand=[];
  // стена плетётся вплотную (цепочка — её смысл), но НЕ обязана запирать:
  // цепочка без лазейки отрезает от базы целый район — и СВОЮ армию в том
  // числе (стена непроходна для всех). Поэтому «карманы» проверяем и здесь.
  for(let x=x0;x<=x1;x++) for(let y=y0;y<=y1;y++){
    const ring=(x<=x0+1||x>=x1-1||y<=y0+1||y>=y1-1);
    if(ring && canPlace(botMe(),'wall',x,y) && botNoPocket(botMe(),'wall',x,y)) cand.push([x,y]);
  }
  if(!cand.length) return null;   // лазеек не осталось — в ЭТОМ цикле стен не ставим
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
  return G.buildings.filter(b=>b.owner===botFoe()&&b.built&&b.hp>0&&(b.type==='cannon'||(b.type==='tower'&&towerGarrison(b)>0)));
}
function botEnemyEcon(){
  return G.buildings.filter(b=>b.owner===botFoe()&&b.built&&b.hp>0&&['farm','sawmill','quarry','ironsite','store'].includes(b.type));
}
/* сколько штурмующих бота УЖЕ заняты этой постройкой (для равномерного дележа) */
function botAssignedTo(bid){ let n=0; for(const u of G.units) if(u.owner===botMe()&&u.order.kind==='attack'&&u.order.tid===bid) n++; return n; }
/* ближайший проходимый тайл к (tx,ty) — точка охвата не должна быть внутри стены */
function botFreeAround(tx,ty){
  for(let r=0;r<=4;r++) for(let dx=-r;dx<=r;dx++) for(let dy=-r;dy<=r;dy++){
    if(Math.max(Math.abs(dx),Math.abs(dy))!==r) continue;
    if(tilePassable(tx+dx,ty+dy,botMe())) return [tx+dx,ty+dy];
  }
  return [tx,ty];
}
function botNearestOf(u,list){ let best=null,bd=1e18;
  for(const b of list){ const c=buildingCenter(b); const d=Math.hypot(u.x-c.x,u.y-c.y); if(d<bd){bd=d;best=b;} } return best; }

/* ============ РАЗВЕДКА (ТЗ-14) ============
   Раз в ~минуту (в фазе экономики) бот отправляет одного бойца к Цитадели
   игрока. Пока разведчик жив, бот переписывает G.bot.recon — численность армии
   игрока возле базы (что реально видно разведчику, без чтения данных). Свежее
   наблюдение (<90с) сдвигает порог штурма: большая армия — ждать, база пуста —
   идти раньше. Разведчик идёт ordinary move (не attack-move): не лезет в стычки
   по дороге; у базы его может съесть оборона — это нормально. */
function botScoutTick(dt){
  // разведчик шлётся только «боевым» ботом (botApplyDifficulty вызван): смоук-тесты
  // с ручным G.bot без инициализации не должны получать лишние приказы юнитам
  if(typeof G.bot.scoutTimer!=='number') return;
  const r=G.bot.recon||(G.bot.recon={army:null,vet:0,t:-999});
  const sc=G.bot.scout && G.unitsById[G.bot.scout.id];
  if(sc && sc.hp>0 && !sc.garrisonB){
    const ek=b0(botFoe());
    if(ek){
      const kc=buildingCenter(ek);
      // радиус «глаз на месте»: ранг засчитываем только если разведчик физически
      // рядом с ветераном (число армии — по-прежнему от базы в радиусе 10)
      const rr2=(UNIT[sc.type].sight||6)*TILEPX;
      let n=0, vet=0;
      for(const u of G.units){
        if(u.owner!==botFoe()||UNIT[u.type].worker||u.garrisonB||u.flying) continue;
        if(Math.hypot(u.x-kc.x,u.y-kc.y)<=10*TILEPX) n++;
        if(u.rank && Math.hypot(u.x-sc.x,u.y-sc.y)<=rr2 && u.rank>vet) vet=u.rank;
      }
      r.army=n; if(vet>r.vet||G.time-r.t>90) r.vet=vet;   // ветераны: берём максимум из свежих наблюдений
      r.t=G.time;
    }
    return;
  }
  G.bot.scout=null;
  G.bot.scoutTimer-=dt;
  if(G.bot.scoutTimer>0) return;
  if(G.bot.state!=='econ'){ G.bot.scoutTimer=10; return; }   // в атаке/обороне не до разведки
  const k=b0(botFoe()); if(!k) return;
  const cand=botArmy().filter(u=>!u.garrisonB&&!u.flying&&(u.order.kind==='idle'||u.order.kind==='stand'));
  if(!cand.length){ G.bot.scoutTimer=15; return; }
  cand.sort((a,b)=>(b.type==='archer')-(a.type==='archer'));   // лучник — дозорный
  const u=cand[0];
  issueMove([u], k.tx, k.ty, false);   // обычный марш, не attack-move: по дороге не ввязывается
  G.bot.scout=u; G.bot.scoutTimer=50;
}
/* Контрпик (ТЗ-10): бот смотрит на то, что ВИДИТ его собственный туман войны
   (fogVisible игрока 1 — без чтения скрытых данных), и подбирает против
   доминирующего типа: мечники бьют лучников (rangedResist 50%), копейщики —
   мечников (bonus 1.5), лучники — копейщиков (bonus 1.5). Доминирующим считаем
   тип, которого у игрока в поле видно больше половины боеспособных. */
function botEnemyCounter(){
  const fv=G.players[botMe()].fogVisible;
  const c={archer:0, spearman:0, swordsman:0}; let tot=0;
  for(const u of G.units){
    if(u.owner!==botFoe()||u.garrisonB||u.flying||UNIT[u.type].worker) continue;
    const t=uTile(u), ti=clamp(Math.round(t.y),0,MAP-1)*MAP+clamp(Math.round(t.x),0,MAP-1);
    if(!fv[ti]) continue;
    if(c[u.type]==null) continue;
    c[u.type]++; tot++;
  }
  if(tot<3) return null;                                    // армия мелкая — контрить нечего
  if(c.swordsman/tot>=0.5) return 'spearman';               // мечевой кулак -> пики
  if(c.archer/tot>=0.5)    return 'swordsman';              // лучницы -> мечи (резист)
  if(c.spearman/tot>=0.5)  return 'archer';                 // фаланга -> стрелы
  return null;
}
// Порог атаки с поправкой на разведку: только свежее наблюдение (<90с).
function botEffNeed(){
  const base=G.bot.atkNeed||6;
  const r=G.bot.recon;
  if(!r||r.army==null||G.time-r.t>90) return base;
  // численность (как раньше) + ветераны: разведчик видел ранги у ваших юнитов —
  // каждый ранг дороже простого юнита, порог растёт дополнительно (ТЗ-11)
  const num = r.army>8?3 : r.army>5?1 : r.army<=1?-1 : 0;
  const vetBonus = (r.vet||0);
  return clamp(base + num + vetBonus, 4, 24);
}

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
  const pk=b0(botFoe()), bk=b0(botMe()); if(!pk) return null;
  const px=pk.tx+(pk.fp-1)/2, py=pk.ty+(pk.fp-1)/2;
  const bx=bk?bk.tx+(bk.fp-1)/2:MAP, by=bk?bk.ty+(bk.fp-1)/2:MAP;
  let dx=bx-px, dy=by-py; const d=Math.hypot(dx,dy)||1; dx/=d; dy/=d;
  const rr=(pk.fp-1)/2+8;   // за дальностью башни (6.5) и канонирки (7)
  return botFreeAround(Math.round(px+dx*rr), Math.round(py+dy*rr));
}
function issueHold(u,pt){ if(!pt) return; u.order={kind:'hold', tx:pt[0], ty:pt[1]}; u.target=null; u.path=null; u.needsPath=true; }
function botSiegeTick(dt){
  const s=botSiege(); if(!s) return;
  const ek=b0(botFoe()); if(!ek) return;
  const army=botArmy().length, need=botEffNeed();
  if(s.phase==='none'){
    // условия старта волны — из профиля сложности; после отбоя предыдущей волны
    // действует передышка nextWave; лимит maxWaves ограничивает напор (hard — ∞)
    // «Рывок» (nightRaid) держит армию в кулаке до ночи: штурм при пониженном
    // обзоре игрока. Армия и все прочие условия уже готовы — ждём только темноты.
    const ready=G.bot.state!=='defense' && G.time>=(G.bot.siegeFirst!=null?G.bot.siegeFirst:SIEGE_FIRST) && G.time>=s.nextWave &&
       s.wave < (G.bot.maxWaves||99) && botHasBuilt('siege') && army>=need+(G.bot.siegeExtra!=null?G.bot.siegeExtra:SIEGE_EXTRA);
    const wantNight=G.bot.nightRaid && nightFactor()<0.5;
    if(ready && wantNight && !G.bot._nw){ G.bot._nw=true; banner('Противник водит дозором у границ — ждёт темноты...','#c7a15a',4); }
    if(ready && !wantNight){
      G.bot._nw=false;
      const night=nightFactor()>=0.5 && G.bot.nightRaid;
      if(night) G._nightWaves=(G._nightWaves||0)+1;   // учёт для достижения «Ночная смена»
      s.phase='rally'; s.timer=G.bot.rallyS||SIEGE_RALLY_S; s.warned=false; s.wave++;
      s.rally=botRallyPoint();
      // лучников в башнях не срываем: иначе уйдёт приказ 'garrison', а garrisonB
      // останется — невидимый юнит зашагает по карте
      for(const u of botArmy()) if(!u.garrisonB) issueHold(u,s.rally);
      banner(G.duelMode ? ('ОСАДА: '+botName()+' выставляет лагерь')
           : night ? 'НОЧНОЙ ШТУРМ! Противник выставляет лагерь в темноте'
                   : 'ОСАДА: противник выставляет лагерь у ваших стен', night?'#ff5949':'#ffb27a', 5);
      if(Game&&Game.sound){ night?Game.sound.bell():Game.sound.horn(); }   // ночной набат (Ф-9) — отличается от дневного рога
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
  const ek=b0(botFoe()); if(!ek||!units.length) return;
  G.bot._atkSeed=(G.bot._atkSeed||0)+0.35;           // точки охвата не повторяются между волнами
  const eb=G.buildings.filter(b=>b.owner===botFoe()&&b.built&&b.hp>0);
  if(!eb.length){ issueMove(units,ek.tx,ek.ty,true); return; }
  const army=botArmy().length, need=botEffNeed();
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
  const need = botEffNeed();
  let st='econ';
  // «Черепаха» бьёт тревогу раньше (донжон цел на 85%+ и есть >=3 башни — ей
  // есть чем ответить); остальные — по прежнему порогу 0.7
  const defTh=(G.bot.persona==='turtler' && countBuilt(botMe(),'tower')>=3) ? 0.85 : 0.7;
  if(enemiesOnBotHalf()>=3 || botKeepHpFrac()<defTh) st='defense';
  else if(army>=need || (G.time>300 && army>=need-2)) st='attack';
  if(st!==G.bot.state){
    G.bot.state=st;
    if(st==='attack'){
      // разумный штурм: если бот играет ОСАДОЙ (профиль buildSiege) — армия НЕ
      // бросается сразу: волну ведёт botSiegeTick (сбор лагерем, рог, общий
      // штурм). Без осадного профиля (easy) — прежний общий штурм.
      if(!G.bot.buildSiege) botAssignAttack(botArmy());
    } else if(st==='defense'){
      // дом под ударом — осадный лагерь сворачиваем (штурм уже в деле — тот продолжается)
      if(botSiege() && botSiege().phase==='rally'){ botSiege().phase='none'; botSiege().rally=null; }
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
  if(type==='wall'){ const s=botFindWallSpot(); if(s) return tryPlace(botMe(),'wall',s[0],s[1]); return null; }
  const maxR=(type==='farm')?10:14;
  const s=botFindSpot(type,maxR);
  if(s) return tryPlace(botMe(),type,s[0],s[1]);
  return null;
}

function botThinkEcon(){
  const p=G.players[botMe()];
  const farms=countBuilt(botMe(),'farm');
  const b=G.bot;
  // Еда — приоритет жизни: без фермы экономика рушится. Строим рано и держим >=2.
  if((farms<1 || p.res.f<80) && p.res.w>=40){ if(botBuildOrTrain('farm')) return true; }
  if(countBuilt(botMe(),'sawmill')<2 && p.res.w>=30){ if(botBuildOrTrain('sawmill')) return true; }
  if(farms<2 && p.res.f<110 && p.res.w>=40){ if(botBuildOrTrain('farm')) return true; }
  if(countBuilt(botMe(),'quarry')<1 && p.res.w>=50 && p.res.s>=10){ if(botBuildOrTrain('quarry')) return true; }
  // «Жадина»: сверх базовых держит ещё N ферм — длинная экономика под поздний кулак
  if(b.wantFarms && farms<2+b.wantFarms && p.res.w>=40){ if(botBuildOrTrain('farm')) return true; }
  // дома под население (выше приоритета: без жилья и авто-прирост, и «Привлечь» стоят)
  if(p.res.w>=30 && totalSouls(botMe())>=p.popMax-1){ if(botBuildOrTrain('house')) return true; }
  if(!botHasBuilt('barracks') && p.res.w>=80 && p.res.s>=40){ if(botBuildOrTrain('barracks')) return true; }
  if(countBuilt(botMe(),'ironsite')<1 && p.res.w>=60 && p.res.s>=30){ if(botBuildOrTrain('ironsite')) return true; }
  // Осадный лагерь — сердце осадных волн (ТЗ-4/багфикс): раньше строился только
  // в botThinkAttack в самом конце приоритетов, куда управление почти никогда
  // не доходило (найм всегда срабатывал раньше). Лагерь не строился → botSiegeTick
  // не мог начать волну → ни волн, ни штурмов; вызов «5 волн» был непроходим.
  // Строим сразу после военной базы и ДО «Черепахиных» стен: иначе личностные
  // стены съедают весь камень, и лагерь не появляется никогда. tryPlace сам
  // откажет не по средствам — строка не блокирует прочие дела до готовности.
  // Условие — ЛЮБОЙ лагерь (в т.ч. недостроенный): botHasBuilt считает готовые,
  // а лагерь строится 20с — натыкали бы полдюжины.
  const siegeAny=G.buildings.some(b=>b.owner===botMe()&&b.type==='siege');
  if(G.bot.buildSiege && !siegeAny && botHasBuilt('barracks')){ if(botBuildOrTrain('siege')) return true; }
  // Медпалатка (Лагерь): открывает Лекаря — пассивный реген раненым + полевой целитель.
  const campAny=G.buildings.some(b=>b.owner===botMe()&&b.type==='camp');
  if(!campAny && botHasBuilt('barracks') && p.res.w>=60 && p.res.s>=20){ if(botBuildOrTrain('camp')) return true; }
  // «Черепаха»/«Жадина» крепят периметр ЗАРАНЕЕ (прежний бот латает стены лишь после пролома)
  if(b.wantWalls && countBuilt(botMe(),'wall')<6 && p.res.s>=20 && p.res.w>=10){ if(botBuildOrTrain('wall')) return true; }
  // склад при заполнении
  if(p.res.w>storageCap(botMe())*0.8){ if(botBuildOrTrain('store')) return true; }
  // крестьяне: авто-прирост замка только до 10 — дальше бот сам «Привлекает» за еду.
  // НИЖЕ найма воинов: вербовка не должна съедать продовольственный бюджет армии.
  if(p.res.f>=60 && peasantCount(botMe())-p.trainQ.length>=1){ if(trainStart(botMe(),'spearman')) return true; }
  if(peasantCount(botMe())+p.trainQ.length<13 && canRecruitPeasant(botMe()) && p.res.f>=150){ if(recruitPeasant(botMe())) return true; }
  return false;
}
/* Бот чинит укрепления (ТЗ-2): под осадой игрок может латать стену крестьянами,
   бот — нет, и оборона «текла». Раз в шаг обороны: самое пострадавшее своё
   укрепление (Цитадель/стена/башня/канонирка/ворота) ниже 60% — отправить до 3
   свободных крестьян чинить, если хватает ресурсов. Рабочих не отрывать надолго:
   берём простаивающих, при их отсутствии — до 2 добытчиков (issueRepair сам
   вернёт их к работе после починки). */
function botRepairDamaged(){
  const p=G.players[botMe()]; if(!p) return;
  const fort=['keep','wall','tower','cannon','gate'];
  let dmg=null,best=1;
  for(const b of G.buildings){
    if(b.owner!==botMe()||!b.built||!fort.includes(b.type)) continue;
    const frac=b.hp/b.maxHp; if(frac<best){best=frac;dmg=b;}
  }
  if(!dmg||best>=0.6) return;
  // бригада уже латает это же укрепление — не дёргать каждый шаг мысли
  for(const u of G.units) if(u.owner===botMe()&&u.order.kind==='repair'&&u.order.bid===dmg.id) return;
  const rc=repairCostOf(dmg); const miss=1-best;
  const need={}; for(const k of ['w','s','i','f']) if(rc[k]) need[k]=Math.ceil(rc[k]*miss*0.5); // латаем половину разрыва за раз
  if(!canAfford(botMe(),need)) return;
  const idle=G.units.filter(u=>u.owner===botMe()&&u.type==='peasant'&&!u.garrisonB&&u.order.kind==='idle');
  const crew=idle.slice(0,3);
  if(crew.length<2){ // простаивающих мало — добираем до 2 добытчиков (вернутся сами)
    const workers=G.units.filter(u=>u.owner===botMe()&&u.type==='peasant'&&!u.garrisonB&&u.order.kind!=='idle'&&!crew.includes(u));
    crew.push(...workers.slice(0,2-crew.length));
  }
  if(crew.length) issueRepair(crew,dmg);
}
function botThinkDefense(){
  const p=G.players[botMe()];
  // P0(починка): самое битое укрепление —латать крестьянами, если есть чем
  botRepairDamaged();
  // P0: башни без лучников — завести гарнизон из свободных лучников
  const towers=G.buildings.filter(b=>b.owner===botMe()&&b.type==='tower'&&b.built);
  for(const t of towers){
    if(towerGarrison(t)>=garrisonCap(t)) continue;   // вместимость = уровень усиления
    const free=botArmy().filter(u=>u.type==='archer'&&(u.order.kind==='idle'||u.order.kind==='stand'));
    if(free.length){ issueGarrison(free,t); }
  }
  // P1: стена разрушена (построено больше, чем стоит целых) и хватает камня -> Стена
  const walls=G.buildings.filter(b=>b.owner===botMe()&&b.type==='wall').length;
  if(G.stats[botMe()].wallsBuilt>walls && p.res.s>=20 && p.res.w>=10){ if(botBuildOrTrain('wall')) return true; }
  // P2: КОНТРПИК — пока туман показывает доминирующий тип игрока, нанимаем против него
  const ctrD=botEnemyCounter(); if(ctrD && trainStart(botMe(),ctrD)) return true;
  // P3: найм — порядок по «смеси» личности (без личности — как раньше:
  // лучник, мечник, копейщик)
  const mix=G.bot.mix;
  if(mix && mix.spear>(mix.archer||0)){
    if(trainStart(botMe(),'spearman')) return true;
    if(trainStart(botMe(),'archer')) return true;
  } else {
    if(trainStart(botMe(),'archer')) return true;
  }
  if(trainStart(botMe(),'swordsman')) return true;
  // лекарь: армия из 3+ бойцов с медпалаткой — один целитель на поле продлевает жизнь отряду
  if(botHasBuilt('camp') && botArmy().length>=3 && botCountType('medic')<2 && trainStart(botMe(),'medic')) return true;
  if(!mix || mix.spear<=(mix.archer||0)){ if(trainStart(botMe(),'spearman')) return true; }
  // подкрепление экономики обороны: башня у донжона (лимит — из личности)
  if(countBuilt(botMe(),'tower')<(G.bot.towers||2) && p.res.s>=80 && p.res.w>=40){ const s=botFindSpot('tower',6); if(s) return tryPlace(botMe(),'tower',s[0],s[1]); }
  // жильё и крестьяне даже в фазе штурма: без них армия «сдыхается» (каждый найм — минус крестьянин)
  if(p.res.w>=30 && totalSouls(botMe())>=p.popMax-1){ if(botBuildOrTrain('house')) return true; }
  if(peasantCount(botMe())+p.trainQ.length<12 && canRecruitPeasant(botMe()) && p.res.f>=150){ if(recruitPeasant(botMe())) return true; }
  return false;
}
function botThinkAttack(){
  const p=G.players[botMe()];
  botRepairDamaged();   // пока армия штурмует, база под ответным огнём — латать
  // приоритет выживания: еда в опасности -> строим ферму и выходим из штурма по ресурсам
  if(countBuilt(botMe(),'farm')<2 && p.res.f<120 && p.res.w>=40){ if(botBuildOrTrain('farm')) return true; }
  // P1: есть Таран в очереди/на поле -> 2 Мечников прикрытия
  const rams=botCountType('ram')+botCountType('catapult');
  if(rams>0){
    let ok=trainStart(botMe(),'swordsman'); ok=trainStart(botMe(),'swordsman')||ok;
    if(ok) return true;
  }
  // P2: Таран (если есть Лагерь и ресурсы)
  if(G.bot.buildSiege && botHasBuilt('siege') && trainStart(botMe(),'ram')) return true;
  // «Жадина»: большой осадный кулак — сверх таранов копит катапульты (базовый
  // бот их не нанимает)
  if(G.bot.extraSiege && G.bot.buildSiege && botHasBuilt('siege') && botCountType('catapult')<2 && trainStart(botMe(),'catapult')) return true;
  // КОНТРПИК: видимый доминирующий тип игрока > найм против него (см. botEnemyCounter)
  const ctrA=botEnemyCounter(); if(ctrA && trainStart(botMe(),ctrA)) return true;
  // P3: тратить лишние ресурсы на пехоту — порядок по «смеси» личности
  // (без личности — прежний порядок: лучник, копейщик, мечник)
  const mixA=G.bot.mix;
  if(mixA && mixA.spear>(mixA.archer||0)){
    if(trainStart(botMe(),'spearman')) return true;
    if(trainStart(botMe(),'archer')) return true;
  } else {
    if(trainStart(botMe(),'archer')) return true;
    if(trainStart(botMe(),'spearman')) return true;
  }
  if(trainStart(botMe(),'swordsman')) return true;
  // жильё/крестьяне: армия тратит людей — пополняем и дом, и приток
  if(p.res.w>=30 && totalSouls(botMe())>=p.popMax-1){ if(botBuildOrTrain('house')) return true; }
  if(peasantCount(botMe())+p.trainQ.length<12 && canRecruitPeasant(botMe()) && p.res.f>=150){ if(recruitPeasant(botMe())) return true; }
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
  const s=botSiege();
  if(G.bot.state==='attack'){
    const idle=army.filter(u=>u.order.kind==='idle');
    if(s && (s.phase==='rally'||s.phase==='assault')){
      // марш к лагерю ведёт botSiegeTick; в прорыве простаивающие (цель умерла)
      // получают новую роль/точку атаки
      if(s.phase==='assault' && idle.length) botAssignAttack(idle);
    } else if(idle.length){
      // осадный профиль (или лагерь уже стоит) и время волны настало — армия
      // собирается у базы и ЖДЁТ волну; волной командует botSiegeTick.
      // siegeFirst может быть выставлен в 0 (миссии) — «или» съело бы нуль.
      if((G.bot.buildSiege||botHasBuilt('siege')) && G.time>=(G.bot.siegeFirst!=null?G.bot.siegeFirst:SIEGE_FIRST)){
        const bk=b0(botMe());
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
  if(G.survMode) return;   // «Выживание»: экономики и осадного ИИ нет — волнами командует survivalTick
  if(G.duelMode){          // «Дуэль ботов»: два мозга, каждый ходит СВОИМ шагом
    for(const br of G.brains){ G.bot=br; botStep(br,dt); }
    G._duelPanel=(G._duelPanel||0)-dt;
    if(G._duelPanel<=0){ G._duelPanel=1; refreshDuelPanel(); }
    return;
  }
  botStep(G.bot,dt);
}
/* Один шаг одного мозга: G.bot уже выставлен на br — мотор читает текущий мозг. */
function botStep(br,dt){
  G.bot.timer-=dt;
  botScoutTick(dt);
  botSiegeTick(dt);
  botControl();
  if(G.bot.timer<=0){ G.bot.timer=G.bot.think||3; botThink(); }
}
