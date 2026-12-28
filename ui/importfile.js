// Importação de arquivos do computador para Material teórico (p=9) e Tabela de revisão (p=10).
// Tudo é lido neste dispositivo. O conteúdo passa por prévia e só acrescenta registros novos.
const IMPORT_MAX_FILE=40*1024*1024, IMPORT_MAX_HTML=20*1024*1024, IMPORT_MAX_BASE=120*1024*1024, TABLE_MAX_COLS=12, TABLE_MAX_ROWS=200;
const fileTitle=name=>String(name).replace(/\.[^.]+$/,"").replace(/_+/g," ").trim()||"Documento importado";
const plural=(n,one,many)=>`${n} ${n===1?one:many}`;

function decodeText(buffer){
 const b=new Uint8Array(buffer);
 if(b[0]===0xff&&b[1]===0xfe)return new TextDecoder("utf-16le").decode(b);
 if(b[0]===0xfe&&b[1]===0xff)return new TextDecoder("utf-16be").decode(b);
 // O Excel e o Bloco de Notas antigos gravam em Windows-1252.
 try{return new TextDecoder("utf-8",{fatal:true}).decode(b)}catch{return new TextDecoder("windows-1252").decode(b)}
}

// ---- Tabelas: uma grade é uma lista de linhas de textos ----
function trimGrid(grid){
 const width=Math.max(0,...grid.map(r=>r.length));
 const rows=grid.map(r=>Array.from({length:width},(_,j)=>String(r[j]??"").replace(/\r\n?/g,"\n").trim())).filter(r=>r.some(Boolean));
 const cols=Array.from({length:width},(_,j)=>j).filter(j=>rows.some(r=>r[j]));
 return rows.map(r=>cols.map(j=>r[j]));
}
// Linhas iniciais com uma única célula preenchida são o título da tabela, não o cabeçalho.
function splitCaption(grid){
 const rows=trimGrid(grid),caption=[];
 while(rows.length>2&&rows[0].length>1&&rows[0].filter(Boolean).length===1&&rows.slice(1).some(r=>r.filter(Boolean).length>1))caption.push(rows.shift().find(Boolean));
 return {caption:caption.join(" — ").replace(/\s+/g," "),grid:trimGrid(rows)};
}
function gridTables(grid,header=true){
 if(!grid.length)throw Error("Tabela vazia.");
 const width=grid[0].length;
 if(width>TABLE_MAX_COLS)throw Error(`Esta tabela tem ${width} colunas e o limite é ${TABLE_MAX_COLS}. Divida-a no arquivo original e importe de novo.`);
 const headers=Array.from({length:width},(_,j)=>header&&grid[0][j]?grid[0][j].replace(/\s+/g," "):"Coluna "+(j+1)),rows=grid.slice(header?1:0);
 if(!rows.length)throw Error("Só há uma linha. Desmarque a opção de cabeçalho para importá-la como conteúdo.");
 const parts=[];
 for(let i=0;i<rows.length;i+=TABLE_MAX_ROWS)parts.push(normalizeReviewTable({headers,rows:rows.slice(i,i+TABLE_MAX_ROWS)}));
 return parts;
}
function textGrid(text){
 const lines=String(text).replace(/^\uFEFF/,"").split(/\r\n?|\n/).filter(l=>l.trim());
 const delimiter=["\t","|",";"].find(c=>lines.filter(l=>l.includes(c)).length>1);
 if(!delimiter)return null;
 const start=lines.findIndex(l=>l.includes(delimiter)),body=lines.slice(start);
 // Texto corrido no meio das linhas: não é uma tabela simples e nada pode ser descartado.
 if(body.some(l=>!l.includes(delimiter)))return null;
 const bordered=delimiter==="|"&&body.every(l=>/^\s*\|.*\|\s*$/.test(l));
 const rows=body.map(l=>(bordered?l.trim().slice(1,-1):l).split(delimiter).map(c=>c.trim())).filter(r=>!r.every(c=>/^:?-{3,}:?$/.test(c)));
 if(delimiter===";"&&new Set(rows.map(r=>r.length)).size>1)return null;
 return {caption:lines.slice(0,start).join(" — "),grid:rows};
}
const SHEET_MONTHS={Jan:"jan",Feb:"fev",Mar:"mar",Apr:"abr",May:"mai",Jun:"jun",Jul:"jul",Aug:"ago",Sep:"set",Oct:"out",Nov:"nov",Dec:"dez"};
function sheetCell(cell,SSF){
 if(!cell||cell.t==="z")return "";
 if(cell.t==="b")return cell.v?"VERDADEIRO":"FALSO";
 const text=String(cell.w??cell.v??"");
 if(cell.t!=="n")return text;
 if(cell.z&&SSF.is_date(cell.z))return text.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g,m=>SHEET_MONTHS[m]);
 return text.replace(/(\d)([.,])(?=\d)/g,(_,n,s)=>n+(s==="."?",":"."));
}
function sheetGrid(ws,lib){
 const grid=[];let comments=0;
 for(const key of Object.keys(ws)){
  if(key[0]==="!")continue;
  const {r,c}=lib.utils.decode_cell(key),value=sheetCell(ws[key],lib.SSF);
  if(ws[key].c?.length)comments++;
  if(value.trim())(grid[r]??=[])[c]=value;
 }
 // Célula mesclada na vertical vale para todas as suas linhas.
 for(const {s,e} of ws["!merges"]||[]){const v=grid[s.r]?.[s.c];if(v)for(let r=s.r+1;r<=Math.min(e.r,grid.length-1);r++)if(grid[r])grid[r][s.c]=v}
 return {grid:Array.from(grid,r=>Array.from(r||[],v=>v??"")),comments};
}

