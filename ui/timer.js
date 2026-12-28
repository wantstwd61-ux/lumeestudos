// Controle de estudo: cronômetro no Início e sessões registradas (p=12).
// d.studyTimer é a sessão em andamento; days guarda milissegundos por dia civil.
const STUDY_RECORD=12, TIMER_GAP=180000, TIMER_SEEN="lumeTimerSeen", DAY_LIMIT=86400000;
const timerDay=ms=>{const t=new Date(ms);return [t.getFullYear(),String(t.getMonth()+1).padStart(2,"0"),String(t.getDate()).padStart(2,"0")].join("-")};
const nextMidnight=ms=>{const t=new Date(ms);return new Date(t.getFullYear(),t.getMonth(),t.getDate()+1).getTime()};
const daysTotal=days=>Object.values(days||{}).reduce((n,v)=>n+(Number(v)||0),0);
// Soma o intervalo aos dias em que ele aconteceu, dividindo à meia-noite.
function addSpan(days,from,to){
 const result={...days};
 while(from<to){const end=Math.min(to,nextMidnight(from)),day=timerDay(from);result[day]=(result[day]||0)+end-from;from=end}
 return result;
}
const timerDays=(t,at)=>t.run?addSpan(t.days,t.run,at):{...t.days};
function pauseTimer(t,at){if(t.run){t.days=timerDays(t,at);t.run=null}return t}
// Sem sinal do Lume por mais de 3 minutos (fechado ou computador suspenso): conta até o último sinal e pausa.
function settleTimer(t,seen,at){
 if(!t?.run)return false;
 const last=Math.min(at,Math.max(t.run,Number(seen)||0));
 if(at-last<=TIMER_GAP)return false;
 pauseTimer(t,last);t.gap=[last,at];return true;
}
// Corrige o total: reduz a partir do último dia e acrescenta no último dia.
function adjustDays(days,total){
 const result={...days},keys=Object.keys(result).sort();let diff=total-daysTotal(result);
 if(!keys.length||!(total>0))throw Error("Informe um tempo maior que zero.");
 if(diff>0)result[keys.at(-1)]+=diff;
 for(const k of keys.reverse()){if(diff>=0)break;const cut=Math.min(result[k],-diff);result[k]-=cut;diff+=cut;if(!result[k])delete result[k]}
 if(Object.values(result).some(v=>v>DAY_LIMIT))throw Error("Um dia não pode ter mais de 24 horas de estudo.");
 return result;
}
function formatStudy(ms){
 const min=Math.floor(ms/60000),h=Math.floor(min/60);
 return ms<=0?"0 min":!min?"menos de 1 min":[h?h+" h":"",min%60?min%60+" min":""].filter(Boolean).join(" ");
}
const formatClock=ms=>{const s=Math.floor(ms/1000);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,"0")).join(":")};
function studyByDay(sessions){
 const map=new Map();
 for(const x of sessions)for(const [day,ms] of Object.entries(x.days||{})){if(!map.has(day))map.set(day,{total:0,items:[]});const g=map.get(day);g.total+=Number(ms)||0;g.items.push({x,ms:Number(ms)||0})}
 for(const g of map.values())g.items.sort((a,b)=>(b.x.end||0)-(a.x.end||0));
 return map;
}
if(typeof module!=="undefined")module.exports={timerDay,addSpan,daysTotal,timerDays,pauseTimer,settleTimer,adjustDays,formatStudy,formatClock,studyByDay};

let timerPick={exam:"",m:"",topic:""}, timerBase=null, timerSeen=0, timerForm=null;
const timerTotal=()=>daysTotal(timerDays(d.studyTimer,Date.now()));
function timerBeat(){
 timerSeen=Date.now();
 if(d.studyTimer?.run)try{localStorage.setItem(TIMER_SEEN,JSON.stringify({id:d.studyTimer.id,seen:timerSeen}))}catch{}
}
// Chamado sempre que a base é carregada. Informa se o cronômetro precisou ser pausado.
function timerRestore(){
 let mark=null;try{mark=JSON.parse(localStorage.getItem(TIMER_SEEN))}catch{}
 const changed=settleTimer(d.studyTimer,mark&&mark.id===d.studyTimer?.id?mark.seen:0,Date.now());
 timerBeat();return changed;
}
function timerTick(){
 if(settleTimer(d.studyTimer,timerSeen,Date.now())){timerBeat();save(false);renderTimer();return}
 timerBeat();timerPaint();
}
function timerPaint(){
 const t=d.studyTimer,chip=$("timerChip");
 chip.hidden=!t;
 if(t){const clock=formatClock(timerTotal());chip.textContent=(t.run?"● ":"❚❚ ")+clock;chip.classList.toggle("running",!!t.run);if($("timerClock"))$("timerClock").textContent=clock}
 if($("timerToday")){
  if($("timerToday").dataset.day!==timerDay(Date.now()))return renderTimer();
  const {today,week}=studyTotals();$("timerToday").textContent=formatStudy(today);$("timerWeek").textContent=formatStudy(week);
 }
}
function studyTotals(){
 const all12=[...all(STUDY_RECORD)];if(d.studyTimer)all12.push({days:timerDays(d.studyTimer,Date.now())});
 const byDay=studyByDay(all12),now=new Date();let week=0;
 for(let i=0;i<7;i++)week+=byDay.get(timerDay(new Date(now.getFullYear(),now.getMonth(),now.getDate()-i).getTime()))?.total||0;
 return {today:byDay.get(timerDay(now.getTime()))?.total||0,week};
}
function renderTimer(){
 const el=$("studyTimer");
 if(el){const focus=el.contains(document.activeElement)?document.activeElement.id:"",open=!!el.querySelector(".timer-history")?.open;el.innerHTML=timerContent();if(open)el.querySelector(".timer-history")?.setAttribute("open","");if(focus)$(focus)?.focus()}
 timerPaint();
}

