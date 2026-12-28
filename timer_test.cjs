const assert=require("node:assert/strict");
const {timerDay,addSpan,daysTotal,timerDays,pauseTimer,settleTimer,adjustDays,formatStudy,formatClock,studyByDay}=require("./ui/timer.js");
const at=(day,h,m=0)=>new Date(2026,11,day,h,m).getTime(),MIN=60000,H=60*MIN;
assert.equal(timerDay(at(28,23,59)),"2026-12-28");
// Pausas não contam e a sessão que passa da meia-noite é dividida entre os dias.
let t={id:"a",days:{},run:at(28,14)};
pauseTimer(t,at(28,14,40));assert.equal(daysTotal(timerDays(t,at(28,18))),40*MIN);
t.run=at(28,23,30);assert.deepEqual(timerDays(t,at(29,0,45)),{"2026-12-28":70*MIN,"2026-12-29":45*MIN});
assert.deepEqual(addSpan({},at(28,10),at(28,9)),{},"relógio do Windows atrasado não gera tempo negativo");
// Lume fechado ou computador suspenso: conta até o último sinal e pausa.
t={id:"b",days:{},run:at(28,9)};
assert.equal(settleTimer(t,at(28,10),at(28,10,2)),false);assert.ok(t.run);
assert.equal(settleTimer(t,at(28,10),at(28,20)),true);
assert.deepEqual([t.run,t.days,t.gap],[null,{"2026-12-28":H},[at(28,10),at(28,20)]]);
assert.equal(settleTimer(t,0,at(29,9)),false,"pausado não muda");
t={id:"c",days:{},run:at(28,9)};settleTimer(t,0,at(28,12));assert.equal(daysTotal(t.days),0,"sem sinal conhecido não inventa tempo");assert.deepEqual(t.gap,[at(28,9),at(28,12)]);
assert.equal(settleTimer(undefined,0,1),false);
// Correção manual.
const two={"2026-12-28":H,"2026-12-29":H};
assert.deepEqual(adjustDays(two,90*MIN),{"2026-12-28":H,"2026-12-29":30*MIN});
assert.deepEqual(adjustDays(two,30*MIN),{"2026-12-28":30*MIN});
assert.deepEqual(adjustDays(two,3*H),{"2026-12-28":H,"2026-12-29":2*H});
assert.deepEqual(two,{"2026-12-28":H,"2026-12-29":H},"não altera o original");
assert.throws(()=>adjustDays(two,0));assert.throws(()=>adjustDays({"2026-12-28":0},25*H));
assert.deepEqual([0,30000,59*MIN,H,80*MIN].map(formatStudy),["0 min","menos de 1 min","59 min","1 h","1 h 20 min"]);
assert.equal(formatClock(H+2*MIN+3000),"01:02:03");
const by=studyByDay([{days:two,end:1},{days:{"2026-12-29":MIN},end:2},{}]);
assert.equal(by.get("2026-12-29").total,H+MIN);assert.equal(by.get("2026-12-29").items[0].ms,MIN);
console.log("Cronômetro: pausas, meia-noite, fechamento, correção e totais por dia: OK");
