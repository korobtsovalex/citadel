'use strict';
/* Усиление башни и канонирской башни (per-building): до 3 уровней; +10%
   дальности и +15% мощи за уровень; цена следующего уровня на 60% выше.
   Детерминирован: фон заглушён. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;
setMapSize('medium');
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
G.bot.timer=1e9; G.dragonTimer=1e9; G.bot.scoutTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
const flat=(cx,cy)=>{ for(let dx=-11;dx<=12;dx++)for(let dy=-11;dy<=11;dy++){ const i=(cy+dy)*MAP+(cx+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;} } };
// полный сброс полигона: снос башен/канонирок (освобождают гарнизон) и гибель всех юнитов
const clearSite=(cx,cy)=>{
  for(const b of G.buildings.slice()) if(b.type==='tower'||b.type==='cannon') destroyEntity(b,null);
  for(const u of G.units.slice()) destroyEntity(u,null);
  G.projs.length=0; G.booms.length=0;
  flat(cx,cy);
};

/* 1. Цена: base 60s/40i, каждый следующий уровень на 60% дороже */
{ const c0=fortUpCost('tower',0), c1=fortUpCost('tower',1), c2=fortUpCost('tower',2);
  const ok1=Math.abs(c1.s-Math.round(c0.s*1.6))<1 && Math.abs(c1.i-Math.round(c0.i*1.6))<1;
  const ok2=Math.abs(c2.s-Math.round(c1.s*1.6))<1 && Math.abs(c2.i-Math.round(c1.i*1.6))<1;
  r.push((c0.s===60&&c0.i===40?'PASS':'FAIL:c0='+JSON.stringify(c0))+'  1 tower level-1 cost 60s/40i');
  r.push((ok1?'PASS':'FAIL:c1='+JSON.stringify(c1))+'  1b level-2 = +60%');
  r.push((ok2?'PASS':'FAIL:c2='+JSON.stringify(c2))+'  1c level-3 = +60% again');
}

/* 2. Множители дальности/мощи и их неприменимость к остальным */
r.push((Math.abs(fortRangeMul({up:1})-1.10)<1e-9 && Math.abs(fortRangeMul({up:3})-1.30)<1e-9 && fortRangeMul({})===1 ?'PASS':'FAIL')+'  2 fortRangeMul 1.1x/1.3x');
r.push((Math.abs(fortPowerMul({type:'cannon',up:1,fp:1})-1.15)<1e-9 && Math.abs(fortPowerMul({type:'tower',up:2,fp:1})-1.30)<1e-9 ?'PASS':'FAIL')+'  2b fortPowerMul tower/cannon 1.15x/1.3x');
r.push((fortPowerMul({type:'archer',up:2})===1 && fortPowerMul(null)===1 ?'PASS':'FAIL')+'  2c non-fort source: no bonus');

