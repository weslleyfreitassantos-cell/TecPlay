# TecPlay Filas — Especificação Funcional, Arquitetura e Plano de Desenvolvimento

| Campo | Valor |
|---|---|
| **Finalidade** | Fundação documental, arquitetural e comercial do módulo nativo **TecPlay Filas** |
| **Última revisão** | 20/12/2026 |
| **Estado real** | **MVP web operacional (local, não publicado em produção)** — motor, administração, console do operador, emissão de senhas, painel de chamada público e indicadores funcionam no código local e têm testes automatizados. Integração nativa no app Android e homologação física com TV/totem **não foram feitas**. As seções 1–10 abaixo são a especificação original; a seção 0 descreve o que existe de fato. |
| **Módulos relacionados** | Organizações (`organizations`), Usuários e Permissões (`memberships`, `organization_permissions`), White-Label (`organization_branding_settings`), Diagramações (`frame`), Manifesto e Android Player (`MainActivity.kt`), Relatórios White-Label |
| **Documentos complementares** | [INDEX.md](INDEX.md), [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md), [PRODUCT_TRACEABILITY_MATRIX.md](PRODUCT_TRACEABILITY_MATRIX.md) |

---

## 0. Implementação atual (V3 — 20/12/2026)

**Um só módulo.** A descoberta da V3 confirmou uma única implementação: `src/features/tecplay-filas.js` (regras), `src/routes/24-tecplay-filas.js` (rotas), tabelas `queue_*` em `src/db.js` e a tela `public/js/26-tecplay-filas.js`. A `main` de produção não tem motor de filas. O template "Informativo de Atendimento / Filas" (`queue-welcome-service`) é só um cartaz estático e continua separado. O antigo pop-up de painel dentro de `26-tecplay-filas.js` (segunda implementação, com textos fixos em português) foi removido: o painel de chamada é apenas a página pública `/filas/painel/<link>` (`public/queue-panel.html|css|js`).

### 0.1 Licenciamento
- Assinatura própria por empresa em `queue_subscriptions` (status `ACTIVE`/`SUSPENDED`/`EXPIRED`, limites de unidades, guichês e operadores, validade). **Licenças de tela não dão acesso** (`403 QUEUE_MODULE_NOT_LICENSED`).
- Só o Super Admin ativa ou altera (`PUT /api/admin/organizations/:orgId/queue-subscription`). Vencida ou suspensa, todas as rotas e o painel público param.

### 0.2 Papéis
| Papel no produto | Papel no TecPlay | Pode |
|---|---|---|
| Administrador de filas | Super Admin ou administrador da empresa | Criar/editar unidades, serviços e guichês; escolher serviços de cada guichê; gerar, trocar e desativar o link do painel |
| Atendente | Editor da empresa | Emitir senhas, abrir/pausar/fechar o próprio guichê, chamar, rechamar, iniciar, concluir, marcar ausência, cancelar e transferir |
| Anunciante / credenciado | Perfis comerciais | Sem acesso (`403 QUEUE_PROFILE_FORBIDDEN`) |

### 0.3 Regras de atendimento
- Numeração diária por unidade e serviço no fuso `America/Sao_Paulo` (`queue_counters`, transação `IMMEDIATE`): `A001`, `P-A002` (prioritário), `P80-A003` (80+).
- Ordem de chamada: 80+ sempre primeiro (Lei 13.466/2017); depois a política do serviço — intercalar 2 prioritárias : 1 comum, prioridade estrita ou ordem de chegada.
- Guichê só chama quando está **aberto**; não fecha com senha chamada ou em atendimento.
- Transições: concluir só de chamada/em atendimento; ausência só de chamada; cancelar só de senha em aberto; transferir só senha em aberto. Toda mudança é condicional ao estado lido (`... WHERE status=?`), então dois guichês não alteram a mesma senha.
- Cada evento fica em `queue_ticket_events` (emitida, chamada, rechamada, iniciada, concluída, ausência, cancelada, transferida).

