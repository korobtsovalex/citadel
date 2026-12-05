'use strict';
/* Проверка: крестьянин чинит повреждённое здание, затем возвращается к работе */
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
G.players[0].res={w:99999,s:99999,i:99999,f:99999};   // ремонт платный — ресурсы нужны
let r=[];
function run(){ for(let i=0;i<2000;i++){ simTick(1/30); if(r.length) break; } }

// --- СЦЕНАРИЙ 1: fp=1 (лесопилка). Крестьянин на добыче → чинит → возвращается ---
const saw=addBuilding(0,'sawmill',P0_BASE[0]+3,P0_BASE[1],G.keep0); saw.built=true;
saw.hp=100;   // повреждена (max 250)
const u=addUnit(0,'peasant',P0_BASE[0],P0_BASE[1],G.keep0);
// ставим на добычу леса (вечная работа)
const forest=(function(){ for(let i=0;i<MAP*MAP;i++) if(G.map[i]===TERRAIN.FOREST&&G.deposit[i]>0){const tx=i%MAP,ty=(i/MAP)|0; if(Math.abs(tx-P0_BASE[0])<15&&Math.abs(ty-P0_BASE[1])<15) return i;} return -1; })();
issueGather([u],forest%MAP,(forest/MAP)|0);
const orderBefore={kind:u.order.kind, ti:u.order.ti};
// приказ ремонта
const wBefore=G.players[0].res.w;
issueRepair([u], saw);
r.push((u.order.kind==='repair'?'PASS':'FAIL:'+u.order.kind)+'  1 repair order accepted');
r.push((u._back&&u._back.kind==='gather'?'PASS':'FAIL:'+(u._back&&u._back.kind))+'  2 gather job remembered in _back');
// идём и чиним
let hp0=saw.hp, ticks=0;
for(let i=0;i<3000 && saw.hp<saw.maxHp;i++){ simTick(1/30); ticks++; }
r.push((saw.hp>=saw.maxHp?'PASS':'FAIL:hp='+Math.round(saw.hp)+'/'+saw.maxHp)+'  3 building fully repaired ('+ (ticks/30).toFixed(1)+'s)');
r.push((G.players[0].res.w<wBefore?'PASS':'FAIL:w='+G.players[0].res.w)+'  3b repair consumed wood');
simTick(1/30); simTick(1/30);   // возврат к работе происходит на следующем тике после починки
r.push((u.order.kind==='gather'&&u.order.ti===orderBefore.ti?'PASS':'FAIL:'+u.order.kind+'/'+u.order.ti)+'  4 returned to same gather tile');

// --- СЦЕНАРИЙ 2: донжон 2x2 ---
G.keep0.hp=800;   // maxHp 2500
const u2=addUnit(0,'peasant',P0_BASE[0],P0_BASE[1],G.keep0);
issueRepair([u2], G.keep0);
let t2=0; for(let i=0;i<4000 && G.keep0.hp<G.keep0.maxHp;i++){ simTick(1/30); t2++; }
r.push((G.keep0.hp>=G.keep0.maxHp?'PASS':'FAIL:hp='+Math.round(G.keep0.hp)+'/'+G.keep0.maxHp)+'  5 keep (2x2) repaired ('+(t2/30).toFixed(1)+'s)');

// --- СЦЕНАРИЙ 3: несколько крестьян чинят быстрее одного ---
const wall=addBuilding(0,'wall',P0_BASE[0]+5,P0_BASE[1],G.keep0); wall.built=true; wall.hp=50;
const w1=addUnit(0,'peasant',P0_BASE[0],P0_BASE[1],G.keep0);
const w2=addUnit(0,'peasant',P0_BASE[0],P0_BASE[1]+1,G.keep0);
issueRepair([w1,w2], wall);
let t3=0; for(let i=0;i<2000 && wall.hp<wall.maxHp;i++){ simTick(1/30); t3++; }
r.push((wall.hp>=wall.maxHp?'PASS':'FAIL:hp='+Math.round(wall.hp))+'  6 two peasants repaired wall ('+(t3/30).toFixed(1)+'s)');

// --- СЦЕНАРИЙ 4: во время ремонта напал враг → отбивается → возвращается к ремонтируемому зданию ---
const saw2=addBuilding(0,'sawmill',P0_BASE[0]-4,P0_BASE[1]-4,G.keep0); saw2.built=true; saw2.hp=80;
const rp=addUnit(0,'peasant',P0_BASE[0]-4,P0_BASE[1],G.keep0);
issueRepair([rp], saw2);
// довести до здания
for(let i=0;i<600 && saw2.hp<150;i++) simTick(1/30);
const enemy=addUnit(1,'spearman', P0_BASE[0]-4,P0_BASE[1]-3,G.keep1);
applyHit('spearman',1,rp,false,enemy);   // враг бьёт крестьянина
const retaliating=rp.order.kind==='defend';
r.push((retaliating?'PASS':'FAIL:'+rp.order.kind)+'  7 peasant retaliates while repairing');
r.push((rp._retalBack&&rp._retalBack.kind==='repair'&&rp._retalBack.bid===saw2.id?'PASS':'FAIL:'+JSON.stringify(rp._retalBack))+'  8 retaliation remembers repair target');

// --- СЦЕНАРИЙ 5: нет ресурсов → крестьянин не чинит даром, уходит (≈4с) ---
for(const x of G.units) if(x.owner===0) destroyEntity(x,null);   // убрать добытчиков — они бы пополняли казну
G.players[0].res={w:0,s:0,i:0,f:0};
const saw3=addBuilding(0,'sawmill',P0_BASE[0]+6,P0_BASE[1]+6,G.keep0); saw3.built=true; saw3.hp=50; saw3.lastHit=G.time; // без пассивного восстановления
const rp2=addUnit(0,'peasant',P0_BASE[0]+7,P0_BASE[1]+7,G.keep0);
issueRepair([rp2], saw3);
for(let i=0;i<30*6;i++){ simTick(1/30); G.players[0].res.w=0; }   // и мылом — доход строго ноль
r.push((rp2.order.kind!=='repair'?'PASS':'FAIL:still repairing')+'  9 no resources -> repair stops, peasant released');
r.push((saw3.hp<=50.5?'PASS':'FAIL:hp='+saw3.hp)+'  10 no free repair without resources');
console.log(r.join('\\n'));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
