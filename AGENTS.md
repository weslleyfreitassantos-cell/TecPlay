# Old TecPlay ? instrucoes obrigatorias

Antes de qualquer alteracao, leia docs/PROTOCOL_RELEASE.md.

GitHub primeiro: fetch, branch, testes, commit, push, PR, merge e release do SHA aprovado. Nunca editar ou publicar codigo diretamente na VPS. Preserve alteracoes de colaboradores, dados e segredos.

## Regra obrigatória de internacionalização

- Todo texto visível ao usuário em qualquer recurso, tela, modal, notificação, estado vazio, validação, botão, tooltip ou mensagem dinâmica deve funcionar nos três idiomas do sistema: português (idioma de origem), inglês e espanhol.
- Ao adicionar ou alterar texto, inclua as traduções em inglês e espanhol no mesmo commit, usando o catálogo central de localização (`localizedText` / `LANGUAGE_TRANSLATIONS`) e os helpers `translateText` apropriados para valores dinâmicos. Não deixe texto novo fixo em apenas um idioma.
- Preserve nomes próprios, marcas e termos técnicos padronizados; traduza os rótulos e explicações ao redor deles.
- Inclua testes que verifiquem os textos novos nos três idiomas e em cada estado relevante da tela. Para conteúdo injetado ou renderizado de forma assíncrona, garanta que a tradução seja aplicada após cada renderização e atualização.
- Antes de concluir qualquer mudança de interface, revise a tela com português, inglês e espanhol selecionados e corrija qualquer mistura de idiomas.
