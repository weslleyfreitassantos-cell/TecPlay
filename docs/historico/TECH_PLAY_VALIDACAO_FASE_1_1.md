# Validacao Tech Play - Fase 1.1

Data: 05/09/2026

## Escopo executado

A validacao foi feita somente em `C:\Users\Weslley\Documents\Tech Play`. O projeto de referencia `C:\Users\Weslley\Downloads\youtube-live-api-v3` nao foi usado para execucao nem alterado nesta etapa. Nao houve acesso a producao, VPS, PM2 ou servicos do NeoNews.

## Comandos

```powershell
npm install
npm run seed
npm test
npm audit --json
```

O servidor local respondeu `HTTP 200` em `http://127.0.0.1:3100/health`. As paginas locais sao `http://127.0.0.1:3100/` e `http://127.0.0.1:3100/player-simulator`.

## Resultado dos testes

`npm test`: 20 testes aprovados e 0 falhas.

Casos cobertos individualmente:

- login valido e invalido;
- resumo inicial com 10 licencas;
- criacao de cliente e concessao de licencas;
- isolamento entre clientes;
- registro de player pendente com codigo de seis digitos;
- ativacao consumindo uma licenca;
- codigo inexistente, expirado e reutilizado;
- limite do 11o dispositivo com erro `LICENSE_CAPACITY`;
- suspensao e reativacao de cliente;
- suspensao e reativacao de licenca;
- desativacao de terminal, revogacao do dispositivo e liberacao da licenca;
- substituicao de dispositivo mantendo terminal/licenca e revogando o dispositivo anterior;
- derivacao de `ONLINE` e `OFFLINE` por janela de 60 segundos;
- detalhe de licenca e terminal com historico;
- filtros de auditoria;
- bloqueio da substituicao fora do cliente autorizado.

## Ajustes realizados

1. A expiracao agora permanece marcada como `EXPIRED` mesmo quando a ativacao e recusada dentro da transacao.
2. O 11o device retorna erro explicito de capacidade quando nao existe licenca valida disponivel.
3. A substituicao reutiliza o mesmo terminal e a mesma licenca, revogando o dispositivo antigo.
4. Terminais exibem `ONLINE`, `OFFLINE` ou `NEVER` usando `last_seen_at`; o valor nao e armazenado como um estado derivado permanente.
5. Super Admin e Tenant Admin receberam consultas detalhadas respeitando o isolamento por `customer_id`.
6. A auditoria recebeu filtro por cliente e acao.

## Validacao manual orientada

Fluxo esperado no Studio:

1. Login Super Admin com `admin@techplay.local` / `TechPlay123!`.
2. Conferir Coca-Cola e 10 licencas disponiveis.
3. Abrir o Player Simulator e solicitar ativacao.
4. Entrar como Tenant Admin `admin@cocacola.local` / `TechPlay123!`.
5. Informar codigo, nome do terminal e licenca em Ativacoes.
6. Confirmar `Autorizado` no simulador e `Online` depois do heartbeat.
7. Suspender/reativar cliente e licenca pelo Super Admin e observar a resposta do heartbeat.
8. Registrar outro dispositivo e usar `Substituir` no terminal; conferir que a licenca nao aumentou e que o dispositivo antigo ficou revogado.

## Dependencias e limites

`npm audit` encontrou 2 vulnerabilidades low, 4 high e 1 critical, com correcao indicada em uma major do `sqlite3`. O resultado e mantido em `DEPENDENCY_AUDIT.md`; nenhuma atualizacao major foi aplicada automaticamente.

Esta fase continua sendo uma POC local: nao inclui APK, Android Studio, conteudo, upload, playlist, RSS, integracao remota, billing ou producao.
