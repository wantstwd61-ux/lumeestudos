const assert=require("node:assert/strict"),fs=require("node:fs");
const paths=["ui/s.css","ui/a.js","ui/study.js","ui/timer.js","ui/lume.svg","make_icon.py"];
for(const p of paths){
 const content=fs.readFileSync(p,"utf8");
 for(const m of content.matchAll(/#[\da-f]{6,8}\b/gi)){
  const [r,g,b]=m[0].slice(1,7).match(/../g).map(x=>parseInt(x,16));
  assert.ok(!(b>r+15&&b>g+10),p+" ainda possui tom azul: "+m[0]);
 }
}
const luminance=s=>s.match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,b,i)=>a+b*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
for(const [a,b] of [["ba4d20","ffffff"],["b54a1d","fff9f4"],["ffb482","2b211c"],["66351e","ffd0a9"],["b44a20","ffffff"]])assert.ok(contrast(a,b)>=4.5,a+"/"+b);
for(const file of ["Lume.ico.b64","ui/lume.ico.b64","ui/lume.png.b64"])assert.ok(fs.readFileSync(file,"utf8").length>1000,file);
console.log("Paleta sem azuis de interface, contraste de texto e ícones: OK");
