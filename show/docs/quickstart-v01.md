# Show v0.1 — quickstart

Esta fatia conecta Studio, Supabase e Player Android.

## 1. Supabase

Crie ou use um projeto Supabase e aplique as migrations:

```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

Depois publique as funções do player:

```bash
supabase functions deploy device-register
supabase functions deploy player-manifest
supabase functions deploy heartbeat
```

As três funções usam autenticação própria do dispositivo (`deviceId` + `deviceSecret`) e estão configuradas com `verify_jwt = false`. A secret key do projeto fica somente no ambiente da Edge Function.

## 2. Studio web

```bash
cd apps/web
cp .env.example .env.local
```

Preencha:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

O Studio usa Supabase Auth. No primeiro login autenticado, `bootstrap_user_organization()` cria automaticamente a primeira organização e o vínculo do usuário.

Sem essas variáveis, o Studio continua abrindo em **modo demonstração** para validar a interface sem backend.

## 3. Player Android

Não coloque secret key do Supabase no APK.

A partir do Player `0.2.1`, a URL pública das Edge Functions pode ser configurada **diretamente no APK**, sem recompilar:

```text
https://YOUR_PROJECT.supabase.co/functions/v1
```

Na primeira abertura, informe a URL na tela **Configurar servidor** e toque em **Salvar e conectar**. A URL fica salva localmente no dispositivo. Na tela de pareamento, **Alterar servidor** permite trocar o backend; ao trocar, a credencial do dispositivo anterior é removida automaticamente.

Opcionalmente, builds dedicados podem continuar trazendo um servidor pré-configurado via Gradle/GitHub Actions:

```properties
SHOW_FUNCTIONS_BASE_URL=https://YOUR_PROJECT.supabase.co/functions/v1
```

Nenhuma `service_role`/secret key deve ser colocada no APK.

## 4. Primeiro teste

1. Instale e abra o APK.
2. Informe a URL das Edge Functions, se o build não tiver uma URL embutida.
3. Copie o código de 6 dígitos exibido.
4. No Studio, abra **Telas** e conecte o código.
5. Envie uma imagem ou MP4 em **Mídias**.
6. Crie uma playlist.
7. Em **Telas**, escolha a playlist e clique em **Publicar**.
8. O servidor cria uma revision imutável.
9. O player baixa cada asset, valida tamanho e SHA-256 e só então ativa a revision.
10. Desligue a internet.
11. O conteúdo ativo continua sendo reproduzido e aparece o indicador `OFFLINE`.

## Contrato de integridade

```text
manifest recebido
  -> todos os assets baixados
  -> size check (quando disponível)
  -> SHA-256 PASS
  -> manifest persistido
  -> active-revision atualizado
```

Se qualquer passo falhar, o pointer ativo não é alterado. O player tenta usar a última revision válida já armazenada.