### 0.4 Painel de chamada
- Link secreto por unidade (`queue_units.panel_token`, 32 caracteres), gerado/trocado/revogado pelo administrador. Não precisa de login; limite de 120 requisições por minuto por IP.
- Mostra só código da senha, serviço, guichê, contagem de espera e a marca da empresa (sem nomes, observações ou ids internos — coberto por teste).
- Tempo real por SSE (`/api/public/queues/panel/<link>/stream`) e atualização a cada 10 s como reserva; som opcional (botão, por exigência dos navegadores) e voz com `?voice=1`; idioma `?lang=pt|en|es`; retrato com `?orientation=portrait` ou automático pela orientação da tela; a senha encolhe para caber sem quebrar.
- **Limite:** é uma página web. Funciona em navegador de TV, PC ligado ao monitor ou box Android com navegador. O app TecPlayer ainda não abre esse painel nativamente.

### 0.5 API
| Método | Rota | Quem |
|---|---|---|
| GET | `/api/org/queues/subscription` | empresa |
| PUT | `/api/admin/organizations/:orgId/queue-subscription` | Super Admin |
| GET/POST | `/api/org/queues/units` · `/services` · `/desks` | listar: equipe · criar: administrador |
| PATCH | `/api/org/queues/units/:id` · `/services/:id` | administrador |
| PATCH | `/api/org/queues/desks/:id` | status: atendente · nome/serviços/operador: administrador |
| POST/DELETE | `/api/org/queues/units/:id/panel-link` | administrador |
| GET | `/api/org/queues/tickets` | equipe |
| POST | `/api/org/queues/units/:unitId/tickets` | equipe (emissão) |
| POST | `/api/org/queues/desks/:deskId/call-next` | equipe |
| POST | `/api/org/queues/tickets/:id/recall` · `/start` · `/finish` · `/transfer` | equipe |
| GET | `/api/org/queues/units/:unitId/panel` · `/stream` | equipe |
| GET | `/api/org/queues/analytics` | equipe |
| GET | `/filas/painel/:link` · `/api/public/queues/panel/:link` · `/stream` | público (somente leitura) |

### 0.6 Indicadores
`queueAnalyticsSummary` calcula a partir das senhas reais: emitidas, concluídas, aguardando, em atendimento, ausências, canceladas, TME (emissão → 1ª chamada), TMA (início → conclusão), espera máxima, por serviço, por guichê e por hora. Aparece na tela do Filas, no BI (`queues_analytics`) e na Central de Relatórios (categoria `queues`, CSV e PDF).

```mermaid
sequenceDiagram
  participant R as Recepção/Totem
  participant S as Servidor TecPlay
  participant A as Atendente (guichê aberto)
  participant P as Painel público (TV)
  R->>S: POST /units/:id/tickets (serviço, prioridade)
  S-->>P: SSE ticket_issued
  A->>S: POST /desks/:id/call-next
  S->>S: 80+ > política do serviço; UPDATE ... WHERE status='WAITING'
  S-->>P: SSE ticket_called (senha, guichê)
  A->>S: start / finish (COMPLETED | NO_SHOW | CANCELLED)
  S-->>P: SSE ticket_finished
```

### 0.7 Maturidade e pendências
| Item | Situação |
|---|---|
| Motor, papéis, transições, licença, painel web, indicadores | Implementado e testado (`tests/v3-tecplay-filas.test.js`, `tests/v3-filas-operacao-painel.test.js`) |
| Totem autônomo (autoatendimento público) | Não implementado — a emissão é feita por usuário logado (recepção) |
| Impressão térmica, QR de acompanhamento, SMS/WhatsApp | Não implementado |
| Painel dentro do app Android / zona de chamada na diagramação | Planejado (seção 5); não implementado |
| Homologação física (TV, totem, som ambiente) | Não feita |
| SSE com vários processos do servidor | Funciona em um processo (estado em memória); para vários processos precisa de pub/sub |

---

## 1. Visão Geral e Posicionamento Comercial

