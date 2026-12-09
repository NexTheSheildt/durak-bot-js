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
