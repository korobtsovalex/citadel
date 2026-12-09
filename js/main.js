'use strict';
/* ================= MAIN: загрузка, игровой цикл, ввод ================= */

const Game = {
  assets:{}, cam:{x:0,y:0,zoom:2}, sel:[], buildMode:null, activeTab:'econ',
  difficulty:'easy', running:false, paused:false, mapSize:'medium', speed:5, drag:null, hoverTile:null,
  pendingCmd:null, keys:{}, sound:null, lastFrame:0, wallRot:0,
  groups:{},        // отряды управления: '1'..'9' -> [id юнитов] (Ctrl+цифра — записать, цифра — вызвать)
  lastGroup:null,   // {key, t} — для «двойное нажатие — центрировать камеру»
};

/* ---------- звук (WebAudio, без файлов) ---------- */
function makeSound(){
  let ac=null, muted=false;
  let musicNodes=null;   // узлы фонового дроны (см. startMusic)
  // Громкость раздельная (настройки в меню паузы): эффекты и музыка идут через
  // свои шины-ручки, поэтому ползунки действуют мгновенно и без пересборки узлов.
  let sfxV=0.8, musV=0.7, sfxOut=null, musOut=null;
  const ctx=()=>{ if(!ac){ try{ac=new (window.AudioContext||window.webkitAudioContext)();}catch(e){}
      if(ac){ sfxOut=ac.createGain(); sfxOut.gain.value=sfxV; sfxOut.connect(ac.destination);
              musOut=ac.createGain(); musOut.gain.value=musV; musOut.connect(ac.destination); } } return ac; };
  function blip(freq,dur,type,vol){ const a=ctx(); if(!a||muted) return;
    const o=a.createOscillator(), g=a.createGain();
    o.type=type||'square'; o.frequency.value=freq; g.gain.value=vol||0.05;
    o.connect(g); g.connect(sfxOut); o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime+dur);
    o.stop(a.currentTime+dur+0.02);
  }
  // шумовой «удар» (удары/стрелы/камни) вместо осцилляторов — звучит плотнее.
  //Brown-шум генерится ОДИН раз и переиспользуется — в бою эффекты идут пачками.
  let noiseBuf=null;
  function noise(dur,vol,fc){
    const a=ctx(); if(!a||muted) return;
    if(!noiseBuf){
      noiseBuf=a.createBuffer(1, a.sampleRate*0.5, a.sampleRate);
      const d=noiseBuf.getChannelData(0); let last=0;
      for(let i=0;i<d.length;i++){ const w=Math.random()*2-1; last=(last+0.04*w)/1.04; d[i]=last*3.2; }
    }
    const src=a.createBufferSource(); src.buffer=noiseBuf; src.playbackRate.value=0.5/dur;
    const f=a.createBiquadFilter(); f.type='lowpass'; f.frequency.value=fc||1000;
    const g=a.createGain();
    g.gain.setValueAtTime(vol||0.1,a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001,a.currentTime+dur);
    src.connect(f); f.connect(g); g.connect(sfxOut); src.start();
  }
  return {
    resume(){ const a=ctx(); if(a&&a.state==='suspended')a.resume(); },
    setMuted(m){ muted=!!m; if(musicNodes){ const a=ctx(); if(a) musicNodes.g.gain.setTargetAtTime(m?0:0.035, a.currentTime, 0.25); } },
    // громкость шин: 0..1; применяется и к уже созданному контексту на лету
    setVolumes(s,m){ sfxV=Math.max(0,Math.min(1,+s||0)); musV=Math.max(0,Math.min(1,+m||0));
      if(sfxOut) sfxOut.gain.value=sfxV; if(musOut) musOut.gain.value=musV; },
    volumes(){ return {sfx:sfxV, music:musV}; },
    click(){ /* тихо: «пикающий» отклик клика убран по просьбе */ },
    place(){ blip(300,0.12,'triangle',0.06); },
    // --- боевые эффекты: вызываются из sim.js через sndFx (с глобальным троттлингом) ---
    hit(){ noise(0.09,0.09,800); },                                  // удар в ближнем бою / попадание стрелы
    shoot(){ noise(0.05,0.045,2600); },                              // свист выпущенной стрелы
    siege(){ noise(0.22,0.10,420); blip(70,0.25,'triangle',0.05); }, // бросок катапульты
    breath(){ noise(0.5,0.12,650); blip(55,0.5,'sawtooth',0.06); },  // огненное дыхание дракона
    die(){ const a=ctx(); if(!a||muted)return; const t=a.currentTime;       // гибель юнита
      const o=a.createOscillator(), g=a.createGain();
      o.type='sawtooth'; o.frequency.setValueAtTime(240,t); o.frequency.exponentialRampToValueAtTime(70,t+0.16);
      g.gain.setValueAtTime(0.05,t); g.gain.exponentialRampToValueAtTime(0.0001,t+0.18);
      o.connect(g); g.connect(sfxOut); o.start(t); o.stop(t+0.2); },
    select(){ /* тихо: «пикающий» отклик выделения убран по просьбе */ },
    deny(){ /* тихо: пик «нечего вызвать» убран */ },
    ackMove(){ blip(620,0.06,'triangle',0.035); },                   // «иду»
    ackAttack(){ blip(300,0.07,'square',0.05); blip(210,0.09,'square',0.04); },  // «в бой»
    boom(){ blip(90,0.35,'sawtooth',0.08); blip(60,0.4,'square',0.05); },
    horn(){   // боевой рог (осада): низкий подъём → сустейн → спад
      const a=ctx(); if(!a||muted) return; const t=a.currentTime;
      const o=a.createOscillator(), g=a.createGain();
      o.type='sawtooth';
      o.frequency.setValueAtTime(140,t);
      o.frequency.exponentialRampToValueAtTime(235,t+0.25);
      o.frequency.setValueAtTime(235,t+0.65);
      o.frequency.exponentialRampToValueAtTime(105,t+1.0);
      g.gain.setValueAtTime(0.0001,t);
      g.gain.exponentialRampToValueAtTime(0.12,t+0.12);
      g.gain.setValueAtTime(0.12,t+0.62);
      g.gain.exponentialRampToValueAtTime(0.0001,t+1.05);
      o.connect(g); g.connect(sfxOut); o.start(t); o.stop(t+1.1);
      const o2=a.createOscillator(), g2=a.createGain();   // квинта ниже — «тело» рога
      o2.type='triangle'; o2.frequency.value=78;
      g2.gain.setValueAtTime(0.0001,t); g2.gain.exponentialRampToValueAtTime(0.07,t+0.15);
      g2.gain.setValueAtTime(0.07,t+0.6); g2.gain.exponentialRampToValueAtTime(0.0001,t+0.95);
      o2.connect(g2); g2.connect(sfxOut); o2.start(t); o2.stop(t+1);
    },
    // --- фоновая музыка: процедурный ледяной дрон (WebAudio, без файлов) ---
    // Два расстроенных осциллятора-«пилы» в низком регистре через низкочастотный
    // фильтр с медленным LFO — тихий гул «осаждённой крепости». Запускается при
    // старте матча, глохнет на паузе/конце; setMuted глушит мгновенно.
    // (музыкальные узлы — в замыкании makeSound: переменная musicNodes выше)
    startMusic(){
      const a=ctx(); if(!a) return;
      if(musicNodes){ if(a.state==='suspended') musicNodes.g.gain.setTargetAtTime(muted?0:0.035, a.currentTime, 0.4); return; }
      const g=a.createGain(); g.gain.value=0; g.connect(musOut);
      const f=a.createBiquadFilter(); f.type='lowpass'; f.frequency.value=220; f.Q.value=6; f.connect(g);
      const mk=(freq,type,vol)=>{ const o=a.createOscillator(),og=a.createGain(); o.type=type; o.frequency.value=freq; og.gain.value=vol; o.connect(og); og.connect(f); o.start(); return o; };
      const o1=mk(55,'sawtooth',0.5), o2=mk(55.6,'sawtooth',0.5), o3=mk(110,'sine',0.35);
      const lfo=a.createOscillator(), lg=a.createGain();   // дрейф тембра
      lfo.frequency.value=0.07; lg.gain.value=90; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
      musicNodes={g,o1,o2,o3,lfo};
      g.gain.setTargetAtTime(muted?0:0.035, a.currentTime, 1.5);
    },
    stopMusic(fade=0.6){
      const a=ctx(); if(!a||!musicNodes) return;
      musicNodes.g.gain.setTargetAtTime(0, a.currentTime, fade/3);
    },
    roar(){   // низкий «рёв дракона»: глиссандирующая пила + саб-тон
      const a=ctx(); if(!a||muted) return;
      const t=a.currentTime;
      const o=a.createOscillator(), g=a.createGain();
      o.type='sawtooth'; o.frequency.setValueAtTime(180,t); o.frequency.exponentialRampToValueAtTime(60,t+0.7);
      g.gain.setValueAtTime(0.11,t); g.gain.exponentialRampToValueAtTime(0.0001,t+0.9);
      o.connect(g); g.connect(sfxOut); o.start(t); o.stop(t+0.95);
      const o2=a.createOscillator(), g2=a.createGain();
      o2.type='sine'; o2.frequency.setValueAtTime(70,t); o2.frequency.exponentialRampToValueAtTime(40,t+0.8);
      g2.gain.setValueAtTime(0.14,t); g2.gain.exponentialRampToValueAtTime(0.0001,t+1);
      o2.connect(g2); g2.connect(sfxOut); o2.start(t); o2.stop(t+1.05);
    },
    // набат (Ф-9): колокольный «дзинь-дон» — двойной удар с длинным хвостом;
    // зовёт к обороне при ночном штурме
    bell(){
      const a=ctx(); if(!a||muted) return; const t=a.currentTime;
      const strike=(at,f0)=>{
        const o=a.createOscillator(), o2=a.createOscillator(), g=a.createGain();
        o.type='sine'; o.frequency.setValueAtTime(f0,at);
        o2.type='sine'; o2.frequency.setValueAtTime(f0*2.76,at);   // негармоника колокола
        const g2=a.createGain(); g2.gain.value=0.35;
        g.gain.setValueAtTime(0.0001,at);
        g.gain.exponentialRampToValueAtTime(0.11,at+0.015);
        g.gain.exponentialRampToValueAtTime(0.0001,at+1.5);
        o.connect(g); o2.connect(g2); g2.connect(g); g.connect(sfxOut);
        o.start(at); o2.start(at); o.stop(at+1.55); o2.stop(at+1.55);
      };
      strike(t,196); strike(t+0.35,147);   // «динь… дон…» ниже
    },
    // монеты сундука: горстка «дзынь» — три быстрых высоких колокольчика
    coin(){
      const a=ctx(); if(!a||muted) return; const t=a.currentTime;
      for(let i=0;i<3;i++){
        const at=t+i*0.07;
        const o=a.createOscillator(), g=a.createGain();
        o.type='triangle'; o.frequency.setValueAtTime(1320+i*220,at);
        g.gain.setValueAtTime(0.0001,at);
        g.gain.exponentialRampToValueAtTime(0.08,at+0.01);
        g.gain.exponentialRampToValueAtTime(0.0001,at+0.3);
        o.connect(g); g.connect(sfxOut); o.start(at); o.stop(at+0.35);
      }
    },
    // фанфары рекорда (Ф-9): короткая восходящая триоль + верхняя нота
    fanfare(){
      const a=ctx(); if(!a||muted) return; const t=a.currentTime;
      const seq=[[523,0],[659,0.12],[784,0.24],[1046,0.4]];
      for(const [f,dt] of seq){
        const o=a.createOscillator(), g=a.createGain();
        o.type='triangle'; o.frequency.value=f;
        g.gain.setValueAtTime(0.0001,t+dt);
        g.gain.exponentialRampToValueAtTime(0.09,t+dt+0.02);
        g.gain.exponentialRampToValueAtTime(0.0001,t+dt+(dt===0.4?0.7:0.25));
        o.connect(g); g.connect(sfxOut); o.start(t+dt); o.stop(t+dt+0.75);
      }
    },
  };
}

