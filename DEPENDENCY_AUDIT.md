# Auditoria de dependencias

Data da verificacao: 05/09/2026

Comando executado:

```powershell
npm audit --json
```

## Resultado

- Dependencias auditadas: 193 (123 de producao e 71 opcionais).
- Vulnerabilidades: 2 low, 4 high e 1 critical.
- Nao ha dependencia de desenvolvimento declarada.
- O problema direto e `sqlite3@5.1.7`; a cadeia transitiva envolve `node-gyp`, `make-fetch-happen`, `cacache`, `http-proxy-agent`, `@tootallnate/once` e `tar`.
- O npm indica `sqlite3@6.0.1` como correcao, mas e uma major release.

## Decisao

Nao foi executado `npm audit fix --force` nem upgrade major automatico. A mudanca pode exigir validacao de API, binario nativo e compatibilidade do SQLite. A POC continua local e nao e uma base aprovada para producao enquanto essa atualizacao controlada nao for feita.

As vulnerabilidades reportadas pertencem principalmente ao caminho de instalacao/build do `sqlite3`; mesmo assim, o risco deve ser tratado antes de distribuir o projeto fora do ambiente local.
