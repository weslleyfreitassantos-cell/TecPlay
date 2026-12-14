# Fase 2 — Estado de execução

Atualizado em 2026-09-06.

## Concluído

- Fase 1 preservada; testes anteriores verdes.
- Tabelas `white_label_profiles` e `android_build_jobs` criadas em `src/db.js`.
- Índice de histórico de builds criado.
- `src/db.js`, `src/server.js` e `public/app.js` passam em verificação sintática.

## Em execução

- Marco 1: CONCLUÍDO — perfil, restore-default e listagem inicial de builds implementados.
- Marco 2: CONCLUÍDO — uploads específicos isolados, logo regenera somente DERIVED, CUSTOM preservado, CUSTOM→DERIVED isolado, restore-default e isolamento físico entre organizações validados.

## Próximo marco exato

- Marco 3: IMPLEMENTADO — validação visual manual autenticada ainda pendente; navegação e primeira tela White Label adicionadas ao Studio, com identidade, uploads, derivados, restore, preview básico e histórico de builds conectados aos endpoints reais.
- UX White Label reorganizada: logo é a ação principal; derivados ficam agrupados em “Gerados automaticamente”; personalizações avançadas ficam recolhidas; cores exibem picker + HEX; previews, estados e histórico receberam hierarquia visual melhorada. Marco 3 continua pendente de validação manual de upload.
- Preview White Label passou a renderizar os arquivos reais por rota autenticada e isolada por organização, com fallback amigável e sem expor paths/filenames internos. Suíte atual: 66/66.
- Correção dos previews homologada: a causa dos 404 era o processo local do Studio ainda estar carregado antes da nova rota. Após reinício controlado, logo/icon/banner/splash responderam 200 com image/png para IDs normalizado e interno; containment, tipo inválido e acesso sem autenticação foram cobertos. Suíte atual: 67/67.
- Identidade automática ampliada: cores principal/fundo orientam o preview e o loading; PNG com alpha é preservado; fundos uniformes recebem análise revisável com original preservado, candidato transparente e aplicação/restauração reversível; derivados respeitam a fonte escolhida sem alterar CUSTOM. MainActivity ganhou splash/loading indeterminado com logo, fundo e accent configuráveis, sem percentual inventado. Suíte atual: 70/70; compilação Kotlin debug OK. Marco 3 permanece pendente de validação visual final.
- Preview do splash no Studio também exibe a linha indeterminada animada na cor principal, sem substituir o asset real nem associar essa visualização à geração de APK.
- Marco 4: CONCLUÍDO — core Android parametrizado por propriedades Gradle, launcher Android TV configurado, e três builds técnicos preservados e inspecionados.
- Marco 5: CONCLUÍDO — identidade oficial final criada fora do projeto, configuração externa persistente validada em novo processo, e releases Tec Play/Coca-Cola assinados e verificados.
- Marco 6: EM ANDAMENTO — worker agora copia assets validados do snapshot, executa Gradle em workspace isolado, valida assinatura/fingerprint e metadata Android TV antes de SUCCESS, persiste artifact/hash e expõe detalhes/download; teste de criação QUEUED, snapshot e duplicidade adicionado.

## Próxima ação exata

- Próxima ação: adicionar testes específicos do worker e executar builds ponta a ponta pelo endpoint, incluindo polling, download e recovery.

## Evidências recentes

- `tests/white-label-assets.test.js` contém testes multipart reais.
- `npm test`: 63/63 aprovados após a cobertura inicial do worker.
- Artefatos Android preservados em `TecPlayer/artifacts/android/validation/`: `tec-play-debug.apk`, `coca-cola-debug.apk`, `tec-play-debug-2.apk`.
- Tec Play: `com.techplay.tecplayer`, label `Tec Play`, `LEANBACK_LAUNCHER` OK.
- Coca-Cola: `br.com.tecplay.cocacola`, label `Coca-Cola`, `LEANBACK_LAUNCHER` OK.
- SHA-256: Tec Play `F7F98B4C01AED4E99504A72553A2F406F89502F17AF3980914E6062174B3D392`; Coca-Cola `5C93D034E363EB24DB8F07E2E5B1B64B91CE5E90122A2C1091C24994663287E4`.
- Warnings não bloqueantes: SDK XML versão 4 e warning de tipo em `MainActivity.kt`.
- Keystore release: `C:\Users\Weslley\.tecplay\signing\tecplay-release.jks`; não registrar passwords.
- Keystore oficial: `C:\Users\Weslley\.tecplay\signing\tecplay-release-final.jks`; alternativas anteriores estão em quarentena.
- Tec Play release: `TecPlayer/artifacts/android/validation/tec-play-release.apk`, 638871 bytes, SHA-256 `D13FEFA0D19DCAD7B3789256B6F2532C5DB4E220FC00080B7F00A791BCDE82EA`.
- Coca-Cola release: `TecPlayer/artifacts/android/validation/coca-cola-release.apk`, SHA-256 `0D0A6A87FA2559A7BE0277F15A40CB9527C9C0203A511C1AEAF1F7A9B2DDEB6D`.
- Certificado release: SHA-256 `52:33:C9:CD:A4:76:B3:44:DD:67:95:FE:18:86:92:64:1A:5A:54:D7:87:BD:DD:EE:0A:7D:FE:31:8B:70:82:5C`; `apksigner verify` v1/v2 OK nos dois APKs.
- Storage temporário por organização usado nos testes.

