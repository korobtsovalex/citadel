'use strict';
/* График финального экрана (Ф-11): сэмплер истории в simTick + drawEndGraph
   в main.js. Детерминированно: фиксированная поляна, фон (бот/дракон/крестьяне)
   заглушён; DOM-заглушки с кэшем элементов. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:440,height:176,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}}, hidden:true }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
const _els={};
global.document={getElementById:id=>(_els[id]=_els[id]||mkEl()),createElement:mkEl,querySelectorAll(){return[];}};
const src=['js/core.js','js/sim.js','js/bot.js','js/render.js','js/ui.js','js/main.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;
setMapSize('medium');
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
r.push((Array.isArray(G.hist)&&G.hist.length===0?'PASS':'FAIL:init')+'  1 hist starts empty');

/* 2. сэмпл каждые 10 секунд: 60с -> 7 точек (t=0..60) */
for(let i=0;i<30*60;i++) simTick(1/30);
{ const ok=G.hist.length>=6 && G.hist.length<=7 && G.hist[0].t===0;
  r.push((ok?'PASS':'FAIL:n='+G.hist.length+' first='+(G.hist[0]&&G.hist[0].t))+'  2 sampler ~every 10s'); }

/* 3. поле состава: t/e0/e1/a0/a1 числа; армия учитывает добавленного юнита */
{ const last=G.hist[G.hist.length-1];
  const nums=['t','e0','e1','a0','a1'].every(k=>typeof last[k]==='number');
  addUnit(0,'swordsman',P0_BASE[0]+2,P0_BASE[1]+2,G.keep0);
  G.time=1000; G.histNext=1000; simTick(1/30);
  const nl=G.hist[G.hist.length-1];
  r.push((nums?'PASS':'FAIL:shape '+JSON.stringify(last))+'  3 sample shape');
  r.push((nl.a0>=1?'PASS':'FAIL:a0='+nl.a0)+'  4 army count in sample'); }

/* 5. потолок памяти: жёстко набиваем 410 точек -> длинна не растёт за 400 */
{ while(G.hist.length<401){ G.hist.push({t:2000+G.hist.length,e0:0,e1:0,a0:0,a1:0}); }
  G.time=3000; G.histNext=3000; simTick(1/30);
  r.push((G.hist.length<=400?'PASS':'FAIL:len='+G.hist.length)+'  5 hist capped at 400'); }

/* 6. drawEndGraph: мало точек -> скрыт; >=2 -> показан без исключений */
{ G.hist=[{t:0,e0:100,e1:80,a0:1,a1:1}];
  drawEndGraph();
  const cv=document.getElementById('endGraph'), lg=document.getElementById('endGraphLegend');
  r.push((cv.hidden===true?'PASS':'FAIL:shown with 1 point')+'  6 one point -> graph hidden');
  G.hist=[{t:0,e0:100,e1:80,a0:1,a1:2},{t:10,e0:150,e1:60,a0:3,a1:1},{t:20,e0:200,e1:40,a0:5,a1:0}];
  drawEndGraph();
  r.push((cv.hidden===false && lg.hidden===false?'PASS':'FAIL:hidden with 3 points')+'  7 three points -> shown');
  // вырожденный случай: нулевые максимумы (всё по нулям) — без деления на ноль
  G.hist=[{t:0,e0:0,e1:0,a0:0,a1:0},{t:10,e0:0,e1:0,a0:0,a1:0}];
  drawEndGraph();
  r.push('PASS  8 zero-max graph does not throw'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
