// Motor unificado de templates de conteúdo (SVG + sharp + QRCode -> PNG em media_assets).
// Garante compatibilidade imediata com o Android Player atual e cache offline de 30 dias.
// Segue estritamente o contrato de src/features/*.js: não lê propriedades de ctx na criação e exporta apenas funções.
const QRCode = require('qrcode');
const { normalizeLayers, renderCanvas } = require('../shared/template-canvas');
const { EDITORIAL_TEMPLATE_SEGMENTS, EDITORIAL_TEMPLATE_CATALOG, renderEditorialTemplateSvg } = require('../shared/editorial-templates');

module.exports = function create(ctx) {
  const CATEGORY_LABELS = {
    info: 'Informação e entretenimento',
    institutional: 'Comunicação institucional',
    commercial: 'Publicidade e comércio',
    social: 'Redes sociais e vídeo (manual)'
  };

  const SEGMENT_LABELS = {
    varejo: 'Varejo & Promoções',
    restaurantes: 'Restaurantes & Cardápios',
    saude: 'Saúde & Clínicas',
    educacao: 'Educação & Escolas',
    corporativo: 'Corporativo & RH',
    eventos: 'Eventos & Recepção',
    esportes: 'Esportes & Entretenimento',
    'redes-sociais': 'Redes Sociais'
  };

  const TEMPLATE_SEGMENTS = {
    'weather-forecast': ['varejo', 'restaurantes', 'saude', 'educacao', 'corporativo', 'eventos'],
    'curiosity-fact': ['saude', 'educacao', 'corporativo', 'restaurantes'],
    'event-agenda': ['eventos', 'educacao', 'corporativo'],
    'commemorative-date': ['varejo', 'corporativo', 'educacao', 'saude'],
    'institutional-notice': ['corporativo', 'saude', 'educacao', 'eventos'],
    'welcome-message': ['eventos', 'corporativo', 'saude', 'educacao'],
    'birthday-celebration': ['corporativo', 'educacao', 'saude'],
    'corporate-kpi': ['corporativo', 'varejo'],
    'promo-offer': ['varejo', 'restaurantes'],
    'digital-menu': ['restaurantes', 'varejo'],
    'cta-qrcode': ['varejo', 'restaurantes', 'eventos', 'saude', 'educacao'],
    'social-instagram-card': ['redes-sociais', 'varejo', 'restaurantes', 'eventos'],
    'social-youtube-card': ['redes-sociais', 'educacao', 'corporativo', 'esportes'],
    'youtube-video-showcase': ['esportes', 'redes-sociais', 'restaurantes', 'varejo', 'corporativo'],
    'quick-news-bulletin': ['corporativo', 'varejo', 'saude', 'educacao'],
    'health-clinic-tip': ['saude'],
    'education-academic-notice': ['educacao', 'eventos'],
    'sports-scoreboard': ['esportes', 'restaurantes', 'eventos'],
    'product-catalog-grid': ['varejo', 'restaurantes'],
    'queue-welcome-service': ['saude', 'eventos', 'corporativo'],
    'service-price-table': ['saude', 'varejo', 'corporativo'],
    'music-now-playing': ['restaurantes', 'varejo', 'eventos'],
    'tiktok-spotlight': ['redes-sociais', 'varejo', 'restaurantes', 'eventos'],
    'flight-board-modern': ['corporativo', 'eventos'],
    'world-clock-modern': ['corporativo', 'eventos', 'educacao'],
    'powerbi-kpi-wall': ['corporativo', 'varejo'],
    'news-breaking-modern': ['corporativo', 'varejo', 'saude', 'educacao', 'eventos'],
    'weather-3day-modern': ['varejo', 'restaurantes', 'saude', 'educacao', 'corporativo', 'eventos'],
    'drive-gallery-showcase': ['varejo', 'restaurantes', 'eventos', 'corporativo'],
    ...EDITORIAL_TEMPLATE_SEGMENTS
  };

  const TEMPLATE_CATALOG = [
    { key: 'editable-canvas', category: 'institutional', name: 'Canvas editável',
      description: 'Crie uma arte com textos, formas, imagens e logo em camadas editáveis.',
      dynamic: false, manualSocial: false, defaultDuration: 15, supportsImage: true, supportsQr: false,
      fields: [], defaults: {} },
    {
      key: 'weather-forecast',
      category: 'info',
      name: 'Previsão do tempo',
      description: 'Painel meteorológico com temperatura em destaque e previsão de 3 dias (Open-Meteo + fallback seguro).',
      dynamic: true,
      manualSocial: false,
      defaultDuration: 15,
      supportsImage: false,
      supportsQr: false,
      fields: [
        { key: 'city', label: 'Cidade', type: 'text', required: true, maxLength: 80, placeholder: 'São Paulo' },
        { key: 'region', label: 'Estado / Região', type: 'text', maxLength: 80, placeholder: 'SP · Brasil' },
        { key: 'temperature', label: 'Temperatura atual (fallback)', type: 'text', maxLength: 16, placeholder: '26°C' },
        { key: 'condition', label: 'Condição (fallback)', type: 'text', maxLength: 60, placeholder: 'Ensolarado com nuvens' },
        { key: 'minMax', label: 'Mín / Máx (fallback)', type: 'text', maxLength: 40, placeholder: 'Mín 18° · Máx 29°' },
        { key: 'note', label: 'Observação operacional', type: 'text', maxLength: 120, placeholder: 'Atualização automática via Open-Meteo' }
      ],
      defaults: {
        city: 'São Paulo',
        region: 'SP · Brasil',
        temperature: '26°C',
        condition: 'Parcialmente nublado',
        minMax: 'Mín 19° · Máx 28°',
        note: 'Previsão sujeita a variação climática'
      }
    },
    {
      key: 'curiosity-fact',
      category: 'info',
      name: 'Curiosidade e Você Sabia',
      description: 'Cartão editorial para ciência, tecnologia, cultura, esportes ou curiosidades rápidas.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 14,
      supportsImage: true,
      supportsQr: false,
      fields: [
        { key: 'topic', label: 'Tema / Editoria', type: 'text', required: true, maxLength: 40, placeholder: 'CIÊNCIA E TECNOLOGIA' },
        { key: 'headline', label: 'Fato em destaque', type: 'textarea', required: true, maxLength: 160, placeholder: 'A luz do Sol leva cerca de 8 minutos e 20 segundos para chegar até a Terra.' },
        { key: 'detail', label: 'Explicação complementar', type: 'textarea', maxLength: 220, placeholder: 'Isso ocorre porque a distância média é de aproximadamente 150 milhões de quilômetros.' },
        { key: 'source', label: 'Fonte / Crédito', type: 'text', maxLength: 80, placeholder: 'Fonte: NASA / Divulgação Científica' }
      ],
      defaults: {
        topic: 'VOCÊ SABIA?',
        headline: 'O café é a segunda bebida mais consumida do planeta, ficando atrás apenas da água.',
        detail: 'No Brasil, o consumo interno supera 21 milhões de sacas por ano.',
        source: 'Fonte: ABIC / Curiosidades Gerais'
      }
    },
    {
      key: 'event-agenda',
      category: 'info',
      name: 'Agenda de eventos',
      description: 'Quadro de programação com até 6 horários, atividades e salas/locais.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 18,
      supportsImage: false,
      supportsQr: true,
      fields: [
        { key: 'title', label: 'Título da programação', type: 'text', required: true, maxLength: 80, placeholder: 'Programação de Hoje' },
        { key: 'dateLabel', label: 'Data / Subtítulo', type: 'text', maxLength: 60, placeholder: 'Auditório Principal · 20/12' },
        { key: 'itemsText', label: 'Horários (um por linha: HH:mm | Atividade | Local)', type: 'textarea', required: true, maxLength: 650, placeholder: '09:00 | Credenciamento e Café | Hall Central\n10:00 | Abertura Oficial | Auditório A\n11:30 | Painel de Inovação | Auditório A\n14:00 | Workshop Prático | Sala 02' },
        { key: 'qrUrl', label: 'URL para QR Code (opcional)', type: 'url', maxLength: 300, placeholder: 'https://exemplo.com/agenda' }
      ],
      defaults: {
        title: 'Agenda do Dia',
        dateLabel: 'Centro de Eventos · Hoje',
        itemsText: '09:00 | Credenciamento e Boas-vindas | Recepção\n10:00 | Palestra de Abertura | Auditório Principal\n11:30 | Rodada de Negócios | Sala 02\n14:00 | Demonstração ao Vivo | Espaço Tech',
        qrUrl: ''
      }
    },
    {
      key: 'commemorative-date',
      category: 'info',
      name: 'Data comemorativa',
      description: 'Cartão comemorativo com selo de data, homenagem e assinatura institucional.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 12,
      supportsImage: true,
      supportsQr: false,
      fields: [
        { key: 'day', label: 'Dia', type: 'text', required: true, maxLength: 8, placeholder: '25' },
        { key: 'month', label: 'Mês', type: 'text', required: true, maxLength: 16, placeholder: 'DEZ' },
        { key: 'title', label: 'Título comemorativo', type: 'text', required: true, maxLength: 90, placeholder: 'Dia do Cliente' },
        { key: 'message', label: 'Mensagem', type: 'textarea', maxLength: 200, placeholder: 'Obrigado por fazer parte da nossa história todos os dias.' },
        { key: 'signature', label: 'Assinatura', type: 'text', maxLength: 80, placeholder: 'Equipe' }
      ],
      defaults: {
        day: '15',
        month: 'SET',
        title: 'Dia do Cliente',
        message: 'Nosso muito obrigado pela parceria e confiança em cada projeto.',
        signature: 'Comunicação Institucional'
      }
    },
    {
      key: 'institutional-notice',
      category: 'institutional',
      name: 'Comunicado institucional',
      description: 'Aviso corporativo com nível de prioridade (ícone + texto), tópicos e QR Code.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 15,
      supportsImage: false,
      supportsQr: true,
      fields: [
        { key: 'priority', label: 'Prioridade', type: 'select', options: ['INFO', 'ATENCAO', 'URGENTE'], default: 'INFO' },
        { key: 'department', label: 'Departamento / Origem', type: 'text', maxLength: 60, placeholder: 'Recursos Humanos' },
        { key: 'title', label: 'Título do comunicado', type: 'text', required: true, maxLength: 100, placeholder: 'Manutenção programada do estacionamento' },
        { key: 'body', label: 'Detalhes (separe tópicos por linha)', type: 'textarea', required: true, maxLength: 360, placeholder: 'Sábado das 08h às 14h no piso G2.\nUtilize o acesso alternativo pela Rua lateral.\nEm caso de dúvida, procure a recepção.' },
        { key: 'qrUrl', label: 'URL do comunicado completo (opcional)', type: 'url', maxLength: 300, placeholder: 'https://intranet.exemplo.com/aviso' }
      ],
      defaults: {
        priority: 'ATENCAO',
        department: 'Comunicação Interna',
        title: 'Horário especial de funcionamento nesta semana',
        body: 'Atendimento presencial das 08h às 17h.\nSuporte técnico disponível pelo canal oficial.\nDúvidas com a coordenação da unidade.',
        qrUrl: ''
      }
    },
    {
      key: 'welcome-message',
      category: 'institutional',
      name: 'Boas-vindas e recepção',
      description: 'Cartão de recepção para visitantes, clientes, pacientes ou turmas.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 14,
      supportsImage: true,
      supportsQr: true,
      fields: [
        { key: 'eyebrow', label: 'Saudação superior', type: 'text', maxLength: 50, placeholder: 'SEJA BEM-VINDO' },
        { key: 'guestName', label: 'Visitante / Grupo / Evento', type: 'text', required: true, maxLength: 90, placeholder: 'Equipe Parceira Comercial' },
        { key: 'subtitle', label: 'Orientação / Mensagem', type: 'textarea', maxLength: 180, placeholder: 'Reunião confirmada na Sala de Diretoria · 3º andar. Wi-Fi visitantes disponível na recepção.' },
        { key: 'qrUrl', label: 'URL de check-in ou Wi-Fi (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        eyebrow: 'SEJA BEM-VINDO',
        guestName: 'Visitantes e Parceiros',
        subtitle: 'Nossa equipe está à disposição na recepção principal. Desejamos uma excelente visita!',
        qrUrl: ''
      }
    },
    {
      key: 'birthday-celebration',
      category: 'institutional',
      name: 'Aniversariantes',
      description: 'Painel celebrativo para homenagear colaboradores do dia ou do mês.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 16,
      supportsImage: false,
      supportsQr: false,
      fields: [
        { key: 'title', label: 'Título', type: 'text', required: true, maxLength: 70, placeholder: 'Aniversariantes do Mês' },
        { key: 'period', label: 'Mês / Período', type: 'text', maxLength: 40, placeholder: 'Dezembro' },
        { key: 'peopleText', label: 'Lista (um por linha: Nome | Setor | Dia)', type: 'textarea', required: true, maxLength: 500, placeholder: 'Ana Paula Silva | Comercial | 04/12\nCarlos Eduardo | Operações | 11/12\nMariana Costa | Suporte | 19/12\nRafael Souza | Engenharia | 27/12' },
        { key: 'footerMessage', label: 'Mensagem de parabéns', type: 'text', maxLength: 120, placeholder: 'Desejamos saúde, alegria e muitas conquistas!' }
      ],
      defaults: {
        title: 'Aniversariantes do Mês',
        period: 'Celebração da Equipe',
        peopleText: 'Ana Paula | Comercial | 05\nBruno Lima | Operações | 12\nCamila Rocha | Atendimento | 18\nDiego Alves | Tecnologia | 24',
        footerMessage: 'Parabéns a todos os aniversariantes! Muitas felicidades!'
      }
    },
    {
      key: 'corporate-kpi',
      category: 'institutional',
      name: 'Indicadores corporativos',
      description: 'Quadro executivo com 3 indicadores numéricos, metas e variação.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 16,
      supportsImage: false,
      supportsQr: false,
      fields: [
        { key: 'title', label: 'Título do painel', type: 'text', required: true, maxLength: 80, placeholder: 'Indicadores de Qualidade e Metas' },
        { key: 'period', label: 'Período de referência', type: 'text', maxLength: 50, placeholder: 'Resultado Mensal' },
        { key: 'kpi1Label', label: 'Indicador 1 — Nome', type: 'text', required: true, maxLength: 40, placeholder: 'Satisfação (NPS)' },
        { key: 'kpi1Value', label: 'Indicador 1 — Valor', type: 'text', required: true, maxLength: 24, placeholder: '94%' },
        { key: 'kpi1Delta', label: 'Indicador 1 — Meta/Detalhe', type: 'text', maxLength: 40, placeholder: 'Meta: 90%' },
        { key: 'kpi2Label', label: 'Indicador 2 — Nome', type: 'text', required: true, maxLength: 40, placeholder: 'Entregas no prazo' },
        { key: 'kpi2Value', label: 'Indicador 2 — Valor', type: 'text', required: true, maxLength: 24, placeholder: '98,4%' },
        { key: 'kpi2Delta', label: 'Indicador 2 — Meta/Detalhe', type: 'text', maxLength: 40, placeholder: '+2,1% vs mês anterior' },
        { key: 'kpi3Label', label: 'Indicador 3 — Nome', type: 'text', required: true, maxLength: 40, placeholder: 'Dias sem acidentes' },
        { key: 'kpi3Value', label: 'Indicador 3 — Valor', type: 'text', required: true, maxLength: 24, placeholder: '245' },
        { key: 'kpi3Delta', label: 'Indicador 3 — Meta/Detalhe', type: 'text', maxLength: 40, placeholder: 'Recorde da unidade' },
        { key: 'footnote', label: 'Nota de rodapé', type: 'text', maxLength: 120, placeholder: 'Dados consolidados pela Gestão Operacional' }
      ],
      defaults: {
        title: 'Painel de Indicadores',
        period: 'Atualização Semanal',
        kpi1Label: 'Satisfação do Cliente',
        kpi1Value: '96%',
        kpi1Delta: 'Meta 92%',
        kpi2Label: 'SLA de Atendimento',
        kpi2Value: '99,1%',
        kpi2Delta: '+1,4% no mês',
        kpi3Label: 'Segurança no Trabalho',
        kpi3Value: '180 dias',
        kpi3Delta: 'Zero incidentes',
        footnote: 'Fonte: Gestão de Qualidade Interna'
      }
    },
    {
      key: 'promo-offer',
      category: 'commercial',
      name: 'Promoção e oferta comercial',
      description: 'Destaque promocional com selo de desconto, preço De/Por, foto do produto, validade e QR Code.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 15,
      supportsImage: true,
      supportsQr: true,
      fields: [
        { key: 'badge', label: 'Selo de destaque', type: 'text', maxLength: 24, placeholder: 'OFERTA -30%' },
        { key: 'productName', label: 'Produto / Oferta', type: 'text', required: true, maxLength: 80, placeholder: 'Combo Café Especial + Pão de Queijo' },
        { key: 'description', label: 'Descrição breve', type: 'textarea', maxLength: 140, placeholder: 'Café 100% arábica moído na hora acompanhado de 3 unidades quentinhas.' },
        { key: 'oldPrice', label: 'Preço anterior (opcional)', type: 'text', maxLength: 30, placeholder: 'De R$ 24,90' },
        { key: 'price', label: 'Preço promocional', type: 'text', required: true, maxLength: 30, placeholder: 'R$ 16,90' },
        { key: 'validity', label: 'Validade / Condição', type: 'text', maxLength: 80, placeholder: 'Válido enquanto durarem os estoques' },
        { key: 'qrUrl', label: 'URL da oferta / pedido (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        badge: 'OFERTA DO DIA',
        productName: 'Combo Especial da Casa',
        description: 'Aproveite esta condição exclusiva hoje no balcão ou pelo QR Code.',
        oldPrice: 'De R$ 39,90',
        price: 'R$ 27,90',
        validity: 'Oferta válida por tempo limitado',
        qrUrl: ''
      }
    },
    {
      key: 'digital-menu',
      category: 'commercial',
      name: 'Cardápio digital e preços',
      description: 'Tabela de preços ou cardápio em 2 colunas (16:9) ou lista ampla (9:16) para até 6 itens.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 18,
      supportsImage: false,
      supportsQr: true,
      fields: [
        { key: 'title', label: 'Título / Categoria', type: 'text', required: true, maxLength: 70, placeholder: 'Cafeteria & Lanches' },
        { key: 'subtitle', label: 'Subtítulo', type: 'text', maxLength: 80, placeholder: 'Preparados na hora · Peça no balcão' },
        { key: 'itemsText', label: 'Itens (um por linha: Item | Descrição | Preço)', type: 'textarea', required: true, maxLength: 650, placeholder: 'Espresso Duplo | Grãos selecionados 100% arábica | R$ 9,50\nCappuccino Cremoso | Leite vaporizado e canela | R$ 13,90\nPão de Queijo | Porção com 4 unidades | R$ 11,00\nSanduíche Natural | Peito de peru e creme leve | R$ 18,90' },
        { key: 'qrUrl', label: 'URL do cardápio completo (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        title: 'Cardápio em Destaque',
        subtitle: 'Sabores selecionados para o seu dia',
        itemsText: 'Espresso Artesanal | 100% Arábica moído na hora | R$ 8,90\nCappuccino da Casa | Leite vaporizado e cacau | R$ 14,50\nCroissant Recheado | Queijo prato e presunto | R$ 16,90\nSuco Natural 400ml | Laranja, limão ou morango | R$ 12,00',
        qrUrl: ''
      }
    },
    {
      key: 'qr-cta-contact',
      category: 'commercial',
      name: 'Chamada para ação e QR Code',
      description: 'Tela de conversão com QR Code ampliado para leitura à distância e canais de contato.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 15,
      supportsImage: false,
      supportsQr: true,
      fields: [
        { key: 'headline', label: 'Chamada principal', type: 'text', required: true, maxLength: 90, placeholder: 'Fale com nossa equipe pelo WhatsApp' },
        { key: 'subheadline', label: 'Benefício / Instrução', type: 'textarea', maxLength: 170, placeholder: 'Aponte a câmera do celular para o QR Code e receba atendimento imediato ou consulte nosso catálogo.' },
        { key: 'phone', label: 'WhatsApp / Telefone', type: 'text', maxLength: 60, placeholder: '(11) 99999-0000' },
        { key: 'website', label: 'Site / Canal digital', type: 'text', maxLength: 80, placeholder: 'www.suaempresa.com.br' },
        { key: 'qrUrl', label: 'URL do QR Code', type: 'url', required: true, maxLength: 300, placeholder: 'https://suaempresa.com.br' },
        { key: 'qrCaption', label: 'Legenda do QR Code', type: 'text', maxLength: 40, placeholder: 'APONTE A CÂMERA' }
      ],
      defaults: {
        headline: 'Atendimento rápido na palma da mão',
        subheadline: 'Escaneie o QR Code ao lado para acessar promoções, catálogo digital e suporte direto.',
        phone: '(11) 99999-0000',
        website: 'tecplay.grupotec.dev.br',
        qrUrl: 'https://tecplay.grupotec.dev.br',
        qrCaption: 'APONTE A CÂMERA'
      }
    },
    {
      key: 'social-instagram-card',
      category: 'social',
      name: 'Cartão Instagram (Manual)',
      description: 'Template visual manual para divulgar perfil ou publicação com foto e QR Code. Não usa scraping.',
      dynamic: false,
      manualSocial: true,
      manualNotice: 'Template visual manual: os textos e imagem são preenchidos pelo operador; não sincroniza automaticamente com a API do Instagram sem OAuth oficial.',
      defaultDuration: 14,
      supportsImage: true,
      supportsQr: true,
      fields: [
        { key: 'handle', label: 'Perfil (@usuario)', type: 'text', required: true, maxLength: 50, placeholder: '@suaempresa' },
        { key: 'headline', label: 'Título / Destaque do post', type: 'text', required: true, maxLength: 90, placeholder: 'Novidades da semana no nosso perfil!' },
        { key: 'caption', label: 'Legenda', type: 'textarea', maxLength: 220, placeholder: 'Acompanhe bastidores, lançamentos e ofertas exclusivas todos os dias.' },
        { key: 'cta', label: 'Chamada', type: 'text', maxLength: 50, placeholder: 'Siga e marque nossa loja' },
        { key: 'qrUrl', label: 'URL do perfil ou publicação', type: 'url', maxLength: 300, placeholder: 'https://instagram.com/suaempresa' }
      ],
      defaults: {
        handle: '@suaempresa',
        headline: 'Acompanhe nossas novidades no Instagram',
        caption: 'Conteúdos semanais, lançamentos e bastidores direto na tela.',
        cta: 'Escaneie e siga nosso perfil',
        qrUrl: 'https://instagram.com'
      }
    },
    {
      key: 'social-youtube-card',
      category: 'social',
      name: 'Divulgação YouTube / Vídeo (Manual)',
      description: 'Template visual manual para promover vídeo ou canal com capa, duração e QR Code para o link oficial.',
      dynamic: false,
      manualSocial: true,
      manualNotice: 'Template visual manual: divulga o vídeo oficial via capa e QR Code sem baixar ou republicar mídia protegida.',
      defaultDuration: 15,
      supportsImage: true,
      supportsQr: true,
      fields: [
        { key: 'channel', label: 'Nome do canal', type: 'text', required: true, maxLength: 60, placeholder: 'Canal Oficial' },
        { key: 'title', label: 'Título do vídeo', type: 'text', required: true, maxLength: 100, placeholder: 'Conheça os bastidores da nossa nova coleção' },
        { key: 'durationTag', label: 'Duração / Episódio', type: 'text', maxLength: 30, placeholder: '12:45 · NOVO EPISÓDIO' },
        { key: 'summary', label: 'Resumo do vídeo', type: 'textarea', maxLength: 180, placeholder: 'Assista completo no YouTube escaneando o QR Code ao lado.' },
        { key: 'qrUrl', label: 'URL oficial do vídeo no YouTube', type: 'url', maxLength: 300, placeholder: 'https://www.youtube.com' }
      ],
      defaults: {
        channel: 'Canal Institucional',
        title: 'Novo vídeo disponível no nosso canal do YouTube',
        durationTag: '08:30 · EM DESTAQUE',
        summary: 'Aponte a câmera para assistir ao vídeo completo no YouTube.',
        qrUrl: 'https://www.youtube.com'
      }
    },
    {
      key: 'youtube-video-showcase',
      category: 'social',
      name: 'Vídeo YouTube em Destaque (Gols da Rodada)',
      description: 'Moldura editorial com vídeo real do YouTube rodando à esquerda, cabeçalho com data/hora, tag de destaque e título à direita.',
      dynamic: true,
      manualSocial: false,
      defaultDuration: 30,
      supportsImage: false,
      supportsQr: false,
      fields: [
        { key: 'headerTitle', label: 'Título do cabeçalho', type: 'text', required: true, maxLength: 40, placeholder: 'GOLS DA RODADA' },
        { key: 'badgeText', label: 'Tag de destaque', type: 'text', maxLength: 24, placeholder: 'GOL!' },
        { key: 'videoTitle', label: 'Título do vídeo', type: 'text', required: true, maxLength: 100, placeholder: 'Melhores momentos da rodada' },
        { key: 'youtubeUrl', label: 'URL oficial do vídeo no YouTube', type: 'url', required: true, maxLength: 300, placeholder: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
        { key: 'categoryLabel', label: 'Categoria / Rodapé do card', type: 'text', maxLength: 80, placeholder: 'Esportes • Melhores Momentos' }
      ],
      defaults: {
        headerTitle: 'GOLS DA RODADA',
        badgeText: 'GOL!',
        videoTitle: 'Melhores momentos da rodada',
        youtubeUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
        categoryLabel: 'Esportes • Melhores Momentos'
      }
    },
    {
      key: 'quick-news-bulletin',
      category: 'info',
      name: 'Boletim de Notícias / Manchete',
      description: 'Cartão jornalístico editorial com editoria, manchete de alta legibilidade, resumo, fonte e QR Code opcional.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 15,
      supportsImage: true,
      supportsQr: true,
      fields: [
        { key: 'section', label: 'Editoria / Caderno', type: 'text', required: true, maxLength: 36, placeholder: 'ECONOMIA & MERCADO' },
        { key: 'headline', label: 'Manchete principal', type: 'textarea', required: true, maxLength: 130, placeholder: 'Sinalização digital cresce 28% no varejo físico brasileiro em 2026' },
        { key: 'summary', label: 'Resumo da notícia', type: 'textarea', maxLength: 220, placeholder: 'Redes comerciais ampliam telas em ponto de venda para comunicação dinâmica e campanhas regionais.' },
        { key: 'source', label: 'Fonte e data', type: 'text', maxLength: 80, placeholder: 'Boletim Editorial · Hoje' },
        { key: 'qrUrl', label: 'URL da matéria completa (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        section: 'DESTAQUE DO DIA',
        headline: 'Comunicação em telas digitais amplia o alcance de avisos e campanhas locais',
        summary: 'Telas bem posicionadas aumentam a clareza de informações para visitantes, clientes e equipes.',
        source: 'Redação / Boletim Interno',
        qrUrl: ''
      }
    },
    {
      key: 'health-clinic-tip',
      category: 'institutional',
      name: 'Saúde e Orientações Clínicas',
      description: 'Painel limpo para clínicas, hospitais e laboratórios com orientações aos pacientes, preparo de exames e avisos.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 16,
      supportsImage: false,
      supportsQr: true,
      fields: [
        { key: 'badge', label: 'Especialidade / Selo', type: 'text', required: true, maxLength: 40, placeholder: 'ORIENTAÇÃO AO PACIENTE' },
        { key: 'title', label: 'Título da orientação', type: 'text', required: true, maxLength: 90, placeholder: 'Preparo rápido para coleta de exames laboratoriais' },
        { key: 'tipsText', label: 'Orientações (uma por linha, até 4)', type: 'textarea', required: true, maxLength: 380, placeholder: 'Apresente documento oficial com foto e carteirinha na recepção.\nHidrate-se normalmente com água antes da coleta.\nInforme medicamentos de uso contínuo ao atendente.\nResultados online disponíveis em até 24 horas.' },
        { key: 'footerNote', label: 'Rodapé / Canal de atendimento', type: 'text', maxLength: 100, placeholder: 'Em caso de prioridade, procure o balcão de triagem.' },
        { key: 'qrUrl', label: 'URL de resultados ou agendamento (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        badge: 'SAÚDE & BEM-ESTAR',
        title: 'Cuidados importantes antes do seu atendimento',
        tipsText: 'Tenha em mãos documento com foto e pedido médico.\nAtendimento prioritário garantido conforme legislação vigente.\nHigienize as mãos nos dispensadores da recepção.',
        footerNote: 'Recepção Clínica · Atendimento humanizado',
        qrUrl: ''
      }
    },
    {
      key: 'education-academic-notice',
      category: 'institutional',
      name: 'Avisos Acadêmicos e Provas',
      description: 'Quadro para escolas, faculdades e cursos com calendário de provas, matrículas, salas e prazos importantes.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 16,
      supportsImage: false,
      supportsQr: true,
      fields: [
        { key: 'term', label: 'Curso / Semestre', type: 'text', required: true, maxLength: 45, placeholder: 'SECRETARIA ACADÊMICA · 2026/2' },
        { key: 'title', label: 'Título do aviso', type: 'text', required: true, maxLength: 90, placeholder: 'Calendário de Avaliações Finais' },
        { key: 'deadline', label: 'Prazo ou data destaque', type: 'text', maxLength: 50, placeholder: 'ATÉ 28/12 · 18H' },
        { key: 'itemsText', label: 'Itens (um por linha: Data/Sala | Atividade)', type: 'textarea', required: true, maxLength: 420, placeholder: '22/12 · Bloco A | Entrega de trabalhos integradores\n24/12 · Sala 204 | Prova substitutiva de Matemática\n26/12 · Portal | Divulgação oficial de notas\n28/12 · Secretaria | Prazo para rematrícula com desconto' },
        { key: 'qrUrl', label: 'URL do portal do aluno (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        term: 'CALENDÁRIO ACADÊMICO',
        title: 'Datas importantes da semana',
        deadline: 'ATENÇÃO AOS PRAZOS',
        itemsText: 'Segunda · 08h | Abertura de inscrições de monitoria\nQuarta · 14h | Plantão de dúvidas no Laboratório 2\nSexta · 18h | Encerramento do envio de atividades',
        qrUrl: ''
      }
    },
    {
      key: 'sports-scoreboard',
      category: 'info',
      name: 'Esportes — Placar e Rodada',
      description: 'Painel esportivo para bares, restaurantes, clubes e arenas exibirem placares, jogos do dia ou campeonatos internos.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 14,
      supportsImage: false,
      supportsQr: false,
      fields: [
        { key: 'league', label: 'Campeonato / Torneio', type: 'text', required: true, maxLength: 50, placeholder: 'CAMPEONATO REGIONAL · RODADA 12' },
        { key: 'homeTeam', label: 'Equipe A (Mandante)', type: 'text', required: true, maxLength: 32, placeholder: 'ATLÉTICO SUL' },
        { key: 'homeScore', label: 'Placar A', type: 'text', required: true, maxLength: 6, placeholder: '2' },
        { key: 'awayTeam', label: 'Equipe B (Visitante)', type: 'text', required: true, maxLength: 32, placeholder: 'UNIÃO NORTE' },
        { key: 'awayScore', label: 'Placar B', type: 'text', required: true, maxLength: 6, placeholder: '1' },
        { key: 'statusLabel', label: 'Status / Local', type: 'text', maxLength: 60, placeholder: 'FIM DE JOGO · ARENA CENTRAL' },
        { key: 'nextMatch', label: 'Próximo jogo / Destaque', type: 'text', maxLength: 90, placeholder: 'Próxima partida: Domingo às 16h — Transmissão no telão principal' }
      ],
      defaults: {
        league: 'TORNEIO DA TEMPORADA',
        homeTeam: 'TIME A',
        homeScore: '2',
        awayTeam: 'TIME B',
        awayScore: '1',
        statusLabel: 'PLACAR ATUALIZADO · QUADRA PRINCIPAL',
        nextMatch: 'Próximo confronto: Hoje às 20h'
      }
    },
    {
      key: 'product-catalog-grid',
      category: 'commercial',
      name: 'Catálogo / Vitrine 4 Produtos',
      description: 'Grade 2×2 para destacar 4 produtos ou serviços com preço, diferencial e QR Code de catálogo.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 16,
      supportsImage: false,
      supportsQr: true,
      fields: [
        { key: 'title', label: 'Título da vitrine', type: 'text', required: true, maxLength: 70, placeholder: 'Destaques da Semana' },
        { key: 'subtitle', label: 'Subtítulo / Condição', type: 'text', maxLength: 90, placeholder: 'Preços válidos enquanto durarem os estoques' },
        { key: 'itemsText', label: 'Produtos (4 linhas: Nome | Detalhe | Preço)', type: 'textarea', required: true, maxLength: 480, placeholder: 'Combo Café da Manhã | Pão na chapa + espresso | R$ 16,90\nBolo Caseiro Fatia | Cenoura com chocolate | R$ 11,50\nSuco Detox 400ml | Natural feito na hora | R$ 13,00\nKit Presente Gourmet | 3 itens selecionados | R$ 59,90' },
        { key: 'qrUrl', label: 'URL do catálogo completo (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        title: 'Vitrine de Produtos',
        subtitle: 'Confira nossas ofertas especiais de hoje',
        itemsText: 'Produto Destaque 01 | Qualidade premium | R$ 49,90\nProduto Destaque 02 | Edição especial | R$ 79,90\nProduto Destaque 03 | Mais vendido | R$ 29,90\nProduto Destaque 04 | Kit promocional | R$ 99,90',
        qrUrl: ''
      }
    },
    {
      key: 'queue-welcome-service',
      category: 'institutional',
      name: 'Informativo de Atendimento / Filas',
      description: 'Painel de orientação para salas de espera com categorias de atendimento, prioridade legal e QR Code.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 16,
      supportsImage: false,
      supportsQr: true,
      fields: [
        { key: 'unitTitle', label: 'Unidade / Recepção', type: 'text', required: true, maxLength: 70, placeholder: 'Atendimento ao Público · Unidade Centro' },
        { key: 'instruction', label: 'Orientação principal', type: 'text', required: true, maxLength: 120, placeholder: 'Retire sua senha no totem e acompanhe a chamada no painel' },
        { key: 'servicesText', label: 'Filas (uma por linha: Prefixo | Serviço | Guichês)', type: 'textarea', required: true, maxLength: 380, placeholder: 'A | Atendimento Geral | Guichês 01 a 03\nP | Prioritário e 80+ (Lei 10.048) | Guichê 04\nE | Retirada de Exames | Balcão Rápido' },
        { key: 'qrUrl', label: 'URL de check-in ou agendamento (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        unitTitle: 'Central de Atendimento',
        instruction: 'Retire sua senha na recepção e aguarde a chamada pelo painel',
        servicesText: 'A | Atendimento Comum | Guichês 01 e 02\nP | Atendimento Prioritário / 80+ | Guichê 03\nR | Retirada Rápida | Balcão 04',
        qrUrl: ''
      }
    },
    {
      key: 'service-price-table',
      category: 'commercial',
      name: 'Tabela de Serviços e Horários',
      description: 'Quadro estruturado de serviços, horários ou valores para clínicas, barbearias, academias e estabelecimentos.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 16,
      supportsImage: false,
      supportsQr: true,
      fields: [
        { key: 'heading', label: 'Título da tabela', type: 'text', required: true, maxLength: 70, placeholder: 'Nossos Serviços & Horários' },
        { key: 'hoursNote', label: 'Horário de funcionamento', type: 'text', maxLength: 90, placeholder: 'Seg a Sáb · 08h às 20h' },
        { key: 'rowsText', label: 'Serviços (até 6 linhas: Serviço | Prazo/Duração | Valor)', type: 'textarea', required: true, maxLength: 520, placeholder: 'Avaliação Inicial | 30 min | Cortesia\nAtendimento Padrão | 45 min | R$ 80,00\nPacote Mensal | 4 sessões | R$ 280,00\nAtendimento Express | 20 min | R$ 45,00' },
        { key: 'qrUrl', label: 'URL de agendamento online (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        heading: 'Serviços Disponíveis',
        hoursNote: 'Atendimento de Segunda a Sábado · 08h às 19h',
        rowsText: 'Serviço Essencial | 30 min | R$ 60,00\nServiço Completo | 60 min | R$ 110,00\nPlano Mensal | 4 visitas | R$ 360,00',
        qrUrl: ''
      }
    },
    {
      key: 'music-now-playing',
      category: 'info',
      name: 'Tocando Agora · Música / Rádio',
      description: 'Cartão moderno estilo player musical com equalizador, faixa atual, rádio/artista e QR Code para ouvir.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 15,
      supportsImage: true,
      supportsQr: true,
      fields: [
        { key: 'station', label: 'Rádio / Playlist ambiente', type: 'text', required: true, maxLength: 50, placeholder: 'RÁDIO AMBIENTE LOUNGE' },
        { key: 'trackTitle', label: 'Música / Programa atual', type: 'text', required: true, maxLength: 80, placeholder: 'Sunset Chill Vibes' },
        { key: 'artist', label: 'Artista / Apresentador', type: 'text', maxLength: 70, placeholder: 'Seleção Exclusiva · Ao Vivo' },
        { key: 'moodTag', label: 'Estilo / Horário', type: 'text', maxLength: 40, placeholder: 'LOUNGE · 24H' },
        { key: 'qrUrl', label: 'Link da playlist ou rádio (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        station: 'RÁDIO AMBIENTE',
        trackTitle: 'Seleção Musical do Dia',
        artist: 'Curadoria exclusiva para o ambiente',
        moodTag: 'MÚSICA AMBIENTE',
        qrUrl: ''
      }
    },
    {
      key: 'tiktok-spotlight',
      category: 'social',
      name: 'Destaque TikTok · Trend & Perfil',
      description: 'Layout moderno neon para divulgar vídeos virais, perfil no TikTok e QR Code de acesso rápido.',
      dynamic: false,
      manualSocial: true,
      manualNotice: 'Template visual manual para divulgação de perfil/vídeo TikTok nas telas.',
      defaultDuration: 15,
      supportsImage: true,
      supportsQr: true,
      fields: [
        { key: 'handle', label: 'Perfil (@usuario)', type: 'text', required: true, maxLength: 50, placeholder: '@suaempresa' },
        { key: 'headline', label: 'Chamada / Título do vídeo', type: 'text', required: true, maxLength: 90, placeholder: 'Bastidores e novidades que estão bombando!' },
        { key: 'caption', label: 'Descrição curta', type: 'textarea', maxLength: 160, placeholder: 'Acompanhe nossos vídeos curtos, dicas rápidas e promoções exclusivas.' },
        { key: 'cta', label: 'Selo de ação', type: 'text', maxLength: 40, placeholder: 'SIGA NO TIKTOK' },
        { key: 'qrUrl', label: 'Link do perfil ou vídeo (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        handle: '@suaempresa',
        headline: 'Confira nossos vídeos mais curtidos!',
        caption: 'Bastidores, lançamentos e dicas rápidas toda semana.',
        cta: 'SIGA NO TIKTOK',
        qrUrl: ''
      }
    },
    {
      key: 'flight-board-modern',
      category: 'info',
      name: 'Painel de Voos Moderno',
      description: 'Quadro informativo estilo aeroporto com voos, destinos, horários, portões e selos de status coloridos.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 18,
      supportsImage: false,
      supportsQr: false,
      fields: [
        { key: 'airport', label: 'Aeroporto / Terminal', type: 'text', required: true, maxLength: 60, placeholder: 'AEROPORTO INTERNACIONAL · PARTIDAS' },
        { key: 'subtitle', label: 'Subtítulo / Observação', type: 'text', maxLength: 80, placeholder: 'Informações atualizadas para passageiros e visitantes' },
        { key: 'flightsText', label: 'Voos (até 5 linhas: Voo | Destino | Horário | Portão | Status)', type: 'textarea', required: true, maxLength: 520, placeholder: 'LA 3412 | São Paulo (GRU) | 14:20 | B04 | EMBARQUE\nG3 1890 | Rio de Janeiro (SDU) | 14:45 | A11 | NO HORÁRIO\nAD 4105 | Brasília (BSB) | 15:10 | C02 | NO HORÁRIO\nLA 8064 | Miami (MIA) | 16:05 | D08 | CHECK-IN' }
      ],
      defaults: {
        airport: 'PAINEL DE VOOS · PARTIDAS',
        subtitle: 'Acompanhe horários e portões de embarque',
        flightsText: 'LA 3412 | São Paulo (GRU) | 14:20 | B04 | EMBARQUE\nG3 1890 | Rio de Janeiro (SDU) | 14:45 | A11 | NO HORÁRIO\nAD 4105 | Brasília (BSB) | 15:10 | C02 | NO HORÁRIO\nLA 8064 | Miami (MIA) | 16:05 | D08 | CHECK-IN'
      }
    },
    {
      key: 'world-clock-modern',
      category: 'info',
      name: 'Relógio Mundial & Fusos',
      description: 'Painel executivo de hora certa com destaque principal e até 3 fusos internacionais (Brasil, EUA, Europa).',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 15,
      supportsImage: false,
      supportsQr: false,
      fields: [
        { key: 'heading', label: 'Título do painel', type: 'text', required: true, maxLength: 60, placeholder: 'HORA CERTA & FUSOS MUNDIAIS' },
        { key: 'mainCity', label: 'Cidade principal', type: 'text', required: true, maxLength: 40, placeholder: 'Brasília / São Paulo' },
        { key: 'mainTz', label: 'Fuso principal (IANA)', type: 'text', maxLength: 40, placeholder: 'America/Sao_Paulo' },
        { key: 'worldCitiesText', label: 'Fusos secundários (3 linhas: Cidade | Fuso IANA)', type: 'textarea', maxLength: 260, placeholder: 'Nova York (EUA) | America/New_York\nLisboa (PT) | Europe/Lisbon\nLondres (UK) | Europe/London' }
      ],
      defaults: {
        heading: 'HORA CERTA & FUSOS MUNDIAIS',
        mainCity: 'Brasília · Brasil',
        mainTz: 'America/Sao_Paulo',
        worldCitiesText: 'Nova York · EUA | America/New_York\nLisboa · Portugal | Europe/Lisbon\nLondres · UK | Europe/London'
      }
    },
    {
      key: 'powerbi-kpi-wall',
      category: 'institutional',
      name: 'Painel Executivo de KPIs (BI)',
      description: 'Grade moderna de 4 indicadores de desempenho com variação percentual e barra de progresso para TVs corporativas.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 18,
      supportsImage: false,
      supportsQr: false,
      fields: [
        { key: 'title', label: 'Título do dashboard', type: 'text', required: true, maxLength: 70, placeholder: 'Painel Executivo · Performance' },
        { key: 'period', label: 'Período / Atualização', type: 'text', maxLength: 50, placeholder: 'Resultado em tempo real · Mês atual' },
        { key: 'kpisText', label: '4 KPIs (Nome | Valor | Variação | Progresso 0-100)', type: 'textarea', required: true, maxLength: 420, placeholder: 'Faturamento | R$ 482 mil | +18% | 88\nMeta Comercial | 94,2% | +6,1% | 94\nSatisfação (NPS) | 89 pts | +4 pts | 89\nSLA Operacional | 99,4% | +0,8% | 99' }
      ],
      defaults: {
        title: 'Painel Executivo de Indicadores',
        period: 'Acompanhamento Mensal · Operação',
        kpisText: 'Faturamento | R$ 482 mil | +18% | 88\nMeta Comercial | 94,2% | +6,1% | 94\nSatisfação (NPS) | 89 pts | +4 pts | 89\nSLA Operacional | 99,4% | +0,8% | 99'
      }
    },
    {
      key: 'news-breaking-modern',
      category: 'info',
      name: 'Manchete Moderna · Edição TV',
      description: 'Visual jornalístico contemporâneo com selo de editoria, manchete de alto impacto, foto opcional e QR Code.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 16,
      supportsImage: true,
      supportsQr: true,
      fields: [
        { key: 'editorial', label: 'Editoria / Selo', type: 'text', required: true, maxLength: 36, placeholder: 'ÚLTIMA HORA' },
        { key: 'headline', label: 'Manchete principal', type: 'textarea', required: true, maxLength: 130, placeholder: 'Nova tecnologia amplia eficiência energética em edifícios comerciais' },
        { key: 'summary', label: 'Resumo da notícia', type: 'textarea', maxLength: 200, placeholder: 'Soluções inteligentes já reduzem custos operacionais em até 30% nas grandes capitais.' },
        { key: 'source', label: 'Fonte / Crédito', type: 'text', maxLength: 50, placeholder: 'Redação · Portal de Notícias' },
        { key: 'qrUrl', label: 'Link da matéria completa (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        editorial: 'DESTAQUE DO DIA',
        headline: 'Acompanhe as principais notícias atualizadas na sua tela',
        summary: 'Informação rápida, clara e com leitura confortável à distância para seu público.',
        source: 'Central de Notícias',
        qrUrl: ''
      }
    },
    {
      key: 'weather-3day-modern',
      category: 'info',
      name: 'Previsão Moderna · 3 Dias',
      description: 'Painel climático moderno com temperatura em destaque e cartões de previsão para os próximos 3 dias.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 15,
      supportsImage: false,
      supportsQr: false,
      fields: [
        { key: 'city', label: 'Cidade / Região', type: 'text', required: true, maxLength: 60, placeholder: 'São Paulo · SP' },
        { key: 'currentTemp', label: 'Temperatura atual', type: 'text', required: true, maxLength: 12, placeholder: '26°C' },
        { key: 'condition', label: 'Condição atual', type: 'text', maxLength: 40, placeholder: 'Ensolarado com nuvens' },
        { key: 'daysText', label: '3 dias (Dia | Condição | Mín / Máx)', type: 'textarea', required: true, maxLength: 260, placeholder: 'Hoje | Sol entre nuvens | 19° / 28°\nAmanhã | Parcialmente nublado | 18° / 26°\nDepois | Ensolarado | 20° / 30°' }
      ],
      defaults: {
        city: 'Vitória · ES',
        currentTemp: '27°C',
        condition: 'Sol com poucas nuvens',
        daysText: 'Hoje | Ensolarado | 21° / 29°\nAmanhã | Sol entre nuvens | 20° / 27°\nDepois | Clima aberto | 21° / 30°'
      }
    },
    {
      key: 'drive-gallery-showcase',
      category: 'commercial',
      name: 'Vitrine de Fotos · Galeria Moderna',
      description: 'Destaque fotográfico em tela cheia com legenda moderna translúcida, selo de coleção e QR Code opcional.',
      dynamic: false,
      manualSocial: false,
      defaultDuration: 15,
      supportsImage: true,
      supportsQr: true,
      fields: [
        { key: 'tag', label: 'Coleção / Selo', type: 'text', maxLength: 36, placeholder: 'GALERIA EM DESTAQUE' },
        { key: 'title', label: 'Título da foto / destaque', type: 'text', required: true, maxLength: 80, placeholder: 'Nova Coleção Primavera-Verão' },
        { key: 'subtitle', label: 'Legenda / Chamada', type: 'textarea', maxLength: 160, placeholder: 'Conheça os lançamentos exclusivos disponíveis em nossa loja.' },
        { key: 'qrUrl', label: 'Link para ver mais fotos (opcional)', type: 'url', maxLength: 300, placeholder: '' }
      ],
      defaults: {
        tag: 'GALERIA',
        title: 'Momentos e Destaques da Marca',
        subtitle: 'Selecione uma imagem da biblioteca para compor esta vitrine em tela cheia.',
        qrUrl: ''
      }
    },
    ...EDITORIAL_TEMPLATE_CATALOG
  ];

  function xmlEscape(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function safeHex(value, fallback = '#2B6FD6') {
    const text = String(value || '').trim();
    return /^#[0-9a-f]{6}$/i.test(text) ? text.toUpperCase() : fallback;
  }

  function contrastText(hex) {
    const clean = safeHex(hex).slice(1);
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return lum > 0.38 ? '#0A1324' : '#FFFFFF';
  }

  function wrapLines(text, maxChars, maxLines = 4) {
    const cleanText = String(text || '').replace(/\r/g, '').trim();
    if (!cleanText) return [];
    const paragraphs = cleanText.split('\n').map((p) => p.trim()).filter(Boolean);
    const out = [];
    for (const para of paragraphs) {
      const words = para.split(/\s+/);
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (candidate.length <= maxChars) {
          line = candidate;
        } else {
          if (line) out.push(line);
          line = word.length > maxChars ? `${word.slice(0, Math.max(4, maxChars - 1))}…` : word;
          if (out.length >= maxLines) break;
        }
      }
      if (line && out.length < maxLines) out.push(line);
      if (out.length >= maxLines) break;
    }
    return out.slice(0, maxLines);
  }

  function renderTextLines(lines, x, startY, lineHeight, attrs = '') {
    return lines.map((line, i) => `<text x="${x}" y="${startY + i * lineHeight}" ${attrs}>${xmlEscape(line)}</text>`).join('');
  }

  function safeHttpUrl(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    try {
      const parsed = new URL(text);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
    } catch (_) {}
    return '';
  }

  function weatherCodeLabel(code) {
    const n = Number(code);
    if (n === 0) return 'Céu limpo';
    if (n <= 3) return 'Parcialmente nublado';
    if (n === 45 || n === 48) return 'Nevoeiro';
    if (n >= 51 && n <= 57) return 'Garoa';
    if (n >= 61 && n <= 67) return 'Chuva';
    if (n >= 71 && n <= 77) return 'Neve';
    if (n >= 80 && n <= 82) return 'Pancadas de chuva';
    if (n >= 95) return 'Tempestade';
    return 'Tempo variável';
  }

  function formatShortBrDay(isoDate) {
    if (!isoDate || String(isoDate).length < 10) return '—';
    const d = new Date(`${String(isoDate).slice(0, 10)}T12:00:00Z`);
    if (Number.isNaN(d.getTime())) return String(isoDate).slice(5, 10);
    const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    return `${days[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  async function resolveTemplateBranding(orgId) {
    const org = await ctx.get(ctx.db, 'SELECT id, name FROM organizations WHERE id=?', [orgId]);
    const resolved = await ctx.resolveOrganizationBranding(orgId);
    const pub = resolved?.branding && resolved?.organization
      ? ctx.publicOrganizationBranding(resolved.branding, resolved.organization.id)
      : null;
    const logoPath = resolved?.branding && resolved?.organization
      ? ctx.organizationBrandingActivePath(resolved.branding, 'studio', resolved.organization.id)
        || ctx.organizationBrandingActivePath(resolved.branding, 'login', resolved.organization.id)
      : null;
    return {
      organizationName: org?.name || resolved?.organization?.name || 'Sistema',
      primaryColor: safeHex(pub?.studio_primary_color, '#2B6FD6'),
      logoPath: logoPath && ctx.fs.existsSync(logoPath) ? logoPath : null
    };
  }

  function getTemplateCatalog() {
    return {
      categories: CATEGORY_LABELS,
      segments: SEGMENT_LABELS,
      templates: TEMPLATE_CATALOG.map((tpl) => ({
        ...tpl,
        segments: TEMPLATE_SEGMENTS[tpl.key] || ['corporativo']
      }))
    };
  }

  function findTemplateSpec(templateKey) {
    return TEMPLATE_CATALOG.find((item) => item.key === templateKey) || null;
  }

  function sanitizeTemplateFields(spec, rawFields = {}) {
    const out = {};
    for (const field of spec.fields) {
      let val = rawFields?.[field.key];
      if (val === undefined || val === null) val = spec.defaults?.[field.key] ?? '';
      let text = String(val).replace(/\r/g, '').trim();
      if (field.maxLength) text = text.slice(0, field.maxLength);
      if (field.type === 'select' && Array.isArray(field.options) && !field.options.includes(text)) {
        text = field.default || field.options[0];
      }
      if (field.type === 'url' && text) {
        const valid = safeHttpUrl(text);
        if (!valid) throw Object.assign(new Error(`URL inválida no campo "${field.label}". Use http:// ou https://.`), { statusCode: 400, code: 'TEMPLATE_URL_INVALID' });
        text = valid;
      }
      if (field.required && !text) {
        throw Object.assign(new Error(`Preencha o campo obrigatório "${field.label}".`), { statusCode: 400, code: 'TEMPLATE_FIELD_REQUIRED' });
      }
      out[field.key] = text;
    }
    return out;
  }

  async function resolveWeatherDynamicData(fields, existingLive = null, forceRefresh = false) {
    if (!forceRefresh && existingLive?.fetchedAt && Array.isArray(existingLive.days) && existingLive.days.length) {
      return existingLive;
    }
    if (!fields.city || typeof ctx.weatherGeocodeLocations !== 'function' || typeof ctx.weatherForecast !== 'function') {
      return existingLive || null;
    }
    try {
      const matches = await ctx.weatherGeocodeLocations({ city: fields.city });
      const loc = matches?.[0];
      if (!loc) return existingLive || null;
      const fc = await ctx.weatherForecast(loc, 'CELSIUS');
      return {
        city: loc.city || fields.city,
        region: [loc.admin1, loc.country].filter(Boolean).join(' · ') || fields.region,
        days: fc.days || [],
        fetchedAt: fc.fetchedAt || ctx.nowIso(),
        provider: 'Open-Meteo'
      };
    } catch (_) {
      return existingLive || null;
    }
  }

  function resolveFontStack(fontStyle) {
    if (fontStyle === 'editorial') return "Georgia, 'DejaVu Serif', serif";
    if (fontStyle === 'mono') return "'Consolas', 'DejaVu Sans Mono', monospace";
    if (fontStyle === 'rounded') return "'Trebuchet MS', 'DejaVu Sans', sans-serif";
    return "Arial, 'DejaVu Sans', 'Liberation Sans', sans-serif";
  }

  async function renderContentTemplatePng({ spec, orientation, fields, accentColor, backgroundColor, useBranding, brand, imageAssetPath, liveWeather, fontStyle, headerAlign, onSvg, layers, orgId, platformPreview = false }) {
    if (spec.key === 'editable-canvas') {
      return renderCanvas({ sharp: ctx.sharp, layers, width: orientation === '9:16' ? 720 : 1280,
        height: orientation === '9:16' ? 1280 : 720, background: backgroundColor,
        logoPath: brand?.logoPath, logoName: brand?.organizationName, onSvg, resolveImage: async (layer) => {
          if (layer.assetId) return (await resolveTemplateImagePath(orgId, layer.assetId)).filePath;
          if (layer.sourceId) {
            if (!platformPreview && !await canUsePlatformImage(orgId, layer.sourceId)) {
              throw Object.assign(new Error('Imagem compartilhada indisponível para esta empresa.'), { statusCode: 403, code: 'TEMPLATE_IMAGE_FORBIDDEN' });
            }
            const row = await ctx.get(ctx.db, 'SELECT image_png FROM platform_template_images WHERE id=?', [layer.sourceId]);
            return row?.image_png || null;
          }
          return null;
        } });
    }
    const portrait = orientation === '9:16';
    const W = portrait ? 720 : 1280;
    const H = portrait ? 1280 : 720;
    const accent = safeHex(accentColor || (useBranding ? brand?.primaryColor : null), '#2B6FD6');
    const accentFg = contrastText(accent);
    const bg = safeHex(backgroundColor, '#0B1324');
    const font = resolveFontStack(fontStyle);
    const centerHead = headerAlign === 'center';
    const orgLabel = useBranding && brand?.organizationName ? brand.organizationName : '';
    const composites = [];

    let qrBuffer = null;
    const qrUrl = spec.supportsQr ? safeHttpUrl(fields.qrUrl) : '';
    if (qrUrl) {
      qrBuffer = await QRCode.toBuffer(qrUrl, { type: 'png', width: 260, margin: 1, color: { dark: '#0A1324', light: '#FFFFFF' } });
    }

    let photoBuffer = null;
    if (spec.supportsImage && imageAssetPath && ctx.fs.existsSync(imageAssetPath)) {
      photoBuffer = await ctx.fs.promises.readFile(imageAssetPath);
    }

    // Não sobrepõe automaticamente logo da empresa nos templates prontos (evita cobrir relógio/cabeçalho/design).
    const logoBuffer = null;

    let svg = '';
    const overlays = [];

    if (spec.key === 'weather-forecast') {
      const today = liveWeather?.days?.[0];
      const nextDays = (liveWeather?.days || []).slice(1, 4);
      const city = liveWeather?.city || fields.city || 'São Paulo';
      const region = liveWeather?.region || fields.region || '';
      const heroTemp = today ? `${Math.round(today.max)}°C` : (fields.temperature || '26°C');
      const cond = today ? weatherCodeLabel(today.code) : (fields.condition || 'Tempo estável');
      const minMax = today ? `Mín ${Math.round(today.min)}° · Máx ${Math.round(today.max)}°` : (fields.minMax || '');
      const updatedNote = liveWeather?.fetchedAt
        ? `Atualizado via Open-Meteo · ${new Date(liveWeather.fetchedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
        : (fields.note || 'Dados manuais (fallback offline)');

      const cardsMarkup = (nextDays.length ? nextDays : [
        { date: '', code: 1, min: 18, max: 27, label: 'Amanhã' },
        { date: '', code: 2, min: 17, max: 26, label: '+2 dias' },
        { date: '', code: 61, min: 16, max: 23, label: '+3 dias' }
      ]).map((day, idx) => {
        const label = day.label || formatShortBrDay(day.date);
        if (portrait) {
          const y = 700 + idx * 142;
          return `<rect x="44" y="${y}" width="${W - 88}" height="122" rx="18" fill="#FFFFFF" fill-opacity="0.10" stroke="#FFFFFF" stroke-opacity="0.18"/>
            <text x="74" y="${y + 52}" fill="#E2EEFF" font-family="${font}" font-size="26" font-weight="700">${xmlEscape(label)}</text>
            <text x="74" y="${y + 92}" fill="#A7C4E8" font-family="${font}" font-size="20">${xmlEscape(weatherCodeLabel(day.code))}</text>
            <text x="${W - 74}" y="${y + 72}" text-anchor="end" fill="#FFFFFF" font-family="${font}" font-size="34" font-weight="800">${Math.round(day.max)}° / ${Math.round(day.min)}°</text>`;
        }
        const cardW = 368;
        const x = 64 + idx * (cardW + 24);
        return `<rect x="${x}" y="472" width="${cardW}" height="164" rx="18" fill="#FFFFFF" fill-opacity="0.10" stroke="#FFFFFF" stroke-opacity="0.18"/>
          <text x="${x + 26}" y="518" fill="#A7C4E8" font-family="${font}" font-size="22" font-weight="700">${xmlEscape(label)}</text>
          <text x="${x + 26}" y="578" fill="#FFFFFF" font-family="${font}" font-size="40" font-weight="800">${Math.round(day.max)}° <tspan font-size="26" fill="#CBD5E1">/ ${Math.round(day.min)}°</tspan></text>
          <text x="${x + 26}" y="614" fill="#E2EEFF" font-family="${font}" font-size="19">${xmlEscape(weatherCodeLabel(day.code))}</text>`;
      }).join('');

      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <defs><linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0B2447"/><stop offset="55%" stop-color="#143D73"/><stop offset="100%" stop-color="${accent}"/></linearGradient></defs>
        <rect width="${W}" height="${H}" fill="url(#sky)"/>
        <circle cx="${portrait ? 590 : 1080}" cy="${portrait ? 180 : 160}" r="${portrait ? 120 : 150}" fill="#FACC15" fill-opacity="0.22"/>
        <circle cx="${portrait ? 590 : 1080}" cy="${portrait ? 180 : 160}" r="${portrait ? 68 : 84}" fill="#FDE047"/>
        <rect x="${portrait ? 44 : 64}" y="44" width="230" height="38" rx="19" fill="#FFFFFF" fill-opacity="0.16"/>
        <text x="${portrait ? 64 : 84}" y="69" fill="#FFFFFF" font-family="${font}" font-size="16" font-weight="800" letter-spacing="1.5">PREVISÃO DO TEMPO</text>
        <text x="${portrait ? 44 : 64}" y="${portrait ? 170 : 165}" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 56 : 64}" font-weight="800">${xmlEscape(city)}</text>
        <text x="${portrait ? 44 : 64}" y="${portrait ? 214 : 208}" fill="#C7DDF8" font-family="${font}" font-size="24">${xmlEscape(region)}</text>
        <text x="${portrait ? 44 : 64}" y="${portrait ? 430 : 370}" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 148 : 136}" font-weight="800">${xmlEscape(heroTemp)}</text>
        <text x="${portrait ? 44 : 470}" y="${portrait ? 500 : 310}" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 34 : 38}" font-weight="700">${xmlEscape(cond)}</text>
        <text x="${portrait ? 44 : 470}" y="${portrait ? 548 : 362}" fill="#CBE0FA" font-family="${font}" font-size="26" font-weight="600">${xmlEscape(minMax)}</text>
        ${cardsMarkup}
        <text x="${portrait ? 44 : 64}" y="${H - 34}" fill="#CBD5E1" font-family="${font}" font-size="17">${xmlEscape(updatedNote)}${orgLabel ? ` · ${xmlEscape(orgLabel)}` : ''}</text>
      </svg>`;
    } else if (spec.key === 'curiosity-fact') {
      if (photoBuffer) {
        composites.push({ input: await ctx.sharp(photoBuffer).resize(W, H, { fit: 'cover' }).toBuffer(), left: 0, top: 0 });
      }
      const headLines = wrapLines(fields.headline, portrait ? 24 : 36, 4);
      const detailLines = wrapLines(fields.detail, portrait ? 34 : 58, 3);
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}" fill-opacity="${photoBuffer ? '0.74' : '1'}"/>
        <rect x="0" y="0" width="${W}" height="14" fill="${accent}"/>
        <rect x="${portrait ? 48 : 76}" y="${portrait ? 84 : 74}" width="${Math.min(W - 96, Math.max(210, fields.topic.length * 15 + 48))}" height="46" rx="23" fill="${accent}"/>
        <text x="${portrait ? 74 : 102}" y="${portrait ? 114 : 104}" fill="${accentFg}" font-family="${font}" font-size="20" font-weight="800" letter-spacing="1.2">${xmlEscape(fields.topic.toUpperCase())}</text>
        <text x="${portrait ? 42 : 70}" y="${portrait ? 290 : 250}" fill="${accent}" fill-opacity="0.34" font-family="Georgia, serif" font-size="180" font-weight="700">“</text>
        ${renderTextLines(headLines, portrait ? 48 : 76, portrait ? 340 : 282, portrait ? 60 : 62, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 46 : 50}" font-weight="800"`)}
        ${renderTextLines(detailLines, portrait ? 48 : 76, portrait ? 660 : 540, 38, `fill="#D8E4F2" font-family="${font}" font-size="26"`)}
        <line x1="${portrait ? 48 : 76}" y1="${H - 88}" x2="${W - (portrait ? 48 : 76)}" y2="${H - 88}" stroke="#FFFFFF" stroke-opacity="0.22"/>
        <text x="${portrait ? 48 : 76}" y="${H - 46}" fill="#A7BCD6" font-family="${font}" font-size="20" font-weight="600">${xmlEscape(fields.source || orgLabel || 'Sistema')}</text>
      </svg>`;
    } else if (spec.key === 'event-agenda') {
      const items = String(fields.itemsText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6).map((line) => {
        const parts = line.split('|').map((p) => p.trim());
        return { time: parts[0] || '—', activity: parts[1] || parts[0] || '', place: parts[2] || '' };
      });
      const listRight = qrBuffer && !portrait ? W - 260 : W - 56;
      const startY = portrait ? 236 : 186;
      const rowH = portrait ? 132 : 78;
      const rowsMarkup = items.map((item, i) => {
        const y = startY + i * (rowH + 10);
        const hi = i === 0;
        return `<rect x="${portrait ? 40 : 56}" y="${y}" width="${listRight - (portrait ? 40 : 56)}" height="${rowH}" rx="14" fill="${hi ? accent : '#FFFFFF'}" fill-opacity="${hi ? '0.24' : '0.07'}" stroke="${hi ? accent : '#FFFFFF'}" stroke-opacity="${hi ? '0.9' : '0.14'}"/>
          <rect x="${portrait ? 56 : 72}" y="${y + 16}" width="118" height="${rowH - 32}" rx="10" fill="${accent}"/>
          <text x="${portrait ? 115 : 131}" y="${y + Math.round(rowH / 2) + 10}" text-anchor="middle" fill="${accentFg}" font-family="${font}" font-size="26" font-weight="800">${xmlEscape(item.time.slice(0, 8))}</text>
          <text x="${portrait ? 194 : 214}" y="${y + (portrait ? 54 : 38)}" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 26 : 24}" font-weight="700">${xmlEscape(item.activity.slice(0, portrait ? 28 : 48))}</text>
          <text x="${portrait ? 194 : 214}" y="${y + (portrait ? 92 : 64)}" fill="#BDD0E6" font-family="${font}" font-size="19">${xmlEscape(item.place.slice(0, 44))}</text>`;
      }).join('');
      const qrBox = qrBuffer ? (portrait
        ? { x: W - 196, y: H - 208, size: 148 }
        : { x: W - 228, y: 210, size: 164 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="${portrait ? 190 : 148}" fill="${accent}"/>
        <text x="${portrait ? 40 : 56}" y="${portrait ? 84 : 68}" fill="${accentFg}" font-family="${font}" font-size="${portrait ? 44 : 46}" font-weight="800">${xmlEscape(fields.title)}</text>
        <text x="${portrait ? 40 : 56}" y="${portrait ? 132 : 112}" fill="${accentFg}" fill-opacity="0.88" font-family="${font}" font-size="24" font-weight="600">${xmlEscape(fields.dateLabel || orgLabel)}</text>
        ${rowsMarkup}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size + 34}" rx="12" fill="#FFFFFF"/><text x="${qrBox.x + qrBox.size / 2}" y="${qrBox.y + qrBox.size + 22}" text-anchor="middle" fill="#0B1324" font-family="${font}" font-size="15" font-weight="800">AGENDA COMPLETA</text>` : ''}
      </svg>`;
    } else if (spec.key === 'commemorative-date') {
      if (photoBuffer) {
        composites.push({ input: await ctx.sharp(photoBuffer).resize(W, H, { fit: 'cover' }).toBuffer(), left: 0, top: 0 });
      }
      const titleLines = wrapLines(fields.title, portrait ? 18 : 28, 2);
      const msgLines = wrapLines(fields.message, portrait ? 30 : 48, 3);
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}" fill-opacity="${photoBuffer ? '0.70' : '1'}"/>
        <rect x="28" y="28" width="${W - 56}" height="${H - 56}" rx="24" fill="none" stroke="${accent}" stroke-width="4" stroke-opacity="0.82"/>
        <rect x="${W / 2 - 96}" y="${portrait ? 140 : 88}" width="192" height="168" rx="22" fill="${accent}"/>
        <text x="${W / 2}" y="${portrait ? 202 : 148}" text-anchor="middle" fill="${accentFg}" font-family="${font}" font-size="28" font-weight="800" letter-spacing="2">${xmlEscape(fields.month.toUpperCase())}</text>
        <text x="${W / 2}" y="${portrait ? 286 : 232}" text-anchor="middle" fill="${accentFg}" font-family="${font}" font-size="82" font-weight="900">${xmlEscape(fields.day)}</text>
        ${renderTextLines(titleLines, W / 2, portrait ? 440 : 352, 68, `text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="56" font-weight="800"`)}
        ${renderTextLines(msgLines, W / 2, portrait ? 620 : 492, 42, `text-anchor="middle" fill="#DCE8F6" font-family="${font}" font-size="28"`)}
        <text x="${W / 2}" y="${H - 68}" text-anchor="middle" fill="#B8CCE4" font-family="${font}" font-size="22" font-weight="700">${xmlEscape(fields.signature || orgLabel)}</text>
      </svg>`;
    } else if (spec.key === 'institutional-notice') {
      const pMap = {
        INFO: { label: 'ℹ INFORMATIVO', color: accent },
        ATENCAO: { label: '▲ ATENÇÃO', color: '#D97706' },
        URGENTE: { label: '● URGENTE', color: '#DC2626' }
      };
      const pr = pMap[fields.priority] || pMap.INFO;
      const prFg = contrastText(pr.color);
      const titleLines = wrapLines(fields.title, portrait ? 22 : 34, 3);
      const bullets = String(fields.body || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4);
      const qrBox = qrBuffer ? (portrait ? { x: W - 208, y: H - 230, size: 156 } : { x: W - 246, y: H - 260, size: 184 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      const bulletMarkup = bullets.map((b, idx) => {
        const lines = wrapLines(b, portrait ? 32 : (qrBox ? 46 : 60), 2);
        const yBase = (portrait ? 480 : 330) + idx * (portrait ? 118 : 82);
        return `<circle cx="${portrait ? 66 : 92}" cy="${yBase - 8}" r="7" fill="${pr.color}"/>` +
          renderTextLines(lines, portrait ? 88 : 114, yBase, 34, `fill="#E6EEF8" font-family="${font}" font-size="26"`);
      }).join('');
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="22" height="${H}" fill="${pr.color}"/>
        <rect x="${portrait ? 54 : 78}" y="54" width="248" height="46" rx="23" fill="${pr.color}"/>
        <text x="${portrait ? 178 : 202}" y="84" text-anchor="middle" fill="${prFg}" font-family="${font}" font-size="20" font-weight="800">${xmlEscape(pr.label)}</text>
        <text x="${portrait ? 54 : 350}" y="${portrait ? 136 : 84}" fill="#B4C7DE" font-family="${font}" font-size="22" font-weight="700">${xmlEscape(fields.department || orgLabel)}</text>
        ${renderTextLines(titleLines, portrait ? 54 : 78, portrait ? 236 : 186, 58, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 46 : 48}" font-weight="800"`)}
        <line x1="${portrait ? 54 : 78}" y1="${portrait ? 420 : 284}" x2="${W - 64}" y2="${portrait ? 420 : 284}" stroke="#FFFFFF" stroke-opacity="0.18"/>
        ${bulletMarkup}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size + 32}" rx="12" fill="#FFFFFF"/><text x="${qrBox.x + qrBox.size / 2}" y="${qrBox.y + qrBox.size + 21}" text-anchor="middle" fill="#0A1324" font-family="${font}" font-size="14" font-weight="800">SAIBA MAIS</text>` : ''}
        <text x="${portrait ? 54 : 78}" y="${H - 36}" fill="#9BB1CC" font-family="${font}" font-size="18">${xmlEscape(orgLabel || 'Comunicado Institucional')}</text>
      </svg>`;
    } else if (spec.key === 'welcome-message') {
      if (photoBuffer) {
        composites.push({ input: await ctx.sharp(photoBuffer).resize(W, H, { fit: 'cover' }).toBuffer(), left: 0, top: 0 });
      }
      const guestLines = wrapLines(fields.guestName, portrait ? 18 : 28, 2);
      const subLines = wrapLines(fields.subtitle, portrait ? 30 : 48, 3);
      const qrBox = qrBuffer ? { x: W / 2 - 74, y: H - 240, size: 148 } : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(132, 132).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <defs><linearGradient id="wel" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg}" stop-opacity="${photoBuffer ? '0.82' : '1'}"/><stop offset="100%" stop-color="${accent}" stop-opacity="${photoBuffer ? '0.68' : '0.85'}"/></linearGradient></defs>
        <rect width="${W}" height="${H}" fill="url(#wel)"/>
        <rect x="${W / 2 - 170}" y="${portrait ? 180 : 120}" width="340" height="46" rx="23" fill="#FFFFFF" fill-opacity="0.16"/>
        <text x="${W / 2}" y="${portrait ? 210 : 150}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="20" font-weight="800" letter-spacing="2.4">${xmlEscape((fields.eyebrow || 'SEJA BEM-VINDO').toUpperCase())}</text>
        ${renderTextLines(guestLines, W / 2, portrait ? 340 : 272, 74, `text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="62" font-weight="900"`)}
        <rect x="${W / 2 - 70}" y="${portrait ? 495 : 395}" width="140" height="6" rx="3" fill="#FFFFFF" fill-opacity="0.72"/>
        ${renderTextLines(subLines, W / 2, portrait ? 560 : 458, 40, `text-anchor="middle" fill="#EAF2FD" font-family="${font}" font-size="28"`)}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="12" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'birthday-celebration') {
      const people = String(fields.peopleText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6).map((line) => {
        const parts = line.split('|').map((p) => p.trim());
        return { name: parts[0] || '', dept: parts[1] || '', day: parts[2] || '' };
      });
      const cols = portrait ? 1 : 2;
      const cards = people.map((p, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cardW = portrait ? W - 88 : 566;
        const cardH = portrait ? 116 : 114;
        const x = portrait ? 44 : 60 + col * (cardW + 28);
        const y = (portrait ? 260 : 210) + row * (cardH + 18);
        return `<rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="16" fill="#FFFFFF" fill-opacity="0.10" stroke="${accent}" stroke-opacity="0.55"/>
          <circle cx="${x + 54}" cy="${y + cardH / 2}" r="32" fill="${accent}"/>
          <text x="${x + 54}" y="${y + cardH / 2 + 10}" text-anchor="middle" fill="${accentFg}" font-family="${font}" font-size="24" font-weight="800">${xmlEscape((p.day || '★').slice(0, 5))}</text>
          <text x="${x + 106}" y="${y + 48}" fill="#FFFFFF" font-family="${font}" font-size="28" font-weight="800">${xmlEscape(p.name.slice(0, 28))}</text>
          <text x="${x + 106}" y="${y + 84}" fill="#C7DAF0" font-family="${font}" font-size="21">${xmlEscape(p.dept.slice(0, 32))}</text>`;
      }).join('');
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <circle cx="${W - 90}" cy="90" r="64" fill="#FACC15" fill-opacity="0.20"/>
        <circle cx="90" cy="${H - 90}" r="82" fill="${accent}" fill-opacity="0.22"/>
        <circle cx="${W - 180}" cy="130" r="14" fill="#F472B6"/>
        <circle cx="${W - 120}" cy="160" r="10" fill="#34D399"/>
        <text x="${portrait ? 44 : 60}" y="96" fill="${accent}" font-family="${font}" font-size="22" font-weight="800" letter-spacing="2">${xmlEscape((fields.period || 'PARABÉNS').toUpperCase())}</text>
        <text x="${portrait ? 44 : 60}" y="160" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 48 : 54}" font-weight="900">${xmlEscape(fields.title)}</text>
        ${cards}
        <text x="${W / 2}" y="${H - 42}" text-anchor="middle" fill="#FDE68A" font-family="${font}" font-size="24" font-weight="700">${xmlEscape(fields.footerMessage)}</text>
      </svg>`;
    } else if (spec.key === 'corporate-kpi') {
      const kpis = [
        { label: fields.kpi1Label, value: fields.kpi1Value, delta: fields.kpi1Delta },
        { label: fields.kpi2Label, value: fields.kpi2Value, delta: fields.kpi2Delta },
        { label: fields.kpi3Label, value: fields.kpi3Value, delta: fields.kpi3Delta }
      ];
      const cards = kpis.map((k, idx) => {
        if (portrait) {
          const y = 240 + idx * 290;
          return `<rect x="44" y="${y}" width="${W - 88}" height="258" rx="20" fill="#FFFFFF" fill-opacity="0.08" stroke="${accent}" stroke-width="2"/>
            <rect x="44" y="${y}" width="${W - 88}" height="10" rx="5" fill="${accent}"/>
            <text x="80" y="${y + 62}" fill="#BFD4EC" font-family="${font}" font-size="26" font-weight="700">${xmlEscape(k.label)}</text>
            <text x="80" y="${y + 166}" fill="#FFFFFF" font-family="${font}" font-size="78" font-weight="900">${xmlEscape(k.value)}</text>
            <text x="80" y="${y + 220}" fill="#86EFAC" font-family="${font}" font-size="24" font-weight="700">${xmlEscape(k.delta)}</text>`;
        }
        const cardW = 368;
        const x = 60 + idx * (cardW + 28);
        return `<rect x="${x}" y="206" width="${cardW}" height="388" rx="20" fill="#FFFFFF" fill-opacity="0.08" stroke="#FFFFFF" stroke-opacity="0.18"/>
          <rect x="${x}" y="206" width="${cardW}" height="12" rx="6" fill="${accent}"/>
          <text x="${x + 28}" y="274" fill="#BFD4EC" font-family="${font}" font-size="24" font-weight="700">${xmlEscape(k.label)}</text>
          <text x="${x + 28}" y="410" fill="#FFFFFF" font-family="${font}" font-size="74" font-weight="900">${xmlEscape(k.value)}</text>
          <rect x="${x + 28}" y="498" width="${Math.min(cardW - 56, Math.max(140, k.delta.length * 14 + 34))}" height="44" rx="22" fill="${accent}" fill-opacity="0.28"/>
          <text x="${x + 48}" y="527" fill="#E6F2FF" font-family="${font}" font-size="20" font-weight="700">${xmlEscape(k.delta)}</text>`;
      }).join('');
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <text x="${portrait ? 44 : 60}" y="86" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 42 : 48}" font-weight="900">${xmlEscape(fields.title)}</text>
        <text x="${portrait ? 44 : 60}" y="132" fill="#A8C0DC" font-family="${font}" font-size="24" font-weight="600">${xmlEscape(fields.period || orgLabel)}</text>
        ${cards}
        <text x="${portrait ? 44 : 60}" y="${H - 36}" fill="#9BB1CC" font-family="${font}" font-size="18">${xmlEscape(fields.footnote || orgLabel)}</text>
      </svg>`;
    } else if (spec.key === 'promo-offer') {
      if (photoBuffer) {
        const photoBox = portrait
          ? { w: W - 88, h: 460, left: 44, top: 132 }
          : { w: 540, h: H - 120, left: 56, top: 60 };
        composites.push({ input: await ctx.sharp(photoBuffer).resize(photoBox.w, photoBox.h, { fit: 'cover' }).png().toBuffer(), left: photoBox.left, top: photoBox.top });
      }
      const textX = portrait ? 44 : (photoBuffer ? 636 : 76);
      const nameLines = wrapLines(fields.productName, portrait ? 20 : (photoBuffer ? 20 : 30), 2);
      const descLines = wrapLines(fields.description, portrait ? 32 : (photoBuffer ? 30 : 48), 3);
      const qrBox = qrBuffer ? (portrait ? { x: W - 200, y: H - 220, size: 156 } : { x: W - 224, y: H - 230, size: 168 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}" fill-opacity="${photoBuffer ? '0' : '1'}"/>
        ${photoBuffer ? `<rect x="0" y="0" width="${W}" height="${H}" fill="${bg}" fill-opacity="0.12"/>` : `<rect x="0" y="0" width="${W}" height="${H}" fill="${bg}"/>`}
        ${photoBuffer && !portrait ? `<rect x="610" y="0" width="${W - 610}" height="${H}" fill="${bg}"/>` : ''}
        ${photoBuffer && portrait ? `<rect x="0" y="608" width="${W}" height="${H - 608}" fill="${bg}"/><rect x="0" y="0" width="${W}" height="120" fill="${bg}"/>` : ''}
        <rect x="${textX}" y="${portrait ? 48 : 60}" width="${Math.max(200, (fields.badge || 'OFERTA').length * 16 + 44)}" height="52" rx="26" fill="${accent}"/>
        <text x="${textX + 22}" y="${portrait ? 82 : 94}" fill="${accentFg}" font-family="${font}" font-size="22" font-weight="900" letter-spacing="1.2">${xmlEscape((fields.badge || 'OFERTA').toUpperCase())}</text>
        ${renderTextLines(nameLines, textX, portrait ? 682 : 196, 56, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 46 : 48}" font-weight="900"`)}
        ${renderTextLines(descLines, textX, portrait ? 816 : 326, 36, `fill="#CBD5E1" font-family="${font}" font-size="24"`)}
        ${fields.oldPrice ? `<text x="${textX}" y="${portrait ? 968 : 472}" fill="#94A3B8" font-family="${font}" font-size="28" text-decoration="line-through">${xmlEscape(fields.oldPrice)}</text>` : ''}
        <text x="${textX}" y="${portrait ? 1068 : 566}" fill="#FDE047" font-family="${font}" font-size="${portrait ? 86 : 90}" font-weight="900">${xmlEscape(fields.price)}</text>
        <text x="${textX}" y="${H - 42}" fill="#CBD5E1" font-family="${font}" font-size="20">${xmlEscape(fields.validity)}</text>
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size + 28}" rx="12" fill="#FFFFFF"/><text x="${qrBox.x + qrBox.size / 2}" y="${qrBox.y + qrBox.size + 19}" text-anchor="middle" fill="#0B1324" font-family="${font}" font-size="14" font-weight="800">APROVEITE</text>` : ''}
      </svg>`;
      if (photoBuffer) {
        // Put dark base first, then photo, then SVG panel so background behind photo is solid bg
        composites.unshift({ input: await ctx.sharp({ create: { width: W, height: H, channels: 4, background: bg } }).png().toBuffer(), left: 0, top: 0 });
      }
    } else if (spec.key === 'digital-menu') {
      const items = String(fields.itemsText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6).map((line) => {
        const parts = line.split('|').map((p) => p.trim());
        return { name: parts[0] || '', desc: parts[1] || '', price: parts[2] || '' };
      });
      const cols = portrait ? 1 : 2;
      const cards = items.map((item, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cardW = portrait ? W - 80 : 570;
        const cardH = portrait ? 136 : 142;
        const x = portrait ? 40 : 56 + col * (cardW + 28);
        const y = (portrait ? 226 : 186) + row * (cardH + 18);
        return `<rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="16" fill="#FFFFFF" fill-opacity="0.08" stroke="${idx === 0 ? accent : '#FFFFFF'}" stroke-opacity="${idx === 0 ? '0.9' : '0.16'}"/>
          <text x="${x + 24}" y="${y + 46}" fill="#FFFFFF" font-family="${font}" font-size="27" font-weight="800">${xmlEscape(item.name.slice(0, 26))}</text>
          <text x="${x + cardW - 24}" y="${y + 48}" text-anchor="end" fill="#FDE047" font-family="${font}" font-size="30" font-weight="900">${xmlEscape(item.price.slice(0, 14))}</text>
          <text x="${x + 24}" y="${y + 92}" fill="#C7D7EB" font-family="${font}" font-size="20">${xmlEscape(item.desc.slice(0, 48))}</text>`;
      }).join('');
      const qrBox = qrBuffer ? { x: W - 156, y: 24, size: 112 } : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(98, 98).png().toBuffer(), left: qrBox.x + 7, top: qrBox.y + 7 });
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="${portrait ? 186 : 152}" fill="${accent}"/>
        <text x="${portrait ? 40 : 56}" y="${portrait ? 82 : 70}" fill="${accentFg}" font-family="${font}" font-size="${portrait ? 44 : 48}" font-weight="900">${xmlEscape(fields.title)}</text>
        <text x="${portrait ? 40 : 56}" y="${portrait ? 130 : 114}" fill="${accentFg}" fill-opacity="0.88" font-family="${font}" font-size="23">${xmlEscape(fields.subtitle || orgLabel)}</text>
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="10" fill="#FFFFFF"/>` : ''}
        ${cards}
      </svg>`;
    } else if (spec.key === 'qr-cta-contact') {
      const headLines = wrapLines(fields.headline, portrait ? 20 : 24, 3);
      const subLines = wrapLines(fields.subheadline, portrait ? 32 : 36, 4);
      const qrSize = portrait ? 360 : 390;
      const qrX = portrait ? Math.round((W - qrSize) / 2) : W - qrSize - 80;
      const qrY = portrait ? 680 : 138;
      if (qrBuffer) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrSize - 32, qrSize - 32).png().toBuffer(), left: qrX + 16, top: qrY + 16 });
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="14" fill="${accent}"/>
        ${renderTextLines(headLines, portrait ? 48 : 72, portrait ? 136 : 168, 62, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 48 : 52}" font-weight="900"`)}
        ${renderTextLines(subLines, portrait ? 48 : 72, portrait ? 340 : 374, 38, `fill="#D1DFEE" font-family="${font}" font-size="26"`)}
        ${fields.phone ? `<text x="${portrait ? 48 : 72}" y="${portrait ? 548 : 570}" fill="#86EFAC" font-family="${font}" font-size="30" font-weight="800">☎ ${xmlEscape(fields.phone)}</text>` : ''}
        ${fields.website ? `<text x="${portrait ? 48 : 72}" y="${portrait ? 598 : 618}" fill="#93C5FD" font-family="${font}" font-size="25" font-weight="700">${xmlEscape(fields.website)}</text>` : ''}
        <rect x="${qrX}" y="${qrY}" width="${qrSize}" height="${qrSize + 64}" rx="24" fill="#FFFFFF"/>
        <rect x="${qrX + 16}" y="${qrY + qrSize + 4}" width="${qrSize - 32}" height="46" rx="12" fill="${accent}"/>
        <text x="${qrX + qrSize / 2}" y="${qrY + qrSize + 35}" text-anchor="middle" fill="${accentFg}" font-family="${font}" font-size="22" font-weight="900">${xmlEscape((fields.qrCaption || 'APONTE A CÂMERA').toUpperCase())}</text>
      </svg>`;
    } else if (spec.key === 'social-instagram-card') {
      const photoBox = portrait ? { w: W - 96, h: 480, left: 48, top: 184 } : { w: 520, h: 520, left: 64, top: 100 };
      if (photoBuffer) {
        composites.push({ input: await ctx.sharp({ create: { width: W, height: H, channels: 4, background: bg } }).png().toBuffer(), left: 0, top: 0 });
        composites.push({ input: await ctx.sharp(photoBuffer).resize(photoBox.w, photoBox.h, { fit: 'cover' }).png().toBuffer(), left: photoBox.left, top: photoBox.top });
      }
      const textX = portrait ? 48 : 636;
      const headLines = wrapLines(fields.headline, portrait ? 22 : 22, 3);
      const capLines = wrapLines(fields.caption, portrait ? 32 : 32, 4);
      const qrBox = qrBuffer ? (portrait ? { x: W - 208, y: H - 228, size: 160 } : { x: W - 232, y: H - 236, size: 172 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <defs><linearGradient id="igGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#E1306C"/><stop offset="50%" stop-color="#833AB4"/><stop offset="100%" stop-color="#F77737"/></linearGradient></defs>
        ${photoBuffer ? '' : `<rect width="${W}" height="${H}" fill="${bg}"/>`}
        <rect x="0" y="0" width="${W}" height="10" fill="url(#igGrad)"/>
        ${photoBuffer ? `<rect x="${photoBox.left}" y="${photoBox.top}" width="${photoBox.w}" height="${photoBox.h}" fill="none" stroke="url(#igGrad)" stroke-width="5"/>` : `<rect x="${photoBox.left}" y="${photoBox.top}" width="${photoBox.w}" height="${photoBox.h}" rx="20" fill="url(#igGrad)" fill-opacity="0.22" stroke="url(#igGrad)" stroke-width="3"/><text x="${photoBox.left + photoBox.w / 2}" y="${photoBox.top + photoBox.h / 2}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="34" font-weight="800">${xmlEscape(fields.handle)}</text>`}
        <rect x="${textX}" y="${portrait ? 66 : 100}" width="${Math.min(520, Math.max(200, fields.handle.length * 16 + 44))}" height="52" rx="26" fill="url(#igGrad)"/>
        <text x="${textX + 22}" y="${portrait ? 100 : 134}" fill="#FFFFFF" font-family="${font}" font-size="24" font-weight="800">${xmlEscape(fields.handle)}</text>
        ${renderTextLines(headLines, textX, portrait ? 736 : 226, 52, `fill="#FFFFFF" font-family="${font}" font-size="40" font-weight="900"`)}
        ${renderTextLines(capLines, textX, portrait ? 904 : 396, 36, `fill="#D1DFEE" font-family="${font}" font-size="24"`)}
        <text x="${textX}" y="${H - 56}" fill="#FBCFE8" font-family="${font}" font-size="22" font-weight="700">${xmlEscape(fields.cta || 'TEMPLATE MANUAL')}</text>
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="12" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'quick-news-bulletin') {
      const photoBox = portrait ? { w: W - 96, h: 360, left: 48, top: 152 } : { w: 460, h: 480, left: W - 516, top: 136 };
      if (photoBuffer) {
        composites.push({ input: await ctx.sharp({ create: { width: W, height: H, channels: 4, background: bg } }).png().toBuffer(), left: 0, top: 0 });
        composites.push({ input: await ctx.sharp(photoBuffer).resize(photoBox.w, photoBox.h, { fit: 'cover' }).png().toBuffer(), left: photoBox.left, top: photoBox.top });
      }
      const headLines = wrapLines(fields.headline, portrait ? 22 : (photoBuffer ? 22 : 34), 4);
      const sumLines = wrapLines(fields.summary, portrait ? 34 : (photoBuffer ? 36 : 56), 4);
      const qrBox = qrBuffer ? (portrait ? { x: W - 208, y: H - 220, size: 160 } : { x: 64, y: H - 196, size: 140 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      const textX = portrait ? 48 : 64;
      const headY = portrait ? (photoBuffer ? 580 : 240) : 210;
      const sumY = headY + headLines.length * 56 + 26;
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        ${photoBuffer ? '' : `<rect width="${W}" height="${H}" fill="${bg}"/>`}
        <rect x="0" y="0" width="${W}" height="14" fill="${accent}"/>
        <rect x="${textX}" y="66" width="${Math.min(480, Math.max(200, fields.section.length * 14 + 44))}" height="46" rx="8" fill="${accent}"/>
        <text x="${textX + 20}" y="96" fill="${accentFg}" font-family="${font}" font-size="20" font-weight="900">${xmlEscape(fields.section.toUpperCase())}</text>
        ${renderTextLines(headLines, textX, headY, 56, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 42 : 46}" font-weight="900"`)}
        ${renderTextLines(sumLines, textX, sumY, 38, `fill="#D1DFEE" font-family="${font}" font-size="25"`)}
        <rect x="0" y="${H - 76}" width="${W}" height="76" fill="#050A14" fill-opacity="0.82"/>
        <text x="${qrBox && !portrait ? qrBox.x + qrBox.size + 24 : textX}" y="${H - 30}" fill="#93C5FD" font-family="${font}" font-size="22" font-weight="700">${xmlEscape(fields.source || brand?.organizationName || 'Boletim Editorial')}</text>
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="12" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'health-clinic-tip') {
      const clinicAccent = accentColor ? accent : '#0D9488';
      const clinicFg = contrastText(clinicAccent);
      const titleLines = wrapLines(fields.title, portrait ? 24 : 36, 2);
      const tips = String(fields.tipsText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4);
      const qrBox = qrBuffer ? (portrait ? { x: W - 208, y: H - 228, size: 160 } : { x: W - 228, y: H - 228, size: 164 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      const cardsY = portrait ? 340 : 258;
      const cardH = portrait ? 150 : 88;
      const cardGap = 16;
      const cardW = portrait ? W - 96 : (qrBox ? W - 320 : W - 128);
      const tipCards = tips.map((tip, idx) => {
        const cy = cardsY + idx * (cardH + cardGap);
        const lines = wrapLines(tip, portrait ? 32 : 58, 2);
        return `<rect x="${portrait ? 48 : 64}" y="${cy}" width="${cardW}" height="${cardH}" rx="16" fill="#FFFFFF" fill-opacity="0.08" stroke="${clinicAccent}" stroke-opacity="0.55" stroke-width="2"/>
          <circle cx="${(portrait ? 48 : 64) + 40}" cy="${cy + cardH / 2}" r="22" fill="${clinicAccent}"/>
          <text x="${(portrait ? 48 : 64) + 40}" y="${cy + cardH / 2 + 8}" text-anchor="middle" fill="${clinicFg}" font-family="${font}" font-size="22" font-weight="900">${idx + 1}</text>
          ${renderTextLines(lines, (portrait ? 48 : 64) + 82, cy + (lines.length > 1 ? 40 : cardH / 2 + 8), 32, `fill="#F8FAFC" font-family="${font}" font-size="24" font-weight="600"`)}`;
      }).join('');
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="16" fill="${clinicAccent}"/>
        <rect x="${portrait ? 48 : 64}" y="58" width="${Math.min(480, Math.max(220, fields.badge.length * 14 + 48))}" height="46" rx="23" fill="${clinicAccent}"/>
        <text x="${(portrait ? 48 : 64) + 24}" y="89" fill="${clinicFg}" font-family="${font}" font-size="20" font-weight="900">+ ${xmlEscape(fields.badge.toUpperCase())}</text>
        ${renderTextLines(titleLines, portrait ? 48 : 64, 168, 52, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 40 : 44}" font-weight="900"`)}
        ${tipCards}
        <text x="${portrait ? 48 : 64}" y="${H - 42}" fill="#99F6E4" font-family="${font}" font-size="22" font-weight="700">${xmlEscape(fields.footerNote || '')}</text>
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="14" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'education-academic-notice') {
      const titleLines = wrapLines(fields.title, portrait ? 24 : 34, 2);
      const rows = String(fields.itemsText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 5).map((line) => {
        const [col1, col2] = line.split('|').map((s) => s.trim());
        return { slot: col1 || 'Aviso', desc: col2 || col1 || '' };
      });
      const qrBox = qrBuffer ? (portrait ? { x: W - 208, y: H - 228, size: 160 } : { x: W - 224, y: H - 224, size: 160 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      const listY = portrait ? 372 : 254;
      const rowH = portrait ? 124 : 78;
      const rowW = portrait ? W - 96 : (qrBox ? W - 310 : W - 128);
      const listSvg = rows.map((r, idx) => {
        const ry = listY + idx * (rowH + 14);
        return `<rect x="${portrait ? 48 : 64}" y="${ry}" width="${rowW}" height="${rowH}" rx="12" fill="#FFFFFF" fill-opacity="0.07"/>
          <rect x="${portrait ? 48 : 64}" y="${ry}" width="10" height="${rowH}" rx="5" fill="${accent}"/>
          <text x="${(portrait ? 48 : 64) + 28}" y="${ry + 34}" fill="#93C5FD" font-family="${font}" font-size="20" font-weight="800">${xmlEscape(r.slot)}</text>
          <text x="${(portrait ? 48 : 64) + 28}" y="${ry + (portrait ? 74 : 62)}" fill="#FFFFFF" font-family="${font}" font-size="24" font-weight="700">${xmlEscape(r.desc.slice(0, portrait ? 38 : 64))}</text>`;
      }).join('');
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="14" fill="${accent}"/>
        <text x="${portrait ? 48 : 64}" y="86" fill="#93C5FD" font-family="${font}" font-size="22" font-weight="800">${xmlEscape(fields.term.toUpperCase())}</text>
        ${renderTextLines(titleLines, portrait ? 48 : 64, 150, 52, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 40 : 46}" font-weight="900"`)}
        ${fields.deadline ? `<rect x="${portrait ? 48 : 64}" y="${portrait ? 276 : 190}" width="${Math.min(460, Math.max(200, fields.deadline.length * 14 + 44))}" height="42" rx="10" fill="#F59E0B"/><text x="${(portrait ? 48 : 64) + 22}" y="${portrait ? 304 : 218}" fill="#0B1324" font-family="${font}" font-size="19" font-weight="900">${xmlEscape(fields.deadline.toUpperCase())}</text>` : ''}
        ${listSvg}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="12" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'sports-scoreboard') {
      const boxW = portrait ? W - 96 : 470;
      const boxH = portrait ? 270 : 300;
      const homeX = portrait ? 48 : 76;
      const homeY = portrait ? 240 : 200;
      const awayX = portrait ? 48 : W - boxW - 76;
      const awayY = portrait ? 590 : 200;
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="16" fill="${accent}"/>
        <rect x="${portrait ? 48 : 76}" y="58" width="${W - (portrait ? 96 : 152)}" height="60" rx="14" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-width="2"/>
        <text x="${W / 2}" y="97" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="24" font-weight="900">${xmlEscape(fields.league.toUpperCase())}</text>
        <rect x="${homeX}" y="${homeY}" width="${boxW}" height="${boxH}" rx="22" fill="#FFFFFF" fill-opacity="0.08" stroke="${accent}" stroke-width="3"/>
        <text x="${homeX + boxW / 2}" y="${homeY + 72}" text-anchor="middle" fill="#CBD5E1" font-family="${font}" font-size="28" font-weight="800">${xmlEscape(fields.homeTeam.toUpperCase())}</text>
        <text x="${homeX + boxW / 2}" y="${homeY + 215}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="132" font-weight="900">${xmlEscape(fields.homeScore)}</text>
        <circle cx="${W / 2}" cy="${portrait ? 550 : 350}" r="42" fill="${accent}"/>
        <text x="${W / 2}" y="${portrait ? 562 : 362}" text-anchor="middle" fill="${accentFg}" font-family="${font}" font-size="32" font-weight="900">VS</text>
        <rect x="${awayX}" y="${awayY}" width="${boxW}" height="${boxH}" rx="22" fill="#FFFFFF" fill-opacity="0.08" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="3"/>
        <text x="${awayX + boxW / 2}" y="${awayY + 72}" text-anchor="middle" fill="#CBD5E1" font-family="${font}" font-size="28" font-weight="800">${xmlEscape(fields.awayTeam.toUpperCase())}</text>
        <text x="${awayX + boxW / 2}" y="${awayY + 215}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="132" font-weight="900">${xmlEscape(fields.awayScore)}</text>
        <text x="${W / 2}" y="${portrait ? 945 : 572}" text-anchor="middle" fill="#FDE047" font-family="${font}" font-size="26" font-weight="900">${xmlEscape((fields.statusLabel || '').toUpperCase())}</text>
        ${fields.nextMatch ? `<rect x="${portrait ? 48 : 76}" y="${H - 110}" width="${W - (portrait ? 96 : 152)}" height="64" rx="14" fill="#050A14" fill-opacity="0.82"/><text x="${W / 2}" y="${H - 70}" text-anchor="middle" fill="#E2E8F0" font-family="${font}" font-size="22" font-weight="700">${xmlEscape(fields.nextMatch)}</text>` : ''}
      </svg>`;
    } else if (spec.key === 'product-catalog-grid') {
      const items = String(fields.itemsText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4).map((l) => {
        const [name, desc, price] = l.split('|').map((s) => s.trim());
        return { name: name || 'Produto', desc: desc || '', price: price || '' };
      });
      const qrBox = qrBuffer ? (portrait ? { x: W - 196, y: H - 208, size: 148 } : { x: W - 208, y: 42, size: 144 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      const cols = portrait ? 1 : 2;
      const startY = portrait ? 210 : 210;
      const padX = portrait ? 48 : 64;
      const gap = 22;
      const cardW = cols === 2 ? Math.floor((W - padX * 2 - gap) / 2) : W - padX * 2;
      const cardH = portrait ? 190 : 210;
      const cardsSvg = items.map((it, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = padX + col * (cardW + gap);
        const cy = startY + row * (cardH + gap);
        return `<rect x="${cx}" y="${cy}" width="${cardW}" height="${cardH}" rx="18" fill="#FFFFFF" fill-opacity="0.08" stroke="${accent}" stroke-opacity="0.55" stroke-width="2"/>
          <text x="${cx + 26}" y="${cy + 56}" fill="#FFFFFF" font-family="${font}" font-size="28" font-weight="900">${xmlEscape(it.name.slice(0, 34))}</text>
          <text x="${cx + 26}" y="${cy + 98}" fill="#CBD5E1" font-family="${font}" font-size="21">${xmlEscape(it.desc.slice(0, 44))}</text>
          ${it.price ? `<rect x="${cx + 26}" y="${cy + cardH - 68}" width="210" height="46" rx="10" fill="${accent}"/><text x="${cx + 131}" y="${cy + cardH - 37}" text-anchor="middle" fill="${accentFg}" font-family="${font}" font-size="25" font-weight="900">${xmlEscape(it.price)}</text>` : ''}`;
      }).join('');
      const hx = centerHead ? W / 2 : padX;
      const hAnchor = centerHead ? 'text-anchor="middle"' : '';
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="14" fill="${accent}"/>
        <text x="${hx}" y="94" ${hAnchor} fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 44 : 50}" font-weight="900">${xmlEscape(fields.title)}</text>
        <text x="${hx}" y="146" ${hAnchor} fill="#93C5FD" font-family="${font}" font-size="24" font-weight="600">${xmlEscape(fields.subtitle || orgLabel)}</text>
        ${cardsSvg}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="12" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'queue-welcome-service') {
      const rows = String(fields.servicesText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4).map((l) => {
        const [pref, name, desks] = l.split('|').map((s) => s.trim());
        return { pref: (pref || 'A').slice(0, 3), name: name || 'Atendimento', desks: desks || '' };
      });
      const qrBox = qrBuffer ? (portrait ? { x: W - 204, y: H - 220, size: 156 } : { x: W - 228, y: H - 228, size: 164 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      const padX = portrait ? 48 : 64;
      const rowW = portrait ? W - 96 : (qrBox ? W - 320 : W - 128);
      const rowH = portrait ? 148 : 96;
      const listY = portrait ? 340 : 256;
      const rowsSvg = rows.map((r, idx) => {
        const ry = listY + idx * (rowH + 18);
        return `<rect x="${padX}" y="${ry}" width="${rowW}" height="${rowH}" rx="16" fill="#FFFFFF" fill-opacity="0.08" stroke="${accent}" stroke-width="2"/>
          <rect x="${padX + 18}" y="${ry + 16}" width="84" height="${rowH - 32}" rx="12" fill="${accent}"/>
          <text x="${padX + 60}" y="${ry + rowH / 2 + 11}" text-anchor="middle" fill="${accentFg}" font-family="${font}" font-size="34" font-weight="900">${xmlEscape(r.pref)}</text>
          <text x="${padX + 124}" y="${ry + (portrait ? 60 : 44)}" fill="#FFFFFF" font-family="${font}" font-size="28" font-weight="800">${xmlEscape(r.name.slice(0, 42))}</text>
          <text x="${padX + 124}" y="${ry + (portrait ? 102 : 76)}" fill="#93C5FD" font-family="${font}" font-size="22" font-weight="600">${xmlEscape(r.desks.slice(0, 48))}</text>`;
      }).join('');
      const hx = centerHead ? W / 2 : padX;
      const hAnchor = centerHead ? 'text-anchor="middle"' : '';
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="16" fill="${accent}"/>
        <text x="${hx}" y="96" ${hAnchor} fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 40 : 48}" font-weight="900">${xmlEscape(fields.unitTitle)}</text>
        ${renderTextLines(wrapLines(fields.instruction, portrait ? 34 : 62, 2), hx, 152, 36, `${hAnchor} fill="#CBD5E1" font-family="${font}" font-size="25" font-weight="600"`)}
        ${rowsSvg}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="14" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'service-price-table') {
      const rows = String(fields.rowsText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6).map((l) => {
        const [name, dur, val] = l.split('|').map((s) => s.trim());
        return { name: name || 'Serviço', dur: dur || '', val: val || '' };
      });
      const qrBox = qrBuffer ? (portrait ? { x: W - 196, y: H - 208, size: 148 } : { x: W - 216, y: H - 216, size: 152 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      const padX = portrait ? 48 : 64;
      const tableW = portrait ? W - 96 : (qrBox ? W - 300 : W - 128);
      const rowH = portrait ? 116 : 68;
      const startY = portrait ? 240 : 210;
      const rowsSvg = rows.map((r, idx) => {
        const ry = startY + idx * (rowH + 12);
        return `<rect x="${padX}" y="${ry}" width="${tableW}" height="${rowH}" rx="12" fill="#FFFFFF" fill-opacity="${idx % 2 === 0 ? '0.09' : '0.05'}"/>
          <text x="${padX + 24}" y="${ry + (portrait ? 48 : 42)}" fill="#FFFFFF" font-family="${font}" font-size="25" font-weight="800">${xmlEscape(r.name.slice(0, 36))}</text>
          <text x="${padX + (portrait ? 24 : Math.round(tableW * 0.56))}" y="${ry + (portrait ? 88 : 42)}" fill="#93C5FD" font-family="${font}" font-size="22">${xmlEscape(r.dur.slice(0, 24))}</text>
          <text x="${padX + tableW - 24}" y="${ry + (portrait ? 66 : 42)}" text-anchor="end" fill="#86EFAC" font-family="${font}" font-size="27" font-weight="900">${xmlEscape(r.val.slice(0, 20))}</text>`;
      }).join('');
      const hx = centerHead ? W / 2 : padX;
      const hAnchor = centerHead ? 'text-anchor="middle"' : '';
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="14" fill="${accent}"/>
        <text x="${hx}" y="94" ${hAnchor} fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 42 : 48}" font-weight="900">${xmlEscape(fields.heading)}</text>
        <text x="${hx}" y="144" ${hAnchor} fill="#CBD5E1" font-family="${font}" font-size="24">${xmlEscape(fields.hoursNote || orgLabel)}</text>
        ${rowsSvg}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="12" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (EDITORIAL_TEMPLATE_SEGMENTS[spec.key]) {
      svg = await renderEditorialTemplateSvg({
        spec, fields, W, H, portrait, font, bg, accent, photoBuffer, qrBuffer, composites, overlays, ctx, xmlEscape, wrapLines, renderTextLines
      });
    } else if (spec.key === 'music-now-playing') {
      const qrBox = qrBuffer ? (portrait ? { x: W - 196, y: H - 208, size: 148 } : { x: W - 216, y: H - 216, size: 156 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      const coverBox = portrait ? { x: Math.round((W - 340) / 2), y: 170, s: 340 } : { x: 76, y: 168, s: 376 };
      if (photoBuffer) composites.push({ input: await ctx.sharp(photoBuffer).resize(coverBox.s, coverBox.s, { fit: 'cover' }).png().toBuffer(), left: coverBox.x, top: coverBox.y });
      const bars = [42, 78, 56, 94, 66, 86, 48, 72, 90, 52, 64, 38];
      const eqX = portrait ? 130 : 504;
      const eqY = portrait ? 940 : 492;
      const eqSvg = bars.map((bh, i) => `<rect x="${eqX + i * 24}" y="${eqY - bh}" width="14" height="${bh}" rx="7" fill="${accent}" fill-opacity="${(0.55 + (i % 3) * 0.15).toFixed(2)}"/>`).join('');
      const tx = portrait ? 64 : 504;
      const ty = portrait ? 590 : 250;
      const titleLines = wrapLines(fields.trackTitle, portrait ? 20 : 20, 2);
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <defs><linearGradient id="mg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg}"/><stop offset="100%" stop-color="#050914"/></linearGradient></defs>
        ${photoBuffer ? '' : `<rect width="${W}" height="${H}" fill="url(#mg)"/>`}
        <circle cx="${portrait ? W / 2 : 264}" cy="${portrait ? 340 : 356}" r="${portrait ? 220 : 240}" fill="${accent}" fill-opacity="0.14"/>
        ${photoBuffer ? `<rect x="${coverBox.x - 4}" y="${coverBox.y - 4}" width="${coverBox.s + 8}" height="${coverBox.s + 8}" rx="22" fill="none" stroke="${accent}" stroke-width="4"/>` : `<rect x="${coverBox.x}" y="${coverBox.y}" width="${coverBox.s}" height="${coverBox.s}" rx="26" fill="#0F172A" stroke="${accent}" stroke-width="3"/><circle cx="${coverBox.x + coverBox.s / 2}" cy="${coverBox.y + coverBox.s / 2}" r="110" fill="#060B16" stroke="${accent}" stroke-width="6"/><circle cx="${coverBox.x + coverBox.s / 2}" cy="${coverBox.y + coverBox.s / 2}" r="28" fill="${accent}"/>`}
        <rect x="${tx}" y="${portrait ? 86 : 168}" width="260" height="42" rx="21" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-width="1.5"/>
        <text x="${tx + 130}" y="${portrait ? 114 : 196}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="18" font-weight="800" letter-spacing="1">${xmlEscape((fields.moodTag || 'TOCANDO AGORA').toUpperCase())}</text>
        <text x="${tx}" y="${ty}" fill="#93C5FD" font-family="${font}" font-size="24" font-weight="700" letter-spacing="1">${xmlEscape((fields.station || 'RÁDIO').toUpperCase())}</text>
        ${renderTextLines(titleLines, tx, ty + 62, 60, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 44 : 50}" font-weight="900"`)}
        <text x="${tx}" y="${ty + 62 + titleLines.length * 60 + 18}" fill="#CBD5E1" font-family="${font}" font-size="26" font-weight="600">${xmlEscape(fields.artist || '')}</text>
        ${eqSvg}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="14" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'tiktok-spotlight') {
      const qrBox = qrBuffer ? (portrait ? { x: W - 196, y: H - 208, size: 148 } : { x: W - 216, y: H - 216, size: 156 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      const padX = portrait ? 52 : 76;
      const headLines = wrapLines(fields.headline, portrait ? 18 : 24, 3);
      const capLines = wrapLines(fields.caption, portrait ? 30 : 42, 3);
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="#090A10"/>
        <circle cx="${W - 140}" cy="120" r="240" fill="#25F4EE" fill-opacity="0.14"/>
        <circle cx="140" cy="${H - 120}" r="260" fill="#FE2C55" fill-opacity="0.15"/>
        <rect x="${padX}" y="72" width="220" height="46" rx="23" fill="#FE2C55"/>
        <text x="${padX + 110}" y="102" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="20" font-weight="900" letter-spacing="1">${xmlEscape((fields.cta || 'TIKTOK').toUpperCase())}</text>
        <text x="${padX}" y="196" fill="#25F4EE" font-family="${font}" font-size="${portrait ? 38 : 42}" font-weight="900">${xmlEscape(fields.handle || '@perfil')}</text>
        ${renderTextLines(headLines, padX, 274, 62, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 46 : 54}" font-weight="900"`)}
        ${renderTextLines(capLines, padX, 274 + headLines.length * 62 + 26, 38, `fill="#CBD5E1" font-family="${font}" font-size="26" font-weight="500"`)}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="16" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'flight-board-modern') {
      const rows = String(fields.flightsText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 5).map((l) => {
        const [code, dest, time, gate, status] = l.split('|').map((s) => s.trim());
        return { code: code || 'VO 001', dest: dest || 'Destino', time: time || '--:--', gate: gate || '-', status: (status || 'NO HORÁRIO').toUpperCase() };
      });
      const padX = portrait ? 36 : 56;
      const tblW = W - padX * 2;
      const rowH = portrait ? 136 : 82;
      const startY = portrait ? 230 : 206;
      const statusColor = (st) => (/ATRAS|CANCEL/.test(st) ? '#F59E0B' : /EMBARQ|BOARD/.test(st) ? '#38BDF8' : '#22C55E');
      const rowsSvg = rows.map((r, i) => {
        const ry = startY + i * (rowH + 14);
        const sc = statusColor(r.status);
        return `<rect x="${padX}" y="${ry}" width="${tblW}" height="${rowH}" rx="14" fill="#FFFFFF" fill-opacity="${i % 2 === 0 ? '0.09' : '0.05'}"/>
          <text x="${padX + 24}" y="${ry + (portrait ? 50 : 50)}" fill="#FACC15" font-family="${font}" font-size="26" font-weight="900">${xmlEscape(r.code.slice(0, 10))}</text>
          <text x="${padX + (portrait ? 170 : 180)}" y="${ry + (portrait ? 50 : 50)}" fill="#FFFFFF" font-family="${font}" font-size="26" font-weight="700">${xmlEscape(r.dest.slice(0, 26))}</text>
          <text x="${padX + (portrait ? 24 : Math.round(tblW * 0.57))}" y="${ry + (portrait ? 102 : 50)}" fill="#E2E8F0" font-family="${font}" font-size="26" font-weight="800">${xmlEscape(r.time)}</text>
          <text x="${padX + (portrait ? 150 : Math.round(tblW * 0.69))}" y="${ry + (portrait ? 102 : 50)}" fill="#93C5FD" font-family="${font}" font-size="24" font-weight="700">${xmlEscape(r.gate)}</text>
          <rect x="${padX + tblW - 216}" y="${ry + (portrait ? 68 : 20)}" width="194" height="42" rx="21" fill="${sc}" fill-opacity="0.22" stroke="${sc}" stroke-width="1.5"/>
          <text x="${padX + tblW - 119}" y="${ry + (portrait ? 96 : 48)}" text-anchor="middle" fill="${sc}" font-family="${font}" font-size="18" font-weight="900">${xmlEscape(r.status.slice(0, 14))}</text>`;
      }).join('');
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="12" fill="#FACC15"/>
        <text x="${padX}" y="94" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 38 : 44}" font-weight="900">${xmlEscape(fields.airport || 'PAINEL DE VOOS')}</text>
        <text x="${padX}" y="140" fill="#94A3B8" font-family="${font}" font-size="23">${xmlEscape(fields.subtitle || '')}</text>
        ${rowsSvg}
      </svg>`;
    } else if (spec.key === 'world-clock-modern') {
      const now = new Date();
      const fmtTz = (tz, opts) => { try { return new Intl.DateTimeFormat('pt-BR', { ...opts, timeZone: tz || 'America/Sao_Paulo' }).format(now); } catch (_) { return new Intl.DateTimeFormat('pt-BR', opts).format(now); } };
      const mainTime = fmtTz(fields.mainTz || 'America/Sao_Paulo', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      const mainDate = fmtTz(fields.mainTz || 'America/Sao_Paulo', { weekday: 'long', day: '2-digit', month: 'long' });
      const cities = String(fields.worldCitiesText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3).map((l) => {
        const [cName, cTz] = l.split('|').map((s) => s.trim());
        return { name: cName || 'Cidade', time: fmtTz(cTz || 'UTC', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) };
      });
      const padX = portrait ? 48 : 68;
      const cardW = portrait ? W - padX * 2 : Math.floor((W - padX * 2 - 40) / 3);
      const cardY = portrait ? 620 : 476;
      const cardsSvg = cities.map((c, idx) => {
        const cx = portrait ? padX : padX + idx * (cardW + 20);
        const cy = portrait ? cardY + idx * 176 : cardY;
        const ch = portrait ? 152 : 176;
        return `<rect x="${cx}" y="${cy}" width="${cardW}" height="${ch}" rx="20" fill="#FFFFFF" fill-opacity="0.08" stroke="${accent}" stroke-opacity="0.35"/>
          <text x="${cx + 28}" y="${cy + 52}" fill="#93C5FD" font-family="${font}" font-size="24" font-weight="700">${xmlEscape(c.name)}</text>
          <text x="${cx + 28}" y="${cy + 126}" fill="#FFFFFF" font-family="${font}" font-size="56" font-weight="900">${xmlEscape(c.time)}</text>`;
      }).join('');
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <circle cx="${W - 180}" cy="160" r="260" fill="${accent}" fill-opacity="0.16"/>
        <text x="${padX}" y="96" fill="${accent}" font-family="${font}" font-size="24" font-weight="900" letter-spacing="2">${xmlEscape((fields.heading || 'HORA CERTA').toUpperCase())}</text>
        <text x="${padX}" y="${portrait ? 260 : 290}" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 128 : 148}" font-weight="900">${xmlEscape(mainTime)}</text>
        <text x="${padX}" y="${portrait ? 340 : 362}" fill="#E2E8F0" font-family="${font}" font-size="34" font-weight="700">${xmlEscape(fields.mainCity || 'Brasília')}</text>
        <text x="${padX}" y="${portrait ? 390 : 410}" fill="#94A3B8" font-family="${font}" font-size="25">${xmlEscape(mainDate)}</text>
        ${cardsSvg}
      </svg>`;
    } else if (spec.key === 'powerbi-kpi-wall') {
      const kpis = String(fields.kpisText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4).map((l) => {
        const [label, val, delta, pct] = l.split('|').map((s) => s.trim());
        return { label: label || 'KPI', val: val || '0', delta: delta || '', pct: Math.max(5, Math.min(100, Number(pct) || 75)) };
      });
      const padX = portrait ? 44 : 64;
      const cols = portrait ? 1 : 2;
      const cardW = cols === 1 ? W - padX * 2 : Math.floor((W - padX * 2 - 24) / 2);
      const cardH = portrait ? 210 : 210;
      const startY = portrait ? 220 : 204;
      const cardsSvg = kpis.map((k, idx) => {
        const col = idx % cols, row = Math.floor(idx / cols);
        const cx = padX + col * (cardW + 24);
        const cy = startY + row * (cardH + 22);
        const barW = cardW - 56;
        const fillW = Math.round((barW * k.pct) / 100);
        const deltaColor = k.delta.startsWith('-') ? '#F87171' : '#34D399';
        return `<rect x="${cx}" y="${cy}" width="${cardW}" height="${cardH}" rx="20" fill="#FFFFFF" fill-opacity="0.07" stroke="#FFFFFF" stroke-opacity="0.12"/>
          <text x="${cx + 28}" y="${cy + 48}" fill="#94A3B8" font-family="${font}" font-size="23" font-weight="700">${xmlEscape(k.label)}</text>
          ${k.delta ? `<rect x="${cx + cardW - 134}" y="${cy + 22}" width="108" height="36" rx="18" fill="${deltaColor}" fill-opacity="0.2"/><text x="${cx + cardW - 80}" y="${cy + 46}" text-anchor="middle" fill="${deltaColor}" font-family="${font}" font-size="18" font-weight="900">${xmlEscape(k.delta)}</text>` : ''}
          <text x="${cx + 28}" y="${cy + 126}" fill="#FFFFFF" font-family="${font}" font-size="54" font-weight="900">${xmlEscape(k.val)}</text>
          <rect x="${cx + 28}" y="${cy + 162}" width="${barW}" height="14" rx="7" fill="#FFFFFF" fill-opacity="0.14"/>
          <rect x="${cx + 28}" y="${cy + 162}" width="${fillW}" height="14" rx="7" fill="${accent}"/>`;
      }).join('');
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${bg}"/>
        <rect x="0" y="0" width="${W}" height="10" fill="${accent}"/>
        <text x="${padX}" y="94" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 38 : 44}" font-weight="900">${xmlEscape(fields.title || 'Painel Executivo')}</text>
        <text x="${padX}" y="140" fill="#94A3B8" font-family="${font}" font-size="24">${xmlEscape(fields.period || '')}</text>
        ${cardsSvg}
      </svg>`;
    } else if (spec.key === 'news-breaking-modern') {
      const qrBox = qrBuffer ? (portrait ? { x: W - 196, y: H - 208, size: 148 } : { x: W - 216, y: H - 216, size: 156 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      if (photoBuffer) composites.push({ input: await ctx.sharp(photoBuffer).resize(W, H, { fit: 'cover' }).png().toBuffer(), left: 0, top: 0 });
      const padX = portrait ? 48 : 72;
      const headLines = wrapLines(fields.headline, portrait ? 19 : 28, 3);
      const sumLines = wrapLines(fields.summary, portrait ? 30 : 48, 3);
      const cardY = portrait ? 520 : 256;
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <defs><linearGradient id="ng" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${bg}" stop-opacity="${photoBuffer ? '0.25' : '1'}"/><stop offset="100%" stop-color="#050B16" stop-opacity="0.96"/></linearGradient></defs>
        <rect width="${W}" height="${H}" fill="url(#ng)"/>
        <rect x="${padX}" y="${cardY - 72}" width="260" height="48" rx="10" fill="${accent}"/>
        <text x="${padX + 130}" y="${cardY - 40}" text-anchor="middle" fill="${contrastText(accent)}" font-family="${font}" font-size="21" font-weight="900" letter-spacing="1">${xmlEscape((fields.editorial || 'DESTAQUE').toUpperCase())}</text>
        ${renderTextLines(headLines, padX, cardY + 24, 62, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 44 : 52}" font-weight="900"`)}
        ${renderTextLines(sumLines, padX, cardY + 24 + headLines.length * 62 + 20, 38, `fill="#CBD5E1" font-family="${font}" font-size="26"`)}
        <text x="${padX}" y="${H - 46}" fill="#93C5FD" font-family="${font}" font-size="22" font-weight="700">${xmlEscape(fields.source || orgLabel)}</text>
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="14" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'weather-3day-modern') {
      const days = String(fields.daysText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3).map((l) => {
        const [d, c, mm] = l.split('|').map((s) => s.trim());
        return { day: d || 'Dia', cond: c || '', minMax: mm || '' };
      });
      const padX = portrait ? 48 : 68;
      const cardW = portrait ? W - padX * 2 : Math.floor((W - padX * 2 - 40) / 3);
      const cardY = portrait ? 580 : 446;
      const cardsSvg = days.map((d, idx) => {
        const cx = portrait ? padX : padX + idx * (cardW + 20);
        const cy = portrait ? cardY + idx * 190 : cardY;
        const ch = portrait ? 164 : 204;
        return `<rect x="${cx}" y="${cy}" width="${cardW}" height="${ch}" rx="22" fill="#FFFFFF" fill-opacity="0.1" stroke="#FFFFFF" stroke-opacity="0.18"/>
          <text x="${cx + 28}" y="${cy + 52}" fill="#93C5FD" font-family="${font}" font-size="25" font-weight="800">${xmlEscape(d.day)}</text>
          <text x="${cx + 28}" y="${cy + 98}" fill="#E2E8F0" font-family="${font}" font-size="22">${xmlEscape(d.cond.slice(0, 24))}</text>
          <text x="${cx + 28}" y="${cy + 148}" fill="#FFFFFF" font-family="${font}" font-size="34" font-weight="900">${xmlEscape(d.minMax)}</text>`;
      }).join('');
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <defs><linearGradient id="wg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0B2545"/><stop offset="100%" stop-color="#0F4C81"/></linearGradient></defs>
        <rect width="${W}" height="${H}" fill="url(#wg)"/>
        <circle cx="${W - 140}" cy="150" r="180" fill="#FACC15" fill-opacity="0.22"/>
        <text x="${padX}" y="110" fill="#93C5FD" font-family="${font}" font-size="30" font-weight="800">${xmlEscape(fields.city || 'Cidade')}</text>
        <text x="${padX}" y="${portrait ? 276 : 292}" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 128 : 142}" font-weight="900">${xmlEscape(fields.currentTemp || '26°C')}</text>
        <rect x="${padX}" y="${portrait ? 316 : 326}" width="360" height="48" rx="24" fill="#FFFFFF" fill-opacity="0.16"/>
        <text x="${padX + 24}" y="${portrait ? 348 : 358}" fill="#FFFFFF" font-family="${font}" font-size="24" font-weight="700">${xmlEscape(fields.condition || 'Clima atual')}</text>
        ${cardsSvg}
      </svg>`;
    } else if (spec.key === 'drive-gallery-showcase') {
      const qrBox = qrBuffer ? (portrait ? { x: W - 196, y: H - 208, size: 148 } : { x: W - 216, y: H - 216, size: 156 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      if (photoBuffer) composites.push({ input: await ctx.sharp(photoBuffer).resize(W, H, { fit: 'cover' }).png().toBuffer(), left: 0, top: 0 });
      const padX = portrait ? 48 : 68;
      const barY = H - (portrait ? 340 : 246);
      const titleLines = wrapLines(fields.title, portrait ? 20 : 30, 2);
      const subLines = wrapLines(fields.subtitle, portrait ? 30 : 48, 2);
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        ${photoBuffer ? '' : `<rect width="${W}" height="${H}" fill="${bg}"/>`}
        <rect x="0" y="${barY}" width="${W}" height="${H - barY}" fill="#050B16" fill-opacity="0.86"/>
        <rect x="${padX}" y="${barY - 26}" width="220" height="44" rx="22" fill="${accent}"/>
        <text x="${padX + 110}" y="${barY + 3}" text-anchor="middle" fill="${contrastText(accent)}" font-family="${font}" font-size="18" font-weight="900" letter-spacing="1">${xmlEscape((fields.tag || 'GALERIA').toUpperCase())}</text>
        ${renderTextLines(titleLines, padX, barY + 66, 52, `fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 40 : 44}" font-weight="900"`)}
        ${renderTextLines(subLines, padX, barY + 66 + titleLines.length * 52 + 8, 34, `fill="#CBD5E1" font-family="${font}" font-size="24"`)}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="14" fill="#FFFFFF"/>` : ''}
      </svg>`;
    } else if (spec.key === 'youtube-video-showcase') {
      const cardBg = backgroundColor || '#0B3B24';
      const cardAccent = accentColor || '#FACC15';
      const headerLabel = (fields.headerTitle || 'GOLS DA RODADA').toUpperCase();
      const badgeLabel = fields.badgeText || '';
      const titleLines = wrapLines(fields.videoTitle || 'Vídeo em destaque', portrait ? 20 : 16, 4);
      const catLabel = fields.categoryLabel || '';
      const nowBr = new Date();
      const weekdayBr = nowBr.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'America/Sao_Paulo' });
      const dateStr = `${weekdayBr.charAt(0).toUpperCase() + weekdayBr.slice(1)}, ${nowBr.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })}`;
      const timeStr = nowBr.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' });
      const vBox = portrait ? { x: 40, y: 140, w: W - 80, h: 420 } : { x: 44, y: 118, w: 770, h: 486 };
      const textX = portrait ? 44 : 848;
      const textY = portrait ? 620 : 196;
      const badgeW = badgeLabel ? Math.min(280, Math.max(106, badgeLabel.length * 19 + 38)) : 0;
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="#111315"/>
        <rect x="8" y="8" width="${W - 16}" height="${H - 16}" rx="22" fill="${cardBg}"/>
        <circle cx="64" cy="64" r="16" fill="none" stroke="${cardAccent}" stroke-width="5"/>
        <circle cx="64" cy="64" r="6" fill="${cardAccent}"/>
        <text x="96" y="75" fill="#FEF08A" font-family="${font}" font-size="28" font-weight="900" letter-spacing="1">${xmlEscape(headerLabel)}</text>
        ${portrait ? '' : `<text x="${Math.round(W * 0.54)}" y="74" text-anchor="middle" fill="#D1FAE5" font-family="${font}" font-size="24">${xmlEscape(dateStr)}</text>`}
        <text x="${W - 44}" y="75" text-anchor="end" fill="#FFFFFF" font-family="${font}" font-size="30" font-weight="800">${xmlEscape(timeStr)}</text>
        <rect x="${vBox.x}" y="${vBox.y}" width="${vBox.w}" height="${vBox.h}" rx="16" fill="#06120C" stroke="${cardAccent}" stroke-width="3.5"/>
        <polygon points="${Math.round(vBox.x + vBox.w / 2 - 24)},${Math.round(vBox.y + vBox.h / 2 - 34)} ${Math.round(vBox.x + vBox.w / 2 - 24)},${Math.round(vBox.y + vBox.h / 2 + 34)} ${Math.round(vBox.x + vBox.w / 2 + 34)},${Math.round(vBox.y + vBox.h / 2)}" fill="${cardAccent}" fill-opacity="0.9"/>
        ${badgeLabel ? `<rect x="${textX}" y="${portrait ? 590 : 122}" width="${badgeW}" height="50" rx="10" fill="${cardAccent}"/><text x="${textX + Math.round(badgeW / 2)}" y="${portrait ? 624 : 156}" text-anchor="middle" fill="${cardBg}" font-family="${font}" font-size="26" font-weight="900">${xmlEscape(badgeLabel)}</text>` : ''}
        ${renderTextLines(titleLines, textX, badgeLabel ? textY + 40 : textY, 54, `fill="#FFFFFF" font-family="${font}" font-size="42" font-weight="900"`)}
        ${catLabel ? `<text x="44" y="${H - 42}" fill="#A7F3D0" font-family="${font}" font-size="23" font-weight="600">${xmlEscape(catLabel)}</text>` : ''}
      </svg>`;
    } else {
      // social-youtube-card
      const thumbBox = portrait ? { w: W - 88, h: 356, left: 44, top: 156 } : { w: 680, h: 382, left: 56, top: 156 };
      if (photoBuffer) {
        composites.push({ input: await ctx.sharp({ create: { width: W, height: H, channels: 4, background: bg } }).png().toBuffer(), left: 0, top: 0 });
        composites.push({ input: await ctx.sharp(photoBuffer).resize(thumbBox.w, thumbBox.h, { fit: 'cover' }).png().toBuffer(), left: thumbBox.left, top: thumbBox.top });
      }
      const textX = portrait ? 44 : 776;
      const titleLines = wrapLines(fields.title, portrait ? 22 : 18, 3);
      const sumLines = wrapLines(fields.summary, portrait ? 32 : 24, 4);
      const qrBox = qrBuffer ? (portrait ? { x: W - 208, y: H - 230, size: 160 } : { x: 776, y: H - 232, size: 168 }) : null;
      if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
      const playCx = thumbBox.left + thumbBox.w / 2;
      const playCy = thumbBox.top + thumbBox.h / 2;
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
        ${photoBuffer ? '' : `<rect width="${W}" height="${H}" fill="${bg}"/>`}
        <rect x="0" y="0" width="${W}" height="10" fill="#DC2626"/>
        <rect x="${portrait ? 44 : 56}" y="52" width="220" height="44" rx="22" fill="#DC2626"/>
        <text x="${portrait ? 154 : 166}" y="81" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="19" font-weight="900">▶ YOUTUBE</text>
        <text x="${portrait ? 284 : 296}" y="82" fill="#CBD5E1" font-family="${font}" font-size="24" font-weight="700">${xmlEscape(fields.channel)}</text>
        ${photoBuffer ? `<rect x="${thumbBox.left}" y="${thumbBox.top}" width="${thumbBox.w}" height="${thumbBox.h}" fill="#000000" fill-opacity="0.22" stroke="#FFFFFF" stroke-opacity="0.24"/>` : `<rect x="${thumbBox.left}" y="${thumbBox.top}" width="${thumbBox.w}" height="${thumbBox.h}" rx="18" fill="#182235" stroke="#DC2626" stroke-width="3"/>`}
        <circle cx="${playCx}" cy="${playCy}" r="48" fill="#DC2626" fill-opacity="0.92"/>
        <polygon points="${playCx - 14},${playCy - 20} ${playCx - 14},${playCy + 20} ${playCx + 22},${playCy}" fill="#FFFFFF"/>
        ${fields.durationTag ? `<rect x="${thumbBox.left + 16}" y="${thumbBox.top + thumbBox.h - 52}" width="${Math.min(thumbBox.w - 32, Math.max(150, fields.durationTag.length * 12 + 32))}" height="36" rx="8" fill="#0A1324" fill-opacity="0.88"/><text x="${thumbBox.left + 32}" y="${thumbBox.top + thumbBox.h - 28}" fill="#FFFFFF" font-family="${font}" font-size="18" font-weight="700">${xmlEscape(fields.durationTag)}</text>` : ''}
        ${renderTextLines(titleLines, textX, portrait ? 586 : 210, 50, `fill="#FFFFFF" font-family="${font}" font-size="38" font-weight="900"`)}
        ${renderTextLines(sumLines, textX, portrait ? 756 : 380, 34, `fill="#CBD5E1" font-family="${font}" font-size="22"`)}
        ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="12" fill="#FFFFFF"/><text x="${qrBox.x + qrBox.size + 18}" y="${qrBox.y + 72}" fill="#FFFFFF" font-family="${font}" font-size="22" font-weight="800">${portrait ? '' : 'ASSISTA NO'}</text><text x="${qrBox.x + qrBox.size + 18}" y="${qrBox.y + 104}" fill="#FCA5A5" font-family="${font}" font-size="22" font-weight="800">${portrait ? '' : 'YOUTUBE'}</text>` : ''}
      </svg>`;
    }

    if (typeof onSvg === 'function') onSvg(svg);
    composites.push({ input: Buffer.from(svg), left: 0, top: 0 });
    for (const ov of overlays) composites.push(ov);
    if (logoBuffer) {
      const meta = await ctx.sharp(logoBuffer).metadata();
      const logoLeft = W - (meta.width || 120) - 36;
      const logoTop = 32;
      composites.push({ input: logoBuffer, left: Math.max(16, logoLeft), top: logoTop });
    }

    return ctx.sharp({ create: { width: W, height: H, channels: 4, background: bg } })
      .composite(composites)
      .png()
      .toBuffer();
  }

  function publicContentTemplateRow(row, mediaPrefix = '/api/org/media') {
    const config = ctx.parseModuleConfig(row.config_json);
    const spec = findTemplateSpec(config.templateKey);
    const renderedAssetId = config.renderedAssetId || '';
    return {
      id: row.id,
      organization_id: row.organization_id,
      name: row.name,
      template_key: config.templateKey || '',
      category: spec?.category || config.category || 'institutional',
      dynamic: Boolean(spec?.dynamic),
      manual_social: Boolean(spec?.manualSocial),
      orientation: config.orientation === '9:16' ? '9:16' : '16:9',
      duration_seconds: Number(config.durationSeconds || spec?.defaultDuration || 15),
      accent_color: safeHex(config.accentColor, '#2B6FD6'),
      background_color: safeHex(config.backgroundColor, '#0B1324'),
      use_branding: config.useBranding !== false,
      image_asset_id: config.imageAssetId || '',
      fields: config.fields || {},
      layers: config.layers || [],
      font_style: config.fontStyle || 'sans',
      header_align: config.headerAlign || 'left',
      live_weather: config.liveWeather || null,
      rendered_asset_id: renderedAssetId,
      preview_url: renderedAssetId ? `${mediaPrefix}/${encodeURIComponent(renderedAssetId)}/file?v=${encodeURIComponent(row.updated_at || renderedAssetId)}` : null,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  async function resolveTemplateImagePath(orgId, imageAssetId) {
    const cleanId = ctx.clean(imageAssetId, 100);
    if (!cleanId) return { assetId: '', filePath: null };
    const asset = await ctx.get(ctx.db, 'SELECT id, media_type, storage_key FROM media_assets WHERE id=? AND organization_id=?', [cleanId, orgId]);
    if (!asset || asset.media_type !== 'IMAGE') {
      throw Object.assign(new Error('Selecione uma imagem válida da biblioteca desta empresa.'), { statusCode: 400, code: 'TEMPLATE_IMAGE_INVALID' });
    }
    return { assetId: asset.id, filePath: ctx.mediaStoragePath(asset.storage_key) };
  }

  async function listContentTemplates(orgId, mediaPrefix = '/api/org/media') {
    const rows = await ctx.all(
      ctx.db,
      "SELECT * FROM techplay_module_resources WHERE organization_id=? AND module_key='template' AND status='ACTIVE' ORDER BY updated_at DESC",
      [orgId]
    );
    return rows.map((row) => publicContentTemplateRow(row, mediaPrefix));
  }

  async function previewContentTemplate(req, res, orgId) {
    const body = req.body || {};
    const spec = findTemplateSpec(ctx.clean(body.templateKey || body.template_key, 60));
    if (!spec) return ctx.fail(res, 400, 'TEMPLATE_INVALID', 'Tipo de template inválido.');
    const orientation = body.orientation === '9:16' ? '9:16' : (body.orientation === '16:9' ? '16:9' : (spec.defaultOrientation === '9:16' ? '9:16' : '16:9'));
    const fields = sanitizeTemplateFields(spec, body.fields || {});
    const useBranding = Boolean(body.useBranding);
    const brand = (useBranding || spec.key === 'editable-canvas') ? await resolveTemplateBranding(orgId) : null;
    const accentColor = body.accentColor ? safeHex(body.accentColor, brand?.primaryColor || '#2B6FD6') : (brand?.primaryColor || '#2B6FD6');
    const backgroundColor = safeHex(body.backgroundColor, '#0B1324');
    const img = await resolveTemplateImagePath(orgId, body.imageAssetId || body.image_asset_id);
    const liveWeather = spec.key === 'weather-forecast' ? await resolveWeatherDynamicData(fields, body.liveWeather || null, false) : null;
    let vectorLayer = '';
    const png = await renderContentTemplatePng({
      spec, orientation, fields, accentColor, backgroundColor, useBranding, brand,
      imageAssetPath: img.filePath, liveWeather, layers: normalizeLayers(body.layers), orgId, platformPreview: req.session.user?.role === 'SUPER_ADMIN', onSvg: (markup) => { vectorLayer = markup; },
      fontStyle: ctx.clean(body.fontStyle, 20) || 'sans',
      headerAlign: body.headerAlign === 'center' ? 'center' : 'left'
    });
    return ctx.ok(res, {
      preview_data_url: `data:image/png;base64,${png.toString('base64')}`,
      // Camada vetorial usada na composição (textos, fonte e alinhamento escolhidos), sem fotos/logos.
      svg: vectorLayer,
      font_family: resolveFontStack(ctx.clean(body.fontStyle, 20) || 'sans'),
      width: orientation === '9:16' ? 720 : 1280,
      height: orientation === '9:16' ? 1280 : 720,
      live_weather: liveWeather
    });
  }

  // Miniatura de cada modelo pronto, gerada pelo próprio motor com os textos de exemplo e as cores da empresa.
  // Fica em memória (por empresa, modelo e cor) para a galeria abrir rápido; não grava nada no banco.
  const thumbnailCache = new Map();
  async function catalogTemplateThumbnail(req, res, orgId, templateKey) {
    const spec = findTemplateSpec(ctx.clean(templateKey, 60));
    if (!spec || spec.key === 'editable-canvas') return ctx.fail(res, 404, 'TEMPLATE_INVALID', 'Modelo não encontrado.');
    const orientation = req.query.orientation === '9:16' ? '9:16' : (req.query.orientation === '16:9' ? '16:9' : (spec.defaultOrientation === '9:16' ? '9:16' : '16:9'));
    const brand = await resolveTemplateBranding(orgId);
    const accent = safeHex(brand?.primaryColor, '#2B6FD6');
    const cacheKey = ['v2', orgId, spec.key, orientation, accent].join('|');
    let png = thumbnailCache.get(cacheKey);
    if (!png) {
      const fields = sanitizeTemplateFields(spec, {});
      const full = await renderContentTemplatePng({
        spec, orientation, fields, accentColor: accent, backgroundColor: '#0B1324', useBranding: false, brand: null,
        imageAssetPath: null, liveWeather: null, layers: [], orgId, platformPreview: false, fontStyle: 'sans', headerAlign: 'left'
      });
      png = await ctx.sharp(full).resize({ width: orientation === '9:16' ? 270 : 480 }).png({ compressionLevel: 9 }).toBuffer();
      if (thumbnailCache.size >= 300) thumbnailCache.delete(thumbnailCache.keys().next().value);
      thumbnailCache.set(cacheKey, png);
    }
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=600' });
    return res.send(png);
  }

  async function createContentTemplate(req, res, orgId, mediaPrefix = '/api/org/media') {
    const body = req.body || {};
    const spec = findTemplateSpec(ctx.clean(body.templateKey || body.template_key, 60));
    if (!spec) return ctx.fail(res, 400, 'TEMPLATE_INVALID', 'Tipo de template inválido.');
    const orientation = body.orientation === '9:16' ? '9:16' : '16:9';
    const fields = sanitizeTemplateFields(spec, body.fields || {});
    const name = ctx.clean(body.name, 120) || `${spec.name} (${orientation})`;
    const durationSeconds = Number(body.durationSeconds ?? body.duration_seconds ?? spec.defaultDuration);
    if (!Number.isFinite(durationSeconds) || durationSeconds < 1 || durationSeconds > 86400) {
      return ctx.fail(res, 400, 'TEMPLATE_DURATION_INVALID', 'A duração deve ficar entre 1 e 86400 segundos.');
    }
    const useBranding = body.useBranding !== false;
    const brand = (useBranding || spec.key === 'editable-canvas') ? await resolveTemplateBranding(orgId) : null;
    const accentColor = body.accentColor ? safeHex(body.accentColor, brand?.primaryColor || '#2B6FD6') : (brand?.primaryColor || '#2B6FD6');
    const backgroundColor = safeHex(body.backgroundColor, '#0B1324');
    const img = await resolveTemplateImagePath(orgId, body.imageAssetId || body.image_asset_id);
    const liveWeather = spec.key === 'weather-forecast' ? await resolveWeatherDynamicData(fields, null, true) : null;

    const png = await renderContentTemplatePng({
      spec, orientation, fields, accentColor, backgroundColor, useBranding, brand,
      imageAssetPath: img.filePath, liveWeather, layers: normalizeLayers(body.layers), orgId,
      fontStyle: ctx.clean(body.fontStyle, 20) || 'sans',
      headerAlign: body.headerAlign === 'center' ? 'center' : 'left'
    });
    const resourceId = ctx.id();
    const assetId = ctx.id();
    const stamp = ctx.nowIso();
    const width = orientation === '9:16' ? 720 : 1280;
    const height = orientation === '9:16' ? 1280 : 720;
    const storageKey = `templates/${orgId}/${resourceId}-${ctx.id().slice(0, 8)}.png`;
    const filePath = ctx.mediaStoragePath(storageKey);
    const digest = ctx.crypto.createHash('sha256').update(png).digest('hex');
    const filename = `template-${ctx.slugify(name) || spec.key}.png`;
    const extractYtId = (rawUrl) => {
      const s = String(rawUrl || '').trim();
      const m = s.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/) || s.match(/^([A-Za-z0-9_-]{11})$/);
      return m ? m[1] : null;
    };
    const youtubeVideoId = spec.key === 'youtube-video-showcase' ? extractYtId(fields.youtubeUrl) : null;
    if (spec.key === 'youtube-video-showcase' && !youtubeVideoId) {
      return ctx.fail(res, 400, 'INVALID_YOUTUBE_URL', 'Informe um link válido de vídeo do YouTube (ex: https://www.youtube.com/watch?v=...).');
    }
    const config = {
      templateKey: spec.key,
      category: spec.category,
      orientation,
      durationSeconds,
      accentColor,
      backgroundColor,
      useBranding,
      imageAssetId: img.assetId,
      fields,
      layers: normalizeLayers(body.layers),
      fontStyle: ctx.clean(body.fontStyle, 20) || 'sans',
      headerAlign: body.headerAlign === 'center' ? 'center' : 'left',
      liveWeather,
      ...(youtubeVideoId ? { youtubeVideoId, youtubeUrl: fields.youtubeUrl } : {}),
      renderedAssetId: assetId
    };

    try {
      await ctx.fs.promises.mkdir(ctx.path.dirname(filePath), { recursive: true });
      await ctx.fs.promises.writeFile(filePath, png);
      await ctx.withTransaction(ctx.db, async () => {
        await ctx.run(
          ctx.db,
          `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at)
           VALUES(?,?,NULL,'OTHER','IMAGE',?,?,?,?,?,?,?,?,?,?)`,
          [assetId, orgId, filename, storageKey, 'image/png', png.length, digest, width, height, durationSeconds, stamp, stamp]
        );
        await ctx.run(
          ctx.db,
          `INSERT INTO techplay_module_resources(id,organization_id,module_key,resource_type,name,identifier,config_json,status,created_at,updated_at)
           VALUES(?,?,'template',?,?,?,?,'ACTIVE',?,?)`,
          [resourceId, orgId, spec.key, name, spec.key, JSON.stringify(config), stamp, stamp]
        );
        await ctx.audit(ctx.db, req.session.user.id, req.session.user.customerId, 'MEDIA_ASSET', assetId, 'CONTENT_TEMPLATE_CREATED', null, {
          organizationId: orgId, resourceId, templateKey: spec.key, orientation
        });
      });
    } catch (error) {
      await ctx.fs.promises.rm(filePath, { force: true }).catch(() => {});
      throw error;
    }

    const row = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=?', [resourceId, orgId]);
    return ctx.ok(res, { template: publicContentTemplateRow(row, mediaPrefix) });
  }

  async function updateContentTemplate(req, res, orgId, templateId, mediaPrefix = '/api/org/media', forceRefresh = false) {
    const existing = await ctx.get(
      ctx.db,
      "SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='template' AND status='ACTIVE'",
      [templateId, orgId]
    );
    if (!existing) return ctx.fail(res, 404, 'TEMPLATE_NOT_FOUND', 'Template não encontrado.');
    const prevConfig = ctx.parseModuleConfig(existing.config_json);
    const body = req.body || {};
    const spec = findTemplateSpec(ctx.clean(body.templateKey || body.template_key || prevConfig.templateKey, 60));
    if (!spec) return ctx.fail(res, 400, 'TEMPLATE_INVALID', 'Tipo de template inválido.');

    const orientation = body.orientation ? (body.orientation === '9:16' ? '9:16' : '16:9') : (prevConfig.orientation === '9:16' ? '9:16' : '16:9');
    const fields = sanitizeTemplateFields(spec, body.fields || prevConfig.fields || {});
    const name = ctx.clean(body.name ?? existing.name, 120) || existing.name;
    const durationSeconds = Number(body.durationSeconds ?? body.duration_seconds ?? prevConfig.durationSeconds ?? spec.defaultDuration);
    if (!Number.isFinite(durationSeconds) || durationSeconds < 1 || durationSeconds > 86400) {
      return ctx.fail(res, 400, 'TEMPLATE_DURATION_INVALID', 'A duração deve ficar entre 1 e 86400 segundos.');
    }
    const useBranding = body.useBranding === undefined ? prevConfig.useBranding !== false : body.useBranding !== false;
    const brand = (useBranding || spec.key === 'editable-canvas') ? await resolveTemplateBranding(orgId) : null;
    const accentColor = body.accentColor ? safeHex(body.accentColor, brand?.primaryColor || '#2B6FD6') : safeHex(prevConfig.accentColor, brand?.primaryColor || '#2B6FD6');
    const backgroundColor = body.backgroundColor ? safeHex(body.backgroundColor, '#0B1324') : safeHex(prevConfig.backgroundColor, '#0B1324');
    const img = await resolveTemplateImagePath(orgId, body.imageAssetId ?? body.image_asset_id ?? prevConfig.imageAssetId);
    const liveWeather = spec.key === 'weather-forecast'
      ? await resolveWeatherDynamicData(fields, prevConfig.liveWeather || null, forceRefresh || Boolean(body.refreshWeather))
      : null;

    const png = await renderContentTemplatePng({
      spec, orientation, fields, accentColor, backgroundColor, useBranding, brand,
      imageAssetPath: img.filePath, liveWeather, layers: normalizeLayers(body.layers ?? prevConfig.layers), orgId,
      fontStyle: ctx.clean(body.fontStyle || prevConfig.fontStyle, 20) || 'sans',
      headerAlign: (body.headerAlign || prevConfig.headerAlign) === 'center' ? 'center' : 'left'
    });
    const stamp = ctx.nowIso();
    const width = orientation === '9:16' ? 720 : 1280;
    const height = orientation === '9:16' ? 1280 : 720;
    const newStorageKey = `templates/${orgId}/${existing.id}-${ctx.id().slice(0, 8)}.png`;
    const newFilePath = ctx.mediaStoragePath(newStorageKey);
    const digest = ctx.crypto.createHash('sha256').update(png).digest('hex');
    const filename = `template-${ctx.slugify(name) || spec.key}.png`;

    const prevAsset = prevConfig.renderedAssetId
      ? await ctx.get(ctx.db, 'SELECT id, storage_key FROM media_assets WHERE id=? AND organization_id=?', [prevConfig.renderedAssetId, orgId])
      : null;
    const assetId = prevAsset?.id || ctx.id();
    const oldFilePath = prevAsset?.storage_key ? ctx.mediaStoragePath(prevAsset.storage_key) : null;
    const nextConfig = {
      templateKey: spec.key,
      category: spec.category,
      orientation,
      durationSeconds,
      accentColor,
      backgroundColor,
      useBranding,
      imageAssetId: img.assetId,
      fields,
      layers: normalizeLayers(body.layers ?? prevConfig.layers),
      fontStyle: ctx.clean(body.fontStyle || prevConfig.fontStyle, 20) || 'sans',
      headerAlign: body.headerAlign === 'center' ? 'center' : 'left',
      liveWeather,
      renderedAssetId: assetId
    };

    try {
      await ctx.fs.promises.mkdir(ctx.path.dirname(newFilePath), { recursive: true });
      await ctx.fs.promises.writeFile(newFilePath, png);
      await ctx.withTransaction(ctx.db, async () => {
        if (prevAsset) {
          await ctx.run(
            ctx.db,
            `UPDATE media_assets SET original_filename=?,storage_key=?,size_bytes=?,sha256=?,width=?,height=?,duration=?,updated_at=?
             WHERE id=? AND organization_id=?`,
            [filename, newStorageKey, png.length, digest, width, height, durationSeconds, stamp, assetId, orgId]
          );
        } else {
          await ctx.run(
            ctx.db,
            `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at)
             VALUES(?,?,NULL,'OTHER','IMAGE',?,?,?,?,?,?,?,?,?,?)`,
            [assetId, orgId, filename, newStorageKey, 'image/png', png.length, digest, width, height, durationSeconds, stamp, stamp]
          );
        }
        await ctx.run(
          ctx.db,
          'UPDATE techplay_module_resources SET name=?,identifier=?,config_json=?,updated_at=? WHERE id=? AND organization_id=?',
          [name, spec.key, JSON.stringify(nextConfig), stamp, existing.id, orgId]
        );
        // Atualiza versão de todas as playlists que utilizam esta mídia para sincronização imediata no Player
        await ctx.run(
          ctx.db,
          `UPDATE playlists SET version=version+1,updated_at=? WHERE organization_id=? AND id IN (SELECT DISTINCT playlist_id FROM playlist_items WHERE media_asset_id=?)`,
          [stamp, orgId, assetId]
        );
      });
    } catch (error) {
      await ctx.fs.promises.rm(newFilePath, { force: true }).catch(() => {});
      throw error;
    }

    if (oldFilePath && oldFilePath !== newFilePath) {
      await ctx.fs.promises.rm(oldFilePath, { force: true }).catch(() => {});
    }
    const updated = await ctx.get(ctx.db, 'SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=?', [existing.id, orgId]);
    return ctx.ok(res, { template: publicContentTemplateRow(updated, mediaPrefix) });
  }

  async function duplicateContentTemplate(req, res, orgId, templateId, mediaPrefix = '/api/org/media') {
    const existing = await ctx.get(
      ctx.db,
      "SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='template' AND status='ACTIVE'",
      [templateId, orgId]
    );
    if (!existing) return ctx.fail(res, 404, 'TEMPLATE_NOT_FOUND', 'Template não encontrado.');
    const cfg = ctx.parseModuleConfig(existing.config_json);
    const cloneReq = {
      ...req,
      body: {
        name: `${existing.name} (Cópia)`,
        templateKey: cfg.templateKey,
        orientation: cfg.orientation,
        durationSeconds: cfg.durationSeconds,
        accentColor: cfg.accentColor,
        backgroundColor: cfg.backgroundColor,
        useBranding: cfg.useBranding,
        imageAssetId: cfg.imageAssetId,
        fields: cfg.fields,
        layers: cfg.layers,
        fontStyle: cfg.fontStyle,
        headerAlign: cfg.headerAlign
      }
    };
    return createContentTemplate(cloneReq, res, orgId, mediaPrefix);
  }

  async function deleteContentTemplate(req, res, orgId, templateId) {
    const existing = await ctx.get(
      ctx.db,
      "SELECT * FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='template' AND status='ACTIVE'",
      [templateId, orgId]
    );
    if (!existing) return ctx.fail(res, 404, 'TEMPLATE_NOT_FOUND', 'Template não encontrado.');
    const cfg = ctx.parseModuleConfig(existing.config_json);
    const asset = cfg.renderedAssetId
      ? await ctx.get(ctx.db, 'SELECT id, storage_key FROM media_assets WHERE id=? AND organization_id=?', [cfg.renderedAssetId, orgId])
      : null;
    const stamp = ctx.nowIso();
    await ctx.withTransaction(ctx.db, async () => {
      if (asset) {
        await ctx.run(ctx.db, `UPDATE playlists SET version=version+1,updated_at=? WHERE organization_id=? AND id IN (SELECT DISTINCT playlist_id FROM playlist_items WHERE media_asset_id=?)`, [stamp, orgId, asset.id]);
        await ctx.run(ctx.db, 'DELETE FROM playlist_items WHERE media_asset_id=?', [asset.id]);
        await ctx.run(ctx.db, 'DELETE FROM media_assets WHERE id=? AND organization_id=?', [asset.id, orgId]);
      }
      await ctx.run(ctx.db, 'DELETE FROM techplay_module_resources WHERE id=? AND organization_id=?', [existing.id, orgId]);
    });
    if (asset?.storage_key) {
      const filePath = ctx.mediaStoragePath(asset.storage_key);
      if (filePath) await ctx.fs.promises.rm(filePath, { force: true }).catch(() => {});
    }
    return ctx.ok(res, { deleted: true, id: existing.id });
  }

  async function canUsePlatformImage(orgId, sourceId) {
    const allowed = await visiblePlatformPresets(orgId);
    if (allowed.some(p => (p.layers || []).some(l => l.sourceId === sourceId))) return true;
    const saved = await ctx.all(ctx.db, "SELECT config_json FROM techplay_module_resources WHERE organization_id=? AND module_key IN ('template','template_preset')", [orgId]);
    return saved.some(r => (ctx.parseModuleConfig(r.config_json).layers || []).some(l => l.sourceId === sourceId));
  }

  async function visiblePlatformPresets(orgId) {
    const assignment = await ctx.get(ctx.db, 'SELECT plan_id FROM template_plan_assignments WHERE organization_id=?', [orgId]);
    const rows = await ctx.all(ctx.db, 'SELECT * FROM platform_template_presets ORDER BY updated_at DESC');
    return rows.filter(r => r.audience === 'ALL' || (assignment && JSON.parse(r.plan_ids_json).includes(assignment.plan_id)))
      .map(r => ({ id: r.id, name: r.name, ...JSON.parse(r.config_json), platform: true, audience: r.audience }));
  }

  async function platformTemplateAdminData() {
    const plans = await ctx.all(ctx.db, 'SELECT * FROM template_distribution_plans ORDER BY name');
    const organizations = await ctx.all(ctx.db, "SELECT o.id,o.name,a.plan_id FROM organizations o LEFT JOIN template_plan_assignments a ON a.organization_id=o.id WHERE o.type <> 'PLATFORM' ORDER BY o.name");
    const rows = await ctx.all(ctx.db, 'SELECT * FROM platform_template_presets ORDER BY updated_at DESC');
    return { plans, organizations, presets: rows.map(r => ({ id:r.id, name:r.name, ...JSON.parse(r.config_json),
      audience:r.audience, planIds:JSON.parse(r.plan_ids_json) })) };
  }

  async function savePlatformTemplate(req, res) {
    const b = req.body || {}, name = ctx.clean(b.name, 100);
    if (!name || b.templateKey !== 'editable-canvas') return ctx.fail(res, 400, 'TEMPLATE_INVALID', 'Informe um canvas e um nome válidos.');
    if (!['ALL', 'PLANS'].includes(b.audience)) return ctx.fail(res, 400, 'AUDIENCE_INVALID', 'Selecione o público da publicação.');
    const audience = b.audience;
    const planIds = Array.isArray(b.planIds) ? [...new Set(b.planIds.map(v => ctx.clean(v,100)).filter(Boolean))] : [];
    if (audience === 'PLANS') {
      const plans = await ctx.all(ctx.db, 'SELECT id FROM template_distribution_plans');
      if (!planIds.length || planIds.some(id => !plans.some(p => p.id === id))) return ctx.fail(res,400,'PLAN_INVALID','Selecione planos de distribuição válidos.');
    }
    const id = ctx.clean(b.id,100) || ctx.id();
    const stamp = ctx.nowIso();
    if (b.id && !(await ctx.get(ctx.db,'SELECT id FROM platform_template_presets WHERE id=?',[id]))) return ctx.fail(res,404,'TEMPLATE_NOT_FOUND','Modelo não encontrado.');
    const stagedImages = [];
    const layers = normalizeLayers(b.layers);
    const orgId = ctx.clean(b.organizationId,100);
    for (const l of layers) {
      if (!['image', 'logo'].includes(l.type)) continue;
      if (l.assetId) {
        const img = await resolveTemplateImagePath(orgId, l.assetId);
        const png = await ctx.sharp(img.filePath, {limitInputPixels:40000000}).rotate().resize(1280,1280,{fit:'inside',withoutEnlargement:true}).png().toBuffer();
        const imageId = ctx.id();
        stagedImages.push([imageId, png, stamp]);
        l.sourceId = imageId; l.assetId = '';
      } else if (l.sourceId) {
        const img = await ctx.get(ctx.db,'SELECT id FROM platform_template_images WHERE id=?',[l.sourceId]);
        if (!img) return ctx.fail(res,400,'TEMPLATE_IMAGE_INVALID','Imagem compartilhada inválida.');
      }
    }
    const config = { templateKey:'editable-canvas', orientation:b.orientation === '9:16' ? '9:16':'16:9',
      durationSeconds:Math.max(1,Math.min(86400,Number(b.durationSeconds)||15)),
      backgroundColor:safeHex(b.backgroundColor,'#0B1324'), accentColor:safeHex(b.accentColor,'#2B6FD6'),
      useBranding:true, fields:{}, layers, sourceKey: findTemplateSpec(b.sourceKey)?.key || null };
    await ctx.withTransaction(ctx.db, async () => {
      for (const image of stagedImages) {
        await ctx.run(ctx.db, 'INSERT INTO platform_template_images(id,image_png,created_at) VALUES(?,?,?)', image);
      }
      await ctx.run(ctx.db,"INSERT INTO platform_template_presets(id,name,config_json,audience,plan_ids_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,config_json=excluded.config_json, audience=excluded.audience,plan_ids_json=excluded.plan_ids_json,updated_at=excluded.updated_at",
        [id,name,JSON.stringify(config),audience,JSON.stringify(audience === 'PLANS' ? planIds : []),stamp,stamp]);
    });
    return ctx.ok(res,{id});
  }

  async function listTemplatePresets(orgId) {
    const rows = await ctx.all(ctx.db, "SELECT * FROM techplay_module_resources WHERE organization_id=? AND module_key='template_preset' AND status='ACTIVE' ORDER BY updated_at DESC", [orgId]);
    const local = rows.map((r) => {
      const cfg = ctx.parseModuleConfig(r.config_json);
      return { id: r.id, name: r.name, template_key: cfg.templateKey || '', orientation: cfg.orientation || '16:9', accent_color: cfg.accentColor || '#2B6FD6', background_color: cfg.backgroundColor || '#0B1324', font_style: cfg.fontStyle || 'sans', header_align: cfg.headerAlign || 'left', use_branding: cfg.useBranding !== false, layers: cfg.layers || [], duration_seconds: cfg.durationSeconds || 15, image_asset_id: cfg.imageAssetId || '', fields: cfg.fields || {}, created_at: r.created_at };
    });
    return [...await visiblePlatformPresets(orgId), ...local];
  }

  async function saveTemplatePreset(req, res, orgId) {
    const body = req.body || {};
    const spec = findTemplateSpec(ctx.clean(body.templateKey || body.template_key, 60));
    if (!spec) return ctx.fail(res, 400, 'TEMPLATE_INVALID', 'Tipo de template inválido.');
    const name = ctx.clean(body.name, 100);
    if (!name) return ctx.fail(res, 400, 'PRESET_NAME_REQUIRED', 'Informe um nome para o modelo da empresa.');
    const layers = normalizeLayers(body.layers);
    for (const layer of layers) {
      if (!['image', 'logo'].includes(layer.type)) continue;
      if (layer.assetId) await resolveTemplateImagePath(orgId, layer.assetId);
      else if (layer.sourceId && !await canUsePlatformImage(orgId, layer.sourceId)) return ctx.fail(res,403,"TEMPLATE_IMAGE_FORBIDDEN","Imagem compartilhada indisponível para esta empresa.");
    }
    const id = ctx.id();
    const stamp = ctx.nowIso();
    const config = {
      templateKey: spec.key,
      orientation: body.orientation === '9:16' ? '9:16' : '16:9',
      accentColor: safeHex(body.accentColor, '#2B6FD6'),
      backgroundColor: safeHex(body.backgroundColor, '#0B1324'),
      fontStyle: ctx.clean(body.fontStyle, 20) || 'sans',
      headerAlign: body.headerAlign === 'center' ? 'center' : 'left',
      useBranding: body.useBranding !== false,
      layers,
      durationSeconds: Math.max(1,Math.min(86400,Number(body.durationSeconds)||15)),
      imageAssetId: (await resolveTemplateImagePath(orgId, body.imageAssetId)).assetId,
      fields: body.fields && typeof body.fields === 'object' ? body.fields : {}
    };
    await ctx.run(ctx.db, `INSERT INTO techplay_module_resources(id,organization_id,module_key,resource_type,name,config_json,status,created_at,updated_at) VALUES(?,?,'template_preset',?,?,?,'ACTIVE',?,?)`,
      [id, orgId, spec.key, name, JSON.stringify(config), stamp, stamp]);
    return ctx.ok(res, { preset: { id, name, ...config, created_at: stamp } });
  }

  async function deleteTemplatePreset(req, res, orgId, presetId) {
    await ctx.run(ctx.db, "DELETE FROM techplay_module_resources WHERE id=? AND organization_id=? AND module_key='template_preset'", [presetId, orgId]);
    return ctx.ok(res, { deleted: true, id: presetId });
  }

  async function refreshDynamicContentTemplates({ maxAgeMs = 15 * 60_000, limit = 20, force = false } = {}) {
    const dynamicKeys = TEMPLATE_CATALOG.filter((t) => t.dynamic).map((t) => t.key);
    if (!dynamicKeys.length) return { checked: 0, refreshed: 0, unchanged: 0, failed: 0 };
    const placeholders = dynamicKeys.map(() => '?').join(',');
    const staleBefore = new Date(Date.now() - Math.max(60_000, Number(maxAgeMs) || 15 * 60_000)).toISOString();
    const rows = await ctx.all(
      ctx.db,
      `SELECT r.* FROM techplay_module_resources r
       JOIN organizations o ON o.id = r.organization_id
       WHERE o.status = 'ACTIVE'
         AND r.module_key = 'template'
         AND r.status = 'ACTIVE'
         AND r.identifier IN (${placeholders})
         ${force ? '' : 'AND (r.updated_at IS NULL OR r.updated_at < ?)'}
       ORDER BY COALESCE(r.updated_at, '') ASC
       LIMIT ?`,
      force ? [...dynamicKeys, limit] : [...dynamicKeys, staleBefore, limit]
    );

    let refreshed = 0;
    let unchanged = 0;
    let failed = 0;

    for (const row of rows) {
      try {
        const prevConfig = ctx.parseModuleConfig(row.config_json);
        const spec = findTemplateSpec(prevConfig.templateKey || row.identifier);
        if (!spec || !spec.dynamic) continue;
        const orgId = row.organization_id;
        const orientation = prevConfig.orientation === '9:16' ? '9:16' : '16:9';
        const fields = sanitizeTemplateFields(spec, prevConfig.fields || {});
        const useBranding = prevConfig.useBranding !== false;
        const brand = useBranding ? await resolveTemplateBranding(orgId) : null;
        const accentColor = safeHex(prevConfig.accentColor, brand?.primaryColor || '#2B6FD6');
        const backgroundColor = safeHex(prevConfig.backgroundColor, '#0B1324');
        const img = await resolveTemplateImagePath(orgId, prevConfig.imageAssetId);
        const liveWeather = spec.key === 'weather-forecast'
          ? await resolveWeatherDynamicData(fields, prevConfig.liveWeather || null, true)
          : prevConfig.liveWeather || null;

        const png = await renderContentTemplatePng({
          spec, orientation, fields, accentColor, backgroundColor, useBranding, brand,
          imageAssetPath: img.filePath, liveWeather, layers: normalizeLayers(prevConfig.layers), orgId,
          fontStyle: ctx.clean(prevConfig.fontStyle, 20) || 'sans',
          headerAlign: prevConfig.headerAlign === 'center' ? 'center' : 'left'
        });

        const stamp = ctx.nowIso();
        const digest = ctx.crypto.createHash('sha256').update(png).digest('hex');
        const prevAsset = prevConfig.renderedAssetId
          ? await ctx.get(ctx.db, 'SELECT id, storage_key, sha256 FROM media_assets WHERE id=? AND organization_id=?', [prevConfig.renderedAssetId, orgId])
          : null;

        if (prevAsset && prevAsset.sha256 === digest) {
          await ctx.run(ctx.db, 'UPDATE techplay_module_resources SET updated_at=? WHERE id=? AND organization_id=?', [stamp, row.id, orgId]);
          unchanged += 1;
          continue;
        }

        const assetId = prevAsset?.id || ctx.id();
        const width = orientation === '9:16' ? 720 : 1280;
        const height = orientation === '9:16' ? 1280 : 720;
        const durationSeconds = Number(prevConfig.durationSeconds ?? spec.defaultDuration) || 15;
        const newStorageKey = `templates/${orgId}/${row.id}-${ctx.id().slice(0, 8)}.png`;
        const newFilePath = ctx.mediaStoragePath(newStorageKey);
        const oldFilePath = prevAsset?.storage_key ? ctx.mediaStoragePath(prevAsset.storage_key) : null;
        const filename = `template-${ctx.slugify(row.name) || spec.key}.png`;
        const nextConfig = { ...prevConfig, liveWeather, renderedAssetId: assetId, lastAutoRefreshedAt: stamp };

        await ctx.fs.promises.mkdir(ctx.path.dirname(newFilePath), { recursive: true });
        await ctx.fs.promises.writeFile(newFilePath, png);
        await ctx.withTransaction(ctx.db, async () => {
          if (prevAsset) {
            await ctx.run(
              ctx.db,
              'UPDATE media_assets SET storage_key=?,size_bytes=?,sha256=?,width=?,height=?,updated_at=? WHERE id=? AND organization_id=?',
              [newStorageKey, png.length, digest, width, height, stamp, assetId, orgId]
            );
          } else {
            await ctx.run(
              ctx.db,
              `INSERT INTO media_assets(id,organization_id,folder_id,source_type,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,width,height,duration,created_at,updated_at)
               VALUES(?,?,NULL,'OTHER','IMAGE',?,?,?,?,?,?,?,?,?,?)`,
              [assetId, orgId, filename, newStorageKey, 'image/png', png.length, digest, width, height, durationSeconds, stamp, stamp]
            );
          }
          await ctx.run(
            ctx.db,
            'UPDATE techplay_module_resources SET config_json=?,updated_at=? WHERE id=? AND organization_id=?',
            [JSON.stringify(nextConfig), stamp, row.id, orgId]
          );
          await ctx.run(
            ctx.db,
            `UPDATE playlists SET version=version+1,updated_at=? WHERE organization_id=? AND id IN (SELECT DISTINCT playlist_id FROM playlist_items WHERE media_asset_id=?)`,
            [stamp, orgId, assetId]
          );
        });
        if (oldFilePath && oldFilePath !== newFilePath) {
          await ctx.fs.promises.rm(oldFilePath, { force: true }).catch(() => {});
        }
        refreshed += 1;
      } catch (error) {
        failed += 1;
        console.error('[TechPlay][TEMPLATE_AUTO_REFRESH]', row.id, error?.message || error);
      }
    }

    return { checked: rows.length, refreshed, unchanged, failed };
  }

  return {
    getTemplateCatalog,
    platformTemplateAdminData,
    savePlatformTemplate,
    listContentTemplates,
    previewContentTemplate,
    catalogTemplateThumbnail,
    createContentTemplate,
    updateContentTemplate,
    duplicateContentTemplate,
    deleteContentTemplate,
    listTemplatePresets,
    saveTemplatePreset,
    deleteTemplatePreset,
    refreshDynamicContentTemplates
  };
};
