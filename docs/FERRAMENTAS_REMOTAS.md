# Ferramentas remotas

Em **Telas → Ferramentas remotas**, um administrador pode ativar o diagnóstico de uma tela. O acesso começa desativado. Ao desativá-lo, a última telemetria é apagada e os comandos pendentes são cancelados.

O shell aceita `status`, `memory`, `storage`, `network` e `refresh`. Os quatro primeiros consultam a saúde do Player. `refresh` solicita nova leitura da programação. Não há execução de comandos do sistema, acesso a arquivos ou exposição de credenciais. O Player precisa estar atualizado e conectado para responder.

No Android, toque duas vezes na reprodução ou pressione OK/Enter no controle. O menu mostra versão, rede, memória e espaço e permite ajustar brilho e orientação local. A opção de orientação **Seguir programação** restaura o controle da playlist. Os ajustes são locais ao aparelho.

## Agentes MCP

Na aba **Conexão MCP**, escolha as permissões, gere um token e copie-o antes de fechar. O token é válido por 90 dias, pertence à empresa e pode ser revogado na mesma tela. Configure um cliente MCP com transporte Streamable HTTP, URL `https://SEU-DOMINIO/api/mcp` e cabeçalho `Authorization: Bearer TOKEN`. Guarde o token no gerenciador de segredos do cliente.

O token também pode acessar as subempresas ativas da empresa que o gerou. Use `list_organizations` para descobrir os IDs e passe `organization_id` nas ferramentas para selecionar uma delas. Sem esse parâmetro, a chamada usa a empresa do token. Um token de subempresa acessa somente sua própria árvore. Empresas suspensas e empresas fora da árvore ficam bloqueadas.

**Permitir comandos remotos** libera `request_screen_command` com `organization_id`, `screen_id`, `command` e `confirm: true`. A tela precisa ter acesso remoto habilitado. Os comandos aceitos são os mesmos do Studio. As permissões do criador e as restrições de ferramentas continuam sendo verificadas.

O acesso padrão oferece `list_screens` e `get_screen_diagnostics` (`screen_id`). Para campanhas, habilite **Permitir criar e editar campanhas** ao gerar o token. Isso libera `list_campaigns`, `list_media`, `upload_media`, `create_campaign` e `update_campaign`. Campanhas correspondem às playlists do Studio.

`upload_media` aceita até 6 MiB em base64. Para arquivos maiores, use `begin_media_upload`, envie cada parte numerada a partir de zero com `upload_media_part` e conclua com `finish_media_upload`. O limite é 512 MiB por arquivo, com partes de 4 MiB. `cancel_media_upload` descarta um envio pendente.

**Permitir publicar em telas** libera `publish_campaign` com `campaign_id`, `screen_id` e `confirm: true`. Alterar uma campanha já atribuída a uma tela também exige essa permissão. O servidor revalida a permissão de gestão de playlists do criador do token em cada chamada. Tokens antigos permanecem somente leitura.

O transporte responde JSON e funciona sem sessão de servidor. Clientes de navegador exigem que a origem exata seja incluída em `TECPLAY_MCP_ALLOWED_ORIGINS`, separada por vírgulas. Clientes locais sem cabeçalho Origin não precisam dessa configuração.

Atualize primeiro o servidor e depois o APK. Players antigos continuam a reproduzir, mas não respondem aos diagnósticos. A validação de toque e controle físico depende de um dispositivo Android autorizado.

### Operações adicionais

- Consulta e busca: `get_campaign`, `search_media`, `list_groups`, `list_frames`.
- Programação: `save_group`, `attach_group`, `schedule_item`, `schedule_campaign`.
- Diagramação e rodapé interativo: `list_weather_resources`, `create_frame` (aceita presets como `side-left-main-footer`, `layout_key: "custom"` com `zones`, e objeto `footer` completo), `configure_frame_footer` (ativa e personaliza widgets de relógio/clima/cotações/logo, faixa superior de avisos `bannerMessages`, cores, altura e estilo `classic`/`split-banner` por `frame_id` ou `campaign_id`), `attach_frame`, `move_item_to_frame`, `add_frame_block`, `set_frame_fit`.
- Prévia e publicação: `campaign_preview_link` retorna um caminho que exige sessão autorizada no Studio. `preview_publication` mostra a atribuição atual. `publish_batch` exige `confirm: true` e permissão de publicação. Repetir a mesma atribuição não publica novamente.
- Versões: `list_versions` e `restore_version` usam instantâneos de campanhas simples anteriores a alterações feitas pelo MCP. Campanhas com módulos, agrupamentos, frames ou horários não são restauradas por esse mecanismo.
- Com a permissão de relatórios, `playback_report`, `screen_health`, `screen_locations` e `remote_logs` consultam dados da empresa. A localização disponível no legado é manual; histórico GPS não está disponível.

Em **Restringir ferramentas por token**, selecione ferramentas individuais além das permissões de grupo. As duas restrições se combinam. O servidor registra o nome da ferramenta chamada na auditoria sem registrar os argumentos. A busca usa nome, tipo e duração; a biblioteca legada não possui tags pesquisáveis.