// ---- PDF: texto na ordem do documento e tabelas pelas linhas desenhadas ----
function clusterValues(values,tolerance){
 const out=[];for(const v of [...values].sort((a,b)=>a-b)){const last=out.at(-1);if(last&&v-last.max<=tolerance){last.sum+=v;last.n++;last.max=v}else out.push({sum:v,n:1,max:v})}
 return out.map(o=>o.sum/o.n);
}
// segs: {x1,y1,x2,y2}, horizontais ou verticais. Devolve grades com bordas e mesclas.
function ruledTables(segs){
 const T=3,h=[],v=[];
 for(const s of segs){const dx=Math.abs(s.x2-s.x1),dy=Math.abs(s.y2-s.y1);
  if(dy<=1&&dx>4)h.push({p:(s.y1+s.y2)/2,a:Math.min(s.x1,s.x2),b:Math.max(s.x1,s.x2)});
  else if(dx<=1&&dy>4)v.push({p:(s.x1+s.x2)/2,a:Math.min(s.y1,s.y2),b:Math.max(s.y1,s.y2),v:true})}
 const list=[...h,...v];if(list.length>6000)return [];
 const parent=list.map((_,i)=>i),root=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i};
 for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
  const a=list[i],b=list[j];
  const touch=!!a.v===!!b.v?Math.abs(a.p-b.p)<=1.5&&a.a<=b.b+T&&b.a<=a.b+T:a.p>=b.a-T&&a.p<=b.b+T&&b.p>=a.a-T&&b.p<=a.b+T;
  if(touch)parent[root(i)]=root(j);
 }
 const groups=new Map();list.forEach((s,i)=>{const k=root(i);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(s)});
 const edges=(own,cross)=>{
  const vals=own.map(s=>s.p),lo=Math.min(...cross.map(s=>s.a)),hi=Math.max(...cross.map(s=>s.b));
  if(lo<Math.min(...vals)-6)vals.push(lo);if(hi>Math.max(...vals)+6)vals.push(hi);
  return clusterValues(vals,T);
 };
 const tables=[];
 for(const g of groups.values()){
  const gh=g.filter(s=>!s.v),gv=g.filter(s=>s.v);if(!gh.length||!gv.length)continue;
  const xs=edges(gv,gh),ys=edges(gh,gv);if(xs.length<3||ys.length<2)continue;
  const R=ys.length-1,C=xs.length-1,own=Array.from({length:R*C},(_,i)=>i),find=i=>{while(own[i]!==i)i=own[i];return i};
  const has=(lines,p,m)=>lines.some(s=>Math.abs(s.p-p)<=T&&s.a<=m&&s.b>=m);
  const union=(a,b)=>{a=find(a);b=find(b);if(a!==b)own[Math.max(a,b)]=Math.min(a,b)};
  for(let r=0;r<R;r++)for(let c=0;c<C;c++){
   if(c+1<C&&!has(gv,xs[c+1],(ys[r]+ys[r+1])/2))union(r*C+c,r*C+c+1);
   if(r+1<R&&!has(gh,ys[r+1],(xs[c]+xs[c+1])/2))union(r*C+c,(r+1)*C+c);
  }
  tables.push({xs,ys,anchor:Array.from({length:R*C},(_,i)=>find(i))});
 }
 return tables.sort((a,b)=>a.ys[0]-b.ys[0]);
}
function pdfLines(items){
 const lines=[];let line=null;
 for(const it of items){
  if(!it.str.trim()){if(line)line.space=true;continue}
  if(!line||line.eol||Math.abs(it.y-line.y)>Math.max(it.h,line.h)*0.6||it.x<line.x2-Math.max(it.h,line.h)*2){
   line={x:it.x,x2:it.x+it.w,y:it.y,h:it.h,runs:[],space:false,eol:false};lines.push(line);
  }else{
   const gap=it.x-line.x2,prev=line.runs.at(-1);
   if(gap>it.h*1.8)prev.text=prev.text.trimEnd()+"\t";
   else if((line.space||gap>it.h*0.15)&&!/\s$/.test(prev.text)&&!/^\s/.test(it.str))prev.text+=" ";
  }
  const last=line.runs.at(-1);
  if(last&&last.bold===it.bold&&last.italic===it.italic)last.text+=it.str;else line.runs.push({text:it.str,bold:it.bold,italic:it.italic});
  line.x2=Math.max(line.x2,it.x+it.w);if(it.str.trim().length>1)line.h=Math.max(line.h,it.h);line.space=false;line.eol=!!it.eol;
 }
 // Marcadores da fonte Symbol/Wingdings chegam como caracteres de uso privado.
 for(const l of lines){l.runs[0].text=l.runs[0].text.replace(/^\s*[\uf000-\uf0ff]\s*/,"• ");l.text=l.runs.map(r=>r.text).join("").replace(/\u00ad/g,"").trim()}
 return lines.filter(l=>l.text);
}
const LIST_START=/^(?:[•●○▪■◦‣➢✓*·–—-]\s|[-–—•]|\(?\d{1,3}(?:\.\d+)*[.)ºª°-]\s|\(?[a-z]\)|[IVXLCDM]+\s*[-–—.)]\s|§|Art\.?\s|Par[aá]grafo\s+[uú]nico)/;
// Uma quebra é intencional quando a primeira palavra seguinte caberia com folga na linha anterior
// e o texto indica fim: pontuação, novo início ou linha curta.
function brokenLine(prev,next,left,right){
 const word=next.text.split(/\s/)[0],unit=(next.x2-next.x)/Math.max(1,next.text.length);
 if(prev.x2+unit*(word.length+2)>right)return false;
 return /[.:;!?)]$/.test(prev.text)||/^[\p{Lu}\d"“]/u.test(next.text)||prev.x2-left<(right-left)*0.7;
}
function joinText(a,b){return /[\p{L}]-$/u.test(a)&&/^\p{Ll}/u.test(b)?a+b:a+" "+b}
function cellFromItems(items,left,right){
 const lines=pdfLines(items);if(!lines.length)return "";
 const pad=Math.max(0,Math.min(...lines.map(l=>l.x))-left),avail=right-left-2*pad;let out=lines[0].text;
 for(let i=1;i<lines.length;i++){
  const p=lines[i-1],n=lines[i];
  out=LIST_START.test(n.text)||brokenLine({x2:p.x2-p.x,text:p.text},n,0,avail)?out+"\n"+n.text:joinText(out,n.text);
 }
 return out.replace(/\t/g," ");
}
// O PDF.js pode juntar em um só trecho os textos de células vizinhas; separa no espaço mais próximo da borda.
function splitAtBorders(item,t){
 const C=t.xs.length-1,cy=item.y-item.h*0.3,row=Math.max(0,t.ys.findIndex((y,i)=>cy<=t.ys[i+1])),unit=item.w/Math.max(1,item.str.length);
 for(let c=1;c<C;c++){
  const x=t.xs[c];if(item.x>x-2||item.x+item.w<x+2||t.anchor[row*C+c]===t.anchor[row*C+c-1])continue;
  const spaces=[...item.str.matchAll(/\s+/g)].map(m=>({at:m.index,end:m.index+m[0].length,off:Math.abs(item.x+unit*(m.index+m[0].length/2)-x)})).sort((a,b)=>a.off-b.off);
  const cut=spaces[0];if(!cut||!cut.at)continue;
  const left={...item,str:item.str.slice(0,cut.at),w:Math.max(1,Math.min(unit*cut.at,x-1-item.x)),eol:false},start=Math.max(x+1,item.x+unit*cut.end);
  return [left,...splitAtBorders({...item,str:item.str.slice(cut.end),x:start,w:Math.max(1,item.x+item.w-start)},t)];
 }
 return [item];
}
const PAGE_NUMBER=/^[-–—\s]*(?:p[aá]g(?:ina)?\.?\s*)?\d{1,4}(?:\s*(?:de|\/)\s*\d{1,4})?[-–—\s]*$/i;
// pages: [{width,height,items:[{str,x,y,w,h,bold,italic,eol}],segs}] com y crescendo para baixo.
function pdfBlocks(pages){
 let blocks=[];
 pages.forEach((page,n)=>{
  const tables=ruledTables(page.segs).map(t=>({...t,cells:new Map(),first:-1}));let out=[],buffer=[];
  const flush=()=>{out.push(...pdfLines(buffer).map(l=>({type:"line",page:n,...l})));buffer=[]};
  const items=page.items.flatMap(it=>{const y=it.y-it.h*0.3,t=it.str.trim()&&tables.find(t=>y>=t.ys[0]&&y<=t.ys.at(-1)&&it.x>=t.xs[0]-2&&it.x<t.xs.at(-1));return t?splitAtBorders(it,t):[it]});
  for(const it of items){
   const cx=it.x+it.w/2,cy=it.y-it.h*0.3,t=it.str.trim()&&tables.find(t=>cx>=t.xs[0]&&cx<=t.xs.at(-1)&&cy>=t.ys[0]&&cy<=t.ys.at(-1));
   if(!t){buffer.push(it);continue}
   if(t.first<0){flush();t.first=0;out.push({type:"table",page:n,t})}
   const at=(edges,p)=>Math.max(0,edges.findIndex((e,i)=>p<=edges[i+1])),C=t.xs.length-1,k=t.anchor[at(t.ys,cy)*C+at(t.xs,cx)];
   if(!t.cells.has(k))t.cells.set(k,[]);t.cells.get(k).push(it);
  }
  flush();
  for(const b of out)if(b.type==="table"){
   const t=b.t,C=t.xs.length-1,R=t.ys.length-1;b.xs=t.xs;b.grid=Array.from({length:R},()=>Array(C).fill(""));
   for(const [k,items] of t.cells){
    const c=k%C,r0=Math.floor(k/C);let c2=c;while(c2+1<C&&t.anchor[r0*C+c2+1]===k)c2++;
    const text=cellFromItems(items,t.xs[c],t.xs[c2+1]);
    for(let r=r0;r<R;r++)if(t.anchor[r*C+c]===k)b.grid[r][c]=text;
   }
   delete b.t;
  }
  const lines=out.filter(b=>b.type==="line");
  for(const l of lines)l.edge=l.y<page.height*0.1||l.y>page.height*0.9;
  blocks.push(...out);
 });
 // Número de página e cabeçalho repetido na mesma posição: mantém só a primeira ocorrência do cabeçalho.
 const seen=new Map(),key=b=>(PAGE_NUMBER.test(b.text)?"#":b.text)+"@"+Math.round(b.y/4);let removed=0;
 for(const b of blocks)if(b.edge){const k=key(b);if(!seen.has(k))seen.set(k,new Set());seen.get(k).add(b.page)}
 const kept=new Set();
 blocks=blocks.filter(b=>{
  if(!b.edge)return true;const k=key(b),count=seen.get(k).size;
  if(count<3||count<pages.length*0.4)return true;
  if(k[0]!=="#"&&!kept.has(k)){kept.add(k);return true}
  removed++;return false;
 });
 // A mesma tabela continuada na página seguinte.
 const merged=[];
 for(const b of blocks){
  const p=merged.at(-1);
  if(b.type==="table"&&p?.type==="table"&&b.page===p.last+1&&b.xs.length===p.xs.length&&b.xs.every((x,i)=>Math.abs(x-p.xs[i])<6)){
   const repeated=b.grid[0].some(Boolean)&&b.grid[0].every((c,i)=>c===p.grid[0][i]);
   p.grid.push(...b.grid.slice(repeated?1:0));p.last=b.page;
  }else merged.push(b.type==="table"?{...b,last:b.page}:b);
 }
 return {blocks:merged,removed};
}
function gridHTML(grid){return "<table><tbody>"+grid.map((r,i)=>"<tr>"+r.map(c=>i?`<td>${esc(c).replace(/\n/g,"<br>")}</td>`:`<th>${esc(c).replace(/\n/g,"<br>")}</th>`).join("")+"</tr>").join("")+"</tbody></table><p><br></p>"}
function blocksHTML(blocks){
 const lines=blocks.filter(b=>b.type==="line"),sizes=new Map();
 for(const l of lines){const k=Math.round(l.h*2)/2;sizes.set(k,(sizes.get(k)||0)+l.text.length)}
 const body=[...sizes].sort((a,b)=>b[1]-a[1])[0]?.[0]||12;
 const gaps=[];lines.forEach((l,i)=>{const p=lines[i-1];if(p&&p.page===l.page&&l.y>p.y&&l.y-p.y<l.h*3)gaps.push((l.y-p.y)/Math.max(l.h,p.h))});
 gaps.sort((a,b)=>a-b);const usual=gaps[Math.floor(gaps.length*0.4)]||1.2;
 const byPage=new Map();for(const l of lines){if(!byPage.has(l.page))byPage.set(l.page,[]);byPage.get(l.page).push(l)}
 const right=l=>Math.max(...byPage.get(l.page).filter(o=>Math.abs(o.x-l.x)<60).map(o=>o.x2));
 const bold=l=>l.runs.every(r=>r.bold||!r.text.trim());
 const out=[];let para=null;
 const flush=()=>{
  if(!para)return;
  let runs=[];para.forEach((l,i)=>{
   if(i&&runs.length){const last=runs.at(-1);last.text=last.text.trimEnd();if(!(/\p{L}-$/u.test(last.text)&&/^\p{Ll}/u.test(l.text)))last.text+=" "}
   for(const r of l.runs){const last=runs.at(-1);if(last&&last.bold===r.bold&&last.italic===r.italic)last.text+=r.text;else runs.push({...r})}
  });
  const ratio=para[0].h/body,length=runs.reduce((n,r)=>n+r.text.length,0),tag=length<=200&&ratio>=1.12?ratio>=1.5?"h1":ratio>=1.28?"h2":"h3":"p";
  const html=runs.map(r=>{let t=esc(r.text.replace(/\u00ad/g,"").replace(/\t/g," "));if(r.italic)t="<i>"+t+"</i>";return r.bold&&tag==="p"?"<b>"+t+"</b>":t}).join("");
  out.push(`<${tag}>${html.trim()}</${tag}>`);para=null;
 };
 for(const b of blocks){
  if(b.type==="table"){flush();out.push(gridHTML(b.grid));continue}
  const p=para?.at(-1);
  if(p){
   const same=p.page===b.page&&b.y>p.y,gap=(b.y-p.y)/Math.max(b.h,p.h);
   if((same&&gap>usual*1.35+0.05)||Math.abs(b.h-p.h)>body*0.1||bold(b)!==bold(p)||LIST_START.test(b.text)||brokenLine(p,b,p.x,right(p)))flush();
  }
  (para??=[]).push(b);
 }
 flush();return out.join("");
}
function blocksText(blocks){return blocks.map(b=>b.type==="table"?b.grid.map(r=>r.join("\t")).join("\n"):b.text).join("\n")}
if(typeof module!=="undefined")Object.assign(module.exports,{decodeText,trimGrid,splitCaption,gridTables,textGrid,sheetGrid,ruledTables,pdfBlocks,blocksHTML});

