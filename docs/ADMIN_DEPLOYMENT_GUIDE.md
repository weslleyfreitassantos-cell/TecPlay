# Guia de Administração, Implantação e Demonstração Comercial — TecPlay

| Campo | Valor |
|---|---|
| **Público-alvo** | Administradores de conta, equipe de implantação/suporte e time comercial |
| **Última revisão** | 20/12/2026 |
| **Documentos complementares** | [INDEX.md](INDEX.md), [USER_GUIDE.md](USER_GUIDE.md), [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md), [TECPLAY_FILAS_ARCHITECTURE.md](TECPLAY_FILAS_ARCHITECTURE.md) |

---

## 1. Implantação de Empresas, Subempresas e Permissões
1. **Estrutura organizacional:** o Super Admin cria empresas raiz (`CUSTOMER`) e aloca licenças. O Administrador da empresa pode criar **subempresas vinculadas (`LINKED`)** em **Empresas vinculadas**, distribuindo licenças dentro do próprio escopo.
2. **Perfis de usuário:**
   - **Super Admin:** gestão global da plataforma, auditoria e todas as empresas.
   - **Administrador da empresa (`ADMIN`):** gerencia subempresas, usuários, licenças, telas, domínio, personalização white-label e aplicativo personalizado.
   - **Editor (`EDITOR`):** opera biblioteca de mídias, templates, notícias e playlists conforme as permissões da empresa.
3. **Permissões granulares (`organization_permissions`):** revise especialmente `reports.view` e `reports.export` — desativar `reports.export` bloqueia no servidor (`403`) o download de CSV e desabilita a exportação na interface.

---

## 2. Configuração White-Label e Herança de Marca
Em **Personalização** (ou **White-Label** dentro de uma empresa):
- Configure **Logo do Studio**, **Logo de Login**, **Favicon**, **Cor principal (`studio_primary_color`)**, **Título do site**, **Fundo do login** e **E-mail de suporte**.
- **Herança automática:** subempresas podem herdar a identidade visual da empresa matriz via `organization_branding_inheritance`. Quando herdada, a marca é propagada automaticamente para:
  1. Tela de login e cabeçalho do Studio (inclusive sob domínio próprio verificado);
  2. **Relatórios White-Label** (cabeçalho, cor de destaque, logo e suporte no PDF/CSV);
  3. **Templates de Conteúdo** (quando o operador marca "Aplicar identidade da empresa");
  4. **Aplicativo Android Personalizado** (quando habilitado no fluxo de build).
- **Regra de consistência:** nunca duplique configurações de marca — todas as telas consomem a mesma fonte (`resolveOrganizationBranding`).

---

## 3. Instalação do Player Android e Operação da Frota
1. Instale o APK do TecPlayer na Android TV ou TV Box.
2. Ao abrir pela primeira vez, o Player exibe um **código de ativação temporário** (válido por 15 minutos).
3. No Studio, acesse **Telas → Ativar tela**, informe o código, dê um nome identificável à tela (ex.: `TV Vitrine Loja 01`) e vincule a uma licença disponível.
4. Em **Telas**, utilize a busca por nome (`Buscar tela`), o timestamp de **Última comunicação** (reconciliado da `main` oficial `ecc5c11`) e a barra de prontidão da frota (**Todas · Online · Offline · Sem playlist**) para localizar rapidamente TVs sem programação ou que nunca conectaram, conferindo também a **versão do app (`vX.Y.Z`)**.
5. **Reprodução offline:** o Player armazena mídias (incluindo todos os **17 templates PNG**) em cache persistente com validade de 30 dias e enfileira eventos de reprodução localmente até a internet retornar.

---

## 4. Preparação e Execução de Demonstração Comercial Local

O TecPlay inclui um script dedicado que gera um ambiente **100% sintético e isolado**, sem tocar no banco real (`data/techplay.db`):

```powershell
node scripts/seed-commercial-demo.js
```

O comando cria:
- Banco descartável em `data/demo-commercial.db` e mídias sintéticas em `data/demo-media/`.
- Empresa `TecPlay Demo Comercial (Sintético)` com marca verde-petróleo (`#0F766E`).
- Credenciais sintéticas:
  - **Gestor / Admin Demo:** `demo@tecplay.local` / `DemoTecPlay2026!`
  - **Portal do Credenciado (Agência Demo):** `parceiro-demo@tecplay.local` / `DemoTecPlay2026!`
  - **Portal do Anunciante (Cafeteria Demo):** `anunciante-demo@tecplay.local` / `DemoTecPlay2026!`
- 5 templates profissionais renderizados (Comunicado, Promoção, Cardápio Digital, Previsão do Tempo e Orientações Clínicas), 2 playlists com dayparting em lote, 3 telas simuladas (2 online + 1 offline para alertas operacionais), 3 campanhas comerciais (ativa, em aprovação e vencendo em breve), histórico sintético de 10 dias de exibição e 7 dias de laboratório sintético de audiência.

Para iniciar o servidor apontando para o ambiente demonstrativo:
```powershell
$env:DB_PATH="data/demo-commercial.db"; $env:MEDIA_DATA_DIR="data/demo-media"; node src/server.js
```

> **Separação comercial obrigatória:** durante demonstrações, apresente como **disponíveis hoje** apenas as funcionalidades listadas como implementadas na [Matriz de Rastreabilidade](PRODUCT_TRACEABILITY_MATRIX.md). Apresente o **TecPlay Filas** exclusivamente como **módulo adicional planejado** (contratado à parte das licenças de telas).

### 4.1 Roteiros de Demonstração por Segmento (7 Segmentos)

