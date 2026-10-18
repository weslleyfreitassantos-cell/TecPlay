# Tec Player

POC local da base administrativa e de licenciamento do futuro Tech Play Android Player. Esta fase nao cria APK nem integra conteudo, video, RSS, playlists ou qualquer servico do TecLive-Monitor.

## Stack

- Node.js 20+
- Express 5
- SQLite local via `sqlite3`
- Sessoes locais via `express-session`
- Frontend HTML, CSS e JavaScript vanilla

## Iniciar

No PowerShell:

```powershell
cd "$HOME\Documents\Tech Play"
npm install
npm run seed
npm run dev
```

O Studio fica em [http://127.0.0.1:3100](http://127.0.0.1:3100) e o simulador em [http://127.0.0.1:3100/player-simulator](http://127.0.0.1:3100/player-simulator).

O ambiente usa somente `data/techplay.db`. A porta `3000` estava ocupada na analise; o Tech Play usa `3100`. Nenhum processo existente e encerrado ou reiniciado.

## Credenciais de desenvolvimento local

Criadas pelo `npm run seed`:

- Super Admin: `admin@techplay.local` / `TechPlay123!`
- Tenant Admin Coca-Cola: `admin@cocacola.local` / `TechPlay123!`

Essas credenciais sao exclusivas desta POC local e nao devem ser usadas em producao.

## Fluxo de demonstracao

1. Entre como Super Admin e confira Coca-Cola com 10 licencas disponiveis.
2. Abra o Player Simulator e clique em **Solicitar ativacao**.
3. Copie o codigo exibido.
4. Entre no Studio como administrador Coca-Cola.
5. Abra **Ativacoes**, informe o codigo, nomeie o terminal e escolha uma licenca.
6. Volte ao simulador: o status muda para `AUTHORIZED` e o heartbeat e enviado automaticamente.
7. O Super Admin pode suspender Coca-Cola. O proximo heartbeat mostra `CUSTOMER_SUSPENDED`.
8. Ao reativar o cliente, o heartbeat volta a `AUTHORIZED`.

## APIs principais

- `POST /api/auth/login`
- `GET /api/admin/customers`
- `POST /api/admin/customers/:id/licenses`
- `POST /api/admin/customers/:id/suspend`
- `POST /api/admin/customers/:id/reactivate`
- `GET /api/admin/licenses`
- `GET /api/admin/licenses/:id`
- `GET /api/admin/terminals`
- `GET /api/admin/terminals/:id`
- `POST /api/admin/terminals/:id/deactivate`
- `POST /api/admin/terminals/:id/replace-device`
- `GET /api/admin/activations`
- `GET /api/admin/audit`
- `GET /api/studio/licenses`
- `GET /api/studio/licenses/:id`
- `POST /api/studio/activate`
- `GET /api/studio/terminals/:id`
- `POST /api/studio/terminals/:id/deactivate`
- `POST /api/studio/terminals/:id/replace-device`
- `POST /api/player/register`
- `GET /api/player/activation/:deviceUuid`
- `POST /api/player/heartbeat`

## Testes

```powershell
npm test
```

Os testes usam SQLite em memoria e nao conectam a nenhum banco externo.

## Seguranca da POC

O backend valida o papel e o `customer_id` em cada rota protegida. A ativacao usa codigo temporario de 6 digitos, expira em 15 minutos e consome a licenca dentro de uma transacao SQLite. Senhas sao armazenadas com hash bcrypt. Senhas, tokens e dados do projeto de referencia nao sao importados.

## Limites conhecidos

- O armazenamento de sessao e em memoria, adequado somente para desenvolvimento local.
- Nao ha cobrança, grace period, APK, conteudo ou sincronizacao remota nesta fase.
- A substituicao usa um novo codigo pendente e mantém o mesmo terminal/licenca; o dispositivo anterior fica revogado.
- Online/offline e derivado de `last_seen_at`: online ate 60 segundos sem heartbeat; depois, offline.
