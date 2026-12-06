'use strict';
/* Профиль карты «Река»: непроходимость, точечная симметрия, броды и связность
   обеих баз. Детерминирован: карта генерируется, но проверки инвариантны к
   меандру; фон (бот/крестьяне/дракон) заглушён. */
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
/* Settings в core может не читать localStorage в vm — форсируем профиль «река вкл» */
Settings.data.river=true;
setMapSize('medium');
let map=genMap(); G=makeGame(map);
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;

// 1. вода существует и непроходима
let water=0; for(let i=0;i<MAP*MAP;i++) if(G.map[i]===TERRAIN.WATER) water++;
r.push((water>50?'PASS':'FAIL:water='+water)+'  1 river carved (water tiles '+water+')');
r.push((()=>{ for(let i=0;i<MAP*MAP;i++) if(G.map[i]===TERRAIN.WATER){ const x=i%MAP,y=(i/MAP)|0;
  if(tilePassable(x,y,-1)){ return 'FAIL:water passable '+x+','+y; } } return 'PASS'; })()+'  2 water blocks movement');

// 3. точечная симметрия воды: tile(x,y) === tile(MAP-1-x, MAP-1-y)
let asym=0;
for(let y=0;y<MAP;y++) for(let x=0;x<MAP;x++){
  const a=G.map[y*MAP+x]===TERRAIN.WATER, b=G.map[(MAP-1-y)*MAP+(MAP-1-x)]===TERRAIN.WATER;
  if(a!==b) asym++;
}
r.push((asym===0?'PASS':'FAIL:asym='+asym)+'  3 point-symmetric water');

// 4. обе базы проходимы (не в воде) и стартовые клетки свободны
const k0ok=tilePassable(P0_BASE[0],P0_BASE[1],0), k1ok=tilePassable(P1_BASE[0],P1_BASE[1],1);
r.push((k0ok&&k1ok?'PASS':'FAIL:k0='+k0ok+' k1='+k1ok)+'  4 bases passable');

// 5. связность: из базы P0 есть путь в базу P1 (через брод/мост)
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
const p=findPath(P0_BASE[0],P0_BASE[1],P1_BASE[0],P1_BASE[1],0);
r.push((p&&p.length>10?'PASS':'FAIL:path='+(p?p.length:'null'))+'  5 P0 <-> P1 connected via fords');

// 6. есть минимум 2 независимых переправы (иначе «один мост» = автопобеда whoever его возьмёт)
//    считаем число связных «сухих коридоров», пересекающих ось u=MAP-1
const u0=MAP-1;
let crossings=[];
for(let y=0;y<MAP;y++) for(let x=0;x<MAP;x++){ if(x+y===u0 && tilePassable(x,y,-1)) crossings.push([x,y]); }
// группируем по соседству
let groups=0; const seen=new Set();
for(const [x,y] of crossings){ const key=y*MAP+x; if(seen.has(key)) continue; groups++;
  const st=[[x,y]]; while(st.length){ const [cx,cy]=st.pop(); const k=cy*MAP+cx; if(seen.has(k)) continue; seen.add(k);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){ const nx=cx+dx,ny=cy+dy;
      if(nx<0||ny<0||nx>=MAP||ny>=MAP) continue; if(nx+ny!==u0) continue; if(tilePassable(nx,ny,-1)) st.push([nx,ny]); } } }
r.push((groups>=2?'PASS':'FAIL:crossings groups='+groups)+'  6 at least 2 independent crossings');

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
