# Suíte Modular TecPlay — Documentação Comercial e Técnica Integrada

| Campo | Valor |
|---|---|
| **Finalidade** | Catálogo integrado dos 5 módulos da plataforma TecPlay (Mídia, Ads, Audience, Analytics e Filas), matriz de 9 perfis, licenciamento, APIs, privacidade e estado real de implementação |
| **Última revisão** | 20/12/2026 |
| **Documentos complementares** | [INDEX.md](INDEX.md), [PRODUCT_TRACEABILITY_MATRIX.md](PRODUCT_TRACEABILITY_MATRIX.md), [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md), [TECPLAY_FILAS_ARCHITECTURE.md](TECPLAY_FILAS_ARCHITECTURE.md) |

---

## 1. Visão Modular da Plataforma

Os nomes abaixo organizam o portfólio comercial e técnico do TecPlay de forma modular (podendo ser ajustados comercialmente no futuro):

```mermaid
flowchart TB
    Core["Núcleo Compartilhado\n(Auth · Empresas/Subempresas · RBAC · Licenças · Identidade Visual)"]
    Midia["TecPlay Mídia\n(Biblioteca · 17 Templates · Coleções · Playlists · Dayparting · Player Android)"]
    Ads["TecPlay Ads V2\n(Anunciantes · Credenciados · Campanhas · Calendário · Duplicar/Renovar · Inventário Diário)"]
    Audience["TecPlay Audience\n(Métricas Anônimas na Borda · Privacy-by-Design · Filtro Real/Sintético · Opt-in)"]
    Analytics["TecPlay Analytics V2\n(BI com Presets · Glossário · Heatmap 7×24 · Central PDF A4 em 8 Domínios)"]
    Filas["TecPlay Filas [MVP WEB]\n(Senhas · Guichês · Prioridade Legal · Painel web por link)"]

    Core --> Midia
    Core --> Ads
    Core --> Audience
    Core --> Analytics
    Core --> Filas
    Midia --> Ads
    Midia --> Analytics
    Ads --> Analytics
    Audience --> Analytics
    Filas --> Analytics
```

| Módulo | Estado Real (20/12/2026) | Licenciamento Sugerido | Dependências Externas / Homologação |
|---|---|---|---|
| **TecPlay Mídia** | **Implementado e testado** | Por tela ativa (`licenses`) | Homologação física 24/7 em TV Box; keystore comercial APK; HTTPS/DNS produção |
| **TecPlay Ads** | **Implementado e testado** | Complemento comercial por rede/empresa | Integração financeira/faturamento futura (não fabrica receita fictícia) |
| **TecPlay Analytics (BI + Central de Relatórios)** | **Implementado e testado** | Incluso em planos profissionais / addon | Consome dados reais de `playback_events`, `ad_campaigns`, `licenses`, `audience_metrics_aggregated` |
| **TecPlay Audience** | **Fundação local + simulador sintético** | Módulo opcional separado por tela/sensor | Hardware de borda autorizado (câmera/edge box), calibração local, aviso LGPD no local e homologação de precisão |
| **TecPlay Filas** | **MVP web implementado e testado (local)** — motor, papéis, painel público por link, indicadores | Assinatura própria (queue_subscriptions), separada das telas | Painel nativo no app Android, totem autônomo, impressão térmica e homologação física pendentes — ver [TECPLAY_FILAS_ARCHITECTURE.md](TECPLAY_FILAS_ARCHITECTURE.md) §0 |

---

## 2. Ecossistema Comercial e Matriz de Perfis (9 Perfis)

### Diferenciação objetiva dos papéis comerciais
- **Empresa (`CUSTOMER` / `LINKED`):** unidade jurídica/operacional que detém licenças de telas, identidade visual e conteúdo próprio.
- **Administrador / Editor / Operador:** colaboradores internos da empresa que configuram telas, playlists, templates e aprovações.
- **Anunciante (`commercial_profiles.profile_type = 'ADVERTISER'`):** cliente que compra mídia na rede. Acessa o **Portal do Anunciante** com escopo estrito: vê apenas suas campanhas, envia peças para avaliação, acompanha metas vs. exibições reportadas, solicita alterações e exporta seus relatórios — **zero acesso administrativo** e **zero visibilidade de outros anunciantes**.
- **Credenciado (`commercial_profiles.profile_type = 'PARTNER'`):** parceiro autorizado da rede de mídia em 5 modalidades configuráveis (`SALES_REP` representante comercial, `AGENCY` agência, `REGIONAL_PARTNER` parceiro regional, `VENUE_MANAGER` gestor de estabelecimento, `NETWORK_OPERATOR` operador de rede). Atua no **Portal do Credenciado** com escopo configurável de telas (`scope_terminal_ids`), subempresas (`scope_organization_ids`), cadastro/encaminhamento de anunciantes (`permissions.createAdvertisers`) e consulta de inventário disponível.