## Homologação real do Marco 6 — 2026-09-06

- Correções operacionais: o endpoint agora aciona o worker após criar QUEUED; execução de `.bat` no Windows usa `cmd.exe`; encerramento do worker tolera banco fechado; primeiro SUCCESS bloqueia `application_id`.
- Tec Play via endpoint: job `6c32e58f-91ba-4aeb-928a-2658f66e3429`, `BUILDING → SUCCESS`, pacote `com.techplay.tecplayer`, `1.0.101`/101, 638878 bytes, SHA artifact/download `3D3922478A2E56EBCA6B285210A5BA888C2F40825BAF6936340FD06C9D6E4790`.
- Coca-Cola via endpoint: job `20adb54a-2acc-4471-9043-40e0b52efe56`, `BUILDING → SUCCESS`, pacote `br.com.tecplay.cocacola`, `1.0.101`/101, 638914 bytes, SHA artifact/download `7978C921E2ABA705467EBA101F7EC22E598C67E4AD78C3DD70C3754936D53B90`.
- Ambos passaram por assinatura oficial, fingerprint, metadata e `LEANBACK_LAUNCHER`; downloads foram auditados. Os hashes dos dois APKs são diferentes.
- Suíte automatizada: 64/64 aprovados, incluindo contrato de lock do applicationId.
- `npm audit --omit=dev`: 7 vulnerabilidades transitivas reportadas (2 low, 4 high, 1 critical); não foi executado `npm audit fix --force`.

## Limitações ainda não homologadas

- Polling visual sem refresh, concorrência de dois builds, recovery/restart persistente e validação manual autenticada do Marco 3 ainda não foram comprovados nesta execução.

## Restrições

- Não alterar `CC-000001`, terminal Casa, device_uuid ou APK instalado.
- Não executar `adb install`/`adb uninstall`.
- Não iniciar Fase 3.

## Atualização de homologação — 2026-09-06

- Polling técnico da UI implementado em public/app.js: consulta a cada 3s e encerra em SUCCESS/FAILED; validação visual manual ainda pendente.
- Teste de lock do applicationId mantido; 
pm test: 64/64.
- Concorrência real/automatizada, recovery de BUILDING e restart persistente ainda não foram declarados homologados.


- Teste automatizado de recovery adicionado: BUILDING stale é convertido em FAILED no startup, com inished_at e rror_summary; suíte final desta execução: 65/65.
- Concorrência real entre dois builds e restart persistente usando os jobs homologados continuam pendentes de prova formal.


## Última verificação — 2026-09-06

- Sintaxe de db/server/frontend: OK.
- 
pm test: 65/65.
- 
pm audit --omit=dev: mesmas 7 vulnerabilidades transitivas; correção proposta exige breaking change (sqlite3@6.0.1), não aplicada.
- Não foi declarado Marco 6 concluído: concorrência real entre dois jobs e restart/download pós-restart dos jobs persistentes ainda não foram comprovados.
- Marco 3 permanece IMPLEMENTADO — VALIDAÇÃO VISUAL AUTENTICADA PENDENTE.


## Homologação operacional concluída — 2026-09-06

- Concorrência real com worker: OK. Job A 4822a96-3934-4eab-ac37-a19fbf15da55 (BUILDING → SUCCESS); Job B 3b3a1c4-2652-4ae2-9721-3637bdb574f6 permaneceu QUEUED enquanto A executava e depois entrou automaticamente em BUILDING → SUCCESS. Máximo simultâneo: 1.
- Restart real em banco persistente temporário: OK. Ambos os jobs permaneceram SUCCESS, artifacts e hashes persistiram.
- Downloads pós-restart: OK. A SHA baixada bateu com a persistida para A (F7EBB193B51F16A853E4A43C77DBC132F97F26F3CB9B878A980E28F2492385F7) e B (15CAD7F8AF7B2438833A527D79C6FB1359DF855E7FADD43A895F16DBA2BC7779).
- A prova usou fixtures isoladas; Tec Play/Coca-Cola reais não foram alterados.
- Marco 3 continua pendente de validação visual autenticada.


## Verificação dos jobs reais — 2026-09-06

- A consulta segura ao data/techplay.db local real retornou zero registros em ndroid_build_jobs.
- Portanto, os IDs 6c32e58f-91ba-4aeb-928a-2658f66e3429 e 20adb54a-2acc-4471-9043-40e0b52efe56 pertencem às execuções isoladas/in-memory anteriores e não estão persistidos no banco real atual.
- Não foi feito restart/download desses IDs no banco real e nenhum registro foi fabricado ou inserido para simular a prova.
- Marco 6 permanece operacionalmente homologado em fixtures persistentes, mas a prova específica de restart dos jobs reais está bloqueada pela ausência dos registros no banco real.


## Bloqueio da prova persistente real — 2026-09-06

