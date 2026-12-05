'use strict';
/* Проверка: катапульта стреляет по вражеским юнитам (не только по зданиям),
   таран — как и раньше, только по зданиям. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
setMapSize('medium');
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
G.players[0].peasantTimer=99999; G.players[1].peasantTimer=99999;
let r=[];

/* 1. прямой приказ по юниту принимается */
const cp=addUnit(0,'catapult',P1_BASE[0]-8,P1_BASE[1]-8,null);
const victim=addUnit(1,'spearman',P1_BASE[0]-4,P1_BASE[1]-4,G.keep1);
issueAttackUnits([cp], victim);
r.push((cp.order.kind==='attack'&&cp.order.tid===victim.id?'PASS':'FAIL:'+cp.order.kind)+'  1 attack-unit order accepted');

/* 2. дошла и реально наносит урон снарядами */
const hp0=victim.hp;
for(let i=0;i<30*40 && victim.hp>0 && G.unitsById[cp.id];i++) simTick(1/30);
r.push((victim.hp<hp0?'PASS':'FAIL:victim='+victim.hp)+'  2 catapult fires at enemy unit (dmg dealt)');

/* 3. idle-автооборона: катапульта сама открывает огонь */
const cp2=addUnit(0,'catapult',P1_BASE[0]-8,P1_BASE[1]-8,null);
const v2=addUnit(1,'spearman',P1_BASE[0]-4,P1_BASE[1]-4,G.keep1);
let engaged=false;
for(let i=0;i<30*20 && !engaged;i++){ simTick(1/30); if(cp2.order.kind==='attack'&&cp2.order.tid===v2.id) engaged=true; }
r.push((engaged?'PASS':'FAIL:o='+cp2.order.kind)+'  3 idle catapult auto-attacks units');

/* 4. amove: выбирает юнитов целью */
const cp3=addUnit(0,'catapult',P1_BASE[0]-8,P1_BASE[1]-8,null);
const v3=addUnit(1,'spearman',P1_BASE[0]-6,P1_BASE[1]-6,G.keep1);
issueMove([cp3],P1_BASE[0],P1_BASE[1],true);
let tgtUnit=false;
for(let i=0;i<30*20 && !tgtUnit;i++){ simTick(1/30); if(cp3.order.kind==='attack'&&cp3.target===v3) tgtUnit=true; }
r.push((tgtUnit?'PASS':'FAIL')+'  4 siege catapult targets units on attack-move');

/* 5. Таран — по-прежнему ТОЛЬКО здания */
const rm=addUnit(0,'ram',P1_BASE[0]-6,P1_BASE[1]-6,null);
const v4=addUnit(1,'archer',P1_BASE[0]-5,P1_BASE[1]-5,G.keep1);
issueAttackUnits([rm], v4);
r.push((rm.order.kind!=='attack'?'PASS':'FAIL:ram='+rm.order.kind)+'  5 ram still ignores unit orders (siegeOnly)');

/* 6. сплэш катапульты задевает стоящих рядом */
const cp4=addUnit(0,'catapult',P1_BASE[0]-9,P1_BASE[1]-9,null);
const a1=addUnit(1,'spearman',P1_BASE[0]-4,P1_BASE[1]-4,G.keep1);
const a2=addUnit(1,'spearman',P1_BASE[0]-4+0.4,P1_BASE[1]-4+0.4,G.keep1);
issueAttackUnits([cp4], a1);
for(let i=0;i<30*45 && G.unitsById[cp4.id] && (a1.hp>0||a2.hp>0);i++) simTick(1/30);
r.push((a2.hp<UNIT.spearman.hp?'PASS':'FAIL:a2='+a2.hp)+'  6 splash hits nearby enemy');

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
