# Subdomínios gerenciados da plataforma

Os subdomínios de `grupotec.dev.br` usam um único DNS curinga e a rota curinga do Worker `edumoneyyyy`. Não crie DNS, rota Worker ou site Caddy por empresa.

## Fluxo publicado

1. O backend marca como ativo o prefixo disponível salvo em `organization_domains`.
2. O Worker consulta `GET https://tecplayer.grupotec.dev.br/api/public/platform-host/resolve?hostname=<host>`.
3. O endpoint retorna apenas `managed: true/false`; somente domínios cadastrados, verificados e vinculados a organizações ativas são aceitos.
4. Para hosts aceitos, o Worker encaminha o pedido ao TecPlay canônico e passa `X-TechPlay-Host` para as rotas públicas de identidade visual.
5. Respostas positivas ficam em cache no Worker por 20 segundos. Resultados negativos não são armazenados.
6. Hosts não registrados continuam seguindo o comportamento existente da TecEscola.

O Worker encaminha os pedidos com este bloco dentro de `index_default.fetch`, depois de ler `hostname`/`pathname` e antes de `shouldProxyNeoNewsRequest`:

```js
if (hostname.endsWith(".grupotec.dev.br") && hostname.split(".").length === 4 && hostname !== "tecplayer.grupotec.dev.br") {
  const cacheKey = new Request("https://tecplay-host-cache.invalid/" + encodeURIComponent(hostname));
  let isManaged = Boolean(await caches.default.match(cacheKey));
  if (!isManaged) {
    try {
      const check = await fetch("https://tecplayer.grupotec.dev.br/api/public/platform-host/resolve?hostname=" + encodeURIComponent(hostname), { headers: { "Accept": "application/json" } });
      if (check.ok) {
        const result = await check.json();
        isManaged = result?.managed === true;
        if (isManaged) await caches.default.put(cacheKey, new Response("1", { headers: { "Cache-Control": "max-age=20" } }));
      }
    } catch (_) {}
  }
  if (isManaged) {
    const targetUrl = new URL(request.url);
    targetUrl.hostname = "tecplayer.grupotec.dev.br";
    const forwarded = new Request(targetUrl.toString(), request);
    const headers = new Headers(forwarded.headers);
    headers.set("X-TechPlay-Host", hostname);
    headers.set("X-Forwarded-Host", hostname);
    headers.set("X-Forwarded-Proto", "https");
    return fetch(new Request(forwarded, { headers }));
  }
}
```

Essa lógica está publicada no Worker versão `b23c8243` (produção, 2026-12-08). Para novos subdomínios, o cadastro fica restrito ao banco do TecPlay; a configuração da Cloudflare permanece única e compartilhada.
