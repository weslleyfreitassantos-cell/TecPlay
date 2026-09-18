# Arquitetura do Tech Play

## Entidades

`Customer` representa a empresa contratante. Seu status controla se o cliente pode operar: `ACTIVE`, `SUSPENDED` ou `CANCELLED`.

`User` pertence opcionalmente a um cliente. `SUPER_ADMIN` enxerga a operacao inteira; `TENANT_ADMIN` recebe consultas filtradas pelo proprio `customer_id`.

`License` e um direito individual de manter um terminal ativo. Cada registro possui identificador administrativo, validade e status: `AVAILABLE`, `PENDING`, `ACTIVE`, `SUSPENDED`, `EXPIRED` ou `REVOKED`.

`Terminal` e o ponto logico de reproducao, como uma TV de uma loja. Ele referencia cliente e licenca e pode ser `ACTIVE`, `SUSPENDED` ou `INACTIVE`.

`Device` e o hardware fisico. O identificador principal e um `device_uuid`; fabricante, modelo, Android e versao do app sao metadados. O dispositivo pode estar `PENDING`, `AUTHORIZED`, `REVOKED` ou `OFFLINE`.

`ActivationRequest` e a solicitacao temporaria criada pelo simulador. Seu codigo de seis digitos expira em 15 minutos e pode ser usado uma unica vez.

`AuditLog` registra ator, cliente, entidade, acao, motivo e metadados. Nunca registra senha nem segredo completo.

## Relacoes

```text
Customer 1 ── N User
Customer 1 ── N License
Customer 1 ── N Terminal
License  1 ── N historico de Terminal, com no maximo um terminal ativo
Terminal 1 ── 0..1 Device atual
Device   1 ── N ActivationRequest historicas
Customer 1 ── N AuditLog
```

## Fonte da verdade

Todas as permissoes, disponibilidade de licenca, status do cliente e autorizacao do dispositivo sao decididos no backend. A interface somente apresenta o resultado.

## Concorrencia

A ativacao abre `BEGIN IMMEDIATE`, confere codigo, cliente e licenca, cria terminal, atualiza licenca e autoriza dispositivo na mesma transacao. Qualquer falha faz rollback.

## Substituicao e conectividade

Uma substituicao exige um novo `ActivationRequest` pendente. O backend revoga o `Device` anterior, vincula o novo ao mesmo `Terminal` e conserva a mesma `License`, tudo na mesma transacao. Nao e criado um novo terminal nem uma nova licenca.

`last_seen_at` e a fonte para conectividade: `ONLINE` quando o heartbeat tem no maximo 60 segundos; `OFFLINE` quando passa dessa janela; `NEVER` antes do primeiro heartbeat. O estado nao e persistido como um booleano derivado.