O **TecPlay Filas** é um módulo nativo opcional de gerenciamento de filas e chamada de senhas integrado à plataforma TecPlay, **comercializado separadamente das licenças de reprodução de telas**.

### Regra comercial inegociável
- Uma licença de tela (`licenses`) **nunca** concede acesso automático ao TecPlay Filas.
- O módulo possui autorização própria (`organization_module_subscriptions` / entitlements dedicados), permitindo contratação, ativação, suspensão e renovação independentes por empresa ou unidade.
- Compartilha de forma nativa: autenticação, hierarquia de empresas/subempresas (`organizations`), usuários e papéis (`memberships`), identidade visual (`organization_branding_settings`), infraestrutura de telas (`terminals`/`devices`) e motor de relatórios white-label.

### 1.1 Públicos-alvo e cenários de aplicação

| Segmento | Perfis de fila típicos | Integração indoor de maior valor |
|---|---|---|
| **Clínicas e laboratórios** | Triagem, Coleta, Exames de Imagem, Entrega de Resultados, Prioritário (Lei 10.048/2000) | Tela dividida: 70% conteúdo educativo/saúde + 30% painel de chamadas com alerta sonoro e voz TTS |
| **Hospitais e pronto-atendimento** | Classificação de risco, Recepção, Consultórios, Farmácia interna | Múltiplos painéis por ala com destaque temporário em sobreposição (overlay) |
| **Repartições públicas e cartórios** | Protocolo, Certidões, Atendimento Geral, Prioritário 80+ (Lei 13.466/2017) | Painel em tela cheia + rodapé de avisos oficiais |
| **Varejo, farmácias e restaurantes** | Balcão, Retirada de pedidos, Caixa preferencial, Assistência técnica | Ofertas e cardápio digital rodando na tela + overlay temporário de senha chamada |
| **Instituições educacionais** | Secretaria acadêmica, Financeiro, Matrículas | Agenda institucional + chamadas de atendimento |
| **Recepções corporativas e serviços** | Visitantes, Suporte presencial, Credenciamento | Boas-vindas white-label + entrada na fila via QR Code no celular |

---

## 2. Requisitos Funcionais e Conformidade Brasileira

### 2.1 Recursos previstos
- **Estrutura por unidade:** múltiplas filas independentes por empresa/unidade (ex.: `LAB-GERAL`, `LAB-COLETA`), cada uma com prefixo alfanumérico (`A`, `P`, `EX`), reinício diário automático no fuso `America/Sao_Paulo`, horário de emissão e limite opcional de senhas/dia.
- **Prioridade e legislação brasileira:**
  - Atendimento **Comum (`NORMAL`)**.
  - Atendimento **Prioritário (`PRIORITY`)** conforme **Lei Federal nº 10.048/2000** (idosos ≥ 60 anos, gestantes, lactantes, pessoas com deficiência, pessoas com criança de colo, autismo/mobilidade reduzida).
  - Atendimento **Superprioritário (`SUPER_PRIORITY`)** conforme **Lei Federal nº 13.466/2017** (maiores de 80 anos).
  - **Regra anti-inanição (anti-starvation):** proporção configurável por fila (ex.: 2 prioritárias para 1 comum, ou teto de espera máxima para comuns) para evitar bloqueio indefinido.
- **Operação de guichês e atendentes:**
  - Cadastro de guichês/salas (`Guichê 01`, `Consultório 3`, `Caixa B`) e vínculo de operador logado ao guichê ativo.
  - Ações atômicas do operador: **Chamar próxima**, **Rechamar** (com contador e limite de rechamadas), **Iniciar atendimento**, **Transferir para outra fila/serviço** (preservando a mesma senha e histórico encadeado), **Concluir**, **Cancelar** e **Registrar não comparecimento (`NO_SHOW`)**.
- **Canais de emissão de senhas:**
  - Interface web do recepcionista (triagem assistida).
  - Totem de autoatendimento (modo kiosk responsivo com botões grandes ≥ 56px, alto contraste e suporte a impressora térmica via bridge local opcional).
  - **QR Code para entrada na fila (mobile web):** visitante escaneia o QR Code na tela ou recepção, escolhe o serviço, recebe senha digital no navegador e acompanha posição estimada em tempo real (sem precisar instalar app).
