# Runbook de deploy — TecPlay legado

Data da verificação: 14/12/2026. Repositório `weslleyfreitassantos-cell/TecPlay`; ambiente `tecplayer.grupotec.dev.br` na VPS `tecescola-vps`.

> Este documento descreve o procedimento controlado. Não executei deploy nesta sessão. Merge e publicação continuam aguardando aprovação explícita, conforme `AGENTS.md` e `docs/PROTOCOL_RELEASE.md`.

## Topologia comprovada

- Compose base: `/srv/grupotec/techplay/app/docker-compose.production.yml`.
- Projeto Compose: `app`; serviço: `techplay`; container: `grupotec-techplay`.
- Imagem de produção observada: `grupotec/techplay:release-6b665d2` (`6b665d2`), container `running/healthy`.
- Porta do serviço no host: `127.0.0.1:4310`; o domínio público é encaminhado pelo proxy já existente. Não alterar DNS nem a rede `grupotec-domain-auth` neste procedimento.
- Dados: `/srv/grupotec/techplay/data:/data`. Artefatos Android: `/srv/grupotec/techplay/artifacts:/app/artifacts`.
- Segredo externo: `/srv/grupotec/techplay/.env`. Não imprimir, copiar para release ou versionar esse arquivo.
- Cada release fica em `/srv/grupotec/techplay/releases/tecplay-<sha7>/`, com `source.tar`, `source.sha256`, `context/`, `compose.release.yml`, `compose.rollback.yml` e `RELEASE.txt`.
- O compose de release constrói o container a partir do `source.tar` de um commit imutável. O CI atual executa somente `npm ci` e `npm test`; não publica imagem automaticamente.

## 1. Preparar uma mudança

No checkout de engenharia, parta da referência atualizada e faça uma branch nova. Nunca use arquivos soltos ou o checkout histórico `feat/reconcile-tecplay-fix` como fonte de release.

```powershell
git fetch origin --prune
git switch -c codex/<assunto-curto> origin/main
npm ci
npm test
```

Se alterar `TecPlayer/`, rode os testes Android e compile pelo menos o APK debug. Se alterar telas, revise a jornada em navegador desktop e largura de 375 px. Para todo texto de interface, revise PT/EN/ES e conteúdo renderizado após chamadas assíncronas. Verifique que `.env`, `data/`, `artifacts/`, bancos, keystores e credenciais não aparecem no diff.

Antes do PR, confira:

```powershell
git diff --check
git status --short
```

Crie PR e aguarde CI verde e revisão. **Pare para aprovação antes do merge.** Depois do merge, atualize a referência e fixe o SHA aprovado:

```powershell
git fetch origin --prune
$SHA = (git rev-parse origin/main).Trim()
$SHORT = $SHA.Substring(0,7)
git show --no-patch --format="%H %s" $SHA
```

Confirme no GitHub que `origin/main` contém o PR aprovado e que os checks passaram. A aprovação para merge não é aprovação para publicar; **pare novamente antes da publicação**.

## 2. Criar o pacote-fonte imutável

Os passos abaixo são executados em um checkout limpo do commit aprovado, fora da VPS. Exemplo PowerShell:

```powershell
$SHA = "<sha-completo-aprovado>"
$SHORT = $SHA.Substring(0,7)
$REL = "tecplay-$SHORT"
New-Item -ItemType Directory -Force $REL | Out-Null
# O archive contém apenas arquivos versionados; confira nomes sensíveis antes de criá-lo.
$Forbidden = git ls-tree -r --name-only $SHA | Select-String '(^|/)\.env($|\.(?!example$))|(^|/)(data|artifacts)/|(^|/)[^/]*\.(db|sqlite|sqlite3|jks|keystore)$'
if ($Forbidden) { throw "Caminho proibido no commit: $Forbidden" }
git archive --format=tar --output "$REL/source.tar" $SHA
$HASH = (Get-FileHash "$REL/source.tar" -Algorithm SHA256).Hash.ToLowerInvariant()
"$HASH  source.tar" | Set-Content -NoNewline -Encoding ascii "$REL/source.sha256"
```

Compare o `SHA` com `origin/main` e o PR aprovado; examine o conteúdo do archive antes de transferir. Não inclua `.env`, `data/`, `artifacts/`, bancos, dados de clientes ou chaves. O servidor recebe somente o pacote do commit publicado, não uma cópia da pasta de trabalho.

Transfira o arquivo para o diretório novo da release — após a aprovação de publicação:

```powershell
$REMOTE = "/srv/grupotec/techplay/releases/tecplay-$SHORT"
ssh tecescola-vps "install -d -m 0750 '$REMOTE'"
scp "$REL/source.tar" "$REL/source.sha256" "tecescola-vps:$REMOTE/"
```

## 3. Preflight somente leitura na VPS

Com a autorização da publicação ainda pendente, estes comandos são apenas inspeção e não reiniciam serviços:

```sh
ssh tecescola-vps 'docker inspect --format "{{.Config.Image}}|{{.State.Status}}|{{.State.Health.Status}}" grupotec-techplay'
ssh tecescola-vps 'docker inspect --format "{{range .Mounts}}{{.Source}}=>{{.Destination}};{{end}}" grupotec-techplay'
ssh tecescola-vps 'docker image inspect grupotec/techplay:release-<tag-atual> --format "{{.Id}}"'
ssh tecescola-vps 'curl -fsS http://127.0.0.1:4310/health'
curl -fsS https://tecplayer.grupotec.dev.br/health
```

Se serviço não estiver saudável, a imagem não bater com o registro da release, o volume estiver diferente, o armazenamento estiver sem espaço ou o health falhar, interrompa o procedimento e investigue; não tente corrigir diretamente na VPS.

## 4. Instalar e construir a release antes da janela

Transfira apenas `source.tar` e `source.sha256` para uma área de staging da VPS via alias SSH. O diretório definitivo da release deve ser novo e usar o SHA curto. Valide o hash antes de extrair:

```sh
cd /srv/grupotec/techplay/releases/tecplay-<sha7>
sha256sum -c source.sha256
mkdir -m 0750 context
tar -xf source.tar -C context
```

Crie `compose.release.yml` com o contexto exclusivo dessa release e sua tag imutável:

```yaml
services:
  techplay:
    build:
      context: /srv/grupotec/techplay/releases/tecplay-<sha7>/context
      dockerfile: Dockerfile.production
    image: grupotec/techplay:release-<sha7>
```

Crie também `compose.rollback.yml` usando a tag imutável da imagem anterior registrada no `RELEASE.txt` precedente. Não aponte rollback a `latest` nem recompile código antigo.

```yaml
services:
  techplay:
    image: grupotec/techplay:release-<sha7-anterior>
```

Valide e construa sem tocar no container ativo:

```sh
cd /srv/grupotec/techplay/app
docker compose -p app \
  -f /srv/grupotec/techplay/app/docker-compose.production.yml \
  -f /srv/grupotec/techplay/releases/tecplay-<sha7>/compose.release.yml \
  config -q

docker compose -p app \
  -f /srv/grupotec/techplay/app/docker-compose.production.yml \
  -f /srv/grupotec/techplay/releases/tecplay-<sha7>/compose.release.yml \
  build techplay

docker image inspect grupotec/techplay:release-<sha7> --format '{{.Id}}'
```

Registre hash do source, SHA do Git, image ID e a imagem anterior. A configuração `.env` vem somente do caminho existente no compose base; não imprima nem coloque seus valores em logs.

## 5. Backup e integridade antes da troca

Requer janela de manutenção aprovada. O processo de backup confirmado na release `6b665d2` preservou `techplay.db`, `/data`, `/app/artifacts`, hashes e uma baseline. Para repetir com consistência, pare o serviço somente após a aprovação da janela; não remova containers com `-v` e não apague diretórios de dados.

```sh
ssh tecescola-vps
set -eu
REL=/srv/grupotec/techplay/releases/tecplay-<sha7>
BACKUP=/srv/grupotec/techplay/backups/before-release-<data>-<sha7>
df -h /srv/grupotec/techplay
mkdir -m 0750 -p "$REL" "$BACKUP"
docker compose -p app \
  -f /srv/grupotec/techplay/app/docker-compose.production.yml \
  stop techplay

# Backup completo dos bind mounts com a aplicação parada.
tar -czf "$BACKUP/data-files.tar.gz" -C /srv/grupotec/techplay data
tar -czf "$BACKUP/artifacts.tar.gz" -C /srv/grupotec/techplay artifacts

# Snapshot SQLite consistente e verificado, separado do arquivo completo de /data.
python3 - /srv/grupotec/techplay/data/techplay.db "$BACKUP/techplay.db" <<'PY'
import sqlite3, sys
source = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
target = sqlite3.connect(sys.argv[2])
source.backup(target)
result = target.execute("PRAGMA integrity_check").fetchone()[0]
target.close()
source.close()
if result != "ok":
    raise SystemExit(f"integrity_check: {result}")
print("integrity_check: ok")
PY

sha256sum "$BACKUP"/* > "$BACKUP/SHA256SUMS"
sha256sum -c "$BACKUP/SHA256SUMS"
```