const multiply=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
function pageSegments(list,OPS,base){
 const segs=[],stack=[];let m=base,path=[],images=0;
 const at=(x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
 const paint=(fill,stroke)=>{
  for(const s of path){
   if(stroke)for(let i=1;i<s.length;i++)if(s[i-1]&&s[i])segs.push({x1:s[i-1][0],y1:s[i-1][1],x2:s[i][0],y2:s[i][1]});
   if(fill&&!stroke){ // O Word desenha bordas como retângulos finos preenchidos.
    const p=s.filter(Boolean),xs=p.map(q=>q[0]),ys=p.map(q=>q[1]),x1=Math.min(...xs),x2=Math.max(...xs),y1=Math.min(...ys),y2=Math.max(...ys);
    if(y2-y1<=3&&x2-x1>4)segs.push({x1,x2,y1:(y1+y2)/2,y2:(y1+y2)/2});else if(x2-x1<=3&&y2-y1>4)segs.push({x1:(x1+x2)/2,x2:(x1+x2)/2,y1,y2});
   }
  }
  path=[];
 };
 list.fnArray.forEach((fn,i)=>{
  const args=list.argsArray[i];
  if(fn===OPS.save)stack.push(m);
  else if(fn===OPS.restore)m=stack.pop()||m;
  else if(fn===OPS.transform)m=multiply(m,args);
  else if(fn===OPS.paintFormXObjectBegin){stack.push(m);if(args[0])m=multiply(m,args[0])}
  else if(fn===OPS.paintFormXObjectEnd)m=stack.pop()||m;
  else if(fn===OPS.paintImageXObject||fn===OPS.paintInlineImageXObject||fn===OPS.paintImageXObjectRepeat)images++;
  else if(fn===OPS.constructPath){
   const c=args[1];let k=0;
   for(const op of args[0]){
    if(op===OPS.rectangle){const [x,y,w,h]=[c[k],c[k+1],c[k+2],c[k+3]];k+=4;path.push([at(x,y),at(x+w,y),at(x+w,y+h),at(x,y+h),at(x,y)])}
    else if(op===OPS.moveTo){path.push([at(c[k],c[k+1])]);k+=2}
    else if(op===OPS.lineTo){path.at(-1)?.push(at(c[k],c[k+1]));k+=2}
    else if(op===OPS.curveTo||op===OPS.curveTo2||op===OPS.curveTo3){k+=op===OPS.curveTo?6:4;path.at(-1)?.push(null,at(c[k-2],c[k-1]))}
    else if(op===OPS.closePath){const s=path.at(-1);if(s?.[0])s.push(s[0])}
   }
  }
  else if(fn===OPS.stroke||fn===OPS.closeStroke)paint(false,true);
  else if(fn===OPS.fill||fn===OPS.eoFill)paint(true,false);
  else if([OPS.fillStroke,OPS.eoFillStroke,OPS.closeFillStroke,OPS.closeEOFillStroke].includes(fn))paint(true,true);
  else if(fn===OPS.endPath)path=[];
 });
 return {segs,images};
}
async function readPDFPages(buffer,progress){
 const pdf=await import("./pdf.min.mjs");pdf.GlobalWorkerOptions.workerSrc="/pdf.worker.min.mjs";
 let doc;
 try{doc=await pdf.getDocument({data:buffer,isEvalSupported:false}).promise}
 catch(e){throw Error(e.name==="PasswordException"?"Este PDF tem senha. Salve uma cópia sem senha e importe de novo.":"O PDF não pôde ser lido. O arquivo pode estar danificado.")}
 try{
  const pages=[];let images=0;
  for(let n=1;n<=doc.numPages;n++){
   progress(n,doc.numPages);
   const page=await doc.getPage(n),view=page.getViewport({scale:1}),ops=await page.getOperatorList(),text=await page.getTextContent(),drawn=pageSegments(ops,pdf.OPS,view.transform);
   const fonts={},font=name=>fonts[name]??=(page.commonObjs.has(name)&&page.commonObjs.get(name)?.name)||"-";
   images+=drawn.images;
   pages.push({width:view.width,height:view.height,segs:drawn.segs,items:text.items.filter(i=>i.str!==undefined).map(i=>{
    const t=multiply(view.transform,i.transform),name=font(i.fontName);
    return {str:i.str,x:t[4],y:t[5],w:i.width,h:Math.hypot(t[2],t[3]),bold:/bold|black|heavy/i.test(name),italic:/italic|oblique/i.test(name),eol:i.hasEOL};
   })});
   page.cleanup();
  }
  return {pages,images};
 }finally{await doc.destroy()}
}

// ---- Leitura por formato ----
function htmlBody(html){return new DOMParser().parseFromString(clean(html),"text/html").body}
function htmlCellText(cell){
 let out="";const block=/^(P|DIV|LI|H[1-6]|TR|UL|OL|BLOCKQUOTE|PRE)$/,line=()=>{if(out&&!out.endsWith("\n"))out+="\n"};
 (function walk(n){for(const c of n.childNodes){
  if(c.nodeType===3){out+=c.data.replace(/[^\S\u00a0]+/g," ");continue}
  if(c.nodeType!==1)continue;if(c.tagName==="BR"){out+="\n";continue}
  const b=block.test(c.tagName);if(b)line();if(c.tagName==="LI")out+="• ";
  walk(c);if(b)line();else if(/^T[DH]$/.test(c.tagName))out+=" ";
 }})(cell);
 return out.split("\n").map(s=>s.trim()).join("\n").trim();
}
function htmlTableGrid(table){
 const grid=[],rows=[...table.rows];rows.forEach(()=>grid.push([]));
 rows.forEach((row,r)=>{let c=0;for(const cell of row.cells){
  while(grid[r][c]!==undefined)c++;
  const text=htmlCellText(cell),down=cell.rowSpan||rows.length-r;
  for(let y=r;y<Math.min(rows.length,r+down);y++)for(let x=0;x<cell.colSpan;x++)grid[y][c+x]=x?"":text;
  c+=cell.colSpan;
 }});
 return grid.map(r=>Array.from(r,v=>v??""));
}
function htmlTables(html){
 const body=htmlBody(html),found=[];
 const visit=t=>{const inner=[...t.querySelectorAll("table")];if(t.rows.length===1&&t.rows[0].cells.length===1&&inner.length)inner.filter(x=>x.parentElement.closest("table")===t).forEach(visit);else found.push(t)};
 [...body.querySelectorAll("table")].filter(t=>!t.parentElement.closest("table")).forEach(visit);
 const items=found.map(t=>{
  let title="",near=t.previousElementSibling;
  for(let n=near,i=0;n&&i<4&&n.tagName!=="TABLE";n=n.previousElementSibling,i++)if(/^H[1-6]$/.test(n.tagName)&&n.textContent.trim()){title=n.textContent.trim();break}
  if(!title&&near?.tagName==="P"&&near.textContent.trim().length<=120)title=near.textContent.trim();
  return {title,grid:htmlTableGrid(t)};
 });
 const outside=body.cloneNode(true);outside.querySelectorAll("table,h1,h2,h3,h4,h5,h6").forEach(t=>t.remove());
 return {items,outside:!!outside.textContent.trim(),images:body.querySelectorAll("table img").length,text:htmlCellText(body)};
}
async function docxHTML(buffer){
 try{return (await mammoth.convertToHtml({arrayBuffer:buffer},{styleMap:["p[style-name='Title'] => h1:fresh","p[style-name='Subtitle'] => h2:fresh","u => u","strike => s","highlight => mark"]})).value}
 catch{throw Error("O documento do Word não pôde ser lido. Ele pode estar danificado ou protegido por senha.")}
}
const oldWord="Este é um documento do Word antigo (.doc). Abra no Word, use Salvar como .docx e importe de novo.";
async function readImportFile(file,progress){
 if(file.size>IMPORT_MAX_FILE)throw Error("Arquivo maior que 40 MB.");
 if(!file.size)throw Error("Arquivo vazio.");
 const ext=(file.name.match(/\.([^.]+)$/)?.[1]||"").toLowerCase(),buffer=await file.arrayBuffer();
 if(ext==="pdf")return {kind:"pdf",...await readPDFPages(buffer,progress)};
 if(ext==="docx")return {kind:"html",html:await docxHTML(buffer)};
 if(ext==="doc"){const text=new Uint8Array(buffer)[0]===0xd0?"":decodeText(buffer);if(!/<html|<body/i.test(text.slice(0,2000)))throw Error(oldWord);return {kind:"html",html:text}}
 if(["xlsx","xls","xlsm","ods","csv"].includes(ext))return {kind:"sheet",ext,buffer};
 if(ext==="txt")return {kind:"text",text:decodeText(buffer)};
 throw Error("Formato não compatível.");
}
function pdfNotes(data,removed,empty){
 const notes=[];
 if(empty.length)notes.push(`Sem texto selecionável em ${empty.length===1?"uma página":empty.length+" páginas"} (${empty.slice(0,12).join(", ")}${empty.length>12?"…":""}): esse conteúdo não entrou.`);
 if(data.images)notes.push("As imagens do PDF não são importadas.");
 if(removed)notes.push("Números de página e cabeçalhos repetidos foram retirados.");
 return notes;
}
const scanned="Este PDF parece digitalizado como imagem. Use uma versão com texto selecionável ou aplique OCR antes.";
function openPDF(data){
 const empty=data.pages.map((p,i)=>p.items.some(x=>x.str.trim())?0:i+1).filter(Boolean);
 if(empty.length===data.pages.length)throw Error(scanned);
 const {blocks,removed}=pdfBlocks(data.pages);return {blocks,notes:pdfNotes(data,removed,empty)};
}
async function readTheoryFile(file,progress){
 const data=await readImportFile(file,progress),title=fileTitle(file.name);let html,notes=[];
 if(data.kind==="pdf"){const r=openPDF(data);html=blocksHTML(r.blocks);notes=[...r.notes,"Confira parágrafos e tabelas: o PDF não guarda essa estrutura."]}
 else if(data.kind==="html")html=data.html;
 else if(data.kind==="text")html=data.text.replace(/^\uFEFF/,"").trim().split(/\r\n?|\n/).map(l=>`<p>${esc(l.trim())||"<br>"}</p>`).join("");
 else throw Error("Planilhas entram pela aba Tabela de revisão.");
 html=htmlBody(html).innerHTML;
 if(html.length>IMPORT_MAX_HTML)throw Error("As imagens deste documento são grandes demais. Reduza as imagens no Word e importe de novo.");
 const words=wordCount(htmlCellText(htmlBody(html)));
 if(!words&&!/<img/i.test(html))throw Error("Nenhum conteúdo encontrado no arquivo.");
 return [{title,html,words,notes,selected:true}];
}
async function readReviewFile(file,progress){
 const data=await readImportFile(file,progress),name=fileTitle(file.name);let found=[],notes=[],text="";
 if(data.kind==="pdf"){
  const r=openPDF(data);notes=r.notes;text=blocksText(r.blocks);
  r.blocks.forEach((b,i)=>{if(b.type!=="table")return;const p=r.blocks[i-1];found.push({title:p?.type==="line"&&p.text.length<=120?p.text:"",grid:b.grid})});
  if(found.length)notes.push("Só as tabelas foram lidas; confira as células, porque o PDF não guarda essa estrutura.");
 }else if(data.kind==="html"){
  const r=htmlTables(data.html);found=r.items;text=r.text;
  if(found.length&&r.outside)notes.push("Só as tabelas foram lidas; o texto fora delas não entra.");
  if(r.images)notes.push("Imagens dentro das células não entram.");
 }else if(data.kind==="text"){text=data.text;const t=textGrid(text);if(t)found=[{title:t.caption,grid:t.grid}]}
 else{
  if(typeof XLSX==="undefined")await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="xlsx.full.min.js";s.onload=resolve;s.onerror=()=>reject(Error("Não foi possível abrir o leitor de planilhas."));document.head.append(s)});
  let book;
  // Em CSV, raw mantém o que está escrito, como 01/02 ou 007.
  try{book=data.ext==="csv"?XLSX.read(decodeText(data.buffer),{type:"string",raw:true}):XLSX.read(data.buffer,{type:"array",dateNF:"dd/mm/yyyy",cellNF:true})}
  catch(e){throw Error(/password|encrypt/i.test(e.message)?"Esta planilha tem senha. Salve uma cópia sem senha e importe de novo.":"A planilha não pôde ser lida. O arquivo pode estar danificado.")}
  let comments=0;
  book.SheetNames.forEach((sheet,i)=>{
   const ws=book.Sheets[sheet];if(!ws)return;const r=sheetGrid(ws,XLSX);comments+=r.comments;
   found.push({title:"",name:data.ext==="csv"||/^(?:planilha|sheet|plan)\s*\d*$/i.test(sheet)?name:sheet,grid:r.grid,hidden:!!book.Workbook?.Sheets?.[i]?.Hidden});
  });
  if(comments)notes.push("Comentários de células não entram.");
 }
 const items=[];
 for(const f of found){
  const {caption,grid}=splitCaption(f.grid);if(!grid.length)continue;
  items.push({title:caption||f.title||f.name||name,grid,header:grid.length>1,selected:grid.length>1&&grid[0].length>1&&grid[0].length<=TABLE_MAX_COLS&&!f.hidden,notes:f.hidden?["Aba oculta na planilha."]:[]});
 }
 const same=new Map();for(const x of items){const n=(same.get(x.title)||0)+1;same.set(x.title,n);if(n>1)x.title+=` (${n})`}
 if(items.length)items[0].notes.unshift(...notes);
 else if(text.trim())items.push({title:name,text:text.trim(),selected:false,notes:[...notes,"Nenhuma tabela com linhas ou colunas separadas foi reconhecida neste arquivo."]});
 else throw Error("Nenhuma tabela encontrada no arquivo.");
 return items;
}

