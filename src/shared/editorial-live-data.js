'use strict';
// Resolvedor de dados ao vivo (100% API) para templates editoriais dinâmicos:
// - Previsão do Tempo: Open-Meteo (via ctx.weatherGeocodeLocations + ctx.weatherForecast)
// - Mercado Financeiro / Commodities: AwesomeAPI + Frankfurter
// - Campeonatos: ESPN Public Standings API (Brasileirão, Premier League, La Liga, Bundesliga, Ligue 1, Serie A)
// - Loterias: API pública Loterias Caixa (Super Sete, Dupla Sena, Federal)
// - Notícias: Feed RSS (URL configurada ou Agência Brasil)
// Sempre com cache em memória (TTL curto), timeout seguro e fallback automático caso offline/teste.

const CACHE = new Map();
const LIVE_DISABLED = process.env.NODE_ENV === 'test' || Boolean(process.env.TECPLAY_DISABLE_LIVE_TEMPLATE_API);

function cacheGet(key) {
  const hit = CACHE.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) return null;
  return hit.value;
}

function cacheGetStale(key) {
  const hit = CACHE.get(key);
  return hit ? hit.value : null;
}

function cacheSet(key, value, ttlMs = 15 * 60 * 1000) {
  if (CACHE.size > 200) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

async function fetchJsonSafe(url, timeoutMs = 4500, ctx = null) {
  if (LIVE_DISABLED) return null;
  const fetcher = typeof ctx?.externalFetch === 'function' ? ctx.externalFetch : (typeof fetch === 'function' ? fetch : null);
  if (!fetcher) return null;
  try {
    const res = await fetcher(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'TecPlay/1.0' },
      signal: AbortSignal.timeout(timeoutMs),
      maxBytes: 512 * 1024
    });
    if (!res?.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

async function fetchTextSafe(url, timeoutMs = 4500, ctx = null) {
  if (LIVE_DISABLED) return null;
  // Proteção SSRF obrigatória para URLs externas informadas por usuários (ex.: RSS customizado)
  const fetcher = typeof ctx?.externalFetch === 'function' ? ctx.externalFetch : null;
  if (!fetcher) return null;
  try {
    const res = await fetcher(url, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml, */*;q=0.5', 'User-Agent': 'TecPlay/1.0' },
      signal: AbortSignal.timeout(timeoutMs),
      maxBytes: 512 * 1024
    });
    if (!res?.ok) return null;
    const text = await res.text();
    return text.length > 512 * 1024 ? text.slice(0, 512 * 1024) : text;
  } catch (_) {
    return null;
  }
}

function wmoCodeToText(code) {
  const n = Number(code);
  if (!Number.isFinite(n)) return 'Ensolarado';
  if (n === 0) return 'Céu limpo';
  if (n <= 2) return 'Parcialmente nublado';
  if (n === 3 || n === 45 || n === 48) return 'Nublado';
  if ((n >= 51 && n <= 67) || (n >= 80 && n <= 82)) return 'Chuva';
  if (n >= 95) return 'Tempestade';
  return 'Parcialmente nublado';
}

function mapWeatherIconType(conditionText = '') {
  const s = String(conditionText).toLowerCase();
  if (s.includes('chuva') || s.includes('tempest') || s.includes('pancad') || s.includes('garoa')) return 'rain';
  if (s.includes('parcial')) return 'partly';
  if (s.includes('nublado') || s.includes('encoberto') || s.includes('neblina')) return 'cloud';
  return 'sun';
}

function shortBrDay(isoDate) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return 'DIA';
  return ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'][d.getUTCDay()];
}

async function resolveLiveWeather(ctx, cityQuery) {
  const city = String(cityQuery || 'Salvador, BA').trim();
  const ck = `weather:${city.toLowerCase()}`;
  const cached = cacheGet(ck);
  if (cached) return cached;
  if (LIVE_DISABLED || typeof ctx?.weatherGeocodeLocations !== 'function' || typeof ctx?.weatherForecast !== 'function') {
    return null;
  }
  try {
    const matches = await ctx.weatherGeocodeLocations({ city });
    const loc = matches?.[0];
    if (!loc) return null;
    const fc = await ctx.weatherForecast(loc, 'CELSIUS');
    const days = Array.isArray(fc?.days) ? fc.days : [];
    if (!days.length) return null;
    const today = days[0];
    const fmt = (n) => (Number.isFinite(Number(n)) ? `${Math.round(Number(n))}°C` : '—');
    const todayMax = today.max ?? today.tempMax;
    const todayMin = today.min ?? today.tempMin;
    const currentTemp = fc.currentTemp ?? today.tempCurrent ?? todayMax;
    const todayCondition = today.condition || wmoCodeToText(fc.currentCode ?? today.code);
    const out = {
      city: [loc.city || city, loc.admin1].filter(Boolean).slice(0, 2).join(' · '),
      temp: fmt(currentTemp),
      condition: todayCondition,
      iconType: mapWeatherIconType(todayCondition),
      max: fmt(todayMax),
      min: fmt(todayMin),
      rain: `${Math.round(Number(today.precipitationProbability ?? (Number(today.code) >= 51 ? 70 : 10)))}%`,
      days: days.slice(1, 5).map((d) => {
        const cond = d.condition || wmoCodeToText(d.code);
        const rainPct = Math.round(Number(d.precipitationProbability ?? (Number(d.code) >= 51 ? 65 : 15)));
        return {
          day: shortBrDay(d.date),
          max: fmt(d.max ?? d.tempMax),
          min: fmt(d.min ?? d.tempMin),
          desc: `${cond} · ${rainPct}%`,
          type: mapWeatherIconType(cond)
        };
      }),
      source: 'Open-Meteo',
      fetchedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
    };
    return cacheSet(ck, out, 15 * 60 * 1000);
  } catch (_) {
    return cacheGetStale(ck);
  }
}

async function resolveLiveFinancial() {
  const ck = 'financial:br';
  const cached = cacheGet(ck);
  if (cached) return cached;
  const data = await fetchJsonSafe('https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,BTC-BRL,GBP-BRL');
  if (!data || !data.USDBRL) return null;
  const fmtBrl = (v) => `R$ ${Number(v || 0).toFixed(2).replace('.', ',')}`;
  const fmtPct = (v) => {
    const n = Number(v || 0);
    return `${n >= 0 ? '+' : ''}${n.toFixed(2).replace('.', ',')}%`;
  };
  const usd = data.USDBRL;
  const eur = data.EURBRL;
  const btc = data.BTCBRL;
  const gbp = data.GBPBRL;
  const out = {
    dollar: fmtBrl(usd.bid),
    dollarVar: fmtPct(usd.pctChange),
    euro: eur ? fmtBrl(eur.bid) : 'R$ 5,92',
    euroVar: eur ? fmtPct(eur.pctChange) : '+0,17%',
    btc: btc ? `R$ ${Math.round(Number(btc.bid || 0)).toLocaleString('pt-BR')}` : 'R$ 490.000',
    btcVar: btc ? fmtPct(btc.pctChange) : '+1,80%',
    gbp: gbp ? fmtBrl(gbp.bid) : 'R$ 6,95',
    gbpVar: gbp ? fmtPct(gbp.pctChange) : '+0,10%',
    source: 'AwesomeAPI',
    fetchedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
  };
  return cacheSet(ck, out, 10 * 60 * 1000);
}

const LEAGUE_MAP = Object.freeze({
  'Brasileirão Série A': { code: 'bra.1', title: 'BRASILEIRÃO SÉRIE A' },
  'Premier League': { code: 'eng.1', title: 'PREMIER LEAGUE' },
  'La Liga': { code: 'esp.1', title: 'LA LIGA' },
  'Bundesliga': { code: 'ger.1', title: 'BUNDESLIGA' },
  'Ligue 1': { code: 'fra.1', title: 'LIGUE 1' },
  'Serie A (Itália)': { code: 'ita.1', title: 'SERIE A ITÁLIA' }
});

async function resolveLiveChampionship(leagueName) {
  const entry = LEAGUE_MAP[leagueName] || LEAGUE_MAP['Brasileirão Série A'];
  const ck = `champ:${entry.code}`;
  const cached = cacheGet(ck);
  if (cached) return cached;
  const data = await fetchJsonSafe(`https://site.api.espn.com/apis/v2/sports/soccer/${entry.code}/standings`, 5500);
  const entries = data?.children?.[0]?.standings?.entries;
  if (!Array.isArray(entries) || !entries.length) return null;
  const statVal = (stats, name) => {
    const found = (stats || []).find((s) => s.name === name || s.abbreviation === name);
    return found ? String(found.displayValue ?? found.value ?? '0') : '0';
  };
  const rows = entries.slice(0, 20).map((item, idx) => ({
    pos: idx + 1,
    club: item?.team?.shortDisplayName || item?.team?.displayName || `Clube ${idx + 1}`,
    p: statVal(item.stats, 'points'),
    j: statVal(item.stats, 'gamesPlayed'),
    v: statVal(item.stats, 'wins'),
    e: statVal(item.stats, 'ties'),
    d: statVal(item.stats, 'losses')
  }));
  const out = {
    league: entry.title,
    updatedAt: `atualizada ${new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}`,
    rows
  };
  return cacheSet(ck, out, 30 * 60 * 1000);
}

async function resolveLiveLottery(slug) {
  const ck = `lottery:${slug}`;
  const cached = cacheGet(ck);
  if (cached) return cached;
  const data = await fetchJsonSafe(`https://api.guidi.dev.br/loteria/${slug}/ultimo`, 5000);
  if (!data || !data.numero) return null;
  const fmtMoney = (v) => `R$ ${Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const out = {
    contest: `Concurso ${data.numero}`,
    drawDate: data.dataApuracao ? `Sorteio de ${data.dataApuracao}` : '',
    nextDate: data.dataProximoConcurso || 'A definir',
    prize: data.valorEstimadoProximoConcurso ? fmtMoney(data.valorEstimadoProximoConcurso) : 'Acumulado',
    numbers: Array.isArray(data.listaDezenas) ? data.listaDezenas : [],
    numbers2: Array.isArray(data.listaDezenasSegundoSorteio) ? data.listaDezenasSegundoSorteio : [],
    prizes: Array.isArray(data.listaRateioPremio) ? data.listaRateioPremio : []
  };
  return cacheSet(ck, out, 30 * 60 * 1000);
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function resolveLiveNewsRss(ctx, feedUrl) {
  const url = String(feedUrl || 'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml').trim();
  const ck = `rss:${url}`;
  const cached = cacheGet(ck);
  if (cached) return cached;
  const xml = await fetchTextSafe(url, 5000, ctx);
  if (!xml) return cacheGetStale(ck);
  const items = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const raw of itemMatches.slice(0, 6)) {
    const title = decodeXmlEntities((raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
    const desc = decodeXmlEntities((raw.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || '');
    const link = decodeXmlEntities((raw.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || '');
    const cat = decodeXmlEntities((raw.match(/<category[^>]*>([\s\S]*?)<\/category>/i) || [])[1] || '');
    if (title) items.push({ title, summary: desc.slice(0, 180), link, category: cat || 'NOTÍCIAS' });
  }
  if (!items.length) return null;
  const channelTitle = decodeXmlEntities((xml.match(/<channel>[\s\S]*?<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || 'Portal de Notícias');
  return cacheSet(ck, { portal: channelTitle, items }, 10 * 60 * 1000);
}

async function resolveEditorialLiveData(ctx, specKey, fields) {
  if (specKey === 'weather-horizon-light') {
    return { weather: await resolveLiveWeather(ctx, fields?.city) };
  }
  if (specKey === 'financial-market-day') {
    const [financial, news] = await Promise.all([
      resolveLiveFinancial(),
      resolveLiveNewsRss(ctx, fields?.rssUrl)
    ]);
    return { financial, news };
  }
  if (specKey === 'commodities-terminal') {
    return { financial: await resolveLiveFinancial() };
  }
  if (specKey === 'channel-360-dashboard') {
    const [weather, financial, news] = await Promise.all([
      resolveLiveWeather(ctx, fields?.city),
      resolveLiveFinancial(),
      resolveLiveNewsRss(ctx, fields?.rssUrl)
    ]);
    return { weather, financial, news };
  }
  if (specKey === 'news-frontpage-light' || specKey === 'news-featured-full') {
    return { news: await resolveLiveNewsRss(ctx, fields?.rssUrl) };
  }
  if (specKey === 'championship-standings') {
    return { championship: await resolveLiveChampionship(fields?.league) };
  }
  if (specKey === 'lottery-super-sete') {
    return { lottery: await resolveLiveLottery('supersete') };
  }
  if (specKey === 'lottery-dupla-sena') {
    return { lottery: await resolveLiveLottery('duplasena') };
  }
  if (specKey === 'lottery-federal') {
    return { lottery: await resolveLiveLottery('federal') };
  }
  return null;
}

module.exports = {
  LEAGUE_MAP,
  resolveEditorialLiveData
};
