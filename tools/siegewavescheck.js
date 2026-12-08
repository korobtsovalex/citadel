'use strict';
/* Регрессия бага «вызов 5 волн не работает»: Осадный лагерь должен СТРОИТЬСЯ
   в экономической фазе (раньше строка потерялась в конце приоритетов атаки,
   куда управление не доходило → волн не было никогда). Проверяем: лагерь стоит,
   botSiegeTick запускает волну, передышка и лимит волн работают; при buildSiege
   армия не разбрасывается досрочным рашем, а ждёт волну у базы. Детерминирован:
   стройка/найм бота вручную, личность фиксируем. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}}, hidden:true }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
const _els={};
global.document={getElementById:id=>(_els[id]=_els[id]||mkEl()),createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[],mission:null};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;
setMapSize('medium');
function fresh(diff,persona){
  let map=genMap(); G=makeGame(map);
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  G.dragonTimer=1e9;
  botApplyDifficulty(diff); G.bot.persona=persona; botPickPersona();
  G.bot.scoutTimer=1e9; G.bot.scout=null;
  G.players[0].peasantTimer=1e9;
  G.bot.timer=1e9;   // мысли — вручную
}
// расчистка базы бота + базовые здания экономики, чтобы мысль дошла до нужной строки
function baseReady(extra){
  const bk=b0(1);
  for(let dx=-9;dx<=9;dx++)for(let dy=-9;dy<=9;dy++){ const i=(bk.ty+dy)*MAP+(bk.tx+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;} }
  for(const u of G.units.slice()) if(u.owner===1) destroyEntity(u,null);
  const ring=[[2,-4],[4,-4],[-4,-2],[-4,0],[-4,2],[-2,4],[0,4],[4,2],[3,3]];
  ring.forEach(([dx,dy],i)=>{ if(i<(extra||3)) addUnit(1,'peasant',bk.tx+dx,bk.ty+dy,bk); });
  G.players[1].res={w:500,s:500,i:500,f:500};
  return bk;
}
function built(type){ return G.buildings.find(b=>b.owner===1&&b.type===type&&b.built); }
// все места econ-приоритета выше нужной строки закрываем готовыми зданиями
function fullEcon(){
  const bk=b0(1);
  const pre=['farm','sawmill','sawmill','quarry','ironsite'];
  const off=[[ -6,-3],[-6,-1],[-6,1],[-6,3],[-3,-6]];
  pre.forEach((t,i)=>{ const b=addBuilding(1,t,bk.tx+off[i][0],bk.ty+off[i][1],bk); b.built=true; });
}

/* 1. econ: казармы стоят, экономика готова -> бот ставит Осадный лагерь */
fresh('hard','runner');
{ const bk=baseReady(); fullEcon();
  const bar=addBuilding(1,'barracks',bk.tx+6,bk.ty,bk); bar.built=true;
  for(let k=0;k<5;k++){ G.bot.timer=1e9; botThink(); }   // несколько «мыслей»
  const camps=G.buildings.filter(b=>b.owner===1&&b.type==='siege');
  r.push((camps.length===1?'PASS':'FAIL:camps='+camps.length)+'  1 econ builds exactly one siege camp');
  // без казарм лагерь не строим (приоритет военной базы)
  fresh('hard','runner'); baseReady(); fullEcon();
  for(let k=0;k<5;k++){ G.bot.timer=1e9; botThink(); }
  r.push((!G.buildings.some(b=>b.owner===1&&b.type==='siege')?'PASS':'FAIL:siege before barracks')+'  2 siege waits for the barracks');
}

