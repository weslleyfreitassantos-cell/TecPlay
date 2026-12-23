const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const sharp = require('sharp');
const { createApp } = require('../src/server');
const { get, run } = require('../src/db');

async function setup() {
  const dir = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'tecplay-studio-branding-'));
  const previous = process.env.STUDIO_BRANDING_DATA_DIR;
  process.env.STUDIO_BRANDING_DATA_DIR = dir;
  const runtime = await createApp({ dbPath: ':memory:', sessionSecret: crypto.randomUUID(), seed: true });
  const server = await new Promise(resolve => {
    const httpServer = runtime.app.listen(0, '127.0.0.1', () => resolve(httpServer));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function api(url, options = {}) {
    const response = await fetch(base + url, { ...options, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) } });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const isImage = (response.headers.get('content-type') || '').startsWith('image/');
    const body = isImage ? {} : await response.json().catch(() => ({}));
    const bytes = isImage ? Buffer.from(await response.arrayBuffer()) : null;
    return { response, status: response.status, body, bytes };
  }
  return {
    dir,
    runtime,
    base,
    api,
    close: () => new Promise(resolve => server.close(async () => {
      await runtime.close();
      if (previous === undefined) delete process.env.STUDIO_BRANDING_DATA_DIR;
      else process.env.STUDIO_BRANDING_DATA_DIR = previous;
      await fs.rm(dir, { recursive: true, force: true });
      resolve();
    }))
  };
}

async function login(s, email = 'admin@techplay.local') {
  const result = await s.api('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'TechPlay123!' })
  });
  assert.equal(result.status, 200);
}

async function upload(s, kind, buffer, filename, type = 'image/png') {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type }), filename);
  return s.api(`/api/admin/studio-branding/${kind}`, { method: 'POST', body: form });
}

test('branding público tem fallback seguro e não expõe configurações administrativas', async () => {
  const s = await setup();
  try {
    const publicBranding = await s.api('/api/public/branding');
    assert.equal(publicBranding.status, 200);
    assert.deepEqual(Object.keys(publicBranding.body.branding).sort(), ['card_corner', 'favicon', 'favicon_url', 'login_background', 'login_card_color', 'login_card_mode', 'login_layout', 'login_logo_url', 'login_message', 'login_title', 'logo_size', 'show_login_language_picker', 'studio_logo_url', 'studio_primary_color', 'support_email', 'version']);
    assert.equal(publicBranding.body.branding.favicon_url, '/techplay-favicon.png?v=20261209');
    assert.equal(publicBranding.body.branding.login_logo_url, null);
    assert.equal(publicBranding.body.branding.studio_logo_url, null);
    assert.equal(publicBranding.body.branding.studio_primary_color, '#2B6FD6');
    assert.equal(publicBranding.body.branding.login_card_mode, 'TRANSPARENT');
    assert.equal(publicBranding.body.branding.login_card_color, '#E7EDF3');
    assert.equal(publicBranding.body.branding.show_login_language_picker, true);
    assert.deepEqual(publicBranding.body.branding.login_background, { mode: 'SOLID', color: '#0A111E', color2: '#101114', direction: 'to right', overlay_opacity: 0.35, image_url: null });
    assert.equal((await s.api('/api/admin/studio-branding')).status, 401);
    await login(s, 'admin@cocacola.local');
    assert.equal((await s.api('/api/admin/studio-branding')).status, 403);
    assert.equal((await s.api('/api/public/branding/assets/login')).status, 404);
  } finally { await s.close(); }
});

test('seletor de idioma do login é opcional e a preferência chega ao branding público', async () => {
  const s = await setup();
  try {
    await login(s);
    const endpoint = '/api/admin/studio-branding/login-texts';
    const options = { method: 'PUT', headers: { 'Content-Type': 'application/json' } };
    const hidden = await s.api(endpoint, { ...options, body: JSON.stringify({ layout: 'CARD', showLanguagePicker: false }) });
    assert.equal(hidden.status, 200, JSON.stringify(hidden.body));
    assert.equal(hidden.body.show_login_language_picker, false);
    assert.equal((await s.api('/api/public/branding')).body.branding.show_login_language_picker, false);

    const invalid = await s.api(endpoint, { ...options, body: JSON.stringify({ layout: 'CARD', showLanguagePicker: 'false' }) });
    assert.equal(invalid.status, 400);

    const enabled = await s.api(endpoint, { ...options, body: JSON.stringify({ layout: 'CARD', showLanguagePicker: true }) });
    assert.equal(enabled.status, 200, JSON.stringify(enabled.body));
    assert.equal((await s.api('/api/public/branding')).body.branding.show_login_language_picker, true);
  } finally { await s.close(); }
});

test('paleta persiste a cor do seletor de empresa ativa e recusa HEX inválido', async () => {
  const s = await setup();
  try {
    await login(s);
    const endpoint = '/api/admin/studio-system-palette';
    const defaults = await s.api(endpoint);
    assert.equal(defaults.status, 200);
    assert.equal(defaults.body.palette.sharedCompanyActive, '#294B67');
    const palette = { ...defaults.body.palette, sharedCompanyActive: '#A03472' };
    const saved = await s.api(endpoint, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ palette }) });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.palette.sharedCompanyActive, '#A03472');
    const invalid = await s.api(endpoint, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ palette: { ...palette, sharedCompanyActive: 'rosa' } }) });
    assert.equal(invalid.status, 400);
    assert.equal((await s.api(endpoint)).body.palette.sharedCompanyActive, '#A03472');
  } finally { await s.close(); }
});

