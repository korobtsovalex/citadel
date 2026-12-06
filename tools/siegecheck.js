/* Headless-прогон симуляции: проверяет фазу ОСАДЫ и массовое расталкивание.
   node tools/siege_smoke.js */
'use strict';
const vm=require('vm'), fs=require('fs'), path=require('path');
const ctx={ console, Math, Date, window:{}, performance:{now:()=>Date.now()} };
ctx.Game={ assets:{}, sound:null, wallRot:0, difficulty:'normal', mapSize:'medium', sel:[] };
vm.createContext(ctx);
for(const f of ['core.js','sim.js','bot.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','js',f),'utf8'), ctx, {filename:f});

vm.runInContext(`
  setMapSize('medium');
  G=makeGame(genMap());
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  // игрок-манекен: неприступный домен, чтобы дожить до волн
  G.keep0.hp=G.keep0.maxHp=200000;
  for(let i=0;i<5;i++){assignWorker(addUnit(0,'peasant',P0_BASE[0]+3+i*0.2,P0_BASE[1]+3+i*0.2,G.keep0));}
  for(let i=0;i<5;i++){assignWorker(addUnit(1,'peasant',P1_BASE[0]-1-i*0.2,P1_BASE[1]-1-i*0.2,G.keep1));}
  // боту — деньги и готовый Осадный лагерь (волна не должна ждать экономики)
  addBuilding(1,'siege',P1_BASE[0]-4,P1_BASE[1]-4);
  placeRuins(); placeBanditCamp(); botApplyDifficulty('normal'); computeFog(0); computeFog(1);
  G.players[1].res={w:9999,s:9999,i:9999,f:9999};
`, ctx);

const g=vm.runInContext('G',ctx);
/* --- сценарий A: «слипаемость» — толпа в одну точку, общий приказ --- */
vm.runInContext(`
  var BLOB=[]; for(let i=0;i<24;i++) BLOB.push(addUnit(1,'spearman',P1_BASE[0]-2,P1_BASE[1]-2,null));
  BLOB.push(addUnit(1,'swordsman',P1_BASE[0]-2,P1_BASE[1]-2,null));
  BLOB.push(addUnit(1,'swordsman',P1_BASE[0]-2,P1_BASE[1]-2,null));
  BLOB.push(addUnit(1,'ram',P1_BASE[0]-2,P1_BASE[1]-2,null));
  issueMove(BLOB, P1_BASE[0]-8, P1_BASE[1]-8, false);
`, ctx);
const minD=()=>{ const u=vm.runInContext('BLOB',ctx); let m=1e9;
  for(let i=0;i<u.length;i++) for(let j=i+1;j<u.length;j++) m=Math.min(m,Math.hypot(u[i].x-u[j].x,u[i].y-u[j].y)); return m; };
const overlapping=()=>{ const u=vm.runInContext('BLOB',ctx); let n=0;
  for(let i=0;i<u.length;i++) for(let j=i+1;j<u.length;j++) if(Math.hypot(u[i].x-u[j].x,u[i].y-u[j].y)<4) n++; return n; };

let lastPhase=g.siege.phase, lastBanner=null, phases=new Set();
const MIN=10, TICKS=30;
for(let s=0; s<MIN*60*TICKS && !g.over; s++){
  ctx.simTick(1/TICKS);
  if(g.siege.phase!==lastPhase){ lastPhase=g.siege.phase; phases.add(g.siege.phase);
    console.log(`[${(s/TICKS).toFixed(0)}s] осада: ${g.siege.phase} (волна ${g.siege.wave}, армия бота ${vm.runInContext('botArmy().length',ctx)})`); }
  if(g.banner && g.banner!==lastBanner){ lastBanner=g.banner;
    console.log(`[${(s/TICKS).toFixed(0)}s] БАННЕР: ${g.banner.text}`); }
  if(s % (60*TICKS)===0 && s>0){
    console.log(`   мин ${(s/(60*TICKS))|0}: армияP1=${vm.runInContext('botArmy().length',ctx)} blob minDist=${minD().toFixed(1)}px пересечений(<4px)=${overlapping()}`);
  }
}
console.log('Итог: time=', g.time.toFixed(0), 'over=', g.over,
  'фаз:', [...phases].join(','), 'волн:', g.siege.wave,
  'blob minDist=', minD().toFixed(1), 'пересечений=', overlapping());
