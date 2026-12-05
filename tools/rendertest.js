'use strict';
const vm=require('vm'), fs=require('fs');
const assert=require('node:assert/strict');

const pendingImages = new Map();
const animationFrames = [];
let paintedLoadedTerrain = false;
const gameSource=['js/core.js','js/sim.js','js/bot.js','js/render.js','js/ui.js','js/main.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n');
const src=fs.readFileSync('assets/manifest.js','utf8')+'\n;\n'+gameSource;
function makeCtx(){
  const handler={ get(t,p){
      if(p==='canvas') return {width:2550,height:2400};
      if(p==='drawImage') return function(img){
        if(img?.file === 'assets/tile_grass.png') paintedLoadedTerrain = true;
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
const sandbox={ console, Math, JSON, Promise, setTimeout, clearTimeout,
  Image: class {
    constructor(){ this.width=100; this.height=100; }
    set src(file){ this.file=file; pendingImages.set(file, this); }
    removeAttribute(name){ if(name==='src') pendingImages.delete(this.file); }
  },
  requestAnimationFrame(callback){ animationFrames.push(callback); },
  document:{ getElementById(id){ return els[id]||(els[id]=makeEl(id)); }, createElement(){ return makeEl('n'); }, querySelectorAll(){ return []; } },
};
sandbox.window=windowObj; windowObj.document=sandbox.document; windowObj.AudioContext=null;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, {filename:'all.js'});

async function verifyPreload(){
  vm.runInContext('boot()', sandbox);
  const start = els.startBtn;
  start.onclick();
  assert.ok(vm.runInContext('G === null', sandbox), 'A match cannot start with pending images');
  assert.equal(start.disabled, true, 'Start must be disabled during the preload');

  // The first request for the castle fails. Let the rest of the queue settle.
  const nextTurn = () => new Promise(resolve => setImmediate(resolve));
  const castle = pendingImages.get('assets/castle.png');
  assert.ok(castle, 'The castle image must be requested during preload');
  pendingImages.delete(castle.file);
  castle.onerror();
  while(pendingImages.size){
    const batch = [...pendingImages.values()];
    pendingImages.clear();
    for(const image of batch) image.onload();
    await nextTurn();
  }
  assert.equal(start.disabled, true, 'Start must stay disabled after an image fails');
  assert.equal(els.retryAssetsBtn.hidden, false, 'The player must be able to retry failed images');

  els.retryAssetsBtn.onclick();
  assert.deepEqual([...pendingImages.keys()], ['assets/castle.png'], 'Retry only the missing image');
  assert.equal(start.disabled, true, 'Start must stay disabled while retrying');
  pendingImages.get('assets/castle.png').onload();
  await nextTurn();
  assert.equal(start.disabled, false, 'Start must be enabled when all images are loaded');
  assert.equal(vm.runInContext('G', sandbox), null, 'Finishing preload must leave the player in the menu');

  start.onclick();
  assert.ok(animationFrames.length, 'Starting a match must schedule a frame');
  animationFrames.shift()(1000);
  animationFrames.shift()(1050);
  assert.ok(vm.runInContext('G.time', sandbox) > 0, 'The match timer must advance after starting');
  assert.ok(paintedLoadedTerrain, 'The opening frame must use the loaded terrain image');
  console.log('match preload, failed asset retry and startup OK');
}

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
async function verifyMissingManifest(){
  let reloaded = false;
  const missingManifestWindow = {...windowObj, ASSET_MANIFEST:undefined, location:{reload(){ reloaded=true; }}};
  vm.runInNewContext(gameSource+'\nboot()', {...sandbox, window:missingManifestWindow});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(els.startBtn.disabled, true, 'A missing manifest must not unlock Start');
  assert.equal(els.retryAssetsBtn.hidden, false, 'A missing manifest must offer a page retry');
  els.retryAssetsBtn.onclick();
  assert.ok(reloaded, 'Retry must request the manifest again');
  console.log('missing asset manifest keeps Start blocked OK');
}

verifyPreload().then(async()=>{
  vm.runInContext(run, sandbox, {filename:'run.js'});
  await verifyMissingManifest();
}).catch(error=>{
  console.error(error);
  process.exitCode=1;
});
