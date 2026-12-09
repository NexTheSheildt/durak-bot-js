// Order equally optimal endgames by how a cost-conscious opponent might respond.
// A bounded best response is only a move-ordering hint for the exact solver.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./engine'));
  else root.DurakResponse=factory(root.DurakEngine);
})(globalThis,function(E){
  'use strict';
  function cheapScore(m,g){
    if(m.type==='end')return -1;if(m.type==='take')return -20;
    return 12-E.rank(m.c)*.35-(E.suit(m.c)===g.trump?6:0)+(m.type==='transfer'?.5:0);
  }
  function preferred(g,ordered,budget,deadline=Infinity){
    const self=g.turn,memo=new Map();
    function explore(s,quota,depth){
      if(s.result)return s.result.loser===null?0:s.result.loser===self?-1:1;
      if(--quota.left<0||depth>65)return -.01;
      if(deadline!==Infinity && (quota.left&63)===0 && performance.now()>=deadline)throw Error('Search deadline');
      const key=[s.turn,s.attack,s.limit,+s.taking,s.round===1,s.visited,s.hands[0].join('.'),s.hands[1].join('.'),s.pairs.join('/')].join('|');
      if(memo.has(key))return memo.get(key);
      const legal=E.moves(s).sort((a,b)=>cheapScore(b,s)-cheapScore(a,s));
      const n=s.turn===self?legal.length:1;
      let best=-1;
      for(let i=0;i<n;i++){
        const child=E.copy(s);E.advance(child,legal[i]);
        const score=explore(child,quota,depth+1)*.996;
        if(score>best)best=score;
        if(best>.83 || quota.left<0)break;
      }
      if(quota.left>=0)memo.set(key,best);
      return best;
    }
    return ordered.map((m,i)=>{
      const s=E.copy(g);E.advance(s,m);return {m,i,score:explore(s,{left:budget},0)};
    }).sort((a,b)=>b.score-a.score||a.i-b.i).map(a=>a.m);
  }
  return {preferred};
});
