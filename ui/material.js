// Local, conservative parsing: split only at an article heading at the start of a line.
// No inferred content, edits or legal claims; unrecognized text remains in the import.
function articleHeading(line) {
 const m=String(line).match(/^\s*Art(?:igo)?\.?\s*(\d+(?:\.\d{3})*(?:\s*[º°ªo](?![\p{L}]))?(?:\s*[-–—]\s*[A-Z](?![\p{L}]))?)(?=\s|[.:;–—-]|$)/iu);
 return m ? "Art. "+m[1].replace(/\s+/g,"").replace(/[–—]/g,"-") : "";
}
function parseMaterial(text) {
 const normalized=String(text).replace(/\r\n?/g,"\n").replace(/^\uFEFF/,"").trim();
 if(!normalized)return [];
 const lines=normalized.split("\n");
 let preamble=[], current=null, result=[];
 const flush=()=>{if(current){current.text=current.lines.join("\n").trim();delete current.lines;result.push(current)}};
 for(const line of lines){
  const heading=articleHeading(line);
  if(heading){
   flush();
   current={article:heading,lines:result.length?[line]:[...preamble,line]};
   preamble=[];
  }else if(current)current.lines.push(line);else preamble.push(line);
 }
 flush();
 if(!result.length)return [{article:"",text:normalized}];
 return result;
}
function materialTitle(item, lawName) {
 return item.article || lawName || item.text.split("\n").find(Boolean)?.slice(0,80) || "Lei seca";
}
function makeMaterialRows(text, subject, lawName, makeId, date, timestamp, escape) {
 const structured=parseLawLayout(text,lawName);
 if(structured.length)return structured.flatMap(g=>g.items.filter(item=>item.selected).map(item=>({
  p:2,m:subject,id:makeId(),kind:"Lei seca",title:materialTitle(item,g.name),
  article:item.article,lawName:g.name==="Lei seca"?"":g.name,body:escape(item.text),lawStructure:item.structure||[],notes:[],articleComment:"",date,time:timestamp
 })));
 return parseMaterial(text).map(item=>({p:2,m:subject,id:makeId(),kind:"Lei seca",title:materialTitle(item,lawName),article:item.article,lawName:lawName||"",body:escape(item.text),notes:[],articleComment:"",date,time:timestamp}));
}
if(typeof module!=="undefined")module.exports={articleHeading,parseMaterial,makeMaterialRows};

