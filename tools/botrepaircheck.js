'use strict';
/* Проверка (ТЗ-2): бот сам латает пострадавшие укрепления крестьянами.
   Детерминирован: река выключена, фон (мысль бота, дракон, найм крестьян)
   заглушён — дёргаем botRepairDamaged напрямую. */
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
G.bot.timer=1e9; G.dragonTimer=1e9;                 // фоновая мысль/дракон — выкл
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;

// свободная проходимая клетка рядом с базой бота
function spot(dx,dy){
  for(let k=0;k<40;k++){ const x=P1_BASE[0]-3-k, y=P1_BASE[1]+1+(k%7);
    if(!tilePassable(x,y,1)) continue;
    if(tilePassable(x+1,y,1)) addUnit(1,'peasant',x+1,y,G.keep1);
    else if(tilePassable(x,y+1,1)) addUnit(1,'peasant',x,y+1,G.keep1);
    if(canPlace(1,'wall',x,y)) return [x,y]; }
  throw 'no spot';
}
const [wx,wy]=spot();
const wall=addBuilding(1,'wall',wx,wy,G.keep1); wall.built=true;
wall.hp=wall.maxHp*0.3;
G.players[1].res={w:9999,s:9999,i:9999,f:9999};

// 1. есть damaged +idle-крестьяне -> бригада отправлена чинить это здание
const p1=addUnit(1,'peasant',wx+1,wy,G.keep1);
const p2=addUnit(1,'peasant',wx+1,wy+1,G.keep1);
botRepairDamaged();
const crew=G.units.filter(u=>u.owner===1&&u.order.kind==='repair'&&u.order.bid===wall.id);
r.push((crew.length>=2?'PASS':'FAIL:crew='+crew.length)+'  1 idle peasants sent to repair damaged wall');

// 2. повторный вызов не наращивает бригаду (уже чинят)
botRepairDamaged(); botRepairDamaged();
const crew2=G.units.filter(u=>u.owner===1&&u.order.kind==='repair'&&u.order.bid===wall.id);
r.push((crew2.length===crew.length?'PASS':'FAIL:crew '+crew.length+'->'+crew2.length)+'  2 no crew stacking each think');

// 3. починка доводится до конца и тратит ресурсы
const sBefore=G.players[1].res.s;
for(let i=0;i<30*40 && wall.hp<wall.maxHp;i++) simTick(1/30);
r.push((wall.hp>=wall.maxHp-0.01?'PASS':'FAIL:hp='+wall.hp.toFixed(0)+'/'+wall.maxHp)+'  3 wall repaired to full');
r.push((G.players[1].res.s<sBefore?'PASS':'FAIL:s='+G.players[1].res.s)+'  3b repair consumed stone');

// 4. целые укрепления — никто не чинит (все peasants возвращаются к своим делам)
for(const u of G.units) if(u.owner===1&&u.type==='peasant'){ u.order={kind:'idle'}; u.path=null; }
botRepairDamaged();
r.push((G.units.filter(u=>u.owner===1&&u.order.kind==='repair').length===0?'PASS':'FAIL:repairing intact')+'  4 nothing damaged -> no repair');

// 5. простоIdle нет — берутся до 2 добытчика (после починки вернутся сами)
wall.hp=wall.maxHp*0.25;
const forest=(function(){ for(let i=0;i<MAP*MAP;i++) if(G.map[i]===TERRAIN.FOREST&&G.deposit[i]>0){const tx=i%MAP,ty=(i/MAP)|0; if(tx+ty>=MAP) return i;} return -1; })();
if(forest<0) throw 'no forest on bot half';
for(const u of G.units) if(u.owner===1&&u.type==='peasant') issueGather([u],forest%MAP,(forest/MAP)|0);
botRepairDamaged();
const crew5=G.units.filter(u=>u.owner===1&&u.order.kind==='repair'&&u.order.bid===wall.id);
r.push((crew5.length>=1&&crew5.length<=2?'PASS':'FAIL:crew='+crew5.length)+'  5 pulls <=2 gatherers when no idle');
r.push((crew5.every(u=>u._back&&u._back.kind==='gather')?'PASS':'FAIL:'+JSON.stringify(crew5.map(u=>u._back&&u._back.kind)))+'  5b gatherers remember their job');

// 6. нет ресурсов — бригаду не гоним (даром чинить нельзя)
for(const u of G.units) if(u.owner===1&&u.type==='peasant'){ u.order={kind:'idle'}; u._back=null; }
wall.hp=wall.maxHp*0.25;
G.players[1].res={w:0,s:0,i:0,f:0};
botRepairDamaged();
r.push((G.units.filter(u=>u.owner===1&&u.order.kind==='repair').length===0?'PASS':'FAIL:no-res repair')+'  6 empty treasury -> no repair crew');

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
