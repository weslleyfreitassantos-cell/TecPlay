# Fluxo de ativacao

```text
Player Simulator
  -> POST /api/player/register
  <- device_uuid + codigo temporario

Studio Coca-Cola
  -> login local
  -> POST /api/studio/activate
       codigo + terminal + license_id
  <- terminal criado + licenca consumida + dispositivo autorizado

Player Simulator
  -> GET /api/player/activation/:deviceUuid
  -> POST /api/player/heartbeat
  <- AUTHORIZED / CUSTOMER_SUSPENDED / LICENSE_SUSPENDED / REVOKED / LICENSE_EXPIRED
```

O codigo identifica uma solicitacao, mas nao e senha nem licenca. Somente um usuario autenticado do cliente pode aprovar. O backend rejeita codigo inexistente, expirado, ja utilizado, cliente suspenso, cliente diferente e licenca indisponivel.

## Estados administrativos

- Suspender cliente: preserva dados e faz os terminais ativos ficarem operacionalmente suspensos.
- Reativar cliente: restaura os terminais suspensos pelo bloqueio do cliente.
- Suspender licenca: bloqueia apenas o terminal daquela licenca.
- Desativar terminal: revoga o dispositivo atual e devolve a licenca para `AVAILABLE` quando ela ainda e valida.
- Substituir dispositivo: recebe o codigo do novo player, revoga o antigo e preserva terminal/licenca.

## Conectividade

As telas de Terminais/Players exibem `Online`, `Offline` ou `Nunca comunicou` com base em `last_seen_at`. O limite operacional e de 60 segundos desde o ultimo heartbeat.
