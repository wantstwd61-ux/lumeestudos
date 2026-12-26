# Lume 0.2.0
Distribuição por GitHub Releases público. A publicação de uma tag estável como v0.2.0 dispara a compilação e a criação da release. Verifique o resultado do Actions antes de anunciar a versão. Nunca inclua dados pessoais no repositório. O edital inicial está vazio.
Para migrar da versão 0.1, exporte o backup, encerre pelos Ajustes e instale a primeira release manualmente no mesmo usuário Windows. Para as próximas, use Ajustes > Verificar atualizações. O instalador exige confirmação. O hash SHA-256 é obtido da API do GitHub e não substitui assinatura digital. O instalador fica no diretório temporário. Testar com perfil isolado antes de usar nos dados reais.

0.3.0: integração Responses API com chave em memória, store=false, histórico limitado; verificação de todas as fontes e contexto de diferenças, sem alteração via IA; WebView2 e recurso de ícone nativo. VERSION aciona o fluxo de release ao mudar em main. A compilação não inclui dados pessoais. Testar nova janela, impressão e diálogos no Windows real. Nenhuma validação de API com credencial real foi feita.

0.4.0: importação em lote de PDF do edital, prévia editável por matéria, intervalo de páginas, seleção de matérias por cargo, opção de organização via IA com consentimento e mesclagem de itens sem sobrescrever progresso. Testes: node edital_test.cjs e teste local de PDF em Chromium.
