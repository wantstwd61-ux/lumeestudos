// Fila de gravação da base local. Uma falha nunca descarta alterações nem
// interrompe as gravações seguintes; um conflito nunca sobrescreve outra janela.
// Estados: "saved", "saving", "retrying", "conflict".
function createSaver({snapshot,send,load,onState=()=>{},schedule=setTimeout,cancel=clearTimeout}){
 let savedRev=0,changes=0,stored=0,state="saved",reason="",failures=0,timer=null,queue=Promise.resolve();
 // Tentativa cuja resposta se perdeu: pode ter sido gravada ou não.
 let uncertain=null;
 const set=(next,message="")=>{state=next;reason=message;onState(state,reason)};
 const stopTimer=()=>{if(timer!==null)cancel(timer);timer=null};
 function failed(e){
  failures++;set("retrying",e.message);
  // HTTP 400 (base acima do limite) depende de uma alteração da pessoa; repetir não resolve.
  if(e.status!==400)timer=schedule(()=>{timer=null;return retry()},Math.min(30000,2000*2**(failures-1)));
 }
 async function flush(){
  if(state==="conflict"||stored===changes)return;
  stopTimer();
  try{
   if(uncertain){
    const disk=await load();
    if(disk===uncertain.body){savedRev=uncertain.rev;stored=uncertain.mark}
    else if((JSON.parse(disk)?.rev||0)!==savedRev)throw Object.assign(Error("Outra janela gravou alterações."),{status:409});
    uncertain=null;
   }
   if(stored!==changes){
    const mark=changes,rev=savedRev+1,body=snapshot(rev);
    try{await send(body)}catch(e){if(!e.status)uncertain={body,rev,mark};throw e}
    savedRev=rev;stored=mark;
   }
   failures=0;
   set(stored===changes?"saved":"saving");
  }catch(e){if(e.status===409)set("conflict",e.message);else failed(e)}
 }
 function retry(){return queue=queue.then(flush)}
 return {
  // Adota a revisão lida do disco como ponto de partida.
  start(rev){stopTimer();savedRev=rev||0;changes=stored=failures=0;uncertain=null;set("saved")},
  changed(){changes++;if(state==="saved")set("saving");else onState(state,reason);return retry()},
  retry,
  unsaved:()=>stored!==changes,
  get state(){return state},
 };
}
if(typeof module!=="undefined")module.exports={createSaver};
