# Show

> Digital signage com Studio web, Player Android offline-first e reprodução orientada a revisões imutáveis.

[![Web CI](https://github.com/SamDevlab/show/actions/workflows/web-ci.yml/badge.svg)](https://github.com/SamDevlab/show/actions/workflows/web-ci.yml)
[![Android CI](https://github.com/SamDevlab/show/actions/workflows/android-ci.yml/badge.svg)](https://github.com/SamDevlab/show/actions/workflows/android-ci.yml)
[![Stream CI](https://github.com/SamDevlab/show/actions/workflows/stream-ci.yml/badge.svg)](https://github.com/SamDevlab/show/actions/workflows/stream-ci.yml)

Show é uma plataforma de **digital signage** construída para manter conteúdo reproduzindo mesmo quando a rede falha. O sistema combina um Studio responsivo, backend Supabase, Player Android em Kotlin/Media3 e um gateway próprio para fontes HLS.

A arquitetura não trata o player como um navegador remoto. Uma publicação gera uma **revision imutável**; o Android baixa, valida e promove essa revisão somente quando o conteúdo está íntegro. A revisão anterior permanece como **last-known-good**.

---

## Estado atual

| Área | Implementação atual |
|---|---|
| Studio | React 19 + TypeScript + Vite, layout responsivo, biblioteca de mídia e editor interno de playlists |
| Backend | Supabase Auth, PostgreSQL, Storage, RLS, RPCs e Edge Functions |
| Player | Android, Kotlin, Jetpack Compose e Media3/ExoPlayer |
| Publicação | manifests versionados, revisions imutáveis, staging → validação → ativação |
| Integridade | SHA-256 para assets estáticos e last-known-good |
| Reprodução | player persistente, preload, troca sincronizada por frame e duração por item |
| Vídeo | replay de MP4 e controle explícito de duração |
| Live | HLS, fontes TecLive e Show Stream Gateway |
| Observabilidade | heartbeat, telemetria de sincronização e diagnóstico `FIRST_LOSS` |
| Evidência | proof-of-play persistente, inclusive com fila offline no Android |
| CI | build web, testes/build do gateway e geração/verificação do APK Android |

---

## Arquitetura

```mermaid
flowchart LR
    U[Operador] --> STUDIO[Studio React / Vite]
    STUDIO --> AUTH[Supabase Auth]
    STUDIO --> DB[(PostgreSQL)]
    STUDIO --> STORAGE[Supabase Storage]

    STUDIO --> PUB[Publicação de playlist]
    PUB --> MANIFEST[Manifest versionado]

    PLAYER[Android Player] -->|autenticação do dispositivo| API[Edge Functions]
    API --> DB
    API --> MANIFEST

    MANIFEST --> SYNC[Staging local]
    STORAGE --> SYNC
    SYNC --> VERIFY[SHA-256 / integridade]
    VERIFY --> ACTIVE[Revision ativa]
    ACTIVE --> LKG[Last-known-good]

    LIVE[HLS / live source] --> GATEWAY[Show Stream Gateway]
    GATEWAY --> PLAYER

    PLAYER --> POP[Proof-of-play offline queue]
    POP --> API
    PLAYER --> TELEMETRY[Heartbeat / sync diagnostics]
    TELEMETRY --> API
```

---

## Modelo de publicação

O Studio publica estado, não comandos individuais de reprodução:

```text
playlist editável
      ↓
publish
      ↓
revision N+1 imutável
      ↓
player recebe manifest
      ↓
download / staging
      ↓
validação dos assets
      ↓
ativação somente se íntegro
      ↓
revision N+1 ativa
revision N preservada como last-known-good
```

Uma revisão incompleta não deve substituir a revisão que já está funcionando.

---

## Reprodução contínua

O Player Android usa uma estratégia persistente de reprodução em vez de recriar o player a cada item.

O fluxo atual inclui:

- dois slots Media3/ExoPlayer para preparar a próxima mídia;
- preload antes da transição;
- espera pelo primeiro frame antes da troca visual;
- troca sincronizada com frame da UI;
- replay de vídeo quando a duração configurada é maior que o arquivo;
- avanço pelo término natural quando não existe duração explícita;
- tratamento separado para mídia estática e transmissão ao vivo;
- watchdog e tentativas limitadas de recuperação para streams;
- fallback para o próximo item quando uma mídia não consegue ser preparada/ativada.

O objetivo arquitetural é evitar tela preta e intervalos artificiais entre itens reproduzíveis; condições reais de device/decoder/source ainda precisam ser validadas em uma matriz de hardware antes de qualquer garantia absoluta de continuidade.

---

## Live streaming

Show suporta itens live em manifest versionado e possui um **Show Stream Gateway** próprio para HLS.

O gateway existe para concentrar regras que não devem ficar dispersas no APK, incluindo:

- reescrita de manifests HLS;
- validação de upstream público;
- proteção contra destinos privados/internos;
- compatibilidade controlada com fontes tokenizadas;
- testes automatizados de rewriting;
- política explícita de origem confiável.

O Player possui recuperação específica para streams e não tenta cachear uma transmissão como se fosse asset estático.

---

## Proof-of-play e telemetria

O Android emite eventos duráveis de reprodução:

```text
PLAY_STARTED
PLAY_COMPLETED
PLAY_FAILED
```

Quando está offline, os eventos permanecem em fila local e são enviados em lote quando a conectividade retorna. O backend mantém um ledger de proof-of-play associado a tela, revisão e asset.

Separadamente, a telemetria informa estado de sincronização, revisão local e diagnósticos de primeira perda (`FIRST_LOSS`). Isso evita reduzir saúde operacional a um simples “online/offline”.

---

## Stack

**Studio**

- React 19
- TypeScript 5.9
- Vite 7
- Supabase JS

**Backend**

- Supabase Auth
- PostgreSQL
- Row Level Security
- Storage
- RPCs / Edge Functions

**Player**

- Kotlin
- Android / Jetpack Compose
- Media3 ExoPlayer + HLS
- armazenamento local de revisão/proof-of-play

**Streaming**

- Node.js 22+
- TypeScript
- Express 5
- HLS manifest rewriting

---

## Estrutura

```text
show/
├── apps/
│   ├── web/                    Studio
│   └── android/                Player
├── contracts/
│   └── manifest/               contratos versionados
├── services/
│   └── stream-gateway/         gateway HLS
├── supabase/
│   ├── migrations/
│   └── functions/
├── docs/
│   ├── architecture.md
│   └── quickstart-v01.md
└── .github/workflows/
    ├── web-ci.yml
    ├── android-ci.yml
    └── stream-ci.yml
```

---

## Quick start

### Studio

```bash
cd apps/web
npm install
npm run typecheck
npm run dev
```

A configuração pública do Supabase é usada pelo cliente; **service-role keys e outros secrets privilegiados nunca devem ser colocados no bundle do Vite**.

### Android

Abra `apps/android` no Android Studio ou use o fluxo Gradle documentado no projeto.

O backend pode ser configurado no Player em runtime. Para builds configurados por propriedade:

```properties
SHOW_FUNCTIONS_BASE_URL=https://YOUR_PROJECT.supabase.co/functions/v1
```

O APK não deve conter service-role key. O dispositivo recebe sua própria credencial no processo de registro.

### Stream Gateway

```bash
cd services/stream-gateway
npm install
npm run typecheck
npm test
npm run build
npm start
```

---

## CI

### Web

```bash
cd apps/web
npm run typecheck
npm run build
```

### Stream Gateway

```bash
cd services/stream-gateway
npm run typecheck
npm test
npm run build
```

### Android

O workflow Android:

- prepara JDK/Android SDK/Gradle;
- usa certificado de teste estável entre builds de CI;
- gera o APK debug;
- calcula SHA-256 do artefato;
- verifica assinatura com `apksigner`;
- publica APK + hash + fingerprint do certificado como artefatos do GitHub Actions.

---

## Segurança e limites

Princípios atuais:

- RLS protege a superfície do Studio;
- RPCs privilegiadas devem validar identidade/escopo explicitamente;
- device credentials são separadas da sessão do Studio;
- nenhuma chave privilegiada deve existir no frontend ou APK;
- assets estáticos são verificados antes de promoção;
- upstreams de streaming não devem permitir acesso arbitrário a redes privadas;
- remoção de mídia precisa respeitar referências existentes em playlists/publicações.

Antes de tornar o projeto público ou colocá-lo em produção, ainda é recomendada uma revisão formal de threat model, retenção de proof-of-play/telemetria, rotação de credenciais, políticas de egress do gateway e atualização segura do APK.

---

## Próximos passos relevantes

- matriz de testes em hardware Android/TV boxes diferentes;
- testes automatizados adicionais do motor de reprodução Android;
- E2E web cobrindo edição/publicação de playlists;
- agendamento e grupos de telas;
- estratégia segura de OTA/update do Player;
- métricas operacionais de falhas por asset/source/device;
- documentação de deploy e rollback;
- política explícita de retenção de telemetria e proof-of-play.

---

## Princípios

1. **offline-first** para conteúdo estático;
2. contratos e revisions versionados;
3. publicação imutável;
4. downloads em staging antes da promoção;
5. SHA-256 antes da ativação de assets estáticos;
6. last-known-good preservado;
7. credencial própria por dispositivo;
8. nenhuma secret key privilegiada no cliente;
9. telemetria não substitui estado autoritativo;
10. a UI organiza o fluxo como **mídia → playlist → tela → publicar**.

Consulte [`docs/architecture.md`](docs/architecture.md) para detalhes do modelo de ativação.