- **Painéis de chamada e acessibilidade:**
  - Notificação visual de alto contraste (contraste ≥ 7:1 AAA na senha ativa), indicação textual de prioridade + ícone (nunca apenas cor).
  - Notificação sonora configurável (campainha/chime) + **síntese de voz (TTS)** em PT-BR/EN/ES (`"Senha P zero doze, Guichê zero três"`), com fallback seguro para chime caso TTS esteja indisponível no hardware Android.

### 2.2 Invariantes de Concorrência e Integridade
Para evitar senhas duplicadas, chamadas concorrentes simultâneas ou perda de estado em quedas de rede:
1. **Numeração sequencial atômica:** tabela `queue_daily_counters (queue_id, service_date, next_number)` atualizada dentro de transação `BEGIN IMMEDIATE` (SQLite) ou `SELECT ... FOR UPDATE` (PostgreSQL futuro), com `UNIQUE (queue_id, service_date, ticket_code)`.
2. **Alocação atômica de chamada (`CALL_NEXT`):** dois operadores clicando "Chamar próxima" no mesmo milissegundo nunca podem receber a mesma senha. A transição `WAITING -> CALLED` ocorre via `UPDATE ... WHERE id=? AND status='WAITING'` dentro de transação exclusiva, verificando `changes === 1` e registrando `assigned_desk_id`, `operator_user_id` e `called_at`.
3. **Máquina de estados estrita:**
   - `WAITING -> CALLED | CANCELLED`
   - `CALLED -> IN_SERVICE | WAITING (retorno/transferência) | NO_SHOW | CANCELLED`
   - `IN_SERVICE -> COMPLETED | WAITING (transferência para próxima etapa) | CANCELLED`
4. **Idempotência de comandos:** toda requisição de emissão ou chamada aceita header `Idempotency-Key` para impedir duplicidade em redes Wi-Fi instáveis.
5. **Reconciliação de estado do painel:** a tela Android mantém snapshot da última chamada recebida e reconecta via SSE/WebSocket com polling de fallback, exibindo aviso discreto `"Reconectando painel de filas"` quando offline (sem interromper a mídia indoor local em cache!).

---

## 3. Arquitetura Proposta e Diagramas

```mermaid
flowchart TB
    subgraph Studio["TecPlay Studio (Web)"]
        Admin["Administração de Filas & Guichês"]
        Desk["Console do Operador (Chamar / Transferir / Concluir)"]
        Totem["Modo Totem / Triagem / QR Mobile"]
        Reports["Relatórios de Atendimento White-Label"]
    end

    subgraph Backend["TecPlay API (Node.js / Monólito Modular)"]
        Auth["Auth + RBAC + Entitlement Filas"]
        QueueSvc["Queue Engine (Transações Atômicas)"]
        Stream["Event Bus (SSE / Polling Fallback)"]
        Manifest["Player Manifest Builder"]
    end

    subgraph Data["Armazenamento"]
        DB[("SQLite / Schema queue_*")]
    end

    subgraph TV["Android Player (TV Box / Android TV)"]
        MediaEngine["ExoPlayer / Imagens (Cache Offline 30d)"]
        QueuePanel["Queue Display Module (Zona / Overlay / Fullscreen + TTS)"]
    end

    Admin --> Auth --> QueueSvc --> DB
    Desk --> Auth --> QueueSvc
    Totem --> QueueSvc
    QueueSvc --> Stream --> QueuePanel
    Manifest --> MediaEngine
    Manifest --> QueuePanel
    Reports --> DB
```

### 3.1 Sequência de Chamada de Senha até o Player Android

