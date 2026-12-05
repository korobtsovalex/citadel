'use strict';
const vm=require('vm'), fs=require('fs');
const assert=require('node:assert/strict');

const pendingImages = new Map();
const animationFrames = [];
let paintedLoadedTerrain = false;
const src=['assets/manifest.js','js/core.js','js/sim.js','js/bot.js','js/render.js','js/ui.js','js/main.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n');
function makeCtx(){
  const handler={ get(t,p){
      if(p==='canvas') return {width:2550,height:2400};
      if(p==='drawImage') return function(img){
        if(img === pendingImages.get('assets/tile_grass.png')) paintedLoadedTerrain = true;
      };
      if(p==='measureText') return function(){ return {width:20}; };
      if(p==='createLinearGradient') return function(){ return {addColorStop:function(){}}; };
      if(typeof p==='string') return function(){ return undefined; };
      return undefined;
    },
    set(){ return true; } };
  return new Proxy({},handler);
}
const els={};
function makeEl(id){
  return { id, width:1280, height:720, style:{}, innerHTML:'', textContent:'', dataset:{},
    children:[], childElementCount:0, classList:{add(){},remove(){},toggle(){}},
    getContext(){ return makeCtx(); }, addEventListener(){}, appendChild(){},
    getBoundingClientRect(){ return {left:0,top:0,width:1280,height:720}; }, onclick:null };
}
const windowObj={ innerWidth:1280, innerHeight:720, addEventListener(){}, devicePixelRatio:1 };
const sandbox={ console, Math, JSON, Promise, setTimeout,
  Image: class {
    constructor(){ this.width=100; this.height=100; }
    set src(file){ pendingImages.set(file, this); }
  },
  requestAnimationFrame(callback){ animationFrames.push(callback); },
  document:{ getElementById(id){ return els[id]||(els[id]=makeEl(id)); }, createElement(){ return makeEl('n'); }, querySelectorAll(){ return []; } },
};
sandbox.window=windowObj; windowObj.document=sandbox.document; windowObj.AudioContext=null;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, {filename:'all.js'});

vm.runInContext('boot()', sandbox);
els.startBtn.onclick();
assert.ok(animationFrames.length, 'Starting a match must schedule a frame while images are pending');
animationFrames.shift()(1000);
animationFrames.shift()(1050);
assert.ok(vm.runInContext('G.time', sandbox) > 0, 'The match timer must advance while images are pending');
const grass = pendingImages.get('assets/tile_grass.png');
grass.onload();
animationFrames.shift()(1100);
assert.ok(paintedLoadedTerrain, 'The visible ground must pick up a late tile image while other images are pending');
console.log('match startup with pending images OK');

const run=[
  'Game.sound=makeSound();',
  'initRender(); initInput();',
  'Object.keys(MANIFEST).forEach(function(k){ var e=MANIFEST[k];',
  '  if(e.frames) e.frames.forEach(function(f){ Game.assets[f.file.replace(/\\.png$/,"")]=new Image(); });',
  '  else Game.assets[k]=new Image(); });',
  'newGame("normal");',
  'console.log("newGame OK: buildings="+G.buildings.length+" units="+G.units.length);',
  'try{ for(var i=0;i<200;i++){ simTick(1/30); render(); refreshUI(); } console.log("render 200 frames OK"); }',
  'catch(e){ console.log("RENDER ERROR: "+e.message); console.log(String(e.stack).split(String.fromCharCode(10)).slice(0,5).join(" || ")); }',
  'try{ Game.buildMode="farm"; Game.hoverTile={tx:9,ty:9}; render();',
  '  Game.sel=G.units.filter(function(u){return u.owner===0;}).slice(0,3).map(function(u){return u.id;});',
  '  Game.activeTab="def"; refreshUI(); render(); Game.buildMode=null; render(); console.log("UI OK, sel="+Game.sel.length); }',
  'catch(e){ console.log("UI ERROR: "+e.message); console.log(String(e.stack).split(String.fromCharCode(10)).slice(0,5).join(" || ")); }',
  'try{ issuePatrol(G.units.filter(function(u){return u.owner===0&&!UNIT[u.type].worker;}).slice(0,2), 20,20);',
  '  for(var j=0;j<100;j++){ simTick(1/30); render(); } console.log("patrol OK"); }',
  'catch(e){ console.log("PATROL ERROR: "+e.message); console.log(String(e.stack).split(String.fromCharCode(10)).slice(0,5).join(" || ")); }',
  'try{ G.over=false; destroyEntity(G.keep0,1); onGameOver(); console.log("onGameOver OK"); }',
  'catch(e){ console.log("END ERROR: "+e.message); }',
].join('\n');
vm.runInContext(run, sandbox, {filename:'run.js'});
