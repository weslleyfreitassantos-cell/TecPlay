# Próximos passos locais

## Ciclo atual — 20/12/2026

- Main atualizada para `e0f0e26` e reconciliada nos arquivos locais. Branch `codex/commercial-main-5ad13ed`, HEAD `5779605`, push `DISABLED`. Stashes e referência de backup preservados.
- Corrigida a perda de proof-of-play após troca de playlist. O servidor aceita a playlist anterior somente no intervalo de atribuição registrado para a mesma tela e empresa. A migração acrescenta `unassigned_at`; atribuições antigas sem término conhecido continuam sem comprovação histórica. Mídia removida da playlist também não pode ser comprovada por esse histórico.
- Corrigida a colisão de identificadores entre telas. O Player conta descartes definitivos e evita registrar o corpo de respostas HTTP nos logs. Erros de playlist inválida descartam apenas o evento afetado.
- Validação física no Lenovo TB310FU com APK debug isolado atualizado, SQLite em memória e ADB local. O servidor respondeu 408 e 429, trocou a playlist, gravou o evento e simulou perda da resposta com 503. O retry retornou 200 com `duplicate=true`. A fila terminou vazia. Evidência sanitizada em `docs/evidence/player-history-20261220.jsonl`. A rede física permaneceu ligada. O app de teste foi parado e o túnel removido.
- O worker comercial exige URL HTTPS e configuração explícita de assinatura. O Gradle recebe argumentos diretamente no Windows, e a verificação usa o JAR oficial do SDK. A execução do wrapper e a verificação da assinatura do APK debug passaram localmente. Nenhum release comercial foi assinado.
- Testes focados de histórico, isolamento, licenças, armazenamento e configuração passaram. `npm test` passou na segunda execução com 487 aprovados, 1 ignorado e 0 falhas. A primeira execução concorrente com Gradle falhou no teste de vídeo, que passou isoladamente. `gradlew.bat --offline testDebugUnitTest assembleDebug` passou.
- Chrome headless autenticado em ambiente isolado, viewport 375 × 812. Upload de logo e fundo do Studio e salvamento confirmados pela API. Largura do documento permaneceu em 375 px.
- Recuperação após reinício validada no Lenovo. O evento permaneceu nas preferências do app de teste após a parada, sincronizou após a abertura e foi removido da fila. O servidor reconheceu a repetição. Evidência em `docs/evidence/player-restart-20261220.jsonl`. O app de teste foi parado e o túnel removido.
- O Relat-rio não possui mapeamento único verificado para este repositório. Nenhuma proposta foi enfileirada.

## Bloqueio comercial e próxima ação

O proprietário precisa disponibilizar a chave oficial fora do clone e configurar `TECPLAY_SIGNING_PROPERTIES` com `storeFile`, `storePassword`, `keyAlias` e `keyPassword`, ou as quatro variáveis equivalentes. Configurar também `TECPLAY_PUBLIC_URL` HTTPS e o SDK Android. O worker confere o certificado oficial antes de disponibilizar o APK. Conferir `docs/ASSINATURA_ANDROID.md` e gerar e homologar o release localmente quando a chave estiver disponível. Não copiar segredos para o clone.

## Histórico dos ciclos anteriores

## Ciclo de 20/12/2026

- Main consultada em `f6bdbb6` e incorporada por reconciliação local de arquivos. HEAD `5779605`, branch `codex/commercial-main-5ad13ed`, push `DISABLED`. Stashes e referência de backup preservados.
- Validação física realizada no Lenovo TB310FU, com APK debug isolado `com.techplay.offlinecheck`, servidor SQLite em memória e túnel ADB local. O servidor injetou 408 e 429, gravou o evento e devolveu 503 para simular perda da resposta. A tentativa seguinte retornou 200 com `duplicate=true`. O mesmo identificador permaneceu na fila após 408/429 e desapareceu após o 200. A fila observada terminou vazia. Evidência sanitizada em `docs/evidence/player-offline-20261220.jsonl`.
- O teste simulou falhas HTTP no servidor local, sem desligar a rede do aparelho. O aplicativo de teste foi parado e o túnel removido. A instalação isolada permanece no tablet com seus dados de teste.
- A fila crescia sem limite durante indisponibilidade. Agora preserva os eventos existentes até 1.000 pendentes e contabiliza novos eventos recusados no contador local `dropped_playback_events`. A política limita armazenamento e implica perda de novos registros quando cheia. A validação física acima cobriu a recuperação abaixo do limite, antes dessa alteração. O limite foi validado por teste unitário.
- `npm test` passou com 482 aprovados, 1 ignorado e 0 falhas. `gradlew.bat --offline testDebugUnitTest` e `gradlew.bat --offline assembleDebug` passaram. APK gerado é debug local.
- Assinatura comercial indisponível. As variáveis de assinatura e URL pública não estão configuradas e o arquivo de fallback do worker não existe. Nenhum release assinado ou unsigned foi gerado.

