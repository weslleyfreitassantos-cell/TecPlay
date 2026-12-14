# APK padrão

APK genérico do TecPlay, para empresas sem aplicativo próprio (inclusive em período de teste). Fica em
`/download/tecplay.apk`, **sem login**, e aparece na página "Instalar o app".

## Publicar

Exige a chave de assinatura oficial (ver [assinatura](ASSINATURA_ANDROID.md)). Não publique APK de debug: ele
aponta para um servidor local.

```powershell
$env:TECPLAY_SIGNING_PROPERTIES = "<caminho do arquivo de assinatura, fora do repositório>"
.\TecPlayer\gradlew.bat -p TecPlayer assembleRelease
```

Copie `TecPlayer/app/build/outputs/apk/release/app-release.apk` para
`artifacts/android/default/TecPlay.apk` no volume de artefatos do servidor (ou aponte
`TECPLAY_DEFAULT_APK` para outro arquivo). Sem o arquivo, o painel simplesmente não oferece o APK padrão.

Para atualizar, gere com `-PwlVersionCode` maior que o anterior e a mesma chave.