/* ---------- загрузка изображений ---------- */
const ASSET_LOAD_TIMEOUT_MS=45000;
const ASSET_LOAD_CONCURRENCY=6;

async function loadImages(files,onProgress){
  const pending=files.filter(file=>!imgOf(file));
  let loaded=files.length-pending.length;
  onProgress(loaded);
  const workers=Array.from({length:Math.min(pending.length,ASSET_LOAD_CONCURRENCY)},async()=>{
    while(pending.length){
      const file=pending.shift();
      if(await loadOne(file)) onProgress(++loaded);
    }
  });
  await Promise.all(workers);
  return loaded;
}
function loadOne(file){
  return new Promise(resolve=>{
    const im=new Image();
    const timeout=setTimeout(()=>finish('истекло время ожидания'),ASSET_LOAD_TIMEOUT_MS);
    function finish(error){
      clearTimeout(timeout);
      im.onload=im.onerror=null;
      if(error){
        im.removeAttribute('src');
        console.warn('[FIX] Не удалось загрузить спрайт',file,error);
      } else {
        Game.assets[file.replace(/\.png$/,'')]=im;
      }
      resolve(!error);
    }
    im.onload=()=>finish();
    im.onerror=()=>finish('ошибка загрузки');
    im.src='assets/'+file;
  });
}

/* ================= УЧЕБНЫЕ МИССИИ (ТЗ-10) =================
   Сценарий = обычный матч с урезанным/настроенным противником, списком целей
   и заранее расставленными событиями. Цели проверяются missionTick() раз в
   секунду; «Проиграно» — только по стандартному условию (донжон пал).
   Все шаги — детерминированные константы времени, чтобы миссия была
   повторяемой и тестируемой вне браузера. */
const MISSIONS = {
  drill: {
    label:'Учебный лагерь', diff:'easy', waves:0, dragonOff:true,
    goals:[
      {id:'farm',  t:'Постройте Ферму на плодородной земле'},
      {id:'barr',  t:'Постройте Казармы'},
      {id:'army',  t:'Наймите 3 бойца'},
      {id:'kill',  t:'Отбейте разведку противника (убейте 4)'},
    ],
    script:[
      // волна разведки к базе игрока: easy-бот в остальном мирный (waves=0)
      {t:45,  msg:'Разведка противника в пути — готовьте оборону', raid:4},
      {t:150, msg:'Вторая волна разведки!', raid:5},
    ],
  },
  hold: {
    label:'Оборона: продержись 4 волны', diff:'normal', waves:4, dragonOff:true,
    goals:[
      {id:'survive', t:'Отбейте 4 осадные волны'},
    ],
    script:[
      {t:40, msg:'Противник готовит первую волну — чините стены'},
    ],
  },
  camp: {
    label:'Разгромить лагерь разбойников', diff:'easy', waves:0, dragonOff:true,
    goals:[
      {id:'camp',  t:'Зачистите лагерь разбойников в центре карты'},
      {id:'forge', t:'Постройте Кузницу'},
    ],
    script:[
      {t:20, msg:'В центре карты — лагерь разбойников. Он платит добычей'},
    ],
  },
  holdHard: {   // вызов с отдельным рекордом: 5 волн на сложном боте
    label:'Вызов: 5 волн на сложном', diff:'hard', waves:5, dragonOff:true, record:true,
    goals:[
      {id:'survive5', t:'Отбейте 5 осадных волн сложного противника'},
    ],
    script:[
      {t:30, msg:'Сложный противник наступает — продержись 5 волн'},
    ],
  },
};

/* Настройка уже созданной G под миссию (без newGame — чтобы тесты собирали
   поле сами). Возвращает объект миссии. */
function applyMissionConfig(key){
  const m=MISSIONS[key]; if(!m||!G) return null;
  Game.mission={key, label:m.label, goals:m.goals.map(g=>({...g,done:false})),
                script:m.script.slice(), done:{}, over:false, tickT:0};
  G.bot.maxWaves=m.waves;          // 0 = без осадных волн (drill/camp)
  G.bot.siegeFirst=1e9;            // бот не назначит волну сам — только waves через botSiegeTick
  if(m.waves>0){ G.bot.siegeFirst=30; G.bot.waveGap=70; }   // «Оборона»: волны идут серией
  // волновой миссии нечего ждать ночи («Рывок» иначе замолчит) — волны идут днём
  if(m.waves>0) G.bot.nightRaid=false;
  if(m.dragonOff) G.dragonTimer=1e9;   // драконы вне учебных рамок
  Game.sel=[]; Game.buildMode=null;
  return Game.mission;
}
function startMission(key){
  const m=MISSIONS[key]; if(!m) return;
  newGame(m.diff);
  const M=applyMissionConfig(key); if(!M) return;
  missionShow();
  missionRefreshPanel();
  banner('МИССИЯ: '+m.label,'#c79bf2',5);
}
/* события сценария + проверка целей — раз в секунду игрового времени */
function missionTick(dt){
  const M=Game.mission; if(!M || !G || G.over || M.over) return;
  M.tickT=(M.tickT||0)+dt;
  if(M.tickT<1){ return; }
  M.tickT-=1;
  const now=G.time;
  // 1. заранее заданные события
  while(M.script.length && now>=M.script[0].t){
    const ev=M.script.shift();
    if(ev.msg) banner(ev.msg,'#ffb27a',4.5);
    if(ev.raid){
      // разведчики спавнятся у базы бота и маршируют attack-move к базе игрока
      const k=b0(1); if(k){
        for(let i=0;i<ev.raid;i++){
          const u=addUnit(1,'archer',k.tx-2-((i%3)*1.2),k.ty-2-(i*1.4),k);
          u.order={kind:'amove', tx:P0_BASE[0]+2, ty:P0_BASE[1]+2}; u.path=null; u.needsPath=true;
        }
      }
    }
  }
  // 2. цели
  for(const g of M.goals){
    if(M.done[g.id]) continue;
    if(missionGoalDone(g.id)){
      M.done[g.id]=true; g.done=true;
      banner('✓ '+g.t,'#8be08b',4);
      if(missionProgress(M)===M.goals.length){   // все цели — победа сценария
        M.over=true; G.over=true; G.winner=0;
      }
    }
  }
  missionRefreshPanel();
}
function missionProgress(M){ return M.goals.filter(g=>M.done[g.id]).length; }
function missionGoalDone(id){
  switch(id){
    case 'farm':  return !!hasBuilt(0,'farm');
    case 'barr':  return !!hasBuilt(0,'barracks');
    case 'forge': return !!hasBuilt(0,'forge');
    case 'army':  return armyCount(0)>=3;
    case 'kill':  return G.stats[0].killed>=4;
    case 'camp':  return !!(G.bandits && G.bandits.cleared);
    // пережито N волн (id 'survive'=4, 'survive5'=5): N-я началась и ОТБИТА (фаза none)
    case 'survive':  return G.siege.wave>=4 && G.siege.phase==='none';
    case 'survive5': return G.siege.wave>=5 && G.siege.phase==='none';
    default: return false;
  }
}
/* HUD целей (левый верх, под topbar) */
function missionShow(){ document.getElementById('missionPanel').classList.remove('hidden'); }
function missionHide(){ document.getElementById('missionPanel').classList.add('hidden'); }
let _msig='';
function missionRefreshPanel(){
  const M=Game.mission; const el=document.getElementById('missionPanel');
  if(G && G.duelMode){ refreshDuelPanel(); return; }   // «Дюэль»: панель комментатора
  if(Game.surv && G){   // режим «Выживание»: своя панель вместо целей сценария
    const S=Game.surv;
    const sig=S.round+'|'+S.score+'|'+(S.phase==='prep'?Math.ceil(S.timer):'x');
    if(sig!==_msig || !el.firstChild){ _msig=sig; el.innerHTML=survivalPanel(S); el.classList.remove('hidden'); }
    return;
  }
  if(!M){ missionHide(); _msig=''; return; }
  const sig=M.goals.map(g=>(M.done[g.id]?'1':'0')).join('');
  if(sig===_msig && el.firstChild) return;   // без пересборки без изменений
  _msig=sig;
  el.innerHTML='<div class="mHead">'+M.label+'</div>'+
    M.goals.map(g=>`<div class="mGoal${M.done[g.id]?' done':''}">${M.done[g.id]?'✓':'•'} ${g.t}</div>`).join('');
}

/* ================= РЕЖИМ «ВЫЖИВАНИЕ: волны» =================
   Одна Цитадель, добыча ресурсов ЗАКРЫТА (G.noGather): стартовый набор +
   подачка после каждого отбитого раунда. Через 3 минуты — первая волна
   противника (юнит-волна без его экономики); после разгрома — передышка 60с,
   ресурсы и отряд, волна сильнее (бюджет ~6+3.2·N). Поражение — только когда
   падает наша Цитадель. Очки за раунд: 100·N + бонус малых потерь (≤+50) +
   бонус быстрого боя (≤+180). Рекорд — Records.data.survival.
   Тестируется вне браузера: tools/survivalcheck.js. */
