// Optimised form of the heuristic rollout for a two-seat, non-transfer bout.
// Its input is a private *sample*. Only the acting hand is read by the policy.
(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require('./engine'));
  else root.DurakRollout=factory(root.DurakEngine);
})(globalThis,function(E){
  'use strict';
  const ranks=Array.from({length:52},(_,i)=>E.rank(i)), suits=Array.from({length:52},(_,i)=>E.suit(i));
  const beats=Array.from({length:4},(_,t)=>Array.from({length:52},(_,a)=>Uint8Array.from(ranks,(_,c)=>E.beats(c,a,t))));
  function duel(g,self,random,opponentStyle=0){
    if(g.result)return g.result.loser===null?0:g.result.loser===self?-1:1;
    const hands=g.hands,stock=g.stock,rules=g.rules,t=g.trump, beat=beats[t];
    const freq=[new Uint8Array(13),new Uint8Array(13)];
    for(let p=0;p<2;p++)for(const c of hands[p])freq[p][ranks[c]]++;
    let a=g.attack,d=1-a,taking=g.taking,limit=g.limit;
    const table=[];let pairs=g.pairs.length,mask=0,target=-1;
    for(const [c,b] of g.pairs){
      table.push(c);mask|=1<<ranks[c];
      if(b===null)target=c;else{table.push(b);mask|=1<<ranks[b];}
    }
    function playCard(p,i){
      const h=hands[p],c=h[i];h[i]=h[h.length-1];h.pop();
      freq[p][ranks[c]]--;table.push(c);mask|=1<<ranks[c];return c;
    }
    // Seeded, small perturbations break ties without allocating move objects.
    for(let steps=0;steps<2000;steps++){
      const early=stock.length>2;
      if(target>=0 && !taking){
        const h=hands[d],allowed=beat[target];
        let best=-Infinity,index=-1;
        for(let i=0;i<h.length;i++){
          const c=h[i];if(!allowed[c])continue;
          const score=(opponentStyle && d!==self)?12-ranks[c]*.35-(suits[c]===t?6:0):5.8-ranks[c]*.38-(suits[c]===t&&suits[target]!==t?(early?8.2:4.9):0)
            + ranks[target]*.14-(freq[d][ranks[c]]-1)*.31+random()*.85;
          if(score>best){best=score;index=i;}
        }
        const pickup=-1.5-pairs*.95-(table.length-pairs)*1.25-Math.max(0,h.length-6)*.65
          +(suits[target]===t && early?2.7+ranks[target]*.14:0)-(early?0:3.7);
        if(index<0 || !(opponentStyle && d!==self) && !rules.mustCover && best<pickup)taking=true;
        else{playCard(d,index);target=-1;}
        continue;
      }
      const h=hands[a];let best=pairs?(taking?-.35:.4):-Infinity,index=-1;
      if(pairs<limit && (!taking||rules.throwAfterTake)){
        for(let i=0;i<h.length;i++){
          const c=h[i],r=ranks[c],tr=suits[c]===t;
          if(pairs && !(mask & 1<<r))continue;
          let score=6.1-r*(early?.39:.27)-(tr?(early?6.6:4.3):0)
            +Math.min(3,freq[a][r]-1)*1.65+random()*.95;
          if(pairs)score+=(taking?1.15:-.55)-(taking && early&&(tr||r===12)?2.35:0);
          if(!stock.length && h.length===1)score+=18;
          if(opponentStyle && a!==self)score=12-r*.35-(tr?6:0);
          if(score>best){best=score;index=i;}
        }
      }
      if(index>=0){target=playCard(a,index);pairs++;continue;}
      if(taking)for(const c of table){hands[d].push(c);freq[d][ranks[c]]++;}
      for(let k=0;k<2;k++){
        const p=k===0?a:d,hand=hands[p];
        while(stock.length && hand.length<6){const c=stock.pop();hand.push(c);freq[p][ranks[c]]++;}
      }
      if(!stock.length && (!hands[0].length||!hands[1].length)){
        if(!hands[0].length&&!hands[1].length)return 0;
        return hands[self].length?-1:1;
      }
      if(!taking){a=d;d=1-a;}
      taking=false;target=-1;pairs=0;mask=0;table.length=0;
      limit=Math.min(rules.maxPairs,hands[d].length);
    }
    return 0;
  }
  return {duel};
});