| Perfil | Escopo de Dados | Telas / Playlists | Campanhas Ads | Aprovar Materiais | Inventário Ads | BI & Relatórios | Audience Config | TecPlay Filas |
|---|---|---|---|---|---|---|---|---|
| **Super Admin** | Global / empresa selecionada | Total | Total | Sim | Total | Total | Sim | Admin (planejado) |
| **Admin de Empresa** | Empresa + subempresas da árvore | Total | Total | Sim | Total | Total | Sim | Admin (planejado) |
| **Admin de Unidade** | Unidade vinculada (`LINKED`) | Própria unidade | Própria unidade | Sim | Própria unidade | Própria unidade | Sim | Admin unidade (planejado) |
| **Editor** | Empresa vinculada | Mídias, templates, playlists | Gerencia | Sim | Consulta | Consulta/exporta* | Consulta | Não |
| **Operador** | Empresa vinculada | Monitoramento / operação | Consulta | Não | Consulta | Operacional | Consulta | Não |
| **Gestor Comercial** | Empresa / carteira | Leitura | Total | Sim | Total | Comercial + BI | Consulta | Não |
| **Credenciado (`PARTNER`)** | Escopo atribuído + anunciantes vinculados | Somente leitura/escopo | Vinculadas | Não (envia/solicita) | Escopo autorizado | Vinculados | Escopo | Não |
| **Anunciante (`ADVERTISER`)** | Somente próprias campanhas | Nenhum acesso | Próprias (leitura + envio) | Não (envia/solicita) | Bloqueado (`403`) | Próprias campanhas | Próprias campanhas | Não |
| **Operador Filas (Futuro)** | Unidade + guichê ativo | Nenhum acesso | Nenhum acesso | Não | Nenhum acesso | Nenhum acesso | Não | Console de chamadas (planejado) |

*\*Exportação CSV/PDF controlada no servidor pela permissão `reports.export`.*

---

## 3. Fluxo de Aprovação Publicitária e Ciclo de Vida de Campanhas

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> AWAITING_MATERIAL
    AWAITING_MATERIAL --> AWAITING_APPROVAL: Anunciante envia material
    AWAITING_APPROVAL --> AWAITING_MATERIAL: Gestor pede ajustes
    AWAITING_APPROVAL --> SCHEDULED: Gestor aprova material
    SCHEDULED --> ACTIVE: Início da veiculação
    ACTIVE --> PAUSED
    PAUSED --> ACTIVE
    ACTIVE --> COMPLETED
    DRAFT --> CANCELLED
    AWAITING_MATERIAL --> CANCELLED
    AWAITING_APPROVAL --> CANCELLED
    SCHEDULED --> CANCELLED
    ACTIVE --> CANCELLED