- data/techplay.db foi inspecionado sem alterações: existem Coca-Cola e Pepsi, mas nenhum white_label_profile configurado e ndroid_build_jobs está vazio.
- Não há perfil seguro de homologação disponível no banco real.
- A criação de organização/perfil de teste exigiria autorização explícita; não foi feita para evitar alterar dados reais silenciosamente.
- Marco 6 permanece em andamento por esse bloqueio de escopo, apesar do worker e das fixtures persistentes estarem homologados.


## Marco 6 concluído — 2026-09-06

- Organização autorizada criada no banco real: TecPlay Homologação (customer-bac152b3-4777-4151-abb3-f17a6e8493a2).
- Job persistente real pelo endpoint: b3b57bc-797f-48c8-bab3-6aa975c96369.
- Fluxo observado: BUILDING → SUCCESS.
- Application ID: r.com.tecplay.homologacao; version 1.0.0/1.
- Artifact: rtifacts/android/tecplay-homologacao/1.0.0/TecPlay-Homologa-o-v1.0.0.apk; 638894 bytes.
- SHA artifact: BBDB63C3FFDED71614971DDC3AD0A54DDAFAF27B5C7405670F2C08D7B813AEAE.
- Download antes e depois do restart: SHA idêntica ao artifact.
- Restart real do Studio usando o mesmo data/techplay.db: SUCCESS, artifact, histórico e pplication_id_locked_at persistiram.
- Marco 6: CONCLUÍDO.
- Fase 2: TECNICAMENTE CONCLUÍDA; pendência única: validação visual manual autenticada do Marco 3.

## Ajustes finais de configuração e navegação — 2026-09-06

- White Label agora sinaliza alterações não salvas, atualiza a prévia localmente ao editar as cores e confirma a persistência após salvar/recarregar.
- O contexto da organização é dinâmico na tela de detalhes; o subtítulo não usa mais o texto fixo “Ambiente Pepsi”.
- Navegação e logout invalidam atualizações tardias do polling de build para evitar retorno indevido à tela White Label ou troca de organização.
- A remoção automática de fundo continua revisável e reversível, preservando o original.
- Suíte final: 72/72 aprovados, incluindo persistência de identidade, preview dinâmico e regeneração seletiva dos derivados.
- Validação visual local executada em TecPlay Homologação: cores alteradas refletiram imediatamente no preview, “Salvar cores” persistiu após refresh e os valores de homologação foram restaurados.
- Banner e splash usam composição dinâmica com a logo transparente no preview; assets CUSTOM permanecem preservados.
- White Label simplificado para logo, cores e um único Preview do aplicativo; Gerados automaticamente, Personalizações avançadas e revisão de transparência separada foram removidos da experiência visual.
- Ações de logo ficaram concentradas no próprio bloco, com Salvar logo e dirty state independente das cores.
- Suíte final: 73/73 aprovados, incluindo contrato de UI da White Label.
- Studio limpo: Player Simulator, Regra de conectividade, Abrir Player Simulator, Ambiente local e Banco SQLite isolado removidos da UI; rota interna e heartbeat real preservados.
- Validação visual da Visão Geral confirmou sidebar somente com funcionalidades do produto e resumo operacional sem card técnico.
- Suíte final: 74/74 aprovados, incluindo contrato de limpeza da UI e preservação do endpoint de heartbeat.
- Marco 3 continua pendente somente de validação visual final pelo usuário no fluxo homologado; nenhum APK foi gerado nesta etapa.

## Ajuste de navegação lista → detalhe → lista — 2026-09-06

- Botão `← Voltar` adicionado no topo esquerdo do detalhe de organização e da tela Aplicativo / White Label.
- Retorno usa navegação interna explícita para a lista de origem; não usa `history.back()` nem recarrega a página.
- Scroll da lista é preservado quando tecnicamente disponível.
- Contexto de organização, nome, aba e target residual são limpos antes do retorno.
- Sidebar permanece em `Clientes` quando a origem é a lista de clientes; o retorno de empresas vinculadas preserva sua lista de origem.
- Título duplicado da tela White Label removido do conteúdo; permanece no cabeçalho global.
- Validação visual autenticada no Studio local: Coca-Cola → Aplicativo / White Label → `← Voltar` → lista de Clientes, sem cair em Visão Geral.
- `node --check public/app.js`, `node --check src/server.js` e `node --check src/db.js`: OK.
- Suíte final: 76/76 aprovados.
- Marco 3 continua `PENDENTE DE VALIDAÇÃO VISUAL FINAL` pelo usuário; não iniciar Fase 3.

## Correção da análise automática de logo — 2026-09-06

