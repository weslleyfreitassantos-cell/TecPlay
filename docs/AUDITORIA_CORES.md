# Auditoria de cores do painel

## Executar

Execute `npm run colors:audit -- caminho-do-relatorio.json` com Node 22 ou superior e Chrome, Edge ou Chromium instalado. Se necessário, informe o executável em `CHROMIUM_PATH`. O script abre um servidor local com banco em memória e contas de demonstração. Não utiliza dados de produção.

O tamanho padrão é 1440 × 900. Para testar outra resolução, configure `AUDIT_WIDTH` e `AUDIT_HEIGHT`, por exemplo 375 e 812.

## Cobertura

O relatório percorre a navegação disponível para administrador de empresa e superadministrador, nos temas claro e escuro, incluindo as seções de conteúdo. Cada registro contém a tela, o número de textos avaliados, os elementos que exigem revisão visual e as combinações abaixo do contraste esperado.

O cálculo considera a luminância relativa WCAG e usa 4,5:1 para texto comum e 3:1 para texto grande. Cores semitransparentes são compostas sobre os fundos ancestrais. Fundos com imagens, gradientes ou opacidade são encaminhados para revisão visual.

## Limites

A auditoria automática cobre o conteúdo renderizado com os dados de demonstração. Modais, estados de foco e passagem do mouse, conteúdos de empresas reais, imagens e telas do aplicativo Android exigem verificação complementar. As contagens incluem repetições entre telas e temas. A ausência de alertas automáticos não certifica acessibilidade integral.

Os testes de `tests/color-contrast.test.js` verificam também a escolha de texto sobre cores configuráveis. As cores originais das marcas continuam preservadas nas superfícies.
