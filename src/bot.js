(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require('./engine'),require('./belief'),require('./difficulty'),require('./endgame'),require('./rollout'),require('./ismcts'),require('./response'));
  else root.DurakBot=factory(root.DurakEngine,root.DurakBelief,root.DurakDifficulty,root.DurakEndgame,root.DurakRollout,root.DurakISMCTS,root.DurakResponse);
})(globalThis,function(E,B,D,Endgame,Fast,ISMCTS,Response){
  'use strict';
  const {rank,suit,beats}=E;
  const {solve}=Endgame;
  // The same scorer works on an observation or the acting seat's local rollout context.
  function context(hand,g,stockCount,counts,belief,simple){
    const freq=new Uint8Array(13),suits=new Uint8Array(4);
    for(const c of hand){freq[rank(c)]++;suits[suit(c)]++;}
    let next=(g.defender+1)%counts.length;
    while(g.out & 1<<next)next=(next+1)%counts.length;
    return {hand,g,stockCount,counts,belief,simple,freq,suits,next};
  }
  function scores(m,x){
    const {hand,g,stockCount,freq,suits,counts,belief,simple}=x;
    const c=m.c, r=c===undefined?0:rank(c), s=c===undefined?-1:suit(c);
    const trump=s===g.trump, early=stockCount>2, pair=freq[r]-1;
    const strength=r*(early?.39:.27)+(trump?(early?6.6:4.3):0);
    if(m.type==='end')return g.taking?-.35:.4;
    if(m.type==='take'){
      if(simple)return -4;
      let value=-1.5-g.pairs.length*.95-Math.max(0,hand.length-6)*.65;
      for(const [a,b] of g.pairs){
        if(suit(a)===g.trump && early)value+=2.7+rank(a)*.14;
        if(b!==null)value-=1.25;
        if(freq[rank(a)] && early)value+=.48;
      }
      return value-(early?0:3.7)-(counts[g.attack]===0 && !stockCount?12:0);
    }
    if(m.type==='cover'){
      const target=g.pairs[m.i][0];
      if(simple)return 6-r*.32-(trump && suit(target)!==g.trump?2.0:0);
      const costly=trump && suit(target)!==g.trump;
      return 5.8-r*.38-(costly?(early?8.2:4.9):0)+(!early && hand.length===1?12:0)
        +rank(target)*.14-Math.max(0,pair)*.31+(suits[s]===1&&!trump?.3:0);
    }
    if(m.type==='transfer'){
      return 7.5-strength*.75+Math.max(-2,Math.min(2,5-counts[x.next]))*.45+
        (suits[g.trump]===0?.85:0)+(hand.length===1 && !stockCount?9:0);
    }
    if(simple){
      let knownCover=0;
      if(belief)for(let k=c+1;k<(s+1)*13;k++)if(belief.prob[k][g.defender]>.999999){knownCover=.42;break;}
      return 4.7-r*.31-(trump?3.3:0)-knownCover;
    }
    let value=6.1-strength+Math.min(3,pair)*1.65+(suits[s]===1&&!trump?.32:0);
    if(g.pairs.length){
      value+=(g.taking?1.15:-.55)-(g.taking && early && (trump||r===12)?2.35:0);
      if(!g.taking && !stockCount && counts[g.defender]===1 && hand.length>1)value-=1.9;
    }
    if(!stockCount && hand.length===1)value+=18;
    if(!early && (pair===hand.length-1 || !trump&&suits[s]===1))value+=1.5;
    if(belief && !g.taking){
      let cover=0, trumpMass=0, sameRank=0;
      for(let k=0;k<52;k++){
        const p=belief.prob[k][g.defender];
        if(suit(k)===s && k>c)cover+=p;
        if(suit(k)===g.trump)trumpMass+=p;
        if(rank(k)===r)sameRank+=p;
      }
      value+=2.6/(.65+cover)+(cover<.5 && trumpMass>.5 && !trump?.65:0);
      if(g.rules.transfer)value-=Math.min(2,sameRank)*.65;
    }
    return value;
  }
  function rolloutMove(g,options,random){
    if(options.length===1)return options[0];
    const x=context(g.hands[g.turn],g,g.stock.length,g.hands.map(h=>h.length),null,false);
    let best=options[0],high=-Infinity;
    for(const m of options){const v=scores(m,x)+random()*.95;if(v>high){high=v;best=m;}}
    return best;
  }
  const outcome=(g,self)=>g.result.loser===null?0:g.result.loser===self?-1:1;
  function rollout(g,self,random,style=0){
    if(g.hands.length===2 && !g.rules.transfer)return Fast.duel(g,self,random,style);
    // A player who has gone out is already safe, even if the remaining table plays on.
    for(let steps=0;steps<2000;steps++){
      if(g.result)return outcome(g,self);
      if(g.out & 1<<self)return 1;
      E.advance(g,rolloutMove(g,E.moves(g),random));
    }
    return 0; // unresolved rollout, neutral Monte Carlo sample
  }

  function createBot({difficulty='hard',memory='perfect',rules,seed=1,config={}}={}){
    const expected=rules?E.rules(rules):null;
    const cfg=D.settings(difficulty,config),random=E.rng(seed),mem=B.createMemory(memory,E.rng(seed^0x7acc3));
    const table=new Map();
    let lastStats={};
    function choose(v){
      if(expected && Object.keys(expected).some(k=>v.rules[k]!==expected[k]))throw new Error('Bot and observation rules differ');
      const deadline=cfg.realtime?performance.now()+cfg.timeMs*.88:Infinity;
      if(v.turn!==v.self || !v.legal.length)throw new RangeError('No turn for this seat');
      mem.sync(v);
      lastStats={algorithm:'forced',rollouts:0};
      if(v.legal.length===1)return v.legal[0];
      const belief=cfg.simple && mem.mode==='none' && !cfg.simulations && !cfg.endCards?null:B.model(v,mem);
      const x=context(v.own,v,v.stockCount,v.counts,belief,cfg.simple);
      const ranked=v.legal.map(m=>({m,h:scores(m,x)+random()*cfg.noise,sum:0,n:0}));
      ranked.sort((a,b)=>b.h-a.h);
      if(belief?.exact && cfg.endCards && v.counts.reduce((a,b)=>a+b,0)+v.pairs.reduce((a,p)=>a+1+(p[1]!==null),0)<=cfg.endCards){
        try{
          const world=belief.sample(random);
          let order=ranked.map(a=>a.m);
          if(cfg.responseNodes)order=Response.preferred(world,order,cfg.responseNodes,deadline);
          const exact=solve(world,order,table,deadline);
          lastStats={algorithm:'exact',value:exact.value,nodes:exact.nodes,rollouts:0};return exact.move;
        }catch(e){
          if(e.message!=='Search deadline')throw e;
          lastStats={algorithm:'deadline-heuristic',rollouts:0};return ranked[0].m;
        }
      }
      if(cfg.error && random()<cfg.error){
        const slip=ranked.filter((a,i)=>i>0 && (i<=2 || a.m.type==='take' || a.m.type==='end'));
        lastStats.algorithm='slip';return slip[Math.floor(random()*slip.length)].m;
      }
      if(!cfg.simulations){lastStats.algorithm='heuristic';return ranked[0].m;}
      if(cfg.algorithm==='ismcts'){
        const result=ISMCTS.search(v,belief,ranked,cfg.simulations,random,(state,id,r)=>rollout(state,id,r,r()<cfg.opponentMix),deadline);
        lastStats={algorithm:'ismcts',rollouts:result.completed};return result.move;
      }
      const candidates=ranked, budget=Math.max(candidates.length,cfg.simulations);
      // Equal seeds and deals for all root moves reduce variance of their difference.
      const sweeps=Math.max(1,Math.floor(budget/candidates.length));
      let completed=0;
      for(let i=0;i<sweeps;i++){
        if(cfg.realtime && i>0 && performance.now()>=deadline)break;
        completed++;
        const world=belief.sample(random),seed=Math.floor(random()*4294967296);
        const style=Math.floor((i+1)*cfg.opponentMix)>Math.floor(i*cfg.opponentMix);
        for(const a of candidates){
          const g=E.copy(world);E.advance(g,a.m);
          a.sum+=rollout(g,v.self,E.rng(seed),style);a.n++;
        }
      }
      const top=ranked[0].h;
      const value=a=>(a.sum+2.4*Math.tanh((a.h-top)/4))/(a.n+2.4);
      candidates.sort((a,b)=>value(b)-value(a)||b.h-a.h);
      lastStats={algorithm:'pimc',rollouts:completed*candidates.length};return candidates[0].m;
    }
    return {observe:mem.observe,chooseAttack:choose,chooseDefense:choose,chooseThrowIn:choose,
      get stats(){return {...lastStats};},config:cfg};
  }
  return {createBot,solve,rollout,rolloutMove,scores,context};
});
