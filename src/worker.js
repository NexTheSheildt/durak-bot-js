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
