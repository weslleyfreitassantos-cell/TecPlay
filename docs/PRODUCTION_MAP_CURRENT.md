# Mapa do TecPlay legado e caminho de produção

Verificado em 14/12/2026. Escopo: repositório Old TecPlay em `tecplay-reconciled`; não descreve o TecPlay V9.

## Estado comprovado

- Checkout local nesta atualização: branch `codex/playlist-source-space`, baseada em `origin/main` `6b665d24b83668b9082a99ae087cb24d26752751`. As alterações desta branch seguem em revisão e ainda não foram integradas à produção.
- Origem: `weslleyfreitassantos-cell/TecPlay` (`origin`). `origin/main` inclui PR #90 e os PRs #91 (correção de traduções dinâmicas) e #92 (trial automático desativado).
- Produção confirmada por leitura somente: imagem `grupotec/techplay:release-6b665d2`, container `running/healthy`, volumes `/srv/grupotec/techplay/data=>/data` e `/srv/grupotec/techplay/artifacts=>/app/artifacts`. O endpoint local e o público `/health` responderam HTTP 200 com `status: ok`; a raiz pública também respondeu HTTP 200. Espaço livre observado: 33 GB. Esta evidência não substitui uma jornada autenticada pós-release.
- Nenhum código, banco, DNS ou container de produção foi alterado nesta atualização. A aplicação das mudanças permanece sujeita à aprovação de merge e à aprovação separada de publicação, conforme `AGENTS.md` e `docs/PROTOCOL_RELEASE.md`.

### Alterações locais aguardando revisão

- A branch reúne os refinamentos recentes do Studio e das playlists: paleta para empresa ativa, opção de ocultar seletor de idioma no login, prévia ampliada, preservação do rascunho de fundo durante uploads, ajustes de navegação e abas de fontes, além da exibição do domínio/DNS ativo com link HTTPS apenas quando verificado.
- A alteração de schema adiciona `show_login_language_picker` com padrão habilitado nas tabelas de identidade visual. A migration precisa ser exercitada numa cópia isolada do SQLite de produção antes da publicação.
- Validação local: `npm test` passou com 345 testes; revisão visual autenticada em desktop e viewport móvel de 375 px foi feita numa instância local com banco em memória e domínio sintético `.example`, sem overflow horizontal. A cópia consistente do SQLite de produção passou por `integrity_check` antes e depois: 38 tabelas, 1.458 registros, zero violações de FK; a migration adicionou somente `show_login_language_picker` nas duas tabelas esperadas, preservou as contagens e o conteúdo existente e aplicou o padrão `1`. Nenhum teste físico de Android foi executado para esta alteração.

## Mapa do produto

### Arquitetura e execução

- **Backend/API:** Node.js 20, Express 5, processo único em `src/server.js`. Ele configura sessão, middlewares, contexto comum e registra módulos de funções e rotas. A aplicação e o painel são servidos pelo mesmo processo.
- **Servidor por assunto:** 14 módulos em `src/features/` (contas/empresas, telas/aparelhos, licenças, mídias, playlists, notícias, módulos de conteúdo, diagramação/rodapé, marca, domínios, Google Drive, relatórios, Android e funções gerais); 22 arquivos em `src/routes/` preservam a ordem de registro e expõem 267 rotas.
- **Painel web:** HTML/CSS e JavaScript sem framework em `public/`. Os 11 arquivos `public/js/01…11-*.js` são concatenados em `/app.js` por `src/app-bundle.js`. `public/styles.css` contém o layout desktop/mobile. Textos devem permanecer em português, inglês e espanhol conforme `AGENTS.md` e `docs/UI_TRANSLATIONS.md`.
- **Player Android TV:** Kotlin em `TecPlayer/`; reprodução, boot automático, agendamento de itens, ajuste de vídeo, autenticação/heartbeat do dispositivo e fila local/offline. A assinatura release depende de chave externa ao repositório, documentada em `docs/ASSINATURA_ANDROID.md`.
- **Workers:** o trabalho assíncrono de APK é iniciado pelo próprio servidor (`src/android-build-worker.js`); não há serviço worker separado no compose de produção.

### Domínio e dados

- **Empresas/contas:** `customers`, `users`, `organizations`, `memberships` e links temporários de acesso. `SUPER_ADMIN` opera globalmente; `TENANT_ADMIN` é limitado ao `customer_id` da empresa.
- **Licenças e dispositivos:** `licenses`, `terminals`, `devices`, `activation_requests` e `terminal_playlist_assignments`. A ativação vincula terminal, licença e dispositivo numa transação; código temporário de 6 dígitos expira em 15 minutos. O estado online é calculado pelo heartbeat recente (60 segundos), não por flag permanente.
- **Conteúdo e programação:** `media_folders`, `media_assets`, `playlists`, itens, fontes/instâncias do Google Drive, recursos dos módulos, itens de notícias e eventos `playback_events`. Inclui sequência/blocos, campanhas, layouts por zonas, agenda por mídia, rodapé e proof-of-play.
- **Marca/domínios:** perfis White Label, branding do Studio e por empresa, herança de marca, domínios e configurações de login. Domínios verificados dependem de DNS e health check; subdomínios gerenciados usam o fluxo compartilhado descrito em `docs/cloudflare-managed-subdomains.md`.
- **Auditoria/segurança:** `audit_logs`, tokens de recuperação, identidades Google e credenciais de dispositivo. As decisões de autorização ficam no servidor; há isolamento por empresa nas rotas. Controles de SSRF, limites de tentativa, sessão e proteção de origem são descritos em `docs/SECURITY_HARDENING.md`.
- **Banco:** SQLite via `node:sqlite`; schema criado/atualizado por `src/db.js` com criação de tabelas e adições compatíveis (`addColumn`). Não há Postgres no produto legado.