```

- **Separação rigorosa de métricas:** toda tela e API diferencia `target_plays` (meta comercial planejada) de `reported_plays` (eventos concluídos reportados pelos Players via `playback_events`) e `attainment_pct`.
- **Inventário Publicitário (`GET /api/org/commercial/inventory`):** separa explicitamente *Capacidade Estimada em Horas Operacionais*, *Reservas Comerciais Comprometidas*, *Capacidade Restante* e *Exibições Reportadas* — nunca prometendo alcance ou faturamento sem base real.

---

## 4. TecPlay Audience — Privacidade por Design (LGPD) e Contrato de Borda

### Garantias arquiteturais implementadas
1. **Opt-in explícito por tela:** sensores nascem desativados (`enabled = 0`); ativação exige confirmação formal (`privacyNoticeAck = true`) e pode ser revogada instantaneamente (`Desativar imediatamente`).
2. **Bloqueio estrutural de PII / Biometria:** `POST /api/player/audience/metrics` rejeita com `400 PRIVACY_PII_REJECTED` qualquer payload contendo campos biométricos, imagens, vídeos ou identificadores pessoais (`faceId`, `face_embedding`, `image`, `frame`, `video`, `personId`, `visitorId`, `trackId`, `cpf`, etc.).
3. **Sem impacto no Player:** quando desativado ou em TV Boxes sem câmera, a reprodução e o manifesto continuam 100% íntegros.
4. **Transparência metodológica:** diferencia **Presença estimada**, **Oportunidades de visualização (OTS)** e **Atenção visual estimada**, sinalizando claramente com selo `SINTÉTICO` quaisquer dados gerados em laboratório (`POST /api/org/audience/simulate`).

### Requisitos externos e protocolo para piloto real em campo (TecPlay Audience)
1. **Hardware de borda autorizado:** Edge Box com NPU/GPU leve ou dispositivo Android dedicado com câmera — não assumir suporte nativo em Smart TVs comuns.
2. **Calibração local:** validar ângulo, altura de instalação, iluminação do ambiente e distância média de leitura (2–6 metros) antes de ligar a coleta.
3. **Conformidade e transparência (LGPD):** instalar placa informativa visível no ponto de exibição esclarecendo contagem estatística anônima sem identificação pessoal nem gravação de imagens; confirmar `privacyNoticeAck` no painel.
4. **Validação estatística:** comparar 7 dias de coleta real (`dataMode=real`) contra contagem amostral manual antes de usar os índices como argumento comercial; manter dados sintéticos de laboratório (`dataMode=synthetic`) estritamente separados.

---

## 5. APIs Principais da Expansão Comercial e BI (V2)

| Domínio | Endpoints |
|---|---|
| **Perfis Comerciais** | `GET/POST /api/org/commercial/profiles`, `PATCH/DELETE /api/org/commercial/profiles/:profileId`, `GET /api/org/commercial/partner-summary` |
| **Campanhas & Aprovação** | `GET/POST /api/org/commercial/campaigns`, `GET/PATCH /api/org/commercial/campaigns/:id`, `POST .../status`, `POST .../duplicate`, `POST .../renew`, `POST .../materials`, `POST .../materials/:materialId/review`, `POST .../change-requests`, `GET /api/org/commercial/notifications` |
| **Inventário Ads (Diário & Regiões)** | `GET /api/org/commercial/inventory` (`daily_availability`, `regions`, `screens`, `summary`) |
| **TecPlay Audience** | `GET/PUT /api/org/audience/sensors/:terminalId`, `GET /api/org/audience/summary?dataMode=all|real|synthetic`, `POST /api/org/audience/simulate`, `POST /api/player/audience/metrics` |
| **TecPlay Analytics V2 (BI)** | `GET /api/org/analytics/bi` (`metric_definitions`), `GET /api/admin/analytics/bi`, `GET/POST/DELETE /api/org/bi/saved-views` |
| **Central de Relatórios V2** | `GET /api/org/report-center/data?category=...` (JSON + branding para PDF A4 UTF-8 nos 8 domínios), `GET /api/org/report-center/export.csv?category=playback|campaigns|advertisers|partners|screens|licenses|inventory|audience` |
| **Implantação / Onboarding** | `GET /api/org/onboarding/status` (checklist de 6 etapas reais da empresa) |

---

## 6. Propostas e contratos (V3 — 20/12/2026)

Jornada: **anunciante → proposta → conversão (campanha + contrato em rascunho) → contrato ativo → material aprovado → publicação nas telas → eventos de exibição → entrega vs. contratado → renovação**. Nenhuma etapa cobra, fatura ou assina: são registros operacionais com aviso jurídico.

```mermaid
stateDiagram-v2
  [*] --> LEAD
  LEAD --> QUALIFIED
  QUALIFIED --> PROPOSAL_SENT
  PROPOSAL_SENT --> NEGOTIATION
  NEGOTIATION --> APPROVED
  APPROVED --> CONVERTED: Converter em campanha
  NEGOTIATION --> CONVERTED: Converter em campanha
  NEGOTIATION --> LOST
  LOST --> NEGOTIATION: reabrir
```

| Regra | Onde |
|---|---|
| Anunciante, credenciado, campanha, proposta e telas citados precisam ser da mesma empresa (senão `400`) | `src/features/propostas-e-contratos.js` (`ownedProfileId`, `ownedTerminalIds`) |
| Etapa "Convertida" só pela conversão; proposta perdida não converte; convertida é somente leitura e não pode ser excluída | `updateCommercialProposal`, `deleteCommercialProposal` |
| Pipeline estimado = propostas abertas (sem convertidas e perdidas); valor convertido em `converted_value_cents` | `listCommercialProposals` |
| Código do contrato sequencial por empresa e ano (`CTR-2026-0001`); índice único criado só se o banco não tiver códigos repetidos | `nextContractCode`, `src/db.js` |
| Status: rascunho → ativo/cancelado; ativo ↔ suspenso; ativo/suspenso → concluído/cancelado; concluído e cancelado são finais (`allowed_statuses` na API) | `CONTRACT_TRANSITIONS` |
| Renovação: novo contrato em rascunho no período seguinte (mesma duração e pacote, editáveis), vínculo `renewed_from_contract_id`, histórico nos dois, uma renovação por contrato | `POST /api/org/commercial/contracts/:id/renew` |
| Documento para PDF com a marca da empresa (proposta e contrato), textos em PT/EN/ES | `GET .../proposals/:id/document`, `GET .../contracts/:id/document` |
| Histórico de proposta e de contrato (`history_json`) | botão "Histórico" |

**Três números que nunca se misturam:** capacidade estimada do inventário (`/api/org/commercial/inventory`), programação contratada (`contracted_insertions` / `target_plays`) e exibição reportada pelo player (`playback_events` no período e nas telas do contrato).

**Limites:** sem faturamento, cobrança, assinatura eletrônica ou validação jurídica; a entrega conta os itens da playlist da campanha nas telas do contrato (não por arte individual); contrato em rascunho também mostra exibições do período, para planejamento.

### Validação integrada V3

A suíte comercial cobre a conversão, vinculação de contrato e campanha, publicação em telas autorizadas e métricas de reprodução. A navegação dos perfis comerciais foi validada na homologação local. Evidências e limitações constam no [registro da campanha](CAMPAIGN_PROGRESS.md).
