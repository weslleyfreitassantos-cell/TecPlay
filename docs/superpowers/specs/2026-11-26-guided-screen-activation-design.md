# Ativação guiada de telas no TecPlay

## Intenção

Trocar o rótulo visível **Players** por **Telas** e tornar a ativação de um dispositivo mais clara, seguindo o fluxo que o usuário aprovou para o TecPlay. A empresa ativa da sessão permanece selecionada durante todo o cadastro.

## Resultado esperado

Na área **Telas**, a pessoa percorre cinco etapas: **App → Código → Identificação da tela → Licença e playlist → Revisão/ativação**. A etapa do app orienta a instalação e abertura do TecPlay; a etapa seguinte recebe o código de seis dígitos exibido pelo dispositivo. A tela é identificada por nome e, quando disponível no formulário, descrição/local. Em seguida, a pessoa escolhe uma licença disponível e pode associar uma playlist ativa da mesma empresa. A revisão mostra as escolhas e só ativa após confirmação explícita.

## Abordagens consideradas

- **Ajustar o modal existente com um passo a passo:** reaproveita a ativação por código e a associação de playlist do TecPlay, com menor mudança de navegação. **Escolhida pelo usuário.**
- Criar uma página independente para ativação: daria mais espaço ao fluxo, mas separaria uma tarefa curta da tela de dispositivos.
- Reproduzir todas as etapas do SigX: introduziria conceitos que o TecPlay não tem como canal, campanha e painel de cliente.

## Limites e decisões

- O fluxo usa a empresa vinculada à sessão; não oferece troca de empresa dentro do assistente.
- A licença é obrigatória. A playlist é opcional porque telas podem ser ativadas antes de receber programação.
- A associação de playlist será validada e gravada na mesma transação da ativação. Licença, tela, dispositivo e playlist precisam pertencer ao escopo da empresa atual.
- Não serão criados módulos de canal, campanha ou painel de cliente, nem novos tipos de dispositivo.
- O assistente não mostrará links de instalação que o projeto ainda não disponibiliza; seguirá as instruções existentes de instalação.
- Textos visíveis na navegação e nas ações usarão **Telas**; nomes internos de API e modelo de dados não serão renomeados.

## Verificação de conclusão

- A navegação e o cabeçalho usam **Telas**.
- Um código válido permite revisar nome, licença e playlist antes de confirmar.
- A confirmação ativa dispositivo e tela e associa a playlist escolhida; sem playlist, a tela continua sem associação.
- Código inválido/expirado, licença indisponível ou playlist fora da empresa falham sem concluir parcialmente a ativação.
- Testes existentes de ativação continuam passando e novos testes cobrem sucesso, playlist opcional e isolamento de empresa.
