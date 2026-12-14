# Endurecimento de segurança

## O que mudou
- **Ativação:** código gerado com CSPRNG; 10 tentativas erradas por usuário a cada 15 minutos (ativar, reativar e substituir dispositivo).
- **Credencial de dispositivo:** `POST /api/player/register` devolve `deviceSecret` (só o hash fica no banco). O player envia `Authorization: Device <segredo>`. Depois do primeiro uso o segredo passa a ser obrigatório para aquele dispositivo.
- **SSRF:** RSS e imagens cadastrados por usuários não alcançam endereços internos, inclusive via redirecionamento.
- **Player Android:** builds release só usam HTTPS; `allowBackup` desligado.
- **Web:** cabeçalhos de proteção, HSTS em produção e recusa de escrita autenticada vinda de outra origem.

## Ordem de publicação
1. Publicar o servidor com `TECPLAY_DEVICE_AUTH` vazio. Players antigos continuam funcionando.
2. Definir `TECPLAY_PUBLIC_URL` e gerar o APK novo (subir o `versionCode`). Testar em um aparelho real antes de distribuir.
3. Atualizar todos os players.
4. Só então definir `TECPLAY_DEVICE_AUTH=strict`.

## Limitações conhecidas
- Durante a transição, um dispositivo que ainda não usou segredo continua acessível só pelo UUID. Quem tiver o UUID de um deles pode registrar um segredo antes do aparelho; a correção é substituir o dispositivo no Studio.
- Em `strict`, um aparelho já autorizado que nunca recebeu segredo precisa ser ativado novamente.
- Em `strict`, o simulador web (`/player-simulator`) deixa de funcionar.
- O player não confere o SHA-256 das mídias: vídeo e áudio são reproduzidos por streaming. A integridade em trânsito depende do HTTPS.
- A CSP cobre só `frame-ancestors`, `object-src` e `base-uri`; restringir scripts exige revisar o front.
