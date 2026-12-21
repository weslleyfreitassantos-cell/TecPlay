# Campanha de produto TecPlay

## Escopo e decisão

Base `5779605b3ab949f9adf153f5fa72b51140972450`, referência consultada `d43686fa415fdc90ff8e494e53dd7b3c598cf5f5`. Trabalho local sem commit. A impressão do candidato e os 150 resultados estão na [matriz única](TECPLAY_150_CHECKPOINT_LEDGER.md). A impressão identifica os arquivos definidos em `scripts/campaign-candidate-fingerprint.cjs`.

**HOLD** para liberação comercial. A auditoria de dependências mantém um crítico e três altos. A assinatura oficial e a homologação HTTPS seguem externas. Os resultados locais cobrem os cenários descritos e não certificam toda a operação comercial.

## Fontes e leitura do inventário

- [Índice estrutural final](evidence/campaign-inventory-final-20261220.json) contém 272 declarações de rota resolvidas estaticamente, 45 nomes distintos de tabelas, 55 funções de interface e oito arquivos Kotlin. Execute `node scripts/campaign-product-inventory.cjs` para consultar o índice. Para salvar, forneça um caminho novo como argumento.
- A extração reconhece literais e algumas constantes. Rotas construídas dinamicamente, aliases, middleware anônimo e funções de renderização indiretas exigem leitura do código. A autorização efetiva está no middleware e na consulta de cada rota.
- A fonte de persistência é `src/db.js`. Há criação de tabelas e alterações compatíveis na inicialização. O ambiente de teste usa SQLite descartável. O inventário não contém dados de clientes.
- O bundle é montado por `src/app-bundle.js`, a partir de `public/js/`. `src/server.js` registra os módulos em `src/routes/` e as funções em `src/features/`.

## Perfis e limites

| Perfil | Escopo e capacidades | Limite relevante |
|---|---|---|
| Super Admin | Administração global de clientes, licenças, personalização e acesso administrativo por organização | O contexto escolhido deve passar pela autorização da rota; a sessão não autoriza um dispositivo |
| Administrador da empresa | `TENANT_ADMIN` com papel `ADMIN`; usuários, subempresas e configuração quando autorizados | Árvore administrável e status da empresa são verificados no servidor |
| Editor | `TENANT_ADMIN` com papel `EDITOR`; conteúdo e playlists conforme permissões habilitadas | Acesso administrativo e publicação dependem dos middlewares específicos; permissões são por organização |
| Player | Identidade do dispositivo, manifesto, arquivos, heartbeat e eventos | Credencial e autorização do dispositivo são verificadas separadamente da sessão web |
| Público | Login, recuperação e resolução de marca/domínio quando disponível | Sem acesso aos dados de gestão |

As regras estão em `src/shared/access-control.js`, `src/shared/user-link-scope.js`, `src/device-auth.js` e nos middlewares de `src/server.js`. Os testes de isolamento e sessão existentes permanecem na matriz CL. O menu visível não é uma fronteira de segurança.

## Catálogo e ligações

Os estados abaixo indicam a evidência disponível. **Validado** cobre o cenário local citado. **Parcial** indica dependência externa ou cobertura incompleta.

