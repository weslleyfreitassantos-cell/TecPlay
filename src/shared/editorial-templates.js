'use strict';
// 17 Templates Editoriais Modernos (100% API nos dinâmicos + customização real de cores/fonte/orientação)
const { resolveEditorialLiveData } = require('./editorial-live-data');

const EDITORIAL_TEMPLATE_SEGMENTS = Object.freeze({
  'editorial-cultural-agenda': ['eventos', 'corporativo', 'educacao', 'restaurantes'],
  'commodities-terminal': ['corporativo', 'varejo'],
  'financial-market-day': ['corporativo', 'varejo'],
  'weather-horizon-light': ['varejo', 'restaurantes', 'saude', 'educacao', 'corporativo', 'eventos'],
  'news-frontpage-light': ['corporativo', 'varejo', 'saude', 'educacao', 'eventos'],
  'horoscope-editorial-v': ['restaurantes', 'saude', 'varejo', 'eventos'],
  'soap-opera-aurora-v': ['restaurantes', 'varejo', 'eventos'],
  'horoscope-aurora-v': ['restaurantes', 'saude', 'varejo', 'eventos'],
  'notice-alert-light': ['corporativo', 'saude', 'educacao', 'eventos'],
  'cinema-now-showing': ['eventos', 'restaurantes', 'varejo'],
  'soap-opera-magazine-h': ['restaurantes', 'varejo', 'eventos'],
  'channel-360-dashboard': ['corporativo', 'varejo', 'saude', 'restaurantes'],
  'news-featured-full': ['corporativo', 'varejo', 'saude', 'educacao', 'eventos'],
  'championship-standings': ['restaurantes', 'eventos', 'varejo'],
  'lottery-super-sete': ['varejo', 'restaurantes', 'corporativo'],
  'lottery-dupla-sena': ['varejo', 'restaurantes', 'corporativo'],
  'lottery-federal': ['varejo', 'restaurantes', 'corporativo']
});

const EDITORIAL_TEMPLATE_CATALOG = [
  {
    key: 'editorial-cultural-agenda',
    category: 'info',
    name: 'Agenda Cultural · Editorial Claro',
    description: 'Layout editorial claro com foto à esquerda, faixa de data, título em destaque, local e QR Code com barra de carregamento.',
    defaultAccent: '#C43B27', defaultBackground: '#F6EFE9',
    dynamic: false, manualSocial: false, defaultDuration: 15, supportsImage: true, supportsQr: true,
    fields: [
      { key: 'section', label: 'Caderno / Título superior', type: 'text', required: true, maxLength: 36, placeholder: 'AGENDA CULTURAL' },
      { key: 'weekday', label: 'Dia da semana', type: 'text', maxLength: 24, placeholder: 'SEXTA-FEIRA' },
      { key: 'dateBadge', label: 'Data em destaque', type: 'text', required: true, maxLength: 20, placeholder: '08 DE JAN' },
      { key: 'eventTitle', label: 'Nome do evento', type: 'textarea', required: true, maxLength: 90, placeholder: 'RODA DE SAMBA DE VERÃO NO CENTRO HISTÓRICO' },
      { key: 'venue', label: 'Local / Espaço', type: 'text', maxLength: 50, placeholder: 'Largo do Pelourinho' },
      { key: 'neighborhood', label: 'Bairro / Região', type: 'text', maxLength: 50, placeholder: 'Centro Histórico' },
      { key: 'qrUrl', label: 'Link do evento / ingressos (opcional)', type: 'url', maxLength: 300, placeholder: 'https://tecplay.com.br' }
    ],
    defaults: {
      section: 'AGENDA CULTURAL',
      weekday: 'SEXTA-FEIRA',
      dateBadge: '08 DE JAN',
      eventTitle: 'RODA DE SAMBA DE VERÃO NO CENTRO HISTÓRICO',
      venue: 'Largo do Pelourinho',
      neighborhood: 'Centro Histórico',
      qrUrl: 'https://tecplay.com.br'
    }
  },
  {
    key: 'commodities-terminal',
    category: 'info',
    name: 'Commodities & Cotações · Terminal Escuro',
    description: 'Painel financeiro 100% automático via API com cotações ao vivo (Dólar, Euro, Ouro, Bitcoin e commodities) e barra de carregamento.',
    defaultAccent: '#10B981', defaultBackground: '#0A1210',
    dynamic: true, manualSocial: false, defaultDuration: 18, supportsImage: false, supportsQr: false,
    fields: [
      { key: 'title', label: 'Título do painel', type: 'text', maxLength: 36, placeholder: 'Commodities' }
    ],
    defaults: { title: 'Commodities' }
  },
  {
    key: 'financial-market-day',
    category: 'info',
    name: 'Pregão & Mercado · Editorial Claro',
    description: 'Cotações ao vivo via API (Dólar e Euro/Mercado) + manchete RSS automática com QR Code e barra de carregamento.',
    defaultAccent: '#EA580C', defaultBackground: '#F8F7F5',
    dynamic: true, manualSocial: false, defaultDuration: 15, supportsImage: true, supportsQr: true,
    fields: [
      { key: 'brandTitle', label: 'Cabeçalho', type: 'text', maxLength: 36, placeholder: 'JORNAL DA MANHÃ' },
      { key: 'rssUrl', label: 'Fonte RSS de notícias (opcional)', type: 'url', maxLength: 300, placeholder: 'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml' }
    ],
    defaults: { brandTitle: 'JORNAL DA MANHÃ', rssUrl: '' }
  },
  {
    key: 'weather-horizon-light',
    category: 'info',
    name: 'Previsão do Tempo · Horizonte Claro',
    description: 'Previsão 100% automática via API Open-Meteo (temperatura atual, máxima/mínima, chuva e próximos 4 dias). Basta escolher a cidade.',
    defaultAccent: '#EA580C', defaultBackground: '#F8F7F4',
    dynamic: true, manualSocial: false, defaultDuration: 15, supportsImage: false, supportsQr: false,
    fields: [
      { key: 'city', label: 'Cidade / UF', type: 'text', required: true, maxLength: 48, placeholder: 'Salvador, BA' }
    ],
    defaults: { city: 'Salvador, BA' }
  },
  {
    key: 'news-frontpage-light',
    category: 'info',
    name: 'Primeira Página · Notícia Clara',
    description: 'Notícia 100% automática via feed RSS com foto, selo de editoria, QR Code e barra de carregamento.',
    defaultAccent: '#EA580C', defaultBackground: '#F6F7FA',
    dynamic: true, manualSocial: false, defaultDuration: 15, supportsImage: true, supportsQr: true,
    fields: [
      { key: 'portal', label: 'Nome do portal', type: 'text', maxLength: 36, placeholder: 'JORNAL DA MANHÃ' },
      { key: 'rssUrl', label: 'URL do Feed RSS (opcional — padrão Agência Brasil)', type: 'url', maxLength: 300, placeholder: 'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml' }
    ],
    defaults: { portal: 'JORNAL DA MANHÃ', rssUrl: '' }
  },
  {
    key: 'horoscope-editorial-v',
    category: 'info',
    name: 'Horóscopo Editorial · Clássico',
    description: 'Cartão editorial creme com roda dourada, símbolo do signo, previsão do dia e assinatura clássica.',
    defaultOrientation: '9:16', defaultAccent: '#9A7B3E', defaultBackground: '#F8F5EE',
    dynamic: false, manualSocial: false, defaultDuration: 12, supportsImage: false, supportsQr: false,
    fields: [
      { key: 'dateLabel', label: 'Data', type: 'text', maxLength: 28, placeholder: '19 DE DEZEMBRO' },
      { key: 'sign', label: 'Signo', type: 'text', required: true, maxLength: 24, placeholder: 'Áries' },
      { key: 'symbol', label: 'Símbolo (ex.: ♈ ♉ ♊ ♋ ♌ ♍ ♎ ♏ ♐ ♑ ♒ ♓)', type: 'text', maxLength: 4, placeholder: '♈' },
      { key: 'prediction', label: 'Previsão do dia', type: 'textarea', required: true, maxLength: 220, placeholder: 'O céu indica um dia de clareza nas ideias e de boas conversas. Nas relações, há espaço para demonstrar maturidade e assumir compromissos sensatos.' },
      { key: 'footerNote', label: 'Frase de rodapé', type: 'text', maxLength: 48, placeholder: 'o que os astros dizem hoje' }
    ],
    defaults: {
      dateLabel: '19 DE DEZEMBRO',
      sign: 'Áries',
      symbol: '♈',
      prediction: 'O céu indica um dia de clareza nas ideias e de boas conversas. Nas relações, há espaço para demonstrar maturidade e assumir compromissos sensatos.',
      footerNote: 'o que os astros dizem hoje'
    }
  },
  {
    key: 'soap-opera-aurora-v',
    category: 'info',
    name: 'Novela · Aurora Pastel',
    description: 'Fundo degradê suave lilás/pêssego com foto central e cartão branco sobreposto com resumo do capítulo e QR Code.',
    defaultOrientation: '9:16', defaultAccent: '#E11D48', defaultBackground: '#FCE7F3',
    dynamic: false, manualSocial: false, defaultDuration: 12, supportsImage: true, supportsQr: true,
    fields: [
      { key: 'kicker', label: 'Caderno', type: 'text', maxLength: 24, placeholder: 'Novelas' },
      { key: 'dateLabel', label: 'Data', type: 'text', maxLength: 28, placeholder: '19 de dezembro' },
      { key: 'headline', label: 'Chamada do capítulo', type: 'textarea', required: true, maxLength: 100, placeholder: 'Reviravolta: segredo de família vem à tona no capítulo de hoje' },
      { key: 'qrUrl', label: 'Link da matéria (opcional)', type: 'url', maxLength: 300, placeholder: 'https://tecplay.com.br' }
    ],
    defaults: {
      kicker: 'Novelas',
      dateLabel: '19 de dezembro',
      headline: 'Reviravolta: segredo de família vem à tona no capítulo de hoje',
      qrUrl: 'https://tecplay.com.br'
    }
  },
  {
    key: 'horoscope-aurora-v',
    category: 'info',
    name: 'Horóscopo · Aurora Pastel',
    description: 'Cartão translúcido sobre degradê pastel lilás e azul com constelação do signo e previsão do dia.',
    defaultOrientation: '9:16', defaultAccent: '#4F46E5', defaultBackground: '#DBEAFE',
    dynamic: false, manualSocial: false, defaultDuration: 12, supportsImage: false, supportsQr: false,
    fields: [
      { key: 'dateLabel', label: 'Data', type: 'text', maxLength: 28, placeholder: '19 de dezembro' },
      { key: 'sign', label: 'Signo', type: 'text', required: true, maxLength: 24, placeholder: 'Áries' },
      { key: 'prediction', label: 'Previsão do dia', type: 'textarea', required: true, maxLength: 220, placeholder: 'O céu indica um dia de clareza nas ideias e de boas conversas. Nas relações, há espaço para demonstrar maturidade e assumir compromissos sensatos.' }
    ],
    defaults: {
      dateLabel: '19 de dezembro',
      sign: 'Áries',
      prediction: 'O céu indica um dia de clareza nas ideias e de boas conversas. Nas relações, há espaço para demonstrar maturidade e assumir compromissos sensatos.'
    }
  },
  {
    key: 'notice-alert-light',
    category: 'institutional',
    name: 'Comunicado Editorial · Claro',
    description: 'Aviso corporativo claro com ícone laranja de alerta em destaque, data, título, texto objetivo e barra de carregamento.',
    defaultAccent: '#F05323', defaultBackground: '#F8FAFC',
    dynamic: false, manualSocial: false, defaultDuration: 12, supportsImage: false, supportsQr: false,
    fields: [
      { key: 'tag', label: 'Rótulo superior', type: 'text', maxLength: 24, placeholder: 'COMUNICADO' },
      { key: 'dateKicker', label: 'Data em destaque', type: 'text', maxLength: 40, placeholder: 'TERÇA-FEIRA, 22 DE DEZEMBRO' },
      { key: 'title', label: 'Título do comunicado', type: 'text', required: true, maxLength: 70, placeholder: 'Aviso aos colaboradores' },
      { key: 'message', label: 'Mensagem', type: 'textarea', required: true, maxLength: 220, placeholder: 'A reunião geral foi transferida para a próxima sexta-feira, às 9h.' }
    ],
    defaults: {
      tag: 'COMUNICADO',
      dateKicker: 'TERÇA-FEIRA, 22 DE DEZEMBRO',
      title: 'Aviso aos colaboradores',
      message: 'A reunião geral foi transferida para a próxima sexta-feira, às 9h.'
    }
  },
  {
    key: 'cinema-now-showing',
    category: 'info',
    name: 'Cinema · Em Cartaz',
    description: 'Cartão editorial de programação de cinema com pôster/arte, classificação, duração, sala, horário da sessão e sinopse.',
    defaultAccent: '#D97706', defaultBackground: '#FAF7F0',
    dynamic: false, manualSocial: false, defaultDuration: 15, supportsImage: true, supportsQr: false,
    fields: [
      { key: 'title', label: 'Título do filme', type: 'text', required: true, maxLength: 50, placeholder: 'A TRILHA DO HORIZONTE' },
      { key: 'originalTitle', label: 'Título original', type: 'text', maxLength: 50, placeholder: 'The Horizon Trail' },
      { key: 'rating', label: 'Classificação', type: 'text', maxLength: 4, placeholder: '10' },
      { key: 'meta', label: 'Duração e gênero', type: 'text', maxLength: 40, placeholder: '112 min · Aventura' },
      { key: 'room', label: 'Sala', type: 'text', maxLength: 10, placeholder: '3' },
      { key: 'sessionTime', label: 'Horário da sessão', type: 'text', maxLength: 12, placeholder: '19:30' },
      { key: 'director', label: 'Direção', type: 'text', maxLength: 44, placeholder: 'Direção: Marina Duarte' },
      { key: 'synopsis', label: 'Sinopse', type: 'textarea', maxLength: 180, placeholder: 'Dois irmãos atravessam as montanhas em busca do farol que o avô desenhou antes de partir.' },
      { key: 'cinemaName', label: 'Nome do cinema', type: 'text', maxLength: 40, placeholder: 'Cine Exemplo' }
    ],
    defaults: {
      title: 'A TRILHA DO HORIZONTE',
      originalTitle: 'The Horizon Trail',
      rating: '10',
      meta: '112 min · Aventura',
      room: '3',
      sessionTime: '19:30',
      director: 'Direção: Marina Duarte',
      synopsis: 'Dois irmãos atravessam as montanhas em busca do farol que o avô desenhou antes de partir.',
      cinemaName: 'Cine Exemplo'
    }
  },
  {
    key: 'soap-opera-magazine-h',
    category: 'info',
    name: 'Novela · Capa de Revista',
    description: 'Foto principal em destaque com selos flutuantes, faixa branca editorial inferior, tag Em Cena e QR Code.',
    defaultAccent: '#E11D48', defaultBackground: '#FFFFFF',
    dynamic: false, manualSocial: false, defaultDuration: 12, supportsImage: true, supportsQr: true,
    fields: [
      { key: 'kicker', label: 'Selo superior esquerdo', type: 'text', maxLength: 24, placeholder: 'NOVELAS' },
      { key: 'dateLabel', label: 'Selo de data', type: 'text', maxLength: 28, placeholder: '19 de dezembro' },
      { key: 'badge', label: 'Tag de destaque', type: 'text', maxLength: 20, placeholder: 'EM CENA' },
      { key: 'headline', label: 'Chamada principal', type: 'textarea', required: true, maxLength: 100, placeholder: 'Reviravolta: segredo de família vem à tona no capítulo de hoje' },
      { key: 'qrUrl', label: 'Link da matéria (opcional)', type: 'url', maxLength: 300, placeholder: 'https://tecplay.com.br' }
    ],
    defaults: {
      kicker: 'NOVELAS',
      dateLabel: '19 de dezembro',
      badge: 'EM CENA',
      headline: 'Reviravolta: segredo de família vem à tona no capítulo de hoje',
      qrUrl: 'https://tecplay.com.br'
    }
  },
  {
    key: 'channel-360-dashboard',
    category: 'info',
    name: 'Canal 360 · Múltiplas Informações',
    description: 'Painel 100% automático via API com notícia RSS + Clima Open-Meteo + Dólar/Euro ao vivo e faixa Agora.',
    defaultAccent: '#EA580C', defaultBackground: '#F3F5F8',
    dynamic: true, manualSocial: false, defaultDuration: 15, supportsImage: true, supportsQr: true,
    fields: [
      { key: 'portal', label: 'Portal', type: 'text', maxLength: 36, placeholder: 'JORNAL DA MANHÃ' },
      { key: 'city', label: 'Cidade para o clima', type: 'text', required: true, maxLength: 48, placeholder: 'Salvador, BA' },
      { key: 'rssUrl', label: 'URL do Feed RSS (opcional)', type: 'url', maxLength: 300, placeholder: 'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml' }
    ],
    defaults: { portal: 'JORNAL DA MANHÃ', city: 'Salvador, BA', rssUrl: '' }
  },
  {
    key: 'news-featured-full',
    category: 'info',
    name: 'Em Destaque · Foto Tela Cheia',
    description: 'Notícia 100% automática via RSS sobre foto em tela cheia com degradê de leitura, QR Code e barra de carregamento.',
    defaultAccent: '#EA580C', defaultBackground: '#F1F5F9',
    dynamic: true, manualSocial: false, defaultDuration: 15, supportsImage: true, supportsQr: true,
    fields: [
      { key: 'portal', label: 'Portal', type: 'text', maxLength: 36, placeholder: 'JORNAL DA MANHÃ' },
      { key: 'rssUrl', label: 'URL do Feed RSS (opcional)', type: 'url', maxLength: 300, placeholder: 'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml' }
    ],
    defaults: { portal: 'JORNAL DA MANHÃ', rssUrl: '' }
  },
  {
    key: 'championship-standings',
    category: 'info',
    name: 'Campeonato · Tabela de Classificação',
    description: 'Classificação 100% automática via API (Brasileirão, Premier League, La Liga, Bundesliga, Ligue 1, Serie A) em 16:9 ou 9:16.',
    defaultAccent: '#15803D', defaultBackground: '#F6F7F2',
    dynamic: true, manualSocial: false, defaultDuration: 25, supportsImage: false, supportsQr: false,
    fields: [
      { key: 'league', label: 'Campeonato', type: 'select', options: ['Brasileirão Série A', 'Premier League', 'La Liga', 'Bundesliga', 'Ligue 1', 'Serie A (Itália)'], default: 'Brasileirão Série A' }
    ],
    defaults: { league: 'Brasileirão Série A' }
  },
  {
    key: 'lottery-super-sete',
    category: 'info',
    name: 'Loteria · Super Sete',
    description: 'Resultado 100% automático da Super Sete via API Loterias Caixa (concurso, 7 colunas, próximo sorteio e prêmio).',
    defaultAccent: '#5B8C1B', defaultBackground: '#F6F9F2',
    dynamic: true, manualSocial: false, defaultDuration: 10, supportsImage: false, supportsQr: false,
    fields: [],
    defaults: {}
  },
  {
    key: 'lottery-dupla-sena',
    category: 'info',
    name: 'Loteria · Dupla Sena',
    description: 'Resultado 100% automático da Dupla Sena via API Loterias Caixa (1º e 2º sorteios, próximo sorteio e prêmio).',
    defaultAccent: '#9F1239', defaultBackground: '#FBF5F6',
    dynamic: true, manualSocial: false, defaultDuration: 10, supportsImage: false, supportsQr: false,
    fields: [],
    defaults: {}
  },
  {
    key: 'lottery-federal',
    category: 'info',
    name: 'Loteria · Federal',
    description: 'Resultado 100% automático da Loteria Federal via API Loterias Caixa (1º ao 5º prêmio com bilhetes e valores).',
    defaultAccent: '#1D4ED8', defaultBackground: '#F4F7FB',
    dynamic: true, manualSocial: false, defaultDuration: 10, supportsImage: false, supportsQr: false,
    fields: [],
    defaults: {}
  }
];

