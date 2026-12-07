'use strict';
/* Одноразовый конвертер: img/tower4.png (лист 1672×941, RGB, белый фон, 4 башни
   + огрызок 5-го кадра на правом крае) → 4 файла assets/tower4_f0..f3.png
   (RGBA, alpha). Белый убирается flood fill ОТ РАМОК КАЖДОГО КАДРА (снимок
   вырезан с припуском 24px вокруг области чернил), поэтому внутренние белые
   детали башни не пропадают. Границы кадров найдены по пустым (полностью
   белым) столбцам листа. */
const fs=require('fs'),zlib=require('zlib');
const SRC='img/tower4.png';
const THRESH=238;

function chunks(buf){
  let p=8, ihdr=null, idat=[];
  while(p<buf.length){
    const len=buf.readUInt32BE(p); const type=buf.toString('ascii',p+4,p+8);
    const data=buf.subarray(p+8,p+8+len);
    if(type==='IHDR') ihdr={w:data.readUInt32BE(0),h:data.readUInt32BE(4),bd:data[8],ct:data[9]};
    if(type==='IDAT') idat.push(data);
    p+=12+len;
  }
  return {ihdr, idat:Buffer.concat(idat)};
}
function unfilter(raw,w,h,bpp){
  const stride=w*bpp, out=Buffer.alloc(h*stride);
  for(let y=0;y<h;y++){
    const f=raw[y*(stride+1)]; const line=raw.subarray(y*(stride+1)+1,(y+1)*(stride+1));
    const o=y*stride, prev=(y-1)*stride;
    for(let i=0;i<stride;i++){
      const a=i>=bpp?out[o+i-bpp]:0, b=y>0?out[prev+i]:0, c=(i>=bpp&&y>0)?out[prev+i-bpp]:0;
      let v=line[i];
      if(f===1) v+=a; else if(f===2) v+=b; else if(f===3) v+=(a+b)>>1;
      else if(f===4){ const p=a+b-c, pa=Math.abs(p-a), pb=Math.abs(p-b), pc=Math.abs(p-c);
        v+=(pa<=pb&&pa<=pc)?a:(pb<=pc?b:c); }
      out[o+i]=v&255;
    }
  }
  return out;
}
function crc32(buf){
  let c, table=crc32.t||(crc32.t=(()=>{const t=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})());
  c=0xFFFFFFFF; for(let i=0;i<buf.length;i++) c=table[(c^buf[i])&255]^(c>>>8);
  return (c^0xFFFFFFFF)>>>0;
}
function chunk(type,data){
  const len=Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t=Buffer.from(type,'ascii'); const crc=Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t,data])));
  return Buffer.concat([len,t,data,crc]);
}

const buf=fs.readFileSync(SRC);
const {ihdr,idat}=chunks(buf);
if(ihdr.bd!==8||ihdr.ct!==2) throw new Error('ожидан RGB8, получен bd='+ihdr.bd+' ct='+ihdr.ct);
const W=ihdr.w,H=ihdr.h;
const rgb=unfilter(zlib.inflateSync(idat),W,H,3);
const nearPx=(x,y)=>{const i=(y*W+x)*3;return rgb[i]>=THRESH&&rgb[i+1]>=THRESH&&rgb[i+2]>=THRESH;};

// 1. границы кадров: пустые (полностью белые) вертикальные полосы
const blank=x=>{ for(let y=0;y<H;y++) if(!nearPx(x,y)) return false; return true; };
const runs=[]; let s=-1;
for(let x=0;x<=W;x++){
  const b=x===W||blank(x);
  if(b&&s>=0){ if(x-s>=12) runs.push([s,x-1]); s=-1; }
  else if(!b&&s<0) s=x;
}
if(runs.length!==4) throw new Error('башен найдено '+runs.length+', ожидалось 4');
const frames=runs;
console.log('области чернил 4 кадров:',JSON.stringify(frames));

// 2. вертикальные границы по общему ряду чернил
let y0=H,y1=0;
for(let y=0;y<H;y++){ let any=false;
  for(const [a,bb] of frames){ for(let x=a;x<=bb;x+=2) if(!nearPx(x,y)){any=true;break;} if(any)break; }
  if(any){ if(y<y0)y0=y; if(y>y1)y1=y; } }
console.log('строки чернил:',y0,'-',y1);
const PAD=24, CY0=Math.max(0,y0-PAD), CY1=Math.min(H-1,y1+PAD);

