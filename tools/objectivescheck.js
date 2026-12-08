'use strict';
/* Проверка трёх новых фич: древняя каменоломня, лагерь разбойников, кузница */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
placeRuins(); placeBanditCamp();
let r=[];

// ===== 1. Древняя каменоломня =====
r.push((G.ruins.length===1?'PASS':'FAIL:'+G.ruins.length)+'  1 ruin placed');
const ru=G.ruins[0];
const k0=b0(0),k1=b0(1);
r.push((Math.hypot(ru.tx-k0.tx,ru.ty-k0.ty)>=MAP/4&&Math.hypot(ru.tx-k1.tx,ru.ty-k1.ty)>=MAP/4?'PASS':'FAIL:d0='+Math.hypot(ru.tx-k0.tx,ru.ty-k0.ty).toFixed(1))+'  2 ruin >= MAP/4 from both bases');
r.push((Math.hypot(ru.tx-(MAP>>1),ru.ty-(MAP>>1))>=9?'PASS':'FAIL')+'  3 ruin not overlapping bandit camp');
// захват
const captor=addUnit(0,'spearman',ru.tx,ru.ty,null);
for(let i=0;i<6*30;i++) simTick(1/30);
r.push((ru.owner===0?'PASS':'FAIL:owner='+ru.owner+' hold='+ru.hold.toFixed(1))+'  4 flag flipped after 5s of solo presence');
// доход +5 or +10
const before=G.players[0].res.i+G.players[0].res.s;
for(let i=0;i<6*30;i++) simTick(1/30);
const after=G.players[0].res.i+G.players[0].res.s;
r.push((after>before?'PASS':'FAIL:dI='+(G.players[0].res.i-G.players[0].res.s))+'  5 ruin yields resources every 5s');
// враги рядом — захват НЕ происходит
ru.owner=null; ru.hold=0; ru.holdPid=null;
const enemy0=addUnit(1,'spearman',ru.tx+1,ru.ty,null);
for(let i=0;i<7*30;i++) simTick(1/30);
r.push((ru.owner===null?'PASS':'FAIL:owner='+ru.owner)+'  6 contested flag never captured');

// ===== 2. Лагерь разбойников =====
const band=G.bandits;
r.push((band.guardIds.length===4?'PASS':'FAIL:'+band.guardIds.length)+'  7 camp has 4 guards');
const types=new Set(band.guardIds.map(id=>G.unitsById[id].type));
r.push((types.size>=3?'PASS':'FAIL:types='+[...types])+'  8 mixed unit types');
for(const id of band.guardIds){ const u=G.unitsById[id]; r.push((u.owner===2?'PASS':'FAIL:owner='+u.owner)+'  9 guard is neutral (id '+id+')'); if(u.owner!==2) break; }
// охрана никого не трогает вне засады (тестовый юнит ставим ВНЕ круга лагеря)
const safeT=pxToTile(band.x+400,band.y);
const safe=addUnit(0,'spearman',Math.round(safeT.x),Math.round(safeT.y),null);
for(let i=0;i<90;i++) simTick(1/30);
r.push((safe.hp===UNIT.spearman.hp?'PASS':'FAIL:hp='+safe.hp)+'  10 units far from camp ignored');
// засада срабатывает на приближение к лагерю
const nearT=pxToTile(band.x+60,band.y);
const raider=addUnit(0,'spearman',Math.round(nearT.x),Math.round(nearT.y),null);
let anyAggro=false;
for(let i=0;i<240;i++){ simTick(1/30); for(const id of band.guardIds){ const u=G.unitsById[id]; if(u.hp>0&&u.order.kind==='attack'&&u.target&&u.target.hp>0) anyAggro=true; } if(anyAggro) break; }
r.push((anyAggro?'PASS':'FAIL')+'  11 aggro inside camp radius');
// зачистка => награда: победитель = ближайший к лагерю (рядом стоит raider)
let k0p=G.players[0].res.w, k0f=G.players[0].res.f, k0i=G.players[0].res.i;
const baseIdMax=G.nextId;   // кто спавнится после — награда
G.players[0].peasantTimer=99999;   // никакие peasants не спавнятся во время проверки награды
// гарантируем, что ближайший к лагерю — именно игрок 0 (иначе награда уйдёт боту)
for(const u of G.units) if(u.owner!==0&&u.owner!==2){ u.x=1e6; u.y=1e6; }
for(const id of band.guardIds){ const u=G.unitsById[id]; if(u&&u.hp>0){ u.hp=0; destroyEntity(u,0); } }
simTick(1/30);
r.push((G.players[0].res.w>k0p&&G.players[0].res.f>k0f&&G.players[0].res.i>k0i?'PASS':'FAIL:w='+(G.players[0].res.w-k0p)+' f='+(G.players[0].res.f-k0f))+'  12 reward to winner');
// бесплатная пехота приходит к БАЗЕ победителя, а не остаётся в центре (баланс!)
// проверка ДО дальнейших сим-фаз, иначе долгая симуляция убьёт кого-то из награждённых
const baseC=buildingCenter(b0(0)), bandC={x:band.x,y:band.y};
// считаем по конкретным id награждённых (nextId подрос ровно на FREE_SQUAD.length)
let newAtBase=0, newAtCamp=0, newUnits=[];
for(const u of G.units) if(u.owner===0&&u.id>=baseIdMax){   // id стартует с baseIdMax (nextId++ ВНУТРИ addUnit)
  newUnits.push(u.type+'@'+Math.round(Math.hypot(u.x-bandC.x,u.y-bandC.y)/TILEPX)+'t');
  if(Math.hypot(u.x-bandC.x,u.y-bandC.y)<4*TILEPX) newAtCamp++;
  else if(Math.hypot(u.x-baseC.x,u.y-baseC.y)<10*TILEPX) newAtBase++;
}
r.push((newAtCamp===0&&newAtBase===4?'PASS':'FAIL:atCamp='+newAtCamp+' atBase='+newAtBase+' ['+newUnits+']')+'  13 bonus squad at winner base, not center');

