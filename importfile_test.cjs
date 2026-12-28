const assert=require("node:assert/strict");
globalThis.esc=s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
globalThis.normalizeReviewTable=require("./ui/study.js").normalizeReviewTable;
const {decodeText,trimGrid,splitCaption,gridTables,textGrid,sheetGrid,ruledTables,pdfBlocks,blocksHTML}=require("./ui/importfile.js");
const XLSX=require("xlsx");

// Textos em UTF-8, UTF-16 e Windows-1252
assert.equal(decodeText(Buffer.from("ação")),"ação");
assert.equal(decodeText(Buffer.from([0x61,0xe7,0xe3,0x6f])),"ação");
assert.equal(decodeText(Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from("ação","utf16le")])),"ação");

// Título, cabeçalho e limites
assert.deepEqual(trimGrid([["","",""],["a","","b"],["","","c"]]),[["a","b"],["","c"]]);
assert.deepEqual(splitCaption([["Quadro",""],["Tema","Prazo"],["A","5 dias"]]),{caption:"Quadro",grid:[["Tema","Prazo"],["A","5 dias"]]});
assert.deepEqual(gridTables([["Tema",""],["A","5"]]),[{headers:["Tema","Coluna 2"],rows:[["A","5"]]}]);
assert.deepEqual(gridTables([["A","5"]],false)[0].headers,["Coluna 1","Coluna 2"]);
assert.throws(()=>gridTables([["A","5"]]),/uma linha/);assert.throws(()=>gridTables([Array(13).fill("x"),Array(13).fill("y")]),/13 colunas/);
const long=gridTables([["N"],...Array.from({length:450},(_,i)=>[String(i)])]);
assert.deepEqual(long.map(t=>t.rows.length),[200,200,50]);assert.equal(long[2].rows[49][0],"449");
assert.deepEqual(textGrid("Quadro\n| Tema | Prazo |\n| --- | --- |\n| A | |"),{caption:"Quadro",grid:[["Tema","Prazo"],["A",""]]});
assert.equal(textGrid("a | b\ntexto solto\nc | d"),null);assert.equal(textGrid("Uma frase; outra.\nMais; uma; frase."),null);

// Planilha: datas e números no padrão brasileiro, mesclas verticais
const ws=XLSX.utils.aoa_to_sheet([["Tema","Data","Valor"],["A",46083,1234.5],[null,46084,0.25],["B",46085,true]]);
ws.B2.z="m/d/yy";ws.B3.z="d-mmm";ws.C2.z="#,##0.00";ws.C3.z="0%";ws["!merges"]=[{s:{r:1,c:0},e:{r:2,c:0}}];
const read=XLSX.read(XLSX.write({SheetNames:["P"],Sheets:{P:ws}},{type:"array",bookType:"xlsx"}),{type:"array",dateNF:"dd/mm/yyyy",cellNF:true});
assert.deepEqual(sheetGrid(read.Sheets.P,XLSX).grid,[["Tema","Data","Valor"],["A","02/03/2026","1.234,50"],["A","3-mar","25%"],["B","46085","VERDADEIRO"]]);

// PDF: grade desenhada, célula mesclada, continuação e parágrafos
const H=(y,a,b)=>({x1:a,x2:b,y1:y,y2:y}),V=(x,a,b)=>({x1:x,x2:x,y1:a,y2:b});
const word=(str,x,y,w=str.length*5,o={})=>({str,x,y,w,h:10,...o});
const segs=[H(100,50,250),H(120,50,250),H(140,150,250),H(160,50,250),V(50,100,160),V(150,100,160),V(250,100,160)];
assert.equal(ruledTables(segs).length,1);assert.equal(ruledTables([H(10,0,100),H(50,0,100)]).length,0);
const cells=[word("Tema",55,115),word("Prazo",155,115),word("A",55,135),word("5 dias",155,135),word("10 dias",155,155)];
const page=(items,s=[])=>({width:300,height:800,items,segs:s});
let r=pdfBlocks([page([word("Prazos",50,90),...cells],segs),page([word("Tema",55,115),word("Prazo",155,115),word("B",55,135),word("1 dia",155,135)],[H(100,50,250),H(120,50,250),H(140,50,250),V(50,100,140),V(150,100,140),V(250,100,140)])]);
assert.deepEqual(r.blocks.map(b=>b.type),["line","table"]);
assert.deepEqual(r.blocks[1].grid,[["Tema","Prazo"],["A","5 dias"],["A","10 dias"],["B","1 dia"]]);
// Um só trecho sobre a borda de duas células
r=pdfBlocks([page([word("Tema Prazo",55,115,140),word("A",55,135),word("5 dias",155,135)],segs)]);
assert.deepEqual(r.blocks[0].grid.slice(0,2),[["Tema","Prazo"],["A","5 dias"]]);
const text=n=>page([word("Curso",50,20),word("Título "+n,50,100,60,{h:16}),word("Primeira linha que ocupa toda a largura",50,130,200),word("e continua aqui.",50,142,80),word("Novo <parágrafo>.",50,154,80),word("\uf0b7 item",50,166,30),word("Pág. "+n,140,780)]);
r=pdfBlocks([text(1),text(2),text(3)]);assert.equal(r.removed,5);
const html=blocksHTML(r.blocks);
assert.ok(html.includes("<h1>Título 1</h1><p>Primeira linha que ocupa toda a largura e continua aqui.</p><p>Novo &lt;parágrafo&gt;.</p><p>• item</p>"),html);
assert.equal(html.split("Curso").length,2);assert.ok(!html.includes("Pág."));
console.log("Importação de arquivos: codificação, planilhas, tabelas, limites, PDF e parágrafos: OK");
