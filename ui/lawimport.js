// Official links only, no remote scripts or recursive crawling.
const CF_PLANALTO="https://www.planalto.gov.br/ccivil_03/constituicao/constituicaocompilado.htm";
const CF_CAMARA="https://www2.camara.leg.br/legin/fed/consti/1988/constituicao-1988-5-outubro-1988-322142-normaatualizada-pl.html";
const ADCT_CAMARA="https://www2.camara.leg.br/legin/fed/conadc/1988/constituicao.adct-1988-5-outubro-1988-322234-normaatualizada-pl.html";
function constitutionSource(url){
 try{const u=new URL(url);return /^(www\.)?planalto\.gov\.br$/i.test(u.hostname)&&/^\/ccivil_03\/constituicao\/constituicao(?:compilado)?\.htm$/i.test(u.pathname)?"cf":url===CF_CAMARA?"cf":url===ADCT_CAMARA?"adct":""}catch{return ""}
}
function preferredLawSource(url){return constitutionSource(url)==="cf"&&new URL(url).hostname.endsWith("planalto.gov.br")?CF_PLANALTO:url}
const lawHosts=new Set(["planalto.gov.br","www.planalto.gov.br","www.gov.br","anpd.gov.br","www.anpd.gov.br","www2.camara.leg.br","www.camara.leg.br","legis.senado.leg.br","www.senado.leg.br","www.in.gov.br","in.gov.br"]);
function officialLawURL(value,base){
 try{const u=new URL(value,base);if(u.protocol!=="https:"||u.port||u.username||u.password||!lawHosts.has(u.hostname))return "";u.hash="";return u.href}catch{return ""}
}
function lawHeading(line){
 const s=String(line).trim();
 // An act heading is standalone, not an inline reference or article.
 if(s.length>180)return "";
 const m=s.match(/^(?:LEI(?:\s+COMPLEMENTAR)?|DECRETO(?:[- ]LEI)?|MEDIDA PROVIS[ÓO]RIA|EMENDA CONSTITUCIONAL|RESOLU[ÇC][ÃA]O|PORTARIA|INSTRU[ÇC][ÃA]O NORMATIVA)\s+(?:N[º°o.]?\s*\.?\s*)?\d[\d.]*\s*(?:\/\s*\d{4})?(?:[,.\s]+DE\s+\d{1,2}(?:[º°o])?\s+DE\s+[A-ZÀ-ÿ]+\s+DE\s+\d{4})?\s*$/i);
 if(m)return s;
 if(/^CONSTITUI[ÇC][ÃA]O(?: DA REP[ÚU]BLICA FEDERATIVA DO BRASIL)?(?: DE \d{4})?\s*$/i.test(s))return s;
 return "";
}
function splitLawActs(text,fallback){
 const lines=String(text).replace(/\r\n?/g,"\n").split("\n");let groups=[],current={name:fallback||"Legislação",lines:[]},seen=false;
 const flush=()=>{if(current.lines.some(l=>articleHeading(l)))groups.push({name:current.name,text:current.lines.join("\n").trim()})};
 for(const line of lines){
  const heading=lawHeading(line);
  if(heading){
   if(seen){flush();current={name:heading,lines:[line]};seen=false}
   else{current.name=heading;current.lines.push(line)}
  }else{current.lines.push(line);if(articleHeading(line))seen=true}
 }
 flush();return groups;
}
function extractOfficialHTML(html,base){
 const doc=new DOMParser().parseFromString(html,"text/html");
 const title=(doc.querySelector("h1")?.textContent||doc.title||"").trim();
 doc.querySelectorAll('script,style,noscript,iframe,object,embed,svg,nav,header,footer,aside,form,del,strike,s,[style*="line-through"],[hidden]').forEach(e=>e.remove());
 const links=[],seen=new Set();
 for(const a of doc.querySelectorAll("a[href]")){
  const label=a.textContent.replace(/\s+/g," ").trim(),url=officialLawURL(a.getAttribute("href"),base);
  if(!url||url===base||seen.has(url)||!label||label.length>300)continue;
  if(!/\b(?:lei|decreto|constitui[çc][ãa]o|resolu[çc][ãa]o|portaria|medida provis[óo]ria|c[óo]digo|emenda|instru[çc][ãa]o normativa)\b/i.test(label)&&!/\/(?:l|dl|d|lcp)\d[\d.]*[^/]*\.h?tm[l]?$/i.test(new URL(url).pathname))continue;
  seen.add(url);links.push({label,url});
 }
 // Preserve line breaks in block-level markup and BR, drop no article content.
 const root=doc.querySelector("main, [role=main], #content")||doc.body;
 const block=new Set(["P","DIV","LI","H1","H2","H3","H4","H5","H6","TR","BLOCKQUOTE","SECTION","ARTICLE","CENTER"]);
 const walk=n=>n.nodeType===3?n.nodeValue.replace(/\s+/g," "):n.nodeType===1?(n.tagName==="BR"?"\n":(block.has(n.tagName)?"\n":"")+Array.from(n.childNodes,walk).join("")+(block.has(n.tagName)?"\n":"")):"";
 const text=walk(root).split("\n").map(s=>s.replace(/\s+/g," ").trim()).filter(Boolean).join("\n");
 return {title,text,links:links.slice(0,100)};
}
function buildImportedLaws(text,title,url){
  const mode=constitutionSource(url);
 if(mode||String(text).split("\n").some(isConstitutionHeading)){
  return parseLawLayout(text,title,mode).map(g=>({...g,url}));
 }
 return splitLawActs(text,title||"Legislação importada").flatMap(g=>parseLawLayout(g.text,g.name).map(x=>({...x,url}))).filter(g=>g.items.length);
}
function normalizedLawKey(s){return String(s||"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/\s+/g," ").trim()}
function mergeLinkedMaterial(rows,groups,subject,makeId,date,timestamp,escape){
 // Only exact source, article and law-name matches count as known; never overwrite existing text or notes.
 const key=(url,law,article,m)=>[normalizedLawKey(m),url,normalizedLawKey(law),normalizedLawKey(article)].join("|");
 const known=new Set(rows.filter(r=>r.p===2&&r.lawURL).map(r=>key(r.lawURL,r.lawName,r.article||r.key,r.m)));
 let added=0,skipped=0;
 for(const g of groups)for(const item of g.items){
  if(!item.selected||!item.article||!item.text.trim())continue;
  const k=key(g.url,g.name,item.article,subject);
  if(known.has(k)){skipped++;continue}
  known.add(k);rows.push({p:2,m:subject,id:makeId(),kind:"Lei seca",title:item.article,article:item.article,lawName:g.name,lawURL:g.url,lawStructure:item.structure||[],body:escape(item.text),notes:[],articleComment:"",date,time:timestamp});added++;
 }
 return {added,skipped}
}
function clearMaterialData(data,batch){
 const old=data.rows.filter(r=>r.p===2);
 data.rows=data.rows.filter(r=>r.p!==2);
 data.bin??=[];
 data.bin.push(...old.map(r=>({...r,materialClearBatch:batch})));
 return old.length;
}
function restoreMaterialData(data,batch){
 const active=new Set(data.rows.map(r=>r.id));let count=0;
 data.bin=data.bin.filter(r=>{if(r.materialClearBatch!==batch||active.has(r.id))return true;const copy={...r};delete copy.materialClearBatch;data.rows.push(copy);active.add(r.id);count++;return false});
 return count;
}
if(typeof module!=="undefined")module.exports={officialLawURL,lawHeading,splitLawActs,mergeLinkedMaterial,clearMaterialData,restoreMaterialData,constitutionSource,preferredLawSource,CF_CAMARA,ADCT_CAMARA};