// ---- Janela de importação ----
let fileImport=null;
function importFiles(area){
 const theory=area==="theory",state={area,items:[],errors:[],busy:false};fileImport=state;
 popup(theory?"Importar material teórico":"Importar tabela de revisão",
 field("importSubject","Matéria",subject)+(theory?"":`<label>Tipo de tabela<select id="importCategory">${opts(REVIEW_CATEGORIES,"Outra")}</select></label>`)+
 `<label>Arquivo do computador<input type="file" id="importFile" multiple accept="${theory?".docx,.pdf,.txt,.doc":".xlsx,.xls,.xlsm,.ods,.csv,.docx,.pdf,.txt,.doc"}" onchange="loadImportFiles(this)"></label>
 <p class="muted">${theory?"Word (.docx), PDF com texto selecionável ou TXT. Cada arquivo vira um documento novo, que você pode editar depois.":"Excel, CSV, Word (.docx), PDF com texto selecionável ou TXT. Cada tabela encontrada vira uma tabela nova, que você pode editar depois."} O arquivo original não é alterado e nada do que já existe é substituído.</p><p id="importStatus" class="muted" role="status"></p><div id="importPreview"></div>`,()=>{
  if(state.busy)return false;
  const m=val("importSubject"),chosen=state.items.filter(x=>x.selected);
  if(!m){alert("Informe a matéria.");return false}
  if(!chosen.length){alert(state.items.length?"Marque pelo menos um item para importar.":"Escolha um arquivo do computador.");return false}
  if(chosen.some(x=>!x.title.trim())){alert("Informe o título de cada item marcado.");return false}
  const base={m,date:now(),notes:[]},rows=[];let time=Date.now();
  try{
   for(const x of chosen){
    const title=x.title.trim();
    if(theory)rows.push({...base,id:id(),p:THEORY_RECORD,title,body:x.html,kind:"Material teórico",time:time++});
    else{const parts=gridTables(x.grid,x.header);parts.forEach((table,i)=>rows.push({...base,notes:[],id:id(),p:REVIEW_RECORD,title:parts.length>1?`${title} (parte ${i+1} de ${parts.length})`:title,category:val("importCategory"),table,sourceText:"",kind:"Tabela de revisão",time:time++}))}
   }
  }catch(e){alert(e.message);return false}
  if(new Blob([JSON.stringify(d),JSON.stringify(rows)]).size>IMPORT_MAX_BASE){alert("Com este arquivo, a base passaria do limite de tamanho do Lume. Importe um arquivo menor ou reduza as imagens.");return false}
  d.rows.push(...rows);if(!d.subjects.includes(m))d.subjects.push(m);
  subject=m;if(theory)theorySelected=rows[0].id;
 });
 renderFileImport();
}
async function loadImportFiles(input){
 const state=fileImport,files=[...input.files];if(!files.length||state.busy)return;
 state.busy=true;state.items=[];state.errors=[];input.disabled=true;$("ok").disabled=true;renderFileImport();
 const live=()=>fileImport===state&&modal.open&&$("importStatus");
 for(const f of files){
  const progress=(n,total)=>{if(live())$("importStatus").textContent=`Lendo ${f.name}: página ${n} de ${total}…`};
  if(live())$("importStatus").textContent=`Lendo ${f.name}…`;
  try{state.items.push(...await (state.area==="theory"?readTheoryFile:readReviewFile)(f,progress))}
  catch(e){state.errors.push(f.name+": "+e.message)}
 }
 state.busy=false;if(!live())return;
 input.disabled=false;input.value="";renderFileImport();
}
function renderFileImport(){
 const s=fileImport,box=$("importPreview");if(!box)return;
 if(!s.busy)$("importStatus").textContent=s.items.length?"Confira a prévia e confirme para importar.":"";
 $("ok").disabled=s.busy;$("ok").textContent="Importar";
 box.innerHTML=s.errors.map(e=>`<p class="import-error" role="alert">${esc(e)}</p>`).join("")+s.items.map((x,i)=>`<div class="import-item"><div class="row">${x.text?"":`<input type="checkbox" aria-label="Importar ${esc(x.title)}" ${x.selected?"checked":""} onchange="fileImport.items[${i}].selected=this.checked">`}<input aria-label="Título" value="${esc(x.title)}" oninput="fileImport.items[${i}].title=this.value"></div>${x.notes.map(n=>`<p class="muted">${esc(n)}</p>`).join("")}<div id="importItem${i}">${importItemPreview(x,i)}</div></div>`).join("");
}
function importItemPreview(x,i){
 if(x.html!==undefined)return `<small>${plural(x.words,"palavra","palavras")}</small><details ${fileImport.items.length===1?"open":""}><summary>Ver prévia</summary><div class="import-scroll"><div class="theory-paper">${clean(x.html)}</div></div></details>`;
 if(x.text)return `<p>Você pode abrir o texto na criação de tabela para montar as colunas ou organizar com o Claude.</p>${btn("Abrir na criação de tabela",`importTextToReview(${i})`)}`;
 const check=`<label class="import-header"><input type="checkbox" ${x.header?"checked":""} onchange="fileImport.items[${i}].header=this.checked;$('importItem${i}').innerHTML=importItemPreview(fileImport.items[${i}],${i})"> A primeira linha traz os títulos das colunas</label>`;
 let parts;try{parts=gridTables(x.grid,x.header)}catch(e){return check+`<p class="import-error">${esc(e.message)}</p>`}
 const t=parts[0],rows=parts.reduce((n,p)=>n+p.rows.length,0);
 return check+`<small>${plural(rows,"linha","linhas")} · ${plural(t.headers.length,"coluna","colunas")}${parts.length>1?` · será dividida em ${parts.length} tabelas de até ${TABLE_MAX_ROWS} linhas`:""}${rows>6?" · prévia das 6 primeiras":""}</small><div class="study-table-wrap import-scroll">${reviewTableMarkup({headers:t.headers,rows:t.rows.slice(0,6)})}</div>`;
}
function importTextToReview(i){
 const x=fileImport.items[i],m=val("importSubject"),category=val("importCategory");
 modal.close();editReview();
 $("reviewSubject").value=m;$("reviewTitle").value=x.title;$("reviewCategory").value=category;$("reviewSource").value=x.text;
 $("reviewStatus").textContent="Texto do arquivo carregado. Organize com o Claude ou ajuste as linhas e monte a tabela.";
}
