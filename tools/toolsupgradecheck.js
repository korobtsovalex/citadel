/* Проверка апгрейда «Топоры и кирки»: добыча дерева за 90с без и с ним.
   node tools/toolsupgradecheck.js */
'use strict';
const vm = require('vm'), fs = require('fs'), path = require('path');

function run(toolsLv){
  const c = { console, Math, Date, window:{}, performance:{now:()=>Date.now()} };
  c.Game = { assets:{}, sound:null, wallRot:0, sel:[] };
  vm.createContext(c);
  for(const f of ['core.js','sim.js','bot.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..','js',f),'utf8'), c, {filename:f});
  const out = vm.runInContext(`
    setMapSize('small'); G = makeGame(genMap());
    G.keep0 = addBuilding(0,'keep',P0_BASE[0],P0_BASE[1]);
    // живой лес с подходом: любой тайл FOREST, у которого есть проходимый сосед
    var fi = -1;
    for(var i=0;i<MAP*MAP;i++){
      if(G.map[i]===TERRAIN.FOREST && G.deposit[i]>0){
        var x=i%MAP, y=(i/MAP)|0;
        if(tilePassable(x+1,y,-1)){ fi=i; break; }
      }
    }
    addBuilding(0,'sawmill',P0_BASE[0]+1,P0_BASE[1]);   // пункт сдачи дерева
    var p = addUnit(0,'peasant',(fi%MAP)+1,((fi/MAP)|0),G.keep0);
    p.order = {kind:'gather', ti:fi, terrain:TERRAIN.FOREST}; p.jobB=null;
    G.up[0].tools = ${toolsLv};
    G.players[0].res.f = 5000;                 // без голода
    var start = G.players[0].res.w;
    var batches = [];                          // размеры партий при сдаче
    var _add = addResource;
    addResource = function(pid,res,amt){ if(pid===0&&res==='w') batches.push(Math.round(amt)); return _add(pid,res,amt); };
    for(var s=0;s<90*30;s++) simTick(1/30);     // 90 секунд добычи
    addResource = _add;
    ({ wood: Math.round(G.players[0].res.w - start),
       depUsed: Math.round(150 - G.deposit[fi]),
       batch: batches.length?batches[batches.length-1]:0 });
  `, c);
  return out;
}

const a = run(0), b = run(1);
console.log('Без апгрейда: добыто', a.wood, 'дерева, из тайла ушло', a.depUsed, '| размер последней партии:', a.batch);
console.log('С  апгрейдом: добыто', b.wood, 'дерева, из тайла ушло', b.depUsed, '| размер последней партии:', b.batch);
console.log('Отношение добычи:', (b.wood / a.wood).toFixed(2), '(ожидаем ~1.25)');
console.log('Отношение расхода тайла:', (b.depUsed / a.depUsed).toFixed(2), '(тоже ~1.25 — месторождение кончается быстрее, логично)');
