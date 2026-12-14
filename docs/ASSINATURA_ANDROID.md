# Chave de assinatura do Android

A chave que assina o APK **não está neste repositório** e nunca deve estar.

- Quem tem a chave consegue publicar atualizações dos apps já instalados. Sem ela, as TVs instaladas não atualizam:
  é preciso desinstalar, instalar de novo e reativar.
- Numa venda, decida por escrito se a chave original é entregue ou se o comprador cria a dele.
- Guarde uma cópia em local seguro, com a senha separada.

Para usar, aponte `TECPLAY_SIGNING_PROPERTIES` para um arquivo fora do repositório com `storeFile`, `storePassword`,
`keyAlias` e `keyPassword`.

Certificado oficial atual (impressão SHA-256 pública):
`52:33:C9:CD:A4:76:B3:44:DD:67:95:FE:18:86:92:64:1A:5A:54:D7:87:BD:DD:EE:0A:7D:FE:31:8B:70:82:5C`.
