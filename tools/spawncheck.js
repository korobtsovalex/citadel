'use strict';
/* Проверка: воин спавнится ПЕРЕД казармой через 1 пустую клетку */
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
let r=[];
G.players[0].res={w:500,s:500,i:500,f:9000};
// крестьяне нужны: найм забирает одного свободного
for(let i=0;i<4;i++) addUnit(0,'peasant',P0_BASE[0]+2+i*0.7,P0_BASE[1]+2,G.keep0);
const bar=addBuilding(0,'barracks',P0_BASE[0]+3,P0_BASE[1]+2,G.keep0); bar.built=true;
G.players[0].res={w:500,s:500,i:500,f:9000};
trainStart(0,'spearman');
for(let i=0;i<30*10;i++) simTick(1/30);   // 10с найм
const u=G.units.find(x=>x.type==='spearman'&&x.owner===0);
r.push((u?'PASS':'FAIL:no unit')+'  1 recruit spawned');
if(u){
  const t=pxToTile(u.x,u.y);
  // fp=1 здание на (bar.tx,bar.ty). Передний соседний тайл = (tx+1,ty+1).
  // «На расстоянии 1 клетки» = этот соседний тайл ПУСТОЙ, а юнит стоит на 1 дальше — (tx+2,ty+2).
  const fx=bar.tx+1, fy=bar.ty+1;   // соседний тайл перед зданием
  const unitTile=[Math.round(t.x),Math.round(t.y)];
  const beyondX=unitTile[0]-fx, beyondY=unitTile[1]-fy;   // насколько юнит дальше соседнего тайла
  r.push((beyondX>=1&&beyondY>=1?'PASS':'FAIL:unit='+unitTile+' frontNeighbor='+fx+','+fy)
        +'  2 spawn 1 tile BEYOND the building front (>=1 gap)');
  // тайл-«просвет» между зданием и юнитом проходим и там никто не стоит
  r.push((tilePassable(fx,fy,0)?'PASS':'FAIL')+'  3 gap tile passable');
  r.push((tilePassable(unitTile[0],unitTile[1],0)?'PASS':'FAIL')+'  4 spawn tile passable');
}
console.log(r.join('\\n'));
const fails=r.filter(x=>x.startsWith('FAIL'));
if(fails.length){ process.exit(1); }
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
