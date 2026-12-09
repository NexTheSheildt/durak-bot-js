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