/* 3. Лагерь + армия + время -> botSiegeTick ведёт волну: rally → assault, wave=1 */
{ fresh('hard','hoarder');
  G.bot.siegeFirst=0; G.bot.nightRaid=false;
  const bk=b0(1), p=G.players[1];
  for(let dx=-8;dx<=8;dx++)for(let dy=-8;dy<=8;dy++){ const i=(bk.ty+dy)*MAP+(bk.tx+dx); if(i>=0&&i<MAP*MAP){G.map[i]=TERRAIN.GRASS;G.deposit[i]=0;} }
  const sg=addBuilding(1,'siege',bk.tx+4,bk.ty+4,null); sg.built=true;
  // армия ровно под порог extra-запаса, у своей базы (дальше — дойёт до лагеря)
  const need=botEffNeed()+(G.bot.siegeExtra!=null?G.bot.siegeExtra:4);
  for(let k=0;k<need;k++) addUnit(1,'spearman',bk.tx+2,bk.ty+2,k===0?bk:bk);
  G.bot.state='econ';
  botSiegeTick(1/30);
  r.push((G.siege.phase==='rally'&&G.siege.wave===1?'PASS':'FAIL:ph='+G.siege.phase+' w='+G.siege.wave)+'  3 wave launches once camp+army+time ready');
  for(let i=0;i<30*(G.bot.rallyS+2);i++) botSiegeTick(1/30);
  r.push((G.siege.phase==='assault'?'PASS':'FAIL:ph='+G.siege.phase)+'  3b rally resolves into assault');
}

/* 4. Лимит maxWaves: после отбоя N-й волны новых нет, «осада снята» */
{ fresh('hard','runner');
  G.bot.siegeFirst=0; G.bot.nightRaid=false; G.bot.maxWaves=1;
  const bk=b0(1);
  const sg=addBuilding(1,'siege',bk.tx+4,bk.ty+4,null); sg.built=true;
  const need=botEffNeed()+(G.bot.siegeExtra!=null?G.bot.siegeExtra:4);
  for(let k=0;k<need;k++) addUnit(1,'spearman',bk.tx+2,bk.ty+2,bk);
  botSiegeTick(1/30);
  r.push((G.siege.phase==='rally'?'PASS':'FAIL:first wave')+'  4 first wave starts under limit');
  // армия тает после 45с штурма -> отбой в none с передышкой
  G.siege.phase='assault'; G.siege.timer=46;
  for(const u of G.units.slice()) if(u.owner===1&&u.type==='spearman') destroyEntity(u,null);
  botSiegeTick(1/30);
  r.push((G.siege.phase==='none'&&G.siege.nextWave>G.time?'PASS':'FAIL:ph='+G.siege.phase)  +'  4b repelled: rest timer, no instant relaunch');
  G.time=G.siege.nextWave+1;
  for(let k=0;k<need;k++) addUnit(1,'spearman',bk.tx+2,bk.ty+2,bk);
  botSiegeTick(1/30);
  r.push((G.siege.phase==='none'&&G.siege.wave===1?'PASS':'FAIL:w='+G.siege.wave+' ph='+G.siege.phase)+'  4c maxWaves=1 -> no second wave');
}

/* 5. При buildSiege армия в «attack» НЕ бросается рашем: стоит/ждёт у базы */
{ fresh('hard','runner');
  G.bot.siegeFirst=0; G.bot.nightRaid=false;
  const bk=b0(1);
  const sg=addBuilding(1,'siege',bk.tx+4,bk.ty+4,null); sg.built=true;
  const need=botEffNeed()+(G.bot.siegeExtra!=null?G.bot.siegeExtra:4);
  const men=[]; for(let k=0;k<need;k++) men.push(addUnit(1,'spearman',bk.tx+2,bk.ty+2,bk));
  G.bot.state='econ';
  botCheckState();                       // армия >= need -> attack
  r.push((G.bot.state==='attack'?'PASS':'FAIL:state='+G.bot.state)+'  5 army massed promotes to attack');
  let rushing=men.filter(u=>u.order.kind==='attack').length;
  r.push((rushing===0?'PASS':'FAIL:rushing='+rushing)+'  5b no rush before the wave — siege commands the assault');
  for(const u of men) u.needsPath=false; // дать путям сплестись: простаивающие — с этого момента
  botControl();                          // сбор у базы, не штурм
  const holding=men.filter(u=>u.order.kind==='hold').length;
  r.push((holding>=need?'PASS':'FAIL:holding='+holding)+'  5c idle army gathers for the wave');
}

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