## Próxima ação

1. O proprietário da chave deve configurar `TECPLAY_SIGNING_PROPERTIES` com arquivo externo ao clone contendo `storeFile`, `storePassword`, `keyAlias` e `keyPassword`, além de `TECPLAY_PUBLIC_URL` HTTPS. Conferir a impressão pública em `docs/ASSINATURA_ANDROID.md` com `apksigner`. Manter chave e senhas fora do repositório.
2. Com a configuração autorizada, gerar `assembleRelease` localmente e verificar certificado, package ID e versão antes de qualquer distribuição. A homologação do release comercial continua pendente.
3. Se necessário, repetir o teste físico com a variante atualizada, usando outro banco isolado. Não limpar dados do aplicativo instalado. Conferir também recuperação após reinício e comportamento de fila cheia em ambiente de teste.

### Correções anteriores
- Fila de proof-of-play do Android preserva eventos em HTTP 408 e 429 para nova tentativa. Respostas 401/403 continuam limpando a fila.
- Teste de regressão em PlaybackEventQueueTest.
- White Label: revisão autenticada em banco SQLite em memória. Prévia ampliada, tema claro e salvamento de cores foram verificados no navegador. Corrigida a validação do e-mail de suporte antes do envio, com mensagem junto ao campo em PT/EN/ES. Confirmados erro e salvamento após correção no navegador.
- SDK 35 e build-tools 35 disponíveis. `gradlew --offline assembleDebug` concluído com APK debug local. A assinatura comercial não está configurada nesta sessão.

### Revisão anterior em 375 px
- Main incorporada até `dc4fb3a` por patch local. HEAD e backups preservados.
- Evidência no navegador autenticado, SQLite em memória, viewport 375 × 812. A prévia desktop ampliada ficava reduzida à largura móvel. Agora usa uma tela de 680 px com rolagem horizontal e centralização inicial. Medidas observadas após a correção: estágio 357 px, área rolável 696 px, deslocamento inicial 170 px, documento sem overflow horizontal. A prévia Mobile também abriu corretamente.
- Alterados `public/styles.css`, `public/js/11-grupos-login-e-cores.js`, catálogo de traduções e teste de idiomas. Auditoria de idiomas com 1.472 rótulos e nenhuma tradução ausente; cinco testes direcionados aprovados.
- SDK 35 e build-tools 36 disponíveis. O worker gera `assembleRelease`, verifica certificado oficial com `apksigner` e metadados com `aapt2`. `TECPLAY_SIGNING_PROPERTIES` e variáveis alternativas de assinatura não configuradas; o arquivo de fallback do worker não existe neste host. Nenhuma assinatura comercial executada.

### Pendências de homologação
- A recuperação física com 408/429/503 e reinício do aplicativo foi validada nos ciclos seguintes. Builds comerciais assinados ainda exigem homologação específica.
- Homologar o release com a chave oficial conforme `docs/ASSINATURA_ANDROID.md`. Não compartilhar senhas ou copiar keystores para o clone.
- Antes de qualquer publicação autorizada, conferir assinatura, HTTPS e procedimento de migração em cópia isolada conforme docs/PROTOCOL_RELEASE.md.

## Qualificação dos 150 checkpoints — 20/12/2026

- Matriz individual em [TECPLAY_150_CHECKPOINT_LEDGER.md](TECPLAY_150_CHECKPOINT_LEDGER.md). Referência upstream/main d43686f reconciliada em arquivos locais, HEAD 5779605 mantido.
- Evidências e medições em [qualification-20261220.md](evidence/qualification-20261220.md). Diretório de empresas corrigido e conferido em Chrome local. Node final 490 aprovados, 1 ignorado, 0 falhas.
- HOLD para qualificação comercial. Audit ainda apresenta um alerta crítico e três altos na cadeia SQLite. A tentativa isolada de upgrade major não eliminou o crítico. Homologar a cadeia SQLite e connect-sqlite3 em conjunto antes de liberar.
- Pendem assinatura oficial, HTTPS autorizado, ensaios físicos prolongados e aceite comercial. A validação física anterior de fila e reinício permanece válida para o fluxo registrado.
- Próxima ação local ou autorizada é concluir os cenários DEFERRED da matriz e homologar o release com a chave oficial quando disponível. Push permanece desabilitado.
## Ciclo de correção — 20/12/2026