test('Super Admin carrega a logo da empresa selecionada com asset restrito à rota administrativa', async () => {
  const s = await setup();
  try {
    const organization = await get(s.runtime.db, "SELECT id FROM organizations WHERE name='Coca-Cola' AND status='ACTIVE'");
    assert.ok(organization?.id);
    await login(s, 'admin@cocacola.local');
    const form = new FormData();
    form.append('file', new Blob([await sharp({ create: { width: 180, height: 60, channels: 4, background: { r: 15, g: 60, b: 130, alpha: 1 } } }).png().toBuffer()], { type: 'image/png' }), 'company-logo.png');
    const uploaded = await s.api('/api/studio/branding/studio', { method: 'POST', body: form });
    assert.equal(uploaded.status, 200, JSON.stringify(uploaded.body));

    await login(s);
    const branding = await s.api(`/api/admin/organizations/${encodeURIComponent(organization.id)}/studio-branding`);
    assert.equal(branding.status, 200, JSON.stringify(branding.body));
    assert.match(branding.body.branding.studio_logo_url, new RegExp(`/api/admin/organizations/${organization.id}/studio-branding/assets/studio`));
    const asset = await s.api(branding.body.branding.studio_logo_url);
    assert.equal(asset.status, 200);
    const directory = await s.api('/api/admin/company-directory');
    const listed = directory.body.organizations.find(item => item.id === organization.id);
    assert.ok(listed.avatar_url);
    const thumbnail = await s.api(listed.avatar_url);
    assert.equal(thumbnail.status, 200);
    const imageInfo = await sharp(thumbnail.bytes).metadata();
    assert.ok(imageInfo.width <= 192 && imageInfo.height <= 192);

    await login(s, 'admin@cocacola.local');
    assert.equal((await s.api(branding.body.branding.studio_logo_url)).status, 403);
  } finally { await s.close(); }
});

test('título da aba é personalizável por empresa e favicon entrega versões nítidas', async () => {
  const s = await setup();
  try {
    await login(s, 'admin@cocacola.local');
    const saved = await s.api('/api/studio/branding/login-background', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'SOLID', color: '#0A111E', site_title: 'Painel da Coca-Cola' })
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.branding.site_title_custom, 'Painel da Coca-Cola');
    const loaded = await s.api('/api/studio/branding');
    assert.equal(loaded.body.branding.site_title, 'Painel da Coca-Cola');

    const image = await sharp({ create: { width: 420, height: 120, channels: 4, background: { r: 20, g: 90, b: 180, alpha: 1 } } }).png().toBuffer();
    const form = new FormData();
    form.append('file', new Blob([image], { type: 'image/png' }), 'company-icon.png');
    const uploaded = await s.api('/api/studio/branding/favicon', { method: 'POST', body: form });
    assert.equal(uploaded.status, 200, JSON.stringify(uploaded.body));
    const assetUrl = uploaded.body.branding.favicon_url;
    const asset = await s.api(`${assetUrl}&size=192`);
    assert.equal(asset.status, 200);
    const metadata = await sharp(asset.bytes).metadata();
    assert.equal(metadata.width, 192);
    assert.equal(metadata.height, 192);
    const masterPath = (await get(s.runtime.db, 'SELECT favicon_path FROM organization_branding_settings WHERE organization_id=(SELECT id FROM organizations WHERE name=\'Coca-Cola\')')).favicon_path;
    assert.equal((await sharp(masterPath).metadata()).width, 1024);
  } finally { await s.close(); }
});

test('background do login suporta cor sólida, imagem, imagem com degradê e cache seguro', async () => {
  const s = await setup();
  try {
    await login(s);
    const largeBackground = await sharp({ create: { width: 5000, height: 3000, channels: 3, background: '#123456' } }).jpeg({ quality: 82 }).toBuffer();
    const uploaded = await upload(s, 'login-background', largeBackground, 'login-background.jpg', 'image/jpeg');
    assert.equal(uploaded.status, 200, JSON.stringify(uploaded.body));
    const afterUpload = await s.api('/api/admin/studio-branding');
    assert.equal(afterUpload.body.branding.login_background_mode, 'IMAGE');
    assert.equal(afterUpload.body.branding.login_background_has_image, true);
    assert.ok(afterUpload.body.branding.login_background.image_url);
    const publicAfterUpload = await s.api('/api/public/branding');
    assert.equal(publicAfterUpload.body.branding.login_background.mode, 'IMAGE');
    assert.match(publicAfterUpload.body.branding.login_background.image_url, /login-background/);
    assert.equal('login_background_image_path' in publicAfterUpload.body.branding, false);
    const asset = await fetch(`${s.base}${publicAfterUpload.body.branding.login_background.image_url}`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('content-type') || '', /^image\/webp/);
    const metadata = await sharp(Buffer.from(await asset.arrayBuffer())).metadata();
    assert.ok(metadata.width <= 4096 && metadata.height <= 4096);

    const gradient = await s.api('/api/admin/studio-branding/login-background', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'IMAGE_GRADIENT', color: '#102030', color2: '#D02040', direction: '135deg', overlay_opacity: 0.65, studio_primary_color: '#8A2BE2', login_card_mode: 'SOLID', login_card_color: '#F5EAD0' }) });
    assert.equal(gradient.status, 200, JSON.stringify(gradient.body));
    assert.equal(gradient.body.branding.login_background_mode, 'IMAGE_GRADIENT');
    assert.equal(gradient.body.branding.login_background_color, '#102030');
    assert.equal(gradient.body.branding.login_background_overlay_opacity, 0.65);
    assert.equal(gradient.body.branding.login_background_direction, '135deg');
    assert.equal(gradient.body.branding.studio_primary_color, '#8A2BE2');
    assert.equal(gradient.body.branding.login_card_mode, 'SOLID');
    assert.equal(gradient.body.branding.login_card_color, '#F5EAD0');
    const publicGradient = await s.api('/api/public/branding');
    assert.deepEqual(publicGradient.body.branding.login_background, { mode: 'IMAGE_GRADIENT', color: '#102030', color2: '#D02040', direction: '135deg', overlay_opacity: 0.65, image_url: publicGradient.body.branding.login_background.image_url });
    assert.equal(publicGradient.body.branding.studio_primary_color, '#8A2BE2');
    assert.equal(publicGradient.body.branding.login_card_mode, 'SOLID');
    assert.equal(publicGradient.body.branding.login_card_color, '#F5EAD0');

    const solid = await s.api('/api/admin/studio-branding/login-background', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'SOLID', color: '#ABCDEF' }) });
    assert.equal(solid.status, 200, JSON.stringify(solid.body));
    assert.equal(solid.body.branding.login_background_mode, 'SOLID');
    assert.equal(solid.body.branding.login_background_color, '#ABCDEF');
    assert.equal((await s.api('/api/admin/studio-branding/login-background', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'IMAGE' }) })).status, 200);
  } finally { await s.close(); }
});

