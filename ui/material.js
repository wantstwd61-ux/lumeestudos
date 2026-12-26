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
