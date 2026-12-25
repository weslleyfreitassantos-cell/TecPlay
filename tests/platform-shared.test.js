'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');
const { run } = require('../src/db');

test('Super Admin compartilha conteúdo somente leitura (com e sem validação) e rodapé sincroniza com Biblioteca', async () => {
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise((resolve) => { const s = runtime.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;

  const client = () => {
    let cookie = '';
    return async (method, path, body) => {
      const res = await fetch(base + path, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {})
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
      if (setCookies.length) cookie = setCookies.map((v) => v.split(';')[0]).join('; ');
      return { status: res.status, body: await res.json().catch(() => ({})) };
    };
  };

  try {
    const admin = client();
    const loginAdmin = await admin('POST', '/api/auth/login', { email: 'admin@techplay.local', password: 'TechPlay123!' });
    assert.equal(loginAdmin.status, 200);

    // Cria Matriz Origem e usa a empresa seedada (Coca-Cola) como Filial Destino
    const c1 = await admin('POST', '/api/admin/customers', { name: 'Matriz Origem', document: '11111111000101', totalLicenses: 5 });
    assert.equal(c1.status, 200);
    const orgA = c1.body.customer.organization_id || `customer-${c1.body.customer.id}`;

    const tenant = client();
    const loginTenant = await tenant('POST', '/api/auth/login', { email: 'admin@cocacola.local', password: 'TechPlay123!' });
    assert.equal(loginTenant.status, 200);
    const orgB = loginTenant.body.user.organizationId || loginTenant.body.user.organization_id;
    assert.ok(orgB);

    // Insere mídia na Matriz Origem e cria playlist na Filial Destino
    const assetAId = crypto.randomUUID();
    const now = new Date().toISOString();
    await run(runtime.db, `INSERT INTO media_assets(id,organization_id,media_type,original_filename,storage_key,mime_type,size_bytes,sha256,created_at,updated_at)
      VALUES(?,?,'IMAGE','campanha-oficial.png','fake/key.png','image/png',128,'abc123',?,?)`, [assetAId, orgA, now, now]);

    const plRes = await tenant('POST', '/api/org/playlists', { name: 'Playlist Filial' });
    assert.equal(plRes.status, 200);
    const plBId = plRes.body.playlist.id;

    // 1) Compartilhamento DIRETO (sem validação) para TODAS as empresas
    const shareDirect = await admin('POST', '/api/platform/shared-contents', {
      sourceOrganizationId: orgA,
      contentKind: 'MEDIA',
      sourceId: assetAId,
      title: 'Campanha Nacional Oficial',
      targetScope: 'ALL',
      requireValidation: false
    });
    assert.equal(shareDirect.status, 200);
    const directId = shareDirect.body.item.id;

    const listTenant = await tenant('GET', '/api/org/shared-contents');
    assert.equal(listTenant.status, 200);
    assert.ok(listTenant.body.items.some((i) => i.id === directId && i.read_only === true));

    const useDirect = await tenant('POST', `/api/org/shared-contents/${encodeURIComponent(directId)}/use`, { playlistId: plBId });
    assert.equal(useDirect.status, 200);
    assert.equal(useDirect.body.status, 'APPROVED');
    assert.equal(useDirect.body.attachedCount, 1);

    // Verifica que a Filial NÃO pode renomear nem duplicar o item compartilhado
    const plDetail = await tenant('GET', `/api/org/playlists/${encodeURIComponent(plBId)}`);
    const lockedAssetId = plDetail.body.playlist.items[0].media_asset_id;
    assert.ok(lockedAssetId);

    const renameAttempt = await tenant('PATCH', `/api/org/media/${encodeURIComponent(lockedAssetId)}`, { name: 'Alteracao indevida' });
    assert.equal(renameAttempt.status, 403);
    assert.equal(renameAttempt.body.code, 'SHARED_CONTENT_READ_ONLY');

    const dupAttempt = await tenant('POST', `/api/org/media/${encodeURIComponent(lockedAssetId)}/duplicate`, {});
    assert.equal(dupAttempt.status, 403);
    assert.equal(dupAttempt.body.code, 'SHARED_CONTENT_READ_ONLY');

    // 2) Compartilhamento COM VALIDAÇÃO apenas para Filial Destino
    const shareVal = await admin('POST', '/api/platform/shared-contents', {
      sourceOrganizationId: orgA,
      contentKind: 'MEDIA',
      sourceId: assetAId,
      title: 'Campanha VIP com Validação',
      targetScope: 'ORGANIZATION',
      targetOrganizationId: orgB,
      requireValidation: true
    });
    assert.equal(shareVal.status, 200);

    const reqUsage = await tenant('POST', `/api/org/shared-contents/${encodeURIComponent(shareVal.body.item.id)}/use`, { playlistId: plBId });
    assert.equal(reqUsage.status, 200);
    assert.equal(reqUsage.body.status, 'PENDING_VALIDATION');

    const approveRes = await admin('POST', `/api/platform/shared-contents/usages/${encodeURIComponent(reqUsage.body.usageId)}/validate`, { decision: 'APPROVE' });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.status, 'APPROVED');
    assert.equal(approveRes.body.attachedCount, 1);

    // 3) Rodapé criado direto na diagramação aparece automaticamente em Biblioteca -> Rodapés
    const frameCreate = await tenant('POST', '/api/org/techplay/modules/frame/resources', {
      name: 'Diagramação IA Zap',
      resourceType: 'layout',
      config: {
        layoutKey: 'footer',
        orientation: 'landscape',
        footer: { enabled: true, layoutStyle: 'classic', widgets: ['clock'], backgroundColor: '#0F172A', textColor: '#FFFFFF', message: 'Bem-vindo!' }
      }
    });
    assert.equal(frameCreate.status, 200);
    const footersRes = await tenant('GET', '/api/org/techplay/modules/footer');
    assert.equal(footersRes.status, 200);
    assert.ok((footersRes.body.resources || []).some((r) => String(r.name).includes('Diagramação IA Zap')));

    // 4) Agrupamento Universal aceita módulos (além de imagens/vídeos/áudios) e duração inline de módulo funciona
    const weatherCreate = await tenant('POST', '/api/org/techplay/modules/weather/resources', {
      name: 'Clima Salvador',
      resourceType: 'city',
      identifier: 'Salvador',
      config: { city: 'Salvador', country: 'Brasil', countryCode: 'BR', latitude: -12.97, longitude: -38.51, unit: 'CELSIUS' }
    });
    assert.equal(weatherCreate.status, 200);
    const weatherId = weatherCreate.body.resource.id;

    const grpCreate = await tenant('POST', '/api/org/playlist-groupings', {
      name: 'Bloco Misto Universal',
      defaultDurationSeconds: 12,
      items: [],
      resources: [{ resourceId: weatherId, durationSeconds: 20 }]
    });
    assert.equal(grpCreate.status, 200);
    assert.equal(grpCreate.body.grouping.asset_count, 1);

    const grpAttach = await tenant('POST', `/api/org/playlists/${encodeURIComponent(plBId)}/groupings`, {
      groupingId: grpCreate.body.grouping.id
    });
    assert.equal(grpAttach.status, 200);

    const plAfterGrp = await tenant('GET', `/api/org/playlists/${encodeURIComponent(plBId)}`);
    const modItem = (plAfterGrp.body.playlist.module_resources || []).find((m) => m.resource_id === weatherId);
    assert.ok(modItem, 'Recurso de módulo do agrupamento universal deve entrar na playlist');

    const durPatch = await tenant('PATCH', `/api/org/playlists/${encodeURIComponent(plBId)}/module-resources/${encodeURIComponent(modItem.id)}/duration`, {
      durationSeconds: 35
    });
    assert.equal(durPatch.status, 200);
    assert.equal(durPatch.body.duration_seconds, 35);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (runtime.close) await runtime.close();
  }
});