- O upload de logo agora executa o fluxo completo no próprio handler de mudança: preview local, `Analisando logo…`, upload, análise de fundo e aplicação automática do candidato transparente quando a confiança é alta.
- Alpha nativo é preservado sem remoção; o original continua armazenado e a fonte transparente é reversível por `Usar original`.
- Fundos preto e branco conectados às bordas foram cobertos por teste automatizado: o candidato recebe alpha transparente, o original não é sobrescrito e os derivados são regenerados a partir da fonte ativa.
- A validação visual autenticada em TecPlay Homologação exibiu `Analisando logo…`, depois `Fundo removido automaticamente`, com `Salvar logo` habilitado. O preview deixou de usar o retângulo de fundo como fonte ativa.
- O botão de retorno foi padronizado para `← Voltar`; a navegação retorna à lista de Clientes e não cai em Visão Geral.
- O caso ambíguo também foi coberto: quando a confiança é baixa, a análise retorna `ORIGINAL`, não cria candidato transparente e mantém a fonte original ativa.
- `node --check public/app.js`, `node --check src/server.js` e `node --check src/db.js`: OK.
- Suíte final: 79/79 aprovados.
- Marco 3 permanece `PENDENTE DE VALIDAÇÃO VISUAL FINAL` pelo usuário. Não iniciar Fase 3.

## Refinamento do fundo colorido e ajustes de UX — 2026-09-06

- A heurística de remoção de fundo foi ampliada para aceitar variações contínuas e gradientes simples conectados às bordas, usando coerência de cantos, distância média, variação máxima, suavidade da borda e flood-fill externo com tolerância adaptativa.
- A logo eMedia com fundo azul/gradiente agora é classificada como `REMOVABLE`, gera PNG transparente e mantém o upload original preservado.
- O caso ambíguo continua retornando `ORIGINAL`, sem candidato transparente automático.
- Validação visual em `TecPlay Homologação`: `Analisando logo…` → `Fundo removido automaticamente` → `Salvar logo` habilitado; após salvar, preview sem o bloco azul e sem toast verde visível.
- Toasts de sucesso/informativos ficam ocultos no contexto White Label; erros continuam visíveis.
- Rerenders da White Label capturam e restauram a posição vertical, preservando o scroll ao trocar/salvar logo e ao salvar cores.
- Botão de navegação permanece `← Voltar`, retornando para Clientes sem cair em Visão Geral.
- `node --check src/db.js`, `node --check src/server.js` e `node --check public/app.js`: OK.
- Suíte final: 81/81 aprovados.
- Nenhuma alteração em worker, Gradle, signing, keystore, fila de builds, Marco 6, Stick Casa ou `CC-000001`.
- Marco 3 continua `PENDENTE DE VALIDAÇÃO VISUAL FINAL`; não iniciar Fase 3.

## Playlists, analytics e mapa — 2026-09-06

- Menu Playlists adicionado ao Studio com CRUD de playlists, duplicação, exclusão protegida, editor de itens, upload por seleção/drag and drop e reordenação HTML5.
- Biblioteca local de media assets implementada para PNG, JPG/JPEG, WEBP e MP4, com hash SHA-256, deduplicação por organização, storage local isolado e validação de MIME/extensão/tamanho/path containment.
- Associação de uma playlist ativa por terminal implementada, inclusive para terminal offline, com remoção de associação, auditoria e manifesto autenticado para o player.
- Dashboard atualizado com métricas reais, gráfico Chart.js, mapa MapLibre/OpenFreeMap configurável, pins, popups, fit bounds, clustering e fallback local quando o provider não estiver disponível.
- Localização manual de terminal implementada com latitude/longitude validadas, label, mini-mapa clicável e fallback seguro para entrada manual.
- Isolamento multi-tenant validado para playlists, mídias, assignments, manifestos e localização; rotas parent→child usam os guards existentes.
- Android, MainActivity, reprodução, worker, signing, White Label Android, R2/Cloudflare e deploy não foram alterados nesta etapa.
- `node --check src/db.js`, `node --check src/server.js`, `node --check public/app.js`: OK.
- Suíte final: `105/105` aprovados.
- Validação visual pelo usuário ainda pendente; implementação local pronta para homologação manual no Studio.

## Correção do fluxo de background e cor principal do Studio — 2026-09-06

- Seleção de imagem de background agora permanece como rascunho local até `Salvar background`; o arquivo aparece imediatamente no preview via URL temporária.
- O botão `Salvar background` fica disponível nos modos Cor sólida, Imagem e Imagem + degradê, sendo habilitado somente após alteração.
- Cor do fundo, imagem, cor do degradê, intensidade, direção e cor principal atualizam o preview em tempo real.
- O salvamento persiste primeiro o upload pendente e depois a configuração; refresh e login real usam a configuração persistida.
- A cor principal continua centralizada em `--brand-primary`, com fallback Tec Play, e alimenta sidebar, botões, foco, estados ativos e destaques internos sem alterar o tema escuro.
- Adicionada cobertura estática do fluxo de rascunho/preview/dirty state e da variável de accent global.
- `node --check src/db.js`, `node --check src/server.js`, `node --check public/app.js`: OK.
- Suíte final: `105/105` aprovados.
- Não foram alterados Android, playlists, mídia, mapa, heartbeat, worker, signing ou deploy.
- Validação visual manual continua pendente do usuário.

## Correção da renderização dos modos de background — 2026-09-06

