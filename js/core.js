'use strict';
/* ================= CORE: constants, iso math, map, A* ================= */
let MAP = 52;   // средний размер; маленький/большой выбираются на стартовом экране
function setMapSize(kind){
  MAP = kind==='big' ? 104 : kind==='small' ? 35 : 52;   // средняя×2 / средняя/1.5
  P1_BASE[0]=P1_BASE[1]=MAP-9;   // массивы баз мутируем — ссылки во всех модулях сохраняются
  if(typeof RENDER!=='undefined') RENDER.GOFF.x=MAP*TW/2+102;   // запечённая земля под новый размер
}
const TW = 64, TH = 32;            // iso tile size (px at zoom 1)
const TERRAIN = { GRASS:0, FERTILE:1, FOREST:2, ROCK:3, IRON:4 };

// tile types: 0 grass, 1 fertile, 2 forest, 3 rock, 4 iron
let G = null; // game state, created in sim.js

function tileToPx(tx, ty){ return { x:(tx - ty) * TW/2, y:(tx + ty) * TH/2 }; }
function pxToTile(x, y){
  return { x:(x/(TW/2) + y/(TH/2))/2, y:(y/(TH/2) - x/(TW/2))/2 };
}
const clamp = (v,a,b)=> v<a?a : v>b?b : v;
const dist2 = (ax,ay,bx,by)=>{ const dx=ax-bx, dy=ay-by; return dx*dx+dy*dy; };
const rnd = (a,b)=> a + Math.random()*(b-a);
const ri = (a,b)=> Math.floor(rnd(a,b+1));

/* ---------------- map generation (point-symmetric 64x64) ---------------- */
function genMap(){
  const t = new Uint8Array(MAP*MAP);
  const set = (x,y,v)=>{ if(x>=0&&y>=0&&x<MAP&&y<MAP) t[y*MAP+x]=v; };
  const get = (x,y)=> t[y*MAP+x];

  function patch(cx,cy,type,radius){
    for(let n=0;n<radius*radius*1.4;n++){
      const a=Math.random()*Math.PI*2, r=Math.random()*radius;
      const x=Math.round(cx+Math.cos(a)*r), y=Math.round(cy+Math.sin(a)*r);
      const mx=MAP-1-x, my=MAP-1-y;               // point symmetry
      const v = (type===TERRAIN.GRASS) ? (Math.random()<.5?TERRAIN.FERTILE:TERRAIN.GRASS) : type;
      if(get(x,y)===TERRAIN.GRASS) set(x,y,v);
      if(get(mx,my)===TERRAIN.GRASS) set(mx,my, v===TERRAIN.FERTILE?TERRAIN.FERTILE:type);
    }
  }
  // decorative nature: плотность под размер карты (на большой — больше лесов/жил, экономика масштабнее)
  const dens = MAP===104 ? 2 : MAP===35 ? 0.55 : 1;
  for(let i=0;i<Math.round(17*dens);i++) patch(ri(3,MAP-4), ri(3,MAP-4), TERRAIN.FOREST, ri(1,3));
  for(let i=0;i<Math.round(11*dens);i++) patch(ri(3,MAP-4), ri(3,MAP-4), TERRAIN.ROCK, ri(1,2));
  for(let i=0;i<Math.round(6*dens);i++)  patch(ri(3,MAP-4), ri(3,MAP-4), TERRAIN.IRON, ri(1,2));
  for(let i=0;i<Math.round(8*dens);i++)  patch(ri(3,MAP-4), ri(3,MAP-4), TERRAIN.FERTILE, ri(1,3));
  // rich neutral centre — смещено к середине нового размера
  const C = MAP>>1;
  patch(C,C,TERRAIN.IRON,3); patch(C-4,C+4,TERRAIN.ROCK,3); patch(C+4,C-4,TERRAIN.ROCK,3);
  patch(C-5,C-5,TERRAIN.FOREST,3); patch(C+5,C+5,TERRAIN.FOREST,3);
  patch(C,C-6,TERRAIN.FERTILE,3); patch(C,C+6,TERRAIN.FERTILE,3);

  // clear base areas (kept symmetric)
  const clear = (cx,cy)=>{
    for(let x=cx-4;x<=cx+5;x++) for(let y=cy-4;y<=cy+5;y++){
      const d=Math.max(Math.abs(x-(cx+.5)), Math.abs(y-(cy+.5)));
      const v = d>5.5 ? get(x,y) : (d<4.2?TERRAIN.GRASS:(Math.random()<.45?TERRAIN.FERTILE:TERRAIN.GRASS));
      if(x>=0&&y>=0&&x<MAP&&y<MAP) set(x,y,v);
    }
  };
  clear(6,6); clear(MAP-11,MAP-11);
  return t;
}