| Segmento | Foco da demonstração (5–10 min) | Recursos reais em destaque |
|---|---|---|
| **1. Mídia Publicitária / Agências DOOH** | Multiempresa, White-Label e prestação de contas ao anunciante | Subempresas + Herança de Marca + Relatório White-Label (PDF A4 com logo da agência, tempo total exibido, status de sincronização e CSV) |
| **2. Comunicação Corporativa** | Agilidade de RH e endomarketing sem designer | Templates *Comunicado Institucional*, *Aniversariantes* e *Indicadores Corporativos* + publicação instantânea em grupo de telas |
| **3. Varejo e Alimentação** | Troca rápida de preços e ofertas por horário | Templates *Promoção De/Por com QR Code* e *Cardápio Digital* + *Dayparting em lote* (manhã/almoço/happy hour) |
| **4. Saúde (Clínicas e Laboratórios)** | Acolhimento na sala de espera + futuro upsell de filas | Template *Boas-vindas* + *Previsão do tempo* + operação offline + apresentação conceitual do módulo planejado **TecPlay Filas** |
| **5. Educação (Escolas e Faculdades)** | Agenda acadêmica e avisos em corredores | Templates *Agenda de Eventos*, *Curiosidade / Você Sabia* e *Data Comemorativa* em telas 16:9 e totens 9:16 |
| **6. Recepções e Condomínios** | Credibilidade visual e orientação imediata | *Boas-vindas e Recepção* + *Chamada QR Code* (Wi-Fi/atendimento) + *Previsão do tempo* |
| **7. Redes e Franquias** | Governança central com autonomia controlada por filial | Hierarquia Matriz → Filiais, filtros de frota (`Offline` / `Sem playlist`), alertas no Dashboard e herança de marca |

---

## Homologação local com cópia mascarada da produção (V3)

Objetivo: avaliar a versão local com dados reais de estrutura (empresas, telas, playlists) **sem tocar a produção, players reais, campanhas, licenças ou notificações**.

1. **Snapshot somente leitura** (mecanismo do [DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md) §5, sem gravar nada na VPS): a origem é aberta com `mode=ro`, copiada pela API de backup do SQLite para a memória e enviada direto pelo SSH para uma pasta **fora do repositório**. Mídias não são copiadas.
2. **Máscara + migração local:** `node scripts/homolog-prepare-local-copy.cjs --source <snapshot.db> --target <pasta-fora-do-repo>/techplay-homolog.db`
   - recusa destino dentro do repositório e nunca sobrescreve;
   - troca nomes/e-mails de usuários (`usuario-NN@homolog.local`, `superadmin@homolog.local`) e define uma senha local única; apaga links de acesso, tokens de senha, handoffs e identidades Google; invalida tokens de agente e segredos de aparelhos; limpa IPs; troca domínios por `dominio-N.homolog.test`; arredonda coordenadas das telas; varre todos os textos atrás de e-mails, IPs e domínios restantes;
   - aplica as evoluções de schema **só na cópia** (mesmo caminho de inicialização do servidor) e grava `*.report.json` (integridade antes/depois, FKs, tabelas e índices novos, contagens) e `*.accounts.txt` (contas locais).
3. **Configuração isolada** (`homolog.env` fora do repositório, usado com `DOTENV_CONFIG_PATH`): `NODE_ENV=development` (sem verificação automática de domínio), `HOST=127.0.0.1`, porta própria, banco e pastas de mídia/marca locais, segredo de sessão novo, SMTP e Google vazios, `TECREDES_BASE_URL=http://127.0.0.1:9` (porta fechada: nada sai para o serviço externo).
4. **Dados de demonstração:** `node scripts/homolog-seed-demo.cjs --base http://127.0.0.1:<porta> --db <banco>` cria a empresa `[DEMO] Rede Varejo Demonstração`, separada dos dados copiados, pelas APIs reais: telas e aparelhos sintéticos, atendente, anunciante e credenciado com portal, templates, propostas em várias etapas, conversão, contratos (ativo, concluído e renovado), campanha publicada, exibições sintéticas (só nessa empresa), Audience em laboratório sintético, TecPlay Filas com painel e atendimentos, visão salva no BI.
5. **Descarte:** ao terminar a avaliação, pare o servidor e apague a pasta de homologação (snapshot, cópia e `.env`), conforme `AGENTS.md`.

Use `127.0.0.1` (não `localhost`) para não misturar cookies com outros servidores locais.

### Ambiente V3 integrado

A instância integrada usa `http://127.0.0.1:3211/` e uma cópia separada do banco mascarado em `homolog-20261220/runtime-v3-local/techplay-v3.db`. Os acessos demonstrativos estão em `demo-access.txt` nessa pasta externa. Preserve o backup anterior e não reutilize esta configuração em produção. O inicializador local está em `runtime-v3-local/start.cjs`. Veja [o registro da campanha](CAMPAIGN_PROGRESS.md) para resultados e pendências.

## Perfis e o que cada um enxerga (conferido em 21/12/2026)
| Perfil | Vê | Não vê (403) |
|---|---|---|
| Super Admin | Todas as empresas; assinatura do Filas; distribuição de templates | — |
| Administrador da empresa | Tudo da empresa, Power BI (cadastra), Filas (configura), usuários | Dados de outras empresas |
| Editor / atendente | Playlists, biblioteca, Filas (opera), relatórios, Power BI (só lê) | Usuários da empresa; configuração das filas |
| Anunciante | Seu BI, suas campanhas, audiência e relatórios | `/api/studio/*` (frota, licenças, aparelhos), Filas, Power BI, playlists, mídia |
| Credenciado | Anunciantes e campanhas vinculados, inventário das telas do seu escopo | Relatório de telas e de licenças, `/api/studio/*`, Filas, Power BI |