- A causa era a dependência da visibilidade dos campos em `:has(...)`; a função JavaScript não aplicava explicitamente o estado dos blocos.
- `SOLID`, `IMAGE` e `IMAGE_GRADIENT` agora alternam os grupos via `hidden`, `aria-hidden` e classe `is-visible` no DOM.
- Os três valores do select permanecem explícitos: `SOLID`, `IMAGE` e `IMAGE_GRADIENT`.
- O modo `IMAGE` mostra seletor de arquivo; o modo `IMAGE_GRADIENT` mostra seletor, cor, intensidade e direção.
- Direções receberam rótulos amigáveis, mantendo valores CSS internos.
- `node --check public/app.js`, `node --check src/server.js`, `node --check src/db.js`: OK.
- Suíte final: `106/106` aprovados.
- Automação visual do navegador não estava disponível nesta sessão; validação manual permanece pendente.

## Reforço do preview local de background — 2026-09-06

- O input de imagem agora possui binding direto e delegado para evitar perda do evento `change` durante rerenders.
- O arquivo pendente recebe `URL.createObjectURL`, é guardado em estado e aplicado imediatamente como `background-image` no preview.
- A composição continua usando a camada de degradê sobre a imagem, sem aplicar opacity no card inteiro.
- A URL temporária anterior é revogada ao substituir ou desmontar o rascunho.
- `node --check public/app.js`, `node --check src/server.js`, `node --check src/db.js`: OK.
- Suíte final: `106/106` aprovados.

## Correção do HTTP 404 da Visão Geral — 2026-09-06

- Causa confirmada: o processo local que ocupava a porta 3100 era uma instância antiga do servidor, anterior às rotas `/api/admin/analytics`, `/api/admin/terminal-map`, `/api/studio/analytics` e `/api/studio/terminal-map`.
- O frontend já apontava para os caminhos corretos e o backend atual já continha as rotas; não foi criada rota duplicada.
- O processo local foi reiniciado com `src/server.js` atual.
- Super Admin: `/api/admin/summary`, `/api/admin/analytics` e `/api/admin/terminal-map`: HTTP 200.
- Admin de organização: `/api/studio/summary`, `/api/studio/analytics` e `/api/studio/terminal-map`: HTTP 200.
- Adicionado teste de regressão para Visão Geral global sem `organization_id` obrigatório e para o escopo do tenant.
- `node --check public/app.js`, `node --check src/server.js`, `node --check src/db.js`: OK.
- Suíte final: `106/106` aprovados.

## Início da etapa Playlists, analytics e mapa — 2026-09-06

- Personalização do Studio encerrada antes desta etapa com os testes verdes.
- Iniciada a implementação local de Playlists, biblioteca de media assets, associação de playlist a terminais, analytics da Visão Geral e localização manual de terminais.
- Escopo preservado: não alterar White Label Android, signing, worker de APK, Personalização concluída, licenças existentes, terminal Casa, `CC-000001` ou Stick físico.
- Não realizar deploy, integração R2/Cloudflare, reprodução Android, download/cache no player ou alterações no `MainActivity` nesta etapa.

## Personalização independente do Studio — 2026-09-06

- Criado o menu `Personalização`, visível somente para `SUPER_ADMIN`.
- Login e logo interna do Studio usam configurações independentes, sem alterar o White Label dos APKs Android.
- Uploads, original, variante transparente, restauração e fallback Tec Play são separados por tipo de logo.
- Endpoint público expõe somente URLs seguras versionadas; caminhos internos e dados administrativos não são retornados.
- Previews independentes de login e sidebar foram adicionados, com ajuste de proporção, imagens grandes e responsividade.
- Correção visual aplicada para manter o fallback Tec Play quando a imagem de marca está ausente.
- Validação visual autenticada no Studio local: menu, tela e previews confirmados.
- `node --check src/db.js`, `node --check src/server.js`, `node --check public/app.js`: OK; suíte final: 98/98.
- Nenhuma alteração no White Label Android, worker, signing, Marco 6, Stick Casa ou `CC-000001`.

## Personalização do Studio e launcher — 2026-09-06

- Corrigida a duplicidade visual do branding: o fallback Tec Play respeita `hidden` e não aparece junto com uma logo personalizada.
- Branding interno do Studio ficou centralizado e com proporção preservada; login e sidebar continuam usando assets independentes.
- O frontend não exibe mais a ação `Restaurar padrão`; as rotas internas de restauração permanecem disponíveis apenas para compatibilidade operacional.
- Personalização agora possui os blocos `Logo da tela de login`, `Logo interna do sistema` e `Background da tela de login`.
- Background suporta `SOLID`, `IMAGE` e `IMAGE_GRADIENT`, com cores, direção, intensidade, preview composto e aplicação pública no login.
- Imagens de background são validadas, redimensionadas sem distorção e servidas somente por URL pública segura; caminhos internos não são expostos.
- Cache do branding público usa versionamento e `no-store` na aplicação para refletir alterações sem Ctrl+F5.
- A composição DERIVED do launcher mantém canvas 512x512 preenchido pelo `background_color` e o resize intermediário transparente; cobertura de barras pretas/canvas permanece verde.
- Validação visual local confirmou uma única identidade no login, menu Personalização acessível ao Super Admin e os três blocos da tela.
- `node --check src/db.js`, `node --check src/server.js`, `node --check public/app.js`: OK; suíte final: 99/99.
- Marco 3 permanece `PENDENTE DE VALIDAÇÃO VISUAL MANUAL`; Fase 3 não iniciada.

