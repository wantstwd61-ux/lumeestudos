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
 return parseMaterial(text).map(item=>({
  p:2,m:subject,id:makeId(),kind:"Lei seca",title:materialTitle(item,lawName),
  article:item.article,lawName:lawName||"",body:escape(item.text),notes:[],articleComment:"",
  date,time:timestamp
 }));
}
if(typeof module!=="undefined")module.exports={articleHeading,parseMaterial,makeMaterialRows};
