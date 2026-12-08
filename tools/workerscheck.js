'use strict';
/* Индикатор рабочих мест (Ф-12): в контекстной панели здания с рабочими местами
   (ферма) видно «Рабочие: N/2», пустая — предупреждает, что нужен крестьянин;
   число попадает в сигнатуру пересборки, поэтому обновляется не дожидаясь клика.
   Детерминирован: фиксированная поляна, фон/звук заглушены, DOM-заглушка с
   настоящим деревом элементов, чтобы читать текст панели. */
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10,addColorStop(){}}); }, set:()=>true}); }
function mkEl(tag){
  const el={
    tagName:tag||'div', style:{}, className:'', dataset:{}, children:[], childElementCount:0,
    textContent:'', hidden:true, width:440, height:176,
    get innerHTML(){ return this._html||''; },
    set innerHTML(v){ this._html=v; if(v===''){ this.children=[]; this.childElementCount=0; } },
    classList:{ _s:new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, toggle(c,v){ if(v===undefined)v=!this._s.has(c); v?this._s.add(c):this._s.delete(c); } },
    appendChild(c){ this.children.push(c); this.childElementCount=this.children.length; c.parent=this; return c; },
    remove(){ if(this.parent){ this.parent.children=this.parent.children.filter(x=>x!==this); this.childElementCount=this.parent.children.length; } },
    getContext(){ return mkCtx(); },
    addEventListener(){}, getBoundingClientRect(){ return {left:0,top:0,width:208,height:208}; },
    querySelector(sel){ const cls=sel.replace('.',''); for(const d of descendants(el)) if((' '+d.className+' ').indexOf(' '+cls+' ')>=0) return d; return null; },
  };
  return el;
}
function descendants(el,out=[]){ for(const c of el.children){ out.push(c); descendants(c,out); } return out; }
global.window={addEventListener(){},innerWidth:1280,innerHeight:720};
global.localStorage={_d:{},getItem(k){return this._d[k]||null;},setItem(k,v){this._d[k]=String(v);},removeItem(k){delete this._d[k];}};
const _els={};
global.document={ getElementById:id=>(_els[id]=_els[id]||mkEl('div')),
                 createElement:t=>mkEl(t),
                 createElementNS:(ns,t)=>mkEl(t),
                 querySelectorAll(){return[];} };
const src=['js/core.js','js/sim.js','js/bot.js','js/render.js','js/ui.js','js/main.js'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n;\n');
const harness=`
let r=[];
Settings.data.river=false;
setMapSize('small');
let map=genMap(); G=makeGame(map);
G.bot.timer=1e9; G.dragonTimer=1e9;
G.players[0].peasantTimer=1e9; G.players[1].peasantTimer=1e9;
const keep=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]); keep.built=true;

// панель: собрать текст всех строк info-колонки
function panelText(){
  document.getElementById('contextPanel').dataset.sig='';   // форсируем пересборку
  buildBottombar();
  const ctx=document.getElementById('contextPanel');
  let t=''; for(const d of [ctx].concat((()=>{const o=[];const walk=e=>{for(const c of e.children){o.push(c);walk(c);}};walk(ctx);return o;})())){
    t+=' '+(d.innerHTML||'')+(d.textContent||'');
  }
  return t;
}

/* 1.Пустая ферма: предупреждаем, что рабочих нет */
const farm=addBuilding(0,'farm',P0_BASE[0]+2,P0_BASE[1]+1); farm.built=true;
Game.sel=[farm.id];
let t=panelText();
r.push((/Рабочие: 0\\/2/.test(t)&&/нужен крестьянин/.test(t)?'PASS':'FAIL:'+t.slice(0,240))+'  1 empty farm warns "0/2 — нужен крестьянин"');
r.push((/color:#a35c00/.test(t)?'PASS':'FAIL:no warn color')+'  2 warning is drawn in the alert colour');

/* 3-5.Назначаем рабочих: счёт растёт ровно за крестьянами, приписанными к ферме */
const p1=addUnit(0,'peasant',P0_BASE[0]+2,P0_BASE[1]+2,null); p1.jobB=farm.id;
t=panelText();
r.push((/Рабочие: 1\\/2/.test(t)&&!/нужен крестьянин/.test(t)?'PASS':'FAIL:'+t.slice(0,240))+'  3 one worker -> "Рабочие: 1/2"');
const p2=addUnit(0,'peasant',P0_BASE[0]+3,P0_BASE[1]+2,null); p2.jobB=farm.id;
t=panelText();
r.push((/Рабочие: 2\\/2/.test(t)?'PASS':'FAIL:'+t.slice(0,240))+'  4 both slots filled -> "2/2"');
const p3=addUnit(0,'peasant',P0_BASE[0]+4,P0_BASE[1]+2,null);   // без jobB — не считается
t=panelText();
r.push((/Рабочие: 2\\/2/.test(t)&&freeWorkersAt(farm)===2?'PASS':'FAIL:n='+freeWorkersAt(farm))+'  5 unassigned peasant is not counted');

/* 6.Смерть рабочего — индикатор гаснет обратно (сигнатура пересборки ловит это) */
const sigBefore=(()=>{ document.getElementById('contextPanel').dataset.sig=''; buildBottombar(); return document.getElementById('contextPanel').dataset.sig; })();
destroyEntity(p2,null);
const sigAfter=(()=>{ buildBottombar(); return document.getElementById('contextPanel').dataset.sig; })();
r.push((sigBefore!==sigAfter?'PASS':'FAIL:sig unchanged')+'  6 worker count is part of the rebuild signature');
t=panelText();
r.push((/Рабочие: 1\\/2/.test(t)?'PASS':'FAIL:'+t.slice(0,240))+'  7 after death the panel shows 1/2 again');

/* 8.Здания без рабочих мест индикатор не показывают */
t=panelText(); Game.sel=[keep.id]; t=panelText();
r.push((!/Рабочие:/.test(t)?'PASS':'FAIL:keep shows worker line')+'  8 keep (no worker slots) shows no indicator');
Game.sel=[p1.id]; t=panelText();
r.push((!/Рабочие:/.test(t)?'PASS':'FAIL:unit shows worker line')+'  9 selected unit shows no worker line');

/* 10.Ферма реально работает только с рабочими: без них еда не растёт */
{ Game.sel=[farm.id];
  for(const u of G.units.slice()) if(u.owner===0&&u.type==='peasant') destroyEntity(u,null);
  G.players[0].res.f=0;
  for(let i=0;i<600;i++) simTick(1/30);          // 20 секунд сим-времени
  const f0=G.players[0].res.f;
  r.push((f0<=0.01?'PASS':'FAIL:food +'+f0.toFixed(1)+' with no workers')+' 10 staffless farm produces nothing');
  const w=addUnit(0,'peasant',farm.tx,farm.ty,null); w.jobB=farm.id; w.order={kind:'work'};
  for(let i=0;i<2400;i++) simTick(1/30);   // 80с: несколько урожаев + доставка в амбар
  r.push((G.players[0].res.f>f0?'PASS':'FAIL:farmer produced nothing')+' 11 a worker gets the farm producing'); }

console.log(r.join('\\n'));
if(r.filter(x=>x.startsWith('FAIL')).length) process.exit(1);
`;
try{ vm.runInThisContext(src+'\n;(function(){'+harness+'})()', {filename:'game.js'}); }
catch(e){ console.error('FATAL', e&&e.stack); process.exit(1); }
