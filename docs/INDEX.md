# Índice Central da Documentação — TecPlay

| Campo | Valor |
|---|---|
| **Finalidade** | Ponto de entrada único para localizar qualquer guia de produto, implantação, operação ou engenharia sem precisar conhecer a estrutura interna do repositório |
| **Última revisão** | 20/12/2026 |
| **Estado real** | Atualizado conforme implementação real da branch `codex/commercial-main-5ad13ed` |

---

## 1. Para Usuários Finais e Operadores de Conteúdo
- **[Guia do Usuário Final](USER_GUIDE.md)** — Primeiros passos, biblioteca de mídia, uso dos **17 templates de conteúdo e 8 coleções por segmento**, criação e ordenação de playlists, programação por faixa horária (dayparting em lote), publicação nas telas e exportação de relatórios white-label.

## 2. Para Administradores, Implantação e Demonstração Comercial
- **[Guia de Administração, Implantação e Demonstração Comercial](ADMIN_DEPLOYMENT_GUIDE.md)** — Cadastro de empresas e subempresas, perfis e permissões, gestão de licenças, personalização white-label e herança de marca, vinculação de telas e Player Android, operação da frota e **roteiros comerciais para 7 segmentos** usando o seeder isolado (`scripts/seed-commercial-demo.js`).

## 3. Para a Equipe Técnica e Engenharia
- **[Arquitetura Técnica Definitiva](TECHNICAL_ARCHITECTURE.md)** — Arquitetura modular (Node.js/Express + SQLite + Frontend bundle + Android Player), modelo de dados, motor de templates PNG (`SVG + sharp + QRCode`), fluxo de manifesto e sincronização offline, relatórios white-label, diagramas Mermaid e procedimentos de validação.
- **[Matriz de Rastreabilidade do Produto](PRODUCT_TRACEABILITY_MATRIX.md)** — Cruzamento completo entre funcionalidade, código (backend/frontend), tela, API, permissão, compatibilidade real com o Android Player, testes automatizados e estado real.

## 4. Estratégia, Suíte Comercial, BI, Audience e Módulos Planejados
- **[Suíte Modular TecPlay (Mídia, Ads, Audience, Analytics e Filas)](TECPLAY_COMMERCIAL_SUITE.md)** — Catálogo comercial/técnico integrado, matriz dos 9 perfis (incluindo Anunciante e Credenciado), fluxo de aprovação de campanhas, inventário, privacidade por design do TecPlay Audience e APIs de BI.
- **[TecPlay Filas — Especificação e Arquitetura](TECPLAY_FILAS_ARCHITECTURE.md)** — *(Status: **MVP web implementado localmente — ver §0**)* Especificação completa do módulo nativo de gerenciamento de filas, licenciamento separado das telas, conformidade legal brasileira, integração com mídia indoor e roadmap.
- **[Análise Competitiva e Diferenciais](COMPETITIVE_ANALYSIS.md)** — Comparativo factual de mercado e priorização de oportunidades comerciais.

## 4.1 Homologação local (V3)
- **[Guia de Administração — §Homologação local](ADMIN_DEPLOYMENT_GUIDE.md#homologação-local-com-cópia-mascarada-da-produção-v3)** — como a cópia da produção é obtida em modo leitura, mascarada, migrada só localmente e semeada com dados `[DEMO]`; contas, URLs e limites.
- Scripts: `scripts/homolog-prepare-local-copy.cjs` (cópia → máscara → migração → relatório) e `scripts/homolog-seed-demo.cjs` (dados sintéticos via API local).

## 5. Documentos Operacionais e Históricos (Referência Preservada)
| Documento | Papel | Estado |
|---|---|---|
| [CAMPAIGN_PROGRESS.md](CAMPAIGN_PROGRESS.md) | Diário persistente de progresso, decisões, ondas e evidências desta megacampanha | Ativo |
| [TECPLAY_150_CHECKPOINT_LEDGER.md](TECPLAY_150_CHECKPOINT_LEDGER.md) | Ledger histórico dos 150 checkpoints de qualificação | Histórico / Referência |
| [TECPLAY_PRODUCT_CAMPAIGN.md](TECPLAY_PRODUCT_CAMPAIGN.md) | Planejamento anterior da campanha de produto | Histórico / Referência |
| [evidence/uiux-review-20261220.md](evidence/uiux-review-20261220.md) | Revisão independente de UI/UX (20/12/2026) | Evidência preservada |
| [evidence/product-campaign-spec-20261220.md](evidence/product-campaign-spec-20261220.md) | Especificação base das frentes de templates e relatórios white-label | Evidência preservada (implementada nas Ondas 2–4) |
| [evidence/megacampaign-20261220/](evidence/megacampaign-20261220/) | Capturas sanitizadas da validação integrada V1 no Chrome | Evidência preservada |
| [evidence/megacampaign-v2-20261220/](evidence/megacampaign-v2-20261220/) | Capturas sanitizadas da validação integrada V2 no Chrome (reconciliado com `ecc5c11`) | Evidência atual |

### Continuidade da homologação V3

A revisão incorporada, as evidências e os limites do ambiente local estão no [registro da campanha](CAMPAIGN_PROGRESS.md#consolidação-v3--revisão-integrada-local). O Studio integrado está em `http://127.0.0.1:3211/`; os acessos sintéticos ficam fora do repositório.