```mermaid
sequenceDiagram
    participant Op as Operador (Guichê 02)
    participant API as TecPlay Queue Engine
    participant DB as Banco (Transação Atômica)
    participant TV as Android Player (TV)

    Op->>API: POST /api/org/queues/:id/call-next (deskId, Idempotency-Key)
    API->>DB: BEGIN IMMEDIATE + seleciona próxima senha (regra prioridade)
    API->>DB: UPDATE queue_tickets SET status='CALLED', desk_id=2 WHERE status='WAITING'
    API->>DB: INSERT INTO queue_events (type='CALLED') + COMMIT
    API-->>Op: 200 OK { ticket: "P014", desk: "Guichê 02" }
    API-->>TV: SSE event: ticket.called { code:"P014", desk:"Guichê 02", priority:"PRIORITY", sound:true }
    TV->>TV: Exibe destaque temporário (8s) + Chime + TTS PT-BR
    TV->>TV: Retorna suavemente à mídia indoor / atualiza lista lateral
```

---

## 4. Modelo de Domínio (Entidades Principais)

```mermaid
erDiagram
    organizations ||--o{ queue_subscriptions : "contrata"
    organizations ||--o{ queue_units : "possui"
    queue_units ||--o{ queues : "agrupa"
    queue_units ||--o{ queue_desks : "possui"
    queues ||--o{ queue_daily_counters : "sequencia"
    queues ||--o{ queue_tickets : "emite"
    queue_tickets ||--o{ queue_ticket_events : "registra"
    queue_desks ||--o{ queue_tickets : "atende"
    terminals ||--o{ queue_display_bindings : "exibe"
    queue_units ||--o{ queue_display_bindings : "vincula"
```

| Tabela planejada | Campos essenciais | Invariante principal |
|---|---|---|
| `queue_subscriptions` | `id`, `organization_id`, `status (ACTIVE/SUSPENDED/EXPIRED/TRIAL)`, `plan_tier`, `max_units`, `max_desks`, `max_operators`, `valid_from`, `valid_until`, `features_json` | Isolamento total da tabela `licenses`; gate obrigatório em toda rota `/api/org/queues*` |
| `queue_units` | `id`, `organization_id`, `name`, `timezone`, `status` | Unidade física (matriz, clínica zona sul, filial) |
| `queues` | `id`, `unit_id`, `organization_id`, `name`, `prefix`, `priority_ratio`, `allow_qr_checkin`, `daily_reset_time`, `status` | `UNIQUE(unit_id, prefix)` |
| `queue_desks` | `id`, `unit_id`, `organization_id`, `name`, `current_operator_id`, `active_queue_ids_json`, `status` | Um operador pode ocupar no máximo 1 guichê ativo por vez |
| `queue_daily_counters` | `queue_id`, `service_date`, `last_number` | Chave composta `(queue_id, service_date)` com incremento atômico |
| `queue_tickets` | `id`, `organization_id`, `unit_id`, `queue_id`, `service_date`, `ticket_code`, `priority_level`, `status`, `desk_id`, `operator_id`, `issued_at`, `called_at`, `service_started_at`, `finished_at`, `recall_count`, `origin_channel (WEB/TOTEM/QR)` | `UNIQUE(queue_id, service_date, ticket_code)` |
| `queue_ticket_events` | `id`, `ticket_id`, `organization_id`, `event_type`, `actor_user_id`, `desk_id`, `metadata_json`, `created_at` | Log imutável para auditoria e cálculo exato de tempos de espera e atendimento |
| `queue_display_bindings` | `id`, `terminal_id`, `unit_id`, `display_mode (FULLSCREEN/ZONE/FOOTER/OVERLAY)`, `zone_id`, `queue_ids_json`, `sound_enabled`, `tts_enabled`, `overlay_seconds` | Conecta uma tela já licenciada no TecPlay a uma ou mais filas da mesma empresa |

---

## 5. Integração com Mídia Indoor e Contrato com o Android Player

O diferencial estratégico do TecPlay Filas é permitir que **uma mesma TV** execute mídia indoor comercial/institucional e o painel de chamadas simultaneamente, sem precisar de um segundo computador:

