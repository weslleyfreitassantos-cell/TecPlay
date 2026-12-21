# Arquitetura Técnica Definitiva — TecPlay

| Campo | Valor |
|---|---|
| **Público-alvo** | Equipe de engenharia, manutenção, QA e DevOps |
| **Última revisão** | 20/12/2026 |
| **Stack real verificada** | Node.js 24 (`Express 4`), `sqlite3` (modo WAL), `sharp`, `qrcode`, `multer`, Frontend SPA modular concatenado (`public/js/*.js` -> `/app.js`), Android Player Kotlin (`TecPlayer/`) |
| **Documentos complementares** | [INDEX.md](INDEX.md), [PRODUCT_TRACEABILITY_MATRIX.md](PRODUCT_TRACEABILITY_MATRIX.md), [TECPLAY_FILAS_ARCHITECTURE.md](TECPLAY_FILAS_ARCHITECTURE.md) |

---

## 1. Arquitetura Geral

```mermaid
flowchart LR
    Browser["Studio Web SPA\n(public/js/*.js -> /app.js)"]
    API["Express API Modular\n(src/server.js + src/routes/* + src/features/*)"]
    DB[("SQLite DB\n(WAL, FK ON)")]
    MediaFS[("Media Storage\n(MEDIA_DATA_DIR)")]
    Weather["Open-Meteo API\n(Clima Dinâmico)"]
    APK["Android Player Kotlin\n(MainActivity.kt + Cache 30d)"]

    Browser <-->|"HTTP + Session Cookie + Tab Header"| API
    API <--> DB
    API <--> MediaFS
    API -.->|"HTTPS + Fallback"| Weather
    APK -->|"GET /api/player/manifest/:uuid\nGET /api/player/media/:uuid/:id"| API
    APK -->|"POST /api/player/playback"| API
```

### Organização do Repositório
- `src/server.js`: bootstrap do `createApp`, composição do objeto `ctx`, middlewares globais e registro ordenado das rotas (`< 1000` linhas — garantido por `tests/features-modules.test.js`).
- `src/features/*.js`: módulos de negócio seguindo estritamente o contrato `module.exports = function create(ctx) { return { fn1, fn2 }; }` (sem ler `ctx` na inicialização e sem nomes duplicados).
  - Módulos de negócio consolidados na plataforma:
    - `src/features/whitelabel-reports.js` (CSV seguro UTF-8 no servidor + verificação `reports.export`).
    - `src/features/content-templates.js` (motor unificado de **17 templates** e **8 coleções por segmento** `SVG + sharp + QRCode -> PNG`).
    - `src/features/operacao-produtividade.js` (dayparting em lote `schedule-all`, `fleetOperationsSummary` e `companyOnboardingReadiness`).
    - `src/features/ecossistema-comercial.js` (Anunciantes, Credenciados, Campanhas Ads V2 com duplicação/renovação/pacing/notificações e Inventário Diário + Regiões).
    - `src/features/tecplay-audience.js` (Privacidade por Design, opt-in por tela, bloqueio de PII, filtro real/sintético e laboratório sintético).
    - `src/features/tecplay-analytics.js` (BI V2 com glossário de fórmulas, cross-filtering, views salvas e Central de Relatórios V2 unificada para CSV e PDF A4 em 8 domínios).
- `src/routes/*.js`: registro de endpoints (`06-playlists-e-midias.js`, `07-painel-e-relatorios.js`, `23-comercial-ads-bi.js`, etc.).
- `public/js/*.js`: concatenados em ordem lexicográfica por `src/app-bundle.js` para servir `/app.js`.
  - Módulos front-end da expansão: `19-relatorios-whitelabel.js`, `20-templates-conteudo.js`, `21-operacao-produtividade.js`, `22-comercial-anunciantes.js`, `23-tecplay-analytics-bi.js`, `24-audience-e-central-relatorios.js`.
- `src/db.js`: SQLite em modo WAL com `PRAGMA foreign_keys = ON`, evolução aditiva de schema via `migrateLegacy` (7 tabelas comerciais + índices compostos) com compatibilidade regressiva validada em `tests/legacy-db-compatibility.test.js`.
- `public/styles.css`: tokens CSS (`--brand-primary`, `--surface`, `--muted`, `--font-scale`). **Regra testada por `tests/font-size.test.js`:** toda regra `font-size` deve usar `calc(Npx * var(--font-scale))`.
- `TecPlayer/`: projeto Android Gradle (Kotlin) com `MainActivity.kt`, `ItemSchedule.kt` (avaliação offline de janelas de exibição) e testes unitários locais.

---

## 2. Fluxo de Criação de Templates e Sincronização até o Android Player

Todos os **17 templates** da biblioteca usam o mesmo pipeline confiável de notícias (`SVG + sharp + QRCode -> PNG`), evitando dependência de WebView no Player e garantindo reprodução 100% compatível com o APK atual e cache offline de 30 dias:

