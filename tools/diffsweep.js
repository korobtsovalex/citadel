'use strict';
const vm=require('vm'), fs=require('fs');
const src=['js/core.js','js/sim.js','js/bot.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n');
function mkCtx(){ return new Proxy({}, {get:(t,p)=>{ if(p==='canvas')return {}; return (...a)=>({width:10}); }, set:()=>true}); }
function run(diff){
  const sandbox={ console, window:{addEventListener(){},innerWidth:1280,innerHeight:720},
    document:{getElementById(){return {classList:{add(){},remove(){},toggle(){}},style:{},getContext:mkCtx,appendChild(){},children:[],getBoundingClientRect(){return{left:0,top:0}}};}, createElement(){return sandbox.document.getElementById();}, querySelectorAll(){return[];}},
    Game:{sound:null,cam:{x:0,y:0,zoom:1},sel:[]}};
  vm.createContext(sandbox);
  const script=src+`
  ;(function(diff){
    let map=genMap(); G=makeGame(map);
    G.keep0=addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
    G.keep1=addBuilding(1,'keep',P1_BASE[0],P1_BASE[1]);
    for(let i=0;i<5;i++) assignWorker(addUnit(0,'peasant',P0_BASE[0]+Math.random()*2,P0_BASE[1]+Math.random()*2,G.keep0));
    for(let i=0;i<5;i++) assignWorker(addUnit(1,'peasant',P1_BASE[0]+Math.random()*2,P1_BASE[1]+Math.random()*2,G.keep1));
    botApplyDifficulty(diff);
    const dt=1/30; let tWin=-1, wave=false;
    for(let step=0; step<30*900 && !G.over; step++){ simTick(dt);
      const pl=G.players[0]; pl.res.w=Math.max(pl.res.w,250); pl.res.f=Math.max(pl.res.f,130);
      if(step%40===0){ trainStart(0,'spearman'); trainStart(0,'archer'); }
      if(G.time>300 && !wave){ const a=G.units.filter(u=>u.owner===0&&!UNIT[u.type].worker); if(a.length>=3){issueMove(a,P1_BASE[0],P1_BASE[1],true);wave=true;} }
      if(G.over) tWin=G.time;
    }
    console.log(diff+': over='+G.over+' winner='+(G.winner===0?'PLAYER':G.winner===1?'BOT':'-')+' tWin='+(tWin>0?Math.floor(tWin)+'s':'15m+')+' botArmy='+armyCount(1)+' botB='+G.buildings.filter(b=>b.owner===1).length);
  })('${diff}')`;
  vm.runInContext(script, sandbox, {filename:'g.js'});
}
['easy','normal','hard'].forEach(run);
