// Exact two-player reachability search. Compress the remaining physical cards
// into <= 16 bits. A table needs its membership, attacks and uncovered attacks.
(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory(require('./engine'));
  else root.DurakEndgame=factory(root.DurakEngine);
})(globalThis,function(E){
  'use strict';
  const bitIndex=b=>31-Math.clz32(b);
  function solver(cards,trump,rules){
    const index=new Int8Array(52).fill(-1), n=cards.length;
    const covers=new Uint16Array(n),same=new Uint16Array(n);
    const count=new Uint8Array(1<<n),matches=new Uint16Array(1<<n);
    for(let i=0;i<n;i++) {
      index[cards[i]]=i;
      for(let j=0;j<n;j++){
        if(E.beats(cards[j],cards[i],trump))covers[i]|=1<<j;
        if(E.rank(cards[i])===E.rank(cards[j]))same[i]|=1<<j;
      }
    }
    for(let m=1;m<count.length;m++){
      const low=m & -m;count[m]=1+count[m^low];matches[m]=matches[m^low]|same[bitIndex(low)];
    }
    const tt=new Map();
    function evaluate(g,ordered,deadline=Infinity){
      let nodes=0;
      const path=new Set(), mask=h=>h.reduce((m,c)=>m | 1<<index[c],0);
      // a,b are the hands of the lead and defender. Results in each invocation
      // are expressed from the lead's perspective (+1 / 0 / -1).
      function value(a,b,table,attacks,open,taking,limit,first,back,alpha,beta){
        if((++nodes&1023)===0 && performance.now()>=deadline)throw new Error('Search deadline');
        if(!table && (!a||!b))return a? -1:b?1:0;
        const defense=open!==0 && !taking;
        const id=String.fromCharCode(a,b,table,attacks,open,limit+(taking?8:0)+(first?16:0)+(back?32:0));
        const cached=tt.get(id);
        if(cached!==undefined)return cached;
        // A repeated position can be held forever. Never store a path-dependent draw.
        if(path.has(id)){cycles++;return 0;}
        path.add(id);
        const startLoops=cycles;
        const oldLo=alpha,oldHi=beta;
        let best=defense?1:-1;
        const max=first&&rules.firstRoundFive?Math.min(5,rules.maxPairs):rules.maxPairs;
        function offer(v){
          if(defense){best=Math.min(best,v);beta=Math.min(beta,best);}
          else{best=Math.max(best,v);alpha=Math.max(alpha,best);}
          return alpha>=beta;
        }
        function roundEnd(){
          if(taking){
            const full=b|table;
            return value(a,full,0,0,0,false,Math.min(rules.maxPairs,count[full]),false,false,alpha,beta);
          }
          return -value(b,a,0,0,0,false,Math.min(rules.maxPairs,count[a]),false,false,-beta,-alpha);
        }
        let closed=false;
        if(defense){
          let target=open,played=false;
          while(target && !closed){
            const t=target&-target;target^=t;
            let valid=b&covers[bitIndex(t)];
            while(valid&&!closed){
              const c=valid&-valid;valid^=c;played=true;
              closed=offer(value(a,b^c,table|c,attacks,open^t,false,limit,first,back,alpha,beta));
            }
          }
          if(!closed && rules.transfer && open===table && (rules.transferBack||!back) && count[attacks]<Math.min(max,count[a])){
            let match=b&matches[open];
            while(match&&!closed){
              const c=match&-match;match^=c;played=true;
              closed=offer(-value(b^c,a,table|c,attacks|c,open|c,false,Math.min(max,count[a]),first,true,-beta,-alpha));
            }
          }
          if(!closed && (!rules.mustCover||!played))
            offer(value(a,b,table,attacks,open,true,limit,first,back,alpha,beta));
        }else{
          let valid=!table?a:count[attacks]<limit && (!taking||rules.throwAfterTake)?a&matches[table]:0;
          while(valid && !closed){
            const c=valid&-valid;valid^=c;
            closed=offer(value(a^c,b,table|c,attacks|c,open|c,taking,limit,first,back,alpha,beta));
          }
          if(table&&!closed)offer(roundEnd());
        }
        path.delete(id);
        // An extremal proof cannot rely on a repeated-position draw. Store
        // interior bounds only when the explored subtree had no repetitions.
        if(best===1 && best>=oldHi || best===-1 && best<=oldLo || best>oldLo && best<oldHi && cycles===startLoops){
          if(tt.size>180000)tt.clear();
          tt.set(id,best);
        }
        return best;
      }
      let cycles=0;
      function after(s,alpha,beta){
        if(s.result)return s.result.loser===null?0:s.result.loser===g.turn?-1:1;
        let table=0,attacks=0,open=0;
        for(const [ac,bc] of s.pairs){
          const x=1<<index[ac];attacks|=x;table|=x;
          if(bc===null)open|=x;else table|=1<<index[bc];
        }
        const lead=s.attack===g.turn, a=mask(s.hands[s.attack]),b=mask(s.hands[s.defender]);
        const result=value(a,b,table,attacks,open,s.taking,s.limit,s.round===1,
          s.visited===3,lead?alpha:-beta,lead?beta:-alpha);
        return lead?result:-result;
      }
      let pick=ordered[0],best=-2;
      for(const m of ordered){
        const s=E.copy(g);E.advance(s,m);const result=after(s,Math.max(-1,best),1);
        if(result>best){pick=m;best=result;}if(best===1)break;
      }
      return {move:pick,value:best||0,nodes};
    }
    return {evaluate,index,trump,rules};
  }
  function solve(g,ordered,cache=new Map(),deadline=Infinity){
    const all=g.hands.flat().concat(g.pairs.flat().filter(c=>c!==null));
    if(g.hands.length!==2||g.stock.length||all.length>16)throw new RangeError('Solver requires a known two-seat endgame of at most 16 cards');
    let s=cache.get('solver');
    if(!s || ['maxPairs','firstRoundFive','mustCover','transfer','transferBack','throwAfterTake'].some(k=>s.rules[k]!==g.rules[k]) || s.trump!==g.trump || all.some(c=>s.index[c]<0)){
      s=solver(all.sort((a,b)=>(E.suit(a)===g.trump)-(E.suit(b)===g.trump)||E.rank(a)-E.rank(b)||a-b),g.trump,g.rules);
      cache.set('solver',s);
    }
    return s.evaluate(g,ordered,deadline);
  }
  return {solve};
});
