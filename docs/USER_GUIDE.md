# Guia do Usuário Final — TecPlay

| Campo | Valor |
|---|---|
| **Público-alvo** | Operadores de conteúdo, equipes de marketing, comunicação interna e gestores de programação |
| **Última revisão** | 20/12/2026 |
| **Idiomas suportados na interface** | Português (PT-BR), Inglês (EN) e Espanhol (ES) |
| **Documentos complementares** | [INDEX.md](INDEX.md), [ADMIN_DEPLOYMENT_GUIDE.md](ADMIN_DEPLOYMENT_GUIDE.md) |

---

## 1. Primeiros Passos
1. Acesse o painel com seu e-mail e senha fornecidos pelo administrador da empresa.
2. No canto superior direito, você pode alternar entre **tema Claro / Escuro**, ajustar o **tamanho da fonte** e escolher o **idioma (PT / EN / ES)**.
3. O **Dashboard** mostra o resumo da sua operação, o **Checklist de implantação da empresa** (com atalhos diretos para etapas pendentes), o mapa de telas localizadas e os **alertas acionáveis** (telas offline ou licenças próximas do vencimento).

---

## 2. Biblioteca de Mídias
Em **Conteúdos → Biblioteca**:
- Envie imagens (`PNG`, `JPG`, `WEBP`) ou vídeos (`MP4` até Full HD) arrastando para a área de upload ou clicando em enviar.
- Organize arquivos em **pastas** arrastando cartões diretamente para os botões de pasta.
- Use os filtros rápidos **Todos · Em uso · Sem uso · Templates** para localizar rapidamente arquivos ociosos ou peças geradas pela biblioteca de templates.
- Cada cartão exibe o selo **`Em N playlists`** (ou **`Sem uso`**) para evitar a exclusão acidental de mídias em exibição.
- **Aviso de orientação:** se uma imagem ou vídeo tiver proporção incompatível com a orientação da playlist ou zona (por exemplo, vídeo vertical em tela horizontal), o TecPlay exibe um aviso não bloqueante ajudando a prevenir cortes ou faixas indesejadas.

---

## 3. Biblioteca de Templates de Conteúdo (17 Modelos + 8 Coleções)
Em **Conteúdos → Templates** (ou diretamente na aba **Templates** dentro do Editor de Playlist):
1. Filtre pelas **4 categorias** ou pelas **8 coleções por segmento** (*Varejo & Promoções*, *Restaurantes & Cardápios*, *Saúde & Clínicas*, *Educação & Escolas*, *Corporativo & RH*, *Eventos & Recepção*, *Esportes & Entretenimento*, *Redes Sociais*):
   - **Informação e entretenimento:** Previsão do tempo *(dinâmico via Open-Meteo com botão Atualizar clima e fallback seguro)*, Boletim de Notícias / Manchete, Curiosidade e Você Sabia, Agenda de eventos, Data comemorativa, Esportes — Placar e Rodada.
   - **Comunicação institucional:** Comunicado institucional *(com prioridade INFO/ATENÇÃO/URGENTE)*, Saúde e Orientações Clínicas, Avisos Acadêmicos e Provas, Boas-vindas e recepção, Aniversariantes, Indicadores corporativos.
   - **Publicidade e comércio:** Promoção e oferta comercial *(preço De/Por, foto, validade e QR Code)*, Cardápio digital e preços, Chamada para ação e QR Code.
   - **Redes sociais e vídeo (Manual):** Cartão Instagram *(Manual)* e Divulgação YouTube / Vídeo *(Manual)* — sinalizados claramente como templates manuais preenchidos pelo operador, sem dependência de scraping.
2. Clique em **Usar modelo**, escolha **Horizontal 16:9 (1280×720)** ou **Vertical 9:16 (720×1280)**, defina a duração e preencha os campos.
3. Marque **Aplicar identidade da empresa** para aplicar automaticamente o logotipo e a cor principal configurados no White-Label da sua empresa.
4. Confira a **Prévia em tempo real** ao lado e clique em **Salvar**.
5. A peça é salva como imagem PNG de alta legibilidade na biblioteca, funcionando **100% offline** no Android Player atual. Ao editar um template já usado em playlists, todas as playlists afetadas são sincronizadas automaticamente.

---