const SURV = {
  PREP_FIRST:180, PREP:60,
  START:{w:300,s:200,i:120,f:400},
  grant(r){ return {w:80+15*r, s:50+10*r, i:25+7*r, f:120+20*r}; },
  grantPts(r){ return Math.min(9, Math.round(2+0.8*r)); },   // «подкрепление» в найм-очках (копейщик=1)
  waveBudget(r){ return 6+r*3.2; },
};
/* Состав волны по номеру раунда: катапульты с р5, таран с р6, мечники с р3,
   лекарь с р7 — детерминированный масштаб с разбросом состава. */
function survivalWaveComp(r){
  const out=[]; let left=SURV.waveBudget(r);
  const maxCat=r>=5?1+Math.floor((r-5)/3):0, maxRam=r>=6?1:0, maxMed=r>=7?1:0;
  let nCat=0,nRam=0,nMed=0, guard=0;
  while(left>=1 && guard++<200){
    const roll=Math.random();
    if(nCat<maxCat && roll<0.15 && left>=3.2){ out.push('catapult'); nCat++; left-=3.2; }
    else if(nRam<maxRam && roll<0.27 && left>=3){ out.push('ram'); nRam++; left-=3; }
    else if(nMed<maxMed && roll<0.34 && left>=1.5 && out.length>=4){ out.push('medic'); nMed++; left-=1.5; }
    else if(r>=3 && roll<0.55 && left>=2){ out.push('swordsman'); left-=2; }
    else if(r>=2 && roll<0.8 && left>=1.2){ out.push('archer'); left-=1.2; }
    else { out.push('spearman'); left-=1; }
  }
  return out;
}
/* Подкрепление игроку: жетоны -> юниты (копейщик 1, лучник 1.2, мечник 2 с р3) */
function survivalGrantComp(pts,r){
  const out=[]; let left=pts, guard=0;
  while(left>=1 && guard++<50){
    const roll=Math.random();
    if(r>=3 && left>=2 && roll<0.3){ out.push('swordsman'); left-=2; }
    else if(left>=1.2 && roll<0.6){ out.push('archer'); left-=1.2; }
    else { out.push('spearman'); left-=1; }
  }
  return out;
}

/* Запуск «Выживания»: обычный матч, но у противника НЕ остаётся экономики —
   только волны. Убираем его донжон/крестьян/нейтралов, ставим флаги режима. */
function startSurvival(){
  newGame('normal');
  // противник — только волны: его донжон, крестьяне и мысли прочь.
  // донжон бота снимаем ВРУЧНУЮ (destroyEntity для keep поднял бы G.over=победа)
  if(G.keep1){ const k=G.keep1; clearBuildingTiles(k);
    G.buildings=G.buildings.filter(b=>b!==k); delete G.buildingsById[k.id];
    G.players[1].popMax=Math.max(0,G.players[1].popMax-BUILD.keep.pop);
    G.pathVer=(G.pathVer||0)+1; G.keep1=null; }
  // чистим юнитов обоих стартов (newGame раздал по 5 крестьянам): removal БЕЗ
  // destroyEntity — не портим статистику потерь «несостоявшихся» людей
  for(const u of G.units.slice()) if(u.owner===0||u.owner===1){ G.units.splice(G.units.indexOf(u),1); delete G.unitsById[u.id]; }
  // нейтралы карты не нужны: добыча режима запрещена
  G.ruins.length=0; G.bandits=null; G.treasures.length=0;
  G.dragonTimer=1e9;
  G.survMode=true;   // updateBot молчит — команды волнам даёт survivalTick
  botApplyDifficulty('normal'); G.bot.timer=1e9; G.bot.scoutTimer=1e9; G.bot.maxWaves=0;
  // добыча закрыта (sim.js проверяет G.noGather в ветках tryPlace/assignWorker)
  G.noGather=true;
  const p=G.players[0];
  p.res={w:SURV.START.w,s:SURV.START.s,i:SURV.START.i,f:SURV.START.f};
  // авто-прирост крестьян ОСТАВЛЯЕМ: добыча закрыта, значит крестьянин — не источник
  // ресурсов, а строитель/ремонтник; заглушить его — значит мягкий блок после
  // гибели всех людей («Привлечь» ведь только при >=10)
  // стартовый гарнизон: 3 крестьянина (стройка/ремонт) — бойцы придут подачками
  for(let i=0;i<3;i++){ const u=addUnit(0,'peasant',P0_BASE[0]+3+rnd(0,1.4),P0_BASE[1]+3+rnd(0,1.4),G.keep0); assignWorker(u); }
  G._surv={round:0, phase:'prep', timer:SURV.PREP_FIRST, score:0, waveIds:[], waveStart:0, lostAtStart:0};
  Game.surv=G._surv;
  Game.mission=null;
  missionShow(); missionRefreshPanel();
  banner('ВЫЖИВАНИЕ: круги боёв. Круг 1 через 3:00 — укрепляйся!','#c79bf2',6);
}
/* Волна r: спавн у вражеской базы, марш attack-move к нашей. */
function survivalSpawnWave(r){
  const S=G._surv; const comp=survivalWaveComp(r);
  S.waveIds=[]; S.waveStart=G.time; S.lostAtStart=G.stats[0].lost; S.phase='wave';
  G.players[1].res.f=9999;   // волна не должна голодать: famine резал бы её скорость/реген
  let i=0;
  for(const t of comp){
    const u=addUnit(1,t,P1_BASE[0]-1-((i%4)*1.1),P1_BASE[1]-1-((i/4)|0)*1.1,null);
    u.order={kind:'amove', tx:P0_BASE[0]+1, ty:P0_BASE[1]+1}; u.path=null; u.needsPath=true;
    S.waveIds.push(u.id); i++;
  }
  banner('КРУГ '+r+': наступает '+comp.length+' отрядов!','#ff5949',5);
  if(Game.sound){ Game.sound.horn(); }
}
/* Очки раунда: база 100·N + за малые потери (≤50) + за быстрый бой (≤180). */
function survivalRoundScore(r, lost, dur){
  let s=100*r;
  s+=Math.round(50*clamp(1-lost/8,0,1));
  s+=Math.round(180*clamp(1-dur/120,0,1));
  return s;
}
function survivalTick(dt){
  const S=G._surv; if(!S || !G || G.over) return;
  if(S.phase==='prep'){
    S.timer-=dt;
    if(S.timer<=10 && !S.warned){ S.warned=true; banner('Через 10 секунд — круг '+(S.round+1)+'!','#ffb27a',4); if(Game.sound) Game.sound.bell(); }
    if(S.timer<=0){ S.warned=false; survivalSpawnWave(S.round+1); }
    missionRefreshPanel();
    return;
  }
  if(S.phase==='wave'){
    const alive=S.waveIds.filter(id=>{ const u=G.unitsById[id]; return u&&u.hp>0; });
    if(!alive.length){
      S.round++;
      const dur=G.time-S.waveStart, lost=G.stats[0].lost-S.lostAtStart;
      const pts=survivalRoundScore(S.round, lost, dur);
      S.score+=pts;
      banner('КРУГ '+S.round+' ОТБИТ! +'+pts+' очков · потери '+lost,'#8be08b',5);
      if(Game.sound) Game.sound.fanfare();
      // подачка: ресурсы + отряд (жетоны найма)
      const g=SURV.grant(S.round);
      for(const k in g) addResource(0,k,g[k]);
      const gc=survivalGrantComp(SURV.grantPts(S.round),S.round);
      for(let i=0;i<gc.length;i++){
        const u=addUnit(0,gc[i],P0_BASE[0]+3+(i%3)*0.7,P0_BASE[1]+4+((i/3)|0)*0.7,G.keep0);
        u.order={kind:'hold', tx:P0_BASE[0]+3, ty:P0_BASE[1]+4}; u.path=null; u.needsPath=true;
      }
      floaty(buildingCenter(G.keep0).x, buildingCenter(G.keep0).y-40,
             '+'+g.w+'🪵 +'+g.s+'🪨 +'+g.i+'⛏ +'+g.f+'🍞','#b6ff9b');
      S.phase='prep'; S.timer=SURV.PREP;
    }
    missionRefreshPanel();
  }
}
/* Панель целей в режиме выживания: круг, таймер/бой, очки, рекорд. */
function survivalPanel(M){
  const S=Game.surv;
  const best=Records.data.survival;
  const st = S.phase==='prep'
    ? 'Круг '+(S.round+1)+' через <b>'+fmtTime(S.timer)+'</b>'
    : '<b>БОЙ — круг '+S.round+'</b>';
  return '<div class="mHead">Выживание</div>'+
    '<div class="mGoal">'+st+'</div>'+
    '<div class="mGoal">Отбито кругов: <b>'+S.round+'</b></div>'+
    '<div class="mGoal">Очки: <b>'+S.score+'</b>'+(best?' · рекорд <b>'+best.score+'</b>':'')+'</div>';
}

/* ================= РЕЖИМ «ДЮЭЛЬ БОТОВ» =================
   Зрелищный бой двух ИИ: стороны получают сложности/личности случайно (или
   заданы), мы — наблюдатели: камера, пауза, скорость работают, приказы — нет.
   Мотор (bot.js) сторонне-параметрический: updateBot в duelMode прогоняет
   каждый мозг СВОИМ шагом (G.bot = текущий мозг; botMe()/botFoe()/botSiege()
   дают его сторону). Туман наблюдателя — карта открыта целиком: смотреть
   интереснее, а контрпики ИИ честно видят состав друг друга. */
