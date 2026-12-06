/* Headless-прогон: фазы ОСАДЫ (полный цикл волн с обороной) и расталкивание
   с массой.  node tools/siegecheck.js */
'use strict';
const vm=require('vm'), fs=require('fs'), path=require('path');
function freshCtx(){
  const c={ console, Math, Date, window:{}, performance:{now:()=>Date.now()} };
  c.Game={ assets:{}, sound:null, wallRot:0, difficulty:'normal', mapSize:'medium', sel:[] };
  vm.createContext(c);
  for(const f of ['core.js','sim.js','bot.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..','js',f),'utf8'), c, {filename:f});
  return c;
}
function boot(c){
  vm.runInContext(`
    setMapSize('medium');
    G=makeGame(genMap());
    G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
    G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
    for(let i=0;i<5;i++){assignWorker(addUnit(0,'peasant',P0_BASE[0]+3+i*0.2,P0_BASE[1]+3+i*0.2,G.keep0));}
    for(let i=0;i<5;i++){assignWorker(addUnit(1,'peasant',P1_BASE[0]-1-i*0.2,P1_BASE[1]-1-i*0.2,G.keep1));}
    placeRuins(); placeBanditCamp(); botApplyDifficulty('normal'); computeFog(0); computeFog(1);
  `, c);
  return vm.runInContext('G',c);
}

/* ===== Сценарий A: полный цикл ОСАДЫ — волна, оборона, отбой, вторая волна ===== */
{
  const c=freshCtx(); const g=boot(c);
  vm.runInContext(`
    // оборона игрока: крепкий (но не бессмертный) домен, чтобы пережить волну
    addBuilding(1,'siege',P1_BASE[0]-4,P1_BASE[1]-4);   // боту не ждать постройки лагеря
    G.players[1].res={w:800,s:800,i:400,f:900};          // КОНЕЧные деньги: волны не бесконечны
    G.dragonTimer=99999;                                  // дракон мешает логу
    for(let i=0;i<14;i++) addUnit(0,'swordsman',P0_BASE[0]+5+(i%5),5+((i/5)|0),G.keep0);
    for(let i=0;i<6;i++)  addUnit(0,'archer',P0_BASE[0]+5+(i%3),8,G.keep0);
  `, c);
  let lastPhase=g.siege.phase, banners=[], events=[];
  const MIN=16, TICKS=30;
  for(let s=0; s<MIN*60*TICKS && !g.over; s++){
    c.simTick(1/TICKS);
    if(g.siege.phase!==lastPhase){
      const a=vm.runInContext('botArmy().length',c);
      events.push(`${(s/TICKS)|0}s:${g.siege.phase}(w${g.siege.wave},a${a})`);
      lastPhase=g.siege.phase;
    }
    if(g.banner && !banners.includes(g.banner.text)){ banners.push(g.banner.text);
      console.log(`  [${(s/TICKS)|0}s] баннер: ${g.banner.text}`); }
  }
  console.log('A) фазы:', events.join(' -> '));
  console.log('A) итог: t=',g.time.toFixed(0),'over=',g.over,'волн=',g.siege.wave);
}

/* ===== Сценарий B: расталкивание с массой ===== */
{
  const c=freshCtx(); const g=boot(c);
  vm.runInContext(`
    var BLOB=[];
    for(let i=0;i<20;i++) BLOB.push(addUnit(1,'spearman',P1_BASE[0]-2,P1_BASE[1]-2,null));
    BLOB.push(addUnit(1,'swordsman',P1_BASE[0]-2,P1_BASE[1]-2,null));
    BLOB.push(addUnit(1,'swordsman',P1_BASE[0]-2,P1_BASE[1]-2,null));
    BLOB.push(addUnit(1,'ram',P1_BASE[0]-2,P1_BASE[1]-2,null));
    issueMove(BLOB, P1_BASE[0]-10, P1_BASE[1]-10, false);
  `, c);
  const stat=()=>vm.runInContext(`(()=>{const u=BLOB;let m=1e9,ov=0;
    for(let i=0;i<u.length;i++)for(let j=i+1;j<u.length;j++){const d=Math.hypot(u[i].x-u[j].x,u[i].y-u[j].y);
      if(d<m)m=d; if(d<4)ov++;} return {m,ov};})()`,c);
  for(let s=0;s<60*30;s++) c.simTick(1/30);   // 2 минуты марша
  const st=stat();
  const ram=vm.runInContext(`BLOB.find(u=>u.type==='ram')`,c);
  const sp=vm.runInContext(`BLOB.find(u=>u.type==='spearman')`,c);
  console.log(`B) minDist=${st.m.toFixed(1)}px (норма >=~10), пересечений(<4px)=${st.ov}, `+
    `таран жив/движется=${ram.hp>0}, копейщик жив=${sp.hp>0}`);
}
