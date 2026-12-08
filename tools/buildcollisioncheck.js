'use strict';
/* Коллизия юнит↔здание (буфер 0.5 тайла от краёв фундамента) и радиус стройки ≤5.
   Геометрия: «прямоугольник фундамента» по краям тайлов; центр соседней клетки
   стоит ровно в 0.5 от края — естественная точка покоя у стены (не дёргается).
   Проверяем: выталкивание из-под здания; покой у стены; марш «внутрь» не входит
   в буфер; гарнизон/лётун не трогаются; свои ворота проходимы; сквозь чужие
   стены не протаранит; правило «строить ≤5 клеток от крестьянина».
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
const flat=(cx,cy)=>{ for(let dx=-12;dx<=12;dx++)for(let dy=-12;dy<=12;dy++){ const i=(cy+dy)*MAP+(cx+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;} } };
// расстояние от позиции юнита (в тайлах) до КРАЯ прямоугольника фундамента
function gapTo(u,b){ const t=uTile(u);
  const bx=clamp(t.x,b.tx-0.5,b.tx+b.fp-0.5), by=clamp(t.y,b.ty-0.5,b.ty+b.fp-0.5);
  return Math.hypot(t.x-bx,t.y-by); }

/* 1. Юнит «под зданием» (поставили поверх) — выталкивает за буфер, на свободную клетку */
flat(30,30);
{ const tw=addBuilding(0,'tower',30,30,null); tw.built=true;
  const s=addUnit(0,'swordsman',30,30,null);
  buildingCollision();
  r.push((gapTo(s,tw)>=0.49?'PASS':'FAIL:gap='+gapTo(s,tw).toFixed(3))+'  1 pushed out of the footprint');
  r.push((tilePassable(Math.round(uTile(s).x),Math.round(uTile(s).y),0)?'PASS':'FAIL:in blocked tile')+'  2 ends on a passable tile'); }

/* 3. Центр соседней клетки — ровно 0.5 от фундамента: точка покоя, не дёргается */
{ const tw=addBuilding(0,'tower',34,34,null); tw.built=true;
  const s=addUnit(0,'swordsman',35,34,null);
  const x0=s.x,y0=s.y;
  buildingCollision(); buildingCollision();
  r.push((s.x===x0&&s.y===y0?'PASS':'FAIL:moved')+'  3 resting at 0.5 from wall: no jitter'); }

/* 4. Марш «внутрь» башни: ни в момент тика, ни в покое юнит не входит в буфер */
{ const tw=addBuilding(0,'tower',38,38,null); tw.built=true;
  const s=addUnit(0,'swordsman',41,38,null);
  s.order={kind:'amove',tx:38,ty:38}; s.needsPath=true;
  let minGap=99;
  for(let i=0;i<30*8;i++){ simTick(1/30); minGap=Math.min(minGap,gapTo(s,tw)); }
  r.push((minGap>=0.45?'PASS':'FAIL:minGap='+minGap.toFixed(3))+'  4 march into tower never enters the buffer');
  r.push((tilePassable(Math.round(uTile(s).x),Math.round(uTile(s).y),0)?'PASS':'FAIL:stuck inside')+'  5 never rests inside the building'); }

/* 6. Гарнизон башни стоит «внутри» намеренно — коллизия его не трогает */
{ const tw=addBuilding(0,'tower',24,24,null); tw.built=true;
  const a=addUnit(0,'archer',24,24,null);
  issueGarrison([a],tw);
  const x0=a.x,y0=a.y;
  buildingCollision();
  r.push((a.garrisonB===tw.id&&a.x===x0&&a.y===y0?'PASS':'FAIL:g moved')+'  6 garrisoned archer untouched'); }

/* 7. Летающий дракон — без коллизий зданий */
{ const tw=addBuilding(0,'tower',28,28,null); tw.built=true;
  const d=addUnit(2,'dragon',28,28,null);
  const x0=d.x,y0=d.y;
  buildingCollision();
  r.push((d.x===x0&&d.y===y0?'PASS':'FAIL:dragon moved')+'  7 flying unit ignores collision'); }

/* 8. Свои ворота — юнит своего владельца проходит: коллизия не выталкивает */
{ const gt=addBuilding(0,'gate',20,20,null); gt.built=true;
  const s=addUnit(0,'swordsman',20,20,null);
  const x0=s.x,y0=s.y;
  buildingCollision();
  r.push((s.x===x0&&s.y===y0?'PASS':'FAIL:own gate pushed')+'  8 own gate is walkable'); }

/* 9. Сквозь чужие стены не протаранит: башня в кармане из вражеских стен, юнит
      под башней — все направления выталкивания заблокированы → стоит на месте */
{ const bx=15, by=15;
  const twE=addBuilding(1,'tower',bx,by,null); twE.built=true;
  for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
    const w=addBuilding(1,'wall',bx+dx,by+dy,null); w.built=true; }
  const s=addUnit(0,'swordsman',bx,by,null);
  const x0=s.x,y0=s.y;
  buildingCollision();
  r.push((s.x===x0&&s.y===y0?'PASS':'FAIL:shoved through walls')+'  9 no shove through enemy walls'); }

/* 10. Дорожка вдоль стены: ход по соседним клеткам не переплетает путь каждый тик */
{ const wx=44, wy=44;
  const w=addBuilding(0,'wall',wx,wy,null); w.built=true;
  const s=addUnit(0,'spearman',wx+1,wy-1,null);
  s.order={kind:'move',tx:wx+1,ty:wy+1}; s.needsPath=true;
  let nulled=0;
  for(let i=0;i<30*3;i++){ const had=s.path&&s.path.length; simTick(1/30);
    if(had&&(!s.path||!s.path.length)&&s.order.kind==='move') nulled++; }
  r.push((nulled<=1?'PASS':'FAIL:path resewn '+nulled+' times')+' 10 walking along wall keeps the route'); }

/* 11–13. Радиус стройки ≤5 клеток (до БЛИЖАЙШЕЙ клетки фундамента) */
{ flat(P0_BASE[0],P0_BASE[1]);
  const px=P0_BASE[0]+3, py=P0_BASE[1]+3;
  for(const u of G.units.slice()) if(u.type==='peasant') destroyEntity(u,null);
  addUnit(0,'peasant',px,py,G.keep0);
  r.push((canPlace(0,'house',px+5,py)?'PASS':'FAIL:5 refused')+' 11 exactly 5 tiles -> allowed');
  r.push((!canPlace(0,'house',px+6,py)?'PASS':'FAIL:6 allowed')+' 12 six tiles -> refused');
  // расстояние по евклиду до ближайшей клетки фундамента: (3,4)=5 → можно, (4,4)=5.66 → нет
  r.push((canPlace(0,'house',px+3,py+4)?'PASS':'FAIL:3-4 refused')+' 13 diagonal 3+4=5 tiles -> allowed');
  r.push((!canPlace(0,'house',px+4,py+4)?'PASS':'FAIL:4-4 allowed')+' 14 diagonal 4+4≈5.66 -> refused'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