// Escolha de edital, matéria e assunto, usada no painel e no formulário.
const timerTopics=v=>all(1).filter(x=>x.exam===v.exam&&x.m===v.m);
function timerPickers(k,v,change,empty){
 const exams=[...new Set(["ANPD","Pernambuco",...all(1).map(x=>x.exam),v.exam].filter(Boolean))];
 const mats=[...new Set([...group(all(1).filter(x=>x.exam===v.exam)),...d.subjects,v.m].filter(Boolean))],list=timerTopics(v);
 return `<label>Edital<select id="${k}Exam" onchange="${change}('exam',this.value)">${opts(exams,v.exam)}</select></label>
 <label>Matéria<select id="${k}Mat" onchange="${change}('m',this.value)"><option value="">${empty}</option>${opts(mats,v.m)}</select></label>
 <label>Assunto<select id="${k}Topic" onchange="${change}('topic',this.value)" ${list.length?"":"disabled"}><option value="">${!v.m?"Escolha a matéria primeiro":list.length?empty:"Nenhum assunto desta matéria no edital"}</option>${list.map(x=>`<option value="${esc(x.id)}" ${x.id===v.topic?"selected":""}>${x.s?"✓ ":""}${esc(x.title)}</option>`).join("")}</select></label>`;
}
function timerChoose(v,key,value){v[key]=value;if(key==="exam"&&!timerTopics(v).length)v.m="";if(key!=="topic")v.topic=""}
function timerSet(key,value){timerChoose(d.studyTimer||timerPick,key,value);if(d.studyTimer)save(false);renderTimer()}