| Função e estado | Tela, ação e API | Dados e resultado |
|---|---|---|
| Acesso e recuperação, validado localmente | Login e recuperação em `04-entrada-e-personalizacao.js`; `/api/auth/login`, `/api/auth/password-reset/*` | `users`, `password_reset_tokens`, sessões; entrega SMTP depende de configuração |
| Google, parcial | Login Google e retorno OAuth em `src/google-login.js` | `google_login_identities`; autenticação externa depende de credenciais e origem autorizada |
| Empresa e navegação, validado localmente | Diretório e seletor em `10-empresas-e-filtros.js`; `/api/admin/company-directory`, `/api/org/children` | `organizations`, `customers`, `memberships`; troca de contexto validada nos testes existentes |
| Usuários e acesso, validado localmente | Administração, `/api/admin/organizations/:orgId/users` e links de acesso | `users`, `memberships`, `access_links`; sessão revalidada após mudança de perfil |
| Licenças e distribuição, validado localmente | Licenças e distribuição em `11-distribuicao-licencas.js`; `/api/license-distribution` | `licenses`, histórico de auditoria e organização; ativação depende de licença disponível |
| Biblioteca, validado parcialmente | Biblioteca em `03-biblioteca.js`; `/api/org/media`, pastas e upload em partes | `media_assets`, `media_folders`, arquivos no volume; substituição agora rejeita MIME não permitido |
| Playlist e blocos, validado localmente | Editor em `05-editor-de-playlist.js` e `12-playlist-telas.js`; `/api/organizations/:orgId/playlists` | `playlists`, `playlist_items`, agrupamentos e recursos; alterações incrementam versão |
| Programação, validado localmente | Agenda do item no editor; `PUT .../items/:itemId/schedule` | `schedule_json` e versão da playlist; regras são enviadas no manifesto e aplicadas pelo Player |
| Layout e rodapé, validado parcialmente | Editor de áreas e rodapé em `08-modulos-diagramacao-e-rodape.js`; recursos e zonas da playlist | `techplay_module_resources`, `playlist_techplay_module_resources`, posição e fit; equivalência física depende do dispositivo |
| Notícias, clima, RSS e fontes, parcial | Seções de conteúdo; rotas de notícias, conteúdo externo e módulos | `news_items`, `external_content_sources`, recursos de módulo; fonte real e disponibilidade dependem do provedor |
| Módulos, parcial | Catálogo em `src/techplay-modules.js` e recursos em `src/features/modulos.js` para diagramação, YouTube, Instagram, TikTok, música, clima, voos, campeonatos e relógio | `techplay_module_resources` e `playlist_techplay_module_resources`; disponibilidade depende de configuração e do suporte do Player a cada tipo |
| Agrupamentos, validado parcialmente | Editor de playlist e operações de agrupamento em `src/features/playlists.js` | `playlist_groupings`, `playlist_grouping_items` e itens da playlist; validar ordem após salvar e reabrir |
| Google Drive, parcial | Fontes e pastas na biblioteca e editor; `/api/org/google-drive/*` | Fontes e instâncias por playlist; acesso remoto depende de configuração e disponibilidade |
| Telas e ativação, validado localmente | Telas e aparelhos; `/api/player/register`, `/api/studio/activate`, atribuição de playlist | `devices`, `activation_requests`, `terminals`, `terminal_playlist_assignments`; código de ativação tem uso controlado |
| Player e reprodução, validado parcialmente | `/api/player/manifest/:deviceUuid`, `/api/player/media/:deviceUuid/:assetId`, `/api/player/playback` | Manifesto, arquivos e `playback_events`; `MainActivity.kt`, `OfflineStore.kt`, `PlaybackEventQueue.kt`, `ItemSchedule.kt` |
| Relatórios, validado localmente | Relatórios por período e tela; `/api/studio/reports/playback` | Eventos de reprodução filtrados por organização; exportação CSV protege células interpretáveis como fórmula |
| Marca e domínio, validado parcialmente | Personalização, cores e domínio; `/api/studio/branding/*`, `/api/studio/domain/verify` | `white_label_profiles`, `organization_branding_settings`, `organization_domains`; DNS e HTTPS reais exigem infraestrutura autorizada |
| Builds Android, parcial | Instalação e builds; `/api/studio/android-builds` | `android_build_jobs`; worker compila localmente e exige assinatura oficial para release comercial |
| Ferramentas remotas e MCP, validado parcialmente | `15-ferramentas-remotas.js`, `/api/mcp`, rotas de comandos e polling | `remote_device_commands`, `remote_device_samples`, `remote_agent_tokens`, `mcp_campaign_versions`; capacidade depende de escopo e Player conectado |
| Auditoria e operação, validado localmente | Auditoria, painel e relatórios; `/api/admin/analytics`, `/api/studio/analytics` | `audit_logs`, licenças, telas e eventos; status online depende do heartbeat |

## Jornadas e falhas

