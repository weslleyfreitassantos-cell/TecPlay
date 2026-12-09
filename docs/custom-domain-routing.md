# Domínios próprios

Domínios próprios de organizações usam o CNAME para subdomínios (por exemplo, `painel.cliente.com.br`) ou ALIAS/ANAME/CNAME flattening para o domínio raiz. O estado `VERIFIED` só é gravado depois que o DNS aponta para `TECPLAY_CNAME_TARGET` e `https://<hostname>/health` responde com sucesso.

O Caddy usa on-demand TLS e consulta o endpoint de autorização do TecCreche. A verificação do TecCreche consulta primeiro a tabela de domínios do TechPlay pela rede privada `grupotec-domain-auth` e mantém o fallback de slugs do TecCreche. O Caddy roteia hosts registrados e com DNS correto ao TechPlay; os demais hosts sob `wstecnologiaaplicada.com.br` continuam no TecCreche.

Na primeira implantação, crie uma única vez a rede compartilhada no VPS:

```sh
docker network create --driver bridge --subnet 172.29.0.0/24 grupotec-domain-auth
```

O compose de produção anexa o TechPlay em `172.29.0.2`; o compose do TecCreche anexa o app em `172.29.0.3`. A API de autorização do TechPlay aceita somente a conexão privada do IP do TecCreche.
