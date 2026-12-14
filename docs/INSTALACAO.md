# Instalação

## O que é preciso
- Um servidor Linux com Docker (ou Node.js 20+).
- Um domínio com HTTPS. Em produção o cookie de sessão só trafega por HTTPS.
- Para gerar e publicar o app Android: JDK 17, Android SDK e a chave de assinatura (num computador de compilação).

## Configuração
Copie `.env.example` para `.env` e ajuste:

| Variável | O que é |
|---|---|
| `TECHPLAY_SESSION_SECRET` | **Obrigatória.** Texto aleatório de 32 caracteres ou mais. Sem ela o servidor não sobe em produção |
| `TECPLAY_PUBLIC_URL` | Endereço público com `https://`, gravado nos APKs gerados |
| `TECPLAY_PLATFORM_DOMAIN`, `TECPLAY_CNAME_TARGET` | Seu domínio, para subdomínios e domínios próprios das empresas |
| `TECPLAY_TRIAL_DAYS` | Dias de teste para quem se cadastra (0 desliga) |
| `TECPLAY_DEVICE_AUTH` | `strict` numa instalação nova: toda TV precisa da credencial |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_OAUTH_ORIGIN` | Opcional: entrar com Google |
| `TECREDES_BASE_URL`, `TECREDES_DRIVE_OWNER`, `TECREDES_LIVE_OWNER` | Serviço externo de Google Drive e YouTube ao vivo (ver abaixo) |

Gerar um segredo:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

**Troque o domínio de origem.** Sem `TECPLAY_PLATFORM_DOMAIN` e `TECPLAY_CNAME_TARGET`, o sistema usa o domínio do
desenvolvedor original (`grupotec.dev.br`). O app Android também: gere-o com `-PwlApiBaseUrl=https://seu.dominio`.
O arquivo `docker-compose.production.yml` é o do ambiente original; use o `docker-compose.yml`.

## Subir

```powershell
docker compose up -d --build
```

## Criar o primeiro administrador
Rode uma única vez. A senha precisa ter 12 caracteres ou mais.

```powershell
docker compose exec -e ADMIN_EMAIL=voce@empresa.com -e ADMIN_PASSWORD="sua-senha-longa" tecplay node scripts/create-admin.js
```

Sem Docker, defina `ADMIN_EMAIL` e `ADMIN_PASSWORD` e rode `npm run create-admin`.

## Backup
Tudo que muda fica em dois lugares: o volume `/data` (banco e mídias) e `/app/artifacts` (APKs). Pare o serviço ou
use a cópia do SQLite (`.backup`) antes de copiar o banco. Teste a restauração antes de precisar dela.

## Atualizar
Faça backup, traga o código novo e rode `docker compose up -d --build`. O banco é migrado ao iniciar.

## Serviços externos usados

| Serviço | Para quê | Observação |
|---|---|---|
| "Tec Redes" (`TECREDES_BASE_URL`) | Pastas públicas do Google Drive e transmissões do YouTube | **Serviço de terceiro, fora deste código.** Sem ele esses dois recursos não funcionam. O endereço padrão é o do desenvolvedor original |
| Open-Meteo | Previsão do tempo | Gratuito para uso não comercial; confirme os termos ou contrate |
| Frankfurter | Cotações | Público e gratuito |
| OpenFreeMap | Mapa de telas | Público e gratuito |
| jsDelivr, unpkg, Google Fonts | Gráfico, mapa e fonte no navegador | O painel precisa de internet |

## Geração de APK pelo painel
"Aplicativo Personalizado" compila um APK no próprio servidor e exige JDK e Android SDK (`JAVA_HOME`,
`ANDROID_HOME`, `TECPLAY_SIGNING_PROPERTIES`). **A imagem Docker deste repositório não traz essas ferramentas**, então
nela essa função não funciona. O APK padrão pode ser compilado em outro computador e publicado (ver
[APK padrão](DEFAULT_APK.md)).