Confira espaço e leia o resultado do `integrity_check`. Copie a pasta de backup para armazenamento externo criptografado e confirme a cópia antes de prosseguir. O backup no mesmo host não substitui cópia externa. Se qualquer passo falhar, retome o container que foi parado sem recriá-lo e pare a publicação:

```sh
docker compose -p app \
  -f /srv/grupotec/techplay/app/docker-compose.production.yml \
  start techplay
```

## 6. Troca do container — somente após aprovação de publicação

A publicação cria o novo container a partir da imagem recém-construída e mantém os bind mounts existentes:

```sh
docker compose -p app \
  -f /srv/grupotec/techplay/app/docker-compose.production.yml \
  -f /srv/grupotec/techplay/releases/tecplay-<sha7>/compose.release.yml \
  up -d --no-deps --no-build techplay
```

Não execute migrations manualmente. O processo de inicialização atual executa as adições de schema de `src/db.js`; por isso cada diff de banco deve ser revisto e testado numa cópia isolada do SQLite de produção antes desta etapa. Registre o resultado e compare contagem de tabelas, integridade e campos protegidos, sem expor valores pessoais.

## 7. Verificação pós-release

```sh
docker inspect --format '{{.Config.Image}}|{{.State.Status}}|{{.State.Health.Status}}' grupotec-techplay
curl -fsS http://127.0.0.1:4310/health
curl -fsS https://tecplayer.grupotec.dev.br/health
curl -fsS https://tecplayer.grupotec.dev.br/app.js -o /dev/null -w '%{http_code}\n'
curl -fsS https://tecplayer.grupotec.dev.br/ -o /dev/null -w '%{http_code}\n'
```

Depois, valide no navegador autorizado: login e dashboard, isolamento/escopo da empresa, biblioteca e playlist já existentes, domínio público, Console sem erros. Prefira leituras; não crie compras, licenças, usuários ou dados de teste em produção. Confirme novamente que volumes apontam para `/srv/grupotec/techplay/data` e `/srv/grupotec/techplay/artifacts`. Revise logs sem imprimir cookies, tokens, `.env` ou dados pessoais.

Guarde em `RELEASE.txt`: data, PR, SHA completo, hash do `source.tar`, tag e image ID, image ID anterior, caminho e hashes do backup, integridade SQLite, checks, status e pendências. O modelo de evidência está em `/srv/grupotec/techplay/releases/tecplay-6b665d2/RELEASE.txt` e `release-manifest.json` do backup anterior.

## 8. Rollback

Se health/smoke falhar, interrompa novos testes e use somente o artefato anterior registrado. O padrão efetivamente usado na release `6b665d2` foi:

```sh
docker compose -p app \
  -f /srv/grupotec/techplay/app/docker-compose.production.yml \
  -f /srv/grupotec/techplay/releases/tecplay-<sha7-nova>/compose.rollback.yml \
  up -d --no-deps --no-build techplay
```

Confirme que o rollback aponta à tag antiga imutável e que a imagem existe antes de executá-lo. Reverter a imagem não reverte automaticamente o schema SQLite. Restaurar o backup de `/data` ou `/app/artifacts` é uma operação separada, com aprovação explícita, serviço parado, hashes conferidos e avaliação da perda de escritas posteriores ao backup. Não execute `docker compose down -v`, não apague volumes e não altere DNS.

## Pendências de operação

- APK comercial assinado e validação física de GPS continuam fora deste deploy, conforme solicitado; não anunciar esses itens como validados.
- O estado do Google OAuth precisa de login real de ponta a ponta antes de declarar esse fluxo qualificado.
- Confirmar backup externo periódico e exercício de restauração; um backup de pré-release no mesmo servidor não prova recuperação de desastre.
- Não há CD automatizado no workflow atual; os passos de publicação são manuais e exigem aprovação humana.

## Histórico de referência

Release `6b665d2`, publicada em 14/12/2026: PRs #90/#91/#92, imagem `grupotec/techplay:release-6b665d2`, container saudável, dados e artefatos preservados, backup com integridade e checksums, smoke HTTP e jornada autenticada aprovados. APK e GPS foram registrados como pendentes. A verificação posterior desta sessão confirmou container `running/healthy`, imagem/tag, mounts e HTTP 200; não fez deploy.

\n