## Correção final das barras pretas do launcher — 2026-09-06

- Causa exata: o `resize(..., { fit: 'contain' })` do Sharp criava uma imagem intermediária com padding opaco preto; esse padding era composto dentro do canvas final azul.
- Correção aplicada somente em `composeDerivedIcon`: o resize intermediário agora usa fundo transparente, enquanto o canvas final de `512x512` continua preenchido integralmente com `background_color` do perfil.
- Regenerado somente o asset DERIVED real do perfil eMedia de teste; o asset `CUSTOM` não foi alterado.
- Asset validado: `data/white-label/customer-9f419722-3a9d-4839-91a1-8ee430f0622e/assets/1788733557771-icon-derived.png`.
- Validação técnica: `512x512`, quatro cantos com `#0338d8`, `0` pixels pretos opacos.
- `node --check src/server.js`: OK; `node --check public/app.js`: OK; suíte final: `91/91` aprovados.
- Nenhuma alteração em Android, signing, worker, produção, Stick Casa ou `CC-000001`; Marco 3 não foi iniciado.

## Filename amigável do APK — 2026-09-06

- O worker agora calcula novos filenames a partir do `display_name` e `version_name` do snapshot: `<NomeNormalizado>-v<VersionNameNormalizado>.apk`.
- A normalização remove acentos somente do filename, converte separadores/caracteres inválidos em hífens, elimina hífens duplicados e preserva o `display_name` usado como `android:label`.
- `applicationId`, `versionCode`, `versionName`, signing, keystore, snapshot e isolamento por organização permanecem independentes do filename.
- `artifact_filename` continua persistido no job e é usado no endpoint de download; colisão de caminho agora falha com segurança, sem sobrescrever um SUCCESS existente.
- Builds antigos não são renomeados: o nome salvo no job permanece imutável após mudanças posteriores no perfil.
- Testes específicos adicionados em `tests/android-artifact-filename.test.js`: normalização, snapshot, persistência, download com `Content-Disposition` e preservação de builds antigos.
- `node --check src/db.js`, `node --check src/server.js`, `node --check public/app.js`: OK; suíte final: `94/94` aprovados.
- Nenhuma alteração em signing, application ID, versionamento, White Label visual, Android, worker além do filename, Stick Casa ou `CC-000001`.

## Ajuste visual dos botões da Logo da marca — 2026-09-06

- Ações do bloco `.wl-logo-actions` reorganizadas com `gap` horizontal/vertical, alinhamento equilibrado à direita no desktop e `wrap` responsivo em telas menores.
- Botões mantêm a lógica existente: trocar/adicionar logo, remover fundo ou usar original quando aplicável e salvar logo.
- Validação visual no Studio local confirmou o bloco limpo e os botões separados em layout mobile, sem colisão ou sobreposição.
- `node --check public/app.js`: OK; `node --check src/server.js`: OK; suíte final: `94/94` aprovados.
- Nenhuma alteração de backend, fluxo funcional, White Label estrutural, Android, signing, worker, Stick Casa ou `CC-000001`.

## Ajustes finais do White Label — 2026-09-06

- Histórico de builds agora permite excluir somente jobs `FAILED` por endpoint autenticado e scoped; `SUCCESS` é protegido, exclusão cross-org retorna 404 seguro, log/workspace isolados são removidos e a auditoria permanece.
- UI adicionou lixeira com confirmação e tooltip `Excluir tentativa`; `Download APK` continua exclusivo de `SUCCESS` e retry continua explícito para `FAILED`.
- Card `Gerar versão do aplicativo` permanece no final da tela; resumo usa grid responsivo com Nome, Application ID, Versão e Version Code espaçados; `Salvar configurações` fica ao lado de `Gerar APK`.
- Botões do topo foram removidos; títulos/legendas dos previews foram centralizados e o scroll continua preservado.
- Ícone `DERIVED` agora usa canvas 512x512 preenchido com `background_color`, logo centralizada em safe area e sem letterbox preto fixo; mudança de cor regenera o ícone sem alterar assets `CUSTOM`.
- Teste visual local autenticado confirmou card final, ações no rodapé, versões históricas e lixeira nos dois jobs `FAILED` antigos do eMedia. Nenhuma exclusão destrutiva real foi feita durante a validação visual.
- `node --check src/db.js`, `node --check src/server.js`, `node --check public/app.js`: OK.

## Correção final dos modos de background e cor interna — 2026-09-06