## 4. Playlists, Diagramações e Dayparting (Programação)
Em **Playlists**:
1. Clique em **Nova playlist** ou abra uma existente (você também pode **Duplicar** uma playlist pronta).
2. Adicione arquivos da **Biblioteca** ou da aba **Templates** e arraste os itens para ordenar a sequência.
3. No topo do editor, acompanhe a **Duração estimada do ciclo** e a quantidade de itens agendados.
4. **Programação por faixa horária (Dayparting em lote):** clique em **Programar horário da playlist** para definir dias da semana (Seg–Dom), horário inicial/final e validade para todos os itens da playlist de uma só vez. As regras são entregues no manifesto e avaliadas **mesmo offline** no Player Android.
5. Para telas divididas (ex.: vídeo principal + lateral + rodapé), configure uma **Diagramação (`frame`)** e atribua cada item à sua respectiva zona.
6. Em **Telas**, vincule a playlist desejada a cada tela ou grupo de telas.

---

## 5. Relatórios de Exibição White-Label (Proof-of-Play)
Em **Relatórios → Exibição de Conteúdo**:
1. Escolha o período (**Hoje, 7 dias, 30 dias, 90 dias, Este mês, Mês passado** ou datas personalizadas) e combine filtros de **Tela**, **Conteúdo** e **Playlist** (sempre no fuso `America/Sao_Paulo`).
2. Analise os indicadores: **Exibições no período**, **Tempo total reportado**, **Conteúdos exibidos**, **Telas com exibição (X de Y ativas)**, média por dia ativo e dia de pico.
3. Verifique o alerta **Sincronização da frota** e expanda **Ver status de sincronização das telas** para saber se alguma tela ficou offline e ainda pode sincronizar registros pendentes.
4. Clique em **Personalizar relatório** para confirmar a identidade white-label (carregada automaticamente de Personalização da empresa), definir um **título personalizado**, **nota de cabeçalho**, **rodapé** e escolher quais seções entram no PDF.
5. Exporte usando:
   - **PDF / Imprimir:** abre layout profissional A4 em UTF-8 (com acentuação preservada, logo, cor da marca, gráfico diário, tabelas e aviso de transparência da base de medição).
   - **CSV (Resumo):** tabela consolidada por conteúdo, série diária e status da frota.
   - **CSV (Eventos):** até 5.000 eventos individuais mais recentes com carimbo de horário em Brasília e aviso explícito caso haja truncamento.

> **Transparência de medição:** os relatórios contabilizam eventos de reprodução concluídos reportados pelo aplicativo Player. Eles não substituem auditoria física de audiência ou verificação de cabo HDMI/alimentação do televisor.

---

## 6. Comercial & Ads, Analytics (BI) e Central de Relatórios V2
- **Campanhas publicitárias:** acompanhe metas planejadas vs. exibições reportadas, alertas de ritmo/vencimento (*Abaixo da meta*, *Vence em breve*, *Aprovação pendente*), visão **Calendário publicitário**, agrupamento por anunciante, **Duplicar** e **Renovar** campanha, além do workspace individual da campanha com telas autorizadas, aprovação de peças e solicitações de alteração.
- **Inventário publicitário:** consulte capacidade estimada por horas operacionais, reservas comprometidas, **Calendário de disponibilidade diária** e disponibilidade por região/praça.
- **Inteligência (BI):** alterne entre presets de área (*Executivo*, *Operações*, *Comercial / Ads*), use seleção cruzada clicando em telas ou campanhas, consulte o **Glossário de métricas**, salve visualizações e exporte o filtro ativo em CSV.
- **Central de relatórios:** escolha o tipo de relatório no menu único (agrupado, com pesquisa e rolagem); logo abaixo aparece só a prévia compacta (indicadores e tabela paginada), com **Baixar CSV** e **Gerar PDF A4** com a identidade visual da empresa. O período (De/Até) vale para os relatórios históricos; os de "posição atual" mostram o estado no momento da consulta. Use **Personalizar cabeçalho/rodapé** e **Salvar configuração de relatório** para reutilizar.

---

## TecPlay Filas (módulo contratado à parte)

1. **Administrador:** em *TecPlay Filas → Administração de filas*, crie a unidade, os serviços (prefixo e política de prioridade) e os guichês, marcando quais serviços cada guichê chama. Em *Link do painel de chamada para TV*, gere o link e abra-o no navegador da TV ou do computador ligado ao monitor (sem login). "Gerar novo link" invalida o anterior; "Desativar link" tira o painel do ar.
2. **Recepção:** em *Emissão de senhas*, toque no serviço e no tipo (comum, prioritário, 80+).
3. **Atendente:** em *Console do operador*, escolha o guichê, clique em *Abrir guichê* e use *Chamar próxima senha*, *Rechamar*, *Iniciar atendimento*, *Concluir atendimento* ou *Não compareceu*. Senhas na fila podem ser canceladas; pausar o guichê impede novas chamadas.
4. No painel, use *Ativar som* uma vez (exigência do navegador). Para TV vertical, acrescente `?orientation=portrait`; para inglês ou espanhol, `?lang=en` ou `?lang=es`.