function startDuel(d0,d1,p0,p1){
  newGame('normal');
  const diffs=['easy','normal','hard'];
  d0 = d0 && BOT_DIFF[d0] ? d0 : diffs[ri(0,2)];
  d1 = d1 && BOT_DIFF[d1] ? d1 : diffs[ri(0,2)];
  // два мозга: у каждого своя сторона, враг и осадная машина; мозг p1 делит
  // G.siege с игрой (старые пути чтения не плодим)
  const s0={phase:'none', rally:null, timer:0, warned:false, wave:0, nextWave:0};
  const M0={pid:0, me:0, foe:1, state:'econ', timer:0, siege:s0};
  const M1={pid:1, me:1, foe:0, state:'econ', timer:0, siege:G.siege};
  G.brains=[M1,M0];
  G.duelMode=true;
  G.players[0].isBot=true;
  G.players[0].name='Синяя'; G.players[1].name='Красная';
  G.dragonTimer=1e9;   // драконы выключены: чистый тактический бой
  G.bot=M0; botApplyDifficulty(d0); G.bot.persona=(p0&&BOT_PERSONAS[p0])?p0:null; botPickPersona();
  G.bot=M1; botApplyDifficulty(d1); G.bot.persona=(p1&&BOT_PERSONAS[p1])?p1:null; botPickPersona();
  // gatherMult обеих сторон — из их профилей (второй apply обнулил бы первый)
  for(const br of G.brains) G.players[br.me].gatherMult=br.gatherMult||1;
  Game.duel={d:[d0,d1],p:[M0.persona,M1.persona]};
  // наблюдательский туман: всё открыто (и fogExplored, и fogVisible — рендер
  // и мини-карта работают без изменений)
  for(const pid of [0,1]){ G.players[pid].fogExplored.fill(1); G.players[pid].fogVisible.fill(1); }
  Game.mission=null; Game.surv=null; Game.sel=[];
  missionShow(); missionRefreshPanel();
  const p0n=BOT_PERSONAS[M0.persona].name, p1n=BOT_PERSONAS[M1.persona].name;
  banner('ДЮЭЛЬ: Синяя («'+p0n+'») против Красной («'+p1n+'»)','#c79bf2',6);
}
/* Панель комментатора: армии, донжоны, осады обеих сторон — раз в секунду. */
function refreshDuelPanel(){
  const el=document.getElementById('missionPanel');
  if(!G || !G.duelMode){ return; }
  const M0=G.brains[0]&&G.brains[0].me===0?G.brains[0]:G.brains[1];
  const M1=G.brains[0]===M0?G.brains[1]:G.brains[0];
  const side=(br,clr,name)=>{
    const k=b0(br.me); const hp=k?Math.round(100*k.hp/k.maxHp):0;
    const s=br.siege; const sTxt=s.phase==='assault'?' · ШТУРМ':(s.phase==='rally'?' · осада':'');
    return `<div class="mGoal" style="color:${clr}"><b>${name}</b> «${BOT_PERSONAS[br.persona]?BOT_PERSONAS[br.persona].name:'?'}»`+
      ` — армия <b>${armyCount(br.me)}</b> · донжон <b>${hp}%</b>${sTxt}</div>`;
  };
  el.innerHTML='<div class="mHead">Дюэль ботов · '+fmtTime(G.time)+'</div>'+
    side(M0,'#59b7ff','Синяя')+side(M1,'#ff8c7a','Красная');
  el.classList.remove('hidden');
}

/* ---------- старт матча ---------- */
function newGame(diff){
  Game.mission=null;   // обычный бой — без сценарных целей
  Game.surv=null;      // и без режима «Выживание» (ставит startSurvival)
  Game.duel=null;
  if(G) G.duelMode=false;   // «Дюэль» включившись в старом матче, не должна течь в новый
  Game.difficulty=diff;
  setMapSize(Game.mapSize||'medium');   // размер выбран на стартовом экране
  const map=genMap();
  G=makeGame(map);
  // стартовые базы
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  // стартовые крестьяне — за блокирующим кольцом донжона
  for(let i=0;i<5;i++){ const u0=addUnit(0,'peasant',P0_BASE[0]+3+rnd(0,1.4),P0_BASE[1]+3+rnd(0,1.4),G.keep0); assignWorker(u0); }
  for(let i=0;i<5;i++){ const u1=addUnit(1,'peasant',P1_BASE[0]-1-rnd(0,1.4),P1_BASE[1]-1-rnd(0,1.4),G.keep1); assignWorker(u1); }
  // нейтральные цели карты: древняя каменоломня, лагерь разбойников (в центре)
  // и сундуки сокровищ (разовый куш за удержание)
  placeRuins();
  placeBanditCamp();
  placeTreasures();
  // стартовые здания бота чуть позже появятся по его логике
  Game.sel=[]; Game.buildMode=null; Game.pendingCmd=null;
  botApplyDifficulty(diff);
  botPickPersona();   // характер бота («Черепаха»/«Рывок»/«Жадина») — НЕ показываем:
                      // игроку предстоит вычислить его по поведению (как в живой разведке)
  computeFog(0); computeFog(1);
  // камера на базу игрока
  const c=buildingCenter(G.keep0); Game.cam.x=c.x; Game.cam.y=c.y-40; Game.cam.zoom=2;   // стартуем крупнее
  bakeGround();
  Game.running=true;
  refreshUI();
}

/* ---------- игровой цикл ---------- */
let simAccum=0;
const TICK=1/30;      // 30 тик/сек симуляция
// скорость игры 1..10: 5 = как есть (×1), 1 = ×0.2, 10 = ×5; остальные — линейно
function speedFactor(){
  const s=clamp(Game.speed|0,1,10);
  return s<=5 ? 0.2+(s-1)*(0.8/4) : 1+(s-5)*(4/5);
}
function speedLabel(s){
  const f=speedFactor();
  const word = s===5?'обычный':(f<1?'в '+Math.round(1/f*10)/10+'× медленнее':(f>=2?'в '+Math.round(f*10)/10+'× быстрее':'чуть быстрее'));
  return s+' · '+word;
}
function setGameSpeed(v){
  Game.speed=clamp(v|0,1,10);
  Settings.set('speed',Game.speed);
  syncSpeedUI();
}
function syncSpeedUI(){
  for(const [sl,lb] of [['speedSlider','speedVal'],['pauseSpeedSlider','pauseSpeedVal']]){
    const e=document.getElementById(sl), l=document.getElementById(lb);
    if(e) e.value=Game.speed;
    if(l) l.textContent=speedLabel(Game.speed);
  }
}
function frame(ts){
  requestAnimationFrame(frame);
  if(!Game.lastFrame) Game.lastFrame=ts;
  let dt=(ts-Game.lastFrame)/1000; Game.lastFrame=ts;
  if(dt>0.1) dt=0.1;
  if(Game.running && !Game.paused && G && !G.over){
    handleKeys(dt);
    simAccum+=dt*speedFactor();   // скорость ползунок: больше тиков в секунду реального времени
    let guard=0;
    while(simAccum>=TICK && guard++<40){ simTick(TICK); simAccum-=TICK; }
    missionTick(dt*speedFactor());   // сценарные события/цели — игровым темпом
    if(Game.surv) survivalTick(dt*speedFactor());   // режим «Выживание» — круги боёв
    if(G.over) onGameOver();
  }
  // после конца матча simTick стоит — анимация падения Донжона доигрывается сырым dt
  if(G && G.over && !Game.paused) dyingTick(dt);
  if(G) render();
  if(G && Game.running){
    groupPrune();   // отряды управления: выкинуть id погибших/гарнизонных
    Game._uiAcc=(Game._uiAcc||0)+dt;
    if(Game._uiAcc>0.25){ Game._uiAcc=0; refreshUI(); }
  }
}

/* ---------- камера / клавиши ---------- */
function handleKeys(dt){
  const s=680*dt/Game.cam.zoom;
  if(Game.keys.w||Game.keys.arrowup) Game.cam.y-=s;
  if(Game.keys.s||Game.keys.arrowdown) Game.cam.y+=s;
  if(Game.keys.a||Game.keys.arrowleft) Game.cam.x-=s;
  if(Game.keys.d||Game.keys.arrowright) Game.cam.x+=s;
  // границы камеры под размер карты: ромб MAP×MAP тянется x∈[-MAP*TW/2, MAP*TW/2], y∈[0, MAP*TW]
  const cxm=MAP*TW/2+300, cym=MAP*TH+300;
  Game.cam.x=clamp(Game.cam.x,-cxm,cxm); Game.cam.y=clamp(Game.cam.y,-300,cym);
}

/* ---------- конец матча ---------- */
/* ---------- рекорды (localStorage, ТЗ-17) ---------- */
/* Быстрая победа — по сложности (лечь с «лёгким» и сравнить честнее);
   «без потерь» — самый быстрый выигрыш с 0 потерь; «волны» — сколько осадных
   волн бота дожил матч. Обновляются только валидным финалом (победа/поражение). */
const Records = {
  data:{ fastWin:{easy:null,normal:null,hard:null}, flawless:null, waves:0, holdHard:null, ach:{}, survival:{score:0,rounds:0} },
  load(){ try{ const raw=localStorage.getItem('castle.records'); if(raw){ const d=JSON.parse(raw);
      Object.assign(this.data,d); this.data.fastWin=Object.assign({easy:null,normal:null,hard:null},d.fastWin); } }catch(e){} },
  save(){ try{ localStorage.setItem('castle.records', JSON.stringify(this.data)); }catch(e){} },
};
/* Рекорд вызова (миссия с flag record): лучшее время прохождения. Победа,
   пришедшая от ВСЕХ целей миссии, пишет его; поражение показывает лучший. */
function recordMissionTime(M, completed){
  const out=[]; const R=Records.data;
  if(!M||!(M.key in R)) return out;
  if(completed){   // цель миссии выполнена (а не «просто снесли донжон»)
    const cur=R[M.key];
    if(cur==null || G.time<cur){ R[M.key]=Math.floor(G.time);
      out.push({label:'🏆 Вызов пройден за '+fmtTime(G.time)+' — новый рекорд!', isNew:true}); }
    else out.push({label:'🏆 Пройдено за '+fmtTime(G.time)+' · рекорд '+fmtTime(cur), isNew:false});
  } else if(G.winner!==0 && R[M.key]!=null){   // поражение — напоминаем лучший результат
    out.push({label:'🏆 Рекорд вызова: '+fmtTime(R[M.key]), isNew:false});
  } else if(G.winner===0){   // донжон снесли раньше, чем отбили все волны
    out.push({label:'🏆 Донжон пал — но все волны не отбиты, рекорд не засчитан', isNew:false});
  }
  Records.save();
  return out;
}
/* Достижения (Ф-8): однократные «медали» за конкретные подвиги — не рекорды
   (время/число), а факт. Проверяются на финале матча; новые пишутся в
   Records.data.ach (однажды полученное остаётся навсегда). Условия — только по
   честно собранной статистике G.stats/G._minorT, симметрично обеим сторонам
   проверяется лишь то, что сделал ИГРОК (pid=0). */