- Corrigido o seletor de background da Personalização: `SOLID` exibe somente cor; `IMAGE` exibe upload; `IMAGE_GRADIENT` exibe upload, cor do degradê, direção e intensidade.
- O modo `IMAGE_GRADIENT` usa composição espacial da imagem à esquerda para a cor à direita, com direção padrão `to right`, cobertura `cover` e sem processamento de transparência aplicado ao background.
- Adicionado `studio_primary_color`, persistido na configuração pública do Studio e aplicado internamente por `--brand-primary`, mantendo fallback verde Tec Play.
- O preview da Personalização acompanha cor, imagem e degradê; a configuração é salva e reaparece após refresh/login.
- O logo da tela de login permanece maior e responsivo, sem duplicar o fallback Tec Play quando existe logo personalizada.
- A visibilidade dos campos de cada modo também é garantida por CSS baseado no estado real do seletor, evitando falha quando a troca é feita por controles nativos.
- Validação visual local confirmou os modos `Imagem` e `Imagem + degradê`, incluindo upload, cor, direção e intensidade.
- `node --check src/db.js`, `node --check src/server.js`, `node --check public/app.js`: OK; suíte final: 99/99 aprovados.
- Não alterado White Label Android, worker, builds, signing, APK, licenças, terminais, heartbeat, Stick Casa ou `CC-000001`.
- Suíte final: 91/91 aprovados.
- Compilação Android debug: `TecPlayer/app/build/outputs/apk/debug/app-debug.apk`, 831151 bytes, SHA-256 `2D8AD38C74B4D2766D0D28D8B64F6D64DAEA29BE9F67BEE9E48A1E070254FB3C`.
- Nenhuma alteração em signing, keystore, worker de builds, Stick Casa ou `CC-000001`; nenhum APK foi instalado.
- Marco 3 permanece `PENDENTE DE VALIDAÇÃO VISUAL FINAL`; não iniciar Fase 3.

## Correção do fluxo Gerar APK e homologação real — 2026-09-06

- Os dois jobs antigos de `br.com.tecplay.emedia` eram registros distintos: `643ddfbd-01fd-41cf-8354-cbf4ce3fa738` às 21:28:33 e `d987f677-3fce-495c-8af6-ef9a42263e70` às 21:30:50. Cada um possui seu próprio evento `ANDROID_BUILD_QUEUED`; não houve evidência de um único INSERT criando dois jobs.
- O frontend agora usa um único listener idempotente para Gerar APK, desabilita o botão imediatamente, acompanha o mesmo job e permite retry somente de `FAILED`.
- O backend serializa a criação de jobs por processo e bloqueia `QUEUED/BUILDING` com `BUILD_ALREADY_IN_PROGRESS`; `FAILED` permite retry manual e `SUCCESS` bloqueia a mesma combinação Application ID + Version Code.
- O card `Gerar versão do aplicativo` foi movido para o final da tela, antes de `Versões do aplicativo`; o histórico mostra erro sanitizado, retry explícito e `Download APK` somente para `SUCCESS`.
- O preparador de workspace remove o fallback `drawable/tv_banner.xml` somente quando existe banner personalizado e valida colisões de resource names antes do Gradle. A correção ocorre apenas na cópia isolada do job.
- Erros de build não expõem mais caminhos internos; o log técnico sanitizado permanece em `artifacts/android/logs`.
- Teste visual real no Studio: um clique em `Gerar APK` criou somente o job `a0c517ac-cb0b-41ae-a061-c6a1376978cd`.
- Fluxo real: `QUEUED → BUILDING → SUCCESS`.
- Application ID: `br.com.tecplay.emedia`; versão `1.0.0`; code `1`.
- Artifact: `artifacts/android/emedia/1.0.0/Emedia-v1.0.0.apk`; 727260 bytes.
- SHA-256 persistida e baixada: `19C6F29A71A5DB53BA8189BB01874D472679CFD9F1071DC350F1324C42310F77`.
- Download protegido retornou HTTP 200 com a mesma SHA; download de job `FAILED` retornou HTTP 404.
- O Application ID ficou bloqueado após SUCCESS. Os dois FAILED antigos permanecem no histórico.
- `node --check src/db.js`, `node --check src/server.js`, `node --check public/app.js`: OK; suíte: 87/87.
- Marco 3 continua `PENDENTE DE VALIDAÇÃO VISUAL FINAL`; não iniciar Fase 3.

## Correção de primeiro uso do White Label — 2026-09-06

- Causa do `409`: o GET de uma organização sem perfil devolvia um fallback virtual com `br.com.tecplay.player`, já pertencente ao perfil Coca-Cola; o primeiro PUT tentava persistir esse Application ID duplicado.
- Causa do `500`: o upload de logo repetia o mesmo fallback ao inserir o perfil inexistente, falhando na restrição UNIQUE de `white_label_profiles.application_id`.
- Organizações novas agora recebem perfil persistente e idempotente no primeiro acesso, com `display_name` baseado no nome da organização, defaults completos e Application ID único.
- O Application ID inicial é editável enquanto não houver `application_id_locked_at`; perfis existentes e perfis bloqueados preservam a regra anterior.
- Upload de logo agora encontra o perfil bootstrapado, cria o armazenamento da organização e gera os derivados sem depender de build prévio.
- Restore default preserva o Application ID da organização; duas organizações homônimas recebem IDs distintos.
- Testes novos cobrem organização sem perfil, GET/bootstrap, primeiro save 200, edição antes de SUCCESS, primeiro upload 200, storage/derivados, preview default, histórico vazio, isolamento e preservação de perfil existente.
- `node --check src/db.js`, `node --check src/server.js` e `node --check public/app.js`: OK.
- Suíte final: 84/84 aprovados.
- Servidor local reiniciado em `http://127.0.0.1:3100` e respondeu HTTP 200.
- Marco 3 permanece `PENDENTE DE VALIDAÇÃO VISUAL FINAL`; não iniciar Fase 3.

