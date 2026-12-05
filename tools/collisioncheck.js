'use strict';
/* Коллизии юнитов со зданиями/стенами: не проходят сквозь, не залазят на
   спрайты; стена, построенная поверх пути или поверх юнита, корректно отрабатывает. */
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
let r=[];
const clean=()=>{ let map=genMap(); G=makeGame(map);
  G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
  G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
  G.players[0].peasantTimer=99999; G.players[1].peasantTimer=99999;
  G.bot.state='econ'; G.bot.timer=1e9; };   // бот спит — чистый тест движения
const blocked=(u,pid)=>{ const t=uTile(u); return !tilePassable(t.x,t.y,pid===undefined?u.owner:pid); };

/* 1. стена ПОПЕРЁК уже проложенного пути — юнит не идёт сквозь, переплетает */
clean();
// расчистим коридор
for(let d=0;d<=10;d++){ G.map[(10)*MAP+(P0_BASE[0]+d)]=TERRAIN.GRASS; G.deposit[(10)*MAP+(P0_BASE[0]+d)]=0; }
const u1=addUnit(0,'spearman',P0_BASE[0],10,null);
issueMove([u1],P0_BASE[0]+9,10,false);
simTick(1/30); simTick(1/30);   // путь проложен
const wall=addBuilding(0,'wall',P0_BASE[0]+4,10,null); wall.built=true;
let entered=false, minx=1e9;
for(let i=0;i<30*15;i++){ simTick(1/30);
  const t=uTile(u1);
  if(t.x===P0_BASE[0]+4 && t.y===10) entered=true;
  minx=Math.min(minx,t.x);
}
r.push((!entered?'PASS':'FAIL:встал в клетку стены')+'  1 unit never stands in wall tile (path interrupted mid-walk)');
r.push((Math.round(u1.x)>=0&&blocked(u1)===false?'PASS':'FAIL:застрял в блокировке')+'  2 unit ends on passable tile');
{ const t=uTile(u1); const ok=(t.x<P0_BASE[0]+4)||(Math.abs(t.x-(P0_BASE[0]+9))<=2&&Math.abs(t.y-10)<=2);
  r.push((ok?'PASS':'FAIL:x='+t.x+' y='+t.y)+'  3 stopped before wall OR detoured to goal'); }

/* 4. здание ПОСТРОЕНО ПОВЕРХ юнита — выталкивается наружу */
clean();
const u2=addUnit(0,'spearman',P0_BASE[0]+8,P0_BASE[1]+8,null);
for(let dx=-1;dx<=2;dx++)for(let dy=-1;dy<=2;dy++){ G.map[(P0_BASE[1]+8+dy)*MAP+(P0_BASE[0]+8+dx)]=TERRAIN.GRASS; }
const hut=addBuilding(0,'house',P0_BASE[0]+8,P0_BASE[1]+8,null); hut.built=true;
simTick(1/30); simTick(1/30);
r.push((!blocked(u2)?'PASS':'FAIL:остался в клетке дома')+'  4 unit built-over is pushed out of building tile');

/* 5. атака на башню: юниты стоят ВОКРУГ, никто не внутри footprint */
clean();
for(let dx=-2;dx<=3;dx++)for(let dy=-2;dy<=3;dy++){ G.map[(20+dy)*MAP+(20+dx)]=TERRAIN.GRASS; }
const tow=addBuilding(1,'tower',20,20,null); tow.built=true;
const squad=[];
for(let i=0;i<4;i++) squad.push(addUnit(0,'swordsman',20-3-i*0.5,20+i*0.7,null));
for(const s of squad) issueAttackUnits([s],tow);
for(let i=0;i<30*12;i++) simTick(1/30);
const inside=squad.filter(s=>{ const t=uTile(s); return t.x===20&&t.y===20; });
r.push((inside.length===0?'PASS':'FAIL:'+inside.length+' внутри башни')+'  5 attackers never stand inside tower tile');
r.push((tow.hp<tow.maxHp?'PASS':'FAIL')+'  5b they still damage the tower (attack works around)');

