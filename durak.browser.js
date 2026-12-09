// Собрано командой npm run build из файлов src/.
(function () {
function install() {
// Cards use suit * 13 + rank, with 0 = two and 12 = ace.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DurakEngine = api;
})(globalThis, function () {
  'use strict';
  const rank = c => c % 13;
  const suit = c => (c / 13) | 0;
  const cards = size => Array.from({length:52}, (_,c) => c).filter(c => size === 52 || rank(c) >= 4);
  const beats = (c, a, trump) => suit(c) === suit(a) ? c > a : suit(c) === trump;
  function rng(seed = 1) {
    let n = seed >>> 0;
    return () => {
      n = (n + 0x6D2B79F5) | 0;
      let t = Math.imul(n ^ n >>> 15, 1 | n);
      t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function shuffle(a, random) {
    for (let i=a.length-1; i>0; --i) {
      const j = Math.floor(random()*(i+1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const defaults = Object.freeze({deckSize:36, players:2, transfer:false, firstPlayer:'lowestTrump',noTrumpFirst:'random',
    firstRoundFive:false, maxPairs:6, throwAfterTake:true, afterTake:'attacker',
    throwers:'all', passReopens:true, transferBack:true, mustCover:false});
  function rules(input = {}) {
    const r = {...defaults, ...input};
    if (![36,52].includes(r.deckSize) || !Number.isInteger(r.players) || r.players<2 || r.players>6 ||
        !Number.isInteger(r.maxPairs) || r.maxPairs<1 || r.maxPairs>6 ||
        !['attacker','afterDefender'].includes(r.afterTake) || !['all','neighbors','attacker'].includes(r.throwers) ||
        !(r.noTrumpFirst==='random'||Number.isInteger(r.noTrumpFirst)&&r.noTrumpFirst>=0&&r.noTrumpFirst<r.players) ||
        !(['lowestTrump','random'].includes(r.firstPlayer) || Number.isInteger(r.firstPlayer) && r.firstPlayer>=0 && r.firstPlayer<r.players))
      throw new RangeError('Invalid Durak rules');
    for (const k of ['transfer','firstRoundFive','throwAfterTake','passReopens','transferBack','mustCover'])
      if (typeof r[k] !== 'boolean') throw new TypeError(k);
    return Object.freeze(r);
  }
  function nextSeat(g, p, direction=1) {
    do { p=(p+direction+g.hands.length)%g.hands.length; } while (g.out & (1<<p));
    return p;
  }
  const roundMax = g => Math.min(g.rules.maxPairs, g.round===1 && g.rules.firstRoundFive ? 5 : 6);
  function startRound(g, attacker) {
    g.attack=attacker;
    g.defender=nextSeat(g, attacker);
    g.turn=attacker;
    g.limit=Math.min(roundMax(g),g.hands[g.defender].length);
    g.taking=false; g.passed=0; g.visited=1<<g.defender; g.stage='attack';
  }
  function deal(config={}, seed=1) {
    const r=rules(config), random=typeof seed==='function'?seed:rng(seed);
    const stock=shuffle(cards(r.deckSize),random), bottom=stock[0], trump=suit(bottom);
    const hands=Array.from({length:r.players},()=>[]);
    for(let i=0;i<6;i++) for(const h of hands) h.push(stock.pop());
    let first=r.firstPlayer;
    if(first==='lowestTrump') {
      let lowest=53; first=r.noTrumpFirst;
      hands.forEach((h,p)=>{for(const c of h) if(suit(c)===trump && c<lowest) {lowest=c;first=p;}});
    }
    if(first==='random') first=Math.floor(random()*r.players);
    const g={rules:r,hands,stock,bottom,trump,pairs:[],discard:[],round:1,out:0,
      result:null,history:[],serial:0};
    if(!stock.length) g.history.push({kind:'bottom',who:r.players-1,c:bottom,round:1,trump,id:++g.serial});
    startRound(g,first);
    return g;
  }
  function rankMask(pairs) {
    let mask=0;
    for(const [a,b] of pairs) { mask|=1<<rank(a); if(b!==null) mask|=1<<rank(b); }
    return mask;
  }
  function moves(g) {
    if(g.result) return [];
    const hand=g.hands[g.turn], list=[];
    if(g.stage!=='defense') {
      if(!g.pairs.length) return hand.map(c=>({type:'attack',c}));
      list.push({type:'end'});
      if(g.pairs.length<g.limit && (!g.taking || g.rules.throwAfterTake)) {
        const mask=rankMask(g.pairs);
        for(const c of hand) if(mask & 1<<rank(c)) list.push({type:'attack',c});
      }
    } else {
      const next=nextSeat(g,g.defender), pending=g.pairs;
      const transfer=g.rules.transfer && pending.length<Math.min(roundMax(g),g.hands[next].length)
        && (g.rules.transferBack || !(g.visited & 1<<next)) && pending.every(p=>p[1]===null);
      for(const c of hand) {
        if(transfer && rank(c)===rank(pending[0][0])) list.push({type:'transfer',c});
        for(let i=0;i<pending.length;i++)
          if(pending[i][1]===null && beats(c,pending[i][0],g.trump)) list.push({type:'cover',c,i});
      }
      if(!g.rules.mustCover || !list.length) list.push({type:'take'});
    }
    return list;
  }
  const sameMove=(a,b)=>!!a && !!b && a.type===b.type && a.c===b.c && a.i===b.i;
  function canThrow(g,p) {
    return p!==g.defender && !(g.passed & 1<<p) && (p===g.attack || g.rules.throwers==='all' ||
      g.rules.throwers==='neighbors' && p===nextSeat(g,g.defender));
  }
  function finish(g, emit) {
    const d=g.defender, a=g.attack, taking=g.taking;
    const table=[];
    for(const [c,b] of g.pairs) {table.push(c); if(b!==null) table.push(b);}
    if(taking) g.hands[d].push(...table);
    else if(g.discard) g.discard.push(...table);
    if(emit) emit({kind:taking?'pickup':'discard',who:d,cards:table});
    let p=a;
    function refill(who) {
      const hand=g.hands[who];
      const count=Math.min(g.stock.length,Math.max(0,6-hand.length));
      for(let i=0;i<count;i++) hand.push(g.stock.pop());
      if(count && emit) {
        emit({kind:'draw',who,count});
        if(!g.stock.length) emit({kind:'bottom',who,c:g.bottom});
      }
    }
    do {if(p!==d) refill(p);p=nextSeat(g,p);} while(p!==a);
    refill(d);
    g.pairs.length=0;
    if(!g.stock.length) {
      let live=0, loser=-1;
      for(let i=0;i<g.hands.length;i++) {
        if(!g.hands[i].length) g.out|=1<<i;
        else {live++;loser=i;}
      }
      if(live<=1) {
        g.result={loser:live?loser:null};g.turn=-1;g.stage='over';return;
      }
    }
    const lead=taking?(g.rules.afterTake==='attacker'?a:nextSeat(g,d)):d;
    g.round++; startRound(g,(g.out & 1<<lead)?nextSeat(g,lead):lead);
  }
  function throwTurn(g, from, emit) {
    let p=from;
    do {
      if(canThrow(g,p)) {g.turn=p;g.stage='throw';return;}
      p=nextSeat(g,p);
    } while(p!==from);
    finish(g,emit);
  }
  // Fast path for moves returned by moves(). Simulations use detached states with no event log.
  function advance(g,m,emit) {
    const who=g.turn;
    if(m.type==='end') {
      if(emit) emit({kind:'pass',who,mask:rankMask(g.pairs),useful:g.pairs.length<g.limit && (!g.taking||g.rules.throwAfterTake),taking:g.taking});
      g.passed|=1<<who;throwTurn(g,nextSeat(g,who),emit);return;
    }
    if(m.type==='take') {
      if(emit) emit({kind:'take',who,targets:g.pairs.filter(p=>p[1]===null).map(p=>p[0]),forced:g.rules.mustCover});
      g.taking=true;throwTurn(g,g.attack,emit);return;
    }
    const h=g.hands[who];h.splice(h.indexOf(m.c),1);
    if(emit) emit({kind:'show',who,c:m.c,play:m.type,target:m.type==='cover'?g.pairs[m.i][0]:null});
    if(m.type==='cover') {
      g.pairs[m.i][1]=m.c;
      if(!g.pairs.some(p=>p[1]===null)) throwTurn(g,g.attack,emit);
      return;
    }
    g.pairs.push([m.c,null]);
    if(g.rules.passReopens) g.passed=0;
    if(m.type==='transfer') {
      g.attack=who;g.defender=nextSeat(g,who);g.visited|=1<<g.defender;
      g.limit=Math.min(roundMax(g),g.hands[g.defender].length);g.passed=0;
    }
    if(g.taking) throwTurn(g,g.attack,emit);
    else {g.turn=g.defender;g.stage='defense';}
  }
  function play(g,m,notify) {
    if(!moves(g).some(x=>sameMove(x,m))) throw new RangeError('Illegal move');
    const events=[];
    advance(g,m,e=>{e.id=++g.serial;e.trump=g.trump;e.round=g.round;events.push(e);});
    g.history.push(...events);
    if(notify) for(const e of events) notify(structuredClone(e));
    return events;
  }
  function publicFields(g) {
    return {rules:g.rules,trump:g.trump,bottom:g.bottom,round:g.round,out:g.out,
      attack:g.attack,defender:g.defender,turn:g.turn,stage:g.stage,limit:g.limit,
      taking:g.taking,passed:g.passed,visited:g.visited,pairs:g.pairs.map(p=>p.slice()),result:g.result?{...g.result}:null};
  }
  function view(g,self,{history=true}={}) {
    if(!Number.isInteger(self)||!g.hands[self]) throw new RangeError('Invalid seat');
    const v={...publicFields(g),self,own:g.hands[self].slice(),counts:g.hands.map(h=>h.length),
      stockCount:g.stock.length,discardCount:g.discard.length,legal:g.turn===self?moves(g):[],serial:g.serial};
    if(history) {v.history=structuredClone(g.history);v.discard=g.discard.slice();}
    return v;
  }
  function copy(g) {
    return {...publicFields(g),hands:g.hands.map(h=>h.slice()),stock:g.stock.slice(),discard:null};
  }
  return {rank,suit,cards,beats,rng,shuffle,rules,defaults,deal,nextSeat,rankMask,moves,
    sameMove,advance,play,view,copy,startRound,publicFields};
});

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

(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory();
  else root.DurakDifficulty=factory();
})(globalThis,function(){
  'use strict';
  // Simulations counts full games, not samples per move. A sweep shares a deal
  // between candidates. A forced move needs no search.
  const presets={
    easy:  {simple:true, simulations:0,  endCards:0,  error:.20, noise:1.35, timeMs:80,  thinkMs:300},
    medium:{simple:false,simulations:0,  endCards:0,  error:.05, noise:.38,  timeMs:100, thinkMs:350},
    hard:  {simple:false,simulations:12, endCards:7,  error:.01, noise:.16,  timeMs:350, thinkMs:240},
    expert:{simple:false,simulations:360,responseNodes:800,opponentMix:.9,endCards:14, error:0,   noise:.07,  timeMs:850, thinkMs:300}
  };
  for(const p of Object.values(presets))Object.freeze(p);
  Object.freeze(presets);
  function settings(difficulty='hard',overrides={}){
    let p=typeof difficulty==='object'?{...presets.expert,...difficulty}:presets[difficulty==='custom'?'expert':difficulty];
    if(!p)throw new RangeError('Unknown difficulty');
    p={algorithm:'pimc',responseNodes:0,opponentMix:0,realtime:false,...p,...overrides};
    if(!['pimc','ismcts'].includes(p.algorithm)||!Number.isInteger(p.responseNodes)||p.responseNodes<0||
      !(p.opponentMix>=0&&p.opponentMix<=1)||!Number.isInteger(p.simulations)||p.simulations<0||!Number.isInteger(p.endCards)||p.endCards<0||p.endCards>16||
      !(p.error>=0&&p.error<=1)||!(p.noise>=0)||!(p.timeMs>0)||!(p.thinkMs>=0))throw new RangeError('Invalid settings');
    return Object.freeze(p);
  }
  return {presets,settings};
});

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

}
install();
// Browser transport. Only observations and public events are serialized.
(function(root){
  'use strict';
  function serve(){
    let bot;
    self.onmessage=({data})=>{
      try{
        if(data.kind==='init'){bot=DurakBot.createBot(data.options);return;}
        if(data.kind==='event'){bot.observe(data.event);return;}
        const v=data.view;
        const method=v.stage==='defense'?'chooseDefense':v.stage==='throw'?'chooseThrowIn':'chooseAttack';
        self.postMessage({id:data.id,move:bot[method](v),stats:bot.stats});
      }catch(e){self.postMessage({id:data.id,error:e.message});}
    };
  }
  function createWorkerBot(options={},source){
    const cfg=DurakDifficulty.settings(options.difficulty,options.config);
    const fallback=DurakBot.createBot({...options,config:{...options.config,simulations:0,endCards:0}});
    const url=URL.createObjectURL(new Blob([source,'\n(',serve.toString(),')();'],{type:'text/javascript'}));
    let worker=null,seq=0,disposed=false;
    const pending=new Map();
    function settle(record,move,stats){
      clearTimeout(record.timer);pending.delete(record.id);
      try{
        const choice=move?record.v.legal.find(m=>DurakEngine.sameMove(m,move)):fallback.chooseAttack(record.v);
        if(!choice)throw Error('Invalid worker response');
        client.stats=stats||{algorithm:'deadline-heuristic',rollouts:0};record.resolve(choice);
      }catch(err){record.reject(err);}
    }
    function disconnect(){
      if(worker)worker.terminate();worker=null;
      for(const record of [...pending.values()])settle(record);
    }
    try{
      worker=new Worker(url);
      worker.onmessage=({data})=>{
        const r=pending.get(data.id);if(r)settle(r,data.move,data.stats);
      };
      worker.onerror=e=>{e.preventDefault();disconnect();};
      worker.postMessage({kind:'init',options:{...options,config:{...options.config,realtime:true}}});
    }catch{disconnect();}
    function choose(v){
      if(disposed)return Promise.reject(Error('Bot disposed'));
      if(v.legal.length===1){client.stats={algorithm:'forced',rollouts:0};return Promise.resolve(v.legal[0]);}
      return new Promise((resolve,reject)=>{
        const record={id:++seq,v,resolve,reject};
        if(!worker){setTimeout(()=>settle(record),0);return;}
        pending.set(seq,record);
        record.timer=setTimeout(()=>settle(record),cfg.timeMs);
        worker.postMessage({id:seq,kind:'choose',view:v});
      });
    }
    const client={observe(e){if(disposed)return;fallback.observe(e);worker?.postMessage({kind:'event',event:e});},
      chooseAttack:choose,chooseDefense:choose,chooseThrowIn:choose,thinkMs:cfg.thinkMs,stats:null,
      dispose(){
        disposed=true;worker?.terminate();worker=null;URL.revokeObjectURL(url);
        for(const r of pending.values()){clearTimeout(r.timer);r.reject(Error('Bot disposed'));}
        pending.clear();
      }};
    return client;
  }
  root.DurakWorker={createWorkerBot};
})(globalThis);

globalThis.Durak = {
  ...DurakEngine, ...DurakBot,
  createWorkerBot: options => DurakWorker.createWorkerBot(options, '(' + install.toString() + ')();')
};
})();
