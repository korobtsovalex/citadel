'use strict';
/* Одноразовый конвертер: med.png (RGB, белый фон) → RGBA с прозрачностью.
   Белый фон убирается «заливкой от краёв» (flood fill): прозрачными становятся
   только светло-белые пиксели, СОЕДИНЁННЫЕ с рамкой картинки. Белые кровати и
   бинты внутри палатки отделены контуром — остаются непрозрачными. */
const fs=require('fs'),zlib=require('zlib');
const SRC=process.argv[2], DST=process.argv[3]||process.argv[2];
const THRESH=238;

function chunks(buf){
  let p=8, ihdr=null, idat=[], out=[];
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
if(ihdr.bd!==8) throw new Error('bitdepth '+ihdr.bd);
const bpp=ihdr.ct===6?4:ihdr.ct===2?3:0;
if(!bpp) throw new Error('colortype '+ihdr.ct+' не поддерживается');
console.log('вход:',ihdr.w+'x'+ihdr.h,'colortype',ihdr.ct,'bpp',bpp);
const rgb=unfilter(zlib.inflateSync(idat),ihdr.w,ihdr.h,bpp);
const {w,h}=ihdr;
// RGBA выход
const out=Buffer.alloc(w*h*4);
for(let i=0;i<w*h;i++){
  out[i*4]=rgb[i*bpp]; out[i*4+1]=rgb[i*bpp+1]; out[i*4+2]=rgb[i*bpp+2]; out[i*4+3]=255;
}
// flood fill от рамки: near-white AND достижим с края
const near=(x,y)=>{const i=(y*w+x)*4;return out[i]>=THRESH&&out[i+1]>=THRESH&&out[i+2]>=THRESH;};
const vis=new Uint8Array(w*h);
const q=[];
for(let x=0;x<w;x++){ if(near(x,0)){vis[x]=1;q.push(x);} if(near(x,h-1)){const k=(h-1)*w+x;if(!vis[k]){vis[k]=1;q.push(k);}} }
for(let y=0;y<h;y++){ if(near(0,y)){const k=y*w;if(!vis[k]){vis[k]=1;q.push(k);}} if(near(w-1,y)){const k=y*w+w-1;if(!vis[k]){vis[k]=1;q.push(k);}} }
let head=0, cleared=0;
while(head<q.length){
  const k=q[head++]; const x=k%w, y=(k/w)|0;
  out[k*4+3]=0; cleared++;
  if(x>0&&!vis[k-1]&&near(x-1,y)){vis[k-1]=1;q.push(k-1);}
  if(x<w-1&&!vis[k+1]&&near(x+1,y)){vis[k+1]=1;q.push(k+1);}
  if(y>0&&!vis[k-w]&&near(x,y-1)){vis[k-w]=1;q.push(k-w);}
  if(y<h-1&&!vis[k+w]&&near(x,y+1)){vis[k+w]=1;q.push(k+w);}
}
console.log('прозрачно пикселей:',cleared,'из',w*h,'('+(cleared/(w*h)*100).toFixed(1)+'%)');
// проверка «внутреннего белого»: центр картинки должен остаться непрозрачным
const mi=((h>>1)*w+(w>>1))*4;
console.log('центр RGB=',out[mi],out[mi+1],out[mi+2],'A=',out[mi+3]);
// энкод RGBA: фильтр 0, deflate 9
const raw=Buffer.alloc(h*(1+w*4));
for(let y=0;y<h;y++){ raw[y*(1+w*4)]=0; out.copy(raw,y*(1+w*4)+1,y*w*4,(y+1)*w*4); }
const ih=Buffer.alloc(13);
ih.writeUInt32BE(w,0); ih.writeUInt32BE(h,4); ih[8]=8; ih[9]=6;
const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
  chunk('IHDR',ih), chunk('IDAT',zlib.deflateSync(raw,{level:9})), chunk('IEND',Buffer.alloc(0))]);
fs.writeFileSync(DST,png);
console.log('записано:',DST,(png.length/1024/1024).toFixed(2),'MB');
