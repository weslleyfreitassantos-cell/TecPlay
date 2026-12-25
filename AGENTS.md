# TecPlay (legado) — instruções para agentes

Sistema de sinalização digital (Digital Signage) multiempresa: painel web (Studio), API em Node e app de TV Android (TecPlayer).
Leia também `docs/PROTOCOL_RELEASE.md` antes de publicar qualquer coisa.

## Regras que não mudam

1. **Tudo local até o dono pedir.** Sem `git push`, PR, release ou deploy sem pedido explícito na conversa. Um pedido de publicação vale só para aquela publicação.
2. **Produção = `origin/main` do GitHub.** Fluxo: fetch, branch, testes, commit, push, PR, merge e release do SHA aprovado. Nunca edite, reinicie ou rode migração direto na VPS (`tecescola-vps`, contêiner `grupotec-techplay`, dados em `/srv/grupotec/techplay/data`). Acesso à VPS é só leitura, salvo pedido explícito.
3. **Dados, segredos e colaboradores.** Nunca commite `.env*` (exceto `.env.example`), `data/`, `artifacts/`, bancos `.db`/`.sqlite`, keystores ou cópias da produção. Cópias de banco da produção ficam fora do repositório e são apagadas depois do teste. Preserve alterações de outros colaboradores.
4. **Não esconda função que existe na produção.** Antes de remover ou ocultar algo (CSS `display: none`, `.remove()`), confira se a `main` usa. Já aconteceu de uma regra esconder o relatório "Exibição de conteúdo".
5. **Teste antes de concluir.** `npm test` sem falhas; mudou o app de TV, compile o APK. Mudou tela, confira no navegador (desktop e celular, 375 px).
6. **Status honesto.** Diga o que foi testado e o que não foi.

## Idiomas (obrigatório)

- Todo texto visível ao usuário (telas, modais, avisos, estados vazios, validações, botões, dicas, mensagens dinâmicas) precisa funcionar em português (origem), inglês e espanhol.
- Use o catálogo `LANGUAGE_TRANSLATIONS` / `localizedText` e `translateText` para valores dinâmicos, no mesmo commit do texto novo.
- Preserve nomes próprios, marcas e termos técnicos; traduza o que está em volta.
- Teste os textos novos nos três idiomas; em conteúdo renderizado depois (assíncrono), a tradução precisa ser aplicada a cada renderização. Revise a tela com cada idioma selecionado.

## Mapa

| Caminho | O que tem |
| --- | --- |
| `src/server.js` | ~740 linhas: `createApp` monta sessão e middlewares, cria `routeContext`, carrega `src/features` e registra `src/routes` na ordem. |
| `src/features/<assunto>.js` | 210 funções do servidor em 14 módulos (notícias, playlists, marca, mídias, Google Drive, módulos, domínios, aplicativo Android, empresas e contas, telas e aparelhos, previsão do tempo, diagramação e rodapé, relatórios, geral). Cada módulo é `function create(ctx)` e devolve suas funções. |
| `src/routes/NN-assunto.js` | 22 blocos de rotas (267 rotas), registrados na mesma ordem de antes por `createApp`. Cada arquivo recebe `ctx` (`routeContext`), que lê as variáveis internas de `createApp` no momento do uso. |
| `src/shared/` | Auxiliares do servidor por assunto: `http` (respostas, sessão por aba), `domains`, `news-templates`, `media-files`, `access-control` (auditoria e middlewares), `terminals` (telas, licenças, ativação). |
| `src/app-bundle.js` | Junta `public/js/*.js` na ordem do nome e serve como `/app.js`. |
| `src/db.js`, `src/seed.js` | SQLite (`node:sqlite`), migrações por `addColumn`, dados de exemplo. |
| `src/frame-layouts.js` | Modelos de diagramação e normalização do rodapé (`normalizedFooter`). |
| `src/item-schedule.js`, `src/access-links.js`, `src/device-auth.js`, `src/safe-fetch.js` | Regras isoladas e testáveis. |
| `public/js/NN-assunto.js` | Painel em 11 partes por assunto (JavaScript puro, sem build). O navegador recebe um arquivo só, `/app.js`, montado pelo servidor. |
| `public/styles.css`, `public/index.html` | Estilos e página do painel. |
| `TecPlayer/` | App de TV Android (Kotlin). Rodapé em `MainActivity.showInteractiveFooter`. |
| `tests/` | `node --test`; um arquivo por assunto. |
| `docs/` | Guias. `docs/historico/` guarda relatórios antigos de fases. |
| `scripts/` | Criação de admin, homologações, servidor local. |

## Comandos