const ACHIEVEMENTS = [
  {id:'dragonslay', icon:'🐉', name:'Убийца дракона',
   test:s=>(s.dragons||0)>=1,
   hint:'Сбить хотя бы одного налётчика-дракона'},
  {id:'underdog', icon:'⚖️', name:'Крепкий орешек',
   test:()=>(G._minorT||0)>=600,
   hint:'Простоять 10 минут, имея армию меньше вражеской'},
  {id:'stonewall', icon:'🧱', name:'Каменная стена',
   test:s=>(s.wallsBuilt||0)>=20,
   hint:'Возвести 20 секций стены за матч'},
  {id:'notowers', icon:'🏹', name:'Без единой башни',
   test:(s,win)=>win&&(s.towers||0)===0,
   hint:'Победить, не построив ни одной башни'},
  {id:'settler', icon:'🏗', name:'Градометатель',
   test:s=>(s.built||0)>=25,
   hint:'Построить 25 зданий за матч'},
  {id:'nightwatch', icon:'🌙', name:'Ночная смена',
   test:()=>(G._nightWaves||0)>=1,
   hint:'Отбить волну, начатую противником в темноте'},
];
function checkAchievements(win){
  const out=[]; const R=Records.data;
  if(!R.ach) R.ach={};
  const s=G.stats[0];
  for(const a of ACHIEVEMENTS){
    let ok=false; try{ ok=a.test(s,win); }catch(e){}
    if(!ok) continue;
    // «in», а не проверка истинности: матч мог финишировать на 0-й секунде,
    // и 0 — валидная отметка, которую falsy-проверка посчитала бы «нет»
    if(!(a.id in R.ach)){ R.ach[a.id]=Math.floor(G.time); out.push({label:`${a.icon} ${a.name} — новое достижение!`, isNew:true}); }
  }
  return out;
}
// возвращает списокAchievements {label, isNew} для экрана конца
function recordResults(win, s){
  const out=[]; const R=Records.data;
  const DNAME={easy:'лёгк.',normal:'норм.',hard:'сл.'};
  if(win){
    const diff=(Game.difficulty in R.fastWin) ? Game.difficulty : 'normal';
    const cur=R.fastWin[diff];
    if(cur==null || G.time<cur){ R.fastWin[diff]=Math.floor(G.time); out.push({label:'⚡ Самая быстрая победа ('+DNAME[diff]+'): '+fmtTime(G.time), isNew:true}); }
    else out.push({label:'🏅 Быстрая победа ('+DNAME[diff]+'): '+fmtTime(cur), isNew:false});
    if(s.lost===0){
      const f=R.flawless;
      if(f==null || G.time<f.t){ R.flawless={t:Math.floor(G.time), diff}; out.push({label:'🛡 Победа без потерь! Новый рекорд: '+fmtTime(G.time), isNew:true}); }
      else out.push({label:'🛡 Без потерь (рекорд: '+fmtTime(f.t)+')', isNew:false});
    }
  }
  const w=G.siege?G.siege.wave:0;
  if(w>R.waves){ R.waves=w; out.push({label:'🌊 Волн пережито: '+w+' — новый рекорд!', isNew:true}); }
  else if(R.waves>0) out.push({label:'🌊 Рекорд волн: '+R.waves, isNew:false});
  Records.save();
  return out;
}
/* График матча (финальный экран): сверху — суммарные ресурсы (сплошные),
   снизу — размер армий (пунктир). Цвета совпадают с легендой в style.css. */
function drawEndGraph(){
  const cv=document.getElementById('endGraph'), lg=document.getElementById('endGraphLegend');
  const h=G.hist||[];
  if(h.length<2){ cv.hidden=true; lg.hidden=true; return; }
  cv.hidden=false; lg.hidden=false;
  const x=cv.getContext('2d');
  const W=cv.width, H=cv.height, padL=8, padR=8, padT=6, gap=14;
  const hE=H*0.52-gap, hA=H*0.48-padT-gap;   // полосы: экономика / армии
  const yE=padT, yA=padT+hE+gap;
  x.clearRect(0,0,W,H);
  const t0=h[0].t, t1=Math.max(h[h.length-1].t,1), tspan=Math.max(t1-t0,1);
  const px=i=>padL+(h[i].t-t0)/tspan*(W-padL-padR);
  const line=(vals,maxV,y0,hh,color,dash)=>{
    if(maxV<=0) return;
    x.strokeStyle=color; x.lineWidth=2; x.setLineDash(dash||[]);
    x.beginPath();
    for(let i=0;i<h.length;i++){ const yy=y0+hh-(vals[i]/maxV)*hh; i?x.lineTo(px(i),yy):x.moveTo(px(i),yy); }
    x.stroke(); x.setLineDash([]);
  };
  const maxE=Math.max(1,...h.map(p=>Math.max(p.e0,p.e1)));
  const maxA=Math.max(1,...h.map(p=>Math.max(p.a0,p.a1)));
  // сетка: середина каждой полосы + вертикали раз в минуту
  x.strokeStyle='rgba(255,225,180,.14)'; x.lineWidth=1;
  for(const [yy0,hh] of [[yE,hE],[yA,hA]]){ x.beginPath(); x.moveTo(padL,yy0+hh); x.lineTo(W-padR,yy0+hh); x.stroke(); }
  x.font='10px sans-serif'; x.fillStyle='rgba(240,226,192,.55)'; x.textAlign='center';
  for(let tt=60;tt<=t1;tt+=60){ const xx=padL+(tt-t0)/tspan*(W-padL-padR); if(xx<W-padR-12){
    x.strokeStyle='rgba(255,225,180,.10)'; x.beginPath(); x.moveTo(xx,yE); x.lineTo(xx,yA+hA); x.stroke();
    x.fillText(Math.round(tt/60)+'м',xx,H-2); } }
  line(h.map(p=>p.e0),maxE,yE,hE,'#6fd06f');
  line(h.map(p=>p.e1),maxE,yE,hE,'#e06a5a');
  line(h.map(p=>p.a0),maxA,yA,hA,'#7ab6ff',[5,4]);
  line(h.map(p=>p.a1),maxA,yA,hA,'#ffb45a',[5,4]);
  x.fillStyle='rgba(240,226,192,.5)'; x.textAlign='left';
  x.fillText('экономика',padL+2,yE+9); x.fillText('армии',padL+2,yA+9);
}