/* 3. applyFortUp: оплата СРАЗУ, рост уровня — только после FORT_UP_TIME секунд;
      во время стройки повторный заказ невозможен; потолок 3; пустая казна — отказ */
{ flat(20,20);
  const t=addBuilding(0,'tower',20,20,null); t.built=true; t.up=0;
  G.players[0].res={w:9999,s:9999,i:9999,f:9999};
  const s0=G.players[0].res.s;
  const done10=()=>{ for(let i=0;i<30*(FORT_UP_TIME+0.2);i++) simTick(1/30); };
  applyFortUp(t);
  r.push((t.up===0 && t.upT>0 && G.players[0].res.s<s0?'PASS':'FAIL:up='+t.up+' upT='+t.upT)+'  3a paid at once, level not yet');
  const sA=G.players[0].res.s;
  r.push((!applyFortUp(t) && G.players[0].res.s===sA?'PASS':'FAIL:double-order')+'  3b busy: second order refused, no double pay');
  done10();
  r.push((t.up===1 && t.upT===0?'PASS':'FAIL:up='+t.up+' upT='+t.upT)+'  3c level rises after the build time');
  applyFortUp(t); done10(); applyFortUp(t); done10();
  r.push((t.up===3?'PASS':'FAIL:up='+t.up)+'  3d upgrades to level 3');
  r.push((G.players[0].res.s<s0?'PASS':'FAIL')+'  3e upgrades cost stone');
  const s1=G.players[0].res.s;
  const more=applyFortUp(t);
  r.push((!more && t.up===3 && G.players[0].res.s===s1?'PASS':'FAIL:more='+more+' up='+t.up)+'  3f max level 3, no overspend');
  const t2=addBuilding(0,'tower',21,21,null); t2.built=true;
  G.players[0].res={w:0,s:0,i:0,f:0};
  r.push((!applyFortUp(t2) && t2.up===0?'PASS':'FAIL:up='+t2.up)+'  3g empty treasury -> refused');
  G.players[0].res={w:9999,s:9999,i:9999,f:9999};
  // гибель во время стройки: деньги списаны и НЕ возвращаются, уровень не начислен
  const t3=addBuilding(0,'tower',23,23,null); t3.built=true;
  const sPre=G.players[0].res.s;
  applyFortUp(t3);
  r.push((G.players[0].res.s<sPre && t3.upT>0?'PASS':'FAIL:no-pay')+'  3h1 mid-build order paid upfront');
  destroyEntity(t3,1);
  done10();
  r.push((!G.buildings.includes(t3) && t3.up===0?'PASS':'FAIL:res='+t3.up)+'  3h2 destroyed mid-build: upgrade dies with it');
}

/* 4. Канонирка: дальность +10% за уровень. В изометрии тайл-дельта ≠ пиксели:
   tx+7 -> ~7.6 tilepx (243px), tx+8 -> ~8.7 (279px). Потолки: lv0 224, lv1 246,
   lv2 269, lv3 307 px. Значит: lv0 мимо 7, lv1 бьёт 7, lv2 мимо 8, lv3 бьёт 8. */
function cannonHits(level, tx, ty){
  clearSite(30,30);
  const c=addBuilding(0,'cannon',30,30,null); c.built=true; c.up=level; c._cd=0;
  addUnit(1,'spearman',tx,ty,null);
  let fired=false; for(let i=0;i<30*7 && !fired;i++){ simTick(1/30); if(G.projs.some(p=>p.type==='cannon')) fired=true; }
  return fired;
}
r.push((!cannonHits(0,37,30)?'PASS':'FAIL:lv0 shot at ~7.6')+'  4 level-0 out at 7.6 tiles');
r.push((cannonHits(1,37,30)?'PASS':'FAIL:lv1 no shot at ~7.6')+'  4b level-1 reaches 7.6 tiles');
r.push((!cannonHits(2,38,30)?'PASS':'FAIL:lv2 shot at ~8.7')+'  4c level-2 out at 8.7 tiles');
r.push((cannonHits(3,38,30)?'PASS':'FAIL:lv3 no shot at ~8.7')+'  4d level-3 reaches 8.7 tiles');

/* 5. Канонирка: мощь +15% — прямое попадание и сплэш (src = башня) */
function directLoss(level){
  const v=addUnit(1,'spearman',40,40,null); const h=v.hp;
  applyHit('cannon',0,v,true,{type:'cannon',fp:1,up:level,owner:0});
  const l=h-Math.max(0,v.hp); if(v.hp>0) destroyEntity(v,null); return l;
}
const d0=directLoss(0), d1=directLoss(1);
r.push((d1>d0 && d1===Math.max(1,Math.round(38*1.15)) ?'PASS':'FAIL:d0='+d0+' d1='+d1)+'  5 direct hit +15% (d0='+d0+', d1='+d1+', want '+Math.max(1,Math.round(38*1.15))+')');
function splashLoss(level){
  clearSite(30,30);
  const c=addBuilding(0,'cannon',30,30,null); c.built=true; c.up=level; c._cd=0;
  addUnit(1,'swordsman',34,30,null);          // основная цель (ближайшая)
  const near=addUnit(1,'spearman',34.4,30,null);  // в круге сплэша
  const h0=near.hp;
  for(let i=0;i<30*8;i++){ simTick(1/30); if(G.booms.length) break; }
  return h0-Math.max(0,near.hp);
}
const sp0=splashLoss(0), sp1=splashLoss(1);
r.push((sp0>0 && sp1>sp0 ?'PASS':'FAIL:sp0='+sp0+' sp1='+sp1)+'  5b splash +15% (sp0='+sp0+', sp1='+sp1+')');