function nowBrStrings() {
  const now = new Date();
  const weekday = now.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'America/Sao_Paulo' });
  const dayCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const shortDate = now.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
  const longDate = now.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', timeZone: 'America/Sao_Paulo' });
  const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' });
  return { weekday, dayCap, shortDate, longDate, time };
}

function progressBarSvg(W, H, color = '#EA580C', pct = 0.36) {
  const fillW = Math.round(W * pct);
  return `<rect x="0" y="${H - 8}" width="${W}" height="8" fill="#0F172A" fill-opacity="0.08"/>
    <rect x="0" y="${H - 8}" width="${fillW}" height="8" fill="${color}"/>`;
}

function weatherMiniIcon(type, cx, cy, r = 24) {
  if (type === 'sun') {
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#F59E0B"/><circle cx="${cx}" cy="${cy}" r="${Math.round(r * 0.72)}" fill="#FACC15"/>`;
  }
  if (type === 'partly') {
    return `<circle cx="${cx - 10}" cy="${cy - 8}" r="${Math.round(r * 0.75)}" fill="#F59E0B"/><path d="M${cx - 12} ${cy + 16}h30a12 12 0 0 0 1-24 16 16 0 0 0-30-3 11 11 0 0 0-1 27z" fill="#E2E8F0" stroke="#94A3B8" stroke-width="2"/>`;
  }
  if (type === 'rain') {
    return `<path d="M${cx - 16} ${cy + 8}h34a12 12 0 0 0 1-24 16 16 0 0 0-31-3 11 11 0 0 0-4 27z" fill="#CBD5E1" stroke="#64748B" stroke-width="2"/><line x1="${cx - 10}" y1="${cy + 14}" x2="${cx - 14}" y2="${cy + 26}" stroke="#3B82F6" stroke-width="4" stroke-linecap="round"/><line x1="${cx + 2}" y1="${cy + 14}" x2="${cx - 2}" y2="${cy + 26}" stroke="#3B82F6" stroke-width="4" stroke-linecap="round"/><line x1="${cx + 14}" y1="${cy + 14}" x2="${cx + 10}" y2="${cy + 26}" stroke="#3B82F6" stroke-width="4" stroke-linecap="round"/>`;
  }
  return `<path d="M${cx - 16} ${cy + 14}h34a12 12 0 0 0 1-24 16 16 0 0 0-31-3 11 11 0 0 0-4 27z" fill="#E2E8F0" stroke="#94A3B8" stroke-width="2"/>`;
}