| Modo de exibição | Comportamento visual na TV | Interação com mídia indoor |
|---|---|---|
| **Tela cheia (`FULLSCREEN`)** | Senha atual em destaque máximo + histórico das últimas 4–6 senhas + relógio + logo white-label | Sem mídia paralela (ideal para cartórios/hospitais dedicados) |
| **Zona da diagramação (`ZONE`)** | Ocupa uma zona fixa do `frame` (ex.: faixa direita 30% em 16:9 ou faixa inferior 35% em 9:16) | Zona principal 70% continua tocando playlists, notícias, clima e anúncios sem interrupção |
| **Rodapé (`FOOTER`)** | Faixa compacta inferior mostrando última senha chamada + guichê | Mídia indoor ocupa ~88% da tela |
| **Destaque temporário (`OVERLAY`)** | Mídia indoor toca em 100% da tela; ao ocorrer nova chamada, um cartão animado sobrepõe a tela por `6–10s` com som/voz e recolhe automaticamente | Máximo aproveitamento publicitário com aviso imediato ao público |

### Extensão retrocompatível do Manifesto (`GET /api/player/manifest/:deviceUuid`)
O campo opcional `queue_panel` será adicionado ao manifesto sem alterar nenhum campo existente (Players antigos simplesmente ignoram o campo):

```json
{
  "manifest": {
    "playlist_id": "...",
    "items": ["..."],
    "frame": {"...": "..."},
    "queue_panel": {
      "enabled": true,
      "unit_id": "unit-01",
      "display_mode": "OVERLAY",
      "zone_id": null,
      "overlay_seconds": 8,
      "sound_enabled": true,
      "tts_enabled": true,
      "tts_language": "pt-BR",
      "stream_url": "/api/player/queues/stream/{deviceUuid}",
      "snapshot_url": "/api/player/queues/snapshot/{deviceUuid}"
    }
  }
}
```

---

## 6. Licenciamento Comercial Independente

O módulo será comercializado **à parte** das licenças de tela. A tabela `queue_subscriptions` suporta dimensões combináveis para que o responsável pelo produto defina a tabela comercial futura sem refatorar código:

| Dimensão configurável | Uso comercial sugerido | Aplicação técnica |
|---|---|---|
| **Por empresa / unidade (`max_units`)** | Planos Essencial (1 unidade), Rede (N unidades) | Validação na criação de `queue_units` |
| **Por guichês simultâneos (`max_desks`)** | Clínicas pequenas (até 3 guichês) vs hospitais (ilimitado) | Validação ao abrir guichê ativo |
| **Por operadores (`max_operators`)** | Controle de assentos simultâneos | Validação no login do console de atendimento |
| **Pacotes de recursos (`features_json`)** | `qr_checkin`, `totem_mode`, `tts_voice`, `advanced_reports`, `multi_stage_transfer` | Feature flags avaliadas no servidor |

- **Sem checkout fictício:** ativação e suspensão serão controladas inicialmente pelo Super Admin no painel de empresas (mesmo padrão seguro usado para alocação de licenças de telas), preservando total compatibilidade com o contrato existente de `licenses`.

---

## 7. Relatórios de Atendimento (Reaproveitando White-Label)

Todos os relatórios do TecPlay Filas reutilizarão o motor white-label da Onda 2 (`branding`, CSV UTF-8 com proteção contra fórmula, impressão/PDF A4 com logo, cor primária e fuso `America/Sao_Paulo`):

| Indicador | Fórmula exata | Fonte | Limitações declaradas |
|---|---|---|---|
| **Total de atendimentos concluídos** | `COUNT(id) WHERE status='COMPLETED'` | `queue_tickets` | Exclui cancelamentos e `NO_SHOW` |
| **Tempo médio de espera (TME)** | `AVG(called_at - issued_at)` em segundos | `queue_tickets` (onde `called_at IS NOT NULL`) | Mede emissão até 1ª chamada; não mede fila física antes da retirada de senha |
| **Tempo médio de atendimento (TMA)** | `AVG(finished_at - service_started_at)` | `queue_tickets` (onde `status='COMPLETED'`) | Depende de o operador clicar "Iniciar" e "Concluir" no console |
| **Maior tempo de espera** | `MAX(called_at - issued_at)` | `queue_tickets` | Sensível a senhas antigas chamadas tardiamente |
| **Taxa de abandono / não comparecimento** | `(COUNT(NO_SHOW) + COUNT(CANCELLED)) / COUNT(*)` | `queue_tickets` | Requer registro disciplinado de `NO_SHOW` pelo guichê |
| **Volume por unidade / fila / guichê / hora** | `GROUP BY unit_id / queue_id / desk_id / strftime('%H', issued_at)` em `America/Sao_Paulo` | `queue_tickets` | Agrupamento por horário de emissão |