### Arquivos persistentes e serviços de borda

- Compose de produção: `docker-compose.production.yml`, container `grupotec-techplay`, Node ouvindo em 3100 e publicado somente em `127.0.0.1:4310` no host.
- Dados persistentes: `/srv/grupotec/techplay/data` montado em `/data` (SQLite, mídias, branding e arquivos relacionados). Artefatos: `/srv/grupotec/techplay/artifacts` montado em `/app/artifacts` (inclui builds Android).
- O serviço entra na rede compartilhada `grupotec-domain-auth` para integração com o Caddy/TecCreche. Cloudflare/Worker encaminha o domínio canônico e subdomínios gerenciados; regras estão nos docs de domínios.
- Segredos de produção ficam no arquivo externo `/srv/grupotec/techplay/.env`, nunca no Git. O compose injeta URL/domínio e caminhos de volume.
- O health check do container consulta `/health`; a API também oferece liveness/readiness. O endpoint público agora retornou `database: local-sqlite`.

## Caminho de produção para uma próxima versão

O estado atual já está publicado. Para uma alteração nova, o caminho é:

1. **Partir da fonte atual:** manter este checkout histórico intacto; criar uma branch de trabalho a partir de `origin/main` (`6b665d2` na verificação). Não tentar publicar novamente a branch local antiga: seu conteúdo já foi integrado.
2. **Implementar em escopo pequeno:** manter regras de tenant, trilha de auditoria e traduções PT/EN/ES no mesmo conjunto de mudanças. Segredos, bancos, `data/`, `artifacts/` e keystores não entram no commit.
3. **Validar antes do PR:** `npm ci`; `npm test`; quando tocar `TecPlayer/`, compilar APK debug e rodar os testes Android; quando tocar telas, revisar navegador em desktop e 375 px nos três idiomas; executar o scanner de segredos. Preservar resultados existentes e registrar falhas ambientais separadamente.
4. **Revisão e aprovação:** push só da branch solicitada, PR com CI verde, revisar diff e obter aprovação antes do merge. Depois do merge, confirmar que `origin/main` contém o SHA aprovado. O workflow atual em `.github/workflows/ci.yml` executa `npm ci` e `npm test`; ele não faz deploy automático.
5. **Artefato ligado ao SHA:** construir/publicar somente a partir do SHA aprovado em `main`, gerar tag imutável (ex.: `release-<sha-curto>`) e registrar artefato, build, testes e rollback. Não usar arquivos locais soltos.
6. **Preparação antes de alterar produção:** confirmar janela e aprovação específica; verificar backup recuperável de SQLite e de mídia/branding; confirmar espaço, volumes e imagem anterior; preservar `.env`, sessões e a rede externa. Nenhuma migração ou alteração de DNS deve ser presumida.
7. **Publicação aprovada:** seguir o procedimento operacional autorizado para atualizar o container a partir do artefato imutável. Não editar código ou arquivos diretamente na VPS. O protocolo exige manter a imagem anterior identificada para rollback.
8. **Pós-publicação:** conferir `/health`, login e uma jornada de tenant, telas/heartbeat, mídia e playlist, domínio/HTTPS, logs sem segredos e persistência após reinício controlado. Registrar SHA, tag, horário, evidências e resultado. Fazer rollback apenas para imagem versionada se os critérios falharem.

## Pendências e limites conhecidos

- **APK comercial e GPS físico:** permanecem pendentes conforme a instrução do proprietário. Não declarar assinatura comercial nem coleta/execução GPS física validada; usar apenas o dispositivo aprovado para essa validação.
- **Login Google real:** o protocolo de release registra teste de autenticação real como pendência de qualificação. O HTTP 200 desta verificação não cobre OAuth nem uma sessão nova.
- **Backup recorrente e restauração:** há backup e checksum registrados no dossiê da publicação anterior; a periodicidade e um novo drill não foram verificados nesta sessão. Confirmar isso antes de ampliar a operação.
- **Pipeline:** CI automatiza testes, mas não há workflow de CD no repositório. A publicação depende do procedimento autorizado após aprovação humana.
- **Próxima release:** não há alteração local inédita nesta branch. Para uma nova publicação, primeiro é necessário especificar a mudança ou requisito pendente; não existe commit extra a promover neste momento.

## Evidências consultadas

`AGENTS.md`, `docs/PROTOCOL_RELEASE.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY_HARDENING.md`, `docs/ASSINATURA_ANDROID.md`, `docs/custom-domain-routing.md`, `docs/cloudflare-managed-subdomains.md`, `docker-compose.production.yml`, `Dockerfile.production`, `.github/workflows/ci.yml`, `src/server.js`, `src/db.js`, estrutura `src/features/`, `src/routes/`, `public/js/` e `TecPlayer/`; estado Git após `fetch`; GETs públicos somente leitura em `/health` e `/`.

## Runbook detalhado

O procedimento passo a passo de release, backup, instalação, smoke e rollback está em [DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md).

\n