const assert=require('node:assert/strict');
const {parseEditalPages,mergeEditalRows}=require('./ui/edital.js');
const official=[
'1 DAS DISPOSIÇÕES PRELIMINARES\n1 A prova será realizada...\n17 DOS OBJETOS DE AVALIAÇÃO\n17.2.2 CONHECIMENTOS BÁSICOS\nLÍNGUA PORTUGUESA: 1 Compreensão de textos. 2 Ortografia. 2.1 Acentuação. DIREITO ADMINISTRATIVO: 1 Ato administrativo. 2 Lei nº 8.112/1990.',
'17.2.3 CONHECIMENTOS ESPECÍFICOS\nCARGO 2: DIREITO\nDIREITO CONSTITUCIONAL: 1 Constituição. 1.1 Direitos fundamentais. 2 Controle de constitucionalidade.'
];
let r=parseEditalPages(official);
assert.equal(r.groups.length,3);assert.deepEqual(r.groups[0].items,['1 Compreensão de textos.','2 Ortografia.','2.1 Acentuação.']);
assert.equal(r.groups[1].items[1],'2 Lei nº 8.112/1990.');
assert.equal(r.groups[2].role,'CARGO 2: DIREITO');
assert.equal(r.groups[2].items.length,3);
const table=['EDITAL\nCONHECIMENTOS BÁSICOS 2 itens\nLÍNGUA PORTUGUESA\nItem Assunto Estudei Revisei\n1 Compreensão de textos.\n1.1 Textos\nliterários.\nFonte: Cebraspe','CONHECIMENTOS BÁSICOS continuação\nLÍNGUA PORTUGUESA\nItem Assunto Estudei Revisei\n2 Ortografia.\nEdital nº 1'];
r=parseEditalPages(table);assert.deepEqual(r.groups[0].items,['1 Compreensão de textos.','1.1 Textos literários.','2 Ortografia.']);
let rows=[{p:1,exam:'ANPD',m:'Língua portuguesa',title:'1 Compreensão de textos. (Repetição em: outro edital)',id:'original',s:true,r:true}];let i=0;
let result=mergeEditalRows(rows,r.groups,'ANPD',()=>String(++i),'edital.pdf');
assert.equal(result.added,2);assert.equal(result.skipped,1);assert.equal(rows[0].id,'original');assert.equal(rows[0].s,true);assert.equal(rows[0].r,true);
assert.equal(mergeEditalRows(rows,r.groups,'ANPD',()=>String(++i),'edital.pdf').added,0);
assert.equal(mergeEditalRows(rows,r.groups,'Pernambuco',()=>String(++i),'edital.pdf').added,3);
assert.equal(parseEditalPages(['2026\n1 Disposições preliminares']).groups.length,0);
console.log('Parser, subitens, cargos, PDF tabular e preservação de checklists: OK');
const {selectEditalCargo,editalCargoMatch,editalKind}=require('./ui/edital.js');
const multiple=parseEditalPages(['CONTEÚDO PROGRAMÁTICO\nCONHECIMENTOS COMUNS\nPORTUGUÊS: 1 Texto.\nCARGO 2: DIREITO\nCONHECIMENTOS ESPECÍFICOS\nDIREITO PENAL: 1 Crimes.\nCARGO 20: INFORMÁTICA\nCONHECIMENTOS ESPECÍFICOS\nINFORMÁTICA: 1 Redes.']);
assert.equal(multiple.groups.length,3);
const chosen=selectEditalCargo(multiple.groups,'Cargo 2');
assert.equal(chosen.matched,'CARGO 2: DIREITO');
assert.deepEqual(chosen.groups.filter(g=>g.selected).map(g=>g.name),['PORTUGUÊS','DIREITO PENAL']);
assert.equal(chosen.groups[2].excluded,true);
assert.equal(editalCargoMatch('CARGO 20: INFORMÁTICA','2'),false);
assert.equal(selectEditalCargo(multiple.groups,'desconhecido').matched,'');
assert.equal(editalKind(chosen.groups[0]),'Comuns');
let metadata=[];mergeEditalRows(metadata,chosen.groups.filter(g=>g.selected),'ANPD',()=>String(++i),'teste.pdf',{cargo:'Cargo 2',notes:'Minha observação'});
assert.equal(metadata[0].editalNotes,'Minha observação');
console.log('Seleção de cargo, conteúdos comuns e específicos, observações: OK');