---

## 8. Wireframes Estruturais Originais

### 8.1 Console do Operador (Desktop / Tablet)
```text
+-------------------------------------------------------------------------+
| [Logo White-Label] Unidade: Clínica Centro | Guichê 03 (Ativo) | [Sair] |
+-------------------------------------------------------------------------+
|  SENHA ATUAL EM ATENDIMENTO          |  FILA DE ESPERA (12 aguardando)  |
|  +--------------------------------+  |  [P015] Prioritário · há 4 min   |
|  |   P014   [PRIORITÁRIO 80+]     |  |  [P016] Prioritário · há 2 min   |
|  |   Serviço: Coleta Laboratorial |  |  [A042] Comum · há 11 min        |
|  |   Em atendimento há 03:18      |  |  [A043] Comum · há 9 min         |
|  +--------------------------------+  |                                  |
|  [Rechamar] [Transferir] [Concluir]  |  +----------------------------+  |
|  [Não compareceu (No-Show)]          |  |  >> CHAMAR PRÓXIMA <<      |  |
|                                      |  +----------------------------+  |
+-------------------------------------------------------------------------+
```

### 8.2 TV Indoor com Zona de Chamada (16:9)
```text
+-----------------------------------------------+-------------------------+
|                                               |  [Logo da Clínica]      |
|                                               |  SENHA ATUAL            |
|        MÍDIA INDOOR (70% da tela)             |  +-------------------+  |
|   Playlists · Templates · Clima · Notícias    |  |      P 0 1 4      |  |
|         (Continua 100% offline se             |  |   GUICHÊ 03       |  |
|          a internet oscilar)                  |  |  [PRIORITÁRIO]    |  |
|                                               |  +-------------------+  |
|                                               |  ÚLTIMAS CHAMADAS       |
|                                               |  A041 -> Guichê 01      |
|                                               |  P013 -> Guichê 02      |
|                                               |  A040 -> Guichê 01      |
+-----------------------------------------------+-------------------------+
|  Rodapé opcional: Notícias / Clima / Avisos da Unidade   | 14:32        |
+-------------------------------------------------------------------------+
```

---

## 9. Roadmap de Desenvolvimento e Critérios de Aceite

| Fase | Escopo | Critérios de aceite obrigatórios |
|---|---|---|
| **F1 — Fundação & Licenciamento** | Migrations `queue_*`, entitlement independente (`queue_subscriptions`), CRUD de unidades/filas/guichês | Empresa sem assinatura Filas recebe `403 QUEUE_MODULE_NOT_LICENSED`; licença de tela não libera Filas |
| **F2 — Motor Atômico & Console do Operador** | Emissão, `call-next` transacional, rechamada, transferência, `no-show`, conclusão, testes de concorrência | 50 chamadas simultâneas sobre 50 senhas geram exatamente 50 atribuições únicas sem colisão |
| **F3 — Painel Web & Integração Android Player** | SSE + polling fallback, modos `FULLSCREEN/ZONE/OVERLAY`, chime + TTS PT-BR | Queda de rede não interrompe mídia indoor; reconexão sincroniza snapshot em ≤ 5s |
| **F4 — Totem, QR Mobile & Relatórios White-Label** | Autoatendimento, QR check-in mobile, relatórios TME/TMA em CSV/PDF white-label | Tempo de espera/atendimento bate 100% com eventos imutáveis; isolamento multiempresa validado |