function onGameOver(){
  Game.running=false;
  Game.sound && Game.sound.stopMusic(1.2);
  const win=G.winner===0;
  document.getElementById('endTitle').textContent=win?'ПОБЕДА':'ПОРАЖЕНИЕ';
  document.getElementById('endTitle').style.color=win?'#8be08b':'#ff7a6b';
  const s=G.stats[0];
  // «Дюэль ботов»: своя сводка — кто победил и чем; общие рекорды не трогаем
  if(G.duelMode){
    const M=G.brains.find(b=>b.me===G.winner), L=G.brains.find(b=>b.me!==G.winner);
    const nm=pid=>pid===0?'СИНЯЯ':'КРАСНАЯ';
    const pn=b=>BOT_PERSONAS[b.persona]?BOT_PERSONAS[b.persona].name:'?';
    document.getElementById('endTitle').textContent=nm(G.winner)+' ПОБЕДИЛА';
    document.getElementById('endStats').innerHTML=
      `«${pn(M)}» обыграла «${pn(L)}» за <b>${fmtTime(G.time)}</b><br>`+
      `Синяя: убито <b>${G.stats[0].killed}</b>, потери <b>${G.stats[0].lost}</b><br>`+
      `Красная: убито <b>${G.stats[1].killed}</b>, потери <b>${G.stats[1].lost}</b>`;
    drawEndGraph();
    document.getElementById('endScreen').classList.remove('hidden');
    return;
  }
  // «Выживание»: своя сводка (круги/очки/рекорд) — общие рекорды матча не трогаем
  if(Game.surv){
    const S=Game.surv;
    const prev=Records.data.survival||{score:0,rounds:0};   // прежний рекорд — до записи нового
    const isBest=S.score>prev.score;
    if(isBest) Records.data.survival={score:S.score, rounds:S.round};
    document.getElementById('endTitle').textContent='КРЕПОСТЬ ПАЛА';
    document.getElementById('endStats').innerHTML=
      `Отбито кругов: <b>${S.round}</b><br>`+
      `Очки: <b>${S.score}</b>`+(isBest?' <span style="color:#ffd77a">— новый рекорд!</span>':'')+'<br>'+
      `Уничтожено врагов: <b>${s.killed}</b> · потери: <b>${s.lost}</b>`+
      `<div style="margin-top:10px;border-top:1px solid rgba(255,215,122,.35);padding-top:8px">Рекорд: <b>${isBest?S.score:prev.score}</b> очк. (${isBest?S.round:prev.rounds} круг.)</div>`;
    Records.save();
    if(isBest && Game.sound) Game.sound.fanfare();
    drawEndGraph();
    document.getElementById('endScreen').classList.remove('hidden');
    return;
  }
  // учебные миссии не идут в общие рекорды матча (обесценили бы «быструю
  // победу»); миссии с флагом record пишут собственный рекорд прохождения
  let achList = Game.mission
    ? (MISSIONS[Game.mission.key]&&MISSIONS[Game.mission.key].record ? recordMissionTime(Game.mission, Game.mission.over) : [])
    : recordResults(win, s);
  // Достижения (Ф-8) проверяются в любом финале (подвиг есть подвиг) — новые
  // добавляются к списку на экран; Records.save() фиксирует их навсегда.
  const newAch = checkAchievements(win);
  if(newAch.length){ achList = achList.concat(newAch); Records.save(); }
  const gotNew = newAch.some(a=>a.isNew) || achList.some(a=>a.isNew);
  if(gotNew && Game.sound) Game.sound.fanfare();   // Ф-9: фанфары нового рекорда/медали
  const ach = achList.map(a=>`<div style="${a.isNew?'color:#ffd77a':'color:#b8ad92'}">${a.label}</div>`).join('');
  document.getElementById('endStats').innerHTML=
    `Время матча: <b>${fmtTime(G.time)}</b><br>`+
    `Построено зданий: <b>${s.built}</b><br>`+
    `Уничтожено врагов: <b>${s.killed}</b><br>`+
    `Потери: <b>${s.lost}</b><br>`+
    `Армия на конец: <b>${armyCount(0)}</b> против <b>${armyCount(1)}</b>`+
    (ach?`<div style="margin-top:10px;border-top:1px solid rgba(255,215,122,.35);padding-top:8px">${ach}</div>`:'');
  drawEndGraph();
  document.getElementById('endScreen').classList.remove('hidden');
}
function fmtTime(t){ t=Math.floor(t); return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0'); }

/* ---------- пауза (Esc) ---------- */
function togglePause(force){
  const want = force!==undefined ? force : !Game.paused;
  Game.paused = want;
  const el=document.getElementById('pauseScreen');
  if(want){
    Game.sound && Game.sound.stopMusic(0.4);   // на паузе музыка глохнет
    const p=G.players[0], el0=el;
    document.getElementById('pauseStats').innerHTML=
      `В бою: <b>${fmtTime(G.time)}</b> · Карта: <b>${Game.mapSize==='big'?'большая':Game.mapSize==='small'?'маленькая':'средняя'}</b><br>`+
      `🪵 <b>${Math.floor(p.res.w)}</b> · 🪨 <b>${Math.floor(p.res.s)}</b> · ⛏ <b>${Math.floor(p.res.i)}</b> · 🍞 <b>${Math.floor(p.res.f)}</b><br>`+
      `Армия: <b>${armyCount(0)}</b> · Уничтожено врагов: <b>${G.stats[0].killed}</b>`;
    const pv=document.getElementById('pauseVer'); if(pv) pv.textContent='Цитадель · сборка '+gameVersion();
    el0.classList.remove('hidden');
  } else { el.classList.add('hidden'); Game.sound && Game.sound.startMusic(); }   // сняли паузу — дрон возвращается
}

/* Попытка поставить здание + подсказка, если отказ именно из-за отсутствия
   рабочего рядом (место при этом свободно и рельеф подходит). */
function tryPlaceHint(pid,type,tx,ty){
  if(G.duelMode) return null;   // наблюдатель дюэли не строит (UI-путь постройки)
  const b=tryPlace(pid,type,tx,ty);
  if(!b && placeTerrainOk(type,tx,ty) && !peasantNearSite(pid,tx,ty,BUILD[type].fp)){
    const p=tileToPx(tx,ty);
    floaty(p.x,p.y-40,'Нужен крестьянин рядом (≤5)','#ff9b9b');
  }
  return b;
}

/* ---------- мышь ---------- */
function initInput(){
  const cv=document.getElementById('world');

  cv.addEventListener('contextmenu', e=>e.preventDefault());

  cv.addEventListener('mousedown', e=>{
    if(!Game.running) return;
    Game.sound && Game.sound.resume();
    if(e.button===1){ // СРЕДНЯЯ кнопка — панорамирование карты (перетаскиванием)
      e.preventDefault();
      Game.mPan={sx:e.clientX, sy:e.clientY, cx:Game.cam.x, cy:Game.cam.y};
      return;
    }
    if(e.button===0){ // ЛКМ
      const r=cv.getBoundingClientRect(); const mx=e.clientX-r.left, my=e.clientY-r.top;
      if(Game.pendingCmd==='patrol'){ doPatrol(mx,my); return; }
      if(Game.buildMode){
        const t=screenToTile(mx,my);
        const b=tryPlaceHint(0,Game.buildMode,t.tx,t.ty);
        // Shift — остаться в режиме (ставить много подряд); без него — один клик = одна постройка
        if(!e.shiftKey) Game.buildMode=null;
        refreshUI();
        return;
      }
      Game.drag={x0:mx,y0:my,x1:mx,y1:my, added:e.shiftKey};
    }
  });
  cv.addEventListener('mousemove', e=>{
    if(!G) return;
    if(Game.mPan){   // тянем карту средней кнопкой: мир движется за курсором
      Game.cam.x=Game.mPan.cx-(e.clientX-Game.mPan.sx)/Game.cam.zoom;
      Game.cam.y=Game.mPan.cy-(e.clientY-Game.mPan.sy)/Game.cam.zoom;
      const cxm=MAP*TW/2+300, cym=MAP*TH+300;
      Game.cam.x=clamp(Game.cam.x,-cxm,cxm); Game.cam.y=clamp(Game.cam.y,-300,cym);
      return;
    }
    const r=cv.getBoundingClientRect(); const mx=e.clientX-r.left, my=e.clientY-r.top;
    const t=screenToTile(mx,my);
    Game.hoverTile=(t.tx>=0&&t.ty>=0&&t.tx<MAP&&t.ty<MAP)?{tx:t.tx,ty:t.ty}:null;
    if(Game.drag){ Game.drag.x1=mx; Game.drag.y1=my; }
  });
  window.addEventListener('mouseup', e=>{
    if(e.button===1){ Game.mPan=null; return; }
    if(e.button!==0) return;
    if(Game.drag){
      const d=Game.drag; Game.drag=null;
      const r=cv.getBoundingClientRect(); const mx=e.clientX-r.left, my=e.clientY-r.top;
      const n0=Game.sel.length;
      if(Math.abs(d.x1-d.x0)<6 && Math.abs(d.y1-d.y0)<6) pickSingle(mx,my,d.added);
      else boxSelect(d, e.shiftKey, e.altKey);
      // отклик на выделение: тихий «пик», когда список реально изменился
      if(Game.sound && Game.sel.length && (Game.sel.length!==n0 || !d.added)) Game.sound.select();
      refreshUI();
    }
  });

  // двойной клик по своему юниту — выделить всех юнитов этого типа
  // (сначала на экране; если других на экране нет — по всей армии)
  cv.addEventListener('dblclick', e=>{
    if(!Game.running || e.button!==0 || (G&&G.duelMode)) return;   // дюэль: наблюдатель не выделяет
    const r=cv.getBoundingClientRect(); const mx=e.clientX-r.left, my=e.clientY-r.top;
    const w=screenToWorld(mx,my);
    let hit=null,bd=1e18;
    for(const u of G.units){ if(u.owner!==0||u.garrisonB) continue;
      const d=dist2(u.x,u.y-14,w.x,w.y); if(d<900&&d<bd){bd=d;hit=u;} }
    if(!hit) return;
    const same=type=>u.owner===0&&u.type===hit.type&&!u.garrisonB;
    const hw=window.innerWidth/2/Game.cam.zoom, hh=window.innerHeight/2/Game.cam.zoom;
    let list=G.units.filter(u=>same(u)&&Math.abs(u.x-w.x)<=hw&&Math.abs(u.y-14-w.y)<=hh);
    if(list.length<2) list=G.units.filter(same);
    if(list.length){ Game.sel=list.map(u=>u.id); if(Game.sound) Game.sound.select(); refreshUI(); }
  });

  cv.addEventListener('wheel', e=>{
    e.preventDefault();
    const f=e.deltaY<0?1.1:0.9;
    Game.cam.zoom=clamp(Game.cam.zoom*f,0.55,2.2);
  }, {passive:false});

  // ПКМ — приказ
  cv.addEventListener('mousedown', e=>{
    if(!Game.running) return;
    if(e.button===2){
      e.preventDefault();
      issueCommand(e);
    }
  });

  // --- тач (сенсор): тап=выделение, рамка=выделение, долгое нажатие=приказ,
  //     два пальца=панорама+пинч-зум. Desktop-мышь не затрагивается: preventDefault
  //     на touchstart глушит синтетические mouse-события, поэтому доводим жесты сами.
  let tMode=null, tStart=null, tTimer=0, pinch=null;
  const TAP_MS=430, TAP_SLOP=10;
  const tPos=ev=>{ const r=cv.getBoundingClientRect(), t=ev.touches[0]||ev.changedTouches[0]; return {x:t.clientX-r.left, y:t.clientY-r.top, cx:t.clientX, cy:t.clientY}; };
  const tDist=ev=>{ const [a,b]=[ev.touches[0],ev.touches[1]]; return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY); };
  const tMid=ev=>{ const r=cv.getBoundingClientRect(),[a,b]=[ev.touches[0],ev.touches[1]]; return {x:(a.clientX+b.clientX)/2-r.left,y:(a.clientY+b.clientY)/2-r.top}; };
  const tClear=()=>{ tMode=null; tStart=null; pinch=null; clearTimeout(tTimer); };
  // приказ «как ПКМ» в точке экрана (buildMode/patrol/attack/move — вся логика в issueCommand)
  const tCommand=(x,y)=>{ issueCommand({clientX:x,clientY:y,shiftKey:false,preventDefault(){}}); };
  cv.addEventListener('touchstart', e=>{
    if(!Game.running) return;
    e.preventDefault();
    Game.sound && Game.sound.resume();
    if(e.touches.length===2){
      clearTimeout(tTimer); tMode='pinch';
      pinch={d:tDist(e), zoom:Game.cam.zoom};
      const m=tMid(e); const w=screenToWorld(m.x,m.y); pinch.wx=w.x; pinch.wy=w.y;
      return;
    }
    const p=tPos(e); tMode='pending'; tStart=p;
    tTimer=setTimeout(()=>{           // долгое нажатие = правый клик (приказ)
      if(tMode!=='pending') return;
      tCommand(p.cx,p.cy); tMode='consumed';
    }, TAP_MS);
  }, {passive:false});
  cv.addEventListener('touchmove', e=>{
    if(!Game.running) return;
    e.preventDefault();
    if(tMode==='pinch' && e.touches.length===2){
      Game.cam.zoom=clamp(pinch.zoom*(tDist(e)/pinch.d),0.55,2.2);
      const m=tMid(e); const w=screenToWorld(m.x,m.y);   // центр щипка держим на месте
      Game.cam.x-= (w.x-pinch.wx); Game.cam.y-= (w.y-pinch.wy);
      const cxm=MAP*TW/2+300, cym=MAP*TH+300;
      Game.cam.x=clamp(Game.cam.x,-cxm,cxm); Game.cam.y=clamp(Game.cam.y,-300,cym);
      return;
    }
    if(tMode!=='pending') return;
    const p=tPos(e);
    if(Math.hypot(p.x-tStart.x,p.y-tStart.y)<=TAP_SLOP) return;   // ещё в пределах тапа
    clearTimeout(tTimer);
    tMode='box';                                                  // начали вести рамку
    Game.drag={x0:tStart.x,y0:tStart.y,x1:p.x,y1:p.y, added:false};
  }, {passive:false});
  const tEnd=e=>{
    if(!Game.running){ tClear(); return; }
    clearTimeout(tTimer);
    if(tMode==='box' && Game.drag){
      const d=Game.drag; Game.drag=null;
      boxSelect(d, false, false);
      if(Game.sound && Game.sel.length) Game.sound.select();
      refreshUI();
    } else if(tMode==='pending' && tStart){      // короткий тап = левый клик
      const p=tStart;
      if(Game.pendingCmd==='patrol'){ doPatrol(p.x,p.y); }
      else if(Game.buildMode){
        const t=screenToTile(p.x,p.y); tryPlaceHint(0,Game.buildMode,t.tx,t.ty); refreshUI();
      } else { pickSingle(p.x,p.y,false); if(Game.sound&&Game.sel.length) Game.sound.select(); refreshUI(); }
    }
    tClear();
  };
  cv.addEventListener('touchend', tEnd, {passive:false});
  cv.addEventListener('touchcancel', e=>{ tClear(); }, {passive:false});

  // мини-карта
  const mm=document.getElementById('minimap');
  let mmDrag=false;
  const mmJump=ev=>{
    const r=mm.getBoundingClientRect();
    const tx=(ev.clientX-r.left)/r.width*MAP, ty=(ev.clientY-r.top)/r.height*MAP;
    const w=tileToPx(tx,ty);
    Game.cam.x=w.x; Game.cam.y=w.y+TH/2;
  };
  mm.addEventListener('mousedown', e=>{ mmDrag=true; mmJump(e); });
  window.addEventListener('mousemove', e=>{ if(mmDrag) mmJump(e); });
  window.addEventListener('mouseup', ()=>mmDrag=false);
  // мини-карта на сенсоре: тап/свайп — двигать камеру
  mm.addEventListener('touchstart', e=>{ e.preventDefault(); mmJump(e.touches[0]); }, {passive:false});
  mm.addEventListener('touchmove',  e=>{ e.preventDefault(); mmJump(e.touches[0]); }, {passive:false});

  // клавиатура
  window.addEventListener('keydown', e=>{
    const k=e.key.toLowerCase();
    if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){ Game.keys[k]=true; e.preventDefault(); }
    if(k==='escape'){
      if(Game.running){ togglePause(); return; }   // Esc в бою — окно настроек + пауза
      Game.buildMode=null; Game.pendingCmd=null; refreshUI();
    }
    if(k==='f' && !Game.paused && Game.activeTab==='econ' && !(G&&G.duelMode)){ Game.buildMode=(Game.buildMode==='farm'?null:'farm'); refreshUI(); }
    // R — поворот стены/ворот на 90° (в режиме установки — призрак, иначе — выбранную стену)
    if(k==='r' && !Game.paused){
      if(Game.buildMode==='wall'||Game.buildMode==='gate'){ Game.wallRot^=1; if(Game.sound)Game.sound.click(); }
      else { for(const id of Game.sel){ const bb=G.buildingsById[id]; if(bb&&BUILD[bb.type]&&BUILD[bb.type].img2) bb.rot^=1; } }
    }
    if(Game.running && !Game.paused){
      // отряды управления: Ctrl+1..9 — записать выделенных; 1..9 — вызвать
      // (двойное нажатие — навести камеру). Браузеру цифры с Ctrl не отдаём.
      if(k>='1' && k<='9'){
        e.preventDefault();
        if(e.ctrlKey) groupAssign(k);
        // Alt+1..4 — по-прежнему «выделить всех этого типа» (прежние хоткеи)
        else if(e.altKey){ const t=['peasant','spearman','archer','swordsman'][+k-1]; if(t) trySelByType(t); }
        else groupRecall(k);
      }
    }
  });
  window.addEventListener('keyup', e=>{ Game.keys[e.key.toLowerCase()]=false; });
}