async function renderEditorialTemplateSvg({ spec, fields, W, H, portrait, font, bg, accent, photoBuffer, qrBuffer, composites, overlays, ctx, xmlEscape, wrapLines, renderTextLines }) {
  const { weekday, dayCap, shortDate, longDate, time } = nowBrStrings();
  const isDefaultAccent = !accent || accent.toLowerCase() === '#2b6fd6';
  const isDefaultBg = !bg || bg.toLowerCase() === '#0b1324';
  const themeAccent = isDefaultAccent ? (spec.defaultAccent || '#EA580C') : accent;
  const themeBg = isDefaultBg ? (spec.defaultBackground || '#F8F7F4') : bg;
  const live = spec.dynamic ? await resolveEditorialLiveData(ctx, spec.key, fields) : null;

  if (spec.key === 'editorial-cultural-agenda') {
    const imgBox = portrait ? { x: 48, y: 120, w: W - 96, h: 420 } : { x: 56, y: 112, w: 610, h: 430 };
    if (photoBuffer) composites.push({ input: await ctx.sharp(photoBuffer).resize(imgBox.w, imgBox.h, { fit: 'cover' }).png().toBuffer(), left: imgBox.x, top: imgBox.y });
    const qrBox = qrBuffer ? (portrait ? { x: W - 180, y: H - 196, size: 132 } : { x: W - 190, y: H - 178, size: 132 }) : null;
    if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
    const rx = portrait ? 48 : 704;
    const ry = portrait ? 580 : 112;
    const rw = portrait ? W - 96 : W - 760;
    const titleLines = wrapLines(fields.eventTitle, portrait ? 18 : 16, 4);
    const artPlaceholder = photoBuffer ? '' : `<clipPath id="ec"><rect x="${imgBox.x}" y="${imgBox.y}" width="${imgBox.w}" height="${imgBox.h}" rx="18"/></clipPath><g clip-path="url(#ec)"><rect x="${imgBox.x}" y="${imgBox.y}" width="${imgBox.w}" height="${imgBox.h}" fill="#0F2933"/><polygon points="${imgBox.x},${imgBox.y + 220} ${imgBox.x + 260},${imgBox.y} ${imgBox.x + 360},${imgBox.y} ${imgBox.x},${imgBox.y + 320}" fill="#5D9AA8"/><polygon points="${imgBox.x + 120},${imgBox.y + imgBox.h} ${imgBox.x + 560},${imgBox.y} ${imgBox.x + 660},${imgBox.y} ${imgBox.x + 240},${imgBox.y + imgBox.h}" fill="#224C5A"/></g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <rect x="${portrait ? 48 : 56}" y="44" width="8" height="32" rx="4" fill="${themeAccent}"/>
      <text x="${portrait ? 70 : 78}" y="69" fill="#1E293B" font-family="${font}" font-size="25" font-weight="900" letter-spacing="1">${xmlEscape((fields.section || 'AGENDA CULTURAL').toUpperCase())}</text>
      <text x="${W - 186}" y="68" text-anchor="end" fill="#475569" font-family="${font}" font-size="22" font-weight="600">${xmlEscape(`${dayCap}, ${shortDate}`)}</text>
      <text x="${W - 56}" y="69" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="26" font-weight="900">${xmlEscape(time)}</text>
      ${artPlaceholder}
      <rect x="${rx}" y="${ry}" width="${rw}" height="128" rx="14" fill="${themeAccent}"/>
      <text x="${rx + 28}" y="${ry + 44}" fill="#FDE8E4" font-family="${font}" font-size="22" font-weight="800" letter-spacing="1">${xmlEscape((fields.weekday || 'SEXTA-FEIRA').toUpperCase())}</text>
      <text x="${rx + 28}" y="${ry + 104}" fill="#FFFFFF" font-family="${font}" font-size="54" font-weight="900">${xmlEscape((fields.dateBadge || '08 DE JAN').toUpperCase())}</text>
      ${renderTextLines(titleLines, rx, ry + 188, 56, `fill="#111827" font-family="${font}" font-size="${portrait ? 42 : 46}" font-weight="900"`)}
      <rect x="${portrait ? 48 : 56}" y="${H - 122}" width="54" height="54" rx="14" fill="#0F172A"/>
      <circle cx="${(portrait ? 48 : 56) + 27}" cy="${H - 99}" r="8" fill="#FFFFFF"/>
      <text x="${(portrait ? 48 : 56) + 72}" y="${H - 98}" fill="#0F172A" font-family="${font}" font-size="26" font-weight="800">${xmlEscape(fields.venue || 'Local')}</text>
      <text x="${(portrait ? 48 : 56) + 72}" y="${H - 68}" fill="#64748B" font-family="${font}" font-size="22">${xmlEscape(fields.neighborhood || '')}</text>
      ${qrBox ? `<text x="${qrBox.x - 18}" y="${qrBox.y + 62}" text-anchor="end" fill="#334155" font-family="${font}" font-size="22" font-weight="700">Aponte a</text><text x="${qrBox.x - 18}" y="${qrBox.y + 90}" text-anchor="end" fill="#334155" font-family="${font}" font-size="22" font-weight="700">câmera</text><rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="14" fill="#FFFFFF"/>` : ''}
      ${progressBarSvg(W, H, themeAccent, 0.42)}
    </svg>`;
  }

  if (spec.key === 'commodities-terminal') {
    const fin = live?.financial;
    const rows = [
      { name: 'Ouro', unit: 'onça', price: 'US$ 2.650,50', delta: '+1,94%' },
      { name: 'Prata', unit: 'onça', price: 'US$ 31,20', delta: '+0,84%' },
      { name: 'Petróleo Brent', unit: 'barril', price: 'US$ 74,35', delta: '-0,62%' },
      { name: 'Soja', unit: 'bushel', price: 'US$ 10,45', delta: '-0,43%' },
      { name: 'Milho', unit: 'bushel', price: 'US$ 4,52', delta: '+0,35%' },
      { name: 'Dólar', unit: 'comercial', price: fin?.dollar || 'R$ 5,50', delta: fin?.dollarVar || '-0,28%' },
      { name: 'Euro', unit: 'comercial', price: fin?.euro || 'R$ 5,92', delta: fin?.euroVar || '+0,17%' },
      { name: 'Bitcoin', unit: 'BRL', price: fin?.btc || 'R$ 490.000', delta: fin?.btcVar || '+1,80%' }
    ];
    const feat = fin ? { name: 'Dólar Comercial', unit: 'cotação ao vivo', price: fin.dollar, brl: `Euro ${fin.euro} · Libra ${fin.gbp}`, delta: fin.dollarVar, period: fin.btcVar } : { name: 'Ouro', unit: 'onça', price: 'US$ 2.650,50', brl: 'R$ 14.577,75', delta: '+1,94%', period: '+6,02%' };
    const leftW = portrait ? W - 80 : 700;
    const leftX = portrait ? 40 : 44;
    const listX = portrait ? 40 : 770;
    const listW = portrait ? W - 80 : W - 814;
    const listY = portrait ? 640 : 104;
    const rowH = portrait ? 72 : 70;
    const rowsSvg = rows.map((r, i) => {
      const ry = listY + i * rowH;
      const neg = r.delta.startsWith('-');
      const dc = neg ? '#EF4444' : themeAccent;
      return `<rect x="${listX}" y="${ry}" width="${listW}" height="${rowH - 6}" rx="10" fill="#13221C" fill-opacity="${i === 0 ? '0.95' : '0.55'}"/>
        <text x="${listX + 18}" y="${ry + 30}" fill="#F8FAFC" font-family="${font}" font-size="21" font-weight="800">${xmlEscape(r.name)}</text>
        <text x="${listX + 18}" y="${ry + 52}" fill="#64748B" font-family="${font}" font-size="16">${xmlEscape(r.unit)}</text>
        <polyline points="${listX + 190},${ry + 44} ${listX + 210},${ry + 32} ${listX + 228},${ry + 40} ${listX + 248},${ry + (neg ? 46 : 22)} ${listX + 268},${ry + (neg ? 50 : 18)}" fill="none" stroke="#EAB308" stroke-width="2.5" stroke-linecap="round"/>
        <text x="${listX + listW - 18}" y="${ry + 28}" text-anchor="end" fill="#FFFFFF" font-family="${font}" font-size="21" font-weight="800">${xmlEscape(r.price)}</text>
        <rect x="${listX + listW - 104}" y="${ry + 36}" width="86" height="22" rx="6" fill="${dc}" fill-opacity="0.22"/>
        <text x="${listX + listW - 61}" y="${ry + 52}" text-anchor="middle" fill="${dc}" font-family="${font}" font-size="15" font-weight="800">${xmlEscape(r.delta)}</text>`;
    }).join('');
    const negMain = String(feat.delta || '').startsWith('-');
    const mainDc = negMain ? '#EF4444' : themeAccent;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <text x="${leftX}" y="68" fill="#FFFFFF" font-family="${font}" font-size="34" font-weight="900">${xmlEscape(fields.title || 'Commodities')}</text>
      <text x="${W - 44}" y="52" text-anchor="end" fill="#FFFFFF" font-family="${font}" font-size="28" font-weight="900">${xmlEscape(time)}</text>
      <text x="${W - 44}" y="78" text-anchor="end" fill="#94A3B8" font-family="${font}" font-size="17">${xmlEscape(`${weekday}, ${longDate}`)}</text>
      <rect x="${leftX}" y="104" width="${leftW}" height="${portrait ? 510 : 562}" rx="18" fill="#10211B" stroke="#1E3A2F"/>
      <text x="${leftX + 30}" y="158" fill="#FACC15" font-family="${font}" font-size="32" font-weight="900">${xmlEscape(feat.name)}</text>
      <text x="${leftX + 30}" y="186" fill="#94A3B8" font-family="${font}" font-size="19">${xmlEscape(feat.unit)}</text>
      <rect x="${leftX + leftW - 196}" y="128" width="166" height="44" rx="10" fill="${mainDc}"/>
      <text x="${leftX + leftW - 113}" y="158" text-anchor="middle" fill="#052E16" font-family="${font}" font-size="24" font-weight="900">${xmlEscape(feat.delta)}</text>
      <text x="${leftX + 30}" y="264" fill="#FFFFFF" font-family="${font}" font-size="60" font-weight="900">${xmlEscape(feat.price)}</text>
      <text x="${leftX + 30}" y="304" fill="#94A3B8" font-family="${font}" font-size="22">${xmlEscape(feat.brl)}</text>
      <text x="${leftX + leftW - 30}" y="256" text-anchor="end" fill="#E2E8F0" font-family="${font}" font-size="28" font-weight="800">${xmlEscape(feat.period)}</text>
      <text x="${leftX + leftW - 30}" y="284" text-anchor="end" fill="#94A3B8" font-family="${font}" font-size="18">no período</text>
      <path d="M${leftX + 30} 510 L${leftX + 120} 490 L${leftX + 210} 440 L${leftX + 310} 472 L${leftX + 430} 388 L${leftX + 540} 398 L${leftX + leftW - 30} 348 L${leftX + leftW - 30} 530 L${leftX + 30} 530 Z" fill="#EAB308" fill-opacity="0.16"/>
      <polyline points="${leftX + 30},510 ${leftX + 120},490 ${leftX + 210},440 ${leftX + 310},472 ${leftX + 430},388 ${leftX + 540},398 ${leftX + leftW - 30},348" fill="none" stroke="#EAB308" stroke-width="4" stroke-linecap="round"/>
      ${rowsSvg}
      ${progressBarSvg(W, H, themeAccent, 0.45)}
    </svg>`;
  }

  if (spec.key === 'financial-market-day') {
    const fin = live?.financial;
    const newsItem = live?.news?.items?.[0];
    const leftVal = fin?.euro || 'R$ 5,92';
    const leftPos = !String(fin?.euroVar || '+0,17%').startsWith('-');
    const rightVal = fin?.dollar || 'R$ 5,42';
    const rightPos = !String(fin?.dollarVar || '+0,24%').startsWith('-');
    const padX = portrait ? 44 : 56;
    const cardW = portrait ? W - padX * 2 : Math.floor((W - padX * 2 - 28) / 2);
    const cardY = 122;
    const cardH = portrait ? 230 : 286;
    const newsY = portrait ? 630 : 440;
    const newsH = portrait ? 380 : 226;
    const thumbBox = portrait ? null : { x: W - padX - 280, y: newsY, w: 280, h: newsH };
    if (photoBuffer && thumbBox) composites.push({ input: await ctx.sharp(photoBuffer).resize(thumbBox.w, thumbBox.h, { fit: 'cover' }).png().toBuffer(), left: thumbBox.x, top: thumbBox.y });
    const qrBox = qrBuffer ? (portrait ? { x: W - padX - 150, y: newsY + newsH - 160, size: 132 } : { x: W - padX - 440, y: newsY + 34, size: 136 }) : null;
    if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
    const c1 = leftPos ? '#16A34A' : '#DC2626';
    const c2 = rightPos ? '#16A34A' : '#DC2626';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <rect x="${padX}" y="38" width="8" height="44" rx="4" fill="${themeAccent}"/>
      <text x="${padX + 22}" y="60" fill="#0F172A" font-family="${font}" font-size="24" font-weight="900">${xmlEscape((fields.brandTitle || 'JORNAL DA MANHÃ').toUpperCase())}</text>
      <text x="${padX + 22}" y="84" fill="#64748B" font-family="${font}" font-size="18">Cotações ao vivo via API</text>
      <text x="${W - 190}" y="58" text-anchor="end" fill="#475569" font-family="${font}" font-size="18">${xmlEscape(weekday)}</text>
      <text x="${W - 190}" y="80" text-anchor="end" fill="#475569" font-family="${font}" font-size="18" font-weight="700">${xmlEscape(longDate)}</text>
      <text x="${W - padX}" y="72" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="30" font-weight="900">${xmlEscape(time)}</text>
      <rect x="${padX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="18" fill="#FFFFFF" stroke="#E2E8F0"/>
      <rect x="${padX}" y="${cardY + cardH - 6}" width="${cardW}" height="6" rx="3" fill="${c1}"/>
      <text x="${padX + 34}" y="${cardY + 62}" fill="#64748B" font-family="${font}" font-size="24" font-weight="800">EURO COMERCIAL</text>
      <circle cx="${padX + cardW - 56}" cy="${cardY + 56}" r="22" fill="${c1}" fill-opacity="0.16"/>
      <text x="${padX + cardW - 56}" y="${cardY + 65}" text-anchor="middle" fill="${c1}" font-family="${font}" font-size="26" font-weight="900">${leftPos ? '↑' : '↓'}</text>
      <text x="${padX + 34}" y="${cardY + 190}" fill="#0F172A" font-family="${font}" font-size="76" font-weight="900">${xmlEscape(leftVal)}</text>
      <rect x="${portrait ? padX : padX + cardW + 28}" y="${portrait ? cardY + cardH + 20 : cardY}" width="${cardW}" height="${cardH}" rx="18" fill="#FFFFFF" stroke="#E2E8F0"/>
      <rect x="${portrait ? padX : padX + cardW + 28}" y="${(portrait ? cardY + cardH + 20 : cardY) + cardH - 6}" width="${cardW}" height="6" rx="3" fill="${c2}"/>
      <text x="${(portrait ? padX : padX + cardW + 28) + 34}" y="${(portrait ? cardY + cardH + 20 : cardY) + 62}" fill="#64748B" font-family="${font}" font-size="24" font-weight="800">DÓLAR COMERCIAL</text>
      <circle cx="${(portrait ? padX : padX + cardW + 28) + cardW - 56}" cy="${(portrait ? cardY + cardH + 20 : cardY) + 56}" r="22" fill="${c2}" fill-opacity="0.16"/>
      <text x="${(portrait ? padX : padX + cardW + 28) + cardW - 56}" y="${(portrait ? cardY + cardH + 20 : cardY) + 65}" text-anchor="middle" fill="${c2}" font-family="${font}" font-size="26" font-weight="900">${rightPos ? '↑' : '↓'}</text>
      <text x="${(portrait ? padX : padX + cardW + 28) + 34}" y="${(portrait ? cardY + cardH + 20 : cardY) + 190}" fill="#0F172A" font-family="${font}" font-size="76" font-weight="900">${xmlEscape(rightVal)}</text>
      <rect x="${padX}" y="${newsY}" width="${W - padX * 2}" height="${newsH}" rx="18" fill="#FFFFFF" stroke="#E2E8F0"/>
      <rect x="${padX + 28}" y="${newsY + 24}" width="136" height="30" rx="8" fill="${themeAccent}"/>
      <text x="${padX + 96}" y="${newsY + 45}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="16" font-weight="900">${xmlEscape((newsItem?.category || 'MERCADO').slice(0, 12).toUpperCase())}</text>
      ${renderTextLines(wrapLines(newsItem?.title || 'Acompanhe as principais notícias econômicas e de cidades em tempo real', portrait ? 24 : 34, 2), padX + 28, newsY + 92, 38, `fill="#0F172A" font-family="${font}" font-size="30" font-weight="900"`)}
      <text x="${padX + 28}" y="${newsY + 174}" fill="#475569" font-family="${font}" font-size="20">${xmlEscape(String(newsItem?.summary || 'Atualização automática integrada via feed RSS e API financeira.').slice(0, 62))}</text>
      <text x="${padX + 28}" y="${newsY + 204}" fill="#94A3B8" font-family="${font}" font-size="17" font-weight="700">${xmlEscape(`${live?.news?.portal || 'Agência Brasil'} · ${shortDate} · ${time}`)}</text>
      ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="12" fill="#FFFFFF" stroke="#E2E8F0"/>` : ''}
      ${progressBarSvg(W, H, themeAccent, 0.34)}
    </svg>`;
  }

  if (spec.key === 'weather-horizon-light') {
    const wLive = live?.weather;
    const cityLabel = wLive?.city || fields.city || 'Salvador · BA';
    const curTemp = wLive?.temp || '27°C';
    const curCond = wLive?.condition || 'Ensolarado';
    const curIcon = wLive?.iconType || 'sun';
    const curMax = wLive?.max || '31°C';
    const curMin = wLive?.min || '23°C';
    const curRain = wLive?.rain || '5%';
    const days = wLive?.days?.length ? wLive.days : [
      { day: 'QUA', max: '30°C', min: '23°C', desc: 'Parcialmente nublado · 20%', type: 'partly' },
      { day: 'QUI', max: '28°C', min: '22°C', desc: 'Nublado · 40%', type: 'cloud' },
      { day: 'SEX', max: '26°C', min: '21°C', desc: 'Chuva forte · 85%', type: 'rain' },
      { day: 'SÁB', max: '30°C', min: '22°C', desc: 'Ensolarado · 10%', type: 'sun' }
    ];
    const padX = portrait ? 44 : 56;
    const cols = portrait ? 2 : 4;
    const cardW = Math.floor((W - padX * 2 - (cols - 1) * 20) / cols);
    const cardY = portrait ? 560 : 418;
    const cardH = portrait ? 230 : 210;
    const cardsSvg = days.map((d, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const cx = padX + col * (cardW + 20);
      const cy = cardY + row * (cardH + 20);
      return `<rect x="${cx}" y="${cy}" width="${cardW}" height="${cardH}" rx="18" fill="#FFFFFF" stroke="#E2E8F0"/>
        <text x="${cx + 22}" y="${cy + 38}" fill="${themeAccent}" font-family="${font}" font-size="20" font-weight="900">${xmlEscape(d.day.toUpperCase())}</text>
        ${weatherMiniIcon(d.type, cx + 56, cy + 104, 26)}
        <text x="${cx + 114}" y="${cy + 104}" fill="#0F172A" font-family="${font}" font-size="36" font-weight="900">${xmlEscape(d.max)}</text>
        <text x="${cx + 114}" y="${cy + 136}" fill="#64748B" font-family="${font}" font-size="24" font-weight="700">${xmlEscape(d.min)}</text>
        <text x="${cx + 22}" y="${cy + cardH - 22}" fill="#64748B" font-family="${font}" font-size="16">${xmlEscape(String(d.desc || '').slice(0, 26))}</text>`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <rect x="${padX}" y="38" width="8" height="44" rx="4" fill="${themeAccent}"/>
      <text x="${padX + 22}" y="60" fill="#0F172A" font-family="${font}" font-size="24" font-weight="900">PREVISÃO DO TEMPO</text>
      <text x="${padX + 22}" y="84" fill="#64748B" font-family="${font}" font-size="20">${xmlEscape(cityLabel)}</text>
      <text x="${W - 190}" y="58" text-anchor="end" fill="#475569" font-family="${font}" font-size="18">${xmlEscape(weekday)}</text>
      <text x="${W - 190}" y="80" text-anchor="end" fill="#475569" font-family="${font}" font-size="18" font-weight="700">${xmlEscape(longDate)}</text>
      <text x="${W - padX}" y="72" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="32" font-weight="900">${xmlEscape(time)}</text>
      ${weatherMiniIcon(curIcon, portrait ? 180 : 320, portrait ? 250 : 254, 74)}
      <text x="${portrait ? 310 : 450}" y="${portrait ? 290 : 292}" fill="#0F172A" font-family="${font}" font-size="112" font-weight="900">${xmlEscape(curTemp)}</text>
      <rect x="${portrait ? 44 : 746}" y="${portrait ? 380 : 186}" width="88" height="28" rx="6" fill="${themeAccent}"/>
      <text x="${(portrait ? 44 : 746) + 44}" y="${(portrait ? 380 : 186) + 20}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="15" font-weight="900">AGORA</text>
      <text x="${(portrait ? 44 : 746) + 102}" y="${(portrait ? 380 : 186) + 21}" fill="#475569" font-family="${font}" font-size="20" font-weight="700">${xmlEscape(dayCap)}</text>
      <text x="${portrait ? 44 : 746}" y="${portrait ? 444 : 254}" fill="#0F172A" font-family="${font}" font-size="34" font-weight="800">${xmlEscape(curCond)}</text>
      <text x="${portrait ? 44 : 746}" y="${portrait ? 486 : 296}" fill="#64748B" font-family="${font}" font-size="17" font-weight="800">MÁXIMA</text>
      <text x="${portrait ? 44 : 746}" y="${portrait ? 522 : 332}" fill="#0F172A" font-family="${font}" font-size="28" font-weight="900">${xmlEscape(curMax)}</text>
      <text x="${(portrait ? 44 : 746) + 120}" y="${portrait ? 486 : 296}" fill="#64748B" font-family="${font}" font-size="17" font-weight="800">MÍNIMA</text>
      <text x="${(portrait ? 44 : 746) + 120}" y="${portrait ? 522 : 332}" fill="#0F172A" font-family="${font}" font-size="28" font-weight="900">${xmlEscape(curMin)}</text>
      <text x="${(portrait ? 44 : 746) + 240}" y="${portrait ? 486 : 296}" fill="#64748B" font-family="${font}" font-size="17" font-weight="800">CHUVA</text>
      <text x="${(portrait ? 44 : 746) + 240}" y="${portrait ? 522 : 332}" fill="#0F172A" font-family="${font}" font-size="28" font-weight="900">${xmlEscape(curRain)}</text>
      ${cardsSvg}
      <text x="${padX}" y="${H - 28}" fill="#64748B" font-family="${font}" font-size="17">Fonte: ${xmlEscape(wLive?.source || 'Open-Meteo')} · Atualizado ${xmlEscape(`${shortDate} ${wLive?.fetchedAt || time}`)}</text>
      ${progressBarSvg(W, H, themeAccent, 0.32)}
    </svg>`;
  }

  if (spec.key === 'news-frontpage-light') {
    const newsItem = live?.news?.items?.[0];
    if (photoBuffer) composites.push({ input: await ctx.sharp(photoBuffer).resize(W, H, { fit: 'cover' }).png().toBuffer(), left: 0, top: 0 });
    const qrBox = qrBuffer ? { x: W - 196, y: H - 208, size: 144 } : null;
    if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
    const padX = portrait ? 48 : 64;
    const headLines = wrapLines(newsItem?.title || 'Primavera leva flores aos parques da cidade', portrait ? 18 : 20, 3);
    const sumLines = wrapLines(newsItem?.summary || 'Atualização automática de notícias em tempo real via feed RSS integrado.', portrait ? 30 : 32, 4);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs>
        <linearGradient id="fp" x1="0" y1="0" x2="${portrait ? '0' : '1'}" y2="${portrait ? '1' : '0'}">
          <stop offset="0%" stop-color="${themeBg}" stop-opacity="1"/>
          <stop offset="48%" stop-color="${themeBg}" stop-opacity="0.96"/>
          <stop offset="68%" stop-color="${themeBg}" stop-opacity="${photoBuffer ? '0.2' : '0.85'}"/>
          <stop offset="100%" stop-color="#0F172A" stop-opacity="${photoBuffer ? '0.15' : '0.35'}"/>
        </linearGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#fp)"/>
      <rect x="${padX}" y="40" width="8" height="44" rx="4" fill="${themeAccent}"/>
      <text x="${padX + 22}" y="62" fill="#0F172A" font-family="${font}" font-size="24" font-weight="900">${xmlEscape((fields.portal || live?.news?.portal || 'JORNAL DA MANHÃ').toUpperCase())}</text>
      <text x="${padX + 22}" y="86" fill="#64748B" font-family="${font}" font-size="18">Notícias ao vivo via RSS</text>
      <text x="${W - 190}" y="58" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="18" font-weight="700">${xmlEscape(weekday)}</text>
      <text x="${W - 190}" y="80" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="18" font-weight="700">${xmlEscape(longDate)}</text>
      <text x="${W - padX}" y="72" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="30" font-weight="900">${xmlEscape(time)}</text>
      <rect x="${padX}" y="156" width="164" height="38" rx="8" fill="${themeAccent}"/>
      <text x="${padX + 82}" y="182" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="18" font-weight="900">${xmlEscape((newsItem?.category || 'CIDADES').slice(0, 14).toUpperCase())}</text>
      ${renderTextLines(headLines, padX, 256, 56, `fill="#0F172A" font-family="${font}" font-size="${portrait ? 44 : 48}" font-weight="900"`)}
      ${renderTextLines(sumLines, padX, 256 + headLines.length * 56 + 34, 36, `fill="#334155" font-family="${font}" font-size="25"`)}
      <text x="${padX}" y="${H - 42}" fill="#475569" font-family="${font}" font-size="20" font-weight="700">${xmlEscape(`${live?.news?.portal || 'Agência Brasil'} · ${shortDate} · ${time}`)}</text>
      ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="14" fill="#FFFFFF"/>` : ''}
      ${progressBarSvg(W, H, themeAccent, 0.34)}
    </svg>`;
  }

  if (spec.key === 'horoscope-editorial-v') {
    const cx = Math.round(W / 2);
    const ringY = portrait ? 440 : 300;
    const ringR = portrait ? 180 : 120;
    const lines = wrapLines(fields.prediction, portrait ? 34 : 52, 5);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <text x="56" y="76" fill="#1E293B" font-family="${font}" font-size="24" font-weight="900" letter-spacing="4">HORÓSCOPO</text>
      <text x="${W - 56}" y="76" text-anchor="end" fill="${themeAccent}" font-family="${font}" font-size="22" font-weight="700">${xmlEscape((fields.dateLabel || longDate).toUpperCase())}</text>
      <line x1="56" y1="104" x2="${W - 56}" y2="104" stroke="${themeAccent}" stroke-opacity="0.45" stroke-width="2"/>
      <circle cx="${cx}" cy="${ringY}" r="${ringR}" fill="none" stroke="${themeAccent}" stroke-opacity="0.55" stroke-width="2.5"/>
      <circle cx="${cx}" cy="${ringY}" r="${Math.round(ringR * 0.78)}" fill="none" stroke="${themeAccent}" stroke-opacity="0.45" stroke-width="1.5" stroke-dasharray="6 10"/>
      <text x="${cx}" y="${ringY + 42}" text-anchor="middle" fill="${themeAccent}" font-family="Georgia, serif" font-size="${portrait ? 128 : 96}" font-weight="700">${xmlEscape(fields.symbol || '♈')}</text>
      <text x="${cx}" y="${ringY + ringR + 82}" text-anchor="middle" fill="#1E293B" font-family="Georgia, serif" font-size="${portrait ? 64 : 54}" font-style="italic" font-weight="700">${xmlEscape(fields.sign || 'Áries')}</text>
      <polygon points="${cx},${ringY + ringR + 104} ${cx - 16},${ringY + ringR + 132} ${cx + 16},${ringY + ringR + 132}" fill="none" stroke="${themeAccent}" stroke-width="2.5"/>
      ${renderTextLines(lines, cx, ringY + ringR + 190, 38, `text-anchor="middle" fill="#334155" font-family="${font}" font-size="26"`)}
      <line x1="56" y1="${H - 86}" x2="${W - 56}" y2="${H - 86}" stroke="${themeAccent}" stroke-opacity="0.45" stroke-width="2"/>
      <text x="${cx}" y="${H - 42}" text-anchor="middle" fill="${themeAccent}" font-family="Georgia, serif" font-size="24" font-style="italic">${xmlEscape(fields.footerNote || 'o que os astros dizem hoje')}</text>
      ${progressBarSvg(W, H, themeAccent, 0.35)}
    </svg>`;
  }

  if (spec.key === 'soap-opera-aurora-v') {
    const imgBox = portrait ? { x: 48, y: 120, w: W - 96, h: 640 } : { x: 64, y: 108, w: 580, h: 520 };
    if (photoBuffer) composites.push({ input: await ctx.sharp(photoBuffer).resize(imgBox.w, imgBox.h, { fit: 'cover' }).png().toBuffer(), left: imgBox.x, top: imgBox.y });
    const card = portrait ? { x: 76, y: 690, w: W - 152, h: 480 } : { x: 580, y: 164, w: W - 644, h: 410 };
    const qrBox = qrBuffer ? { x: card.x + card.w - 166, y: card.y + card.h - 166, size: 132 } : null;
    if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
    const lines = wrapLines(fields.headline, portrait ? 19 : 22, 4);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs><linearGradient id="sa" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FCE7F3"/><stop offset="50%" stop-color="#E9D5FF"/><stop offset="100%" stop-color="#FFEDD5"/></linearGradient></defs>
      <rect width="${W}" height="${H}" fill="url(#sa)"/>
      <text x="52" y="76" fill="#1E293B" font-family="${font}" font-size="28" font-weight="900">${xmlEscape(fields.kicker || 'Novelas')}</text>
      <text x="${W - 52}" y="76" text-anchor="end" fill="#475569" font-family="${font}" font-size="22" font-weight="600">${xmlEscape(fields.dateLabel || longDate)}</text>
      ${photoBuffer ? '' : `<rect x="${imgBox.x}" y="${imgBox.y}" width="${imgBox.w}" height="${imgBox.h}" rx="28" fill="#A67670" fill-opacity="0.72"/>`}
      <rect x="${card.x}" y="${card.y}" width="${card.w}" height="${card.h}" rx="28" fill="#FFFFFF" fill-opacity="0.94"/>
      <rect x="${card.x + 40}" y="${card.y + 42}" width="68" height="6" rx="3" fill="#E11D48"/>
      ${renderTextLines(lines, card.x + 40, card.y + 106, 50, `fill="#0F172A" font-family="${font}" font-size="${portrait ? 38 : 40}" font-weight="900"`)}
      <text x="${card.x + 40}" y="${card.y + card.h - 76}" fill="#0F172A" font-family="${font}" font-size="22" font-weight="800">Aponte a câmera</text>
      <text x="${card.x + 40}" y="${card.y + card.h - 46}" fill="#64748B" font-family="${font}" font-size="20">e leia a matéria</text>
      ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="14" fill="#FFFFFF" stroke="#E2E8F0"/>` : ''}
      ${progressBarSvg(W, H, '#E11D48', 0.35)}
    </svg>`;
  }

  if (spec.key === 'horoscope-aurora-v') {
    const cx = Math.round(W / 2);
    const card = portrait ? { x: 64, y: 150, w: W - 128, h: H - 250 } : { x: 180, y: 110, w: W - 360, h: H - 180 };
    const orbY = portrait ? 380 : 250;
    const orbR = portrait ? 140 : 96;
    const lines = wrapLines(fields.prediction, portrait ? 28 : 46, 5);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs><linearGradient id="ha" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#DBEAFE"/><stop offset="50%" stop-color="#EDE9FE"/><stop offset="100%" stop-color="#FFEDD5"/></linearGradient></defs>
      <rect width="${W}" height="${H}" fill="url(#ha)"/>
      <text x="52" y="76" fill="#1E293B" font-family="${font}" font-size="28" font-weight="900">Horóscopo</text>
      <text x="${W - 52}" y="76" text-anchor="end" fill="#475569" font-family="${font}" font-size="22" font-weight="600">${xmlEscape(fields.dateLabel || longDate)}</text>
      <rect x="${card.x}" y="${card.y}" width="${card.w}" height="${card.h}" rx="32" fill="#FFFFFF" fill-opacity="0.88" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="${cx}" cy="${orbY}" r="${orbR}" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
      <polyline points="${cx - 72},${orbY + 12} ${cx - 10},${orbY - 8} ${cx + 38},${orbY - 18} ${cx + 76},${orbY - 2}" fill="none" stroke="#4F46E5" stroke-width="4" stroke-linecap="round"/>
      <circle cx="${cx - 72}" cy="${orbY + 12}" r="6" fill="#4F46E5"/><circle cx="${cx - 10}" cy="${orbY - 8}" r="8" fill="#4F46E5"/><circle cx="${cx + 38}" cy="${orbY - 18}" r="8" fill="#4F46E5"/><circle cx="${cx + 76}" cy="${orbY - 2}" r="6" fill="#4F46E5"/>
      <text x="${cx}" y="${orbY + orbR + 82}" text-anchor="middle" fill="#1E293B" font-family="${font}" font-size="${portrait ? 60 : 50}" font-weight="900">${xmlEscape(fields.sign || 'Áries')}</text>
      <rect x="${cx - 32}" y="${orbY + orbR + 100}" width="64" height="5" rx="2.5" fill="#4F46E5"/>
      ${renderTextLines(lines, cx, orbY + orbR + 162, 38, `text-anchor="middle" fill="#334155" font-family="${font}" font-size="26"`)}
      ${progressBarSvg(W, H, '#4F46E5', 0.35)}
    </svg>`;
  }

  if (spec.key === 'notice-alert-light') {
    const padX = portrait ? 52 : 76;
    const box = portrait ? { x: Math.round((W - 260) / 2), y: 200, s: 260 } : { x: padX, y: 210, s: 310 };
    const tx = portrait ? 52 : 444;
    const ty = portrait ? 540 : 256;
    const msgLines = wrapLines(fields.message, portrait ? 28 : 34, 4);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <rect x="${padX}" y="42" width="8" height="36" rx="4" fill="${themeAccent}"/>
      <text x="${padX + 22}" y="69" fill="#0F172A" font-family="${font}" font-size="24" font-weight="900" letter-spacing="1">${xmlEscape((fields.tag || 'COMUNICADO').toUpperCase())}</text>
      <text x="${W - 190}" y="58" text-anchor="end" fill="#475569" font-family="${font}" font-size="18">${xmlEscape(weekday)}</text>
      <text x="${W - 190}" y="80" text-anchor="end" fill="#475569" font-family="${font}" font-size="18" font-weight="700">${xmlEscape(longDate)}</text>
      <text x="${W - padX}" y="72" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="30" font-weight="900">${xmlEscape(time)}</text>
      <rect x="${box.x}" y="${box.y}" width="${box.s}" height="${box.s}" rx="34" fill="${themeAccent}"/>
      <circle cx="${box.x + box.s / 2}" cy="${box.y + box.s / 2}" r="${Math.round(box.s * 0.34)}" fill="none" stroke="#FFFFFF" stroke-opacity="0.32" stroke-width="6"/>
      <polygon points="${box.x + box.s / 2},${box.y + 62} ${box.x + box.s - 66},${box.y + box.s - 72} ${box.x + 66},${box.y + box.s - 72}" fill="#FFFFFF"/>
      <rect x="${box.x + box.s / 2 - 8}" y="${box.y + 122}" width="16" height="58" rx="8" fill="${themeAccent}"/>
      <circle cx="${box.x + box.s / 2}" cy="${box.y + box.s - 94}" r="10" fill="${themeAccent}"/>
      <text x="${tx}" y="${ty - 64}" fill="${themeAccent}" font-family="${font}" font-size="22" font-weight="900" letter-spacing="1">${xmlEscape((fields.dateKicker || `${dayCap}, ${longDate}`).toUpperCase())}</text>
      <text x="${tx}" y="${ty + 10}" fill="#0F172A" font-family="${font}" font-size="${portrait ? 44 : 52}" font-weight="900">${xmlEscape(fields.title || 'Aviso aos colaboradores')}</text>
      <rect x="${tx}" y="${ty + 44}" width="88" height="6" rx="3" fill="${themeAccent}"/>
      ${renderTextLines(msgLines, tx, ty + 112, 42, `fill="#334155" font-family="${font}" font-size="30" font-weight="500"`)}
      ${progressBarSvg(W, H, themeAccent, 0.34)}
    </svg>`;
  }

  if (spec.key === 'cinema-now-showing') {
    const padX = portrait ? 44 : 56;
    const poster = portrait ? { x: padX, y: 112, w: W - padX * 2, h: 420 } : { x: padX, y: 112, w: 690, h: 396 };
    if (photoBuffer) composites.push({ input: await ctx.sharp(photoBuffer).resize(poster.w, poster.h, { fit: 'cover' }).png().toBuffer(), left: poster.x, top: poster.y });
    const rx = portrait ? padX : 782;
    const ry = portrait ? 580 : 148;
    const titleLines = wrapLines(fields.title, portrait ? 18 : 14, 3);
    const synLines = wrapLines(fields.synopsis, portrait ? 34 : 48, 3);
    const artSvg = photoBuffer ? '' : `<rect x="${poster.x}" y="${poster.y}" width="${poster.w}" height="${poster.h}" rx="20" fill="#2A1B47"/><circle cx="${poster.x + poster.w * 0.68}" cy="${poster.y + poster.h * 0.48}" r="76" fill="#FDE68A"/><polygon points="${poster.x},${poster.y + poster.h} ${poster.x + 210},${poster.y + 160} ${poster.x + 420},${poster.y + poster.h}" fill="#58285F"/><polygon points="${poster.x + 240},${poster.y + poster.h} ${poster.x + 480},${poster.y + 130} ${poster.x + poster.w},${poster.y + poster.h}" fill="#7C3465"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="#FAF7F0"/>
      <circle cx="${padX + 8}" cy="58" r="6" fill="#D97706"/>
      <text x="${padX + 26}" y="67" fill="#B45309" font-family="${font}" font-size="22" font-weight="900" letter-spacing="2">EM CARTAZ</text>
      <text x="${W - 146}" y="66" text-anchor="end" fill="#475569" font-family="${font}" font-size="21" font-weight="600">${xmlEscape(`${dayCap}, ${shortDate}`)}</text>
      <text x="${W - padX}" y="67" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="26" font-weight="900">${xmlEscape(time)}</text>
      ${artSvg}
      ${renderTextLines(titleLines, rx, ry + 32, 54, `fill="#111827" font-family="${font}" font-size="${portrait ? 44 : 48}" font-weight="900"`)}
      <text x="${rx}" y="${ry + 32 + titleLines.length * 54 + 14}" fill="#64748B" font-family="${font}" font-size="24" font-weight="600">${xmlEscape(fields.originalTitle || '')}</text>
      <rect x="${rx}" y="${ry + 32 + titleLines.length * 54 + 34}" width="64" height="34" rx="8" fill="#C2410C"/>
      <text x="${rx + 32}" y="${ry + 32 + titleLines.length * 54 + 58}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="20" font-weight="900">${xmlEscape(fields.rating || '10')}</text>
      <text x="${rx + 82}" y="${ry + 32 + titleLines.length * 54 + 58}" fill="#1E293B" font-family="${font}" font-size="22" font-weight="700">${xmlEscape(fields.meta || '112 min · Aventura')}</text>
      <rect x="${rx}" y="${ry + 32 + titleLines.length * 54 + 86}" width="136" height="106" rx="14" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="${rx + 22}" y="${ry + 32 + titleLines.length * 54 + 120}" fill="#64748B" font-family="${font}" font-size="18" font-weight="800">SALA</text>
      <text x="${rx + 22}" y="${ry + 32 + titleLines.length * 54 + 174}" fill="#0F172A" font-family="${font}" font-size="44" font-weight="900">${xmlEscape(fields.room || '3')}</text>
      <rect x="${rx + 154}" y="${ry + 32 + titleLines.length * 54 + 86}" width="206" height="106" rx="14" fill="#EAB308"/>
      <text x="${rx + 176}" y="${ry + 32 + titleLines.length * 54 + 120}" fill="#422006" font-family="${font}" font-size="18" font-weight="800">SESSÃO</text>
      <text x="${rx + 176}" y="${ry + 32 + titleLines.length * 54 + 174}" fill="#111827" font-family="${font}" font-size="44" font-weight="900">${xmlEscape(fields.sessionTime || '19:30')}</text>
      <text x="${rx}" y="${ry + 32 + titleLines.length * 54 + 234}" fill="#475569" font-family="${font}" font-size="22" font-weight="600">${xmlEscape(fields.director || '')}</text>
      ${renderTextLines(synLines, padX, portrait ? H - 190 : 562, 34, `fill="#334155" font-family="${font}" font-size="23"`)}
      <line x1="${padX}" y1="${H - 66}" x2="${W - padX}" y2="${H - 66}" stroke="#E5DEC9" stroke-width="2"/>
      <text x="${padX}" y="${H - 32}" fill="#64748B" font-family="${font}" font-size="20" font-weight="700">${xmlEscape(fields.cinemaName || 'Cinema')}</text>
      <text x="${W - padX}" y="${H - 32}" text-anchor="end" fill="#94A3B8" font-family="${font}" font-size="18">Programação sujeita a alteração</text>
      ${progressBarSvg(W, H, '#D97706', 0.36)}
    </svg>`;
  }

  if (spec.key === 'soap-opera-magazine-h') {
    const splitY = Math.round(H * 0.72);
    if (photoBuffer) composites.push({ input: await ctx.sharp(photoBuffer).resize(W, splitY, { fit: 'cover' }).png().toBuffer(), left: 0, top: 0 });
    const qrBox = qrBuffer ? { x: W - 220, y: splitY - 120, size: 170 } : null;
    if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 28, qrBox.size - 28).png().toBuffer(), left: qrBox.x + 14, top: qrBox.y + 14 });
    const headLines = wrapLines(fields.headline, portrait ? 20 : 38, 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="#FFFFFF"/>
      ${photoBuffer ? '' : `<defs><linearGradient id="sm" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#D49A93"/><stop offset="100%" stop-color="#7E4F5E"/></linearGradient></defs><rect width="${W}" height="${splitY}" fill="url(#sm)"/>`}
      <rect x="44" y="38" width="166" height="44" rx="22" fill="#FFFFFF" fill-opacity="0.95"/>
      <text x="127" y="67" text-anchor="middle" fill="#1E293B" font-family="${font}" font-size="18" font-weight="900" letter-spacing="1">${xmlEscape((fields.kicker || 'NOVELAS').toUpperCase())}</text>
      <rect x="${W - 234}" y="38" width="190" height="44" rx="22" fill="#FFFFFF" fill-opacity="0.95"/>
      <text x="${W - 139}" y="67" text-anchor="middle" fill="#1E293B" font-family="${font}" font-size="18" font-weight="700">${xmlEscape(fields.dateLabel || longDate)}</text>
      <rect x="48" y="${splitY - 22}" width="154" height="42" rx="21" fill="#E11D48"/>
      <text x="125" y="${splitY + 6}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="17" font-weight="900" letter-spacing="1">${xmlEscape((fields.badge || 'EM CENA').toUpperCase())}</text>
      ${renderTextLines(headLines, 48, splitY + 64, 48, `fill="#0F172A" font-family="${font}" font-size="${portrait ? 34 : 38}" font-weight="900"`)}
      ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size + 32}" rx="20" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/><text x="${qrBox.x + qrBox.size / 2}" y="${qrBox.y + qrBox.size + 18}" text-anchor="middle" fill="#E11D48" font-family="${font}" font-size="17" font-weight="800">leia a matéria</text>` : ''}
      ${progressBarSvg(W, H, '#E11D48', 0.35)}
    </svg>`;
  }

  if (spec.key === 'channel-360-dashboard') {
    const wLive = live?.weather;
    const fin = live?.financial;
    const newsItem = live?.news?.items?.[0];
    const tickerStr = (live?.news?.items || []).slice(1, 4).map((i) => i.title).join('  •  ') || 'Atualização automática de notícias, clima e cotações em tempo real';
    const padX = portrait ? 36 : 44;
    const newsBox = portrait ? { x: padX, y: 108, w: W - padX * 2, h: 480 } : { x: padX, y: 102, w: 780, h: 520 };
    if (photoBuffer) composites.push({ input: await ctx.sharp(photoBuffer).resize(newsBox.w, newsBox.h, { fit: 'cover' }).png().toBuffer(), left: newsBox.x, top: newsBox.y });
    const qrBox = qrBuffer ? { x: newsBox.x + newsBox.w - 134, y: newsBox.y + 20, size: 114 } : null;
    if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 16, qrBox.size - 16).png().toBuffer(), left: qrBox.x + 8, top: qrBox.y + 8 });
    const rx = portrait ? padX : 848;
    const rw = portrait ? W - padX * 2 : W - 892;
    const rStartY = portrait ? 612 : 102;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <rect x="${padX}" y="30" width="8" height="44" rx="4" fill="${themeAccent}"/>
      <text x="${padX + 20}" y="52" fill="#0F172A" font-family="${font}" font-size="22" font-weight="900">${xmlEscape((fields.portal || 'JORNAL DA MANHÃ').toUpperCase())}</text>
      <text x="${padX + 20}" y="74" fill="#64748B" font-family="${font}" font-size="17">${xmlEscape(wLive?.city || fields.city || 'Salvador, BA')} · Ao vivo via API</text>
      <text x="${W - 186}" y="50" text-anchor="end" fill="#475569" font-family="${font}" font-size="17">${xmlEscape(weekday)}</text>
      <text x="${W - 186}" y="72" text-anchor="end" fill="#475569" font-family="${font}" font-size="17" font-weight="700">${xmlEscape(longDate)}</text>
      <text x="${W - padX}" y="64" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="28" font-weight="900">${xmlEscape(time)}</text>
      ${photoBuffer ? '' : `<rect x="${newsBox.x}" y="${newsBox.y}" width="${newsBox.w}" height="${newsBox.h}" rx="18" fill="#1E3A2F"/>`}
      <rect x="${newsBox.x}" y="${newsBox.y + newsBox.h - 164}" width="${newsBox.w}" height="164" rx="18" fill="#FFFFFF" fill-opacity="0.88"/>
      <rect x="${newsBox.x + 24}" y="${newsBox.y + newsBox.h - 140}" width="136" height="30" rx="8" fill="${themeAccent}"/>
      <text x="${newsBox.x + 92}" y="${newsBox.y + newsBox.h - 119}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="15" font-weight="900">${xmlEscape((newsItem?.category || 'NOTÍCIAS').slice(0, 12).toUpperCase())}</text>
      ${renderTextLines(wrapLines(newsItem?.title || 'Primavera leva flores aos parques da cidade', 30, 2), newsBox.x + 24, newsBox.y + newsBox.h - 76, 38, `fill="#0F172A" font-family="${font}" font-size="30" font-weight="900"`)}
      ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size}" rx="12" fill="#FFFFFF"/>` : ''}
      <rect x="${rx}" y="${rStartY}" width="${rw}" height="160" rx="16" fill="#FFFFFF" stroke="#E2E8F0"/>
      ${weatherMiniIcon(wLive?.iconType || 'sun', rx + 58, rStartY + 68, 30)}
      <text x="${rx + 114}" y="${rStartY + 76}" fill="#0F172A" font-family="${font}" font-size="44" font-weight="900">${xmlEscape(wLive?.temp || '27°C')}</text>
      <text x="${rx + 114}" y="${rStartY + 108}" fill="#475569" font-family="${font}" font-size="20" font-weight="700">${xmlEscape(wLive?.condition || 'Ensolarado')}</text>
      <rect x="${rx}" y="${rStartY + 180}" width="${rw}" height="160" rx="16" fill="#FFFFFF" stroke="#E2E8F0"/>
      <rect x="${rx}" y="${rStartY + 334}" width="${rw}" height="6" rx="3" fill="#16A34A"/>
      <text x="${rx + 24}" y="${rStartY + 222}" fill="#64748B" font-family="${font}" font-size="19" font-weight="800">DÓLAR COMERCIAL</text>
      <text x="${rx + 24}" y="${rStartY + 296}" fill="#0F172A" font-family="${font}" font-size="48" font-weight="900">${xmlEscape(fin?.dollar || 'R$ 5,42')}</text>
      <rect x="${rx}" y="${rStartY + 360}" width="${rw}" height="160" rx="16" fill="#FFFFFF" stroke="#E2E8F0"/>
      <rect x="${rx}" y="${rStartY + 514}" width="${rw}" height="6" rx="3" fill="#16A34A"/>
      <text x="${rx + 24}" y="${rStartY + 402}" fill="#64748B" font-family="${font}" font-size="19" font-weight="800">EURO COMERCIAL</text>
      <text x="${rx + 24}" y="${rStartY + 476}" fill="#0F172A" font-family="${font}" font-size="48" font-weight="900">${xmlEscape(fin?.euro || 'R$ 5,92')}</text>
      <rect x="0" y="${H - 70}" width="${W}" height="62" fill="#FFFFFF"/>
      <rect x="0" y="${H - 70}" width="128" height="62" fill="${themeAccent}"/>
      <text x="64" y="${H - 31}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="22" font-weight="900">Agora</text>
      <text x="150" y="${H - 31}" fill="#0F172A" font-family="${font}" font-size="22" font-weight="700">${xmlEscape(tickerStr.slice(0, 76))}</text>
      ${progressBarSvg(W, H, themeAccent, 0.34)}
    </svg>`;
  }

  if (spec.key === 'news-featured-full') {
    const newsItem = live?.news?.items?.[0];
    if (photoBuffer) composites.push({ input: await ctx.sharp(photoBuffer).resize(W, H, { fit: 'cover' }).png().toBuffer(), left: 0, top: 0 });
    const qrBox = qrBuffer ? { x: W - 210, y: H - 236, size: 156 } : null;
    if (qrBox) overlays.push({ input: await ctx.sharp(qrBuffer).resize(qrBox.size - 20, qrBox.size - 20).png().toBuffer(), left: qrBox.x + 10, top: qrBox.y + 10 });
    const padX = portrait ? 48 : 64;
    const headLines = wrapLines((newsItem?.title || 'PRIMAVERA LEVA FLORES AOS PARQUES DA CIDADE').toUpperCase(), portrait ? 18 : 26, 3);
    const sumLines = wrapLines(newsItem?.summary || 'Atualização automática via feed RSS em tempo real.', portrait ? 32 : 50, 3);
    const baseY = portrait ? 620 : 374;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs><linearGradient id="nf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${themeBg}" stop-opacity="${photoBuffer ? '0.18' : '0.45'}"/><stop offset="45%" stop-color="${themeBg}" stop-opacity="0.72"/><stop offset="100%" stop-color="${themeBg}" stop-opacity="0.95"/></linearGradient></defs>
      ${photoBuffer ? '' : `<rect width="${W}" height="${H}" fill="#334155"/>`}
      <rect width="${W}" height="${H}" fill="url(#nf)"/>
      <rect x="${padX}" y="40" width="8" height="44" rx="4" fill="${themeAccent}"/>
      <text x="${padX + 22}" y="62" fill="#0F172A" font-family="${font}" font-size="24" font-weight="900">${xmlEscape((fields.portal || live?.news?.portal || 'JORNAL DA MANHÃ').toUpperCase())}</text>
      <text x="${padX + 22}" y="86" fill="#334155" font-family="${font}" font-size="18">Notícias ao vivo via RSS</text>
      <text x="${W - 190}" y="58" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="18" font-weight="700">${xmlEscape(weekday)}</text>
      <text x="${W - 190}" y="80" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="18" font-weight="700">${xmlEscape(longDate)}</text>
      <text x="${W - padX}" y="72" text-anchor="end" fill="#0F172A" font-family="${font}" font-size="30" font-weight="900">${xmlEscape(time)}</text>
      <rect x="${padX}" y="${baseY - 58}" width="164" height="36" rx="8" fill="${themeAccent}"/>
      <text x="${padX + 82}" y="${baseY - 33}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="17" font-weight="900">${xmlEscape((newsItem?.category || 'CIDADES').slice(0, 14).toUpperCase())}</text>
      ${renderTextLines(headLines, padX, baseY + 26, 56, `fill="#0F172A" font-family="${font}" font-size="${portrait ? 42 : 48}" font-weight="900"`)}
      ${renderTextLines(sumLines, padX, baseY + 26 + headLines.length * 56 + 18, 34, `fill="#334155" font-family="${font}" font-size="24"`)}
      <text x="${padX}" y="${H - 42}" fill="#334155" font-family="${font}" font-size="20" font-weight="800">${xmlEscape(`Fonte: ${live?.news?.portal || 'Agência Brasil'}`)}</text>
      ${qrBox ? `<rect x="${qrBox.x}" y="${qrBox.y}" width="${qrBox.size}" height="${qrBox.size + 30}" rx="16" fill="#FFFFFF"/><text x="${qrBox.x + qrBox.size / 2}" y="${qrBox.y + qrBox.size + 18}" text-anchor="middle" fill="#0F172A" font-family="${font}" font-size="17" font-weight="900">SAIBA MAIS</text>` : ''}
      ${progressBarSvg(W, H, themeAccent, 0.34)}
    </svg>`;
  }

  if (spec.key === 'championship-standings') {
    const ch = live?.championship;
    const fallbackRows = Array.from({ length: 20 }, (_, i) => ({
      pos: i + 1, club: `Clube ${i + 1}`, p: String(82 - i * 2), j: '38', v: String(24 - Math.floor(i * 0.8)), e: '10', d: String(4 + Math.floor(i * 0.8))
    }));
    const parsed = ch?.rows?.length ? ch.rows : fallbackRows;
    const leagueTitle = ch?.league || fields.league || 'BRASILEIRÃO SÉRIE A';
    const updatedLabel = ch?.updatedAt || `atualizada ${shortDate} ${time}`;
    const zoneColor = (pos) => (pos <= 4 ? '#2563EB' : pos === 5 ? '#38BDF8' : pos <= 11 ? '#F59E0B' : pos >= 17 ? '#DC2626' : '#CBD5E1');
    const renderTable = (items, x, y, w, rowH) => {
      let out = `<text x="${x + 56}" y="${y - 10}" fill="#64748B" font-family="${font}" font-size="14" font-weight="800">CLUBE</text>
        <text x="${x + w - 180}" y="${y - 10}" text-anchor="middle" fill="#64748B" font-family="${font}" font-size="14" font-weight="800">P</text>
        <text x="${x + w - 122}" y="${y - 10}" text-anchor="middle" fill="#64748B" font-family="${font}" font-size="14" font-weight="800">J</text>
        <text x="${x + w - 86}" y="${y - 10}" text-anchor="middle" fill="#64748B" font-family="${font}" font-size="14" font-weight="800">V</text>
        <text x="${x + w - 50}" y="${y - 10}" text-anchor="middle" fill="#64748B" font-family="${font}" font-size="14" font-weight="800">E</text>
        <text x="${x + w - 16}" y="${y - 10}" text-anchor="middle" fill="#64748B" font-family="${font}" font-size="14" font-weight="800">D</text>`;
      items.forEach((r, idx) => {
        const ry = y + idx * rowH;
        out += `<rect x="${x}" y="${ry}" width="${w}" height="${rowH - 5}" rx="8" fill="#FFFFFF" stroke="#E2E8F0"/>
          <rect x="${x}" y="${ry + 3}" width="6" height="${rowH - 11}" rx="3" fill="${zoneColor(r.pos)}"/>
          <text x="${x + 22}" y="${ry + rowH * 0.62}" text-anchor="middle" fill="#334155" font-family="${font}" font-size="16" font-weight="800">${r.pos}</text>
          <path d="M${x + 42} ${ry + 9} h16 v12 c0 6 -8 10 -8 10 s-8 -4 -8 -10 z" fill="#CBD5E1"/>
          <text x="${x + 70}" y="${ry + rowH * 0.62}" fill="#0F172A" font-family="${font}" font-size="16" font-weight="800">${xmlEscape(r.club.slice(0, 18))}</text>
          <rect x="${x + w - 208}" y="${ry + 6}" width="56" height="${rowH - 17}" rx="${Math.round((rowH - 17) / 2)}" fill="${themeAccent}"/>
          <text x="${x + w - 180}" y="${ry + rowH * 0.62}" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="15" font-weight="900">${xmlEscape(r.p)}</text>
          <text x="${x + w - 122}" y="${ry + rowH * 0.62}" text-anchor="middle" fill="#334155" font-family="${font}" font-size="15" font-weight="700">${xmlEscape(r.j)}</text>
          <text x="${x + w - 86}" y="${ry + rowH * 0.62}" text-anchor="middle" fill="#334155" font-family="${font}" font-size="15" font-weight="700">${xmlEscape(r.v)}</text>
          <text x="${x + w - 50}" y="${ry + rowH * 0.62}" text-anchor="middle" fill="#334155" font-family="${font}" font-size="15" font-weight="700">${xmlEscape(r.e)}</text>
          <text x="${x + w - 16}" y="${ry + rowH * 0.62}" text-anchor="middle" fill="#334155" font-family="${font}" font-size="15" font-weight="700">${xmlEscape(r.d)}</text>`;
      });
      return out;
    };
    const bodySvg = portrait
      ? renderTable(parsed, 34, 174, W - 68, 46)
      : renderTable(parsed.slice(0, 10), 40, 166, 580, 46) + renderTable(parsed.slice(10, 20), 660, 166, 580, 46);
    const legY = H - 56;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <rect x="0" y="0" width="${W}" height="106" fill="${themeAccent}"/>
      <polygon points="120,0 185,0 140,106 75,106" fill="#000000" opacity="0.12"/>
      <polygon points="280,0 345,0 300,106 235,106" fill="#000000" opacity="0.12"/>
      <polygon points="440,0 505,0 460,106 395,106" fill="#000000" opacity="0.12"/>
      <rect x="0" y="106" width="${W}" height="8" fill="#EAB308"/>
      <text x="40" y="68" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 34 : 42}" font-weight="900">${xmlEscape(leagueTitle.toUpperCase())}</text>
      <text x="${W - 40}" y="54" text-anchor="end" fill="#FACC15" font-family="${font}" font-size="22" font-weight="900">CLASSIFICAÇÃO</text>
      <text x="${W - 40}" y="82" text-anchor="end" fill="#DCFCE7" font-family="${font}" font-size="16" font-weight="600">${xmlEscape(updatedLabel)}</text>
      ${bodySvg}
      <rect x="40" y="${legY}" width="170" height="28" rx="14" fill="#DBEAFE"/>
      <circle cx="58" cy="${legY + 14}" r="5" fill="#2563EB"/><text x="72" y="${legY + 19}" fill="#1E3A8A" font-family="${font}" font-size="14" font-weight="700">Zona 1 · 1º–4º</text>
      <rect x="224" y="${legY}" width="150" height="28" rx="14" fill="#E0F2FE"/>
      <circle cx="242" cy="${legY + 14}" r="5" fill="#38BDF8"/><text x="256" y="${legY + 19}" fill="#075985" font-family="${font}" font-size="14" font-weight="700">Zona 2 · 5º</text>
      <rect x="388" y="${legY}" width="176" height="28" rx="14" fill="#FEF3C7"/>
      <circle cx="406" cy="${legY + 14}" r="5" fill="#F59E0B"/><text x="420" y="${legY + 19}" fill="#92400E" font-family="${font}" font-size="14" font-weight="700">Zona 3 · 6º–11º</text>
      <rect x="578" y="${legY}" width="184" height="28" rx="14" fill="#FEE2E2"/>
      <circle cx="596" cy="${legY + 14}" r="5" fill="#DC2626"/><text x="610" y="${legY + 19}" fill="#991B1B" font-family="${font}" font-size="14" font-weight="700">Zona 4 · 17º–20º</text>
      ${progressBarSvg(W, H, themeAccent, 0.34)}
    </svg>`;
  }

  if (spec.key === 'lottery-super-sete') {
    const lot = live?.lottery;
    const nums = lot?.numbers?.length ? lot.numbers.slice(0, 7) : ['6', '8', '1', '0', '1', '9', '8'];
    const padX = portrait ? 44 : 68;
    const ballR = portrait ? 38 : 54;
    const gap = portrait ? 92 : 164;
    const startX = portrait ? 78 : 148;
    const ballY = portrait ? 540 : 376;
    const ballsSvg = nums.map((n, idx) => {
      const cx = startX + idx * gap;
      return `<text x="${cx}" y="${ballY - ballR - 22}" text-anchor="middle" fill="#475569" font-family="${font}" font-size="${portrait ? 16 : 20}" font-weight="700">${idx + 1}ª coluna</text>
        <circle cx="${cx}" cy="${ballY}" r="${ballR}" fill="#FFFFFF" stroke="${themeAccent}" stroke-width="${portrait ? 8 : 11}"/>
        <text x="${cx}" y="${ballY + (portrait ? 14 : 18)}" text-anchor="middle" fill="#0F172A" font-family="${font}" font-size="${portrait ? 38 : 50}" font-weight="900">${xmlEscape(n)}</text>`;
    }).join('');
    const cardY = portrait ? H - 240 : H - 186;
    const cardW = Math.round((W - padX * 2 - 28) / 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <path d="M0 0 H${W} V152 Q${W / 2} 196 0 152 Z" fill="${themeAccent}"/>
      <circle cx="${padX + 26}" cy="84" r="24" fill="#FFFFFF" fill-opacity="0.22"/>
      <circle cx="${padX + 26}" cy="76" r="6" fill="#FFFFFF"/><circle cx="${padX + 26}" cy="92" r="6" fill="#FFFFFF"/>
      <circle cx="${padX + 18}" cy="84" r="6" fill="#FFFFFF"/><circle cx="${padX + 34}" cy="84" r="6" fill="#FFFFFF"/>
      <text x="${padX + 68}" y="99" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 40 : 48}" font-weight="900">SUPER SETE</text>
      <rect x="${W - padX - 310}" y="42" width="310" height="82" rx="18" fill="#FFFFFF" fill-opacity="0.18"/>
      <text x="${W - padX - 155}" y="78" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="24" font-weight="900">${xmlEscape(lot?.contest || 'Concurso 416')}</text>
      <text x="${W - padX - 155}" y="108" text-anchor="middle" fill="#ECFCCB" font-family="${font}" font-size="18" font-weight="600">${xmlEscape(lot?.drawDate || 'API Loterias Caixa')}</text>
      ${ballsSvg}
      <rect x="${padX}" y="${cardY}" width="${cardW}" height="128" rx="18" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="${padX + 32}" y="${cardY + 46}" fill="#475569" font-family="${font}" font-size="22" font-weight="700">Próximo sorteio</text>
      <text x="${padX + 32}" y="${cardY + 96}" fill="#0F172A" font-family="${font}" font-size="38" font-weight="900">${xmlEscape(lot?.nextDate || '01/01/2027')}</text>
      <rect x="${padX + cardW + 28}" y="${cardY}" width="${cardW}" height="128" rx="18" fill="${themeAccent}"/>
      <text x="${padX + cardW + 60}" y="${cardY + 46}" fill="#ECFCCB" font-family="${font}" font-size="22" font-weight="700">Estimativa de prêmio</text>
      <text x="${padX + cardW + 60}" y="${cardY + 96}" fill="#FFFFFF" font-family="${font}" font-size="38" font-weight="900">${xmlEscape(lot?.prize || 'R$ 1.000.000,00')}</text>
      ${progressBarSvg(W, H, themeAccent, 0.36)}
    </svg>`;
  }

  if (spec.key === 'lottery-dupla-sena') {
    const lot = live?.lottery;
    const d1 = lot?.numbers?.length ? lot.numbers.slice(0, 6) : ['23', '31', '35', '39', '41', '45'];
    const d2 = lot?.numbers2?.length ? lot.numbers2.slice(0, 6) : ['06', '22', '25', '32', '39', '47'];
    const padX = portrait ? 44 : 68;
    const renderRow = (label, arr, cy) => {
      const ballR = portrait ? 34 : 46;
      const startX = portrait ? 120 : 390;
      const gap = portrait ? 102 : 144;
      let out = `<text x="${padX + 20}" y="${portrait ? cy - 64 : cy + 12}" fill="#0F172A" font-family="${font}" font-size="30" font-weight="900">${label}</text>`;
      arr.forEach((n, idx) => {
        const cx = startX + idx * gap;
        out += `<circle cx="${cx}" cy="${cy}" r="${ballR}" fill="#FFFFFF" stroke="${themeAccent}" stroke-width="${portrait ? 7 : 10}"/>
          <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="#0F172A" font-family="${font}" font-size="${portrait ? 30 : 38}" font-weight="900">${xmlEscape(n)}</text>`;
      });
      return out;
    };
    const cardY = portrait ? H - 240 : H - 186;
    const cardW = Math.round((W - padX * 2 - 28) / 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <path d="M0 0 H${W} V152 Q${W / 2} 196 0 152 Z" fill="${themeAccent}"/>
      <circle cx="${padX + 26}" cy="84" r="24" fill="#FFFFFF" fill-opacity="0.22"/>
      <circle cx="${padX + 26}" cy="76" r="6" fill="#FFFFFF"/><circle cx="${padX + 26}" cy="92" r="6" fill="#FFFFFF"/>
      <circle cx="${padX + 18}" cy="84" r="6" fill="#FFFFFF"/><circle cx="${padX + 34}" cy="84" r="6" fill="#FFFFFF"/>
      <text x="${padX + 68}" y="99" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 40 : 48}" font-weight="900">DUPLA SENA</text>
      <rect x="${W - padX - 310}" y="42" width="310" height="82" rx="18" fill="#FFFFFF" fill-opacity="0.18"/>
      <text x="${W - padX - 155}" y="78" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="24" font-weight="900">${xmlEscape(lot?.contest || 'Concurso 416')}</text>
      <text x="${W - padX - 155}" y="108" text-anchor="middle" fill="#FFE4E6" font-family="${font}" font-size="18" font-weight="600">${xmlEscape(lot?.drawDate || 'API Loterias Caixa')}</text>
      ${renderRow('1º sorteio', d1, portrait ? 420 : 284)}
      ${renderRow('2º sorteio', d2, portrait ? 640 : 426)}
      <rect x="${padX}" y="${cardY}" width="${cardW}" height="128" rx="18" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="${padX + 32}" y="${cardY + 46}" fill="#475569" font-family="${font}" font-size="22" font-weight="700">Próximo sorteio</text>
      <text x="${padX + 32}" y="${cardY + 96}" fill="#0F172A" font-family="${font}" font-size="38" font-weight="900">${xmlEscape(lot?.nextDate || '01/01/2027')}</text>
      <rect x="${padX + cardW + 28}" y="${cardY}" width="${cardW}" height="128" rx="18" fill="${themeAccent}"/>
      <text x="${padX + cardW + 60}" y="${cardY + 46}" fill="#FFE4E6" font-family="${font}" font-size="22" font-weight="700">Estimativa de prêmio</text>
      <text x="${padX + cardW + 60}" y="${cardY + 96}" fill="#FFFFFF" font-family="${font}" font-size="38" font-weight="900">${xmlEscape(lot?.prize || 'R$ 1.000.000,00')}</text>
      ${progressBarSvg(W, H, themeAccent, 0.36)}
    </svg>`;
  }

  if (spec.key === 'lottery-federal') {
    const lot = live?.lottery;
    const padX = portrait ? 48 : 112;
    const rowW = W - padX * 2;
    const defaultsFed = [
      { ticket: '090762', val: 'R$ 500.000,00' },
      { ticket: '031672', val: 'R$ 35.000,00' },
      { ticket: '032813', val: 'R$ 30.000,00' },
      { ticket: '089891', val: 'R$ 25.000,00' },
      { ticket: '000478', val: 'R$ 20.363,00' }
    ];
    const fmtMoney = (v) => `R$ ${Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const rows = defaultsFed.map((def, i) => ({
      rank: `${i + 1}º prêmio`,
      ticket: lot?.numbers?.[i] || def.ticket,
      val: lot?.prizes?.[i]?.valorPremio ? fmtMoney(lot.prizes[i].valorPremio) : def.val,
      primary: i === 0
    }));
    const startY = portrait ? 280 : 210;
    const stepY = portrait ? 132 : 94;
    const rowsSvg = rows.map((r, i) => {
      const y = startY + i * stepY;
      const rBg = r.primary ? themeAccent : '#FFFFFF';
      const fg = r.primary ? '#FFFFFF' : '#0F172A';
      const sub = r.primary ? '#DBEAFE' : '#475569';
      return `<rect x="${padX}" y="${y}" width="${rowW}" height="${portrait ? 104 : 76}" rx="18" fill="${rBg}" ${r.primary ? '' : 'stroke="#E2E8F0" stroke-width="2"'}/>
        <text x="${padX + 34}" y="${y + (portrait ? 62 : 47)}" fill="${sub}" font-family="${font}" font-size="${portrait ? 26 : 24}" font-weight="800">${r.rank}</text>
        <text x="${W / 2}" y="${y + (portrait ? 65 : 50)}" text-anchor="middle" fill="${fg}" font-family="${font}" font-size="${portrait ? 38 : 36}" font-weight="900" letter-spacing="2">${xmlEscape(r.ticket)}</text>
        <text x="${padX + rowW - 34}" y="${y + (portrait ? 64 : 49)}" text-anchor="end" fill="${fg}" font-family="${font}" font-size="${portrait ? 32 : 30}" font-weight="900">${xmlEscape(r.val)}</text>`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="${themeBg}"/>
      <path d="M0 0 H${W} V152 Q${W / 2} 196 0 152 Z" fill="${themeAccent}"/>
      <circle cx="${padX + 26}" cy="84" r="24" fill="#FFFFFF" fill-opacity="0.22"/>
      <circle cx="${padX + 26}" cy="76" r="6" fill="#FFFFFF"/><circle cx="${padX + 26}" cy="92" r="6" fill="#FFFFFF"/>
      <circle cx="${padX + 18}" cy="84" r="6" fill="#FFFFFF"/><circle cx="${padX + 34}" cy="84" r="6" fill="#FFFFFF"/>
      <text x="${padX + 68}" y="99" fill="#FFFFFF" font-family="${font}" font-size="${portrait ? 38 : 46}" font-weight="900">LOTERIA FEDERAL</text>
      <rect x="${W - padX - 280}" y="48" width="280" height="72" rx="18" fill="#FFFFFF" fill-opacity="0.18"/>
      <text x="${W - padX - 140}" y="94" text-anchor="middle" fill="#FFFFFF" font-family="${font}" font-size="28" font-weight="900">${xmlEscape(lot?.contest || 'Concurso 6126')}</text>
      ${rowsSvg}
      ${progressBarSvg(W, H, themeAccent, 0.36)}
    </svg>`;
  }

  return null;
}

module.exports = {
  EDITORIAL_TEMPLATE_SEGMENTS,
  EDITORIAL_TEMPLATE_CATALOG,
  renderEditorialTemplateSvg
};