1. **Entrada**. Usuário autenticado entra no painel e escolhe o contexto permitido. Sessão expirada solicita novo acesso. Recuperação depende de entrega de e-mail configurada.
2. **Empresa**. Super Admin cria cliente e distribui licenças. Administrador gerencia sua árvore e usuários autorizados. Empresa suspensa interrompe o acesso.
3. **Conteúdo**. Editor autorizado cria pasta, envia arquivo, confere miniatura e organiza a biblioteca. Arquivo de tipo recusado preserva o anterior. Cota e escopo são verificados no servidor.
4. **Playlist**. Seleciona mídia, ajusta ordem, duração, agenda e áreas, salva e reabre. A publicação depende de tela e licença válidas. Prévia é referência visual e não comprova reprodução física.
5. **Tela**. O Player registra dispositivo e apresenta código. Administrador autorizado associa licença e playlist. Revogação impede o uso autorizado do dispositivo anterior.
6. **Reprodução**. O Player consulta manifesto, armazena arquivos e reproduz conteúdo disponível. Eventos ficam na fila offline e sincronizam após recuperação. A evidência física anterior de HTTP 408/429/503 permanece em `evidence/player-*.jsonl`.
7. **Marca**. Administrador autorizado altera identidade e domínio da empresa. Prévia e dados persistidos devem ser conferidos após recarga. Domínio externo depende de verificação HTTPS protegida.
8. **Relatório**. Operador com permissão filtra período e tela, consulta eventos e exporta. Falhas de acesso e dados ausentes devem manter o escopo da empresa.
9. **Operação remota**. Administrador consulta diagnóstico e envia comandos permitidos a dispositivo autorizado. O retorno depende de conexão; tokens MCP podem ser revogados.

## Revisão de interface

Chrome headless local com SQLite em memória e contas fictícias. [Medições](evidence/campaign-extended-20261220/measurements.json) cobrem 18 combinações de perfil e tela em 375, 390 e 1366 px. As 54 renderizações tinham conteúdo, sem overflow horizontal do documento ou exceções observadas. O seletor de controles visíveis não encontrou campos sem rótulo nas telas medidas.

As [capturas da interface](evidence/campaign-extended-20261220/) cobrem personalização, cores, empresas, licenças, previsão e frames. Há também [capturas de jornadas](evidence/campaign-ui-20261220/). Os números medem renderização e estrutura. Contraste de todas as combinações, recortes internos, diálogos específicos e comparação física do Player continuam parcialmente validados.

O diálogo comum agora recebe foco ao abrir, contém a navegação por Tab, fecha com Escape e devolve foco ao acionador. O teste no Chrome verificou 375, 390 e 1366 px. Evidência em [diálogos](evidence/campaign-modal-20261220-final/).

## Correções confirmadas

| Prioridade | Causa e correção | Evidência |
|---|---|---|
| P0 | A verificação HTTPS de domínio usava `fetch` sem a proteção de resolução do produto. Agora usa `createSafeFetch`, limita o corpo e não segue redirecionamentos | `tests/domain-https-isolation.test.js`, `tests/safe-fetch.test.js` |
| P0 | A substituição de mídia aceitava MIME HTML e a rota podia servi-lo como HTML. Agora rejeita tipos não suportados antes de gravar e serve tipos legados desconhecidos como octet-stream | `tests/media-replacement-security.test.js` reproduziu HTTP 200 antes da correção e passou depois |
| P0 | A substituição sobrescrevia o arquivo antes de confirmar o banco. Uma falha de persistência alterava o conteúdo anterior. Agora cada versão usa arquivo próprio, a atualização e auditoria são transacionais, e a playlist recebe nova versão | `tests/media-replacement-security.test.js` usa falha SQLite induzida e verifica a preservação do arquivo |
| P0 | Uma troca de playlist podia expor manifesto vazio durante a transação. A leitura usa snapshot e revalida o dispositivo após aguardar a transação. A atualização externa do rodapé ocorre fora do snapshot | `tests/playlist-publication-concurrency.test.js` reproduziu o manifesto vazio e valida versões, conteúdo e revogação |
| P1 | O diálogo comum não gerenciava foco nem expunha semântica de diálogo. Corrigidos foco, teclado e retorno ao acionador | `tests/studio-ui-contract.test.js`, `scripts/campaign-ui-review.cjs --modal-only --run-id=novo` |

As regressões usam dados sintéticos. A correção de MIME cobre a lista permitida e a entrega de registros legados. A validação profunda de todos os contêineres de vídeo e áudio permanece uma frente separada.

## Comparação e oportunidades