/* ------------------------------- A* ------------------------------- */
// passability: buildings block; gates pass for owner only;
// лес и горы непроходимы — юниты их ОБХОДЯТ (вырубленный лес возвращается в луг)
function tilePassable(tx,ty,pid){
  if(tx<0||ty<0||tx>=MAP||ty>=MAP) return false;
  const ter = G.map[ty*MAP+tx];
  if(ter===TERRAIN.FOREST||ter===TERRAIN.ROCK||ter===TERRAIN.IRON) return false;
  const bid = G.buildingAt[ty*MAP+tx];
  if(!bid) return true;
  const b = G.buildingsById[bid];
  // ворота: свои проходят (ворота открываются перед ними), врагам путь закрыт — надо разрушить
  if(b && b.type==='gate' && b.built) return b.owner===pid;
  return false;
}
function findPath(sx,sy,ex,ey,pid){
  sx=Math.round(sx); sy=Math.round(sy); ex=Math.round(ex); ey=Math.round(ey);
  if(ex<0||ey<0||ex>=MAP||ey>=MAP) return null;
  if(!tilePassable(sx,sy,pid)){
    // старт внутри блокировки (кольцо донжона, двор за стеной) — выйти на ближайший свободный
    let best=null,bd=1e9;
    for(let dx=-3;dx<=3;dx++)for(let dy=-3;dy<=3;dy++){
      const nx=sx+dx, ny=sy+dy;
      if(tilePassable(nx,ny,pid)){ const d=dx*dx+dy*dy; if(d<bd){bd=d;best=[nx,ny];} }
    }
    if(!best) return null; sx=best[0]; sy=best[1];
  }
  if(!tilePassable(ex,ey,pid)){
    // find free neighbour of goal
    let best=null,bd=1e9;
    for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++){
      const nx=ex+dx, ny=ey+dy;
      if(tilePassable(nx,ny,pid)){ const d=dx*dx+dy*dy; if(d<bd){bd=d;best=[nx,ny];} }
    }
    if(!best) return null; ex=best[0]; ey=best[1];
  }
  const idx=(x,y)=>y*MAP+x;
  const open=[], gScore=new Float32Array(MAP*MAP).fill(1e9), came=new Int32Array(MAP*MAP).fill(-1);
  const inOpen=new Uint8Array(MAP*MAP);
  const si=idx(sx,sy), ei=idx(ex,ey);
  gScore[si]=0;
  const h=(x,y)=>{const dx=Math.abs(x-ex),dy=Math.abs(y-ey);return (dx+dy)+(Math.SQRT2-2)*Math.min(dx,dy);};
  open.push([h(sx,sy),si]);
  const dirs=[[1,0,Math.SQRT2*0+1],[- 1,0,1],[0,1,1],[0,-1,1],[1,1,Math.SQRT2],[1,-1,Math.SQRT2],[-1,1,Math.SQRT2],[-1,-1,Math.SQRT2]];
  let head=0;
  const push=(f,i)=>{ open.push([f,i]); let c=open.length-1,p=(c-1)>>1; while(c>0&&open[c][0]<open[p][0]){ [open[c],open[p]]=[open[p],open[c]]; c=p; p=(c-1)>>1; } };
  const pop=()=>{ const top=open[0], last=open.pop(); if(open.length){ open[0]=last; let c=0; for(;;){ const l=2*c+1,r=l+1; let m=c; if(l<open.length&&open[l][0]<open[m][0])m=l; if(r<open.length&&open[r][0]<open[m][0])m=r; if(m===c)break; [open[c],open[m]]=[open[m],open[c]]; c=m; } } return top; };
  push(h(sx,sy),si); inOpen[si]=1;
  let guard=0;
  while(open.length && guard++<MAP*MAP){   // лимит расширений под размер карты (большая = 104²)
    const [f,i]=pop(); inOpen[i]=0;
    if(i===ei){
      const path=[]; let c=i;
      while(c!==-1){ path.push([c%MAP, (c/MAP)|0]); c=came[c]; }
      path.reverse(); return path;
    }
    const x=i%MAP, y=(i/MAP)|0;
    for(const [dx,dy,w] of dirs){
      const nx=x+dx, ny=y+dy;
      if(nx<0||ny<0||nx>=MAP||ny>=MAP) continue;
      if((dx&&dy) && (!tilePassable(x+dx,y,pid) || !tilePassable(x,y+dy,pid))) continue; // no corner cutting
      if(!tilePassable(nx,ny,pid)) continue;
      const ni=idx(nx,ny), ng=gScore[i]+w;
      if(ng<gScore[ni]-1e-6){ gScore[ni]=ng; came[ni]=i; if(!inOpen[ni]){ inOpen[ni]=1; push(ng+h(nx,ny),ni); } }
    }
  }
  return null;
}

/* ---------------- стартовые базы (симметричны) ---------------- */
const P0_BASE=[7,7], P1_BASE=[43,43];   // P1 пересчитывается в setMapSize()

/* asset helpers */
function imgOf(key){ return Game.assets[String(key).replace(/\.png$/,'')]; }
const MANIFEST = window.ASSET_MANIFEST || {};
