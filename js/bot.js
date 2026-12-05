'use strict';
/* ================= BOT: Экономика / Оборона / Штурм (по ТЗ) ================= */
/* Сложность задаётся в Game.difficulty; бот = игрок 1. */

const BOT_DIFF = {
  easy:   {think:5,   gather:0.8,  buildSiege:false, atkNeed:9},
  normal: {think:3,   gather:1.0,  buildSiege:true,  atkNeed:6},
  hard:   {think:2,   gather:1.25, buildSiege:true,  atkNeed:6},
};

function botApplyDifficulty(diff){
  const d=BOT_DIFF[diff]||BOT_DIFF.normal;
  G.bot.think=d.think; G.bot.gatherMult=d.gather; G.bot.buildSiege=d.buildSiege; G.bot.atkNeed=d.atkNeed;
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
      // общая команда: всем штурмовать вражеский донжон
      const ek=b0(0);
      if(ek){ const et={x:ek.tx+(ek.fp-1)/2, y:ek.ty+(ek.fp-1)/2};
        const list=botArmy();
        issueMove(list, Math.round(et.x), Math.round(et.y), true);
      }
    } else if(st==='defense'){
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
function botThinkDefense(){
  const p=G.players[1];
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
  if(G.bot.state==='attack'){
    // недошедшие/простоящие — повторить приказ штурма
    const ek=b0(0); if(!ek) return;
    const et={x:ek.tx+(ek.fp-1)/2, y:ek.ty+(ek.fp-1)/2};
    const idle=army.filter(u=>u.order.kind==='idle');
    if(idle.length) issueMove(idle, Math.round(et.x)+ri(-2,2), Math.round(et.y)+ri(-2,2), true);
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
  botControl();
  if(G.bot.timer<=0){ G.bot.timer=G.bot.think||3; botThink(); }
}