```mermaid
sequenceDiagram
    participant Op as Operador (Studio)
    participant API as content-templates.js
    participant FS as Media Storage
    participant DB as SQLite
    participant TV as Android Player

    Op->>API: POST /api/org/content-templates (ou PUT /:id)
    API->>API: Valida campos, sanitiza XML/URLs, resolve branding herdado
    opt Template Dinâmico (Previsão do tempo)
        API->>API: Consulta Open-Meteo (ou preserva fallback em falha)
    end
    API->>API: Renderiza SVG -> PNG (1280x720 ou 720x1280) + QRCode + Logo
    API->>FS: Escreve novo arquivo PNG (templates/{orgId}/{id}-{hash}.png)
    API->>DB: BEGIN TRANSACTION
    API->>DB: Upsert media_assets (sha256, width, height, duration)
    API->>DB: Upsert techplay_module_resources (module_key='template')
    API->>DB: UPDATE playlists SET version=version+1 WHERE usa asset
    API->>DB: COMMIT
    API->>FS: Remove arquivo PNG antigo (somente após COMMIT)
    TV->>API: GET /api/player/manifest/:deviceUuid
    API-->>TV: Manifesto com nova version + sha256 + ItemSchedule
    TV->>API: GET /api/player/media/:deviceUuid/:assetId
    TV->>TV: Valida SHA-256, grava cache offline (30 dias) e reproduz
```

---

## 3. Herança White-Label e Relatórios de Exibição

```mermaid
flowchart TD
    Org["Organização Alvo (orgId)"] --> Check{"Possui entrada em\norganization_branding_inheritance?"}
    Check -- "Sim (ativa na mesma árvore)" --> Parent["Segue source_organization_id\n(com detecção de ciclo)"]
    Check -- "Não" --> Settings["organization_branding_settings\n(logo, cor, site_title, support_email)"]
    Parent --> Settings
    Settings --> Studio["Login, Cabeçalho e Domínio"]
    Settings --> Templates["Templates de Conteúdo (PNG)"]
    Settings --> Reports["Relatórios White-Label\n(JSON branding + PDF A4 UTF-8 + CSV)"]
```

### Invariantes de Segurança e Integridade nos Relatórios
- **Isolamento multiempresa:** consultas de `playback_events`, `terminals` (`fleet_sync`) e `branding` são sempre filtradas por `organization_id` do tenant autenticado; Super Admin só vê outra empresa quando passa `organizationId` explicitamente.
- **Autorização granular:** `/api/studio/reports/playback` exige `reports.view`; `/api/studio/reports/playback/export.csv` exige `reports.view` **e** `reports.export`.
- **Segurança contra CSV Injection:** qualquer célula de texto iniciando com `=`, `+`, `-`, `@` (mesmo precedida por espaços/controle) recebe prefixo `'` antes do escape padrão RFC 4180.
- **Transparência estatística:** retorna `events_limit`, `events_returned`, `events_truncated`, `events_without_duration`, `fleet_sync` (telas ativas sem sincronização recente) e `timezone: "America/Sao_Paulo"`.

---

## 4. Procedimentos de Desenvolvimento e Validação

### Comandos essenciais (executar na raiz do repositório)
```powershell
# 1. Conferir traduções PT / EN / ES (deve reportar 0 missing translations)
npm run i18n:check

# 2. Suíte oficial de testes Node (usar glob explícito para ignorar artifacts/)
npm test -- "tests/*.test.js"

# 3. Testes unitários do Android Player (modo offline)
.\TecPlayer\gradlew.bat --offline testDebugUnitTest

# 4. Gerar ambiente sintético de demonstração comercial (não toca data/techplay.db)
node scripts/seed-commercial-demo.js

# 5. Validar higiene de whitespace/diff
git diff --check
```

### Limitações Externas e Pendências de Homologação (Separadas da Maturidade de Código)
1. **Homologação física 24/7 em TV Box real:** os testes atuais validam servidor, contrato de manifesto, UI no Chrome e testes unitários Android; validação térmica/codec de longa duração exige hardware físico.
2. **Assinatura comercial de APK (keystore oficial) e HTTPS/DNS em produção:** dependem de credenciais e infraestrutura fora do clone local.
3. **Banco de dados (`CL-48`):** o produto opera integralmente em SQLite com modo WAL e transações controladas; eventual migração futura para PostgreSQL permanece decisão de infraestrutura separada.
4. **OAuth oficial de redes sociais (Meta/Instagram, YouTube Data API):** depende de aplicativos aprovados e credenciais de cliente; enquanto isso, os templates manuais oferecem alternativa segura e em conformidade.

---

## 5. Módulos V3 (propostas/contratos e Filas) — 20/12/2026