### Dependências e decisões pendentes com o produto
1. Tabela comercial de preços e faixas (`max_units`, `max_desks`, `max_operators`).
2. Necessidade de integração com impressora térmica ESC/POS física na Fase 4 (totem sem papel vs com papel).
3. Validação de TTS offline em modelos reais de TV Box Android homologados.

---

## 10. Contratos Técnicos Preparatórios (REST, SSE e Middleware)

> **Superada pela seção 0** para as rotas que já existem. Mantida como referência do desenho original.

Esta seção consolida os contratos recomendados para que a implementação do módulo **TecPlay Filas** integre-se ao servidor e ao Android Player sem romper contratos existentes de mídia, Ads ou licenciamento.

### 10.1 Middleware de Autorização Independente (`requireQueueEntitlement`)
- Aplicado após `requireAuth` e `requireOrganizationScope` sob `/api/org/queues/*`.
- Consulta `queue_subscriptions` onde `organization_id = ? AND status = 'ACTIVE' AND (valid_until IS NULL OR valid_until >= CURRENT_TIMESTAMP)`.
- Se ausente ou expirado, retorna `403 { error: 'QUEUE_MODULE_NOT_LICENSED', message: 'Módulo TecPlay Filas não contratado ou expirado para esta empresa.' }`.
- Uma licença ativa na tabela `licenses` (reprodução de tela) **nunca** autoriza o módulo de filas.

### 10.2 Contratos REST Principais (Rascunho v1)
| Endpoint | Método | Concorrência / Idempotência | Resposta esperada |
|---|---|---|---|
| `/api/org/queues/units/:unitId/tickets` | `POST` | Header `Idempotency-Key` + `BEGIN IMMEDIATE` em `queue_counters` | `201 { ticket: { id, display_code, priority, status: 'WAITING', issued_at } }` |
| `/api/org/queues/desks/:deskId/call-next` | `POST` | `BEGIN IMMEDIATE` respeitando política de prioridade legal e gravando `desk_id` + `called_at` | `200 { ticket, called_at }` ou `204` se fila vazia |
| `/api/org/queues/tickets/:ticketId/recall` | `POST` | Intervalo mínimo de 5s entre rechamadas | `200 { ticket, recall_count }` |
| `/api/org/queues/tickets/:ticketId/transfer` | `POST` | Transfere para `target_queue_id` preservando `parent_ticket_id` | `200 { ticket }` |
| `/api/org/queues/tickets/:ticketId/finish` | `POST` | `outcome: 'COMPLETED' | 'NO_SHOW' | 'CANCELLED'` | `200 { ticket, duration_seconds }` |
| `/api/player/queues/snapshot/:deviceUuid` | `GET` | `deviceAuth.requireDevice` | `200 { current_calls, recent_calls, waiting_count, updated_at }` |
| `/api/player/queues/stream/:deviceUuid` | `GET` | SSE (`text/event-stream`), reconexão com `Last-Event-ID` | Eventos `ticket_called`, `ticket_recalled`, `ticket_finished`, `heartbeat` |

### 10.3 Payload SSE (`event: ticket_called`)
```json
{
  "event_id": "evt-20261220-00142",
  "unit_id": "unit-clinica-centro",
  "ticket_code": "P014",
  "priority": "PRIORITY_80_PLUS",
  "service_name": "Coleta Laboratorial",
  "desk_label": "Guichê 03",
  "announcement_text": "Senha prioritária P zero catorze, comparecer ao Guichê 03",
  "overlay_seconds": 8,
  "emitted_at": "2026-12-20T14:32:10.000Z"
}
```
> **Degradação segura:** indisponibilidade do stream SSE nunca interrompe a reprodução offline da playlist no Android Player; ao restabelecer rede, o Player reconcilia via `/snapshot`.

### Homologação integrada

O painel público foi validado em navegador em 16:9 e 9:16 na cópia local. A incorporação nativa no Android segue pendente porque o Player atual não oferece WebView. Consulte o [registro da campanha](CAMPAIGN_PROGRESS.md) para as evidências.
