'use strict';
/* ================= UI: панели, контекст, мини-карта ================= */

const BUILD_TABS = {
  econ: {label:'Экономика', items:['house','store','farm','sawmill','quarry','ironsite']},
  mil:  {label:'Военные', items:['barracks','siege','forge']},
  def:  {label:'Оборона', items:['wall','gate','tower','cannon','camp']},
};
const TRAINABLE = {
  barracks:['spearman','archer','swordsman'],
  siege:['ram','catapult'],
  camp:['medic'],
};

function fmtResCost(cost){
  const p=[]; if(cost.w)p.push('🪵'+cost.w); if(cost.s)p.push('🪨'+cost.s); if(cost.i)p.push('⛏'+cost.i); if(cost.f)p.push('🍞'+cost.f);
  return p.join(' ')||'—';
}
function costText(cost){
  const m={w:'Древ',s:'Кам',i:'Жел',f:'Еда'};
  const p=[]; for(const k of ['w','s','i','f']) if(cost[k]) p.push(m[k]+' '+cost[k]);
  return p.join(', ')||'—';
}

function buildTopbar(){
  const p=G.players[0];
  setText('rWood', Math.floor(p.res.w)+'/'+storageCap(0));
  setText('rStone', Math.floor(p.res.s));
  setText('rIron', Math.floor(p.res.i));
  setText('rFood', Math.floor(p.res.f));
  const pop=totalSouls(0);
  // снабжение армии (очки найма): воины «весят» по-разному, лимит растёт со
  // временем и с открытых сундуков — индикатор рядом с населением
  setText('rPop', pop+'/'+G.players[0].popMax+'  ⚔'+armySupply(0)+'/'+supplyCap(0));
  const t=Math.floor(G.time);
  // значок ночи: 🔆 день → 🌙 полночь (плавно по cycle) + погода поля
  const nk=nightFactor();
  const wx=(G.weather&&G.weather.kind==='rain')?' 🌧':(G.weather&&G.weather.kind==='fog')?' 🌫':'';
  setText('matchTimer', (nk>0.5?'🌙 ':nk>0.02?'🌒 ':'🔆 ')+String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')+wx);
  document.getElementById('famineWarn').classList.toggle('hidden', p.res.f>0);
}
function setText(id,v){ const e=document.getElementById(id); if(e&&e.textContent!==v)e.textContent=v; }

function buildBottombar(){
  // «Дуэль ботов»: наблюдатель не управляет — панель построек прячем целиком
  if(G && G.duelMode){
    const bb=document.getElementById('bottombar');
    if(!bb.classList.contains('hidden')){ bb.classList.add('hidden'); bb.dataset.dh='1'; }
    return;
  } else {
    const bb=document.getElementById('bottombar');
    if(bb.dataset.dh){ bb.classList.remove('hidden'); delete bb.dataset.dh; }
  }
  const tabsEl=document.getElementById('buildTabs');
  if(!tabsEl.childElementCount){
    for(const key of ['econ','mil','def']){
      const b=document.createElement('button');
      b.className='tabBtn'; b.dataset.tab=key; b.textContent=BUILD_TABS[key].label;
      b.onclick=()=>{ Game.buildMode=null; Game.activeTab=(Game.activeTab===key?null:key); refreshUI(); };
      tabsEl.appendChild(b);
    }
  }
  for(const b of tabsEl.children) b.classList.toggle('active', b.dataset.tab===Game.activeTab);

  const btns=document.getElementById('buildButtons');
  btns.className=(Game.activeTab==='econ'||Game.activeTab==='def')?'twoRows':'';   // экономика (6) и оборона (4) — в 2 ряда
  // пересобираем кнопки ТОЛЬКО когда содержимое реально изменилось (вкладка, режим,
  // доступность) — прежняя пересборка каждые 250мс сбрасывала :hover и кнопки моргали
  const items=Game.activeTab?BUILD_TABS[Game.activeTab].items:[];
  const sig=[Game.activeTab,Game.buildMode,...items.map(t=>t+(canAfford(0,BUILD[t].cost)?'1':'0'))].join('|');
  if(btns.dataset.sig!==sig){
    btns.dataset.sig=sig;
    btns.innerHTML='';
    for(const type of items){
      const def=BUILD[type];
      const b=document.createElement('button');
      const afford=canAfford(0,def.cost);
      b.className='bBtn'+(afford?'':' disabled');
      b.dataset.type=type;
      b.innerHTML=`<span class="hot">${type==='farm'?'F':type==='sawmill'?'L':''}</span>${def.name}<span class="cost">${costText(def.cost)} · ${def.time}с</span>`;
      b.onclick=()=>{ if(!canAfford(0,BUILD[type].cost)) return; Game.buildMode=(Game.buildMode===type?null:type); refreshUI(); };
      if(Game.buildMode===type) b.classList.add('active');
      btns.appendChild(b);
    }
  } else {
    for(const b of btns.children) b.classList.toggle('active', !!Game.buildMode&&b.dataset.type===Game.buildMode);
  }

  // контекстная панель выделения
  const ctxEl=document.getElementById('contextPanel');
  const selObjs=Game.sel.map(id=>G.buildingsById[id]||G.unitsById[id]).filter(Boolean);
  const allB=selObjs.length && selObjs.every(o=>o.fp!==undefined);
  const b0=allB?selObjs[0]:null;
  // сигнатура структуры панели: пересобираем ТОЛЬКО при реальном изменении (иначе
  // пересборка каждые 250мс сбрасывала :hover и кнопки найма/приказов моргали).
  // Живой счётчик «несут: N» в сигнатуру НЕ входит — он обновляется отдельно.
  const canT=(TRAINABLE[b0?b0.type:'']||[]).map(ut=>ut+(canTrainUnit(0,ut)?1:0)).join('');
  // состояние апгрейдов Кузницы — влияет на пересборку кнопок (уровень/доступность),
  // но не живой счётчик ресурсов сам по себе (иначе кнопка «загоралась» бы каждые 250мс)
  const upSig=b0&&b0.type==='forge'?['blade','tools','masonry'].map(k=>{const inf=upgradeInfo(0,k);return k+inf.lv+(inf.ok?1:0);}).join(''):'';
  // «Починить» — активна ли (хватает ли ресурсов на остаток) — тоже в сигнатуре,
  // но порог грубый: целый процент HP, чтобы не пересобирать панель каждые 250мс
  const repSig=b0?[Math.ceil((b0.maxHp-b0.hp)/b0.maxHp*100)].concat(['w','s','i','f'].map(k=>{const c=repairCostOf(b0);return c[k]?((G.players[0].res[k]*100/c[k])|0):'-';})).join(','):'';
  // «Привлечь крестьянина»: появляется при >=10; доступность — еда/жильё
  const recrSig=b0&&b0.type==='keep'?(peasantCount(0)>=AUTO_PEASANT_CAP?1:0)+'_'+(canRecruitPeasant(0)?1:0):'';
  const workSig=b0&&BUILD[b0.type]&&BUILD[b0.type].workers?freeWorkersAt(b0):'';   // индикатор рабочих (Ф-12)
  const csig=allB?[b0.id,b0.type,b0.rot|0,b0.open?1:0,towerGarrison(b0),garrisonCap(b0),b0.hp<b0.maxHp?1:0,canT,upSig,repSig,recrSig,Math.ceil(b0.upT||0),workSig,G.players[0].trainQ.filter(q=>q.src===b0.id).length].join('|'):'';
  if(ctxEl.dataset.sig===csig){
    // только подкручиваем изменчивый текст «несут: N», не трогая сами кнопки
    if(b0&&BUILD[b0.type].dropFor){
      let gatherers=0;
      for(const u of G.units) if(u.owner===0&&u.type==='peasant'&&u.carry&&u.carry.res===BUILD[b0.type].dropFor) gatherers++;
      const s=ctxEl.querySelector('.carryN'); if(s) s.textContent=gatherers?` · несут: ${gatherers}`:'';
    }
    return;
  }
  ctxEl.dataset.sig=csig;
  ctxEl.innerHTML='';
  if(!selObjs.length){ return; }
  if(allB){
    const b=b0;
    // левая колонка — название и сводки; правая — кнопки СТРОГО в 1 колонку
    const info=document.createElement('div'); info.className='ctxInfo';
    const btnsEl=document.createElement('div'); btnsEl.className='ctxCol';
    ctxEl.appendChild(info); ctxEl.appendChild(btnsEl);
    const addInfo=(html)=>{ const d=document.createElement('div'); d.className='head'; d.innerHTML=html; info.appendChild(d); };
    const head=document.createElement('div'); head.className='head';
    const q=G.players[0].trainQ.filter(q=>q.src===b.id);
    head.textContent=BUILD[b.type].name+(q.length?` (очередь: ${q.length})`:'');
    info.appendChild(head);
    // Лагерь: поясняем зону лечения прямо в контекстной панели
    if(b.type==='camp'){
      addInfo(`<span style="color:#1d6e2c">Лечит своих в ${CAMP_R} клетках (+${CAMP_REGEN} HP/с)</span>`);
    }
    // Здания с рабочими местами (Ф-12): видно «2/2» или «ждёт рабочих» —
    // раньше молчащая ферма выглядела сломанной, хотя просто не кем было работать
    if(BUILD[b.type].workers){
      const wn=freeWorkersAt(b), wm=BUILD[b.type].workers;
      addInfo(wn?`<span style="color:#1d6e2c">Рабочие: ${wn}/${wm}</span>`
                :`<span style="color:#a35c00">Рабочие: 0/${wm} — нужен крестьянин</span>`);
    }
    // пункты сдачи: показать, сколько живых тайлов вокруг есть на подходе
    if(BUILD[b.type].dropFor){
      const rn={w:'дерево',s:'камень',i:'железо'}[BUILD[b.type].dropFor];
      let gatherers=0;
      for(const u of G.units) if(u.owner===0&&u.type==='peasant'&&u.carry&&u.carry.res===BUILD[b.type].dropFor) gatherers++;
      // тёмно-зелёный: на светлом пергаменте свита светлые цвета не читаются
      addInfo(`<span style="color:#1d6e2c">Сдача: ${rn}</span><span class="carryN">`+(gatherers?` · несут: ${gatherers}`:'')+`</span>`);
    }
    // Башня: гарнизон из лучников (заводить ПКМ по башне, выводить кнопкой)
    if(b.type==='tower'){
      const g=towerGarrison(b), max=garrisonCap(b);   // вместимость = уровень башни
      addInfo(g?`<span style="color:#1d6e2c">Гарнизон: ${g}/${max}</span>`
               :`<span style="color:#a35c00">Гарнизон пуст — не стреляет</span>`);
    }
    for(const ut of (TRAINABLE[b.type]||[])){
      const def=UNIT[ut];
      const ok=canTrainUnit(0,ut);
      const btn=document.createElement('button');
      btn.className='cBtn'+(ok?'':' disabled');
      btn.innerHTML=`${def.name}<span class="cost">${costText(def.cost)} · ${def.time}с</span>`;
      btn.onclick=()=>{ if(trainStart(0,ut)&&Game.sound)Game.sound.click(); refreshUI(); };
      btnsEl.appendChild(btn);
    }
    if(BUILD[b.type].img2){
      const rot=document.createElement('button');
      rot.className='cBtn'; rot.innerHTML='Повернуть 90°<span class="cost">R</span>';
      rot.onclick=()=>{ for(const id of Game.sel){ const bb=G.buildingsById[id]; if(bb&&BUILD[bb.type]&&BUILD[bb.type].img2) bb.rot^=1; } refreshUI(); };
      btnsEl.appendChild(rot);
    }
    if(b.type==='tower'&&towerGarrison(b)>0){
      const rel=document.createElement('button');
      rel.className='cBtn'; rel.textContent='Вывести гарнизон';
      rel.onclick=()=>{ releaseGarrison(b); refreshUI(); };
      btnsEl.appendChild(rel);
    }
    // Цитадель: авто-прирост крестьян работает только до 10 — дальше «Привлечь» вручную
    if(b.type==='keep'&&peasantCount(0)>=AUTO_PEASANT_CAP){
      const ok=canRecruitPeasant(0);
      const rb=document.createElement('button');
      rb.className='cBtn'+(ok?'':' disabled');
      rb.innerHTML='Привлечь крестьянина<span class="cost">'+costText(PEASANT_RECRUIT.cost)+' · '+PEASANT_RECRUIT.time+'с</span>';
      rb.onclick=()=>{ if(recruitPeasant(0)&&Game.sound)Game.sound.click(); refreshUI(); };
      btnsEl.appendChild(rb);
    }
    // Кузница (выделите Кузницу): три улучшения — куда тратить ресурсы в затяжной партии
    if(b.type==='forge'){
      const uph=document.createElement('div'); uph.className='head'; uph.textContent='Кузница:';
      info.appendChild(uph);
      for(const key of ['blade','tools','masonry']){
        const def=UPGRADES[key], inf=upgradeInfo(0,key);
        const btn=document.createElement('button');
        btn.className='cBtn'+((inf.ok&&!inf.maxed)?'':' disabled');
        const lvTxt=inf.maxed?'МАКС':'ур.'+(inf.lv+1);
        btn.innerHTML=`${def.name}<span class="cost">${lvTxt} · ${inf.maxed?'—':costText(inf.cost)}</span>`;
        btn.title=def.desc(inf.lv);
        if(!inf.maxed && !inf.needForge) btn.onclick=()=>{ if(applyUpgrade(0,key)&&Game.sound)Game.sound.click(); refreshUI(); };
        btnsEl.appendChild(btn);
      }
    }
    // Усиление башни/канонирки (пер-building): дальность +10% и мощь +15% за
    // уровень, до 3. Цена следующего — на 60% выше предыдущего. Строится
    // FORT_UP_TIME секунд после оплаты — уровень растёт по готовности.
    if(b.built && FORT_UP[b.type]){
      const fu=fortUpInfo(b);
      const fb=document.createElement('button');
      fb.className='cBtn'+((fu.ok&&!fu.maxed)?'':' disabled');
      const cur=`Ур.${(b.up||0)+1}`;
      fb.innerHTML = fu.maxed ? `Усиление<span class="cost">${cur} · макс</span>`
                              : fu.busy ? `Строится<span class="cost">${Math.ceil(b.upT)}с · ур.${fu.lv+2}</span>`
                                        : `Усилить<span class="cost">${costText(fu.cost)} · ур.${fu.lv+2}</span>`;
      fb.title=`Ур.${(b.up||0)+1}: дальность ×${(1+0.1*(b.up||0)).toFixed(1)}, мощь ×${(1+0.15*(b.up||0)).toFixed(2)}. +10%/+15% за уровень, до 3. Усиление занимает ${FORT_UP_TIME}с.`;
      if(!fu.maxed && !fu.busy) fb.onclick=()=>{ if(applyFortUp(b)&&Game.sound)Game.sound.click(); refreshUI(); };
      btnsEl.appendChild(fb);
    }
    // починка (у ЛЮБОГО здания): все свои крестьяне идут чинить, после — возвращаются
    // к своей работе. Ремонт платный: тратятся те же ресурсы, что ушли на постройку
    // (списываются пропорционально восстановленному HP).
    if(b.built){
      const full=b.hp>=b.maxHp;
      const miss=(b.maxHp-b.hp)/b.maxHp;
      const rc=repairCostOf(b);
      // сколько потребуется на остаток (округляем вверх — «запас» на ремонт)
      const need={}; for(const k of ['w','s','i','f']) if(rc[k]) need[k]=Math.ceil(rc[k]*miss);
      const afford=!full&&canAfford(0,need);
      const rep=document.createElement('button');
      rep.className='cBtn'+((full||!afford)?' disabled':'');
      rep.innerHTML=full?'Починить<span class="cost">HP полный</span>'
                        :'Починить<span class="cost">'+(afford?costText(need):'не хватает ресурсов')+'</span>';
      rep.onclick=()=>{
        if(full||!afford) return;
        const pes=G.units.filter(u=>u.owner===0&&u.type==='peasant'&&!u.garrisonB);
        if(pes.length){ issueRepair(pes,b); worldMarker('move',buildingCenter(b).x,buildingCenter(b).y); }
        refreshUI();
      };
      btnsEl.appendChild(rep);
    }
    if(b.type!=='keep'){
      const del=document.createElement('button');
      del.className='cBtn danger'; del.textContent='Снести (вернёт 50%)';
      del.onclick=()=>{ demolish(b); refreshUI(); };
      btnsEl.appendChild(del);
    }
    // колонка пуста (например, склад без починки) — не резервировать место
    if(!btnsEl.childElementCount) btnsEl.remove();
  }
  // при выделении юнитов контекстная панель пуста (панель скрывается через :empty)
}
function demolish(b){
  const def=BUILD[b.type];
  addResource(0,'w',Math.floor((def.cost.w||0)*0.5));
  addResource(0,'s',Math.floor((def.cost.s||0)*0.5));
  addResource(0,'i',Math.floor((def.cost.i||0)*0.5));
  destroyEntity(b,null);
  Game.sel=Game.sel.filter(id=>id!==b.id);
}

function selInfoText(){
  const el=document.getElementById('selInfo');
  if(Game.buildMode){
    const def=BUILD[Game.buildMode];
    el.classList.remove('hidden');
    el.innerHTML=`Ставим: <b>${def.name}</b> (${costText(def.cost)}). ПКМ/Esc — отмена. ${def.needT?'Ставьте на <b>плодородную землю</b>. ':''}${def.dropFor?'Крестьяне будут сдавать сюда добычу. ':''}${def.img2?'<b>R</b> — повернуть на 90°. ':''}`;
    return;
  }
  if(Game.pendingCmd==='patrol'){ el.classList.remove('hidden'); el.innerHTML='Кликните ЛКМ точку патрулирования. Esc — отмена.'; return; }
  // клик по тайлу ресурса: показать остаток «жизни»
  if(Game.infoTile){
    const it=Game.infoTile, i=it.ty*MAP+it.tx, tt=G.map[i];
    const names={[TERRAIN.FOREST]:'Лес',[TERRAIN.ROCK]:'Каменное месторождение',[TERRAIN.IRON]:'Железная жила'};
    const namesRes={[TERRAIN.FOREST]:'дерева',[TERRAIN.ROCK]:'камня',[TERRAIN.IRON]:'железа'};
    if(tt===TERRAIN.FOREST||tt===TERRAIN.ROCK||tt===TERRAIN.IRON){
      const dep=Math.round(G.deposit[i]);
      const col=dep<60?'#ff8a7a':dep<150?'#ffd77a':'#8be08b';
      el.classList.remove('hidden');
      el.innerHTML=`<b>${names[tt]}</b> — остаток: <span style="color:${col}"><b>${dep}</b> ед. ${namesRes[tt]}</span>`;
      return;
    }
    Game.infoTile=null;
  }
  const selObjs=Game.sel.map(id=>G.buildingsById[id]||G.unitsById[id]).filter(Boolean);
  if(!selObjs.length){ el.classList.add('hidden'); return; }
  const q=G.players[0].trainQ;
  let html='';
  if(q.length){ html+='Найм: '+q.map(x=>UNIT[x.type].name+' ('+Math.ceil(x.left)+'с)').join(', '); }
  const u=selObjs.find(o=>o.fp===undefined);
  if(u) html+=(html?'<br>':'')+`Юнитов в отряде: ${selObjs.filter(o=>o.fp===undefined).length}. ПКМ — идти/атаковать.`;
  el.classList.toggle('hidden',!html);
  el.innerHTML=html;
}

let _uiAccum=0;
function refreshUI(){ buildTopbar(); buildBottombar(); selInfoText(); }
