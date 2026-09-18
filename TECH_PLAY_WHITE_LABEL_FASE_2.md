# Tec Play — White Label Fase 2

## Marco 6 — homologação do pipeline

O endpoint de geração cria jobs `QUEUED`, aciona o worker assíncrono, executa Gradle em workspace isolado e valida assinatura, fingerprint oficial, package, label, versionCode, versionName e `LEANBACK_LAUNCHER` antes de publicar o APK.

O artifact é armazenado sob `artifacts/android`, recebe SHA-256 persistido e o download protegido compara o hash baixado com o hash do job. O worker limita a execução a um build por vez e marca builds `BUILDING` interrompidos no restart como `FAILED`.

Fingerprint oficial: `52:33:C9:CD:A4:76:B3:44:DD:67:95:FE:18:86:92:64:1A:5A:54:D7:87:BD:DD:EE:0A:7D:FE:31:8B:70:82:5C`.

Homologação real em 2026-09-06:

- Tec Play: job `6c32e58f-91ba-4aeb-928a-2658f66e3429`, `BUILDING → SUCCESS`, `com.techplay.tecplayer`, `1.0.101`/101, artifact/download SHA `3D3922478A2E56EBCA6B285210A5BA888C2F40825BAF6936340FD06C9D6E4790`.
- Coca-Cola: job `20adb54a-2acc-4471-9043-40e0b52efe56`, `BUILDING → SUCCESS`, `br.com.tecplay.cocacola`, `1.0.101`/101, artifact/download SHA `7978C921E2ABA705467EBA101F7EC22E598C67E4AD78C3DD70C3754936D53B90`.
- Os dois passaram pela assinatura oficial, metadata Android TV e auditoria de download; os hashes são distintos.

## Verificações

`npm test`: 64/64. Verificações sintáticas de `src/db.js`, `src/server.js`, `src/android-build-worker.js` e `public/app.js`: OK.

`npm audit --omit=dev` reportou 7 vulnerabilidades transitivas (2 low, 4 high, 1 critical). Não executar `npm audit fix --force` sem decisão específica, pois a correção indicada troca sqlite3 por uma versão major.

Ainda pendente de homologação: polling visual sem refresh, concorrência/recovery/restart com builds reais e validação manual autenticada do Marco 3.

## Homologação adicional

- Recovery automatizado validado: job BUILDING stale vira FAILED no startup, com inished_at e mensagem de reinício.
- Suíte: 65/65 aprovados.
- Concorrência formal de dois builds e restart persistente dos jobs reais ainda não foram declarados concluídos.


## Concorrência e persistência

- Dois builds reais em fixtures: Job A 4822a96-3934-4eab-ac37-a19fbf15da55; Job B 3b3a1c4-2652-4ae2-9721-3637bdb574f6. A sequência observada foi A BUILDING / B QUEUED; depois A SUCCESS / B BUILDING; por fim ambos SUCCESS. Máximo simultâneo: 1.
- Restart em banco persistente temporário preservou os dois SUCCESS, artifacts e histórico.
- SHA de download pós-restart igualou o artifact em ambos: A F7EBB193B51F16A853E4A43C77DBC132F97F26F3CB9B878A980E28F2492385F7; B 15CAD7F8AF7B2438833A527D79C6FB1359DF855E7FADD43A895F16DBA2BC7779.


## Fechamento do Marco 6

Foi criado, com autorização explícita, o perfil local TecPlay Homologação no banco real. O job b3b57bc-797f-48c8-bab3-6aa975c96369 foi criado pelo endpoint e chegou a SUCCESS após Gradle, assinatura e metadata. O Studio foi reiniciado com o mesmo data/techplay.db; o job permaneceu SUCCESS e o download pós-restart teve SHA BBDB63C3FFDED71614971DDC3AD0A54DDAFAF27B5C7405670F2C08D7B813AEAE, igual à persistida.

**Marco 6: CONCLUÍDO.** A Fase 2 está tecnicamente concluída. Permanece somente a validação visual manual autenticada do Marco 3.

