'use strict';
/* Ландшафт (ТЗ-5) и погода (ТЗ-12): укрытие у леса, возвышенность, дождь и
   туман — симуляционные эффекты. Детерминированно: фиксированная поляна,
   фон заглушён, погода выставляется вручную. */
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
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
G.weather={kind:'clear', timer:1e9};   // погоду глушим, включаем выборочно

/* чистая поляна в центре с лесной стеной у x=30 (столбец леса) и скалой у (34,40) */
const CX=26, CY=40;
for(let dx=-4;dx<=14;dx++)for(let dy=-2;dy<=2;dy++){ const i=(CY+dy)*MAP+(CX+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;G.buildingAt[i]=0;} }
for(let dy=-2;dy<=2;dy++) G.map[(CY+dy)*MAP+30]=TERRAIN.FOREST;   // лесная стена x=30
G.map[40*MAP+34]=TERRAIN.ROCK;                                    // скала

/* 1. nearForest: у края true, в отдалении false */
{ const byForest=addUnit(0,'swordsman',29,CY,G.keep0);      // стоит впритык к лесу (x=29, лес x=30)
  const far=addUnit(0,'swordsman',24,CY,G.keep0);
  r.push((nearForest(byForest)===true?'PASS':'FAIL:edge')+'  1 nearForest at edge true');
  r.push((nearForest(far)===false?'PASS':'FAIL:far')+'  2 far from forest false'); }

/* 3. укрытие: дальний урон по юниту у леса ниже, чем по юниту в поле.
      Мишень — копейщик (броня 2, без сопротивления дальнему): чистый сигнал. */
function rangedDmgOn(defender){
  const hp0=defender.hp;
  applyHit('archer',1,defender,true,addUnit(1,'archer',uTile(defender).x+4,uTile(defender).y,null));
  return hp0-defender.hp;
}
{ // два одинаковых копейщика: у леса и в поле
  const inCover=addUnit(0,'spearman',29,CY,G.keep0);
  const open=addUnit(0,'spearman',24,CY,G.keep0);
  let coverDmg=0, openDmg=0;
  for(let k=0;k<20;k++){ coverDmg+=rangedDmgOn(inCover); inCover.hp=inCover.maxHp;
                         openDmg+=rangedDmgOn(open); open.hp=open.maxHp; }
  const ratio=coverDmg/openDmg;
  r.push((ratio<0.85?'PASS':'FAIL:ratio='+ratio.toFixed(2))+'  3 forest cover cuts ranged dmg (~0.75)');
  r.push((ratio>0.6?'PASS':'FAIL:too strong '+ratio.toFixed(2))+'  4 cover not absurd'); }

/* 5. ближний удар НЕ режется укрытием (спрятаться в упор нельзя) */
{ const inCover=addUnit(0,'swordsman',29,CY,G.keep0);
  const hp0=inCover.hp;
  applyHit('swordsman',1,inCover,false,addUnit(1,'swordsman',uTile(inCover).x+0.5,uTile(inCover).y,null));
  const meleeDmg=hp0-inCover.hp;
  const open=addUnit(0,'swordsman',24,CY,G.keep0); const o0=open.hp;
  applyHit('swordsman',1,open,false,addUnit(1,'swordsman',uTile(open).x+0.5,uTile(open).y,null));
  r.push((meleeDmg===(o0-open.hp)?'PASS':'FAIL:'+meleeDmg+' vs '+(o0-open.hp))+'  5 melee not covered'); }

/* 6. возвышенность: юнит у скалы видит дальше такого же в поле */
{ const hill=addUnit(0,'spearman',33,CY,G.keep0);    // соседствует со скалой (34,CY)
  const flat=addUnit(0,'spearman',24,CY,G.keep0);
  r.push((onHighGround(hill)===true?'PASS':'FAIL:hill')+'  6 onHighGround next to rock');
  r.push((onHighGround(flat)===false?'PASS':'FAIL:flat')+'  7 plain is not high ground');
  G.weather={kind:'clear',timer:1e9};
  computeFog(0);
  const vis=t=>{ let n=0; const tt=uTile(t);
    for(let dx=-12;dx<=12;dx++)for(let dy=-12;dy<=12;dy++){ const i=(tt.y+dy)*MAP+(tt.x+dx); if(i>=0&&i<MAP*MAP&&G.players[0].fogVisible[i])n++; }
    return n; };
  const vH=vis(hill), vF=vis(flat);
  r.push((vH>vF?'PASS':'FAIL:hill='+vH+' flat='+vF)+'  8 high ground reveals more'); }

/* 9. дождь: скорость ×0.85, дальность лучника ×0.8 (в упор не режется) */
{ G.weather={kind:'rain',timer:1e9};
  r.push((weatherSpeed()===0.85?'PASS':'FAIL:speed='+weatherSpeed())+'  9 rain speed 0.85');
  r.push((weatherRangeMul()===0.8?'PASS':'FAIL:range='+weatherRangeMul())+'  10 rain range 0.8');
  // изо: 3 тайла = 107px (в дождь радиус 128+6 — достанет), 4 тайла = 143px (мимо)
  const a=addUnit(0,'archer',24,CY,G.keep0);
  const t3=addUnit(1,'spearman',27,CY,null);
  r.push((inRangeAttack(a,t3).ok===true?'PASS':'FAIL:3t')+'  11 archer hits at 3 tiles in rain');
  const t4=addUnit(1,'spearman',28,CY,null);
  G.weather={kind:'clear',timer:1e9};
  r.push((inRangeAttack(a,t4).ok===true?'PASS':'FAIL:4t clear')+'  11b same target ok in clear');
  G.weather={kind:'rain',timer:1e9};
  r.push((inRangeAttack(a,t4).ok===false?'PASS':'FAIL:4t rain ok')+'  12 rain shortens reach at 4');
  // ближний бой не зависит от дождя
  const s1=addUnit(0,'swordsman',24,CY+2,G.keep0), s2=addUnit(1,'spearman',24.5,CY+2,null);
  r.push((inRangeAttack(s1,s2).ok===true?'PASS':'FAIL:melee rain')+'  13 melee unaffected by rain'); }

/* 14. туман: vision ×0.5 */
{ G.weather={kind:'fog',timer:1e9};
  r.push((weatherVision()===0.5?'PASS':'FAIL:vision='+weatherVision())+'  14 fog vision 0.5');
  computeFog(0);
  G.weather={kind:'clear',timer:1e9};
  computeFog(0);
  r.push((G.players[0].fogVisible.some(v=>v)?'PASS':'FAIL:clear reveals')+'  15 clear reveals again'); }

/* 16. weatherTick меняет погоду по истечении таймера и переназначает его */
{ let changed=false, guard=0;
  while(guard++<40 && !changed){ G.weather={kind:'clear',timer:0}; weatherTick(0.1); changed=(G.weather.kind!=='clear'); }
  r.push((G.weather.timer>40&&G.weather.timer<96?'PASS':'FAIL:timer='+G.weather.timer)+'  16 weather rescheduled');
  r.push((changed?'PASS':'FAIL:all clear')+'  17 weather eventually changes'); }

/* 18. в ясную погоду всё как раньше: урон/скорость/дальность без модификаторов */
{ G.weather={kind:'clear',timer:1e9};
  r.push((weatherSpeed()===1&&weatherRangeMul()===1&&weatherVision()===1?'PASS':'FAIL:identity')+'  18 clear = identity'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
