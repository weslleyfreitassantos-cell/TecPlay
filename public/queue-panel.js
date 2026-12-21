/* Painel de chamada público do TecPlay Filas (link secreto por unidade, somente leitura). */
(function queuePanel() {
  'use strict';
  const TEXTS = {
    pt: { current: 'Senha chamada', 'go-to': 'Local de atendimento', recent: 'Últimas chamadas', waiting: 'Aguardando', connecting: 'Conectando…', live: 'Ao vivo', offline: 'Sem conexão — tentando novamente', sound: 'Ativar som', notFound: 'Painel não encontrado, desativado ou sem assinatura ativa do TecPlay Filas.', ticket: 'Senha', recall: 'Rechamada' },
    en: { current: 'Now calling', 'go-to': 'Service location', recent: 'Recent calls', waiting: 'Waiting', connecting: 'Connecting…', live: 'Live', offline: 'Offline — retrying', sound: 'Enable sound', notFound: 'Panel not found, disabled or without an active TecPlay Queues subscription.', ticket: 'Ticket', recall: 'Recall' },
    es: { current: 'Turno llamado', 'go-to': 'Lugar de atención', recent: 'Últimos llamados', waiting: 'En espera', connecting: 'Conectando…', live: 'En vivo', offline: 'Sin conexión — reintentando', sound: 'Activar sonido', notFound: 'Panel no encontrado, desactivado o sin suscripción activa de TecPlay Filas.', ticket: 'Turno', recall: 'Nuevo llamado' }
  };
  const params = new URLSearchParams(location.search);
  const langParam = (params.get('lang') || navigator.language || 'pt').slice(0, 2).toLowerCase();
  const lang = TEXTS[langParam] ? langParam : 'pt';
  const T = TEXTS[lang];
  const LOCALE = { pt: 'pt-BR', en: 'en-US', es: 'es-ES' }[lang];
  const token = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
  const api = `/api/public/queues/panel/${encodeURIComponent(token)}`;
  const $ = (name) => document.querySelector(`[data-qp="${name}"]`);
  let lastCallKey = '';
  let audioCtx = null;
  let soundOn = false;
  let stream = null;
  let pollTimer = null;

  document.documentElement.lang = LOCALE;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = T[el.dataset.i18n] || el.textContent; });
  if (params.get('orientation') === 'portrait') document.body.classList.add('qp-portrait');

  function setStatus(key) {
    const el = $('status');
    el.textContent = T[key];
    el.classList.toggle('is-offline', key === 'offline');
  }
  function tick() { $('clock').textContent = new Date().toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }); }
  function chime() {
    if (!soundOn) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      [660, 880].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, audioCtx.currentTime + i * 0.35);
        gain.gain.exponentialRampToValueAtTime(0.4, audioCtx.currentTime + i * 0.35 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + i * 0.35 + 0.32);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(audioCtx.currentTime + i * 0.35);
        osc.stop(audioCtx.currentTime + i * 0.35 + 0.34);
      });
    } catch (_) { /* navegador sem áudio */ }
    if (params.get('voice') === '1' && 'speechSynthesis' in window) {
      const code = $('ticket').textContent;
      const desk = $('desk').textContent;
      const say = new SpeechSynthesisUtterance(`${T.ticket} ${code.split('').join(' ')}, ${T['go-to']} ${desk}`);
      say.lang = LOCALE;
      window.speechSynthesis.speak(say);
    }
  }
  function applyBranding(branding) {
    if (!branding) return;
    if (/^#[0-9A-Fa-f]{6}$/.test(branding.primary_color || '')) document.documentElement.style.setProperty('--qp-accent', branding.primary_color);
    $('org').textContent = branding.site_title || branding.organization_name || 'TecPlay';
    const logo = document.querySelector('.qp-logo');
    if (branding.logo_url && /^\/(?!\/)/.test(branding.logo_url)) { logo.src = branding.logo_url; logo.hidden = false; }
  }
  // Encolhe a senha até caber na largura disponível (sem quebrar o código em duas linhas).
  function fitTicket() {
    const el = $('ticket');
    el.style.fontSize = '';
    const box = el.parentElement.clientWidth * 0.94;
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > box && size > 24) { size *= 0.92; el.style.fontSize = size + 'px'; }
  }
  window.addEventListener('resize', fitTicket);

  function render(data) {
    document.body.classList.remove('qp-loading');
    $('error').hidden = true;
    applyBranding(data.branding);
    $('unit').textContent = [data.unit?.name, data.unit?.location_label].filter(Boolean).join(' · ');
    const current = (data.current_calls || [])[0] || (data.recent_calls || [])[0] || null;
    $('ticket').textContent = current ? current.display_code : '—';
    $('desk').textContent = current ? (current.desk_name || '—') : '—';
    $('service').textContent = current ? (current.service_name || '') : '';
    const list = $('recent');
    list.replaceChildren(...(data.recent_calls || []).slice(current ? 1 : 0, 7).map((call) => {
      const li = document.createElement('li');
      const code = document.createElement('strong');
      code.textContent = call.display_code;
      const desk = document.createElement('span');
      desk.textContent = call.desk_name || '';
      li.append(code, desk);
      return li;
    }));
    $('waiting').textContent = String(Number(data.waiting_count || 0));
    fitTicket();
    const key = current ? `${current.id}:${current.called_at}:${current.recall_count || 0}` : '';
    if (key && lastCallKey && key !== lastCallKey) {
      const box = document.querySelector('.qp-current');
      box.classList.remove('qp-flash');
      void box.offsetWidth;
      box.classList.add('qp-flash');
      chime();
    }
    lastCallKey = key;
  }
  async function load() {
    try {
      const res = await fetch(api, { cache: 'no-store' });
      if (res.status === 404) {
        document.body.classList.remove('qp-loading');
        const err = $('error');
        err.textContent = T.notFound;
        err.hidden = false;
        return false;
      }
      const body = await res.json();
      if (!res.ok || body.success === false) throw new Error('panel');
      render(body.data || body);
      return true;
    } catch (_) {
      setStatus('offline');
      return null;
    }
  }
  function connect() {
    if (!('EventSource' in window)) return;
    stream = new EventSource(`${api}/stream`);
    stream.addEventListener('connected', () => setStatus('live'));
    ['ticket_called', 'ticket_issued', 'ticket_finished', 'desk_status'].forEach((name) => stream.addEventListener(name, () => { void load(); }));
    stream.onerror = () => setStatus('offline');
  }
  $('sound').addEventListener('click', () => {
    soundOn = true;
    $('sound').hidden = true;
    chime();
  });
  tick();
  setInterval(tick, 15_000);
  load().then((ok) => {
    if (ok === false) return;
    connect();
    // Rede de segurança: mesmo sem SSE (proxy ou TV antiga), atualiza a cada 10 s.
    pollTimer = setInterval(() => { void load(); }, 10_000);
  });
  window.addEventListener('beforeunload', () => { stream?.close(); clearInterval(pollTimer); });
}());