function pickSingle(mx,my,add){
  if(G.duelMode) return;   // наблюдатель дюэли не выделяет (иначе мог бы вербовать через selInfo)
  const w=screenToWorld(mx,my);
  Game.infoTile=null;
  // приоритет юниту ближнего к курсору, иначе здание
  let best=null,bd=1e18;
  for(const u of G.units){ if(u.garrisonB) continue; const d=dist2(u.x,u.y-14,w.x,w.y); if(d<900&&d<bd){bd=d;best=u;} }
  if(best && best.owner===0){ Game.sel=add?dedupe(Game.sel.concat([best.id])):[best.id]; return; }
  const t=screenToTile(mx,my);
  if(t.tx>=0&&t.ty>=0&&t.tx<MAP&&t.ty<MAP){
    const bid=G.buildingAt[t.ty*MAP+t.tx];
    if(bid && G.buildingsById[bid] && G.buildingsById[bid].owner===0){ Game.sel=add?dedupe(Game.sel.concat([bid])):[bid]; return; }
    // клик по тайлу ресурса: выделенные крестьяне идут на постоянную добычу,
    // иначе — показать остаток «жизни»
    const tt=G.map[t.ty*MAP+t.tx];
    if(tt===TERRAIN.FOREST||tt===TERRAIN.ROCK||tt===TERRAIN.IRON){
      Game.infoTile={tx:t.tx, ty:t.ty};   // остаток ресурса показываем всегда при клике
      const selU=Game.sel.map(id=>G.unitsById[id]).filter(u=>u&&u.type==='peasant');
      if(selU.length && G.deposit[t.ty*MAP+t.tx]>0 && issueGather(selU,t.tx,t.ty)){
        worldMarker('move', tileToPx(t.tx,t.ty).x, tileToPx(t.tx,t.ty).y+TH/2);
      }
      if(Game.sound) Game.sound.click();
      if(!selU.length && !add) Game.sel=[];
      return;
    }
  }
  if(!add) Game.sel=[];
}
function boxSelect(d,add,alt){
  if(G.duelMode) return;   // наблюдатель дюэли не выделяет рамкой
  const a=screenToTile(Math.min(d.x0,d.x1),Math.min(d.y0,d.y1));
  const b=screenToTile(Math.max(d.x0,d.x1),Math.max(d.y0,d.y1));
  const sel=add?Game.sel.slice():[];
  const w0=screenToWorld(Math.min(d.x0,d.x1),Math.min(d.y0,d.y1));
  const w1=screenToWorld(Math.max(d.x0,d.x1),Math.max(d.y0,d.y1));
  // в рамку попадают юниты своего владельца; военные — приоритет (RTS-классика):
  // крестьяне не «размывают» боевое выделение. Alt+рамка — брать всех подряд.
  const mil=[], civ=[];
  for(const u of G.units){
    if(u.owner!==0||u.garrisonB) continue;
    if(u.x>=w0.x&&u.x<=w1.x&&u.y>=w0.y-40&&u.y<=w1.y+10){ (u.type==='peasant'?civ:mil).push(u.id); }
  }
  const any=mil.length||civ.length;
  if(alt) sel.push(...mil,...civ);
  else if(mil.length) sel.push(...mil);   // только армия
  else if(civ.length) sel.push(...civ);   // рамка легла на мирных — берём их
  if(!any){ // здания
    const tx0=Math.min(a.tx,b.tx),tx1=Math.max(a.tx,b.tx),ty0=Math.min(a.ty,b.ty),ty1=Math.max(a.ty,b.ty);
    for(const bb of G.buildings){ if(bb.owner!==0)continue; if(bb.tx>=tx0&&bb.tx<=tx1&&bb.ty>=ty0&&bb.ty<=ty1) sel.push(bb.id); }
  }
  Game.sel=dedupe(sel);
}
const dedupe=arr=>Array.from(new Set(arr));
function trySelByType(t){ if(G.duelMode) return; Game.sel=G.units.filter(u=>u.owner===0&&u.type===t).map(u=>u.id); refreshUI(); }
function trySelAll(t){ trySelByType(t); }

/* ---------- отряды управления (Ctrl+1..9 записать, 1..9 вызвать) ---------- */
/* Храним id юнитов; мертвые/гарнизонные отсеиваются при вызове. Повторное
   Ctrl+цифра по пустому выделению — снять отряд. Двойное нажатие цифры —
   камера на отряд (RTS-классика). */
function groupAssign(key){
  if(!G) return;
  // записываем только своих негарнизонных юнитов из текущего выделения
  const ids=Game.sel.map(id=>G.unitsById[id])
                   .filter(u=>u&&u.owner===0&&!u.garrisonB)
                   .map(u=>u.id);
  if(!ids.length){ delete Game.groups[key]; if(Game.sound) Game.sound.click(); refreshUI(); return; }
  Game.groups[key]=ids;
  if(Game.sound) Game.sound.select();
  refreshUI();
}
function groupRecall(key){
  if(!G) return;
  const ids=Game.groups[key];
  const now=performance.now();
  const dbl=Game.lastGroup && Game.lastGroup.key===key && now-Game.lastGroup.t<350;
  Game.lastGroup={key, t:now};
  if(!ids || !ids.length){ if(Game.sound) Game.sound.deny(); refreshUI(); return; }
  const live=ids.map(id=>G.unitsById[id]).filter(u=>u&&u.owner===0&&!u.garrisonB&&u.hp>0);
  if(!live.length){ delete Game.groups[key]; if(Game.sound) Game.sound.deny(); refreshUI(); return; }
  Game.sel=live.map(u=>u.id);
  if(dbl){   // центрируем камеру на середину отряда
    let cx=0,cy=0; for(const u of live){cx+=u.x;cy+=u.y;} cx/=live.length; cy/=live.length;
    Game.cam.x=cx; Game.cam.y=cy;
  }
  if(Game.sound) Game.sound.select();
  refreshUI();
}
/* висячие id мёртвых юнитов чистим раз в кадр в main loop (дёшево) */
function groupPrune(){
  if(!G) return;
  for(const key in Game.groups){
    const ids=Game.groups[key].filter(id=>{ const u=G.unitsById[id]; return u&&u.owner===0&&!u.garrisonB&&u.hp>0; });
    if(ids.length) Game.groups[key]=ids; else delete Game.groups[key];
  }
}

