'use strict';
/* Регрессия «осада столпилась у замка»: армия бота с приказом attack-move на
   укрепленный донжон НЕ должна залипать в очереди «нет пути → стой → снова нет».
   Корень: кольцо стен окружает цель, путь недостижим, юниты впадали в idle и
   толпой торчали у стен, не ломая их. Правило «упёрся — ломи»: цель разбивается
   о ближайшее ДОСТИЖИМОЕ здание; штраф за уже атакующих размазывает штурм.
   Детерминирован: фиксированная поляна/крепость, фон заглушен (драконы, мысление). */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}}, hidden:true }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
const _els={};
global.document={getElementById:id=>(_els[id]=_els[id]||mkEl()),createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[],mission:null};   // звук/камера — заглушки
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;
setMapSize('medium');

/* ——— фиксированная поляна с ЗАКРЫТЫМ кольцом стены вокруг донжона игрока ——— */
function fortress(){
  let map=genMap(); G=makeGame(map);
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  G.dragonTimer=1e9; G.bot.timer=1e9; G.bot.scoutTimer=1e9; G.bot.scout=null;
  G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
  for(let dy=-12;dy<=12;dy++) for(let dx=-12;dx<=12;dx++){
    const i=(P0_BASE[1]+dy)*MAP+(P0_BASE[0]+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;} }
  const K=G.keep0;
  for(let dx=-2;dx<=3;dx++){ addBuilding(0,'wall',P0_BASE[0]+dx,P0_BASE[1]-3,K).built=true;
                             addBuilding(0,'wall',P0_BASE[0]+dx,P0_BASE[1]+4,K).built=true; }
  for(let dy=-3;dy<=4;dy++){ addBuilding(0,'wall',P0_BASE[0]-3,P0_BASE[1]+dy,K).built=true;
                             addBuilding(0,'wall',P0_BASE[0]+4,P0_BASE[1]+dy,K).built=true; }
  return K;
}
const wallsAll=()=>G.buildings.filter(b=>b.owner===0&&b.type==='wall');

/* 1-3. Мгновенный отклик: толпа у sealed-крепости НЕ осциллирует amove-без-пути,
        а получает приказы долбить ЗДАНИЯ, причём разные секции (не один камень). */
{ const K=fortress();
  const men=[]; const N=12;
  for(let k=0;k<N;k++) men.push(addUnit(1,'spearman',P0_BASE[0]-1+(k%4)*0.5,P0_BASE[1]-8+((k/4)|0)*0.5,G.keep1));
  G.bot.state='attack';
  botAssignAttack(men);                        // точки охвата — ВНУТРИ кольца: путь невозможен
  for(let t=0;t<3;t++) for(const u of men) unitTick(u,1/30);
  const dead=[]; for(const u of men){
    const k=u.order.kind;
    if((k==='amove'||k==='move') && (!u.path||!u.path.length)) dead.push(u.id);   // «залип»
  }
  r.push((dead.length===0?'PASS':'FAIL:stuck='+dead.length)+'  1 nobody jams on an unreachable goal');
  const engaged=men.filter(u=>u.order.kind==='attack'&&u.target&&u.target.hp!==undefined&&u.target.fp!==undefined);
  r.push((engaged.length>=8?'PASS':'FAIL:engaged='+engaged.length+'/'+N)+'  2 the blob engages buildings, not the map edge');
  const targets=new Set(engaged.map(u=>u.order.tid));
  r.push((targets.size>=3?'PASS':'FAIL:targets='+targets.size)+'  3 the assault spreads across >=3 sections');
}

/* 4-6. Сквозной штурм: за минуту толпа прогрызает стены и входит за периметр,
        всё время оставаясь в деле (без «0/12 штурмуют» пауз). */
{ const K=fortress();
  const walls0=wallsAll().length;
  const men=[]; const N=12;
  for(let k=0;k<N;k++) men.push(addUnit(1,'spearman',P0_BASE[0]-1+(k%4)*0.5,P0_BASE[1]-8+((k/4)|0)*0.5,G.keep1));
  G.bot.state='attack';
  botAssignAttack(men);
  let everTargets=new Set(), worstStall=0, prevJam=new Set();
  const perSec=30;
  for(let sec=0;sec<100;sec++){
    for(let f=0;f<perSec;f++) simTick(1/30);
    const jam=new Set();
    for(const u of men){
      if(u.hp<=0) continue;
      const k=u.order.kind;
      if(k==='attack'&&u.order.tid!=null&&G.buildingsById[u.order.tid]) everTargets.add(u.order.tid);
      // «залип» = amove/move без пути ДВА замера подряд (≥1с): единственный тик
      // после инвалидации устаревшего пути (обрушилась стена) — штатная переплётка,
      // а не залипание; прежний баг же торчал так ЕЖЕСЕКУНДНО всю минуту
      if((k==='amove'||k==='move')&&(!u.path||!u.path.length)) jam.add(u.id);
    }
    let both=0; for(const id of jam) if(prevJam.has(id)) both++;
    worstStall=Math.max(worstStall,both);
    prevJam=jam;
  }
  const broken=walls0-wallsAll().length;
  r.push((broken>=2?'PASS':'FAIL:broken='+broken+'/from '+walls0)+'  4 the assault actually breaks walls');
  r.push((worstStall===0?'PASS':'FAIL:worstStall='+worstStall)+'  5 no stall for the whole assault minute');
  let inside=0;
  for(const u of men){ if(u.hp<=0) continue;
    const t=pxToTile(u.x,u.y);
    if(Math.abs(t.x-(P0_BASE[0]+0.5))<=2.5 && Math.abs(t.y-(P0_BASE[1]+0.5))<=2.5) inside++; }
  r.push((inside>=1?'PASS':'FAIL:inside='+inside+'/12')+'  6 breach: attackers reach the fortress interior');
}

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
