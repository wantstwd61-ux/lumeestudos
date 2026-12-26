# Lume 0.2.0
Distribuição por GitHub Releases público. A publicação de uma tag estável como v0.2.0 dispara a compilação e a criação da release. Verifique o resultado do Actions antes de anunciar a versão. Nunca inclua dados pessoais no repositório. O edital inicial está vazio.
Para migrar da versão 0.1, exporte o backup, encerre pelos Ajustes e instale a primeira release manualmente no mesmo usuário Windows. Para as próximas, use Ajustes > Verificar atualizações. O instalador exige confirmação. O hash SHA-256 é obtido da API do GitHub e não substitui assinatura digital. O instalador fica no diretório temporário. Testar com perfil isolado antes de usar nos dados reais.

0.3.0: integração Responses API com chave em memória, store=false, histórico limitado; verificação de todas as fontes e contexto de diferenças, sem alteração via IA; WebView2 e recurso de ícone nativo. VERSION aciona o fluxo de release ao mudar em main. A compilação não inclui dados pessoais. Testar nova janela, impressão e diálogos no Windows real. Nenhuma validação de API com credencial real foi feita.

0.4.0: importação em lote de PDF do edital, prévia editável por matéria, intervalo de páginas, seleção de matérias por cargo, opção de organização via IA com consentimento e mesclagem de itens sem sobrescrever progresso. Testes: node edital_test.cjs e teste local de PDF em Chromium.

0.5.0: Sign in with ChatGPT oficial (dynamic registration, OAuth + PKCE, OIDC, escopos de uso do plano, refresh e revogação), credenciais DPAPI separadas da base no Windows. Sem API key. Modelos via catálogo da conta, respostas SSE sem store. Escolha de cargo, conhecimentos comuns/específicos, observações registradas, prévia editável e mesclagem não destrutiva. Não testado com identidade real. Documentação: https://developers.openai.com/siwc/token-sharing-open-source/sign-in.

0.6.0: visual de leitura da lei seca em cartões, parser local, prévia e nome opcional da lei, comentários autosalvos por artigo, blocos coloridos e atalhos de categoria, compatível com registros legados e fontes monitoradas. Testes JS do parser e validação visual/funcional com dados sintéticos.

0.7.0: importação HTTPS por fontes oficiais permitidas, apenas HTML, texto ou PDF de até 16 MB, validação de redirecionamento, seleção explícita de links de índices, extração local por ato e artigo, prévia editável, organização por lei e metadados de origem. Limpeza reversível apenas dos registros p=2 por lote, backup solicitado, sem apagar progresso ou treinos. Testes com fontes simuladas; a consulta real depende de acesso à fonte pública no dispositivo.

0.8.0: importação constitucional com texto compilado do Planalto e fallback explícito Câmara (CF e ADCT separados), correção de charset em HTML antigo, estrutura legislativa e revisão opcional de layout via Sign in with ChatGPT em lotes, com limites validados em linhas existentes. Testes unitários e interface com fontes/IA simuladas; autenticação e conexão real no Windows ainda dependem da máquina do usuário.

0.9.0: leitura por dispositivo com divisão não destrutiva do HTML sanitizado, chaves hierárquicas para incisos/parágrafos, notas e comentários independentes, retenção de comentários gerais e de dispositivos não localizados, impressão/exportação. Testes de estrutura e compatibilidade; sem migração destrutiva.

0.9.1: manifesto de release público com tag, tamanho e SHA-256 gerado no Actions, canal principal por URL oficial de asset fora da API REST, fallback API para compatibilidade, validação de redirecionamentos HTTPS e instalador, link manual. Sem tokens no aplicativo.

0.10.0: registros locais p=8 simulados, p=9 material teórico, p=10 tabelas de revisão e p=11 datas de provas. Sem migração destrutiva; legislação p=2 mantida, integração com lixeira e pesquisa, contagem de dias civis, validação de totais/IDs, percentuais ponderados e frequência de tópicos, editor rico distinto de Word, tabelas manuais/estrutura delimitada/IA opcional com consentimento. Exclusão da lixeira não apaga backups. Testes unitários e interface simulada.

0.10.1: ao sair da legislação em modo leitura, restaura os controles das novas áreas e esclarece o título da limpeza exclusiva de legislação.

0.10.2: identidade visual branca e laranja pêssego em todas as áreas, destaque em laranja de maior contraste, tema escuro com tons quentes, logo original recolorida em SVG/PNG/ICO e ícones Windows. Cores semânticas de acertos e erros mantidas; cores escolhidas pelo usuário em documentos preservadas. Testes de paleta, contraste de combinações principais e interface local.

0.10.3: fila de gravação em ui/save.js. Falhas não interrompem as gravações seguintes: nova tentativa automática (2 s a 30 s) com o estado mais recente, conferência no disco quando a resposta se perde, conflito 409 mantido sem sobrescrever e aviso fixo com exportação e recarga. Encerrar e atualizar exigem tudo gravado. Sem mudança no formato, no servidor nem na validação de revisão. Testes: node save_test.cjs e interface com base fictícia.

0.11.0: IA pelo Claude Code oficial instalado pela pessoa, no lugar do Sign in with ChatGPT (siwc*.go removidos). claude.go localiza o executável, consulta claude auth status e abre claude auth login em console próprio; assistant.go executa claude -p com o texto pela entrada padrão, sem ferramentas, personalizações ou histórico, em pasta vazia. O Lume não lê nem grava credenciais do Claude. Não modificar, embutir ou distribuir o Claude Code; não oferecer login próprio da conta Claude. Regras: https://code.claude.com/docs/en/legal-and-compliance. Testes com executável fictício; login real no Windows depende da pessoa. main.profile e main.port só mudam em compilações de teste.
