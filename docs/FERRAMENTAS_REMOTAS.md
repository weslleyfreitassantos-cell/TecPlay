# Ferramentas remotas

Em **Telas → Ferramentas remotas**, um administrador pode ativar o diagnóstico de uma tela. O acesso começa desativado. Ao desativá-lo, a última telemetria é apagada e os comandos pendentes são cancelados.

O shell aceita `status`, `memory`, `storage`, `network` e `refresh`. Os quatro primeiros consultam a saúde do Player. `refresh` solicita nova leitura da programação. Não há execução de comandos do sistema, acesso a arquivos ou exposição de credenciais. O Player precisa estar atualizado e conectado para responder.

No Android, toque duas vezes na reprodução ou pressione OK/Enter no controle. O menu mostra versão, rede, memória e espaço e permite ajustar brilho e orientação local. A opção de orientação **Seguir programação** restaura o controle da playlist. Os ajustes são locais ao aparelho.

## Agentes MCP

Na aba **Conexão MCP**, gere um token e copie-o antes de fechar. O token é válido por 90 dias, pertence à empresa e pode ser revogado na mesma tela. Configure um cliente MCP com transporte Streamable HTTP, URL `https://SEU-DOMINIO/api/mcp` e cabeçalho `Authorization: Bearer TOKEN`. Guarde o token no gerenciador de segredos do cliente.

O servidor oferece `list_screens` e `get_screen_diagnostics` (`screen_id`). Ambos são somente leitura e limitados à empresa do token. O transporte responde JSON e funciona sem sessão de servidor. Clientes de navegador exigem que a origem exata seja incluída em `TECPLAY_MCP_ALLOWED_ORIGINS`, separada por vírgulas. Clientes locais sem cabeçalho Origin não precisam dessa configuração.

Atualize primeiro o servidor e depois o APK. Players antigos continuam a reproduzir, mas não respondem aos diagnósticos. A validação de toque e controle físico depende de um dispositivo Android autorizado.