/* 6. волна через ворота/стены базы: за 60с ни один юнит не в блокированной клетке */
clean();
for(let dx=-12;dx<=4;dx++)for(let dy=-12;dy<=4;dy++){ const i=(P1_BASE[1]+dy)*MAP+(P1_BASE[0]+dx); if(i>=0&&i<MAP*MAP){ G.map[i]=TERRAIN.GRASS; G.deposit[i]=0; } }
const u6=[];
for(let i=0;i<5;i++) u6.push(addUnit(0,'spearman',P1_BASE[0]-10+i*0.6,P1_BASE[1]-8,null));
for(const x of u6) issueMove(x!==null? [x]:[],P1_BASE[0],P1_BASE[1],true);
let bad=0;
for(let i=0;i<30*60;i++){ simTick(1/30); for(const x of u6) if(x.hp>0&&blocked(x)) bad++; }
r.push((bad===0?'PASS':'FAIL:' + bad + ' тиков в блокировке')+'  6 assault wave never inside buildings (60s)');

/* 7. свои ворота пропустят, чужие — нет */
clean();
for(let dx=-1;dx<=3;dx++)for(let dy=-1;dy<=1;dy++) G.map[(30+dy)*MAP+(25+dx)]=TERRAIN.GRASS;
const gt=addBuilding(0,'gate',26,30,null); gt.built=true;
const own=addUnit(0,'spearman',25,30,null);
issueMove([own],27,30,false);
for(let i=0;i<30*10;i++) simTick(1/30);
r.push((uTile(own).x>=26?'PASS':'FAIL:x='+uTile(own).x)+'  7 own gate lets own units through');
const foe=addUnit(1,'spearman',25,30,null);
issueMove([foe],27,30,false);
let foeIn=false;
for(let i=0;i<30*10;i++){ simTick(1/30); const t=uTile(foe); if(t.x===26&&t.y===30) foeIn=true; }
r.push((!foeIn?'PASS':'FAIL')+'  8 enemy gate blocks enemy units');

/* 9. крестьяне у здания-сдатчика не стоят внутри него */
clean();
for(let dx=-4;dx<=8;dx++)for(let dy=-4;dy<=8;dy++){ const i=(P0_BASE[1]+dy)*MAP+(P0_BASE[0]+dx); if(i>=0&&i<MAP*MAP&&G.map[i]!==TERRAIN.FERTILE){ G.map[i]=TERRAIN.GRASS; G.deposit[i]=0; } }
const saw=addBuilding(0,'sawmill',P0_BASE[0]+3,P0_BASE[1]+1,null); saw.built=true;
const pes=[];
for(let i=0;i<3;i++){ const p=addUnit(0,'peasant',P0_BASE[0]+1+i*0.3,P0_BASE[1]+3,saw); assignWorker(p); pes.push(p); }
for(let i=0;i<30*30;i++) simTick(1/30);
const inSaw=pes.filter(p=>{ const t=uTile(p); return t.x===P0_BASE[0]+3&&t.y===P0_BASE[1]+1; });
r.push((inSaw.length===0?'PASS':'FAIL:'+inSaw.length)+'  9 workers never stand inside their sawmill');

/* 10. выгрузка в Цитадель — у ТЫЛЬНОЙ двери (сторона от противника), не у фронта */
clean();
for(let dx=-4;dx<=8;dx++)for(let dy=-4;dy<=8;dy++){ const i=(P0_BASE[1]+dy)*MAP+(P0_BASE[0]+dx); if(i>=0&&i<MAP*MAP){ G.map[i]=TERRAIN.GRASS; G.deposit[i]=0; } }
const door=keepDropDoor(G.keep0,0);
const pesD=addUnit(0,'peasant',P0_BASE[0]+6,P0_BASE[1],G.keep0);
pesD.carry={res:'w',amt:10}; pesD.order={kind:'deliver'}; pesD._store=G.keep0.id; pesD.needsPath=true;
const w0=G.players[0].res.w;
let doorTile=false;
for(let i=0;i<30*30;i++){ simTick(1/30);
  const t=uTile(pesD);
  if(Math.abs(t.x-door.tx)<=1&&Math.abs(t.y-door.ty)<=1) doorTile=true;
}
r.push((G.players[0].res.w>=w0+10?'PASS':'FAIL:w+'+(G.players[0].res.w-w0))+'  10a delivery to keep credited');
r.push((doorTile?'PASS':'FAIL:не был у тыльной двери')+'  10b delivery routed to BACK-side door');
const dp=keepDropDoor(G.keep1,1);
r.push((dp.tx>G.keep1.tx&&dp.ty>G.keep1.ty?'PASS':'FAIL')+'  10c P1 door on his own back side');

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
