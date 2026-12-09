// Single-observer ISMCTS. Nodes share public action history, augmented by
// private draws of the root seat. A child is selectable only when available.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./engine'));
  else root.DurakISMCTS=factory(root.DurakEngine);
})(globalThis,function(E){
  'use strict';
  const code=m=>m.type+(m.c??'')+'.'+(m.i??'');
  const node=()=>({children:new Map(),visits:0});
  function search(v,belief,ranked,budget,random,rollout,deadline){
    const root=node(),id=v.self, scale=1.2;
    let completed=0;
    for(let i=0;i<budget;i++){
      if(i && deadline!==Infinity && performance.now()>=deadline)break;
      const g=belief.sample(random),path=[],rootOrder=ranked.map(a=>a.m);
      let tree=root;
      while(!g.result && !(g.out & 1<<id)){
        const options=tree===root?rootOrder:E.moves(g),who=g.turn;
        let best=-Infinity,edge,move;
        for(const m of options){
          const k=code(m);let child=tree.children.get(k);
          if(!child){child={wins:0,n:0,available:0,branches:new Map()};tree.children.set(k,child);}
          child.available++;
          const u=child.n?child.wins/child.n+scale*Math.sqrt(Math.log(child.available)/child.n):Infinity;
          if(u>best){best=u;edge=child;move=m;}
        }
        tree.visits++;path.push([edge,who]);
        const stock=g.stock.length;E.advance(g,move);
        if(!edge.n)break;
        // Only the root observer can distinguish the composition of its new hand.
        const branch=stock===g.stock.length?'':g.hands[id].slice().sort((a,b)=>a-b).join('.');
        if(!edge.branches.has(branch))edge.branches.set(branch,node());
        tree=edge.branches.get(branch);
      }
      const score=rollout(g,id,random);
      for(const [edge,who] of path){edge.n++;edge.wins+=who===id?score:-score;}
      completed++;
    }
    const best=ranked.reduce((a,b)=>(root.children.get(code(b.m))?.n||0)>(root.children.get(code(a.m))?.n||0)?b:a);
    return {move:best.m,completed};
  }
  return {search};
});
