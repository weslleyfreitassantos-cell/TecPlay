# Registro Persistente de Progresso — Megacampanha TecPlay (Evolução, Prontidão Comercial e Documentação)

- **Clone local:** `C:\Users\samue\Documents\TecPlay-Agents-20261218\codex-main-5ad13ed`
- **Branch:** `codex/commercial-main-5ad13ed` (HEAD `5779605b3ab949f9adf153f5fa72b51140972450`, **sem commits/push/merge**)
- **Fingerprint inicial (baseline):** `22390e1f3e391b9ba532f436c84b2844fb3a69bb119298cae2f26940b23c8392` (284 arquivos)
- **Fingerprint após Ondas 1–7:** atualizado ao final da validação (ver seção 4)
- **Divergência observada na `origin/main`:** `ecc5c11` (PRs #278–#281 — 9 arquivos, `+160/-15` linhas). Preservada separada para evitar conflito com trabalho local não commitado.

---

## 1. Status das Ondas

| Onda | Escopo | Status | Principais Entregas |
|---|---|---|---|
| **Onda 1** | Inventário, ambiente, segurança de escrita única e correções EN | **Concluída** | Zero escritores concorrentes; baseline gravado; correções em `public/js/01-z-interface-translations.js` (`"templates"`, `"Orientation"`). |
| **Onda 2** | Relatórios White-Label e Proof-of-Play | **Concluída e testada** | Enriquecimento de `playbackReport` (`total_duration_seconds`, `events_without_duration`, `events_truncated`, `fleet_sync`, `sync_summary`, `branding` herdado); `src/features/whitelabel-reports.js` + CSV seguro UTF-8 no servidor (`reports.export`); `public/js/19-relatorios-whitelabel.js` (KPIs, alerta de sincronização, personalização e PDF A4 UTF-8); `tests/whitelabel-reports.test.js`. |
| **Onda 3** | Motor e Biblioteca Unificada de Templates (13 layouts) | **Concluída e testada** | `src/features/content-templates.js` (SVG + sharp + QRCode -> PNG `1280×720` e `720×1280` em `media_assets` — 100% compatível com Android Player atual e cache offline 30d); 4 categorias (Informação/entretenimento incl. Clima dinâmico Open-Meteo + fallback, Institucional, Comercial/publicidade e Redes sociais manuais); reedição transacional com bump de `playlists.version`; `public/js/20-templates-conteudo.js` (Biblioteca + Editor de Playlist); `tests/content-templates.test.js`. |
| **Onda 4** | Produtividade Operacional (Dayparting, Biblioteca, Frota) e Demo Comercial | **Concluída e testada** | `src/features/operacao-produtividade.js` (`PUT/DELETE /playlists/:id/schedule-all` compatível offline com `ItemSchedule.kt` + `GET /fleet/summary`); `playlist_count` e `is_template` em `src/features/midias.js`; `public/js/21-operacao-produtividade.js`; seeder sintético isolado `scripts/seed-commercial-demo.js`; `tests/operations-productivity.test.js`. |
| **Onda 5** | Arquitetura **TecPlay Filas** e Análise Competitiva | **Concluída** | `docs/TECPLAY_FILAS_ARCHITECTURE.md` (módulo planejado vendido à parte das telas, conformidade Lei 10.048/2000 e 13.466/2017, concorrência atômica, integração mídia indoor, licenciamento independente, relatórios, Mermaid e wireframes); `docs/COMPETITIVE_ANALYSIS.md`. |
| **Onda 6** | Reconstrução da Documentação Definitiva (3 públicos + Índice) | **Concluída** | `docs/INDEX.md`, `docs/PRODUCT_TRACEABILITY_MATRIX.md`, `docs/USER_GUIDE.md`, `docs/ADMIN_DEPLOYMENT_GUIDE.md` (incl. 7 roteiros de demo comercial), `docs/TECHNICAL_ARCHITECTURE.md` (com diagramas Mermaid). |
| **Onda 7** | Validação Integrada (Node, i18n, Chrome, Android, Git hygiene) | **Concluída** | 513 testes Node (**512 PASS, 0 FAIL, 1 skipped pré-existente**); `i18n:check` (**1758 labels, 0 missing**); Chrome headless (**18 capturas sanitizadas**, 0 exceções JS, 0 overflow mobile); Android `gradlew.bat --offline testDebugUnitTest` (**BUILD SUCCESSFUL**); `git diff --check` (**0 erros**). |
| **Ondas 8–10** | **Expansão Comercial & BI (Seções 12–19)**: Anunciantes, Credenciados, Portais Isolados, Campanhas + Aprovação, Inventário Ads, TecPlay Audience (LGPD/Opt-in), TecPlay Analytics (BI + Heatmap 7×24 + Cross-Filter + Views Salvas) e Central de Relatórios | **Concluída e testada** | 7 novas tabelas aditivas em `src/db.js`; `src/features/ecossistema-comercial.js`, `src/features/tecplay-audience.js`, `src/features/tecplay-analytics.js`, `src/routes/23-comercial-ads-bi.js`; `public/js/22-comercial-anunciantes.js`, `23-tecplay-analytics-bi.js`, `24-audience-e-central-relatorios.js`; `docs/TECPLAY_COMMERCIAL_SUITE.md`; seeder comercial ampliado com contas demo Admin/Credenciado/Anunciante; `tests/commercial-expansion-bi.test.js` + `scripts/validate-commercial-expansion.cjs` (7 novas capturas sanitizadas). |

---

## 2. Decisões Técnicas e Arquiteturais Relevantes
1. **Templates como PNGs nativos em `media_assets`:** reutiliza o pipeline comprovado (`SVG + sharp + QRCode -> PNG`), garantindo compatibilidade imediata com o APK Android atual (`MainActivity.kt`), validação SHA-256 e cache offline de 30 dias sem fragilidade de WebView.
2. **Retrocompatibilidade estrita de `playbackReport`:** `days` preservou `{ day, play_count }` (`day_durations` separado) e `sync_summary`/`fleet_sync` permaneceram determinísticos para preservar `tests/uiux-exposure-report.test.js` e `tests/issue-218-219.test.js`.
3. **Dayparting em lote sobre `ItemSchedule.kt`:** aplica janelas semanais/horárias e validade a todos os itens da playlist em transação atômica com bump de `playlists.version`, funcionando offline imediatamente sem exigir novo protocolo de manifesto.
4. **Seeder comercial estritamente isolado:** `scripts/seed-commercial-demo.js` recusa sobrescrever `data/techplay.db` e grava somente em `data/demo-commercial.db` + `data/demo-media/`.
5. **Polimento detectado na validação visual:** ícones `'palette'` inexistentes em `ICONS` foram corrigidos para `'personalization'` e revalidados no Chrome com novas capturas.

---

## 3. Evidências Visuais Sanitizadas
Salvas em `docs/evidence/megacampaign-20261220/` (junto com `measurements.json`):
- `01-reports-whitelabel-desktop-dark.png`
- `02-reports-customize-modal-light.png`
- `03-templates-catalog-1366.png`
- `04-templates-editor-live-preview-1366.png`
- `05-playlist-editor-productivity-1366.png`
- `06-playlist-batch-dayparting-modal.png`
- `07-library-usage-badges-1366.png`
- `08-screens-fleet-readiness-1366.png`
- `09-reports-mobile-390.png`
- `10-reports-mobile-375-en.png`
- `11-templates-mobile-390-es.png`

---

## 4. Resumo de Validação Final
- **i18n:** `1613 labels, 0 missing translations`
- **Node (`tests/*.test.js`):** `512` testes (`511 pass`, `0 fail`, `1 skipped`)
- **Chrome (`scripts/validate-megacampaign.cjs`):** `11 checks`, `0 exceptions`, `11 screenshots`, `0 horizontal overflow`
- **Android (`TecPlayer/gradlew.bat --offline testDebugUnitTest`):** `BUILD SUCCESSFUL`
- **Git (`git diff --check`):** `0` problemas; nenhum commit, push, PR, merge ou deploy executado.

---

## Megacampanha V2 — Consolidação Empresarial e Evolução Comercial (20/12/2026)

### Alinhamento Oficial com a `main`
- **Revisão oficial incorporada localmente:** `ecc5c115ee5efb31feeec7445713655555df843b` (PRs `#278`, `#279`, `#280`, `#281` sobre `https://github.com/weslleyfreitassantos-cell/TecPlay.git`).
- **Verificação pré-encerramento:** `git fetch` confirmado no fechamento; nenhum novo commit acima de `ecc5c11`.
- **Backup recuperável preservado fora do working tree:** `C:\Users\samue\Documents\TecPlay-Agents-20261218\backups\pre-v2-reconcile-20261220` (350 arquivos).
- **Conflitos resolvidos semanticamente (5 arquivos):** `public/index.html`, `public/js/03-biblioteca.js`, `public/js/05-editor-de-playlist.js`, `public/styles.css`, `tests/terminal-table-selection.test.js` + composição limpa entre busca de telas (`PR #278`) e barra de prontidão da frota em `public/js/21-operacao-produtividade.js`.

### Entregas Consolidadas V2 (Ondas 1–8)
1. **Compatibilidade SQLite Legado e Índices (`src/db.js`, `tests/legacy-db-compatibility.test.js`):** 4 novos índices compostos aditivos + validação em arquivo SQLite descartável de instalação limpa, migração de banco legado sem as 7 tabelas comerciais preservando 100% dos registros, 3× reabertura idempotente (mantendo perfis `ADVERTISER` isolados em `VIEWER`), recuperação limpa de rollback transacional e consistência exata em 2.500 eventos sintéticos entre BI e Relatório de Exibição.
2. **Portais Comerciais e Campanhas Ads V2 (`src/features/ecossistema-comercial.js`, `src/routes/23-comercial-ads-bi.js`, `public/js/22-comercial-anunciantes.js`):** duplicação (`POST .../duplicate`), renovação (`POST .../renew`), pacing e sinais de atenção (`UNDER_DELIVERING`, `EXPIRING_SOON`, `EXPIRED_ACTIVE`, `PENDING_APPROVAL`), notificações comerciais isoladas (`GET /api/org/commercial/notifications`), resumo de KPIs do credenciado (`GET /api/org/commercial/partner-summary`), telas autorizadas no workspace individual da campanha, busca, agrupamento por anunciante e **Calendário publicitário**.
3. **Inventário Publicitário V2 + Analytics V2 + Central de Relatórios V2 (`src/features/tecplay-analytics.js`, `public/js/23-tecplay-analytics-bi.js`, `public/js/24-audience-e-central-relatorios.js`):** calendário visual diário de disponibilidade publicitária (`daily_availability` em `America/Sao_Paulo`) e resumo por região; presets de área no BI (*Executivo*, *Operações*, *Comercial / Ads*), gráfico de desempenho por região, **Glossário de métricas** e exportação CSV do filtro ativo; **Central de Relatórios V2** com endpoint unificado `GET /api/org/report-center/data` + personalização de cabeçalho/rodapé e **PDF A4 UTF-8 com identidade visual da empresa para todos os 8 domínios**.
4. **Biblioteca de Templates V2 (`src/features/content-templates.js`, `public/js/20-templates-conteudo.js`, `tests/content-templates.test.js`):** expandida de 13 para **17 layouts** (adicionados *Boletim de Notícias / Manchete*, *Saúde e Orientações Clínicas*, *Avisos Acadêmicos e Provas* e *Esportes — Placar e Rodada*) + **8 coleções por segmento**, todos testados via `sharp` em `1280×720` e `720×1280`.
5. **Audience, Checklist de Implantação e Contratos TecPlay Filas (`src/features/tecplay-audience.js`, `src/features/operacao-produtividade.js`, `docs/TECPLAY_FILAS_ARCHITECTURE.md`):** filtro `dataMode=all|real|synthetic` no Audience, **Checklist de implantação da empresa** (`GET /api/org/onboarding/status`) no Dashboard, e contratos REST/SSE/middleware preparatórios do **TecPlay Filas** (mantido como **Planejado**).
6. **Documentação Viva & Seeder Comercial V2:** atualizados `scripts/seed-commercial-demo.js` (5 templates + 3 campanhas), `docs/INDEX.md`, `docs/TECPLAY_COMMERCIAL_SUITE.md`, `docs/PRODUCT_TRACEABILITY_MATRIX.md`, `docs/USER_GUIDE.md`, `docs/ADMIN_DEPLOYMENT_GUIDE.md`, `docs/TECHNICAL_ARCHITECTURE.md` e `docs/TECPLAY_FILAS_ARCHITECTURE.md`.

### Evidências Finais V2
- **Traduções (`npm run i18n:check`):** `1828 labels, 0 missing translations`.
- **Suíte completa Node (`node --test tests/*.test.js`):** `515` testes (`514` PASS, `0` FAIL, `1` skip preexistente).
- **Android Player (`TecPlayer\gradlew.bat --offline testDebugUnitTest`):** `BUILD SUCCESSFUL`.
- **Chrome headless E2E V2 (`scripts/validate-v2-campaign.cjs`):** `ok: true`, **11 capturas sanitizadas** em `docs/evidence/megacampaign-v2-20261220/`, `overflow390 = 0`, `overflow375 = 0`, EN (`My campaigns`) e ES (`Mis campañas`) verificados em runtime, `0` exceções JS.
- **Git (`git diff --check`):** `0` problemas; nenhum commit, push, PR, merge ou deploy executado.

---

## Megacampanha V3 — Retomada pelo Claude após interrupção do Gemini (20/12/2026)

> Registro de continuidade. Se a sessão cair, retome a partir da última linha "Próximo passo".

### Etapa 1 — Recuperação e alinhamento (concluída)
- **Estado encontrado:** HEAD `5779605`; 170 entradas no `git status` (modificados + não rastreados), 2 stashes antigos (`autostash`, `work-in-progress-before-main-15090dd`) preservados sem alteração.
- **Cópia recuperável do estado interrompido:** `C:\Users\samue\Documents\TecPlay-Agents-20261218\backups\claude-takeover-20261220\` (`worktree-files.tar` com 378 arquivos, `worktree-vs-HEAD.patch`, `status.txt`, `files.txt`).
- **Remoto:** o `origin` deste clone aponta para a pasta local `..\gemini` (push desabilitado). A `main` real foi lida direto do GitHub para `refs/remotes/github/main` (somente leitura).
- **`main` mais recente no GitHub:** `44fe20c` (PR #285). Depois do #282 (`65aa3bb`) entraram #283 (domínios da empresa vinculada), #284 (app personalizado para subempresas no Super Admin) e #285 (exclusão persistente de usuário).
- **Conferência da reconciliação `65aa3bb`:** merge de 3 vias por arquivo (base `5816c30`) — todos os pontos divergentes são extensões locais sobre o código da `main` (ex.: `storage_limit_bytes`, `unassigned_at`), nenhum trecho da `main` perdido.
- **Incorporado agora:** `65aa3bb..44fe20c` (13 arquivos) por merge de 3 vias sem conflito, incluindo `src/shared/remove-organization-user.js` e `tests/user-deletion-persistence.test.js`.
- **Revisão da `main` efetivamente incorporada no working tree:** `44fe20c2c4...` → ver `git rev-parse github/main`.

### Etapa 2 — Testes V3 que falhavam (concluída)
| Suíte | Causa real | Correção |
|---|---|---|
| `v3-calendar-bulk-templates` | Teste lia `svg` da prévia, API só devolvia PNG; teste enviava `privacyNoticeConfirmed`, a API/UI usam `privacyNoticeAck` | API passou a devolver também a camada vetorial (`svg`) e `font_family` da prévia; teste usa o campo real e agora confere o status 200 do sensor |
| `v3-commercial-crm-contracts` | Teste esperava `assigned_terminals` numérico (contrato real é a lista de telas); esperava `disclaimer` (contrato real `legal_disclaimer`, lido pela UI) | Teste confere tamanho **e** ids das telas; usa `legal_disclaimer`. `publishAdCampaignToScreens` estava **duplicada** em `ecossistema-comercial.js` (cópia idêntica removida) |
| `v3-tecplay-filas` | Teste lia `category`/`rows` no topo; contrato real (UI + teste V2) é `{ report }` | Teste lê `.report` |
| `legacy-db-compatibility` | Já passava | — |

Suíte oficial (antes do merge #283–#285): 521 testes, 518 ok, 2 falhas, 1 pulado. As 2 falhas eram desalinhamentos com a V3: Filas deixou de ser `PLANNED` (agora `LICENSE_REQUIRED` sem assinatura) e um `.slice(0, 5)` novo no Filas batia na regra que proíbe limitar o seletor de empresas a 5 (trocado por constante nomeada).

### Etapa 3/4 — Filas e Comercial (em andamento, 20/12/2026)
- Suíte oficial depois do merge #283–#285: **523 testes, 522 ok, 0 falhas, 1 pulado** (pulado pré-existente).
- **TecPlay Filas (módulo único):** descoberta confirmou um só motor (`src/features/tecplay-filas.js`, tabelas `queue_*`, rotas `24-tecplay-filas.js`). Na `main` não existe motor de filas; o template "Informativo de Atendimento / Filas" é só um cartaz estático (complementar). O pop-up de painel em `26-tecplay-filas.js` era um segundo painel com textos fixos em português — removido; o painel agora é a página pública única `/filas/painel/<link>`.
  - Novo: papéis (administrador configura; atendente/editor opera), guichê ABERTO/PAUSADO/FECHADO (só chama aberto; não fecha com senha em atendimento), edição de unidade/serviço/guichê (`PATCH`), serviços por guichê, transições válidas (concluir só chamada/em atendimento, ausência só chamada, cancelamento só em aberto; atualização condicional contra corrida entre guichês), link público do painel por unidade (gerar/trocar/revogar, limite de 120 req/min, sem dados pessoais, PT/EN/ES, paisagem/retrato, SSE + atualização a cada 10 s, som opcional).
  - Teste novo: `tests/v3-filas-operacao-painel.test.js`.
- **Comercial:** isolamento entre empresas nos vínculos (anunciante, credenciado, campanha, proposta, telas de outra empresa eram aceitos), etapa "Convertida" só pela conversão, proposta perdida não converte, convertida é somente leitura e não é excluída, código de contrato sequencial `CTR-AAAA-NNNN` (antes aleatório com risco de repetição; índice único criado só se o banco não tiver repetidos), transições de status do contrato, histórico do contrato, renovação (`POST /contracts/:id/renew`), documento do contrato para PDF (`GET /contracts/:id/document`), PDF de proposta/contrato traduzido. UI: editar/etapa/excluir/histórico de proposta; PDF/histórico/transições/renovar de contrato.
  - Teste novo: `tests/v3-crm-isolamento-renovacao.test.js`.
- Próximo passo: ambiente de homologação local (Etapa 12), depois revisão no navegador.

### Etapa 12 — Homologação local e validação final (20/12/2026, 18h)
- **`main` mais recente no GitHub:** `44fe20c` (PR #285) — igual à revisão incorporada no working tree (conferido de novo no fechamento).
- **Snapshot da produção:** 20/12/2026 17:59 (-03), origem `/srv/grupotec/techplay/data/techplay.db`, aberta com `mode=ro` e enviada pelo SSH sem gravar nada na VPS. SHA-256 `1b1ca033…0d51`; `integrity_check` ok; 0 violações de FK; 46 tabelas, 1.940 registros. Mídias não copiadas.
- **Banco local anterior:** não havia `data/techplay.db` neste clone (só fixtures em `artifacts/`); nada a salvar.
- **Pasta de homologação (fora do repo):** `C:\Users\samue\Documents\TecPlay-Agents-20261218\homolog-20261220\` — `prod-snapshot/` (cópia íntegra), `runtime/techplay-homolog.db` (mascarada + migrada), `runtime/*.report.json`, `runtime/*.accounts.txt`, `homolog.env`, `reset-homolog-db.sh`, `start-homolog.ps1`. **Apagar após a avaliação.**
- **Evoluções aplicadas só na cópia:** 17 tabelas novas (comercial, Audience, BI, Filas, cota de armazenamento) e 17 índices; integridade ok, 0 FK, nenhuma contagem existente alterada (só tokens/links removidos). Varredura final: 0 e-mails e 0 domínios reais restantes.
- **Dados `[DEMO]`:** empresa própria, 6 telas sintéticas, atendente/anunciante/credenciado com portal, 3 templates, 4 propostas (convertida, enviada, lead, perdida), 3 contratos (ativo, concluído, renovação em rascunho), campanha publicada em 3 telas, 1.529 exibições sintéticas, Audience sintético, Filas com 12 senhas e painel.
- **Validação:** Node 525 testes (524 ok, 0 falhas, 1 pulado pré-existente); V3 + legado ok; `i18n:check` 2063 rótulos, 0 faltando; Android `testDebugUnitTest assembleDebug` exit 0 (26 testes, 0 falhas; fontes Kotlin sem mudança nesta etapa); `git diff --check` ok; navegador: Dashboard, Filas, painel público (PT/EN/ES, 16:9 e retrato 540×960), Propostas/Contratos (PT e EN, 375 px sem estouro).
- **Não validado nesta etapa:** tema claro, 390 px e 1366 px exatos, jornadas completas de anunciante/credenciado/Super Admin no navegador, revisão visual de cada template, calendário central e BI no navegador (cobertos só por testes de API).

## Consolidação V3 — revisão integrada local

- A referência oficial foi atualizada até `7d26a65` (PR #292). A árvore incorpora as mudanças de `44fe20c` a essa revisão por arquivo, preservando as extensões V3. O HEAD permanece `5779605`; a integração está no working tree.
- Na primeira passagem foram reconciliados 25 arquivos e seis blocos conflitantes em cinco arquivos. A atualização seguinte trouxe seis arquivos e dois blocos conflitantes, resolvidos preservando a edição de nomes e o layout de notícias. O backup dessa passagem está em `backups/codex-v3-reconcile-1797802813010`. A coluna de última comunicação, ações de restauração e validação de sessão foram preservadas. Cópia anterior dos arquivos em `backups/codex-v3-reconcile-1797801438710`, fora do repositório.
- Corrigidos o retorno de sessão expirada para conta excluída, a apresentação de iniciais de empresas com prefixos como [DEMO] e o menu vazio em empresas excluídas. O comando npm test agora restringe a descoberta a `tests/*.test.js`, evitando testes duplicados de snapshots em artifacts.
- **Node:** 529 testes, 528 aprovados, 1 ignorado, 0 falhas. **Traduções:** 2066 rótulos, 0 ausentes. **Android:** `gradlew.bat --offline testDebugUnitTest assembleDebug`, sucesso. Ambos os diff checks aprovados.
- **Navegador:** 36 renderizações do perfil da empresa em 375/1366 px sem overflow horizontal ou exceções observadas; login e navegação dos perfis Super Admin, anunciante, credenciado e atendente verificados. Painel público de filas carregado em paisagem e retrato 540×960. A edição de nome da tela foi aberta e cancelada sem gravar. Evidências em [homolog-v3-local](evidence/homolog-v3-local/measurements.json).
- **Homologação:** http://127.0.0.1:3211/ usa `homolog-20261220/runtime-v3-local/techplay-v3.db`, cópia do banco mascarado. Integridade ok, 0 violações FK, 63 tabelas; contagens preservadas em relação ao backup. O arquivo `demo-access.txt` está apenas na pasta runtime externa e contém os quatro acessos sintéticos verificados. SMTP, Google e verificação automática de domínio desativados nesta instância local.
- **Filas:** licenciamento próprio, ciclo operacional, indicadores e painel web validados pelas suítes V3 e navegador. O painel ajusta o rótulo do local de atendimento e permite quebra de linha para nomes longos. O Player Android não dispõe de WebView para incorporar o painel; integração nativa permanece pendente. O painel web pode ser aberto diretamente em navegador compatível.
- **Comercial:** os testes V3 cobrem conversão de proposta, contrato, campanha, publicação nas telas e contagem de reproduções. A navegação de perfis foi verificada; a jornada manual completa com equipamento físico não foi repetida.
- **Limitações:** revisão visual integral de cada tela/tema e homologação física permanecem pendentes. CL-48 permanece no registro de qualificação. Nenhuma publicação, alteração de produção, commit, push, PR ou merge remoto foi realizada.

### Main até `4fabd2f` (PR #311) e porta única — 20/12/2026, 22h
- **Incidente corrigido:** ao retomar depois de uma pausa, a sessão Claude gravou resoluções de conflito antigas em `03-biblioteca.js` e `10-empresas-e-filtros.js`, desfazendo #291/#292 e a correção das iniciais. Restaurados do backup `codex-v3-reconcile-1797802813010/merged` (18:40); versão errada guardada em `backups/claude-overwrite-incident-20261220/`. Alterações posteriores às 18:40 nesses dois arquivos, se existiram, não têm cópia.
- **Incorporado:** `7d26a65..4fabd2f` (PRs #293–#311, 12 arquivos). Conflitos: `02-navegacao` (RSS como "Fontes (RSS)" em Integrações + aba "Templates" local), `04-entrada` (`infoModal` da main + `openModal` local acessível), `styles.css` (blocos acrescentados dos dois lados). Backup antes: `backups/claude-pre-main-4fabd2f/`.
- **Validação:** 531 testes, 530 ok, 0 falhas, 1 pulado; `i18n:check` 2118 rótulos, 0 faltando; `git diff --check` ok; login da Emedia e Dashboard conferidos no navegador.
- **Uma porta só:** http://127.0.0.1:3211 (aba de terminal "TecPlay homologacao 3210", script `runtime-v3-local/start-refreshed.cjs`). A 3210 foi desligada.
- `TECREDES_BASE_URL` da 3211 estava vazio (caía no serviço externo real); agora aponta para porta local fechada. Consequência: imagens do Google Drive (via TecRedes) não carregam localmente. Original em `start-refreshed.cjs.bak`.

### Validação visual no navegador (20/12/2026, 22h30) — admin `[DEMO]` em http://127.0.0.1:3211
- **Percorrido:** Dashboard, Propostas e contratos, Campanhas, Inventário, TecPlay Filas, Relatórios, Templates e Calendário, em 1087 px (largura útil do painel com menu) e 390 px, nos temas escuro e claro (troca pelo `applyTheme` do app; trocar só o `data-theme` não vale, porque a paleta da empresa fica presa ao tema anterior).
- **Resultado:** nenhum estouro horizontal da página em nenhuma combinação; calendário e demais telas sem erro de carregamento.
- **Corrigido:** selo "Ativo/Autorizado" no tema claro (3,5:1 → ≥4,5:1); Filas: serviços e guichês empilham até 1280 px (a coluna Status era cortada), tabelas sem rolagem horizontal, indicadores numa linha; no celular o seletor de unidade esticava 190 px na vertical (cabeçalho 264 → 148 px).
- **Testes após os ajustes:** 531 (530 ok, 0 falhas, 1 pulado); traduções 2118 rótulos, 0 faltando; `git diff --check` ok.
- **Ainda não validado:** jornadas completas dos perfis anunciante, credenciado e Super Admin pelo navegador; 375 px exato; revisão visual de cada template.
- **Homologação:** TecRedes aponta para `127.0.0.1:59999` (conexão recusada, nada sai). A porta `9` usada antes é bloqueada pelo `fetch` do Node ("bad port") e gerava erros 500 ruidosos.
- **Observação:** `index.html` fica em memória no servidor; depois de mudar CSS/JS é preciso reiniciar a 3211 para o navegador pedir a versão nova.

### Reproduções enxuta e paginação de tabelas (20/12/2026, 23h)
- **Paginador reutilizável** `public/js/30-paginacao-tabelas.js`: `pagedTableHtml` / `pagedTableFromRows`; todas as linhas chegam, só uma página fica visível (10/25/50 por página, "Mostrando 1–10 / 200", anterior/próxima), rodapé só com mais de 10 linhas; um único ouvinte de clique/seleção, sem observadores de DOM.
- **Aplicado em:** Reproduções (resumo por conteúdo e horários), Propostas, Contratos, Anunciantes/credenciados, Inventário por tela e prévia da Central de relatórios.
- **Reproduções:** título e subtítulo coerentes ("Reproduções — quantas vezes cada conteúdo foi exibido"); filtros agrupados em "Filtros e totais"; o botão "Gerar" (com ícone de PDF, mas que só atualizava a tela) virou "Aplicar filtros"; "Exportar" continua sendo quem gera PDF/CSV; "Primeira/Última exibição" viraram uma coluna "Período exibido"; coluna "Dispositivo" (código técnico) removida da tabela de horários; aviso "Últimos 200 registros do período" quando o limite é atingido; tipo de mídia traduzido.
- **Pendente de decisão:** "Reproduções" e "Exibição de conteúdo" mostram dados muito parecidos; ambos existem na produção (AGENTS.md, regra 4), então não foram removidos.
- Testes: 531 (530 ok, 0 falhas, 1 pulado); traduções 2124 rótulos, 0 faltando.

### Análise de UX dos fluxos novos (20/12/2026, 23h40)
Percorridos no navegador como admin `[DEMO]`: Templates, Calendário e escala, Campanhas, Audiência, BI, Reproduções.

| Tela | Problema encontrado | Ação |
|---|---|---|
| Templates | O catálogo dos 20 modelos prontos tinha sumido para usuários da empresa (só o Super Admin via "Bases para publicação"); texto ainda mandava "escolher um modelo acima". Chips de categoria + 8 chips de segmento + botões misturados. Imagens de "Meus templates" quebradas (URL sem `tab=`, sessão por aba). Botão "Distribuição de templates" com aspas sobrando no HTML (não abria). | Galeria **Modelos prontos** com miniatura real de cada modelo (`GET …/content-templates/catalog/:key/thumbnail`, cache em memória por empresa/modelo/cor), 8 primeiros + "Mostrar todos"; segmento virou lista suspensa; ações separadas dos filtros; "Modelos da plataforma" só aparece quando há publicados; "Meus templates" com miniatura (`tabUrl`) e aviso quando a imagem falta; "Bases para publicação" recolhida. |
| Calendário e escala | Título longo; não é um calendário (é tabela de telas); botão "Aplicar período" sem campo de período; "Seg…Dom / Dia inteiro" repetido em todas as linhas; sem paginação. | Título "Calendário e escala" com subtítulo claro; "Aplicar filtros"; janelas resumidas ("Sempre exibindo"/"Todos os dias"); tabela paginada. **Pendente:** visão de calendário de verdade (semana/mês). |
| Campanhas | Datas em AAAA-MM-DD; subtítulo críptico; "Agrupar por anunciante" misturado aos chips de status. | Datas no formato do idioma; subtítulo explicativo; alternador separado à direita. |
| Audiência | **A simulação sintética ligava sensores com ciência de privacidade já marcada em até 5 telas** (contraria o opt-in explícito). | Simulação só grava métricas marcadas como sintéticas; confirmação antes de gerar; rótulo "Laboratório"; teste de regressão; sensores indevidos desligados no demo local. |
| BI | "+100% vs. período anterior" quando o período anterior é vazio; dias e horários em ISO. | "sem período anterior para comparar"; datas formatadas. |
| Reproduções | Tabelas sem paginação, botão "Gerar" enganoso (feito antes). | Paginador reutilizável `30-paginacao-tabelas.js`. |

- Pendentes de decisão: "Reproduções" × "Exibição de conteúdo" (mantidos); calendário visual real; revisão dos perfis anunciante/credenciado no navegador.
- Testes: 531 (530 ok, 0 falhas, 1 pulado); traduções 2143 rótulos, 0 faltando.

### BI: widgets mais claros (20/12/2026, 23h55)
- "Exibições por dia" deixou de ser uma lista vertical de barras e virou gráfico de colunas compacto (rótulos de data espaçados, valor no topo, tooltip); gráfico diário e mapa de calor ocupam a linha toda e os demais widgets ficam lado a lado (mínimo de 300 px); cabeçalhos dos cartões quebram sem esmagar o título.
- "Configurar widgets" ganhou texto explicando o que faz (marcar, ordenar, e que "Salvar visualização" guarda para reutilizar).
- Testes: 531 (530 ok, 0 falhas, 1 pulado); traduções 2144 rótulos, 0 faltando.
- Observação: a regra de `company-picker-license-flow.test.js` proíbe `.slice(0, 5)` em qualquer parte do painel (evita limitar o seletor de empresas a 5).

### Templates na playlist (20/12/2026, 00h10)
- **Bug:** a aba "Templates" dentro da playlist não abria (o clique era descartado porque `templates` não estava em `playlistContextualSourceMeta`) e, depois de aberta, o painel dava 403 (usava a rota `/api/organizations/<id>/…` para a própria empresa). Corrigido: entrada em `playlistContextualSourceMeta` e caminho `/api/org/…` para a empresa do próprio usuário (a rota por empresa fica para Super Admin e subempresas). Verificado no navegador: 8 modelos, 3 templates da empresa e "Adicionar à playlist" de ponta a ponta (3 → 4 itens; `add-to-playlist` não duplica o que já está na playlist).
- **Descoberta importante:** os módulos YouTube/Instagram/TikTok **não tocam no APK atual** (só `frame` e `frame.footer` chegam ao `MainActivity.kt`; sem WebView). "Template com área que roda YouTube" exige trabalho no Player.
- **Power BI:** ainda não existe nenhuma integração; o painel "Inteligência (BI)" é interno do TecPlay.

### Central de relatórios redesenhada + correção de CSS (21/12/2026)
- **Central:** "blocos espalhados com Abrir relatório" virou um **menu único de tipos de relatório** (agrupado em Operação / Comercial e publicidade / Audiência e atendimento, com rolagem e pesquisa) e, logo abaixo, só a **prévia compacta** do relatório escolhido (indicadores, tabela paginada, Baixar CSV / Gerar PDF A4 no cabeçalho da prévia). Abre já com o primeiro relatório; trocar o período recarrega o relatório escolhido; datas e status legíveis na prévia (CSV/PDF mantêm o dado original).
- **Bug grave achado no caminho (meu merge da main #293–#311):** um `}` de fechamento de `@media (min-width: 901px)` se perdeu em `public/styles.css`; todo o CSS depois dele (da main e novo) só valia em telas largas — no celular nenhuma regra desse trecho aplicava. Corrigido; novo teste `tests/css-structure.test.js` falha se houver chaves desbalanceadas.
- Verificado: 12 telas × 2 temas em 390 px sem estouro nem erro de carregamento. Testes 532 (531 ok, 0 falhas, 1 pulado); traduções 2147 rótulos.

### Main até `995547d` e Power BI incorporado (21/12/2026)
- **Main:** incorporados #312–#316 (login/tema/previsão); conflitos só em `index.html` (versões de cache) e fim de `styles.css` (blocos acrescentados dos dois lados). Backup: `backups/claude-pre-main-995547d/`.
- **Power BI (opção B):** a empresa cadastra o link de incorporação e a equipe vê o relatório dentro do TecPlay (Relatórios → Power BI).
  - Backend `src/features/powerbi-embeds.js`, tabela `external_bi_reports`, rotas `/api/org/powerbi/reports` (GET/POST/PATCH/DELETE). Só o administrador da empresa escreve; editor vê; perfis externos (anunciante/credenciado) não têm acesso; empresas isoladas.
  - Validação: só `https`, só `app.powerbi.com`, `app.powerbigov.us`, `app.powerbi.cn`, `app.fabric.microsoft.com` e `*.analysis.windows.net`; sem usuário/senha; aceita o código `<iframe>` do Power BI. Links "Publicar na Web" (`/view`) e "Incorporar" (`/reportEmbed` etc.) abrem no quadro com `sandbox`; link comum do Power BI (que a Microsoft proíbe em quadro) fica só com "Abrir no Power BI" e uma explicação.
  - Auditoria: `POWERBI_REPORT_ADDED/UPDATED/REMOVED`. Testes: `tests/powerbi-embeds.test.js`.
  - Limites reais: "Publicar na Web" é público (aviso na tela); a incorporação segura exige a conta Microsoft de quem assiste e pode pedir login dentro do quadro; o TecPlay não guarda dados do Power BI nem credenciais Microsoft.
  - O painel passou a mostrar as mensagens de validação com código `POWERBI_*` (antes todo erro virava a mensagem genérica).

### Calendário e escala visual (21/12/2026)
- Alternador **Mês / Semana / Tabela e ações em lote** (abre em Mês). Mês: campanhas ativas/agendadas por dia (até 2 por célula + "+N"), hoje destacado, navegação mês anterior/próximo/hoje, legenda por campanha. Semana: faixa de 24 h por dia da semana para a tela escolhida, mostrando quando a playlist está no ar.
- Correção de dado: o servidor passou a informar `total_items` e `always_on` por tela. Item sem horário toca o dia todo; antes o resumo mostrava só as janelas dos itens com horário e escondia isso.
- Verificado em 390 px nos temas claro e escuro (sem estouro). Testes 536 (535 ok, 0 falhas, 1 pulado); traduções 2188 rótulos.

### Perfis externos: vazamentos achados e corrigidos (21/12/2026)
Percorridos no navegador/API: anunciante, credenciado e atendente (editor) da empresa `[DEMO]`.
- **Causa raiz (grave):** `GET /api/auth/me` reconstruía `req.session.user` **sem `commercialProfile`**. Ao recarregar a página, anunciante e credenciado viravam "usuário comum da empresa (VIEWER)" no servidor. Corrigido em `src/routes/03-contas.js`; teste novo em `tests/commercial-expansion-bi.test.js` (o `/me` mantém o perfil).
- **Vazamento:** com o perfil perdido, o anunciante lia `/api/studio/*` (telas com UUID do aparelho, licença, coordenadas, mapa, resumo/analytics da frota, relatório de reproduções da empresa toda). Agora **perfis externos recebem 403 em todo `/api/studio/*`** (`src/server.js`), mantidas as rotas comerciais, BI, audiência e relatórios.
- **Credenciado na Central de relatórios:** via 6 telas, 6 licenças, inventário completo e todos os anunciantes. Agora: sem relatório operacional de telas nem de licenças (403 e fora do menu), inventário só das telas do escopo dele, e só os anunciantes vinculados a ele.
- **Atendente (editor):** vê Filas, playlists e relatórios; não administra usuários (403 em `/api/org/users`); no Filas só opera (regras do módulo).
- Testes: 536 (535 ok, 0 falhas, 1 pulado); traduções 2188 rótulos.

### Template com vídeo e importação por link (21/12/2026)
Decisão do dono: upload e link direto (sem baixar do YouTube, que violaria os termos da plataforma). Entregue: importação de MP4 por link direto (https, plataformas bloqueadas, 150 MB), "Template com vídeo" na Biblioteca → Templates (arte + vídeo em áreas diferentes) e 2 testes novos. Validado no navegador: modal, recusa de link do YouTube com mensagem, criação da playlist (2 blocos). Pendente: conferir no aparelho Android o vídeo tocando na área e o limite real de 150 MB em memória no servidor de produção.

### Templates como máscara da campanha (21/12/2026)
Correção de conceito pedida pelo dono: template é a aparência de uma campanha, não item solto da playlist. Feito: aba "Templates" removida das fontes da playlist; modelo "Previsão do tempo" na galeria agora abre a campanha de Previsão (a aparência já é escolhida dentro dela, como Notícias); texto da tela explica a regra; "Criar do zero" nasce com título, texto e logo e tem edição direta (arrastar/redimensionar sobre a prévia). Validado no navegador (4 caixas, arrastar moveu a camada, prévia renderizada). Pendente/fora deste passo: unificar Notícias e Previsão numa única galeria de aparências e criar aparências próprias da empresa por tipo de campanha (hoje o editor salva peça/modelo da empresa, não uma máscara ligada à campanha).

### Aparências por campanha (21/12/2026)
Feito: máscara visual salva pela empresa por tipo de campanha (Previsão do tempo e Notícias), aplicada dentro do editor da campanha e listada em Biblioteca → Templates; API validada, auditada e isolada por empresa; teste novo. Validado no navegador: barra no editor de previsão e de notícias, salvar, aplicar (cor voltou a #d62b6f) e galeria. Pendente: aparências para outros tipos de campanha (hoje só previsão e notícias), compartilhar aparências entre empresas pelo Super Admin e prévia da aparência na galeria.
