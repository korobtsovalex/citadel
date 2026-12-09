'use strict';
/* ГОЛОД: когда еда на нуле, каждые 10 секунд юнит теряет 1% здоровья (от макс.).
   Проверяем МЕХАНИКУ, а не исход: фиксированная поляна, фон (боты/драконы/
   прирост крестьян/чужие юниты) заглушён — RNG не влияет. Прогон многократный. */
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
function quietArena(){
  Settings.data.river=false; setMapSize('small');
  const t=new Uint8Array(MAP*MAP);   // весь луг — ни леса/камня, ни препятствий
  G=makeGame(t);
  const k=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]); k.built=true; G.keep1=k;
  G.bot.timer=1e9; G.dragonTimer=1e9;
  G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;   // авто-прирост молчит
  return k;
}
// фон: еда нулевая (голод), никаких чужих юнитов/проекций — урон только от голода
function famineMode(){ G.players[1].res.f=0; G.players[0].res.f=0; }

// 1. Голод: до 10с — чисто, после 10с — ровно 1% (окно с запасом: сумма
//    dt=1/30 на границе 300 шагов даёт 9.9999…с, порог должен браться надёжно)
{ const k=quietArena(); famineMode();
  const u=addUnit(1,'spearman',P1_BASE[0]+4,P1_BASE[1]+4,k); u.hp=u.maxHp;
  const mhp=u.maxHp;
  for(let s=0;s<30*9.5;s++) simTick(1/30);         // 9.5с — порог ещё не взят
  const hp95=u.hp;
  for(let s=0;s<30*1;s++) simTick(1/30);           // ещё 1с → прошёл ровно 1 интервал
  r.push((Math.abs(hp95-mhp)<0.01 && Math.abs(u.hp-(mhp*0.99))<0.01?'PASS':'FAIL:9.5s='+hp95.toFixed(2)+' 10.5s='+u.hp.toFixed(2)+'/'+mhp)
        +'  1 famine drains exactly 1% HP per 10s window'); }
// 2. Голод копится: за ~30.5с — ровно 3 интервала, не 2 и не 4
{ const k=quietArena(); famineMode();
  const u=addUnit(1,'spearman',P1_BASE[0]+4,P1_BASE[1]+4,k); u.hp=u.maxHp;
  const mhp=u.maxHp;
  for(let s=0;s<30*30.5;s++) simTick(1/30);
  r.push((Math.abs(u.hp-(mhp*0.97))<0.01?'PASS':'FAIL:hp='+u.hp.toFixed(3)+'/'+mhp)
        +'  2 famine damage accumulates (3% after 3×10s)'); }
// 3. Сытость НЕ морит: при еде здоровье полно, таймер не капает
{ const k=quietArena(); G.players[1].res.f=5000; G.players[0].res.f=5000;
  const u=addUnit(1,'spearman',P1_BASE[0]+4,P1_BASE[1]+4,k); u.hp=u.maxHp;
  const mhp=u.maxHp;
  for(let s=0;s<30*40;s++) simTick(1/30);
  r.push((u.hp>=mhp-0.01 && (u._starvT||0)===0?'PASS':'FAIL:hp='+u.hp.toFixed(2)+' t='+u._starvT)
        +'  3 fed units never starve (timer stays 0)'); }
// 4. Раненый домирает от голода и ЧЕСТНО удаляется из мира (destroyEntity)
{ const k=quietArena(); famineMode();
  const u=addUnit(1,'spearman',P1_BASE[0]+4,P1_BASE[1]+4,k); u.hp=2;   // 2 HP, урон 80×1%=0.8 за интервал
  for(let s=0;s<30*35;s++) simTick(1/30);          // 35с → 3 интервала → hp 2→1.2→0.4→−0.4
  r.push((u.hp<=0 && !G.unitsById[u.id]?'PASS':'FAIL:hp='+u.hp.toFixed(2)+' alive='+!!G.unitsById[u.id])
        +'  4 starving wound kills and removes the unit'); }
// 5. Нейтралы (разбойники, owner=2) голодом НЕ морятся — у них нет экономики
{ const k=quietArena(); famineMode();
  const u=addUnit(2,'spearman',P1_BASE[0]+8,P1_BASE[1]+8,null); u.hp=u.maxHp;
  const mhp=u.maxHp;
  for(let s=0;s<30*40;s++) simTick(1/30);
  r.push((u.hp>=mhp-0.01?'PASS':'FAIL:neutral hp='+u.hp.toFixed(2)+'/'+mhp)
        +'  5 neutral bandits are not starved'); }
// 6. Возобновление еды сбрасывает отсчёт: голодал, поел, снова сыт — HP не падает
{ const k=quietArena(); famineMode();
  const u=addUnit(1,'spearman',P1_BASE[0]+4,P1_BASE[1]+4,k); u.hp=u.maxHp;
  for(let s=0;s<30*9;s++) simTick(1/30);           // 9с голода (не дошло до интервала)
  G.players[1].res.f=5000;                          // привезли еду
  for(let s=0;s<30*20;s++) simTick(1/30);           // 20с сытости
  // потеряно не больше одного «уже просроченного» шага, дальше таймер обнулён
  r.push(((u._starvT||0)===0 && u.hp>u.maxHp*0.97?'PASS':'FAIL:hp='+u.hp.toFixed(2)+' t='+u._starvT)
        +'  6 food restores stop the starvation clock'); }
console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