- Matriz revisada em [TECPLAY_150_CHECKPOINT_LEDGER.md](TECPLAY_150_CHECKPOINT_LEDGER.md). CX 28 PASS / 4 BLOCKED / 18 DEFERRED. CL 27 PASS / 1 FAIL / 4 BLOCKED / 18 DEFERRED. GM 19 PASS / 1 BLOCKED / 30 DEFERRED.
- CL-35 passou no inventário. CL-48 continua FAIL pelo risco de instalação da cadeia SQLite. A mitigação de runtime foi verificada nos fluxos exercitados. A correção completa exige homologação da cadeia nativa.
- CSV de relatórios corrigido. Node final 495 aprovados, 1 ignorado, 0 falhas. Gradle offline, APK debug e compilação Kotlin release passaram.
- Evidências em [qualification-cycle-20261220.md](evidence/qualification-cycle-20261220.md) e [dependency-audit-20261220.json](evidence/dependency-audit-20261220.json).
- HOLD. Próximas ações individuais na matriz. Assinatura oficial e homologação HTTPS dependem dos responsáveis. Push permanece DISABLED.

## Campanha de produto — 20/12/2026

- Inventário, jornadas, perfis, fontes comparativas e backlog em [TECPLAY_PRODUCT_CAMPAIGN.md](TECPLAY_PRODUCT_CAMPAIGN.md). Os 150 checkpoints seguem na [matriz](TECPLAY_150_CHECKPOINT_LEDGER.md).
- Corrigidos o HTTPS de domínio, a substituição de mídia, a leitura concorrente de manifestos e o foco dos diálogos comuns. A substituição preserva o arquivo anterior em falha de banco e atualiza a versão das playlists afetadas.
- Chrome local em 375, 390 e 1366 px registrou 54 renderizações sem overflow do documento ou exceções. Evidências na campanha. O Android não foi alterado neste ciclo.
- `npm test` final concluiu com 499 aprovados, 1 ignorado e 0 falhas. O teste concorrente cobre troca de playlist, manifesto e revogação durante espera.
- A auditoria mantém 1 crítico e 3 altos na cadeia SQLite. O teste de runtime passou e a tentativa compatível em cópia isolada não mudou o lockfile. **HOLD** permanece até homologar a cadeia, a assinatura oficial e HTTPS.
- Próxima ação local é completar os cenários ainda parciais da matriz, especialmente publicação concorrente, mídia e acessibilidade. Para release, obter a chave oficial pelo procedimento seguro e homologar HTTPS autorizado.
- O mapa exato do Relat-rio não resolveu este repositório. O relatório de memória local permanece como rascunho sem entidade; a prévia foi recusada e nenhuma proposta foi enfileirada.

## SQLite, assinatura e HTTPS — ciclo técnico

- CL-48 permanece FAIL. Audit atual e tentativa compatível isolada mantiveram a cadeia vulnerável. Runtime exercitado passou. Detalhes em [evidência](evidence/sqlite-signing-https-qualification-20261220.md).
- Node: 499 aprovados, 1 ignorado, 0 falhas; 26 testes focados aprovados. Nenhuma dependência alterada.
- HOLD. Homologar a substituição da cadeia nativa com instalação limpa Windows/Linux. Para assinatura, o responsável deve disponibilizar a chave oficial e a configuração segura, além da URL HTTPS autorizada. Para HTTPS, validar domínio, DNS, certificado, proxy e /health com autorização.

## CL-48 — experimento de driver

- A atualização isolada para sqlite3 6.0.1 passou npm ci, rebuild nativo Windows e 499 testes Node, mas manteve 1 crítico e 4 altos. O adaptador ainda usa sqlite3 5; o driver 6 também usa tar na faixa crítica. Nenhuma dependência foi alterada no clone principal.
- **FAIL / HOLD**. Homologar driver, adaptador e cadeia de instalação em conjunto, com Node 20 e builds Windows/Linux. Evidências e reprodução em [qualificação CL-48](evidence/cl48-qualification-20261220.md). Assinatura oficial e HTTPS continuam pendentes conforme o relatório anterior.
