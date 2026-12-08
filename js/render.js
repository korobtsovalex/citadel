'use strict';
/* ================= RENDER: изометрия, туман войны, анимации ================= */

const RENDER = {
  // GOFF.x = половина ширины ромба карты + запас; для MAP=52: 52*32+102 = 1766
  canvas:null, ctx:null, ground:null, GOFF:{x:MAP*TW/2+102, y:40},
  mini:null, mctx:null, miniT:0,
  unitH:{peasant:34, spearman:46, archer:37, swordsman:46, ram:42, catapult:42, dragon:90, medic:40},   // лучник −20%
};

function initRender(){
  RENDER.canvas=document.getElementById('world');
  RENDER.ctx=RENDER.canvas.getContext('2d');
  RENDER.mini=document.getElementById('minimap');
  RENDER.mctx=RENDER.mini.getContext('2d');
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
}
function resizeCanvas(){
  const c=RENDER.canvas;
  c.width=window.innerWidth; c.height=window.innerHeight;
}

/* ---------- предзапечка земли (тайлы + ресурсы) ---------- */
const GROUND_ASSETS=['tile_grass','tile_mud','source_tree','source_stone','source_iron'];
function bakeGround(){
  const W=RENDER.GOFF.x*2, H=MAP*TH+TH+290;   // под размер карты (ROMб + тени)
  const cv=document.createElement('canvas'); cv.width=W; cv.height=H;
  const x=cv.getContext('2d');
  const O=RENDER.GOFF;
  const [grassImg,mudImg,tree,stone,iron]=GROUND_ASSETS.map(imgOf);

  function diamond(cx,cy){ x.beginPath(); x.moveTo(cx,cy-TH/2); x.lineTo(cx+TW/2,cy); x.lineTo(cx,cy+TH/2); x.lineTo(cx-TW/2,cy); x.closePath(); }
  // база: сплошной тёмно-зелёный фон + ромбы
  x.fillStyle='#41682e'; x.fillRect(0,0,W,H);
  for(let ty=0;ty<MAP;ty++) for(let tx=0;tx<MAP;tx++){
    const p=tileToPx(tx,ty); const cx=p.x+O.x, cy=p.y+TH/2+O.y;
    const t=G.map[ty*MAP+tx];
    diamond(cx,cy);
    if(t===TERRAIN.WATER){
      // Река: глубокая сине-серая ромбовая «нота» со светлой волной поперёк
      x.fillStyle='#2c5871'; x.fill();
      x.strokeStyle='rgba(160,215,235,.35)'; x.lineWidth=1.5;
      x.beginPath(); x.moveTo(cx-TW*0.22,cy+TH*0.10); x.lineTo(cx+TW*0.10,cy-TH*0.16); x.stroke();
      continue;
    }
    if(t===TERRAIN.FERTILE){ x.fillStyle='#7a6a2c'; x.fill(); }
    else { x.fillStyle='#55803a'; x.fill(); }
    const img=t===TERRAIN.FERTILE?mudImg:grassImg;
    if(img) x.drawImage(img, cx-TW/2-3, cy-TH/2-3, TW+6, TH+6);
  }
  // объекты ресурсов, сортировка по глубине
  const objs=[];
  for(let ty=0;ty<MAP;ty++) for(let tx=0;tx<MAP;tx++){
    const t=G.map[ty*MAP+tx];
    if(t===TERRAIN.FOREST) objs.push([tx,ty,tree,86]);
    else if(t===TERRAIN.ROCK) objs.push([tx,ty,stone,66]);
    else if(t===TERRAIN.IRON) objs.push([tx,ty,iron,62]);
  }
  objs.sort((a,b)=>(a[0]+a[1])-(b[0]+b[1]));
  for(const [tx,ty,img,w] of objs){
    if(!img) continue;
    const p=tileToPx(tx,ty); const cx=p.x+O.x, cy=p.y+TH/2+O.y;
    const h=w*img.height/img.width;
    // лёгкая тень
    x.fillStyle='rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(cx,cy,w*0.34,w*0.15,0,0,Math.PI*2); x.fill();
    x.drawImage(img, cx-w/2, cy-h+6, w, h);
  }
  RENDER.ground=cv;
}