| Fonte e observação | Problema e equivalente | Decisão |
|---|---|---|
| [SigX](https://www.sigx.com.br/) apresenta zonas, identidade do cliente, biblioteca compartilhada e relatório de impressões por campanha | O TecPlay já tem áreas, White Label, biblioteca e eventos. A equivalência entre impressão comercial e evento de reprodução exige definição de negócio | P1 estudar reconciliação de campanhas e eventos. Esforço médio, risco de contagem incorreta. Adiar métricas comerciais até definir a unidade |
| [Xibo](https://xibo.org.uk/docs) documenta CMS, agendamento e Player em telas autorizadas | O TecPlay possui esses fluxos. Guias de recuperação por estado ajudam o operador | P2 estudar ampliar o guia existente. Esforço baixo, risco baixo |
| [Yodeck](https://www.yodeck.com/features/) anuncia interatividade e ferramentas de criação | O TecPlay tem recursos e templates próprios. Não há evidência de necessidade local para geração externa | P2 adiar criação por IA. Depende de política de dados e contratação, com risco de envio externo |
| NeoNews | Não foi localizada fonte pública inequívoca para o produto citado. A busca não confirmou identidade e recursos | Desconhecido. Solicitar fonte autorizada quando disponível |

As páginas públicas foram consultadas em 20/12/2026. As descrições comerciais são declarações dos fornecedores. Nenhum código ou ativo foi reutilizado.

## Dependências e limites

[Auditoria atual](evidence/campaign-dependency-audit-20261220.json) registrou 10 pacotes afetados, incluindo `tar` crítico e `sqlite3`, `node-gyp` e `cacache` altos. A cadeia passa por `sqlite3@5.1.7`, `node-gyp@8.4.1`, `cacache@15.3.0` e `tar@6.2.1`. `connect-sqlite3@0.9.18` também depende de SQLite.

`npm audit fix --package-lock-only --ignore-scripts --omit=dev` foi executado em cópia isolada. O lockfile permaneceu igual. O auditor sugere SQLite 6, uma mudança major que exige homologação conjunta do módulo nativo e do armazenamento de sessões. Não foi aplicada atualização automática. O teste `scripts/qualify-sqlite-runtime.cjs` passou para login, sessão, resumo e upload sem carregar módulos de instalação. Isso reduz a superfície observada nesses caminhos e mantém o risco de instalação e build.

## Backlog e próxima ação

1. **P0** Homologar uma cadeia SQLite corrigida em instalação Windows e Linux, sessão persistente, backup e restore. A liberação permanece HOLD enquanto o gate CL-48 falhar.
2. **P0** Homologar assinatura oficial e HTTPS em ambiente autorizado. Exigem chave oficial e domínio/certificado disponíveis. O APK debug não comprova release comercial.
3. **P1** Completar controles negativos de mídia, especialmente contêineres de vídeo e áudio, e validar a concorrência de publicação em fixture isolada.
4. **P1** Completar revisão de contraste, diálogos específicos e recortes internos nas jornadas móveis. Ampliar as verificações de teclado por tela.
5. **P1** Validar fontes externas e reprodução física em hardware suportado. Ensaios prolongados e acesso a serviços exigem ambiente autorizado.

## Evidência e reprodução

- `node --test tests/media-replacement-security.test.js tests/domain-https-isolation.test.js tests/safe-fetch.test.js tests/upload-em-partes.test.js tests/studio-ui-contract.test.js` cobre as correções.
- `node scripts/campaign-ui-review.cjs --extended --run-id=novo` gera novas capturas em diretório exclusivo. `--modal-only --run-id=novo` verifica teclado.
- `npm test` concluiu com 499 aprovados, 1 ignorado e 0 falhas. `npm run i18n:check` verificou 1.473 rótulos sem tradução ausente. Os testes Android e o APK debug têm evidência histórica em [qualification-cycle-20261220.md](evidence/qualification-cycle-20261220.md). O código Android permaneceu inalterado neste ciclo.
- Uma medição local com 50 consultas simultâneas ao manifesto da mesma tela sintética registrou 0 falhas, p50 de 312 ms e p95 de 413 ms. A amostra não estabelece capacidade ou SLA para uma frota.
- Os 150 itens permanecem individualizados na matriz. A concorrência de publicação foi validada no cenário local e CX-25 passou. Os novos resultados de interface têm cobertura parcial. CX 29 PASS, 4 BLOCKED, 17 DEFERRED. CL 27 PASS, 1 FAIL, 4 BLOCKED, 18 DEFERRED. GM 19 PASS, 1 BLOCKED, 30 DEFERRED.
