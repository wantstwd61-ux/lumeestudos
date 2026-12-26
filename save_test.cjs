const assert=require("node:assert/strict"),{createSaver}=require("./ui/save.js");
// Servidor fictício com a mesma regra de revisão do main.go.
function fixture(){
 const f={disk:"null",fail:[],timers:[],states:[],d:{rev:0,rows:[]},sent:0};
 const http=(status,msg)=>Object.assign(Error(msg),{status});
 f.saver=createSaver({
  snapshot:rev=>{f.d.rev=rev;return JSON.stringify(f.d)},
  load:async()=>{if(f.loadFail)throw Error("rede");return f.disk},
  send:async body=>{
   f.sent++;const mode=f.fail.shift();
   if(mode==="rede")throw Error("rede");
   if(mode===500)throw http(500,"Falha ao gravar");
   if(mode===400)throw http(400,"Limite de 128 MB");
   if(JSON.parse(body).rev!==(JSON.parse(f.disk)?.rev||0)+1)throw http(409,"Conflito");
   f.disk=body;
   if(mode==="resposta perdida")throw Error("rede");
  },
  onState:s=>f.states.push(s),
  schedule:(fn,ms)=>f.timers.push({fn,ms}),cancel:()=>{f.timers.length=0},
 });
 f.saver.start(0);
 f.edit=v=>{f.d.rows.push(v);return f.saver.changed()};
 f.tick=()=>f.timers.shift().fn();
 f.rows=()=>JSON.parse(f.disk)?.rows;
 return f;
}
(async()=>{
 let f=fixture();
 await f.edit("a");await f.edit("b");
 assert.deepEqual([f.rows(),f.d.rev,f.saver.state,f.saver.unsaved()],[["a","b"],2,"saved",false]);

 // Falha passageira: nada se perde, a próxima gravação leva tudo.
 f=fixture();f.fail=[500];
 await f.edit("a");assert.equal(f.saver.state,"retrying");assert.equal(f.saver.unsaved(),true);
 await f.edit("b");assert.deepEqual([f.rows(),f.saver.state],[["a","b"],"saved"]);
 assert.equal(f.timers.length,0,"nova tentativa pendente deve ser cancelada");

 // Sem nova edição, a repetição automática grava; o intervalo cresce até 30 s.
 f=fixture();f.fail=[500,500,500,500,500,500];const waits=[];
 await f.edit("a");while(f.timers.length){waits.push(f.timers[0].ms);await f.tick()}
 assert.deepEqual([waits,f.rows(),f.saver.state],[[2000,4000,8000,16000,30000,30000],["a"],"saved"]);

 // Rede caiu antes de gravar, e também durante a conferência.
 f=fixture();f.fail=["rede"];await f.edit("a");
 f.loadFail=true;await f.tick();assert.equal(f.saver.state,"retrying");
 f.loadFail=false;await f.tick();assert.deepEqual([f.rows(),f.saver.state],[["a"],"saved"]);

 // Gravou, mas a resposta se perdeu: não é conflito com outra janela.
 f=fixture();f.fail=["resposta perdida"];await f.edit("a");
 await f.edit("b");assert.deepEqual([f.rows(),f.d.rev,f.saver.state],[["a","b"],2,"saved"]);
 f=fixture();f.fail=["resposta perdida"];await f.edit("a");
 await f.tick();assert.deepEqual([f.sent,f.saver.state,f.saver.unsaved()],[1,"saved",false]);

 // Conflito: nunca sobrescreve a outra janela e continua sinalizado.
 f=fixture();await f.edit("a");f.disk=JSON.stringify({rev:2,rows:["outra"]});
 await f.edit("b");await f.edit("c");await f.saver.retry();
 assert.deepEqual([f.rows(),f.saver.state,f.saver.unsaved(),f.timers.length],[["outra"],"conflict",true,0]);
 assert.equal(f.states.at(-1),"conflict");
 f.d=JSON.parse(f.disk);f.saver.start(f.d.rev);await f.edit("d");
 assert.deepEqual([f.rows(),f.d.rev,f.saver.state],[["outra","d"],3,"saved"]);

 // Falha de rede seguida de gravação da outra janela também é conflito.
 f=fixture();f.fail=["rede"];await f.edit("a");f.disk=JSON.stringify({rev:1,rows:["outra"]});
 await f.tick();assert.deepEqual([f.rows(),f.saver.state],[["outra"],"conflict"]);

 // Acima do limite: avisa, não repete sozinho, grava após reduzir.
 f=fixture();f.fail=[400];await f.edit("grande");
 assert.deepEqual([f.saver.state,f.timers.length],["retrying",0]);
 f.d.rows=[];await f.edit("pequeno");assert.deepEqual([f.rows(),f.saver.state],[["pequeno"],"saved"]);

 // Edição feita durante uma gravação em curso não fica para trás.
 f=fixture();const p1=f.edit("a"),p2=f.edit("b");await Promise.all([p1,p2]);
 assert.deepEqual([f.rows(),f.saver.unsaved()],[["a","b"],false]);
 console.log("Gravação: nova tentativa, resposta perdida, conflito sem sobrescrever e limite: OK");
})().catch(e=>{console.error(e);process.exit(1)});
