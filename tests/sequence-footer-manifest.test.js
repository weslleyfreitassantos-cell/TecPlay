const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { createApp } = require('../src/server');
const { get } = require('../src/db');

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

// Blocos em sequência com rodapé: a TV recebe uma área com as mídias dos blocos em ordem e a faixa do rodapé.
test('blocos em sequência com rodapé ligado chegam à TV com o rodapé', async () => {
  const currencyFetch = async (url) => {
    const [base, quote] = String(url).split('/').slice(-2);
    return new Response(JSON.stringify({ date: '2026-12-14', base: base.toUpperCase(), quote: quote.toUpperCase(), rate: 5.5 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true, currencyFetch });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jar = {};
  const api = async (url, options = {}) => {
    const response = await fetch(base + url, { ...options, headers: { 'Content-Type': 'application/json', ...(jar.cookie ? { Cookie: jar.cookie } : {}) } });
    const cookie = response.headers.get('set-cookie'); if (cookie) jar.cookie = cookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  const upload = async (name) => {
    const form = new FormData(); form.append('files', new Blob([PNG_1X1], { type: 'image/png' }), name);
    return (await (await fetch(`${base}/api/org/media`, { method: 'POST', body: form, headers: { Cookie: jar.cookie } })).json()).assets[0];
  };
  try {
    await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'admin@cocacola.local', password: 'TechPlay123!' }) });
    const [a, b, c] = [await upload('a.png'), await upload('b.png'), await upload('c.png')];
    const playlist = (await api('/api/org/playlists', { method: 'POST', body: JSON.stringify({ name: 'Blocos', items: [
      { mediaAssetId: c.id, zoneId: 'sequence-2', durationSeconds: 10 },
      { mediaAssetId: a.id, zoneId: 'sequence-1', durationSeconds: 10 },
      { mediaAssetId: b.id, zoneId: 'sequence-1', durationSeconds: 10 },
    ] }) })).body.playlist;
    const sequence = (footerEnabled) => ({ layoutKey: 'custom', layoutLabel: 'Sequências em tela cheia', orientation: 'landscape', sequenceMode: true, baseLayoutKey: footerEnabled ? 'footer' : 'fullscreen',
      zones: [
        { id: 'sequence-1', label: 'Bloco 1', x: 0, y: 0, width: 100, height: footerEnabled ? 88 : 100 },
        { id: 'sequence-2', label: 'Bloco 2', x: 0, y: 0, width: 100, height: footerEnabled ? 88 : 100 },
        ...(footerEnabled ? [{ id: 'footer', label: 'Rodapé', x: 0, y: 88, width: 100, height: 12 }] : []),
      ],
      footer: { enabled: footerEnabled, templateKey: 'broadcast-bar', widgets: ['clock', 'quotes'], currencyPairs: ['USD/BRL'] } });
    const frame = (await api('/api/org/techplay/modules/frame/resources', { method: 'POST', body: JSON.stringify({ name: 'Blocos com rodapé', resourceType: 'layout', config: sequence(true) }) })).body.resource;
    await api(`/api/org/techplay/modules/frame/resources/${frame.id}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: playlist.id }) });
    const license = await get(runtime.db, "SELECT id FROM licenses WHERE status='AVAILABLE' LIMIT 1");
    const registered = await api('/api/player/register', { method: 'POST', body: JSON.stringify({ deviceUuid: 'seq-footer-tv', manufacturer: 'T', model: 'TV', androidVersion: '13' }) });
    const activated = await api('/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: registered.body.state.activationCode, terminalName: 'TV', licenseId: license.id }) });
    await api(`/api/org/terminals/${activated.body.activation.terminalId}/playlist`, { method: 'PUT', body: JSON.stringify({ playlistId: playlist.id }) });

    const withFooter = (await api('/api/player/manifest/seq-footer-tv')).body.manifest.frame;
    assert.equal(withFooter.sequence_mode, false, 'com rodapé a TV monta áreas, não tela cheia');
    assert.deepEqual(withFooter.zones.map((z) => [z.id, z.y, z.height]), [['sequence-1', 0, 88], ['footer', 88, 12]]);
    assert.deepEqual(withFooter.zones[0].items.map((item) => item.media_id), [a.id, b.id, c.id], 'bloco 1 inteiro e depois o bloco 2');
    assert.deepEqual(withFooter.zones[1].items, []);
    assert.equal(withFooter.footer.enabled, true);

    await api(`/api/org/techplay/modules/frame/resources/${frame.id}`, { method: 'PATCH', body: JSON.stringify({ config: sequence(false) }) });
    const withoutFooter = (await api('/api/player/manifest/seq-footer-tv')).body.manifest.frame;
    assert.equal(withoutFooter.sequence_mode, true, 'sem rodapé continua em tela cheia');
    assert.deepEqual(withoutFooter.zones.map((z) => [z.id, z.height]), [['sequence-1', 100], ['sequence-2', 100]]);
  } finally { await new Promise((resolve) => server.close(resolve)); await runtime.close(); }
});