| Peça | Arquivo | Observação |
|---|---|---|
| Propostas e contratos | `src/features/propostas-e-contratos.js` + rotas em `src/routes/23-comercial-ads-bi.js` | Validação de vínculos por empresa, transições, `nextContractCode`, `renewCommercialContract`, `getContractDocument` |
| TecPlay Filas | `src/features/tecplay-filas.js` + `src/routes/24-tecplay-filas.js` | Assinatura independente, papéis, transições condicionais, SSE em memória por unidade, painel público por link |
| Painel de chamada | `public/queue-panel.html`, `public/queue-panel.css`, `public/queue-panel.js` | Página própria (fora do `/app.js`), PT/EN/ES embutidos, sem dados pessoais |
| Telas do painel | `public/js/25-propostas-contratos-comercial.js`, `public/js/26-tecplay-filas.js` | Textos pelo catálogo (`localizedText`) |

**Evoluções de schema (aditivas, em `migrateLegacy`):** `queue_units.panel_token` + índice único parcial `idx_queue_units_panel_token`; `commercial_contracts.history_json` e `renewed_from_contract_id`; índice único `idx_commercial_contracts_org_code` **só quando o banco não tem códigos repetidos** (bancos antigos com códigos aleatórios continuam abrindo). Validado numa cópia mascarada da produção: integridade `ok`, 0 violações de FK, contagens das tabelas existentes preservadas.

**Limites conhecidos:** o canal SSE do Filas vive na memória de um processo (para vários processos é preciso pub/sub); o painel do Filas não é exibido pelo app Android; a entrega de contrato conta exibições da playlist da campanha nas telas do contrato.

### Ambiente e limites da revisão integrada

O Studio local usa uma cópia isolada do banco mascarado. A comparação de contagens com o backup anterior não encontrou tabelas ausentes nem alterações de contagem. O painel de filas é servido por uma página web independente; a integração nativa com o Player ainda exige suporte específico. Resultados e revisão incorporada estão no [registro da campanha](CAMPAIGN_PROGRESS.md).

### 5.1 Acréscimos de 21/12/2026
| Peça | Arquivo | Observação |
|---|---|---|
| Power BI incorporado | `src/features/powerbi-embeds.js`, tabela `external_bi_reports`, rotas `/api/org/powerbi/reports`, tela `public/js/31-powerbi.js` | Guarda só o link; allowlist de domínios Microsoft, https obrigatório, `sandbox` no quadro; escrita só para administrador da empresa |
| Paginador de tabelas | `public/js/30-paginacao-tabelas.js` | `pagedTableHtml` / `pagedTableFromRows`; todas as linhas na página, só uma visível; também `formatDay`/`formatPeriod` |
| Calendário visual | `public/js/27-calendario-e-escala.js` + `centralProgrammingCalendar` | Visões mês/semana/tabela; `always_on` e `total_items` por tela |
| Miniatura de modelos | `catalogTemplateThumbnail` em `content-templates.js` | PNG pequeno renderizado pelo motor, em cache de memória por empresa/modelo/cor |
| Barreira de perfis externos | `src/server.js` (`/api/studio`) e `tecplay-analytics.js` | Anunciante e credenciado: 403 em `/api/studio/*`; credenciado sem relatório de telas/licenças |

**Sessão e perfil comercial:** `GET /api/auth/me` reconstrói a sessão a cada carregamento de página; ele **precisa preservar `commercialProfile`** (corrigido; teste em `commercial-expansion-bi.test.js`). **CSS:** `tests/css-structure.test.js` falha se houver chaves desbalanceadas (um `@media` aberto esconde todo o CSS seguinte no celular).

**Template com vídeo e importação por link:** `POST /api/org/media/import-url` (`importMediaFromUrl` em `src/features/midias.js`) baixa um MP4 https com `safe-fetch` (DNS fixado, bloqueio de IP privado, 150 MB, 180 s), recusa plataformas de vídeo e reaproveita `saveMediaUploads` (metadados, deduplicação, cota). A tela `public/js/32-template-com-video.js` cria playlist + diagramação `split`/`vertical-split` com a arte em `main` e o vídeo em `secondary`. Testes: `tests/media-import-url.test.js`.

**Aparências por campanha:** tabela `campaign_appearances` (empresa, tipo `weather|news`, nome único por tipo, `config_json` só com campos visuais validados: cores #RRGGBB, fonte entre as cinco do painel, tamanho 14–96, `iconStyle`, `templateKey` e `layout` da previsão). API `/api/org/campaign-appearances` (GET/POST/PATCH/DELETE) em `23-comercial-ads-bi.js` via `src/features/campaign-appearances.js`; leitura para a equipe, escrita para administrador e editor, 403 para perfis externos; limite de 60 por empresa; auditoria `CAMPAIGN_APPEARANCE_SAVED/REMOVED`. Aplicar copia os campos para a campanha, então painel e TV seguem lendo os mesmos campos (`public/js/33-aparencias-campanha.js`). Teste: `tests/campaign-appearances.test.js`.
