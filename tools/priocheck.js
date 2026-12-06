'use strict';
/* Проверка приоритета целей: воины/башни → крестьяне → здания */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(){ return { style:{}, classList:{add(){},remove(){},toggle(){}}, appendChild(){}, getContext:mkCtx, addEventListener(){}, width:0,height:0,innerHTML:'',textContent:'',children:[],childElementCount:0,dataset:{}, querySelector(){return null;}, getBoundingClientRect(){return{left:0,top:0,width:208,height:208}} }; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.document={getElementById:mkEl,createElement:mkEl,querySelectorAll(){return[];}};
global.Game={sound:null,cam:{x:0,y:0,zoom:1},sel:[]};
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let map=genMap(); G=makeGame(map);
G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
/* ДЕТЕРМИНИРОВАННОСТЬ: случайный genMap() иногда ставит лес/скалы в зоне
   30..35, unstickUnit сдвигает лучника при первом simTick, и башня попадает
   за радиус rBuild (range+2) — тогда цель «крестьянин» вместо башни.
   Выравниваем поляну под сценарий (как flat() в cannoncheck). */
for(let ty=20;ty<=52;ty++) for(let tx=20;tx<=52;tx++){ const i=ty*MAP+tx; G.map[i]=TERRAIN.GRASS; G.deposit[i]=0; }
G.bot.timer=1e9; G.dragonTimer=1e9;
const u=addUnit(1,'archer',30,30,G.keep1);
const pes=addUnit(0,'peasant',31,30,G.keep0);
const farm=addBuilding(0,'farm',33,30,G.keep0); farm.built=true;
const war=addUnit(0,'spearman',32,32,G.keep0);
const tow=addBuilding(0,'tower',35,30); tow.built=true;
function pick(){ u.order={kind:'amove',tx:50,ty:50}; u.target=null; u.path=null; u.needsPath=true; simTick(1/30); return u.target; }
const nm=t=>t?t.type:'null';
let r=[];
// 1. все кандидаты в радиусе: воин ближе всех по приоритету (не по дистанции)
r.push((pick()===war?'PASS':'FAIL:got '+nm(u.target))+'  1 warrior beats closer peasant/tower/farm');
// 2. воина убрали — башня важнее крестьянина и фермы
war.hp=0; G.units=G.units.filter(x=>x!==war);
r.push((pick()===tow?'PASS':'FAIL:got '+nm(u.target))+'  2 tower beats peasant/farm');
// 3. башни нет — крестьянин важнее здания
destroySilent(tow);
r.push((pick()===pes?'PASS':'FAIL:got '+nm(u.target))+'  3 peasant beats building');
// 4. крестьян нет — здание
pes.hp=0; G.units=G.units.filter(x=>x!==pes);
r.push((pick()===farm?'PASS':'FAIL:got '+nm(u.target))+'  4 building last resort');
// 5. вне радиуса юнитов — цель не выбирается вовсе (amove продолжается)
const far=pick();
r.push((far===farm?'PASS':'FAIL:got '+nm(far))+'  5 farm still targeted within build radius');
console.log(r.join('\\n'));
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
