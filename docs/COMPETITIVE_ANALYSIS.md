# Análise Competitiva e Oportunidades Comerciais — TecPlay

| Campo | Valor |
|---|---|
| **Finalidade** | Mapeamento factual de diferenciais de mercado e priorização de oportunidades coerentes com a arquitetura do TecPlay |
| **Última revisão** | 20/12/2026 |
| **Fontes públicas consultadas** | Documentações públicas e páginas institucionais de **NeoNews** (`neonews.com.br`), **SigX** (`sigx.com.br`), **Yodeck** (`yodeck.com`), **ScreenCloud** (`screencloud.com`) e **OptiSigns** (`optisigns.com`) — observadas via conhecimento público/documentação até 20/12/2026 |
| **Diretriz ética** | Nenhuma interface, texto proprietário ou código de terceiros foi copiado; recursos não verificados em ambiente real são marcados como inferência/documentação pública |

---

## 1. Comparativo de Capacidades (Fontes Públicas vs. TecPlay Atual)

| Capacidade | Mercado (Yodeck / ScreenCloud / OptiSigns / NeoNews / SigX) | Estado Real no TecPlay (20/12/2026) | Classificação da Oportunidade |
|---|---|---|---|
| **Multiempresa + Subempresas + White-Label completo (domínio, logo, cor, APK custom)** | Poucos concorrentes internacionais oferecem white-label completo com build Android customizado e hierarquia de subempresas; comum em revendas brasileiras (NeoNews/SigX) | **Diferencial forte já implementado** (`organization_branding_settings`, herança, domínios verificados, `android_build_jobs`) | **Manter e destacar na venda** |
| **Cache offline de longa duração + Player Android nativo** | Essencial em mídia indoor comercial (quedas de Wi-Fi em lojas/clínicas) | **Implementado** (`MainActivity.kt`, cache offline de 30 dias, fila local de playback events) | **Diferencial forte (pendente homologação física em TV Box)** |
| **Relatórios White-Label & Proof-of-Play** | Yodeck/OptiSigns/NeoNews oferecem relatórios por anunciante/mídia em PDF/CSV com logo da agência | **Implementado nesta campanha (Onda 2)**: duração total, status de sincronização da frota, truncamento explícito, branding herdado, CSV seguro no servidor e PDF/Impressão UTF-8 white-label | **Implementado agora** |
| **Biblioteca de Templates editáveis (16:9 e 9:16)** | Yodeck/ScreenCloud/OptiSigns destacam templates prontos para comunicados, ofertas, cardápios e clima | **Implementado nesta campanha (Onda 3)**: 13 templates distintos em 4 categorias renderizados em PNG compatível com Player atual + clima dinâmico Open-Meteo | **Implementado agora** |
| **Dayparting / Agendamento por faixa horária** | Padrão em todas as plataformas comerciais (manhã/almoço/noite) | **Implementado nesta campanha (Onda 4)**: programação em lote por playlist (`PUT /schedule-all`) compatível com `ItemSchedule.kt` offline; multi-playlist por faixa fica como Fase 2 | **Implementado parcialmente com valor funcional imediato** |
| **Biblioteca com rastreio de uso ("Em N playlists") e filtros** | Evita apagar mídia ativa em campanhas | **Implementado nesta campanha (Onda 4)**: badge `Em N playlists`, badge `Template`, filtros `Em uso / Sem uso / Templates` | **Implementado agora** |
| **Gestão operacional da frota (online/offline/sem playlist/versão)** | Yodeck/ScreenCloud exibem saúde da frota, última comunicação e versão do app | **Implementado nesta campanha (Onda 4)**: barra de prontidão da frota + filtros `Online / Offline / Sem playlist` + versão do Player | **Implementado agora** |
| **Gestão de Filas integrada à mídia indoor** | Comum em saúde/varejo via integrações caras de terceiros | **MVP web implementado localmente (V3): senhas, guichês, prioridade legal, painel web por link e indicadores; app Android e totem autônomo pendentes** em [TECPLAY_FILAS_ARCHITECTURE.md](TECPLAY_FILAS_ARCHITECTURE.md) como módulo adicional comercializado separadamente | **Preparar documentação e especificação (concluído)** |
| **Campanhas por Anunciante e Inventário de Mídia (DOOH)** | SigX/NeoNews oferecem gestão de anunciantes, contratos e share-of-voice | **Base parcial existente** (`GET /api/studio/ad-inventory/capacity` estima slots por licença); falta entidade `advertisers` e vínculo de campanhas faturáveis | **Validar demanda comercial** |
| **Fluxo de aprovação editorial para subempresas** | ScreenCloud/OptiSigns (Enterprise) possuem workflow Rascunho -> Revisão -> Publicado | **Ausente** (subempresas publicam diretamente conforme RBAC `ADMIN/EDITOR`) | **Validar demanda comercial** |
| **Captura remota de tela (Screenshot sob demanda)** | Yodeck/OptiSigns/NeoNews permitem confirmar visualmente o que está na TV | **Parcial no backend** (`remote_device_commands`), exige suporte e testes de permissão/MediaProjection no APK Android | **Adiar para ciclo Android dedicado** |
| **Integrações oficiais Instagram/YouTube autenticadas** | ScreenCloud/OptiSigns dependem de OAuth Meta/Google pago/revisado | **Templates manuais implementados (Onda 3)**; integrações automáticas exigem OAuth oficial e compliance de termos | **Adiar até credenciais/aprovação oficial** |

---

## 2. Principais Diferenciais Comerciais do TecPlay Hoje

1. **Arquitetura White-Label ponta a ponta:** login personalizado, domínio próprio verificado, paleta e logo herdados automaticamente para subempresas, **relatórios white-label** e geração de **APK Android personalizado** — ideal para agências de mídia indoor e redes franqueadas.
2. **Operação offline real:** tanto mídias enviadas quanto os 13 novos templates (e notícias) viram arquivos PNG/MP4 com SHA-256 armazenados no cache local de 30 dias do Player, garantindo continuidade mesmo sem internet.
3. **Zero dependência de ferramentas externas de design para o dia a dia:** o operador cria comunicados, promoções, cardápios, agendas, indicadores e previsão do tempo diretamente no TecPlay em 16:9 ou 9:16 e publica em segundos.
4. **Transparência comercial na prestação de contas:** relatórios exibem fuso `America/Sao_Paulo`, tempo total exibido, telas sem sincronizar e base de medição honesta, aumentando a confiança em contratos de mídia indoor.
5. **Caminho claro de expansão de receita (upsell):** o módulo **TecPlay Filas** já nasce arquitetado para venda adicional em clínicas, laboratórios, recepções e varejo sem canibalizar as licenças de telas.