// 3. по кадрам: вырез с припуском + flood fill прозрачности от РАМОК выреза,
//    затем ОБРЕЗКА по чернилам: столбцы — свои кадру, строки — общие всем кадрам
//    (общая базовая линия: башни при якоре «за основание» стоят на одном месте)
for(let k=0;k<4;k++){
  const [a,bb]=frames[k];
  const CX0=Math.max(0,a-PAD), CX1=Math.min(W-1,bb+PAD);
  const cw=CX1-CX0+1, ch=CY1-CY0+1;
  const out=Buffer.alloc(cw*ch*4);
  for(let y=0;y<ch;y++) for(let x=0;x<cw;x++){
    const si=((y+CY0)*W+(x+CX0))*3, di=(y*cw+x)*4;
    out[di]=rgb[si]; out[di+1]=rgb[si+1]; out[di+2]=rgb[si+2]; out[di+3]=255;
  }
  const near=(x,y)=>{const i=(y*cw+x)*4;return out[i]>=THRESH&&out[i+1]>=THRESH&&out[i+2]>=THRESH;};
  const vis=new Uint8Array(cw*ch); const q=[];
  for(let x=0;x<cw;x++){ if(near(x,0)){vis[x]=1;q.push(x);} if(near(x,ch-1)){const t=(ch-1)*cw+x;if(!vis[t]){vis[t]=1;q.push(t);}} }
  for(let y=0;y<ch;y++){ if(near(0,y)){const t=y*cw;if(!vis[t]){vis[t]=1;q.push(t);}} if(near(cw-1,y)){const t=y*cw+cw-1;if(!vis[t]){vis[t]=1;q.push(t);}} }
  let head=0, cleared=0;
  while(head<q.length){
    const t=q[head++]; const x=t%cw, yy=(t/cw)|0;
    out[t*4+3]=0; cleared++;
    if(x>0&&!vis[t-1]&&near(x-1,yy)){vis[t-1]=1;q.push(t-1);}
    if(x<cw-1&&!vis[t+1]&&near(x+1,yy)){vis[t+1]=1;q.push(t+1);}
    if(yy>0&&!vis[t-cw]&&near(x,yy-1)){vis[t-cw]=1;q.push(t-cw);}
    if(yy<ch-1&&!vis[t+cw]&&near(x,yy+1)){vis[t+cw]=1;q.push(t+cw);}
  }
  // контроль: чернила кадра остались непрозрачными
  let ink=0; for(let i=3;i<out.length;i+=4) if(out[i]===255) ink++;
  // обрезка: x — по своим чернилам кадра, y — по ОБЩИМ чернилам листа (базовая
  // линия одна для всех кадров: якорь спрайта в игре — за нижний край)
  let ax0=1e9,ax1=0;
  for(let x=0;x<cw;x++) for(let y=0;y<ch;y++) if(out[(y*cw+x)*4+3]>0){ if(x<ax0)ax0=x; if(x>ax1)ax1=x; break; }
  // строки — ОБЩИЕ для всех кадров (общие y0/y1 в координатах листа → в окно выреза):
  // общая базовая линия, чтобы якорь «за нижний край» не гулял между кадрами
  const ay0=Math.max(0,y0-CY0), ay1=Math.min(ch-1,y1-CY0);
  const tw2=ax1-ax0+1, th2=ay1-ay0+1;
  const cut=Buffer.alloc(tw2*th2*4);
  for(let y=0;y<th2;y++) out.copy(cut,y*tw2*4,((y+ay0)*cw+ax0)*4,((y+ay0)*cw+ax0+tw2)*4);
  const raw=Buffer.alloc(th2*(1+tw2*4));
  for(let y=0;y<th2;y++){ raw[y*(1+tw2*4)]=0; cut.copy(raw,y*(1+tw2*4)+1,y*tw2*4,(y+1)*tw2*4); }
  const ih=Buffer.alloc(13);
  ih.writeUInt32BE(tw2,0); ih.writeUInt32BE(th2,4); ih[8]=8; ih[9]=6;
  const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR',ih), chunk('IDAT',zlib.deflateSync(raw,{level:9})), chunk('IEND',Buffer.alloc(0))]);
  const dst='assets/tower4_f'+k+'.png';
  fs.writeFileSync(dst,png);
  console.log(dst, cw+'x'+ch, 'непрозр.пикселей', ink, (png.length/1024).toFixed(0)+'KB');
}