function studyTimerPanel(){return `<div id="studyTimer">${timerContent()}</div>`}
function studyLabel(x){return find(x.topic)?.title||x.title||""}
function timerContent(){
 const t=d.studyTimer,at=Date.now(),today=timerDay(at),{today:sum,week}=studyTotals(),byDay=studyByDay(all(STUDY_RECORD));
 if(timerBase!==exam){timerBase=exam;timerPick={exam,m:"",topic:""}}
 const row=({x,ms})=>`<div class="row timer-session"><div><b>${esc(x.m)}</b>${studyLabel(x)?" · "+esc(studyLabel(x)):""}<br><small>${esc(x.exam)}</small></div><strong class="end">${formatStudy(ms)}</strong><span class="controls">${btn("Editar",`editSession('${x.id}')`)} ${btn("Excluir",`trash('${x.id}')`)}</span></div>`;
 const old=[...byDay].filter(([day])=>day!==today).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,60);
 const time=ms=>new Date(ms).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
 return `<div class="row study-heading"><h2>Controle de estudo</h2>${btn("Registrar sem cronômetro","editSession()")}</div><div class="timer-grid"><article class="timer-card ${t?.run?"running":""}">
 <small role="status">${!t?"Pronto para começar":t.run?"Estudando agora":"Pausado"}</small><div id="timerClock" class="timer-clock">${formatClock(t?timerTotal():0)}</div>
 ${t?.gap?`<div class="timer-gap"><p>O Lume ficou fechado ou o computador ficou suspenso de ${time(t.gap[0])} a ${time(t.gap[1])}. O cronômetro foi pausado e esse intervalo não foi contado.</p>${t.gap[1]-t.gap[0]<=DAY_LIMIT/2?btn("Eu estava estudando: somar "+formatStudy(t.gap[1]-t.gap[0]),"timerAddGap()"):""}</div>`:""}
 <div class="row timer-actions">${!t?btn("Iniciar estudo","timerStart()","primary"):(t.run?btn("Pausar","timerPause()","primary"):btn("Continuar","timerResume()","primary"))+btn("Finalizar","timerFinish()")+btn("Descartar","timerDiscard()","danger-action")}</div>
 ${timerPickers("timer",t||timerPick,"timerSet","Escolher ao finalizar")}</article>
 <article class="timer-day"><small>Hoje eu estudei</small><div id="timerToday" data-day="${today}" class="timer-total">${formatStudy(sum)}</div><small>Últimos 7 dias: <b id="timerWeek">${formatStudy(week)}</b></small>
 ${(byDay.get(today)?.items||[]).map(row).join("")||'<p class="muted">As sessões finalizadas hoje aparecem aqui.</p>'}
 ${old.length?`<details class="timer-history"><summary>Dias anteriores</summary>${old.map(([day,g])=>`<h3>${studyDate(day)} · ${formatStudy(g.total)}</h3>${g.items.map(row).join("")}`).join("")}</details>`:""}</article></div>`;
}
function timerStart(){
 if(d.studyTimer)return;
 d.studyTimer={...timerPick,id:id(),start:Date.now(),days:{},run:Date.now()};timerBeat();save(false);renderTimer();
}
function timerPause(){pauseTimer(d.studyTimer,Date.now());save(false);renderTimer()}
function timerResume(){const t=d.studyTimer;delete t.gap;t.run=Date.now();timerBeat();save(false);renderTimer()}
function timerAddGap(){const t=d.studyTimer;t.days=addSpan(t.days,...t.gap);delete t.gap;save(false);renderTimer()}
function timerDiscard(){if(confirm("Descartar este tempo? Ele não será registrado.")){delete d.studyTimer;save(false);renderTimer()}}
function timerFinish(){
 const t=d.studyTimer;if(t.run)timerPause();
 sessionForm("Finalizar estudo",{...t,end:Date.now()},data=>{d.rows.push({...data,id:t.id,p:STUDY_RECORD,start:t.start,end:Date.now()});delete d.studyTimer;timerPick={exam:data.exam,m:data.m,topic:""}});
}
function editSession(i=""){
 const x=find(i);
 sessionForm(x?"Editar estudo":"Registrar estudo",x||{...timerPick,days:{[studyToday()]:0}},data=>{
  if(x)Object.assign(x,data);else d.rows.push({...data,id:id(),p:STUDY_RECORD,start:Date.now(),end:Date.now()});
 },true);
}
function sessionForm(title,x,done,dated=false){
 const min=Math.floor(daysTotal(x.days)/60000),keys=Object.keys(x.days);
 timerForm={exam:x.exam,m:x.m,topic:find(x.topic)?x.topic:"",title:x.topic?"":x.title||""};
 if(x.topic&&!timerForm.topic)timerForm.title=x.title||"";
 popup(title,`<div class="study-form-grid"><label>Horas<input id="stHours" type="number" min="0" max="24" step="1" value="${Math.floor(min/60)}"></label><label>Minutos<input id="stMinutes" type="number" min="0" max="59" step="1" value="${min%60}"></label>${dated&&keys.length===1?`<label>Dia<input id="stDay" type="date" max="${studyToday()}" value="${esc(keys[0])}"></label>`:""}</div><div id="stPick"></div>`,()=>{
  const v=timerForm,h=Number(val("stHours")),m=Number(val("stMinutes"));
  if(!v.m){alert("Escolha a matéria.");return false}
  if(![h,m].every(n=>Number.isSafeInteger(n)&&n>=0)||m>59){alert("Confira as horas e os minutos.");return false}
  let days={...x.days};
  try{if(h*60+m!==min||!daysTotal(days))days=adjustDays(days,(h*60+m)*60000)}catch(e){alert(e.message);return false}
  const day=val("stDay");
  if($("stDay")&&day!==keys[0]){
   if(!Number.isFinite(dayNumber(day))||day>studyToday()){alert("Informe um dia válido, até hoje.");return false}
   days={[day]:daysTotal(days)};
  }
  const topic=find(v.topic);
  if(topic&&$("stDone").checked)topic.s=true;
  done({exam:v.exam,m:v.m,topic:v.topic,title:topic?.title||val("stTitle"),kind:"Sessão de estudo",days,date:now(),time:Date.now()});
 });
 renderSessionPick();
}
function sessionSet(key,value){timerChoose(timerForm,key,value);const focus=document.activeElement?.id;renderSessionPick();if(focus)$(focus)?.focus()}
function renderSessionPick(){
 const v=timerForm,topic=find(v.topic);
 $("stPick").innerHTML=timerPickers("st",v,"sessionSet","Escolha")+(topic?topic.s?`<p class="muted">✓ Este assunto já está marcado como Estudei no edital.</p><input id="stDone" type="checkbox" checked hidden>`:`<label class="timer-done"><input id="stDone" type="checkbox" checked> Marcar como Estudei no edital verticalizado</label>`:`<label>Outro assunto (opcional, não marca o edital)<input id="stTitle" value="${esc(v.title)}" oninput="timerForm.title=this.value"></label>`);
}
function topicStudyTimes(){const map=new Map();for(const x of all(STUDY_RECORD))if(x.topic)map.set(x.topic,(map.get(x.topic)||0)+daysTotal(x.days));return map}
