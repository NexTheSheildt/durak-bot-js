// A forgotten discard occupies an anonymous slot. Its real identity never enters a world.
(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory(require('./engine'));
  else root.DurakBelief=factory(root.DurakEngine);
})(globalThis,function(E){
  'use strict';
  const {suit,rank,beats}=E;
  const packs={36:E.cards(36),52:E.cards(52)};
  const memoryDefaults={mode:'perfect',rounds:3,remember:.9,decay:.025};
  function createMemory(config='perfect',random=E.rng(1)){
    const opt={...memoryDefaults,...(typeof config==='string'?{mode:config}:config)};
    if(!['none','short','trumps','good','perfect'].includes(opt.mode) ||
      !Number.isInteger(opt.rounds)||opt.rounds<1||!(opt.remember>=0&&opt.remember<=1)||!(opt.decay>=0&&opt.decay<=1))
      throw new RangeError('Invalid memory');
    const facts=new Map(),signals=[];
    let last=0,currentRound=0;
    function track(c,trump){return opt.mode!=='none' && (opt.mode!=='trumps'||suit(c)===trump||rank(c)===12);}
    function enterRound(round){
      if(round<=currentRound)return;
      for(const [c,f] of facts) if((opt.mode==='short' && round-f.round>opt.rounds) ||
        (opt.mode==='good' && random()<1-Math.pow(1-opt.decay,round-currentRound))) facts.delete(c);
      for(let i=signals.length-1;i>=0;i--){
        if(opt.mode==='short' && round-signals[i].round>opt.rounds ||
          opt.mode==='good' && random()<1-Math.pow(1-opt.decay,round-currentRound))signals.splice(i,1);
      }
      currentRound=round;
    }
    function observe(e){
      if(e.id && e.id<=last)return;
      if(e.id)last=e.id;
      if(opt.mode==='none')return;
      enterRound(e.round);
      if(e.kind==='show')facts.delete(e.c);
      const loc=e.kind==='discard'?'discard':e.who;
      if(['discard','pickup','bottom'].includes(e.kind)) for(const c of e.cards||[e.c])
        if(track(c,e.trump) && (opt.mode!=='good'||random()<opt.remember))
          facts.set(c,{loc,round:e.round});
      if(e.kind==='draw'){
        // A secret draw can supply any previously missing card. Keep only a softened signal.
        for(const s of signals) if(s.who===e.who){s.strength*=.45;s.hard=false;}
      }
      if(e.kind==='pickup'||e.kind==='bottom'){
        const gained=e.cards||[e.c];
        for(const s of signals) if(s.who===e.who) for(const c of gained) s.except|=1n<<BigInt(c);
      }
      if(e.kind==='show' && e.play==='cover' && suit(e.c)===e.trump && suit(e.target)!==e.trump ||
        e.kind==='pass' && e.useful || e.kind==='take') {
        const factors=new Float64Array(52).fill(1);
        for(let c=0;c<52;c++){
          if(!track(c,e.trump))continue;
          if(e.kind==='take' && e.targets.some(a=>beats(c,a,e.trump)))factors[c]=suit(c)===e.trump?.82:.52;
          if(e.kind==='pass' && (e.mask & 1<<rank(c)))factors[c]=e.taking?.55:.83;
          if(e.kind==='show'){
            if(suit(c)===suit(e.target)&&c>e.target)factors[c]=.43;
            if(suit(c)===e.trump&&rank(e.target)<9)factors[c]=1.12;
          }
        }
        signals.push({who:e.who,round:e.round,strength:1,hard:e.kind==='take'&&e.forced,except:0n,factors});
      }
    }
    function sync(v){
      if(opt.mode!=='none' && v.serial>last && v.history) for(const e of v.history) if(e.id>last) observe(e);
      enterRound(v.round);
    }
    function weights(v,p,pool) {
      const w=new Float64Array(52);w.fill(1);
      for(const s of signals) {
        if(s.who!==p)continue;
        for(const c of pool){
          if(!track(c,v.trump) || !w[c] || (s.except && (s.except & 1n<<BigInt(c))))continue;
          const factor=s.hard && s.factors[c]<1?0:s.factors[c];
          if(factor!==1) w[c]=factor===0?0:Math.max(.025,Math.min(8,w[c]*Math.pow(factor,s.strength)));
        }
      }
      return w;
    }
    return {observe,sync,facts,weights,mode:opt.mode};
  }

  // Conditional weighted sampling without replacement. T[i,k] is the total
  // weight of choosing k of the cards i..end. The forward pass gives marginals.
  function binary(pool,k,weights){
    const n=pool.length,cols=k+1,t=new Float64Array((n+1)*cols);t[n*cols]=1;
    for(let i=n-1;i>=0;i--){
      const j=i*cols,b=j+cols;t[j]=1;
      for(let h=1;h<=Math.min(k,n-i);h++)t[j+h]=t[b+h]+weights[i]*t[b+h-1];
    }
    if(!t[k])throw Error('Inconsistent public constraints');
    function chance(i,h){
      if(!h)return 0;
      return weights[i]*t[(i+1)*cols+h-1]/t[i*cols+h];
    }
    const marginal=new Float64Array(n),forward=new Float64Array(k+1);forward[k]=1;
    for(let i=0;i<n;i++)for(let h=1;h<=k;h++)if(forward[h]){
      const flow=forward[h]*chance(i,h);forward[h]-=flow;forward[h-1]+=flow;marginal[i]+=flow;
    }
    return {marginal,pick(random){
      const a=[],b=[];let h=k;
      for(let i=0;i<n;i++){if(h && random()<chance(i,h)){a.push(pool[i]);h--;}else b.push(pool[i]);}
      return [a,b];
    }};
  }
  function model(v,mem){
    mem.sync(v);
    const n=v.counts.length,stock=n,dead=n+1, fixed=Array.from({length:n+2},()=>[]);
    const used=new Uint8Array(52);
    function put(c,p){if(!used[c]){used[c]=1;fixed[p].push(c);}}
    for(const c of v.own)put(c,v.self);
    for(const [a,b] of v.pairs){used[a]=1;if(b!==null)used[b]=1;}
    if(v.stockCount)put(v.bottom,stock);
    for(const [c,f] of mem.facts)put(c,f.loc==='discard'?dead:f.loc);
    const cap=v.counts.concat(v.stockCount,v.discardCount).map((k,i)=>k-fixed[i].length);
    const pool=packs[v.rules.deckSize].filter(c=>!used[c]);
    if(cap.some(k=>k<0)||cap.reduce((a,b)=>a+b,0)!==pool.length)throw Error('Inconsistent observation or event stream');
    const active=cap.map((k,p)=>k?p:-1).filter(p=>p>=0);
    const odds=active.map(p=>p<n?mem.weights(v,p,pool):null);
    const prob=Array.from({length:52},()=>new Float64Array(n+2));
    fixed.forEach((h,p)=>{for(const c of h)prob[c][p]=1;});
    let distribute;
    if(active.length<2){
      for(const c of pool)prob[c][active[0]]=1;
      distribute=()=>[pool];
    }else if(odds.every(row=>!row || pool.every(c=>row[c]===1))){
      for(const c of pool)for(const p of active)prob[c][p]=cap[p]/pool.length;
      distribute=random=>{
        const f=E.shuffle(pool.slice(),random);let i=0;
        return active.map(p=>{const start=i;i+=cap[p];return f.slice(start,i);});
      };
    }else if(active.length===3 && n===2){
      const p=1-v.self, w=pool.map(c=>odds[active.indexOf(p)][c]);
      const split=binary(pool,cap[p],w);
      pool.forEach((c,i)=>{prob[c][p]=split.marginal[i];
        for(const loc of [stock,dead])prob[c][loc]=(1-prob[c][p])*cap[loc]/(cap[stock]+cap[dead]);});
      distribute=random=>{
        const [hand,rest]=split.pick(random);E.shuffle(rest,random);
        return active.map(loc=>loc===p?hand:loc===stock?rest.slice(0,cap[stock]):rest.slice(cap[stock]));
      };
    }else if(active.length===2){
      const [a,b]=active, forcedA=[],forcedB=[],free=[],w=[];
      for(const c of pool){
        const x=odds[0]?.[c]??1,y=odds[1]?.[c]??1;
        if(!x){forcedB.push(c);prob[c][b]=1;}
        else if(!y){forcedA.push(c);prob[c][a]=1;}
        else{free.push(c);w.push(x/y);}
      }
      const k=cap[a]-forcedA.length;
      if(k<0||k>free.length)throw Error('Invalid forced counts');
      if(w.every(x=>x===w[0])){
        for(const c of free){prob[c][a]=k/free.length;prob[c][b]=1-prob[c][a];}
        distribute=random=>{const f=E.shuffle(free.slice(),random);return [forcedA.concat(f.slice(0,k)),forcedB.concat(f.slice(k))];};
      }else{
        const split=binary(free,k,w);
        free.forEach((c,i)=>{prob[c][a]=split.marginal[i];prob[c][b]=1-prob[c][a];});
        distribute=random=>{const [u,w]=split.pick(random);return [forcedA.concat(u),forcedB.concat(w)];};
      }
    }else{
      // Multiple hidden hands / forgotten discards: feasible weighted matchings.
      // The empirical marginals and the sampler describe the same finite ensemble.
      const slots=active.flatMap((p,i)=>Array(cap[p]).fill(i));
      const prng=E.rng((v.serial+1)*65537+v.bottom*53+v.self);
      const ensemble=[];
      for(let rep=0;rep<24;rep++){
        const assigned=new Int16Array(slots.length).fill(-1);
        const preferences=new Map();
        for(const c of E.shuffle(pool.slice(),prng)){
          const choices=[];
          for(let j=0;j<slots.length;j++){
            const w=odds[slots[j]]?.[c]??1;
            if(w)choices.push([j,-Math.log(Math.max(1e-15,prng()))/w]);
          }
          preferences.set(c,choices.sort((a,b)=>a[1]-b[1]).map(x=>x[0]));
          function place(card,seen){
            const order=preferences.get(card);
            for(const j of order)if(!seen[j] && assigned[j]<0){assigned[j]=card;return true;}
            for(const j of order)if(!seen[j]){
              seen[j]=1;if(place(assigned[j],seen)){assigned[j]=card;return true;}
            }
            return false;
          }
          if(!place(c,new Uint8Array(slots.length)))throw Error('Inconsistent matching');
        }
        const groups=active.map(()=>[]);
        assigned.forEach((c,j)=>{groups[slots[j]].push(c);prob[c][active[slots[j]]]+=1/24;});
        ensemble.push(groups);
      }
      distribute=random=>ensemble[Math.floor(random()*ensemble.length)];
    }
    const other=1-v.self;
    const exact=n===2 && !v.stockCount && (cap[dead]===0 || cap[other]===0 ||
      pool.filter(c=>(odds[active.indexOf(other)]?.[c]??1)>0).length===cap[other]);
    function sample(random){
      const groups=fixed.map(h=>h.slice()),parts=distribute(random);
      active.forEach((p,i)=>groups[p].push(...parts[i]));
      if(v.stockCount>1){const tail=groups[stock].slice(1);groups[stock]=[v.bottom,...E.shuffle(tail,random)];}
      return {...E.publicFields(v),hands:groups.slice(0,n),stock:groups[stock],discard:null};
    }
    return {prob,exact,sample,stock,dead};
  }
  return {createMemory,model,binary};
});