// ===== 3. Кузница =====
// апгрейды гейтятся кузницей (forgeReady) — построим её заранее, иначе
// applyUpgrade молча отказывает и эффекты (15-19) не проявляются
const fg2=addBuilding(0,'forge',P0_BASE[0]+4,P0_BASE[1]-4,G.keep0); fg2.built=true;
G.players[0].res.i=500; G.players[0].res.f=500;
const bl=upgradeInfo(0,'blade');
r.push((bl.ok?'PASS':'FAIL:afford')+'  14 upgrade purchasable');
// прямой замер урона пехоты до/после
const spTgt=()=>{ const t=addUnit(1,'spearman',26,26,null); return t; };
const sw1=addUnit(0,'swordsman',26,27,null); sw1.atkCd=0;
G.players[0].res={w:9999,s:9999,i:9999,f:9999};   // блок кузницы проверяет ЭФФЕКТ апгрейда,
   // а не доступность: цены удвоены, стартового запаса + награды разбойников стало мало (masonry 240🪨)
let tg=spTgt(); const hp0=tg.hp; applyHit('swordsman',0,tg,false,sw1); const dmg0=hp0-tg.hp;
applyUpgrade(0,'blade');
tg=spTgt(); const hp1=tg.hp; applyHit('swordsman',0,tg,false,sw1); const dmg1=hp1-tg.hp;
r.push((dmg1>dmg0?'PASS':'FAIL:'+dmg0+'->'+dmg1)+'  15 blade increases infantry damage');
r.push((bladeMul('catapult',0)===1&&bladeMul('ram',0)===1?'PASS':'FAIL')+'  16 siege units NOT buffed by blade');
r.push((bladeMul('swordsman',0)===1.2?'PASS':'FAIL:'+bladeMul('swordsman',0))+'  17 blade lv1 = +20%');
// masonry: новые и СТАРЫЕ стены получают +30% (и лечатся)
const wall0=addBuilding(0,'wall',P0_BASE[0]-3,P0_BASE[1]); const beforeMax=wall0.maxHp; wall0.hp=beforeMax*0.5;
applyUpgrade(0,'masonry');
r.push((wall0.maxHp>beforeMax&&wall0.hp>beforeMax*0.5?'PASS':'FAIL:max='+wall0.maxHp+' hp='+wall0.hp.toFixed(0))+'  18 masonry boosts+heals existing walls');
// tools: добыча дерева быстрее, железо — НЕ трогается
const forestTile=(function(){ for(let i=0;i<MAP*MAP;i++) if(G.map[i]===TERRAIN.FOREST&&G.deposit[i]>0) return i; return -1; })();
G.map[(forestTile/MAP|0)*MAP+forestTile%MAP]=TERRAIN.FOREST;
const gp=addUnit(0,'peasant',forestTile%MAP,(forestTile/MAP|0),G.keep0);
gp.order={kind:'gather', ti:forestTile, terrain:TERRAIN.FOREST}; gp.path=null; gp.needsPath=true; gp.workT=0; gp.carry=null;
const dep0=G.deposit[forestTile];
// за 4.9 сек: без tools (period=3) — 2 сбора (carry=4, ушёл в доставку на 6-й сек);
// с tools (period=2.4) — 3 сбора (carry=6, ушёл на 4.8-й сек)
for(let i=0;i<30*4.9;i++) simTick(1/30);   // ф1аза без ускорения
const drained1=(gp.carry?gp.carry.amt:0)+(dep0-G.deposit[forestTile]);
G.deposit[forestTile]=dep0; gp.carry=null; gp.workT=0; gp._back=null; gp._store=null;
gp.order={kind:'gather', ti:forestTile, terrain:TERRAIN.FOREST}; gp.path=null; gp.needsPath=true;
const okUp=applyUpgrade(0,'tools');
for(let i=0;i<30*4.9;i++) simTick(1/30);   // фаза с +25%
const drained2=(gp.carry?gp.carry.amt:0)+(dep0-G.deposit[forestTile]);
r.push((okUp&&drained2>drained1?'PASS':'FAIL:'+drained1+'/'+drained2+' up='+okUp+' tools='+G.up[0].tools)+'  19 tools speed up wood gathering');
// стабильность: долгая симуляция с нейтралами/целями не крашится
for(let i=0;i<1500;i++) simTick(1/30);
r.push('PASS  20 stable after long sim with neutral entities');

console.log(r.join('\\n'));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
