# TecPlay + Show

Workspace combinado e seguro dos dois projetos locais:

- [`show/`](show/) — plataforma Show, com Studio React, Supabase, player Android e gateway HLS.
- [`tecplay/`](tecplay/) — Studio/API local do TecPlay, SQLite, simulador e integração local do player.

## Estratégia da mescla

Os projetos foram mantidos em diretórios próprios porque possuem arquiteturas, toolchains e implementações Android diferentes. Nenhum arquivo-fonte de um projeto substitui silenciosamente o equivalente do outro.

As cópias foram feitas a partir dos estados locais atuais, incluindo alterações não commitadas. Os diretórios `.git`, `node_modules`, `data`, `artifacts`, `build` e `.gradle` não fazem parte deste workspace. Dependências devem ser instaladas separadamente dentro de cada projeto.

Os arquivos que tinham o mesmo caminho na raiz (`README.md`, `docs/architecture.md` e `.gitignore`) foram preservados dentro de seus respectivos diretórios. Este README é a documentação da composição.

## Executar cada parte

### Show

```powershell
cd show/apps/web
npm install
npm run typecheck
npm run dev
```

Para o gateway:

```powershell
cd show/services/stream-gateway
npm install
npm test
npm run build
```

### TecPlay

```powershell
cd tecplay
npm install
npm run seed
npm run dev
```

O Studio local usa `http://127.0.0.1:3100`.

Para o APK local:

```powershell
cd tecplay/TecPlayer
.\gradlew.bat assembleDebug
```

## Próximo passo de integração

Antes de transformar os dois em uma aplicação única, é necessário escolher explicitamente qual implementação Android será a base e definir o contrato entre o Studio TecPlay e o backend Supabase/Show. As duas variantes foram mantidas disponíveis para essa decisão.