```bash
npm ci
npm test                                   # toda a suíte (node --test)
node --test tests/<arquivo>.test.js        # um arquivo
PORT=3199 node src/server.js               # servidor local (banco em ./data/techplay.db)
cd TecPlayer && ./gradlew assembleDebug -PwlApiBaseUrl=http://127.0.0.1:3199
adb reverse tcp:3199 tcp:3199 && adb install -r TecPlayer/app/build/outputs/apk/debug/app-debug.apk
```

Contas de teste (só em bancos locais criados com `seed`): `admin@techplay.local` e `admin@cocacola.local`, senha `TechPlay123!`. Nunca use senha real de cliente.

## Convenções do painel

- Tamanho de letra: toda `font-size` em `styles.css` usa `calc(Npx * var(--font-scale))` (teste `font-size.test.js`). Exceções: prévias que imitam a TV (`--news-`, `--weather-`, `--tvbar-`).
- Cor principal padrão: azul `#2B6FD6`.
- Cartões do Dashboard: cores sólidas da produção (verde `#00834d`, azul-petróleo `#007e9e`, vermelho `#a5362c`, laranja `#a85d00`, texto branco); não trocar pela versão discreta.
- O painel cresce por camadas (funções reatribuídas mais abaixo). A ordem das partes `01-` … `11-` importa: não renomeie nem reordene sem rodar os testes. Antes de mudar uma função, procure se há outra versão dela em partes posteriores.
- Parte nova: crie `public/js/NN-assunto.js` com o número na posição certa; cada parte precisa terminar numa instrução completa (teste `app-bundle.test.js`).
- Testes que leem o código usam `tests/support/app-source.js` (`readAppSource`) e `tests/support/server-source.js` (`readServerSource`), nunca o caminho de um arquivo só.
- Celular: regras nos blocos `@media (max-width: 640px)` no fim de `styles.css`. Tabelas comuns viram cartões; Telas tem cartão próprio.

## Servidor (rotas)

- Rota nova: coloque no arquivo de `src/routes/` do assunto, usando `ctx.nome` para qualquer função ou variável de `createApp`. Se o nome ainda não estiver em `routeContext` (topo de `createApp`), acrescente um `get nome() { return nome; }`.
- A ordem dos `require('./routes/...')(routeContext)` em `createApp` é a ordem de registro no Express: não reordene.
- Testes de texto leem o servidor por `readServerSource()`, que retira o prefixo `ctx.`.
- Função nova do servidor: no módulo de `src/features/` do assunto, dentro de `create(ctx)`, e no `return` do módulo. Para usar algo de outro módulo ou de `createApp`, use `ctx.nome` e confira se `routeContext` tem o `get nome()`.
- Um módulo de `src/features` não pode ler `ctx` ao ser criado, só dentro das funções (teste `features-modules.test.js`).
- Para testar uma função isolada, use `tests/support/features.js` (`loadFeatures(['marca', 'geral'])`).

## Traduções

- Textos fixos: lista `[português, inglês, espanhol]` antes de `translateText` em `public/js/01-base-e-idiomas.js`.
- Frases com número ou nome ("3 cadastradas", "Licença CC-000001", "Prévia da playlist X"): padrão em `translateText`.
- O rodapé da TV segue o `language` do rodapé (dias da semana, "Hoje"/"Today"/"Hoy", moedas, vírgula ou ponto).
- `tabUrl` não repete o parâmetro `tab`; o servidor usa o primeiro se vier repetido.

## Rodapé e diagramação (armadilhas conhecidas)

- O rodapé guarda `enabled`, cores, `widgets`, `logoAssetId`, `weatherResourceId`, `currencyPairs`, `textScale` e `logoScale` (0,85 / 1 / 1,15 / 1,3).
- Idioma dos textos da TV: `language` (`pt`, `en`, `es`; padrão `pt`), escolhido em "Idioma do rodapé na TV".
- Diagramação em abas "Modelo e áreas" e "Rodapé interativo" (`syncFrameEditorTabs`); o palco (`.frame-custom-editor`) fica visível nas duas.
- Separador: `separatorStyle` (`chevron` = seta, `slash` = barra diagonal fina na altura inteira) e `separatorColor` (`null` = cor de destaque).
- A prévia encolhe cada texto até caber (`fitTvBars`, até 45%) e iguala o tamanho dentro do mesmo grupo, como o autoajuste do app de TV.
- Blocos em sequência + rodapé: o manifesto envia uma área com as mídias dos blocos em ordem e a área `footer` (`sequence_mode: false`), porque o app de TV não desenha rodapé no modo sequência.
- Salvar blocos (`savePlaylistSequenceConfig`) precisa manter `footer.enabled` como estava. Uma versão antiga gravava `enabled: false` e desligava o rodapé.
- A prévia da faixa (`footerTvBarMarkup`) usa as mesmas proporções do app (`cqh` = altura da faixa). Mudou tamanho no app, mude na prévia também.

