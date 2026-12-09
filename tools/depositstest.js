'use strict';
/* Истощение месторождений (регрессия).
   1. Выработанный тайл исчезает с карты: deposit→0, тайл→луг (drainTile в sim.js).
   2. Рабочие у лесопилки вырубают массив ЦЕЛИКОМ и за каждое 60-секундное окно
      лес ПРИРАСТАЕТ в запас — ни одного мёртвого окна (ни залипания, ни простоя).
   3. После истощения «зомби-приказов» на несуществующий лес не остаётся.
   Геометрия реалистична: лес ВНЕ блокирующего кольца донжона, у каждого дерева
   есть ортогональный проходимый сосед (iso 35px — внутри радиуса добычи).
   Лес внутри кольца — вырожденная зона (все подходы диагональные, 64px > радиуса
   56px, A* зацикливается) — так genMap не делает, в тесте так делать нельзя.
   Детерминирован: фиксированная поляна, фон заглушён (бот, драконы, крестьяне). */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
const _els={};
global.document={getElementById:id=>(_els[id]=_els[id]||mkEl()),createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[],mission:null};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;
setMapSize('small');
// Детерминированная поляна: ПЛОСКИЙ луг вместо genMap(). findGatherJob ищет в
// радиусе 14 — у genMap случайные лес/камень на 9..14 просачивались в выбор и
// меняли траектории лесорубов (флак «мёртвое окно»). Плоский луг + явные
// массивы ниже = единственные цели; рандома в зоне работы нет.
let map=new Uint8Array(MAP*MAP); G=makeGame(map);
const k0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]); k0.built=true;
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;   // фон молчит
// фиксированная поляна вокруг базы P0
for(let dx=-7;dx<=8;dx++) for(let dy=-7;dy<=8;dy++){
  const tx=P0_BASE[0]+dx, ty=P0_BASE[1]+dy;
  if(tx<0||ty<0||tx>=MAP||ty>=MAP) continue;
  const i=ty*MAP+tx; G.map[i]=TERRAIN.GRASS; G.deposit[i]=0;
}
const ft=(dx,dy)=>(P0_BASE[1]+dy)*MAP+(P0_BASE[0]+dx);
const saw=addBuilding(0,'sawmill',P0_BASE[0]+1,P0_BASE[1]-4,k0); saw.built=true;

/* 1. малый тайл вырубается до нуля и исчезает с карты (прямой приказ) */
{ const t=ft(5,1); G.map[t]=TERRAIN.FOREST; G.deposit[t]=12;
  const u=addUnit(0,'peasant',P0_BASE[0]+4,P0_BASE[1]+1,saw);
  u.order={kind:'gather', ti:t, terrain:TERRAIN.FOREST}; u.path=null; u.needsPath=true; u.workT=0;
  let gone=false;
  for(let s=0;s<30*60;s++){ simTick(1/30); if(G.map[t]!==TERRAIN.FOREST){ gone=true; break; } }
  r.push((gone&&G.deposit[t]<=0?'PASS':'FAIL:dep='+G.deposit[t].toFixed(1)+' tile='+G.map[t])+'  1 a depleted tile vanishes (deposit hits 0)');
}
/* 2-4. три лесоруба, два массива (близкий маленький + дальний большой), лесопилка:
        за каждое окно по 60 секунд добыча идёт (прирост запаса + оседание депо),
        мёртвых окон нет; после вырубки ближнего массива зомби-приказов нет. */
{ const cluster=[ft(6,1),ft(6,2),ft(7,1)];            // вне кольца: у деревьев орто-подходы
  for(const i of cluster){ G.map[i]=TERRAIN.FOREST; G.deposit[i]=40; }
  const far=[ft(4,6),ft(5,6),ft(4,7)];
  for(const i of far){ G.map[i]=TERRAIN.FOREST; G.deposit[i]=3000; }
  const pes=[];
  for(let j=0;j<3;j++){ const wu=addUnit(0,'peasant',P0_BASE[0]+2,P0_BASE[1]-2,saw); assignWorker(wu); pes.push(wu); }
  const depAll=()=>cluster.concat(far).reduce((a,i)=>a+G.deposit[i],0);
  let wPrev=G.players[0].res.w, dPrev=depAll(), dead=0;
  for(let win=0;win<6;win++){
    for(let s=0;s<30*60;s++) simTick(1/30);
    const gained=(G.players[0].res.w-wPrev)+(dPrev-depAll());   // сдано + ещё не донесено
    if(gained<=0) dead++;
    wPrev=G.players[0].res.w; dPrev=depAll();
  }
  r.push((dead===0?'PASS':'FAIL:dead windows='+dead)
        +'  2 wood keeps flowing every 60s window (no jams, no idling)');
  r.push((wPrev>240?'PASS':'FAIL:w='+wPrev.toFixed(0))+'  3 store grew substantially over 6 min');
  let zombie=0;
  for(let s=0;s<30*60;s++){ simTick(1/30);
    for(const u of pes) if(u.order.kind==='gather'&&G.map[u.order.ti]!==TERRAIN.FOREST) zombie++;
  }
  r.push((zombie===0?'PASS':'FAIL:'+zombie)+'  4 no zombie orders on dead tiles');
}
console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