## Refinamento final de transparência do eMedia — 2026-09-06

- O candidato transparente agora modela gradientes simples por interpolação dos quatro cantos, identifica componentes externos e cavidades internas do fundo e aplica alpha suave nas bordas.
- A etapa de composição também faz decontaminação de cor nas bordas sem sobrescrever o upload original.
- A fixture eMedia foi reprocessada no ambiente local `TecPlay Homologação`: status `REMOVABLE`, fundo externo transparente e preview usando o PNG refinado.
- Evidências do artefato refinado: cantos com alpha `0`, cavidade interna do símbolo `®` com alpha `0`, borda do símbolo preservada, `1032` pixels com alpha intermediário e nenhum pixel de fundo próximo ao modelo do gradiente permaneceu visível.
- O original permanece em `logo_original_path`, separado de `logo_transparent_path`; `logo_source=TRANSPARENT` após a aplicação.
- Foi adicionado teste automatizado específico para cavidades, spill, anti-alias e preservação do original.
- Validação visual autenticada após recarregar o Studio confirmou `Fundo removido automaticamente`, sem toast verde de sucesso e com o preview atualizado.
- `node --check public/app.js`, `node --check src/server.js` e `npm test`: `82/82` aprovados.
- Nenhuma alteração em worker, Gradle, signing, keystore, fila de builds, Marco 6, Stick Casa ou `CC-000001`.
- Marco 3 continua `PENDENTE DE VALIDAÇÃO VISUAL FINAL`; não iniciar Fase 3.

## Correção do seletor de modos e da cor do sistema interno — 2026-09-07

- Causa raiz confirmada no DOM: `[data-studio-background-mode]` também existia no `#loginScreen`; os handlers genéricos liam esse primeiro elemento, cujo valor era `SOLID`, mesmo quando o `<select>` mostrava `IMAGE` ou `IMAGE_GRADIENT`.
- Handlers de formulário agora usam `select[data-studio-background-mode]`, isolando o seletor editável do atributo de estado aplicado à tela de login.
- `SOLID` exibe somente `Cor do sistema interno` e `Cor do fundo do login`; `IMAGE` exibe upload; `IMAGE_GRADIENT` exibe upload, cor do degradê, direção e intensidade.
- Campo renomeado para `Cor do sistema interno`, com descrição explícita; adicionada a variável CSS `--studio-primary`, aplicada dinamicamente a botões, seleção ativa, abas/destaques e foco sem alterar os fundos escuros.
- Estado de personalização centralizado em `loginCustomizationState`, incluindo arquivo/URL pendente, URL salva, modo, cores, direção, intensidade e dirty state. O preview prioriza imagem pendente sobre imagem persistida.
- Upload mantém o arquivo selecionado durante alterações de cor, direção e intensidade; o nome do arquivo fica visível e o preview usa `URL.createObjectURL(file)` antes do save.
- Validação visual no Studio local confirmou, via DOM/screenshot: modo `Imagem` mostra `Imagem de fundo` e o controle de troca; modo `Imagem + degradê` mostra upload, cor, direção e slider; cor, direção e intensidade alteram o preview imediatamente; `background-image` mantém as camadas de gradiente e imagem.
- Teste de arquivo local também confirmou `Arquivo selecionado: ...logo.png`, preview imediato via URL `blob:` antes do save e composição `gradient + blob image`; nenhuma alteração foi salva durante esse teste controlado.
- Checks: `node --check public/app.js`, `node --check src/server.js`, `node --check src/db.js` OK; testes específicos `5/5`; suíte completa `106/106`.
- Nenhuma alteração em Dashboard, Playlists, Mapa, White Label Android, APK, worker, signing, Stick Casa ou `CC-000001`.

## Refinamento visual global do Studio — 2026-09-07

- Criada escala compartilhada de espaçamento `--space-1` a `--space-7` e aplicada a campos, cards, headers, grids, ações, sidebar, conteúdo e rodapés.
- Botões agora usam gaps consistentes e wrapping responsivo; cards de Personalização receberam padding lateral/vertical, divisórias e mensagens de estado com ritmo visual mais confortável.
- O range de intensidade foi normalizado para `width: 100%`, `box-sizing: border-box`, trilho/estilo de thumb consistente e alinhamento correto nos extremos 0% e 100%.
- A grade de cor/direção ganhou `column-gap`; o preview e o botão `Salvar background` ficaram afastados dos controles e bordas.
- Removida a largura mínima fixa de `body` que causava overflow horizontal em viewport móvel menor que 320px.
- Validação visual no Studio confirmou Personalização em viewport móvel, slider em 0/25/50/75/100% e thumb no extremo direito em 100%, sem corte visual. Logs do navegador: `0` erros.
- `node --check public/app.js`, `node --check src/server.js`, `node --check src/db.js`: OK; testes específicos: `5/5`; suíte completa: `106/106`.
- Nenhuma alteração em API, banco, autenticação, permissões, multi-tenant, upload, preview funcional, Android, APK, worker, signing, Stick Casa ou `CC-000001`.