function issueCommand(e){
  if(G.duelMode) return;   // наблюдатель дюэли приказы не отдаёт
  const selObjs=Game.sel.map(id=>G.buildingsById[id]||G.unitsById[id]).filter(Boolean);
  if(!selObjs.length) return;
  const r=document.getElementById('world').getBoundingClientRect();
  const mx=e.clientX-r.left, my=e.clientY-r.top;
  const t=screenToTile(mx,my);
  // цель под курсором?
  const w=screenToWorld(mx,my);
  let enemy=null,bd=1e18;
  for(const u of G.units){ if(u.owner===0)continue; const d=dist2(u.x,u.y-14,w.x,w.y); if(d<1100&&d<bd){bd=d;enemy=u;} }
  if(!enemy){ if(t.tx>=0&&t.ty>=0&&t.tx<MAP&&t.ty<MAP){ const bid=G.buildingAt[t.ty*MAP+t.tx]; const bb=G.buildingsById[bid]; if(bb&&bb.owner!==0) enemy=bb; } }

  const units=selObjs.filter(o=>o.fp===undefined);
  // ПКМ лучниками по СВОЕЙ башне — посадить в гарнизон
  if(!enemy && units.length && t.tx>=0&&t.ty>=0&&t.tx<MAP&&t.ty<MAP){
    const tb=G.buildingsById[G.buildingAt[t.ty*MAP+t.tx]];
    if(tb && tb.owner===0 && tb.type==='tower' && tb.built && units.some(u=>u.type==='archer')){
      if(issueGarrison(units.filter(u=>u.type==='archer'), tb)){
        worldMarker('move', buildingCenter(tb).x, buildingCenter(tb).y);
        if(Game.sound) Game.sound.click();
        refreshUI(); return;
      }
    }
  }
  if(enemy){
    // атаковать — короткий «боевой» отклик вместо универсального клика
    issueAttackUnits(units, enemy);
    worldMarker('attack', entCenter(enemy).x, entCenter(enemy).y);
    if(Game.sound) Game.sound.ackAttack();
    refreshUI(); return;
  }
  // ПКМ крестьянами по СВОЕМУ повреждённому зданию — починить (после починки вернутся к работе)
  if(!e.shiftKey && t.tx>=0&&t.ty>=0&&t.tx<MAP&&t.ty<MAP){
    const ownB=G.buildingsById[G.buildingAt[t.ty*MAP+t.tx]];
    const pes=units.filter(u=>u.type==='peasant');
    if(ownB && ownB.built && ownB.hp<ownB.maxHp && pes.length){
      issueRepair(pes, ownB);
      worldMarker('move', buildingCenter(ownB).x, buildingCenter(ownB).y);
      if(Game.sound) Game.sound.click();
      refreshUI(); return;
    }
  }
  // ПКМ по живому тайлу ресурса крестьянами — постоянная добыча
  let gathered=false;
  if(t.tx>=0&&t.ty>=0&&t.tx<MAP&&t.ty<MAP){
    const ti=t.ty*MAP+t.tx;
    const tt=G.map[ti];
    if((tt===TERRAIN.FOREST||tt===TERRAIN.ROCK||tt===TERRAIN.IRON)&&G.deposit[ti]>0&&units.length)
      gathered=issueGather(units,t.tx,t.ty);
  }
  if(!gathered){
    issueMove(units, t.tx, t.ty, e.shiftKey); // Shift+ПКМ = attack-move
    worldMarker('move', tileToPx(t.tx,t.ty).x, tileToPx(t.tx,t.ty).y+TH/2);
    if(Game.sound && units.length) Game.sound.ackMove();
  }
  refreshUI();
}
function doPatrol(mx,my){
  const t=screenToTile(mx,my);
  const units=Game.sel.map(id=>G.unitsById[id]).filter(u=>u&&u.fp===undefined);
  issuePatrol(units, t.tx, t.ty);
  Game.pendingCmd=null;
  worldMarker('move', tileToPx(t.tx,t.ty).x, tileToPx(t.tx,t.ty).y+TH/2);
  refreshUI();
}

/* Версия сборки — берём из кэш-параметра ?v= таблицы стилей: он поднимается при
   каждом изменении, поэтому отображаемая версия всегда совпадает с выложенной.
   Отдельный ручной счётчик не плодит расхождений. */
function gameVersion(){
  try{
    const link=document.querySelector('link[rel="stylesheet"]');
    const m=link && link.href.match(/[?&]v=(\d+)/);
    if(m) return 'v'+m[1];
  }catch(e){}
  return 'dev';
}

/* ---------- привязка #selInfo к высоте нижней панели ----------
   Панель растёт: вкладки «Экономика/Оборона» — 2 ряда кнопок, контекстная
   колонка (Кузница/найм у Цитадели) — до 128px. Фиксированный отступ
   подсказку перекрывало — держим --barH по фактической высоте панели. */
function trackBarHeight(){
  const bar=document.getElementById('bottombar');
  // guard на documentElement: в браузере он есть всегда, а headless-моки
  // DOM (tools/rendertest.js) его не определяют — boot() не должен падать
  const de=document.documentElement;
  if(!bar||!de||!de.style) return;
  const set=()=>de.style.setProperty('--barH', bar.offsetHeight+'px');
  if(typeof ResizeObserver!=='undefined'){ new ResizeObserver(set).observe(bar); }
  else { window.addEventListener('resize', set); }
  set();
}

/* ---------- загрузочный экран / старт ---------- */
function boot(){
  // настройки из localStorage — до инициализации контролов, чтобы отразить их в UI
  Settings.load();
  Records.load();   // рекорды/достижения — на экран финала
  Game.sound=makeSound();
  Game.sound.setMuted(!Settings.data.sound);
  initRender();
  initInput();
  trackBarHeight();
  // версия сборки на стартовом экране и в меню паузы (Esc)
  const sv=document.getElementById('startVer'); if(sv) sv.textContent='сборка '+gameVersion();
  // кнопки старта (выбор сохраняется в Settings — следующий запуск стартует с ним)
  document.querySelectorAll('.diffBtn[data-diff]').forEach(b=>b.classList.toggle('sel',b.dataset.diff===Settings.data.difficulty));
  document.querySelectorAll('.diffBtn[data-diff]').forEach(b=>{
    b.onclick=()=>{ document.querySelectorAll('.diffBtn[data-diff]').forEach(x=>x.classList.remove('sel')); b.classList.add('sel'); Game.difficulty=b.dataset.diff; Settings.set('difficulty',b.dataset.diff); };
  });
  Game.difficulty=Settings.data.difficulty;
  // размер карты: маленькая / средняя / большая
  document.querySelectorAll('[data-size]').forEach(b=>b.classList.toggle('sel',b.dataset.size===Settings.data.mapSize));
  document.querySelectorAll('[data-size]').forEach(b=>{
    b.onclick=()=>{ document.querySelectorAll('[data-size]').forEach(x=>x.classList.remove('sel')); b.classList.add('sel'); Game.mapSize=b.dataset.size; Settings.set('mapSize',b.dataset.size); };
  });
  Game.mapSize=Settings.data.mapSize;
  // чекбоксы: река и звук
  const rc=document.getElementById('riverChk'), sc=document.getElementById('soundChk');
  if(rc){ rc.checked=Settings.data.river!==false; rc.onchange=()=>Settings.set('river',rc.checked); }
  if(sc){ sc.checked=Settings.data.sound!==false; sc.onchange=()=>{ Settings.set('sound',sc.checked); Game.sound.setMuted(!sc.checked); if(sc.checked) Game.sound.click(); }; }
  // ползунок скорости: в стартовом меню и в меню паузы (общее значение Game.speed)
  Game.speed=clamp(Settings.data.speed|0||5,1,10);
  for(const id of ['speedSlider','pauseSpeedSlider']){
    const el=document.getElementById(id);
    if(el) el.oninput=()=>{ setGameSpeed(+el.value); };
  }
  syncSpeedUI();
  // Громкость эффектов/музыки (Ф-12): свои шины в makeSound, значение в Settings.
  // Чекбокс «Звук» остаётся общим mute — ползунки задают баланс внутри «включено».
  const V=Object.assign({sfx:80,music:70}, Settings.data.volumes||{});
  Game.sound.setVolumes(V.sfx/100, V.music/100);
  const bindVol=(sl,lbl,key)=>{
    const el=document.getElementById(sl), lb=document.getElementById(lbl);
    if(el){ el.value=V[key]; if(lb) lb.textContent=V[key]+'%';
      el.oninput=()=>{ const v=+el.value; if(lb) lb.textContent=v+'%';
        const nv=Object.assign({sfx:80,music:70}, Settings.data.volumes||{}); nv[key]=v;
        Settings.set('volumes',nv); Game.sound.setVolumes(nv.sfx/100, nv.music/100); }; }
  };
  bindVol('sfxSlider','sfxVal','sfx');
  bindVol('musicSlider','musicVal','music');
  const startBtn=document.getElementById('startBtn');
  startBtn.disabled=true;
  startBtn.onclick=()=>{
    if(startBtn.disabled) return;
    Game.sound && Game.sound.resume();
    Game.sound && Game.sound.startMusic();
    document.getElementById('startScreen').classList.add('hidden');
    Game.paused=false; document.getElementById('pauseScreen').classList.add('hidden');
    newGame(Game.difficulty);
  };
  document.getElementById('restartBtn').onclick=()=>{
    document.getElementById('endScreen').classList.add('hidden');
    Game.paused=false; document.getElementById('pauseScreen').classList.add('hidden');
    missionHide();
    document.getElementById('startScreen').classList.remove('hidden');
  };
  // кнопки учебных миссий на стартовом экране
  document.querySelectorAll('[data-mission]').forEach(b=>{
    b.onclick=()=>{
      if(b.disabled) return;
      Game.sound && Game.sound.resume();
      Game.sound && Game.sound.startMusic();
      document.getElementById('startScreen').classList.add('hidden');
      Game.paused=false; document.getElementById('pauseScreen').classList.add('hidden');
      if(b.dataset.mission==='survival') startSurvival();
      else if(b.dataset.mission==='duel') startDuel();
      else startMission(b.dataset.mission);
    };
  });
  // окно паузы
  document.getElementById('resumeBtn').onclick=()=>{ togglePause(false); };
  document.getElementById('quitBtn').onclick=()=>{
    if(!G) return;
    G.over=true; G.winner=1; Game.paused=false;
    document.getElementById('pauseScreen').classList.add('hidden');
    onGameOver();
  };
  requestAnimationFrame(frame);

  const assetStatus=document.getElementById('assetStatus');
  const retryBtn=document.getElementById('retryAssetsBtn');
  const files=Object.entries(MANIFEST).flatMap(([key,entry])=>
    entry.frames ? entry.frames.map(frame=>frame.file) : [key+'.png']);
  if(!files.length){
    assetStatus.textContent='Не удалось загрузить список графики.';
    retryBtn.hidden=false;
    retryBtn.onclick=()=>window.location.reload();
    console.warn('[FIX] Отсутствует список спрайтов');
    return;
  }
  async function preload(){
    retryBtn.hidden=true;
    const loaded=await loadImages(files,count=>{
      assetStatus.textContent=`Загрузка графики: ${count} из ${files.length}`;
    });
    if(loaded!==files.length){
      assetStatus.textContent=`Загружено ${loaded} из ${files.length}. Повторите загрузку.`;
      retryBtn.hidden=false;
      return;
    }
    assetStatus.textContent='Графика загружена.';
    startBtn.disabled=false;
    document.querySelectorAll('[data-mission]').forEach(b=>b.disabled=false);
    console.debug('[FIX] Загрузка спрайтов завершена',loaded);
  }
  retryBtn.onclick=preload;
  preload();
}
window.addEventListener('DOMContentLoaded', boot);