## Propostas e contratos

- *Comercial & Ads → Propostas e contratos*: crie a proposta (cliente, período, meta, valor, telas, condições), avance a etapa em *Editar* (com motivo no histórico) e gere o *PDF da proposta* com a marca da empresa.
- *Converter em campanha* cria a campanha e o contrato em rascunho. No contrato, use os botões de status permitidos (ativar, suspender, concluir, cancelar), *PDF*, *Histórico* e *Renovar* (novo contrato para o período seguinte).
- Os documentos não são assinatura nem cobrança: são registros para acompanhamento comercial.

### Painel de chamadas e perfis na homologação

Em **TecPlay Filas**, selecione a unidade e abra **Painel de chamada**. Os links disponíveis abrem o painel horizontal ou vertical em modo público de leitura. O painel informa senha e local de atendimento, sem dados pessoais dos atendidos.

Na homologação integrada, os acessos sintéticos ficam no arquivo local `demo-access.txt` da pasta externa `runtime-v3-local`. Use a URL [Studio local](http://127.0.0.1:3211/).


## Calendário e escala
Em **Operação → Calendário e escala**: **Mês** mostra as campanhas ativas ou agendadas em cada dia; **Semana** mostra, para a tela escolhida, em quais horas a playlist está no ar (item sem horário toca o dia todo); **Tabela e ações em lote** lista as telas e permite aplicar uma playlist a várias de uma vez, com confirmação.

## Power BI
Em **Relatórios → Power BI** o administrador da empresa cadastra relatórios colando o link ou o código `<iframe>` de **Arquivo → Incorporar relatório** do Power BI. Os demais usuários da empresa só visualizam. "Publicar na Web" é público (qualquer pessoa com o link vê os dados); "Site ou portal" é seguro e pede a conta Microsoft de quem assiste. Links comuns do Power BI não podem aparecer dentro de outro site e abrem só em nova aba. Anunciantes e credenciados não têm essa tela.

## Templates na playlist
No editor da playlist, a aba **Templates** lista os modelos prontos e os templates da empresa; **Adicionar à playlist** insere a arte já renderizada (um template que já está na playlist não é duplicado).

## Template com vídeo (arte + vídeo lado a lado)
Em **Biblioteca → Templates → Template com vídeo**: escolha o nome, a disposição (lado a lado ou um em cima do outro), uma **arte** da biblioteca e um **vídeo**. O vídeo vem da biblioteca ou de um **link direto de arquivo MP4** (https, até 150 MB), que o TecPlay baixa uma vez e guarda. A playlist nasce com a diagramação pronta (arte numa área, vídeo na outra) e o vídeo toca do cache do aparelho, inclusive sem internet. Links de YouTube, Vimeo e redes sociais **não** são importados: use o arquivo do próprio vídeo (por exemplo, o que a empresa baixa do YouTube Studio) ou o link direto do MP4.

## Templates como aparência da campanha
Template é a **máscara visual de uma campanha**, não uma peça solta da playlist. **Previsão do tempo** e **Notícias** escolhem a aparência dentro da própria campanha (abas "Previsão do tempo" e "Notícias" da playlist). Em **Biblioteca → Templates**, o modelo de previsão leva direto à campanha de Previsão do tempo; os demais modelos (curiosidade, agenda, data comemorativa, comunicado) geram peças avulsas para a biblioteca. A aba "Templates" deixou de existir dentro da playlist.

**Criar do zero:** abre já com faixa de título, texto e logo. Na prévia, **arraste as caixas** para mover e **puxe o canto** para redimensionar; os campos numéricos continuam disponíveis para ajuste fino. Use "Salvar como modelo da empresa" para reutilizar.

### Aparências por campanha
Dentro do editor de **Previsão do tempo** e de **Notícias** há a faixa **Aparência da empresa**: escolha uma aparência salva e clique em **Aplicar** (cores, fonte, tamanho, ícones e, na previsão, o modelo e as posições) ou ajuste o visual e use **Salvar como aparência** com um nome. Aplicar só preenche o formulário; salve a campanha para manter. Em **Biblioteca → Templates** fica a lista de aparências da empresa, por tipo de campanha, com os botões para criar uma nova e remover. Remover uma aparência não altera campanhas que já a usam. A aparência nunca leva dados da campanha (cidade, fonte de notícias, textos).
