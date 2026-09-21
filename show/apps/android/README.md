# Show Player Android

## Integração local com o Tec Play

O aplicativo foi configurado para usar, por padrão, o backend local do Tec Play:

```text
http://10.0.2.2:3100/api/player/show
```

`10.0.2.2` aponta para o computador quando o APK roda no emulador Android. Para um aparelho físico, informe o IP local do computador na tela de configuração ou durante o build:

```powershell
.\gradlew.bat assembleDebug -PSHOW_FUNCTIONS_BASE_URL=http://192.168.0.10:3100/api/player/show
```

O backend local gera o código comercial de ativação, valida licença/terminal/dispositivo, entrega o manifest versionado e recebe heartbeat e eventos offline. O modo HTTP sem TLS é apenas para desenvolvimento local.

## Test signing

Debug APKs produced by CI use an explicit test keystore restored from the GitHub Actions cache key `show-android-test-keystore-v2`.

This makes consecutive CI builds update-compatible while that cache entry is retained. The workflow verifies the APK with `apksigner` and publishes the certificate SHA-256 digest together with the APK artifact.

This test identity is not the production signing strategy. A production release must use a dedicated long-lived signing key stored outside the repository and injected through protected CI secrets.
