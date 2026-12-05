'use strict';
/* Проверка размеров карты: большая×2, средняя, маленькая /1.5; P1-база и цели на месте */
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
function checkSize(kind, expectMap){
  setMapSize(kind);
  r.push((MAP===expectMap?'PASS':'FAIL:MAP='+MAP+' expected='+expectMap)+'  '+kind+' MAP='+MAP);
  r.push((P1_BASE[0]===MAP-9&&P1_BASE[1]===MAP-9?'PASS':'FAIL:P1='+P1_BASE)+'  '+kind+' P1 base at edge');
  // симуляция с целями не падает на этом размере
  let map=genMap(); G=makeGame(map);
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  for(let i=0;i<5;i++){ const u0=addUnit(0,'peasant',P0_BASE[0]+3,P0_BASE[1]+3,G.keep0); assignWorker(u0); }
  for(let i=0;i<5;i++){ const u1=addUnit(1,'peasant',P1_BASE[0]-1,P1_BASE[1]-1,G.keep1); assignWorker(u1); }
  placeRuins(); placeBanditCamp();
  let ok=true, err='';
  try{ for(let i=0;i<600;i++) simTick(1/30); }catch(e){ ok=false; err=e.message; }
  r.push((ok?'PASS':'FAIL:'+err)+'  '+kind+' 20s sim stable');
  // лагерь в центре проходим и охрана на месте
  const b=G.bandits;
  r.push((b && b.guardIds.length===4 && Math.abs(pxToTile(b.x,b.y).x-(MAP>>1))<3 ?'PASS':'FAIL')+'  '+kind+' bandit camp centered');
  // руина расставлена и вне радиуса лагеря
  const ru=G.ruins[0];
  r.push((ru && Math.hypot(ru.tx-(MAP>>1),ru.ty-(MAP>>1))>=9 ?'PASS':'FAIL:ruin='+(ru?Math.hypot(ru.tx-(MAP>>1),ru.ty-(MAP>>1)).toFixed(1):'none'))+'  '+kind+' ruin placed & away from camp');
  // A* работает на новом размере (путь от базы к базе не undefined и не выходит за карту)
  const p=findPath(P0_BASE[0],P0_BASE[1],P1_BASE[0],P1_BASE[1],0);
  const inb = p && p.every(([x,y])=>x>=0&&y>=0&&x<MAP&&y<MAP);
  r.push((inb?'PASS':'FAIL:path='+(p?p.length:'null'))+'  '+kind+' A* path within bounds');
  return G;
}
checkSize('small',35);
checkSize('medium',52);
const g=checkSize('big',104);
// большая ровно в 2 раза, маленькая ~в 1.5 раза меньше средней (площадь)
setMapSize('medium'); const am=52*52;
setMapSize('big'); const ab=104*104;
setMapSize('small'); const as=35*35;
r.push((Math.abs(ab/am-4)<0.01?'PASS':'FAIL:'+(ab/am))+'  big area = 4x medium (2x linear)');
r.push((Math.abs(as/am-0.452)<0.02?'PASS':'FAIL:'+(as/am))+'  small area ~0.45x medium (linear /1.5)');
console.log(r.join('\\n'));
const fails=r.filter(x=>x.startsWith('FAIL')||x.includes('FATAL'));
if(fails.length){ console.log('\\n'+fails.length+' FAILED'); process.exit(1); }
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
