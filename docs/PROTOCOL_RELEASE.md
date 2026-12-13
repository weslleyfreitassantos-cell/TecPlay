# Protocolo obrigatório de engenharia e publicação ? Old TecPlay

Vigente desde 09/12/2026. Escopo: repositório Old TecPlay e container grupotec-techplay. New TecPlay não faz parte deste fluxo.

## Regras obrigatórias

1. GitHub é a fonte de verdade do código. Antes de editar, sincronizar a main (fetch), identificar a release efetiva, registrar SHA e criar branch/worktree a partir da main atualizada.
2. Nunca editar código, sobrescrever assets, executar hotfix ou criar release manual diretamente na VPS de produção. A VPS recebe apenas artefatos de commits publicados, pelo processo de deploy estabelecido. Inspeção de logs e leitura do estado são permitidas; segredos e operações de infraestrutura seguem controle separado.
3. Preservar alterações de colaboradores: não usar force-push, reset destrutivo nem rollback de código como substituto da integração. Resolver conflitos com revisão do diff.
4. Validar localmente ou em laboratório isolado: testes específicos, regressões, build e verificação de segredos. Registrar evidências, falhas preexistentes e limitações. Não publicar correção com falha nova.
5. Commit com escopo claro, push da branch, pull request, revisão e merge na main. Confirmar que a main remota contém o commit antes de qualquer deploy.
6. Build/release vinculados ao SHA imutável da main. Usar o fluxo oficial de publicação; não construir/publicar a partir de arquivos soltos. Preservar banco, sessões, volumes e imagem anterior; confirmar health e smoke tests. Rollback somente para artefato versionado e identificado.
7. Nunca versionar credenciais OAuth, JSON do Google, .env real, tokens ou dados de usuários. Manter exemplos sem valores secretos.
8. Login social: somente Google; Apple removido. Usuários existentes e ativos com e-mail elegível; novos usuários Google verificados completam nome e empresa pelo fluxo de cadastro existente, sem senha obrigatória e sem licenças adicionais. Super Admin permanece com autenticação tradicional. Testar autenticação real antes de declarar concluída.
9. Registro final: branch, PR, SHA aprovado, testes, artefato, status de deploy, pendências. Se algum gate estiver bloqueado, parar antes da publicação e informar.
10. Internacionalização obrigatória: todo texto novo ou alterado da interface deve estar disponível em português, inglês e espanhol no mesmo commit. Use o catálogo central e os helpers de tradução para texto estático e dinâmico, teste os três idiomas e garanta tradução após renderizações assíncronas. Não publique telas com mistura de idiomas.

## Incidente de 09/12/2026

O OAuth publicado fora do Git sobre f0f2db8 foi substituído por releases posteriores. A recuperação deve ser feita sobre a main atual, sem descartar os commits dos colaboradores. A sincronização do relógio/NTP da VPS continua pendente de operação de infraestrutura; a autenticação valida o horário de resposta HTTPS do Google de forma limitada e preserva a expiração dos tokens. Login real ainda requer validação.

## Configuração Google

Variáveis de servidor: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_OAUTH_ORIGIN. Origem de produção: https://tecplayer.grupotec.dev.br. Callback: https://tecplayer.grupotec.dev.br/api/v1/auth/oauth/google/callback. Nenhum segredo deve entrar no repositório. O login por senha permanece disponível.
