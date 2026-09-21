# Arquitetura do Show

## Objetivo

Show é uma plataforma de digital signage em que o Player deve continuar exibindo o último conteúdo estático válido mesmo durante falhas de rede.

O sistema evita uma arquitetura de “controle remoto item a item”. O Studio publica uma **revision imutável** e o Player decide quando ela está íntegra o suficiente para substituir a revisão ativa.

---

## Componentes

```mermaid
flowchart LR
    STUDIO[Studio React / Vite] --> AUTH[Supabase Auth]
    STUDIO --> DB[(PostgreSQL)]
    STUDIO --> STORAGE[Storage]
    STUDIO --> PUBLISH[RPC / publicação]

    PUBLISH --> MANIFEST[Manifest versionado]
    PLAYER[Android Player] --> FUNCTIONS[Edge Functions]
    FUNCTIONS --> DB
    FUNCTIONS --> MANIFEST

    MANIFEST --> STAGING[Staging local]
    STORAGE --> STAGING
    STAGING --> VERIFY[Validação / SHA-256]
    VERIFY --> ACTIVE[Revision ativa]
    ACTIVE --> LKG[Last-known-good]

    LIVE[HLS / TecLive] --> GATEWAY[Show Stream Gateway]
    GATEWAY --> PLAYER

    PLAYER --> EVENTS[Proof-of-play offline queue]
    EVENTS --> FUNCTIONS
    PLAYER --> TELEMETRY[Heartbeat / sync diagnostics]
    TELEMETRY --> FUNCTIONS
```

---

## Publicação e integridade

```text
revision N (active)
      |
      | nova publicação
      v
revision N+1 (staging)
      |
      +-- contrato reconhecido?
      +-- assets estáticos disponíveis?
      +-- SHA-256 confere?
      |
      v
atomic activate
      |
      v
revision N+1 (active)
revision N   (last-known-good)
```

Regras:

1. revisions publicadas são imutáveis;
2. asset estático não é promovido sem validação;
3. revisão incompleta não substitui a ativa;
4. perda de rede não invalida conteúdo local já verificado;
5. stream live não é tratado como asset offline;
6. telemetria descreve estado de sincronização, não redefine o conteúdo autoritativo.

---

## Contrato de mídia

O contrato evoluiu para suportar tanto assets estáticos quanto itens live.

```text
Manifest
  ├─ revision
  └─ playlist[]
       ├─ image
       ├─ video
       └─ live / HLS
```

Itens podem carregar duração explícita. Para vídeos estáticos, o Player pode repetir o arquivo para honrar uma duração configurada maior do que a duração natural do MP4. Sem duração explícita, o término natural do vídeo pode avançar a playlist.

---

## Motor de reprodução Android

O Player usa instâncias persistentes Media3/ExoPlayer e prepara a próxima mídia antes da transição.

Fluxo simplificado:

```text
item atual reproduzindo
        |
        +--> preparar próximo item em slot oculto
        |        |
        |        +--> esperar READY / primeiro frame
        |
        +--> fim por duração ou término natural
                 |
                 v
        frame-synchronized swap
                 |
                 v
          próximo item visível
```

A separação de slots reduz o custo de destruir/recriar players durante cada troca e permite manter o item anterior visível enquanto a próxima mídia ainda está sendo preparada.

Streams possuem watchdog e tentativas limitadas de recuperação. Falhas de preparação/ativação podem avançar para outro item reproduzível em vez de bloquear permanentemente a playlist.

---

## Streaming

O `services/stream-gateway` centraliza compatibilidade e segurança do transporte HLS.

Responsabilidades:

- validar upstreams;
- bloquear destinos privados/internos;
- reescrever manifests HLS quando necessário;
- suportar fontes tokenizadas compatíveis;
- preservar uma origem Show explicitamente configurada;
- manter testes automatizados do rewriting.

A aplicação Android continua responsável pelo estado de reprodução e recuperação; o gateway não se torna fonte de verdade de playlists ou revisions.

---

## Proof-of-play

O Player registra eventos:

```text
PLAY_STARTED
PLAY_COMPLETED
PLAY_FAILED
```

Eventos ficam em fila local quando o dispositivo está offline e são enviados posteriormente em lote. O backend persiste o ledger de proof-of-play de forma associada a tela/revision/asset.

A fila offline possui limite para evitar crescimento local ilimitado.

---

## Telemetria e diagnóstico

Heartbeat e telemetria de sincronização reportam informações como:

- revisão local/ativa;
- estado de sync;
- conectividade observada;
- primeira perda relevante (`FIRST_LOSS`);
- falhas de preparação/reprodução.

Esses sinais servem para diagnóstico operacional. Eles não autorizam o Studio a assumir que um asset tocou apenas porque a tela está online; proof-of-play existe justamente para registrar o ciclo de reprodução.

---

## Fronteiras de segurança

- Studio: sessão de usuário + RLS;
- Player: credencial de dispositivo própria;
- backend privilegiado: valida escopo antes de executar mutações;
- frontend/APK: não recebem service-role key;
- stream gateway: upstream e egress precisam permanecer restritos;
- armazenamento local: conteúdo só é promovido após validação do contrato/integridade aplicável.

---

## Áreas ainda não fechadas

A arquitetura atual ainda precisa amadurecer em:

- atualização OTA segura do APK;
- rotação/revogação operacional de credenciais de dispositivo;
- matriz de compatibilidade com hardware/decoders Android diferentes;
- retenção e agregação de proof-of-play/telemetria;
- observabilidade central do stream gateway;
- agendamento/grupos de telas;
- deploy/rollback documentado para todos os componentes.