/* 6. Башня: выстрел гарнизона мощнее с уровнем (src = башня) */
function towerLoss(level){
  clearSite(30,30);
  const t=addBuilding(0,'tower',30,30,null); t.built=true; t.up=level; t._cd=0;
  const g=addUnit(0,'archer',30,30,null); g.garrisonB=t.id;
  const vic=addUnit(1,'spearman',33,30,null);
  const h0=vic.hp;
  for(let i=0;i<30*8 && vic.hp>=h0;i++) simTick(1/30);
  return h0-Math.max(0,vic.hp);
}
const tl0=towerLoss(0), tl1=towerLoss(1);
r.push((tl0>0 && tl1>tl0 ?'PASS':'FAIL:tl0='+tl0+' tl1='+tl1+')')+'  6 tower shot +15% (tl0='+tl0+', tl1='+tl1+')');

/* 7. Вместимость гарнизона = уровень башни: ур.1 — 1, ур.2 — 2, ур.3 — 3 */
{ clearSite(24,24);
  const t=addBuilding(0,'tower',24,24,null); t.built=true; t.up=0;
  r.push((garrisonCap(t)===1?'PASS':'FAIL:cap='+garrisonCap(t))+'  7 level-1 tower holds 1 archer');
  // пробуем посадить двоих — войдёт ровно один
  const a1=addUnit(0,'archer',24,24,null), a2=addUnit(0,'archer',24,24,null);
  const put=issueGarrison([a1,a2], t);
  r.push((put && towerGarrison(t)===1?'PASS':'FAIL:put='+put+' g='+towerGarrison(t))+'  7b issueGarrison caps at 1');
  applyFortUp(t); for(let i=0;i<30*(FORT_UP_TIME+0.2);i++) simTick(1/30);   // -> ур.2
  r.push((garrisonCap(t)===2?'PASS':'FAIL:cap='+garrisonCap(t))+'  7c level-2 holds 2');
  issueGarrison([a2], t);
  r.push((towerGarrison(t)===2?'PASS':'FAIL:g='+towerGarrison(t))+'  7d second archer enters after upgrade');
  applyFortUp(t); for(let i=0;i<30*(FORT_UP_TIME+0.2);i++) simTick(1/30);   // -> ур.3
  r.push((garrisonCap(t)===3?'PASS':'FAIL:cap='+garrisonCap(t))+'  7e level-3 holds 3');
  const a3=addUnit(0,'archer',24,24,null);
  issueGarrison([a3], t);
  r.push((towerGarrison(t)===3?'PASS':'FAIL:g='+towerGarrison(t))+'  7f third archer enters');
  // стрельба умножается на гарнизон: 3 лучника -> 3 снаряда за залп
  G.projs.length=0; t._cd=0;
  const vic=addUnit(1,'spearman',27,24,null);
  for(let i=0;i<30*3 && !G.projs.some(p=>p.owner===0);i++) simTick(1/30);
  const volley=G.projs.filter(p=>p.owner===0&&p.type==='archer').length;
  r.push((volley>=3?'PASS':'FAIL:volley='+volley)+'  7g level-3 volley fires 3 arrows');
}

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