/* ---------- главный кадр ---------- */
function render(){
  const ctx=RENDER.ctx, cv=RENDER.canvas, cam=Game.cam, O=RENDER.GOFF;
  // месторождения истощились — перепекаем слой земли (деревья/скалы исчезли)
  if(G && G._groundDirty){ G._groundDirty=false; bakeGround(); }
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle='#141a10'; ctx.fillRect(0,0,cv.width,cv.height);
  ctx.translate(cv.width/2, cv.height/2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  // земля
  ctx.drawImage(RENDER.ground, -O.x, -O.y);

  // границы карты
  ctx.strokeStyle='rgba(20,28,14,.9)'; ctx.lineWidth=4;
  ctx.beginPath();
  const c00=tileToPx(0,0), c10=tileToPx(MAP,0), c11=tileToPx(MAP,MAP), c01=tileToPx(0,MAP);
  ctx.moveTo(c00.x,c00.y); ctx.lineTo(c10.x,c10.y); ctx.lineTo(c11.x,c11.y); ctx.lineTo(c01.x,c01.y); ctx.closePath(); ctx.stroke();

  // щебень на месте разрушенных зданий (под сущностями; виден по разведке)
  if(G.rubble){
    const feR=G.players[0].fogExplored;
    for(const rb of G.rubble){
      const t=pxToTile(rb.x,rb.y-TH/2); const ti=clamp(Math.round(t.y),0,MAP-1)*MAP+clamp(Math.round(t.x),0,MAP-1);
      if(!feR[ti]) continue;
      ctx.fillStyle=rb.c;
      ctx.save(); ctx.translate(rb.x,rb.y); ctx.rotate(rb.a);
      ctx.beginPath(); ctx.moveTo(-rb.r,-rb.r*0.5); ctx.lineTo(rb.r,-rb.r*0.3); ctx.lineTo(rb.r*0.7,rb.r*0.6); ctx.lineTo(-rb.r*0.8,rb.r*0.4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  // сущности: здания + юниты, сортировка по экранному Y основания
  const items=[];
  const fv=G.players[0].fogVisible, fe=G.players[0].fogExplored;
  for(const b of G.buildings){
    const tt=pxToTile(buildingCenter(b).x, buildingCenter(b).y);
    const vis=fv[(b.ty+ (b.fp>>1))*MAP+(b.tx+(b.fp>>1))];
    const exp=fe[(b.ty)*MAP+(b.tx)];
    if(!vis && !exp) continue;
    items.push({y:buildingBase(b), kind:'b', o:b, vis});   // сортировка по переднему углу — юнит перед зданием рисуется поверх
  }
  // «гибнущие» здания (~1с после сноса): сортируются с остальными по основанию
  if(G.dying){
    for(const d of G.dying){
      if(!fe[clamp(Math.round(d.ty),0,MAP-1)*MAP+clamp(Math.round(d.tx),0,MAP-1)]) continue;
      items.push({y:buildingBase(d), kind:'dying', o:d});
    }
  }
  for(const u of G.units){
    if(u.garrisonB) continue;   // лучники в башне — невидимы (их «носит» спрайт башни)
    const t=pxToTile(u.x,u.y); const ti=Math.round(t.y)*MAP+Math.round(t.x);
    if(u.owner!==0 && !fv[clamp(ti,0,MAP*MAP-1)]) continue;
    // дракон: логическая точка на земле — тень (сортируется с землёй), сам он — на «воздушном» слое
    if(u.flying){ items.push({y:u.y, kind:'dshadow', o:u}); continue; }
    items.push({y:u.y, kind:'u', o:u});
  }
  items.sort((a,b)=>a.y-b.y);
  for(const it of items){
    if(it.kind==='b') drawBuilding(ctx, it.o, it.vis);
    else if(it.kind==='dying') drawDying(ctx, it.o);
    else if(it.kind==='dshadow'){
      ctx.fillStyle='rgba(0,0,0,.32)';
      ctx.beginPath(); ctx.ellipse(it.o.x,it.o.y,26,11,0,0,Math.PI*2); ctx.fill();
    }
    else drawUnit(ctx, it.o);
  }

  // «Air_Units»: драконы всегда над крышами/стеньями (сортировка Y их не держит)
  for(const u of G.units){
    if(!u.flying||u.hp<=0) continue;
    const t=pxToTile(u.x,u.y); const ti=clamp(Math.round(t.y)*MAP+Math.round(t.x),0,MAP*MAP-1);
    if(u.owner!==0 && !fv[ti]) continue;
    drawDragon(ctx,u);
  }

  // нейтральные цели карты: флаг древней каменоломни + лагерь разбойников
  for(const r of G.ruins){
    const ri0=Math.round(r.ty)*MAP+r.tx;
    if(!fe[ri0] && !fv[ri0]) continue;
    drawRuinFlag(ctx,r);
  }
  if(G.bandits && !G.bandits.cleared){
    const bi=Math.round(pxToTile(G.bandits.x,G.bandits.y).y)*MAP+Math.round(pxToTile(G.bandits.x,G.bandits.y).x);
    if(fe[clamp(bi,0,MAP*MAP-1)]||fv[clamp(bi,0,MAP*MAP-1)]) drawBanditCamp(ctx,G.bandits);
  }
  // сундуки сокровищ: закрытый ждёт, открытый поблёскивает (открыт навсегда)
  for(const c of G.treasures){
    const ci=Math.round(c.ty)*MAP+c.tx;
    if(!fe[ci] && !fv[ci]) continue;
    drawTreasure(ctx,c);
  }
  // осадный лагерь бота (фаза «ОСАДА») — виден по разведке
  if(G.siege && G.siege.phase!=='none' && G.siege.rally){
    const rt=G.siege.rally, ti=clamp(rt[1],0,MAP-1)*MAP+clamp(rt[0],0,MAP-1);
    if(fe[ti]||fv[ti]) drawSiegeCamp(ctx,rt,G.siege.phase==='assault');
  }

  // снаряды
  for(const p of G.projs){
    if(p.ball){
      // ядро Канонирской башни: чёрный шар с тем же навесом (100%→160%→100%),
      // вспышка/дым в точке падения
      const sz=13*p.scale;
      ctx.fillStyle='rgba(0,0,0,.3)';
      ctx.beginPath(); ctx.ellipse(p.x,p.y,7,3,0,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#2b2b30';
      ctx.beginPath(); ctx.arc(p.x,p.y-sz*0.35,sz/2,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='rgba(255,255,255,.5)';
      ctx.beginPath(); ctx.arc(p.x-sz*0.14,p.y-sz*0.45,sz*0.12,0,Math.PI*2); ctx.fill();
      continue;
    }
    if(p.arc){
      // навесной валун катапульты: летит по прямой, масштаб 100%→160%→100%
      // рисует иллюзию подъёма «к камере» в изометрии
      const sz=17*p.scale, img=imgOf('kata_bullet');
      ctx.fillStyle='rgba(0,0,0,.28)';
      ctx.beginPath(); ctx.ellipse(p.x,p.y,8,3.5,0,0,Math.PI*2); ctx.fill();   // тень на земле
      if(img) ctx.drawImage(img, p.x-sz/2, p.y-sz/2-sz*0.25, sz, sz*img.height/img.width);
      else { ctx.fillStyle='#4a4a44'; ctx.beginPath(); ctx.arc(p.x,p.y-sz*0.25,sz/2,0,Math.PI*2); ctx.fill(); }
      continue;
    }
    ctx.fillStyle='#e8d8a8';
    ctx.strokeStyle='rgba(60,40,10,.8)';
    ctx.beginPath(); ctx.arc(p.x,p.y,3,0,Math.PI*2); ctx.fill(); ctx.stroke();
  }

  // взрывы ядер Канонирской башни: оранжевая вспышка + дым
  for(const bo of G.booms){
    const t=bo.t/0.45;                       // 0..1
    const r=6+30*t;
    ctx.globalAlpha=(1-t)*0.85;
    const g=ctx.createRadialGradient(bo.x,bo.y,1,bo.x,bo.y,r);
    g.addColorStop(0,'#fff2b0'); g.addColorStop(0.45,'#ff8a2a'); g.addColorStop(1,'rgba(60,50,45,0)');
    ctx.fillStyle=g;
    ctx.beginPath(); ctx.arc(bo.x,bo.y,r,0,Math.PI*2); ctx.fill();
    ctx.globalAlpha=(1-t)*0.35;
    ctx.fillStyle='#6d6259';
    ctx.beginPath(); ctx.arc(bo.x,bo.y-6-10*t,r*0.8,0,Math.PI*2); ctx.fill();
    ctx.globalAlpha=1;
  }

  // разрушения: разлётающиеся осколки и пыль (над сущностями, ~1с)
  if(G.shards){
    for(const s of G.shards){
      ctx.globalAlpha=clamp(1-s.t/1.1,0,1);
      ctx.fillStyle=s.c;
      ctx.beginPath(); ctx.arc(s.x,s.y,s.r,0,Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha=1;
  }
  if(G.puffs){
    for(const p of G.puffs){
      ctx.globalAlpha=clamp(1-p.t/1.2,0,1)*0.4;
      ctx.fillStyle='#b9b1a2';
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha=1;
  }

  // призраки постройки
  if(Game.buildMode && Game.hoverTile){
    const type=Game.buildMode, def=BUILD[type];
    const {tx,ty}=Game.hoverTile;
    const ok=canPlace(0,type,tx,ty) && canAfford(0,def.cost);
    ctx.globalAlpha=.75;
    drawBuildingSprite(ctx,type,tx,ty,ok?'rgba(80,255,120,.45)':'rgba(255,70,60,.5)');
    ctx.globalAlpha=1;
  }

  // маркеры приказов
  for(const f of G.floaties){
    if(f.marker){
      const a=clamp(f.life/0.9,0,1);
      ctx.strokeStyle=f.marker==='attack'?`rgba(255,80,60,${a})`:`rgba(120,255,140,${a})`;
      ctx.lineWidth=2.5;
      ctx.beginPath(); ctx.arc(f.x,f.y,(1-a)*26+8,0,Math.PI*2); ctx.stroke();
    }
  }

  // всплывающий текст (числа урона ≥40 — крупнее: «ощутимый удар» виден сразу)
  ctx.textAlign='center';
  for(const f of G.floaties){
    if(f.marker) continue;
    const a=clamp(f.life,0,1);
    const big=f.big&&f.life>0.5;
    ctx.font=big?'bold 19px Segoe UI':'bold 13px Segoe UI';
    ctx.fillStyle=f.color; ctx.globalAlpha=a;
    const yy=f.y-(1.1-f.life)*26;
    ctx.strokeStyle='rgba(0,0,0,.7)'; ctx.lineWidth=3; ctx.strokeText(f.text,f.x,yy);
    ctx.fillText(f.text,f.x,yy);
    ctx.globalAlpha=1;
  }
  ctx.font='bold 13px Segoe UI';

  // туман войны поверх мира
  drawFog(ctx);

  // ночь: синий тон поверх мира и тумана (экранный слой — кнопки/текст — не трогает)
  const nk = nightFactor();
  if(nk>0.01){ ctx.fillStyle=`rgba(14,22,52,${(0.42*nk).toFixed(3)})`; ctx.fillRect(-O.x-2000,-O.y-2000,RENDER.ground.width+4000,RENDER.ground.height+4000); }

  // экранный слой: рамка выделения
  ctx.setTransform(1,0,0,1,0,0);
  drawWeather(ctx, cv);   // погода поля: дождь/туман — экранная вуаль под интерфейсом
  if(Game.drag){
    const d=Game.drag;
    ctx.strokeStyle='rgba(120,255,150,.95)'; ctx.lineWidth=1.5;
    ctx.fillStyle='rgba(120,255,150,.12)';
    ctx.fillRect(d.x0,d.y0,d.x1-d.x0,d.y1-d.y0);
    ctx.strokeRect(d.x0,d.y0,d.x1-d.x0,d.y1-d.y0);
  }
  drawDragonWarnings(ctx);   // стрелки к краю экрана: к вашему замку летит дракон
  drawBanner(ctx);           // плашка фазы: ОСАДА / ШТУРМ / прорыв / отбой
  drawMinimap();
}

/* ---------- туман ---------- */
function drawFog(ctx){
  const p=G.players[0];
  const cam=Game.cam;
  // видимый диапазон тайлов: прямоугольник экрана в изометрии — это РОМБ в
  // координатах тайлов, поэтому берём все 4 угла экрана (иначе туман ложится полосой)
  const hw=(window.innerWidth/2)/cam.zoom + TW, hh=(window.innerHeight/2)/cam.zoom + TH*4;
  let mnx=Infinity,mxx=-Infinity,mny=Infinity,mxy=-Infinity;
  const cs=[[cam.x-hw,cam.y-hh],[cam.x+hw,cam.y-hh],[cam.x-hw,cam.y+hh],[cam.x+hw,cam.y+hh]];
  for(const c of cs){
    const t=pxToTile(c[0],c[1]);
    if(t.x<mnx)mnx=t.x; if(t.x>mxx)mxx=t.x;
    if(t.y<mny)mny=t.y; if(t.y>mxy)mxy=t.y;
  }
  const x0=clamp(Math.floor(mnx)-1,0,MAP-1), x1=clamp(Math.ceil(mxx)+1,0,MAP-1);
  const y0=clamp(Math.floor(mny)-1,0,MAP-1), y1=clamp(Math.ceil(mxy)+1,0,MAP-1);
  for(let ty=y0;ty<=y1;ty++) for(let tx=x0;tx<=x1;tx++){
    const i=ty*MAP+tx;
    if(p.fogVisible[i]) continue;
    const explored=p.fogExplored[i];
    const c=tileToPx(tx,ty);
    ctx.beginPath();
    ctx.moveTo(c.x,c.y-2); ctx.lineTo(c.x+TW/2+2,c.y+TH/2); ctx.lineTo(c.x,c.y+TH+2); ctx.lineTo(c.x-TW/2-2,c.y+TH/2);
    ctx.closePath();
    ctx.fillStyle=explored?'rgba(8,10,14,.5)':'rgba(4,6,9,.96)';
    ctx.fill();
  }
}

/* ---------- здания ---------- */
function footprintPath(ctx,tx,ty,fp){
  const T=tileToPx;
  const a=T(tx,ty), b=T(tx+fp,ty), c=T(tx+fp,ty+fp), d=T(tx,ty+fp);
  ctx.beginPath();
  ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.lineTo(c.x,c.y); ctx.lineTo(d.x,d.y); ctx.closePath();
}
// нижний (передний) угол ромба фундаментa: точка опоры спрайта и ключ сортировки
function buildingBase(b){ return tileToPx(b.tx+b.fp, b.ty+b.fp).y; }
/* Погода (ТЗ-12) — экранный слой поверх мира, под интерфейс. Дождь: косые
   штрихи, «падают» по G.time (на паузе замирают — честно). Туман: молочная
   вуаль с медленными сгустками. Без аллокаций на кадр. */
function drawWeather(ctx, cv){
  const w=G && G.weather; if(!w || w.kind==='clear') return;
  const W=cv.width, H=cv.height;
  if(w.kind==='fog'){
    ctx.fillStyle='rgba(214,220,226,0.34)'; ctx.fillRect(0,0,W,H);
    // пара «сгустков», ползущих по экрану
    for(let k=0;k<3;k++){
      const t=G.time*0.03+k*1.7;
      const x=(Math.sin(t)*0.5+0.5)*W, y=(Math.cos(t*0.7+k)*0.5+0.5)*H;
      const g=ctx.createRadialGradient(x,y,0,x,y,W*0.28);
      g.addColorStop(0,'rgba(230,234,240,0.20)'); g.addColorStop(1,'rgba(230,234,240,0)');
      ctx.fillStyle=g; ctx.fillRect(x-W*0.28,y-W*0.28,W*0.56,W*0.56);
    }
    return;
  }
  if(w.kind==='rain'){
    ctx.strokeStyle='rgba(150,180,210,0.5)'; ctx.lineWidth=1.4;
    ctx.beginPath();
    const fall=(G.time*620)%46, drift=fall*0.35;
    for(let y=-46+fall; y<H; y+=46){
      for(let x=((y*97)%64)+drift%64-64; x<W+40; x+=64){
        ctx.moveTo(x,y); ctx.lineTo(x-11,y+22);
      }
    }
    ctx.stroke();
    ctx.fillStyle='rgba(30,44,60,0.10)'; ctx.fillRect(0,0,W,H);   // лёгкое похолодание кадра
  }
}
/* ширина спрайта здания по типу и фундаменту — общая для постройки/призрака/гибели */
function bldW(type,fp){ return TW*fp*(type==='keep'?1.25:(type==='wall'?1.1:((type==='tower'||type==='cannon')?1.12:(type==='siege'?1.6:(type==='barracks'?1.26:(type==='house'?0.945:(type==='farm'?1.155:1.05))))))); }
function drawBuildingSprite(ctx,type,tx,ty,tint){
  const def=BUILD[type];
  const img=imgOf((Game.wallRot&&def.img2) ? def.img2 : def.img);   // поворот стены на 90°
  const cc=tileToPx(tx+(def.fp-1)/2, ty+(def.fp-1)/2);
  const baseX=cc.x, baseY=tileToPx(tx+def.fp,ty+def.fp).y;   // стоим на переднем угле
  const w=bldW(type,def.fp);   // хижина −10%, ферма +10%
  // подсветка клетки
  footprintPath(ctx,tx,ty,def.fp);
  ctx.fillStyle=tint; ctx.fill();
  if(img){
    const h=w*img.height/img.width;
    ctx.globalAlpha=0.7;
    ctx.save();
    if(def.flip){ ctx.translate(baseX,0); ctx.scale(-1,1); ctx.translate(-baseX,0); }
    ctx.drawImage(img, baseX-w/2, baseY-h+2, w, h);
    ctx.restore();
    ctx.globalAlpha=1;
  }
}
/* Анимация смерти здания (Ф-13): спрайт проседает в землю, слегка трясётся,
   темнеет и тает за DIE_TIME; дым из-под него идёт в G.puffs, щебень оседает
   в settleRubble (sim.js). Данные — снимок G.dying (здание уже удалено). */
function drawDying(ctx,d){
  const def=BUILD[d.type];
  const img=imgOf(def.frames?def.img:(d.rot&&def.img2?def.img2:def.img));
  const cc=tileToPx(d.tx+(d.fp-1)/2, d.ty+(d.fp-1)/2);
  const baseX=cc.x, baseY=tileToPx(d.tx+d.fp,d.ty+d.fp).y;
  const p=Math.min(1,d.t/DIE_TIME);                 // 0..1 прогресс обвала
  const w=bldW(d.type,d.fp);
  ctx.globalAlpha=p<0.7?1:1-(p-0.7)/0.3;            // тает в последние 30%
  if(img){
    const h=w*img.height/img.width*(1-p*p*0.92);     // проседает (ускоряясь — обвал)
    const shake=p<0.35?Math.sin(d.t*42)*2.2*(0.35-p)/0.35:0;   // дрожь в первые мгновения
    ctx.save();
    if(def.flip){ ctx.translate(baseX,0); ctx.scale(-1,1); ctx.translate(-baseX,0); }
    ctx.drawImage(img, baseX-w/2+shake, baseY-h+2, w, h);
    ctx.restore();
  } else {
    ctx.fillStyle=d.owner===0?'#536e83':'#95564c';
    footprintPath(ctx,d.tx,d.ty,d.fp);
    ctx.save(); ctx.translate(0,-(1-p)*6); ctx.fill(); ctx.restore();
  }
  ctx.globalAlpha=1;
}
function drawBuilding(ctx,b,vis){
  const def=BUILD[b.type];
  // башня (лист tower4): f0 без лучников / f1 / f2 / f3 — по числу лучников в
  // гарнизоне (вмещает до 3 — см. garrisonCap); ворота: закрытые/открытые
  const img=def.frames ? (b.type==='tower' ? imgOf('tower4_f'+Math.min(3,towerGarrison(b)))
                       : b.type==='cannon' ? imgOf(b._anim>0?'cannon_f1':'cannon_f0')   // кадр выстрела
                                            : imgOf(b.open?'gate_f1':'gate_f0'))
                       : imgOf(b.rot&&def.img2 ? def.img2 : def.img);   // поворот стены на 90°
  const cc=tileToPx(b.tx+(b.fp-1)/2, b.ty+(b.fp-1)/2);
  const baseX=cc.x, baseY=tileToPx(b.tx+b.fp,b.ty+b.fp).y;   // основание — передний угол фундамента
  const w=bldW(b.type,b.fp);   // хижина −10%, ферма +10%
  ctx.globalAlpha=vis?1:0.55;
  if(img){
    const h=w*img.height/img.width;
    ctx.save();
    if(def.flip){ ctx.translate(baseX,0); ctx.scale(-1,1); ctx.translate(-baseX,0); }
    ctx.drawImage(img, baseX-w/2, baseY-h+2, w, h);
    ctx.restore();
  } else {
    footprintPath(ctx,b.tx,b.ty,b.fp);
    ctx.fillStyle=b.owner===0?'#536e83':'#95564c';
    ctx.fill();
    if(def.glyph){   // здание без спрайта: различающий глиф (напр. Кузница ⚒)
      ctx.font=`${Math.round(TW*0.55)}px serif`;
      ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillStyle='rgba(255,255,255,.92)';
      ctx.fillText(def.glyph, baseX, baseY-w*0.30);
    }
  }
  if(!b.built){
    // леса стройки
    ctx.strokeStyle='rgba(255,220,120,.9)'; ctx.lineWidth=2;
    ctx.strokeRect(baseX-w*0.4, baseY-w*0.32, w*0.8, w*0.32);
    ctx.fillStyle='rgba(0,0,0,.45)'; ctx.fillRect(baseX-w*0.35, baseY-w*0.44, w*0.7, 5);
    ctx.fillStyle='#ffd77a'; const fr=1-b.buildLeft/BUILD[b.type].time;
    ctx.fillRect(baseX-w*0.35, baseY-w*0.44, w*0.7*fr, 5);
  } else if(b.upT>0){
    // усиление строится (FORT_UP_TIME секунд) — тот же прогресс-бар над зданием
    ctx.fillStyle='rgba(0,0,0,.45)'; ctx.fillRect(baseX-w*0.32, baseY-w*0.52, w*0.64, 5);
    ctx.fillStyle='#7ab6ff'; ctx.fillRect(baseX-w*0.32, baseY-w*0.52, w*0.64*(1-b.upT/FORT_UP_TIME), 5);
  }
  if(b.hp<b.maxHp){
    const fr=b.hp/b.maxHp;
    ctx.fillStyle='rgba(0,0,0,.6)'; ctx.fillRect(baseX-w*0.32, baseY-w*(b.type==='keep'?0.86:0.5)-14, w*0.64, 5);
    ctx.fillStyle=fr>0.5?'#7de07d':fr>0.25?'#ffd35e':'#ff6b5e';
    ctx.fillRect(baseX-w*0.32, baseY-w*(b.type==='keep'?0.86:0.5)-14, w*0.64*fr, 5);
  }
  // рабочие места (ферма): точки над зданием — пусто=тёмный контур, занят=зелёная.
  // Пустая ферма без подписи выглядела сломанной; теперь видно «некем пахать». (Ф-12)
  if(b.built && BUILD[b.type].workers){
    const wm=BUILD[b.type].workers, wn=freeWorkersAt(b);
    const topY=baseY-w*0.5-14-(b.hp<b.maxHp?8:0);
    for(let i=0;i<wm;i++){
      const px=baseX-(wm-1)*4+i*8;
      ctx.beginPath(); ctx.arc(px, topY, 2.8, 0, Math.PI*2);
      if(i<wn){ ctx.fillStyle='#7de07d'; ctx.fill(); }
      else { ctx.fillStyle='rgba(0,0,0,.35)'; ctx.fill(); }
      ctx.strokeStyle=wn?'rgba(0,0,0,.5)':'#ffcf5e'; ctx.lineWidth=wn?1:1.4; ctx.stroke();
    }
  }
  // уровни усиления башни/канонирки: точки над зданием (не при полном HP — там бар)
  if(b.up>0 && (b.type==='tower'||b.type==='cannon')){
    const topY=baseY-w*(0.5)-14-(b.hp<b.maxHp?8:0);
    for(let i=0;i<b.up;i++){
      ctx.fillStyle='#ffd77a'; ctx.strokeStyle='rgba(0,0,0,.6)'; ctx.lineWidth=1;
      ctx.beginPath(); ctx.arc(baseX-(b.up-1)*4+i*8, topY, 2.6, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    }
  }
  if(Game.sel.includes(b.id)){
    ctx.strokeStyle='#7affc0'; ctx.lineWidth=2;
    footprintPath(ctx,b.tx,b.ty,b.fp);
    ctx.stroke();
  }
  ctx.globalAlpha=1;
}

/* ---------- юниты (анимация: стоит / идёт / атакует) ---------- */
/* ---------- тонировка спрайтов (враги — красные) ---------- */
RENDER.tintCache={};
function getTintedFrame(cacheKey, img, color){
  color=color||'rgba(226,66,52,.38)';
  const ck=cacheKey+'|'+color;
  if(RENDER.tintCache[ck]) return RENDER.tintCache[ck];
  const cv=document.createElement('canvas'); cv.width=img.width; cv.height=img.height;
  const c=cv.getContext('2d');
  c.drawImage(img,0,0);
  // по силуэту: source-atop трогает только непрозрачные пиксели,
  // альфа (контур юнита) сохраняется
  c.globalCompositeOperation='source-atop';
  c.fillStyle=color;   /* враги — красный, нейтралы — фиолетовый */
  c.fillRect(0,0,cv.width,cv.height);
  RENDER.tintCache[ck]=cv;
  return cv;
}
function drawUnit(ctx,u){
  const def=UNIT[u.type];
  const frames=MANIFEST[def.sprite] && MANIFEST[def.sprite].frames;
  const h=RENDER.unitH[u.type];
  const sel=Game.sel.includes(u.id);
  const neutral = u.owner===2;
  const enemy = u.owner===1;
  // тень + эллипс выделения
  if(sel){ ctx.fillStyle=enemy?'rgba(255,120,110,.28)':neutral?'rgba(200,150,255,.28)':'rgba(110,255,170,.28)'; ctx.strokeStyle=enemy?'rgba(255,150,140,.95)':neutral?'rgba(210,170,255,.95)':'rgba(140,255,190,.95)'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.ellipse(u.x,u.y,h*0.42,h*0.18,0,0,Math.PI*2); ctx.fill(); ctx.stroke(); }
  else { ctx.fillStyle='rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(u.x,u.y,h*0.36,h*0.14,0,0,Math.PI*2); ctx.fill(); }

  if(frames){
    const fi=clamp(u.frame|0,0,frames.length-1);
    let key=frames[fi].file;
    let srcImg=imgOf(key);
    if(!srcImg && fi!==0){
      key=frames[0].file;
      srcImg=imgOf(key);
    }
    // враги — красные, нейтралы (разбойники) — фиолетовые
    const img=(srcImg && (enemy||neutral)) ? getTintedFrame(key, srcImg, neutral?'rgba(150,96,208,.40)':undefined) : srcImg;
    if(img){
      // ЕДИНЫЙ масштаб для всех кадров спрайта: берём из опорного кадра (idle, f0),
      // иначе высокий кадр «замах молотом» сжимает тело, а низкий «удар» — раздувает
      // (тело пульсирует при работе/атаке). Поднимаем масштаб по idle, а привязку
      // делаем по стопам (низ бокса кадра к земле) — оружие просто выходит выше.
      const refH=(frames[0].h||img.height);
      const sc=h/refH;
      const fw=img.width*sc, fh=img.height*sc;
      const footPad=4;
      ctx.save();
      const flip = def.flip ? u.facing>0 : u.facing<0;
      if(flip){ ctx.translate(u.x,0); ctx.scale(-1,1); ctx.translate(-u.x,0); }
      ctx.drawImage(img, u.x-fw/2, u.y+footPad-fh, fw, fh);
      ctx.restore();
    } else {
      ctx.fillStyle=enemy?'#ff8c7a':neutral?'#c79bf2':'#cfe8ff';
      ctx.beginPath(); ctx.arc(u.x,u.y-h*0.2,h*0.12,0,Math.PI*2); ctx.fill();
    }
  }
  // HP-бар над юнитом: военные — ВСЕГДА (в бою важно видеть состояние всего
  // отряда сразу), крестьяне — только повреждённые (поле не пестрит).
  const showHp = u.hp<u.maxHp || (!def.worker && !u.flying);
  if(showHp){
    const fr=clamp(u.hp/u.maxHp,0,1), bw=u.type==='ram'||u.type==='catapult'?32:26;
    const by=u.y-h-10;
    ctx.fillStyle='rgba(0,0,0,.55)'; ctx.fillRect(u.x-bw/2-1,by-1,bw+2,6);   // обводка
    ctx.fillStyle='rgba(12,14,10,.85)'; ctx.fillRect(u.x-bw/2,by,bw,4);       // фон-«желобок»
    ctx.fillStyle=fr>0.6?'#7de07d':fr>0.3?'#ffd35e':'#ff6b5e';
    ctx.fillRect(u.x-bw/2,by,bw*fr,4);
    ctx.strokeStyle='rgba(0,0,0,.45)'; ctx.lineWidth=1; ctx.strokeRect(u.x-bw/2,by,bw,4);
  }
  // индикатор ноши у крестьянина
  if(u.carry&&u.carry.amt){ ctx.fillStyle='#ffe9b0'; ctx.beginPath(); ctx.arc(u.x+10,u.y-h-2,3.5,0,Math.PI*2); ctx.fill(); }
  // метка отряда управления (Ctrl+1..9): цифра в кружке справа от юнита
  if(u.owner===0){
    const gk=unitGroupKey(u.id);
    if(gk){
      const gx=u.x+h*0.42, gy=u.y-h*0.78;
      ctx.fillStyle='rgba(20,14,6,.85)'; ctx.beginPath(); ctx.arc(gx,gy,7,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='#ffd77a'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.arc(gx,gy,7,0,Math.PI*2); ctx.stroke();
      ctx.fillStyle='#ffe9b0'; ctx.font='bold 9px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText(gk,gx,gy+0.5); ctx.textAlign='start'; ctx.textBaseline='alphabetic';
    }
  }
}
// id юнита -> клавиша его отряда ('1'..'9') или null
function unitGroupKey(id){
  for(const k in Game.groups) if(Game.groups[k].includes(id)) return k;
  return null;
}

/* ---------- нейтральные цели: флаг каменоломни, лагерь разбойников ---------- */
/* Дракон: логика/дистанции — по «теневой» точке на земле; спрайт рисуется над
   тенью (Y −90px) + синусоидальное парение ±6px; сортировка Y его не держит. */
function drawDragon(ctx,u){
  const frames=MANIFEST.dragon && MANIFEST.dragon.frames;
  const h=RENDER.unitH.dragon||90;
  const bob=Math.sin(G.time*Math.PI)*3;   // парение ±6px, период 2с
  const dy=u.y-90+bob;
  if(frames){
    const fi=clamp(u.frame|0,0,frames.length-1);
    const srcImg=imgOf(frames[fi].file);
    const img=srcImg?getTintedFrame(frames[fi].file,srcImg,'rgba(226,66,52,.22)'):null;  // едва заметно теплее
    if(img){
      const refH=(frames[0].h||img.height);
      const sc=h/refH;
      const fw=img.width*sc, fh=img.height*sc;
      ctx.save();
      if(u.facing<0){ ctx.translate(u.x,0); ctx.scale(-1,1); ctx.translate(-u.x,0); }   // спрайт смотрит ВПРАВО — зеркалим при полёте влево
      ctx.drawImage(img, u.x-fw/2, dy-fh, fw, fh);
      ctx.restore();
    }
  }
  if(u.hp<u.maxHp){
    const fr=u.hp/u.maxHp, bw=44;
    ctx.fillStyle='rgba(0,0,0,.6)'; ctx.fillRect(u.x-bw/2, dy-h-12, bw, 5);
    ctx.fillStyle='#ff6b5e'; ctx.fillRect(u.x-bw/2, dy-h-12, bw*fr, 5);
  }
}
/* маркеры предупреждения у края экрана: к замку каждого игрока летит дракон */
function drawDragonWarnings(ctx){
  if(!G.dragonWarn||!G.dragonWarn.length) return;
  const cam=Game.cam, cv=RENDER.canvas;
  const hw=cv.width/2-40, hh=cv.height/2-40;
  for(const w of G.dragonWarn){
    if(w.pid!==0) continue;   // игроку — только про ЕГО замок
    const k=b0(0); if(!k) continue;
    const c=buildingCenter(k);
    const sx=(c.x-cam.x)*cam.zoom+cv.width/2, sy=(c.y-cam.y)*cam.zoom+cv.height/2;
    // стрелка к замку с края экрана
    let dx=sx-cv.width/2, dy=sy-cv.height/2;
    const m=Math.max(Math.abs(dx)/hw, Math.abs(dy)/hh);
    if(m<=1) continue;   // цель на экране — плашка над замком и так есть
    dx/=m*1; dy/=m*1; dx=dx/m; dy=dy/m;
    const ex=cv.width/2+dx, ey=cv.height/2+dy;
    const ang=Math.atan2(dy,dx);
    ctx.save(); ctx.translate(ex,ey); ctx.rotate(ang);
    ctx.fillStyle='rgba(255,90,60,.95)';
    ctx.beginPath(); ctx.moveTo(16,0); ctx.lineTo(-10,-9); ctx.lineTo(-10,9); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle='rgba(255,90,60,.95)'; ctx.font='bold 13px Segoe UI'; ctx.textAlign='center';
    ctx.fillText('🐉 ДРАКОН!', ex-Math.cos(ang)*26, ey-Math.sin(ang)*26+4);
  }
}
function drawRuinFlag(ctx,r){
  // основание-руины: серые обломки колонн
  ctx.fillStyle='rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.ellipse(r.x,r.y,26,11,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#8d8d84';
  ctx.fillRect(r.x-20,r.y-14,9,14); ctx.fillRect(r.x+8,r.y-10,9,10);
  ctx.fillStyle='#a3a39a';
  ctx.fillRect(r.x-20,r.y-17,9,4);  ctx.fillRect(r.x+8,r.y-13,9,3);
  ctx.fillRect(r.x-6,r.y-6,12,6);
  // флагшток + флаг цвета владельца (серый — ничейный), при захвате — анимация удержания
  ctx.strokeStyle='#5a4324'; ctx.lineWidth=2.5;
  ctx.beginPath(); ctx.moveTo(r.x,r.y-16); ctx.lineTo(r.x,r.y-58); ctx.stroke();
  const col=r.owner===null?'#9a9a92':r.owner===0?'#59b7ff':'#ff5949';
  const wav=Math.sin(G.time*3)*3;
  ctx.fillStyle=col;
  ctx.beginPath(); ctx.moveTo(r.x,r.y-58); ctx.lineTo(r.x+26,r.y-52+wav); ctx.lineTo(r.x,r.y-44); ctx.closePath(); ctx.fill();
  // прогресс захвата — дуга над флагом
  if(r.holdPid!==null && r.hold>0 && r.owner!==r.holdPid){
    ctx.strokeStyle=r.holdPid===0?'#7fd4ff':'#ff9d8f'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(r.x,r.y-66,10,-Math.PI/2,-Math.PI/2+Math.PI*2*clamp(r.hold/RUIN_HOLD,0,1)); ctx.stroke();
  }
}
function drawBanditCamp(ctx,b){
  ctx.fillStyle='rgba(0,0,0,.22)';
  ctx.beginPath(); ctx.ellipse(b.x,b.y,52,22,0,0,Math.PI*2); ctx.fill();
  // палатки
  for(const [ox,oy,w] of [[-30,-6,26],[24,-2,22],[-2,-20,20]]){
    ctx.fillStyle='#6b4a2e';
    ctx.beginPath(); ctx.moveTo(b.x+ox-w/2,b.y+oy); ctx.lineTo(b.x+ox,b.y+oy-w*0.8); ctx.lineTo(b.x+ox+w/2,b.y+oy); ctx.closePath(); ctx.fill();
    ctx.fillStyle='#3a2716';
    ctx.beginPath(); ctx.moveTo(b.x+ox-4,b.y+oy); ctx.lineTo(b.x+ox,b.y+oy-w*0.5); ctx.lineTo(b.x+ox+4,b.y+oy); ctx.closePath(); ctx.fill();
  }
  // костёр
  const fl=1+Math.sin(G.time*7)*0.2;
  ctx.fillStyle='#ff9a3c';
  ctx.beginPath(); ctx.ellipse(b.x,b.y-6,5*fl,8*fl,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#ffd77a';
  ctx.beginPath(); ctx.ellipse(b.x,b.y-5,2.5*fl,4.5*fl,0,0,Math.PI*2); ctx.fill();
}
/* Осадный лагерь бота (фаза ОСАДЫ): красный шатёр, костёр, знамя; при штурме
   знамя «трепещет» быстрее. Рисуются на земле: декор вокруг точки сбора. */
function drawSiegeCamp(ctx,rt,assault){
  const p=tileToPx(rt[0],rt[1]); const x=p.x, y=p.y+TH/2;
  ctx.fillStyle='rgba(0,0,0,.22)';
  ctx.beginPath(); ctx.ellipse(x,y,44,18,0,0,Math.PI*2); ctx.fill();
  // частокол из кольев по периметру стоянки
  ctx.strokeStyle='#5a4324'; ctx.lineWidth=3;
  for(let a=0;a<10;a++){
    const ang=a/10*Math.PI*2;
    const kx=x+Math.cos(ang)*40, ky=y+Math.sin(ang)*17;
    ctx.beginPath(); ctx.moveTo(kx,ky); ctx.lineTo(kx,ky-9); ctx.stroke();
  }
  // шатёр с красным стягом — «это лагерь противника»
  ctx.fillStyle='#7d3b2e';
  ctx.beginPath(); ctx.moveTo(x-20,y); ctx.lineTo(x,y-26); ctx.lineTo(x+20,y); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#4a2118';
  ctx.beginPath(); ctx.moveTo(x-5,y); ctx.lineTo(x,y-14); ctx.lineTo(x+5,y); ctx.closePath(); ctx.fill();
  // древко со знаменем (при штурме — трепещет вдвое живее)
  ctx.strokeStyle='#3a2716'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(x,y-26); ctx.lineTo(x,y-46); ctx.stroke();
  const wav=Math.sin(G.time*(assault?10:3))*3;
  ctx.fillStyle='#ff5949';
  ctx.beginPath(); ctx.moveTo(x,y-46); ctx.lineTo(x+20,y-41+wav); ctx.lineTo(x,y-35); ctx.closePath(); ctx.fill();
  // костёр
  const fl=1+Math.sin(G.time*9)*0.25;
  ctx.fillStyle='#ff9a3c';
  ctx.beginPath(); ctx.ellipse(x+16,y-3,4*fl,6.5*fl,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#ffd77a';
  ctx.beginPath(); ctx.ellipse(x+16,y-2.5,2*fl,3.5*fl,0,0,Math.PI*2); ctx.fill();
}
/* Сундук сокровищ: закрытый (f0) ждёт; как только свои удержали CHEST_HOLD —
   крышка взлетает (f1) навсегда, из-под неё поблёскивает золото. Пока идёт
   стойка — над сундуком дуга прогресса (как у флага каменоломни). */
function drawTreasure(ctx,c){
  const w=30;
  const img=imgOf(c.opened?'treasure_f1':'treasure_f0');
  ctx.fillStyle='rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.ellipse(c.x,c.y,w*0.5,w*0.2,0,0,Math.PI*2); ctx.fill();
  if(img){
    const h=w*img.height/img.width;
    ctx.drawImage(img, c.x-w/2, c.y-h+3, w, h);
  } else {
    ctx.fillStyle='#8a5a2b'; ctx.fillRect(c.x-w/2,c.y-16,w,16);
    ctx.fillStyle='#d8a53a'; ctx.fillRect(c.x-w/2,c.y-6,w,3);
  }
  // поблёскивание золота у открытого сундука
  if(c.opened){
    const tw=Math.abs(Math.sin(G.time*2.2));
    ctx.fillStyle='rgba(255,225,130,'+(0.25+0.35*tw).toFixed(2)+')';
    ctx.beginPath(); ctx.arc(c.x,c.y-w*0.28,w*0.16,0,Math.PI*2); ctx.fill();
  } else if(c.holdPid!==null && c.hold>0){
    ctx.strokeStyle=c.holdPid===0?'#7fd4ff':'#ff9d8f'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(c.x,c.y-w*0.62,10,-Math.PI/2,-Math.PI/2+Math.PI*2*clamp(c.hold/CHEST_HOLD,0,1)); ctx.stroke();
  }
}
/* ---------- плашка фазы партии (ОСАДА / прорыв / снятие осады) ---------- */
function drawBanner(ctx){
  const b=G.banner; if(!b) return;
  const age=G.time-b.t0;
  if(age>=b.dur){ G.banner=null; return; }
  const cv=RENDER.canvas;
  const tIn=0.35, out=0.6;
  let a=1;
  if(age<tIn) a=age/tIn;
  else if(b.dur-age<out) a=(b.dur-age)/out;
  const slide=(1-Math.min(1,age/tIn))*-24;
  ctx.save();
  ctx.globalAlpha=clamp(a,0,1);
  ctx.font='bold 30px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
  const w=ctx.measureText(b.text).width+90;
  const cx=cv.width/2, cy=cv.height*0.17+slide;
  const g=ctx.createLinearGradient(cx-w/2,cy,cx+w/2,cy);
  g.addColorStop(0,'rgba(10,12,16,0)'); g.addColorStop(0.18,'rgba(10,12,16,.82)');
  g.addColorStop(0.82,'rgba(10,12,16,.82)'); g.addColorStop(1,'rgba(10,12,16,0)');
  ctx.fillStyle=g; ctx.fillRect(cx-w/2,cy-26,w,52);
  ctx.fillStyle=b.color; ctx.font='bold 30px Segoe UI';
  ctx.strokeStyle='rgba(0,0,0,.85)'; ctx.lineWidth=4;
  ctx.strokeText(b.text,cx,cy); ctx.fillText(b.text,cx,cy);
  ctx.restore();
}
/* ---------- миникарта ---------- */
const MINI_COLORS=['#4e7a35','#7a6a2c','#2f5c22','#8b8b8b','#5d7f9e','#2c5871'];
function drawMinimap(){
  const MW=RENDER.mini.width, mc=RENDER.mctx, S=MW/MAP;   // масштаб из фактического размера канваса
  mc.clearRect(0,0,MW,MW);
  const p=G.players[0];
  for(let ty=0;ty<MAP;ty++) for(let tx=0;tx<MAP;tx++){
    const i=ty*MAP+tx;
    if(!p.fogExplored[i]){ mc.fillStyle='#05070a'; }
    else mc.fillStyle=MINI_COLORS[G.map[i]];
    mc.fillRect(tx*S,ty*S,Math.ceil(S),Math.ceil(S));
  }
  // здания и юниты (Ф-3): тон зависит от здоровья — на мини-карте видно не только
  // «где что стоит», но и «что сейчас держит / где пробивают»: целое — синий/
  // красный, раненое — жёлтое, при смерти — багровое
  const hpTint=frac=>frac>0.6?null:(frac>0.3?'#ffd35e':'#ff4030');
  for(const b of G.buildings){
    const i=b.ty*MAP+b.tx;
    if(!p.fogExplored[i]) continue;
    mc.fillStyle=hpTint(b.hp/b.maxHp)||(b.owner===0?'#59b7ff':'#ff5949');
    const s=b.fp*Math.ceil(S);
    mc.fillRect(b.tx*S,b.ty*S,s,s);
  }
  for(const u of G.units){
    if(u.garrisonB) continue;
    const t=pxToTile(u.x,u.y); const ti=Math.round(t.y)*MAP+Math.round(t.x);
    if(ti<0||ti>=MAP*MAP) continue;
    if(u.owner!==0 && !p.fogVisible[ti]) continue;
    mc.fillStyle=hpTint(u.hp/u.maxHp)||(u.owner===0?(u.type==='peasant'?'#cfe8ff':'#3f8cff'):(u.owner===2?'#c79bf2':'#ff8c7a'));
    mc.fillRect(Math.round(t.x*S)-1,Math.round(t.y*S)-1,u.type==='peasant'?2:3,u.type==='peasant'?2:3);
  }
  // нейтральные цели: каменоломня и лагерь
  for(const r of G.ruins){
    const i=r.ty*MAP+r.tx;
    if(!p.fogExplored[i]&&!p.fogVisible[i]) continue;
    mc.fillStyle=r.owner===null?'#d8d8cf':r.owner===0?'#59b7ff':'#ff5949';
    mc.fillRect(r.tx*S-1,r.ty*S-1,4,4);
  }
  if(G.bandits&&!G.bandits.cleared){
    const bt=pxToTile(G.bandits.x,G.bandits.y), bi=Math.round(bt.y)*MAP+Math.round(bt.x);
    if(bi>=0&&bi<MAP*MAP&&(p.fogExplored[bi]||p.fogVisible[bi])){ mc.fillStyle='#a05ce0'; mc.fillRect(Math.round(bt.x*S)-2,Math.round(bt.y*S)-2,5,5); }
  }
  // сундуки: золотая точка (открытый — тусклый, уже не цель)
  for(const c of G.treasures){
    const i=Math.round(c.ty)*MAP+Math.round(c.tx);
    if(i<0||i>=MAP*MAP||(!p.fogExplored[i]&&!p.fogVisible[i])) continue;
    mc.fillStyle=c.opened?'rgba(214,170,60,.45)':'#e8c14a';
    mc.fillRect(Math.round(c.tx*S)-2,Math.round(c.ty*S)-2,4,4);
  }
  // ТРЕВОГА: атакованные мои здания пульсируют красным кольцом (последний удар
  // < 6с назад) — видно, где именно идёт бой, даже если камера далеко
  {
    const pulse=0.5+0.5*Math.sin(G.time*7);
    for(const b of G.buildings){
      if(b.owner!==0||!b.built) continue;
      if(G.time-(b.lastHit||-99)>6) continue;
      const i=b.ty*MAP+b.tx; if(!p.fogExplored[i]) continue;
      const cx=(b.tx+(b.fp-0.5))*S, cy=(b.ty+(b.fp-0.5))*S;
      mc.strokeStyle=`rgba(255,60,40,${(0.45+0.55*pulse).toFixed(2)})`;
      mc.lineWidth=2; mc.beginPath(); mc.arc(cx,cy,4+2.6*pulse,0,Math.PI*2); mc.stroke();
    }
  }
  // осадный лагерь противника — виден по разведке; при штурме пульсирует
  if(G.siege && G.siege.phase!=='none' && G.siege.rally){
    const rt=G.siege.rally;
    if(p.fogExplored[clamp(rt[1],0,MAP-1)*MAP+clamp(rt[0],0,MAP-1)]||p.fogVisible[clamp(rt[1],0,MAP-1)*MAP+clamp(rt[0],0,MAP-1)]){
      const pulse=G.siege.phase==='assault'?(2.5+Math.sin(G.time*8)):3;
      mc.fillStyle='#ff3b2e'; mc.fillRect(rt[0]*S-pulse,rt[1]*S-pulse,pulse*2,pulse*2);
    }
  }
  // предупреждение о драконе, летящем к МОЕМУ замку: метка сквозь туман, пульсирует
  for(const w of (G.dragonWarn||[])){
    if(w.pid!==0) continue;
    const dr=G.units.find(u=>u.flying&&u._prey===0&&u.hp>0);
    const k=b0(0);
    if(dr){ const dt2=pxToTile(dr.x,dr.y); const pulse=1.5+Math.sin(G.time*8)*1;
      mc.fillStyle='rgba(255,90,60,.95)'; mc.fillRect(dt2.x*S-pulse,dt2.y*S-pulse,pulse*2,pulse*2); }
    else if(k){ mc.fillStyle='rgba(255,90,60,.9)'; mc.fillRect(k.tx*S-2,k.ty*S-2,5,5); }
  }
  // рамка камеры
  const cam=Game.cam;
  mc.strokeStyle='#fff'; mc.lineWidth=1.5;
  const viewW=(window.innerWidth/cam.zoom)/ (TW) ; // world px -> tile
  const tl=pxToTile(cam.x-window.innerWidth/2/cam.zoom, cam.y-window.innerHeight/2/cam.zoom);
  const br=pxToTile(cam.x+window.innerWidth/2/cam.zoom, cam.y+window.innerHeight/2/cam.zoom);
  mc.strokeRect(tl.x*S, tl.y*S, (br.x-tl.x)*S, (br.y-tl.y)*S);
}

/* ---------- координаты мыши ---------- */
function screenToWorld(mx,my){
  const cam=Game.cam;
  return {x:(mx-window.innerWidth/2)/cam.zoom+cam.x, y:(my-window.innerHeight/2)/cam.zoom+cam.y};
}
function screenToTile(mx,my){
  const w=screenToWorld(mx,my);
  const t=pxToTile(w.x,w.y-TH/2);   // с поправкой на центр ромба
  return {tx:Math.round(t.x), ty:Math.round(t.y), fx:t.x, fy:t.y};
}
function worldMarker(type,x,y){ G.floaties.push({x,y,marker:type,life:0.9}); }
