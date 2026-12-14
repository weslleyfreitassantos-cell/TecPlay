# App de TV (TecPlayer)

## Abrir sozinho ao ligar
O app registra o início junto com o aparelho. Até o Android 9 não precisa de nada. No Android 10 ou mais novo é
preciso liberar **Sobrepor outros apps** uma vez: o app abre essa tela na primeira execução (no Android 11 ou mais novo abre a lista de
todos os apps: toque em TecPlay e libere). Se o aparelho não tiver a tela, use:

```powershell
adb shell appops set com.techplay.tecplayer SYSTEM_ALERT_WINDOW allow
```

Em app personalizado, troque `com.techplay.tecplayer` pelo identificador da empresa.

**O aparelho não pode ter bloqueio de tela** (senha, PIN ou padrão): o Android só inicia apps depois do primeiro
desbloqueio. Com bloqueio, o app só abre depois que alguém desbloquear.

## Sem internet
- A TV guarda a playlist atual e os arquivos dela (imagens, vídeos, áudios e logo do rodapé).
- Sem servidor, continua exibindo por até **30 dias** desde o último contato.
- Playlist removida, tela revogada, licença vencida ou suspensa apagam a cópia assim que o servidor é alcançado.
- Cotações e previsão do tempo do rodapé ficam com o último valor recebido.

## Conferir num aparelho

Já conferido num Lenovo Tab M9 (Android 13): imagens e vídeo tocando sem acesso ao servidor, inclusive fechando e
reabrindo o app. Depois de reiniciar, abriu sozinho e tocou sem servidor (cerca de 1 minuto após o desbloqueio).
Rodapé (logo, relógio, clima e cotações) e tela dividida com vídeo também conferidos, com e sem servidor. Nas áreas
divididas, cada área tem a opção "Como exibir": preencher (padrão, corta as bordas), mostrar inteiro (pode sobrar
faixa) ou esticar (pode distorcer). **Falta:** uma TV Box.

Roteiro:
1. Ativar a tela e esperar a playlist tocar uma volta inteira.
2. Desligar a internet: continua tocando.
3. Desligar e ligar a TV sem internet: o app abre e toca.
4. Religar a internet e trocar um arquivo: a TV atualiza em cerca de 15 segundos.

## Agendamento por mídia
No editor da playlist, o botão abaixo do nome da mídia ("Sempre") define **do dia / até o dia**, **das / às** e os
**dias da semana**. A TV avalia a regra com o relógio dela, também sem internet, e confere de novo a cada 15
segundos quando nada está no horário (tela preta). Um horário como 22:00 às 02:00 vale para o dia em que começou.

- A TV precisa do app novo; o anterior exibe a mídia sempre.
- Vale para mídias enviadas. Pastas do Google Drive e conteúdos automáticos não têm agendamento.
- Ainda não existe trocar de playlist inteira por horário.