// Layout-only organization. Text is never regenerated; structural labels live outside the law text.
function lawLayoutKey(s){return String(s||"").normalize("NFD").replace(/\p{M}/gu,"").toUpperCase().replace(/\s+/g," ").trim()}
function isADCTHeading(s){return /^(?:ATO DAS DISPOSICOES CONSTITUCIONAIS TRANSITORIAS(?:\s*\(ADCT\))?|ADCT)(?:\s*[.:])?$/.test(lawLayoutKey(s))}
function isConstitutionHeading(s){return /^CONSTITUICAO(?: DA REPUBLICA FEDERATIVA DO BRASIL)?(?: FEDERAL)?(?: DE 1988)?(?:\s*[.:])?$/.test(lawLayoutKey(s))}
function layoutHeading(s){const m=lawLayoutKey(s).match(/^(TITULO|CAPITULO|SECAO|SUBSECAO|LIVRO|PARTE)\s+([IVXLCDM]+|\d+|GERAL|ESPECIAL|UNICA)(?=\s|[-–—.:]|$)(?:\s*(?:[-–—.:]\s*)?.*)?$/);return m?m[1]:""}
function parseLawLayout(text,name="",mode=""){
 const raw=String(text||"").replace(/\r\n?/g,"\n").replace(/^\uFEFF/,"").split("\n").map(s=>s.trim()).filter(Boolean);
 const constitution=mode==="cf"||mode==="adct"||raw.some(isConstitutionHeading)||/constitui[cç][aã]o/i.test(name);
 const cfName="Constituição Federal de 1988",adctName="ADCT — Constituição Federal de 1988";
 let currentName=mode==="adct"?adctName:constitution?cfName:name||"Lei seca",groups=[],group=null,record=null,headings={},pre=[],started=false;
 let preamble=false;
 const levels=["PARTE","LIVRO","TITULO","CAPITULO","SECAO","SUBSECAO"];
 const addGroup=()=>{group={name:currentName,items:[],warnings:[]};groups.push(group)};
 const flush=()=>{if(record){record.text=record.lines.join("\n").trim();delete record.lines;group.items.push(record);record=null}};
 const begin=(article,lines)=>{if(!group)addGroup();record={article,lines,structure:levels.map(k=>headings[k]).filter(Boolean),selected:true}};
 for(let i=0;i<raw.length;i++){
  const line=raw[i], key=lawLayoutKey(line);
  if(constitution&&isADCTHeading(line)){
   // Navigation includes an ADCT link before the normative text. Only treat it as a boundary
   // after the permanent articles, or when the requested source is the ADCT itself.
   if(started&&currentName!==adctName){flush();currentName=adctName;group=null;headings={};pre=[];started=false;preamble=false;continue}
   if(mode==="adct"||currentName===adctName){continue}
   continue;
  }
  if(constitution&&isConstitutionHeading(line))continue;
  if(constitution&&key==="PREAMBULO"){preamble=true;pre=[];continue}
  const heading=layoutHeading(line);
  if(heading){
   flush();
   if(preamble&&pre.length){begin("Preâmbulo",pre);flush();pre=[];preamble=false}
   let caption=line;
   const next=raw[i+1]||"";
   if(next&&next.length<=180&&!articleHeading(next)&&!layoutHeading(next)&&!isADCTHeading(next)&&!isConstitutionHeading(next)&&!/^\s*(?:§|Par[aá]grafo|[IVXLCDM]+\s*[-–—]|[a-z]\))/.test(next)&&!/^[.(]|[.;]$/.test(next)){caption+=" — "+next;i++}
   const k=levels.indexOf(heading);for(let n=k+1;n<levels.length;n++)delete headings[levels[n]];headings[heading]=caption;
   continue;
  }
  const article=articleHeading(line);
  if(article){
   flush();
   if(preamble&&pre.length){begin("Preâmbulo",pre);flush();pre=[];preamble=false}
   // Preserve generic pre-article text as an introduction, skip only known CF navigation.
   const initial=!constitution&&!started&&pre.length?[...pre,line]:[line];pre=[];
   begin(article,initial);started=true;continue
  }
  if(record){
   // Official footer and signature block are not normative article text.
   if(/^(?:ESTE TEXTO NAO SUBSTITUI|BRASILIA,\s*\d)/.test(key)){flush();continue}
   record.lines.push(line)
  }else if(preamble||!constitution)pre.push(line);
 }
 flush();
 for(const g of groups){
  const seen=new Set();for(const item of g.items){const key=lawLayoutKey(item.article);if(seen.has(key)){g.warnings.push("Numeração repetida: "+item.article+". Confira redações duplicadas ou trechos de outra lei.");item.selected=false}seen.add(key)}
 }
 return groups.filter(g=>g.items.length);
}
if(typeof module!=="undefined")Object.assign(module.exports,{parseLawLayout,isADCTHeading,isConstitutionHeading,layoutHeading});
// Accept only exact source-line boundaries that contain an explicit different article number.
function splitReviewedArticle(item,positions){
 const lines=String(item.text).split("\n"), points=[...new Set(positions)].filter(n=>Number.isInteger(n)&&n>0&&n<lines.length&&articleHeading(lines[n])&&articleHeading(lines[n])!==item.article).sort((a,b)=>a-b);
 if(!points.length)return [item];
 const bounds=[0,...points,lines.length];return bounds.slice(0,-1).map((start,i)=>({...item,article:i?articleHeading(lines[start]):item.article,text:lines.slice(start,bounds[i+1]).join("\n"),review:"",splitAt:[]}));
}
if(typeof module!=="undefined")module.exports.splitReviewedArticle=splitReviewedArticle;

