# Analise inicial do Tech Play

## Escopo

Esta analise foi feita antes da implementacao do Tech Play. O projeto atual foi tratado como referencia somente para leitura. Nenhum arquivo dele foi alterado por esta etapa.

## Projeto de referencia

- Caminho: `C:\Users\Weslley\Downloads\youtube-live-api-v3`
- Produto de referencia: TecLive-Monitor / NeoNews
- Estado local: repositorio Git existente com alteracoes nao commitadas; essas alteracoes foram preservadas.
- Producao, VPS, PM2, banco e Git remoto: nao serao usados pelo Tech Play.

## Stack encontrada

- Runtime: Node.js (ambiente local detectado: v24.16.0)
- Backend: Express em CommonJS
- Frontend: HTML, CSS e JavaScript vanilla servidos pelo Express
- Persistencia existente: arquivos locais e servicos auxiliares; o Tech Play usara banco proprio
- Autenticacao de referencia: `express-session` e rotas protegidas no backend
- Bibliotecas visuais: icones SVG inline e padroes CSS proprios; nao ha uma biblioteca de icones obrigatoria identificada
- Convencoes visuais: tema escuro, verde como cor de destaque, sidebar, cards, tabelas, badges, modais, botoes de acao por icone, tooltips e estados de carregamento/vazio

## Candidatos a reaproveitamento

Serão adaptados localmente, sem dependencia entre projetos:

- tokens de cor e superficies escuras de `public/converter.html`;
- padroes de botoes de icone, badges e estados de status;
- estrutura visual de cards, tabelas, modais e formularios;
- ideia de sidebar/header administrativo;
- validacoes genericas de formulario e mensagens de feedback.

## O que nao sera copiado

- `node_modules`, caches, logs, arquivos temporarios e pastas de diagnostico;
- `.git`, `.env`, cookies, tokens, banco e dados do TecLive-Monitor;
- DLLs, executaveis e binarios sem necessidade;
- codigo de negocio de lives, HLS, YouTube, Instagram, TikTok, Reels, RSS, Drive e NeoNews;
- qualquer configuracao de producao.

## Riscos encontrados

- O projeto de referencia e grande e possui historico de arquivos de backup e mudancas locais; por isso o Tech Play tera uma estrutura nova e pequena.
- O isolamento por cliente precisa ser validado no backend, e nao apenas na interface.
- Ativacao de dispositivo e consumo de licenca exigem transacao e controle de concorrencia.
- A POC deve evitar qualquer leitura acidental de dados do projeto de referencia.

## Portas e estrategia

Na verificacao local, a porta `3000` estava ocupada. As portas `3100` e `3101` estavam livres no momento da analise.

- Aplicacao full-stack Tech Play: `3100`
- Backend e frontend serao executados pelo mesmo processo nesta primeira POC.
- Banco SQLite proprio: `data/techplay.db`
- Ambiente: `.env.local`, sem segredos de producao
- Comandos previstos: `npm run seed`, `npm run dev`, `npm test`

## Estrategia escolhida

Criar uma aplicacao Node.js + Express + SQLite independente em `%USERPROFILE%\Documents\Tech Play`, com frontend vanilla inspirado na familia visual do TecLive-Monitor. O backend sera a fonte da verdade para clientes, usuarios, licencas, terminais, dispositivos, ativacoes, suspensoes, reativacoes e auditoria. O Player Simulator usara as mesmas rotas que o futuro APK consumira.