test('logos de login e Studio são independentes, processam imagens e restauram individualmente', async () => {
  const s = await setup();
  try {
    await login(s);
    const largeLogin = await sharp({ create: { width: 5000, height: 3000, channels: 3, background: '#ffffff' } })
      .composite([{ input: await sharp({ create: { width: 1200, height: 480, channels: 3, background: '#e31b23' } }).png().toBuffer(), gravity: 'center' }])
      .jpeg({ quality: 82 }).toBuffer();
    const loginUpload = await upload(s, 'login', largeLogin, 'Maria-Antonia.jpg', 'image/jpeg');
    assert.equal(loginUpload.status, 200);
    const transparentStudio = await sharp({ create: { width: 800, height: 220, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const studioUpload = await upload(s, 'studio', transparentStudio, 'studio.png');
    assert.equal(studioUpload.status, 200);

    const loaded = await s.api('/api/admin/studio-branding');
    assert.equal(loaded.status, 200);
    const branding = loaded.body.branding;
    assert.equal(branding.login_logo_active_variant, 'ORIGINAL');
    assert.equal(branding.studio_logo_active_variant, 'ORIGINAL');
    assert.equal(branding.login_logo_has_original, true);
    assert.equal(branding.studio_logo_has_original, true);
    assert.notEqual(branding.login_logo_url, branding.studio_logo_url);
    assert.equal('login_logo_original_path' in branding, false);
    assert.equal('studio_logo_original_path' in branding, false);

    const loginAsset = await fetch(`${s.base}${branding.login_logo_url}`);
    assert.equal(loginAsset.status, 200);
    assert.match(loginAsset.headers.get('content-type') || '', /^image\//);
    const studioAsset = await fetch(`${s.base}${branding.studio_logo_url}`);
    assert.equal(studioAsset.status, 200);
    assert.match(studioAsset.headers.get('content-type') || '', /^image\//);

    if (branding.login_logo_has_processed) {
      const removed = await s.api('/api/admin/studio-branding/login/remove-background', { method: 'POST' });
      assert.equal(removed.status, 200);
      assert.equal(removed.body.branding.login_logo_active_variant, 'TRANSPARENT');
    }
    const original = await s.api('/api/admin/studio-branding/login/use-original', { method: 'POST' });
    assert.equal(original.status, 200);
    assert.equal(original.body.branding.login_logo_active_variant, 'ORIGINAL');
    const restored = await s.api('/api/admin/studio-branding/login/restore-default', { method: 'POST' });
    assert.equal(restored.status, 200);
    assert.equal(restored.body.branding.login_logo_url, null);
    assert.notEqual(restored.body.branding.studio_logo_url, null);
  } finally { await s.close(); }
});

test('logo de login com fundo preto remove halo escuro sem apagar o conteúdo', async () => {
  const s = await setup();
  try {
    await login(s);
    const shadow = Buffer.from('<svg width="360" height="220" xmlns="http://www.w3.org/2000/svg"><ellipse cx="180" cy="145" rx="112" ry="18" fill="#16385c" opacity="0.95"/><rect x="78" y="52" width="204" height="82" rx="18" fill="#08cfff"/><text x="180" y="190" text-anchor="middle" font-size="24" font-family="Arial" fill="#ffffff">Tec Play</text></svg>');
    const source = await sharp({ create: { width: 360, height: 220, channels: 3, background: '#000000' } }).composite([{ input: shadow }]).png().toBuffer();
    assert.equal((await upload(s, 'login', source, 'black-halo.png')).status, 200);
    const row = await get(s.runtime.db, 'SELECT login_logo_processed_path FROM studio_branding_settings WHERE id=1');
    assert.ok(row.login_logo_processed_path);
    const processed = await sharp(row.login_logo_processed_path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alphaAt = (x, y) => processed.data[(y * processed.info.width + x) * 4 + 3];
    assert.equal(alphaAt(180, 145), 0, 'o halo escuro abaixo do símbolo deve ficar transparente');
    assert.ok(alphaAt(180, 82) > 200, 'o símbolo deve permanecer visível');
    let textAlpha = 0;
    for (let y = 165; y < 205; y++) for (let x = 80; x < 280; x++) textAlpha = Math.max(textAlpha, alphaAt(x, y));
    assert.ok(textAlpha > 200, 'o texto da logo deve permanecer visível');
    let darkHaloPixels = 0;
    for (let i = 0; i < processed.data.length; i += 4) {
      if (processed.data[i + 3] > 0 && Math.max(processed.data[i], processed.data[i + 1], processed.data[i + 2]) < 155) darkHaloPixels += 1;
    }
    assert.equal(darkHaloPixels, 0, 'nenhum pixel escuro do fundo deve permanecer visível');
  } finally { await s.close(); }
});

test('branding bloqueia path traversal e mantém a fonte original separada da processada', async () => {
  const s = await setup();
  try {
    await login(s);
    const image = await sharp({ create: { width: 100, height: 60, channels: 3, background: '#ffffff' } }).jpeg().toBuffer();
    assert.equal((await upload(s, 'login', image, 'logo.jpg', 'image/jpeg')).status, 200);
    const row = await get(s.runtime.db, 'SELECT * FROM studio_branding_settings WHERE id=1');
    assert.ok(row.login_logo_original_path.startsWith(s.dir));
    assert.ok(row.login_logo_processed_path === null || row.login_logo_processed_path.startsWith(s.dir));
    await run(s.runtime.db, "UPDATE studio_branding_settings SET login_logo_original_path=?,login_logo_active_variant='ORIGINAL' WHERE id=1", [path.join(s.dir, '..', 'outside.png')]);
    assert.equal((await s.api('/api/public/branding/assets/login')).status, 404);
  } finally { await s.close(); }
});

test('UI expõe Personalização somente no Studio e mantém White Label Android separado', async () => {
  const appSource = readAppSource();
  const htmlSource = await fs.readFile(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const cssSource = await fs.readFile(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(appSource, /\[activeOrganization \? 'tenant-personalization' : 'personalization', 'Personalização'\]/);
  assert.match(appSource, /\/api\/public\/branding/);
  assert.match(appSource, /Logo da tela de login/);
  assert.match(appSource, /function applyFavicon/);
  assert.match(appSource, /brandingPreviewUrl\(brand\.studio_logo_url\) \|\| brandingPreviewUrl\(brand\.login_logo_url\)/);
  assert.match(appSource, /Logo interna do sistema/);
  assert.match(appSource, /Background da tela de login/);
  assert.match(appSource, /data-studio-login-card-transparent/);
  assert.match(appSource, /data-studio-login-card-color/);
  assert.match(appSource, /studio-login-device-previews/);
  assert.match(appSource, /data-studio-preview-zoom="\$\{device\}" role="button" tabindex="0"/);
  assert.match(appSource, /function openStudioPreviewZoom\(preview\)/);
  assert.match(appSource, /preview\.dataset\.studioPreviewZoom \|\| preview\.dataset\.tenantPreviewZoom/);
  assert.match(appSource, /closest\('\[data-studio-preview-zoom\], \[data-tenant-preview-zoom\]'\)/);
  assert.match(appSource, /clone\.removeAttribute\('data-tenant-preview-zoom'\)/);
  assert.match(appSource, /dialog\.showModal\(\)/);
  assert.match(appSource, /event\.key\)\) return/);
  assert.match(appSource, /Pré-visualização/);
  assert.match(appSource, /Cor do sistema interno/);
  assert.match(appSource, /Usada nos botões, seleções e destaques internos do Studio/);
  assert.match(appSource, /Cor do fundo do login/);
  assert.match(appSource, /data-studio-background-file-name/);
  assert.match(appSource, /loginCustomizationState/);
  assert.match(appSource, /Imagem \+ degradê/);
  assert.match(appSource, /value="SOLID"/);
  assert.match(appSource, /value="IMAGE"/);
  assert.match(appSource, /value="IMAGE_GRADIENT"/);
  assert.match(appSource, /class="studio-background-image-field"[\s\S]*?data-studio-background-upload/);
  assert.match(appSource, /function systemLogoControl\(/);
  assert.match(appSource, /systemInternalColorCard\(tenantBrandingData, 'tenant', inherited\)/);
  assert.match(appSource, /mode\?\.value === 'SOLID'\) \{ mode\.value = 'IMAGE'/);
  assert.match(cssSource, /\.studio-login-preview-screen \{[^}]*overflow: hidden/);
  assert.match(appSource, /fields\.hidden = !visible/);
  assert.match(appSource, /fields\.style\.display = visible \? 'block' : 'none'/);
  assert.match(appSource, /select\[data-studio-background-mode\]/);
  assert.match(appSource, /studio-background-save/);
  assert.match(appSource, /studioBackgroundPendingFile/);
  assert.match(appSource, /previewImageUrl/);
  assert.match(appSource, /bindStudioBackgroundUpload/);
  assert.match(appSource, /URL\.createObjectURL\(file\)/);
  assert.match(appSource, /data-studio-background-dirty-state/);
  assert.match(appSource, /async function refreshPersonalizationView\(\{ preserveBackgroundDraft = false \} = \{\}\)/);
  assert.match(appSource, /const draft = preserveBackgroundDraft \? \{ values: studioBackgroundFormValues\(\), pendingImageFile: studioBackgroundPendingFile, dirty: studioBackgroundDirty \}/);
  assert.match(appSource, /restoreStudioBackgroundDraft\(draft\)/);
  assert.match(appSource, /set\('select\[data-studio-background-mode\]', values\.mode\)/);
  assert.match(appSource, /await refreshPersonalizationView\(\{ preserveBackgroundDraft: true \}\)/);
  assert.match(appSource, /markStudioBackgroundDirty/);
  assert.match(appSource, /studio-primary-color/);
  assert.match(appSource, /linear-gradient\(\$\{direction\}/);
  assert.match(appSource, /background-size:cover/);
  assert.match(appSource, /studioBackgroundStyle/);
  assert.match(appSource, /function showCustomerDetail/);
  assert.doesNotMatch(appSource, /<h4>Licenças<\/h4><div class="mini-list">/);
  assert.doesNotMatch(appSource, /<h4>Últimas ações<\/h4>/);
  assert.match(appSource, /loginScreen\.style\.cssText/);
  assert.match(appSource, /cache: 'no-store'/);
  assert.match(htmlSource, /data-studio-logo="login"/);
  assert.match(htmlSource, /data-studio-logo="studio"/);
  assert.match(htmlSource, /id="siteFavicon"/);
  assert.match(htmlSource, /href="\/api\/public\/branding\/assets\/favicon\?size=32&initial=1"/);
  assert.doesNotMatch(htmlSource, /Entrar na central/);
  assert.doesNotMatch(htmlSource, /Entrar na central de mídia/);
  assert.match(cssSource, /\.studio-branding-grid/);
  assert.match(cssSource, /--brand-primary/);
  assert.match(cssSource, /\.login-card[^\n]*backdrop-filter/);
  assert.match(cssSource, /\.login-screen::before/);
  assert.doesNotMatch(cssSource, /border-top: 2px solid var\(--green\)/);
  assert.match(cssSource, /--studio-primary/);
  assert.match(cssSource, /--space-1: 4px/);
  assert.match(cssSource, /--space-7: 32px/);
  assert.match(cssSource, /input\[type="range"\].*width: 100%/);
  assert.match(cssSource, /body \{ margin: 0; min-width: 0;/);
  assert.match(cssSource, /studio-branding-actions.*gap:/);
  assert.doesNotMatch(appSource, /data-login-background-pick|login-media-section/);
  assert.match(appSource, /\['identity', 'Identidade visual', '\.studio-branding-card'\]/);
  assert.match(cssSource, /studio-login-device-desktop \.studio-login-preview-card \{ width: min\(66%, 360px\)/);
  assert.match(cssSource, /#content\[data-brand-tab="identity"\] \.studio-background-card \{ grid-column: 1 \/ -1; \}/);
  assert.match(cssSource, /#content\[data-brand-tab="identity"\] \.studio-background-card > \.studio-branding-actions \{ order: 3/);
  assert.match(cssSource, /studio-background-card.*split-grid.*column-gap/);
  assert.match(cssSource, /studio-login-preview-zoom-dialog/);
  assert.match(cssSource, /studio-login-preview-zoom-screen\[data-zoom-device="mobile"\]/);
  assert.match(cssSource, /\.panel > \.split-grid \{ padding: 24px 26px; \}/);
  assert.match(cssSource, /\.wl-identity-panel \.split-grid \{ align-items: start; \}/);
  assert.match(cssSource, /\.wl-identity-panel \.split-grid > \.field \{ align-self: start; \}/);
  assert.match(cssSource, /\.wl-build-actions[^}]*justify-content: center/);
  assert.match(cssSource, /\.wl-build-history-panel \.table-wrap th:last-child/);
  assert.match(cssSource, /\.wl-build-history-panel \.table-wrap th:last-child,[\s\S]*text-align: center/);
  assert.match(cssSource, /\.brand-logo-login \{[^}]*height: 180px/);
  assert.match(cssSource, /\.brand-logo-sidebar \{[^}]*height: 96px/);
});

test('logo interna prioriza a marca da empresa e ignora respostas de branding antigas', async () => {
  const appSource = readAppSource();
  assert.match(appSource, /studio: \[brandingAssetRequestUrl\(studioBrandingData\.studio_logo_url\), brandingAssetRequestUrl\(studioBrandingData\.login_logo_url\)\]/);
  assert.match(appSource, /const generation = Number\(image\.dataset\.brandingGeneration \|\| 0\) \+ 1/);
  assert.match(appSource, /if \(image\.dataset\.brandingGeneration !== String\(generation\)\) return/);
  assert.match(appSource, /sourceIndex \+= 1;\s+showCandidate\(\);/);
  assert.match(appSource, /let publicBrandingLoadGeneration = 0/);
  assert.match(appSource, /generation === publicBrandingLoadGeneration && activeBrandingOrganizationId\(\) === id/);
  assert.match(appSource, /const id = activeBrandingOrganizationId\(\);[\s\S]*?prepareCompanyBranding\(id\);[\s\S]*?preloadOrganizationBranding\(id, true\)/);
  assert.match(appSource, /function showCompanyBrandingPending\(\)/);
  assert.match(appSource, /studio-branding`/);
  assert.match(appSource, /resetDashboardMapState\(\);\s+await loadPublicBranding\(\);/);
  assert.match(appSource, /showApp = async function showAppWithCompanyPicker\(\) \{\s+if \(state\.user\?\.role === 'SUPER_ADMIN'[\s\S]*?tecplay-scoped-organization-\$\{state\.user\.id\}[\s\S]*?const result = await baseShowAppWithCompanyPicker\(\);/);
});

test('Logo padrão do menu e controles compactos da identidade da aba', async () => {
  const appSource = readAppSource();
  const htmlSource = await fs.readFile(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const cssSource = await fs.readFile(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(htmlSource, /data-studio-brand-fallback="studio" hidden><img src="\/techplay-favicon\.png/);
  assert.doesNotMatch(htmlSource, /data-studio-brand-fallback="studio">[\s\S]*?<span>Tec Player<\/span>/);
  assert.match(appSource, /data-tenant-site-title value="\$\{escapeHtml\(siteTitle\)\}" maxlength="80"/);
  assert.match(appSource, /data-tenant-site-title-mode/);
  assert.match(appSource, /site_title: document\.querySelector\('\[data-tenant-site-title\]'\)\?\.value\.trim\(\)/);
  assert.match(appSource, /\[16, 32, 48, 64, 96, 128, 180, 192, 256, 384, 512\]/);
  assert.match(appSource, /class="tenant-favicon-tab-preview"><img data-tenant-favicon-preview/);
  assert.match(appSource, /branding\.domain_hostname[\s\S]*?data-tenant-domain-hostname/);
  assert.doesNotMatch(appSource, /class="tenant-favicon-tab-preview"><img[^<]*<span/);
  assert.match(cssSource, /\.tenant-logo-color-toggle > input\[type="checkbox"\] \{[^}]*width: 16px/);
  assert.match(cssSource, /\.tenant-favicon-tab-preview \{[^}]*width: fit-content/);
});

test('personalização abre o endereço publicado da empresa e não expõe domínio pendente', () => {
  const appSource = readAppSource();
  const definition = appSource.match(/function tenantBrandIdentityMarkup\(branding\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(definition, 'renderizador da identidade da empresa');
  const render = vm.runInNewContext(`(${definition})`, {
    systemLogoControl: () => '',
    identityFileDescription: () => '',
    brandingPreviewUrl: value => value || '',
    escapeHtml: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;'),
    translateText: value => value,
  });
  const verified = render({ domain_hostname: 'unidade.exemplo.test', domain_status: 'VERIFIED' });
  assert.match(verified, /href="https:\/\/unidade\.exemplo\.test\/"/);
  assert.match(verified, /data-tenant-public-access-link[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
  const pending = render({ domain_hostname: 'unidade.exemplo.test', domain_status: 'PENDING' });
  assert.doesNotMatch(pending, /data-tenant-public-access-link/);
  assert.match(pending, /DNS pendente/);
  const unsafe = render({ domain_hostname: 'javascript:alert(1)', domain_status: 'VERIFIED' });
  assert.doesNotMatch(unsafe, /data-tenant-public-access-link/);
});

test('Contorno do painel de fundo alinha com identidade da aba em telas largas', async () => {
  const cssSource = await fs.readFile(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(cssSource, /\.tenant-branding-fields \.studio-login-editor-layout \{ align-items: stretch; \}/);
  assert.match(cssSource, /\.tenant-branding-fields \.studio-login-editor-controls \{ grid-template-rows: auto minmax\(0, 1fr\); \}/);
  assert.match(cssSource, /\.tenant-branding-fields \.studio-login-background-settings \{ height: 100%; box-sizing: border-box; \}/);
  assert.match(cssSource, /@media \(max-width: 1080px\)[^\n]*\.tenant-branding-fields \.studio-login-background-settings \{ height: auto; \}/);
});

test('card das cores fica contornado logo abaixo das opções da imagem de fundo', async () => {
  const appSource = readAppSource();
  const imageHint = appSource.indexOf('Imagens grandes são ajustadas automaticamente sem distorção.');
  const colorsCard = appSource.indexOf('<section class="studio-login-colors">');
  const gradientControls = appSource.indexOf('data-studio-background-fields="IMAGE_GRADIENT"');
  assert.ok(imageHint >= 0 && imageHint < colorsCard && colorsCard < gradientControls);

  const cssSource = await fs.readFile(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(cssSource, /\.studio-login-editor-controls \.studio-login-colors \{[^}]*padding: 14px 16px;[^}]*border: 1px solid var\(--line\);/);
  assert.match(cssSource, /\.studio-login-background-settings > \.studio-login-colors \{ order: 3; margin-top: 4px; \}/);
});

test('Prévia da cor da logo agrupa atualizações e limita processamento para mobile', async () => {
  const appSource = readAppSource();
  assert.match(appSource, /const TENANT_LOGO_PREVIEW_MAX_SIZE = 256/);
  assert.match(appSource, /function scheduleTenantLogoPreviewTint\(enabled, color\)[\s\S]*requestAnimationFrame/);
  assert.match(appSource, /const update = tenantLogoTintPending;[\s\S]*TENANT_LOGO_PREVIEW_SELECTOR/);
  assert.match(appSource, /img\[data-studio-logo="studio"\]/);
  assert.match(appSource, /function syncSavedInternalLogoColor\(\)[\s\S]*scheduleTenantLogoPreviewTint/);
  assert.match(appSource, /state\.view !== 'tenant-personalization'\) syncSavedInternalLogoColor\(\)/);
  assert.doesNotMatch(appSource, /1200 \/ Math\.max\(image\.naturalWidth, image\.naturalHeight\)/);
});

test('favicon independente da logo e cor da logo reversível', async () => {
  const s = await setup();
  try {
    await login(s, 'admin@cocacola.local');
    const logo = await sharp({ create: { width: 80, height: 40, channels: 4, background: { r: 20, g: 80, b: 180, alpha: 0.8 } } }).png().toBuffer();
    const icon = await sharp({ create: { width: 30, height: 50, channels: 4, background: { r: 220, g: 40, b: 30, alpha: 1 } } }).png().toBuffer();
    async function uploadTenant(kind, bytes, name) {
      const form = new FormData();
      form.append('file', new Blob([bytes], { type: 'image/png' }), name);
      return s.api('/api/studio/branding/' + kind, { method: 'POST', body: form });
    }
    const uploaded = await uploadTenant('studio', logo, 'logo.png');
    assert.equal(uploaded.status, 200);
    assert.equal(uploaded.body.branding.favicon_url, null);
    assert.deepEqual(uploaded.body.branding.studio_logo_file_info, { name: 'logo.png', format: 'PNG', width: 80, height: 40 });
    const favicon = await uploadTenant('favicon', icon, 'icon.png');
    assert.equal(favicon.status, 200);
    assert.deepEqual(favicon.body.branding.favicon_file_info, { name: 'icon.png', format: 'PNG', width: 30, height: 50 });
    const before = await s.api(favicon.body.branding.favicon_url + '&size=64');
    const save = enabled => s.api('/api/studio/branding/login-background', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'SOLID', logo_color_enabled: enabled, logo_color: '#00FF00' })
    });
    assert.equal((await save(true)).status, 200);
    const colored = await s.api('/api/studio/branding/assets/favicon?size=64');
    assert.deepEqual(colored.bytes, before.bytes);
    const original = await s.api('/api/studio/branding/assets/studio?original=1');
    assert.deepEqual(original.bytes, logo);
    assert.equal((await save(false)).status, 200);
    const restored = await s.api('/api/studio/branding/assets/studio');
    assert.deepEqual(restored.bytes, logo);
  } finally { await s.close(); }
});

test('login preview uses normal page scrolling', async () => {
  const css = await fs.readFile(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  const app = readAppSource();
  assert.match(app, /class="studio-login-preview-column" tabindex="0"/);
  assert.match(css, /\.studio-background-card \.studio-login-preview-column \{[^}]*position: static;[^}]*max-height: none;[^}]*overflow: visible;/);
  assert.doesNotMatch(css, /\.studio-background-card \.studio-login-preview-column \{[^}]*overflow-y: auto;/);
});

test('cores do login ficam agrupadas em uma grade compacta', async () => {
  const app = readAppSource();
  const css = await fs.readFile(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(app, /class="studio-login-color-grid" data-studio-login-color-grid/);
  assert.match(app, /card\.querySelector\('\[data-studio-login-color-grid\]'\)\?\.prepend\(wrapper\)/);
  assert.match(app, /card\.querySelector\('\[data-tenant-login-color-grid\]'\)\?\.prepend\(wrapper\)/);
  assert.match(css, /\.studio-login-color-grid \{[^}]*grid-template-columns: repeat\(auto-fit,/);
});

test('link de recuperação abre o modo de e-mail e tem fonte compacta', async () => {
  const html = await fs.readFile(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const css = await fs.readFile(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  const app = readAppSource();
  assert.match(html, /id="forgotPasswordButton" data-auth-mode="forgot"/);
  assert.match(app, /button\.dataset\.authMode === 'register'[\s\S]*?document\.getElementById\(focusTarget\)\?\.focus\(\)/);
  assert.match(app, /request\('\/api\/auth\/password-reset\/request'/);
  assert.match(css, /\.login-card \.auth-forgot button \{[^}]*font-size: calc\(12px/);
});

test('envio de recuperação não dispara autenticação de login', () => {
  const app = readAppSource();
  assert.match(app, /getElementById\('loginForm'\)\.addEventListener\('submit', async \(event\) => \{ if \(event\.currentTarget\.dataset\.authMode && event\.currentTarget\.dataset\.authMode !== 'login'\) return;/);
});

test('mensagem padrão do login é omitida e mensagens próprias são preservadas', () => {
  const app = readAppSource();
  const definition = app.match(/function loginMessageForDisplay\(value\) \{[\s\S]*?\n\}/)?.[0];
  const display = vm.runInNewContext('(' + definition + ')');
  assert.equal(display('Acesse o TecPlay para gerenciar suas telas e conteúdos.'), '');
  assert.equal(display('Access TecPlay to manage your screens and content.'), '');
  assert.equal(display('Acesso exclusivo da equipe'), 'Acesso exclusivo da equipe');
});

test('tamanho da fonte é isolado por empresa também para Super Admin', async () => {
  const s = await setup();
  try {
    await login(s);
    const root = await get(s.runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const child = 'linked-font-test';
    await run(s.runtime.db, "INSERT INTO organizations (id,name,parent_organization_id,type,status,created_at,updated_at) VALUES (?,?,?,'LINKED','ACTIVE',?,?)", [child, 'Santa Lúcia', root.id, new Date().toISOString(), new Date().toISOString()]);
    const endpoint = id => '/api/admin/organizations/' + encodeURIComponent(id) + '/system-palette';
    const initial = await s.api(endpoint(root.id));
    assert.equal(initial.status, 200);
    const save = async (id, fontScale) => s.api(endpoint(id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ palette: { ...initial.body.palette, fontScale } }) });
    assert.equal((await save(root.id, 1.45)).status, 200);
    assert.equal((await save(child, 1)).status, 200);
    assert.equal((await s.api(endpoint(root.id))).body.palette.fontScale, 1.45);
    assert.equal((await s.api(endpoint(child))).body.palette.fontScale, 1);
    assert.equal((await s.api('/api/admin/studio-system-palette')).body.palette.fontScale, undefined);
  } finally { await s.close(); }
});

test('Super Admin edita a identidade da empresa selecionada com os mesmos controles', async () => {
  const s = await setup();
  try {
    await login(s);
    const root = await get(s.runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const other = { id: crypto.randomUUID() };
    const now = new Date().toISOString();
    await run(s.runtime.db, "INSERT INTO organizations(id,name,parent_organization_id,type,status,created_at,updated_at) VALUES(?,?,?,'LINKED','ACTIVE',?,?)", [other.id, 'Filial', root.id, now, now]);
    const headers = { 'X-TecPlay-Branding-Organization': root.id, 'Content-Type': 'application/json' };
    const initial = await s.api('/api/studio/branding', { headers });
    assert.equal(initial.status, 200);
    assert.equal(initial.body.inheritance.can_choose_source, true);
    const globalBefore = await get(s.runtime.db, 'SELECT * FROM studio_branding_settings WHERE id=1');
    const update = await s.api('/api/studio/branding/login-background', { method: 'PUT', headers, body: JSON.stringify({ mode: 'SOLID', color: '#123456', site_title: 'Painel da empresa', logo_color_enabled: false }) });
    assert.equal(update.status, 200);
    const saved = await get(s.runtime.db, 'SELECT * FROM organization_branding_settings WHERE organization_id=?', [root.id]);
    assert.equal(saved.site_title, 'Painel da empresa');
    assert.equal(saved.login_background_color, '#123456');
    assert.equal(saved.logo_color, null);
    assert.deepEqual(await get(s.runtime.db, 'SELECT * FROM studio_branding_settings WHERE id=1'), globalBefore);
    const otherBrand = await s.api('/api/studio/branding', { headers: { ...headers, 'X-TecPlay-Branding-Organization': other.id } });
    assert.equal(otherBrand.status, 200);
    assert.notEqual(otherBrand.body.branding.site_title_custom, 'Painel da empresa');
    const png = await sharp({ create: { width: 40, height: 40, channels: 4, background: '#abcdef' } }).png().toBuffer();
    const form = new FormData(); form.append('file', new Blob([png], { type: 'image/png' }), 'favicon.png');
    const upload = await s.api('/api/studio/branding/favicon', { method: 'POST', headers: { 'X-TecPlay-Branding-Organization': root.id }, body: form });
    assert.equal(upload.status, 200);
    const read = await s.api('/api/studio/branding', { headers });
    assert.match(read.body.branding.favicon_url, /\/api\/admin\/organizations\//);
    const invalid = await s.api('/api/studio/branding', { headers: { ...headers, 'X-TecPlay-Branding-Organization': 'missing' } });
    assert.equal(invalid.status, 404);
  } finally { await s.close(); }
});

test('Editor recebe somente a paleta efetiva da empresa ativa', async () => {
  const s = await setup();
  try {
    await login(s);
    const root = await get(s.runtime.db, "SELECT id FROM organizations WHERE type='CUSTOMER' LIMIT 1");
    const customer = await get(s.runtime.db, "SELECT id FROM customers WHERE ? = 'customer-' || id", [root.id]);
    const initial = await s.api('/api/admin/organizations/' + root.id + '/system-palette');
    const palette = { ...initial.body.palette, sharedPrimary: '#8765AB' };
    const saved = await s.api('/api/admin/organizations/' + root.id + '/system-palette', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ palette })
    });
    assert.equal(saved.status, 200);
    const user = crypto.randomUUID(), now = new Date().toISOString();
    const hash = await require('bcryptjs').hash('SenhaTeste123!', 10);
    await run(s.runtime.db, "INSERT INTO users(id,customer_id,organization_id,name,email,password_hash,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'TENANT_ADMIN','ACTIVE',?,?)", [user,customer.id,root.id,'Editor','editor-palette@local.test',hash,now,now]);
    await run(s.runtime.db, "INSERT INTO memberships(user_id,organization_id,role,created_at) VALUES(?,?,'EDITOR',?)", [user,root.id,now]);
    const signed = await s.api('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'editor-palette@local.test', password: 'SenhaTeste123!' }) });
    assert.equal(signed.status, 200);
    const branding = await s.api('/api/active-branding?org=' + root.id);
    assert.equal(branding.status, 200);
    assert.deepEqual(branding.body.palette, saved.body.palette);
    assert.equal((await s.api('/api/active-branding?org=other')).status, 404);
    assert.equal((await s.api('/api/studio/system-palette', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ palette }) })).status, 403);
  } finally { await s.close(); }
});