// Stable labels use the legal hierarchy rather than the position of a line.
// Incisos in distinct paragraphs cannot accidentally share the same annotations.
function provisionBoundaries(text){
 const marks=[],seen=new Map();let paragraph="";
 const pattern=/(?:^|\n|;(?=[ \t\u00a0]+[IVXLCDM]+[ \t\u00a0]*[-–—−]))[^\S\n]*(?:(§\s*\d+(?:\s*[º°ªo])?(?:\s*[-–—]\s*[A-Z])?)(?=\s|[.:;–—-]|$)|(Parágrafo\s+único)(?=\s|[.:;–—-]|$)|([IVXLCDM]+)[ \t\u00a0]*[-–—−](?=\s|\p{L}))/giu;
 for(const m of String(text).matchAll(pattern)){
  if(m[3]&&m[3]!==m[3].toUpperCase())continue;
  const offset=m.index+m[0].search(/[^\s;]/);
  if(offset<0)continue;
  let key,label;
  if(m[1]||m[2]){
   paragraph=m[2]?"par:unico":"par:"+m[1].replace(/^§\s*/,"").replace(/[º°ªo\s]/gi,"").replace(/[–—]/g,"-").toUpperCase();
   key=paragraph;label=m[2]?"Parágrafo único":m[1].replace(/\s+/g," ");
  }else{
   key=(paragraph?paragraph+"/":"")+"inc:"+m[3];label="Inciso "+m[3];
   if(paragraph)label+=(paragraph==="par:unico"?" · Parágrafo único":" · § "+paragraph.slice(4));
  }
  const count=(seen.get(key)||0)+1;seen.set(key,count);
  if(count>1){key+="~"+count;label+=" (ocorrência "+count+")"}
  marks.push({offset,key,label});
 }
 return marks;
}
// Use ranges on the sanitized HTML, not a reconstructed transcription. Formatting,
// links, subitems and any non-recognized text remain part of the original article.
function splitProvisionHTML(html){
 const root=document.createElement("div");root.innerHTML=html;
 let text="",nodes=[];
 const block=new Set(["P","DIV","LI","H1","H2","H3","H4","H5","H6","TR","BLOCKQUOTE","SECTION","ARTICLE","CENTER","PRE"]);
 function walk(n){
  if(n.nodeType===3){nodes.push({start:text.length,end:text.length+n.data.length,node:n});text+=n.data;return}
  if(n.nodeType!==1)return;
  if(n.tagName==="BR"){text+="\n";return}
  if(block.has(n.tagName))text+="\n";
  for(const c of n.childNodes)walk(c);
  if(block.has(n.tagName))text+="\n";
 }
 for(const c of root.childNodes)walk(c);
 const marks=provisionBoundaries(text);
 if(!marks.length)return [];
 const boundaries=marks.map(m=>{const n=nodes.find(n=>m.offset>=n.start&&m.offset<n.end);return n?{...m,node:n.node,index:m.offset-n.start}:null}).filter(Boolean);
 if(!boundaries.length)return [];
 const result=[];
 for(let i=-1;i<boundaries.length;i++){
  const start=boundaries[i],end=boundaries[i+1],r=document.createRange();
  if(start)r.setStart(start.node,start.index);else r.setStart(root,0);
  if(end)r.setEnd(end.node,end.index);else r.setEnd(root,root.childNodes.length);
  const out=document.createElement("div");out.append(r.cloneContents());
  // cloneContents omits an enclosing common element. Restore its formatting.
  let a=r.commonAncestorContainer;if(a.nodeType===3)a=a.parentElement;
  while(a&&a!==root){const wrap=a.cloneNode(false);while(out.firstChild)wrap.append(out.firstChild);out.append(wrap);a=a.parentElement}
  if(start||out.textContent.trim()||out.querySelector("img,table"))result.push({key:start?.key||"",label:start?.label||"",html:out.innerHTML});
 }
 return result;
}
if(typeof module!=="undefined")Object.assign(module.exports,{provisionBoundaries,splitProvisionHTML});