## Ao concluir

Resuma o que mudou, o que foi testado (com números) e o que ficou pendente.

## Diferenças desta versão em relação à `main` (produção)

Base: `origin/main` @ `16ff1fd` (PR #89). Tudo abaixo existe só localmente até ser publicado com pedido explícito.

**Estrutura**
- Painel dividido em `public/js/01-…11-*.js`, servido como `/app.js` por `src/app-bundle.js`.
- Auxiliares do servidor em `src/shared/` (http, domains, news-templates, media-files, access-control, terminals) e rotas em `src/routes/` (22 arquivos) e funções em `src/features/` (14 módulos); `server.js` de 6.839 para ~740 linhas.
- Traduções em inglês e espanhol dos textos novos e renomeados; frases com valores traduzidas por padrão.
- Celular: tabelas comuns em cartões, além das telas já ajustadas.
- Relatórios antigos de fases e imagens soltas movidos para `docs/historico/`.

**Segurança e contas (vindo do tecplay-fix)**
- Endurecimento de segurança (`safe-fetch` com DNS fixado, credencial de dispositivo, limites de taxa).
- Link de uso único para convite e troca de senha (`access-links`), criação de admin por script (`scripts/create-admin.js`).
- Período de teste de 14 dias com 1 tela para quem se cadastra (`TECPLAY_TRIAL_DAYS`).
- Menu "Empresas" do Super Admin; grupos de telas (publicar uma playlist em várias TVs).

**App de TV (TecPlayer)**
- Toca sem internet (`OfflineStore`), abre sozinho ao ligar (`BootReceiver`), agendamento por mídia (`ItemSchedule`), ajuste de vídeo (`VideoFit`).
- Rodapé: dia da semana e data em duas linhas, previsão "Hoje"/dia seguinte com mínima e máxima, margens na faixa, logo maior, valores com vírgula, tamanhos de texto e logo vindos do painel.
- Rodapé preservado ao trocar mídias/campanhas (assinaturas de geometria e de rodapé); imagem de notícia sem corte.

**Servidor**
- Blocos em sequência + rodapé ligado: o manifesto manda uma área com os blocos em ordem e a faixa do rodapé.
- Rodapé guarda `textScale` e `logoScale`; forma de exibição por área da tela dividida (`zone_fit`).
- Notícias renderizadas com fonte reserva e sem cortar texto embaixo.
- APK padrão servido em `/download/tecplay.apk`.

**Painel**
- Cor principal azul `#2B6FD6`; tamanho geral da letra (`--font-scale`, padrão 1,15) em Personalização; paletas prontas com prévia clara/escura.
- Tela de login por empresa: textos, formato, cantos, logo e fundo.
- Personalização em abas (Logos, Tela de login, Cores do sistema) com miniaturas reais da tela de entrada e do menu.
- Biblioteca: filtros no cabeçalho (sem filtro de áudio), ações em ícone, envio com progresso, seleção em lote.
- Editor de playlist: nome curto com botões à direita, indicador "Salvo/Salvando", chip "Natural" em vídeos, prévia na TV, blocos em sequência, "Mais fontes".
- Diagramação: editor unificado com 8 alças, abas "Modelo e áreas" e "Rodapé interativo", rodapé estilo barra de TV com prévia nas mesmas proporções da TV e ajuste de tamanho.
- Telas: troca de playlist na linha e em lote, prévia clicável; Dashboard com atalhos, gráfico de licenças e mapa.
- Seletor de idioma dentro do menu da conta; abas de fontes sem rótulos de grupo; janela de prévia com um só botão "Fechar".
- Celular (até 640 px): abas e filtros roláveis, Telas em cartões, Biblioteca em duas colunas, janelas sem corte.
- Nomes de tela renomeados: Terminais → Telas, Cliente → Empresa, Programação → Playlists, Configurações → Usuários, Tec Play → TecPlay.

**Corrigido em relação à produção**
- A produção grava a diagramação com `footer.enabled: false` ao editar blocos e desliga o rodapé; aqui o estado é mantido.
- A produção não envia o rodapé à TV quando a playlist usa blocos em sequência; aqui envia.

## Paridade dos players de teste

- Manter o Aquarius e o tablet Lenovo na mesma versão do APK, com o mesmo versionName e versionCode. Após gerar uma versão, verificar ambos via ADB, instalar a mesma versão nos dois e confirmar os números instalados. Se um estiver inacessível, informar a pendência e concluir a atualização quando a conexão estiver disponível.
