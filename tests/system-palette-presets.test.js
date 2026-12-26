const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const app = readAppSource();
const defaults = { sharedPrimary: '#2B6FD6', sharedMenu: null, sharedCompanyActive: '#294B67', enabled: { dark: true, light: true }, dark: { primary: '#2B6FD6', secondary: '#70C8F3' }, light: { primary: '#1F63C2', secondary: '#1379AC' } };
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
const build = () => new Function('DEFAULT_SYSTEM_PALETTE', `
  ${slice('function withoutOldDefaultGreen(', 'function systemSurfaceColor(')}
  ${slice('const SYSTEM_PALETTE_PRESETS', '// fim das paletas prontas')}
  return { SYSTEM_PALETTE_PRESETS, composeSystemPalette, normalizedSystemPalette, typedHexColor: typeof typedHexColor === 'function' ? typedHexColor : null };
`)(defaults);

test('cada paleta pronta continua igual depois de salva e lida de novo', () => {
  const { SYSTEM_PALETTE_PRESETS, composeSystemPalette, normalizedSystemPalette } = build();
  assert.ok(SYSTEM_PALETTE_PRESETS.length >= 6);
  for (const preset of SYSTEM_PALETTE_PRESETS) {
    const stored = JSON.parse(JSON.stringify(composeSystemPalette(preset)));
    const read = normalizedSystemPalette(stored);
    assert.equal(read.sharedBackground, preset.background, preset.name);
    assert.equal(read.sharedMenu, preset.menu, preset.name);
    assert.equal(read.sharedCompanyActive, preset.companyActive, preset.name);
    for (const theme of ['dark', 'light']) {
      const primary = read.enabled[theme] === false ? read.sharedPrimary : read[theme].primary;
      assert.equal(primary, preset.primary, `${preset.name} ${theme}`);
    }
  }
});

test('escolher só a cor principal não vira cor de fundo', () => {
  const { composeSystemPalette, normalizedSystemPalette } = build();
  const read = normalizedSystemPalette(composeSystemPalette({ primary: '#B4233A', background: null, menu: null }));
  assert.equal(read.sharedBackground, null);
  assert.equal(read.dark.primary, '#B4233A');
});

test('as cinco cores (principal, apoio, fundo, menu e empresa ativa) são guardadas nas paletas', () => {
  const { SYSTEM_PALETTE_PRESETS, composeSystemPalette, normalizedSystemPalette } = build();
  for (const preset of SYSTEM_PALETTE_PRESETS.slice(1)) {
    assert.match(preset.secondary || '', /^#[0-9A-F]{6}$/i, preset.name);
    const read = normalizedSystemPalette(composeSystemPalette(preset));
    assert.equal(read.dark.secondary, preset.secondary);
    assert.equal(read.light.secondary, preset.secondary);
  }
  const plain = composeSystemPalette({ primary: '#2B6FD6', secondary: null, background: null, menu: null });
  assert.deepEqual([plain.dark.secondary, plain.light.secondary], [defaults.dark.secondary, defaults.light.secondary], 'sem apoio escolhido, cada tema usa o seu');
  assert.equal(plain.sharedCompanyActive, '#294B67', 'sem cor própria, usa o padrão atual do seletor de empresa');
});

test('o código da cor vale com ou sem #, e incompleto não muda nada', () => {
  const { typedHexColor } = build();
  assert.equal(typedHexColor(' 0e7c9e '), '#0E7C9E');
  assert.equal(typedHexColor('#0E7C9E'), '#0E7C9E');
  assert.equal(typedHexColor('#0E7'), null);
  assert.equal(typedHexColor('azul'), null);
});

test('sair da aba sem salvar devolve as cores salvas; depois de salvar não mexe em nada', () => {
  const run = (dirty) => new Function(`
    let paletteDirty = ${dirty}, activeSystemPalette = { sharedBackground: '#062B36' }, systemPaletteDraft = {}, applied = 0;
    const applySystemPaletteForTheme = () => { applied += 1; };
    ${slice('let paletteSaved', '// fim da prévia sem salvar')}
    paletteSaved = { sharedBackground: null };
    leaveUnsavedPalette();
    return { background: activeSystemPalette.sharedBackground, applied, paletteDirty };
  `)();
  assert.deepEqual(run(true), { background: null, applied: 1, paletteDirty: false });
  assert.deepEqual(run(false), { background: '#062B36', applied: 0, paletteDirty: false });
});

test('com fundo escolhido, mapa e gráfico do dashboard seguem a cor dos outros quadros; sem fundo, ficam como eram', () => {
  const run = (background) => new Function('background', `
    const root = { attrs: new Set(), style: { setProperty() {}, removeProperty() {} }, toggleAttribute(name, on) { if (on) this.attrs.add(name); else this.attrs.delete(name); } };
    const document = { documentElement: root };
    const DEFAULT_SYSTEM_PALETTE = {}, activeSystemPalette = { sharedBackground: background, enabled: { dark: !background, light: !background } };
    const systemSurfaceColor = (base) => base, studioHexToRgb = () => [0, 0, 0], studioContrastColor = (c) => c;
    ${fs.readFileSync(path.join(__dirname, '..', 'public', 'js', '00-color-contrast.js'), 'utf8')}
    ${slice('function applySystemBackgroundForTheme(', 'function applySystemPaletteForTheme(')}
    applySystemBackgroundForTheme('light');
    return root.attrs.has('data-custom-bg');
  `)(background);
  assert.equal(run('#062B36'), true);
  assert.equal(run(null), false);
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(css, /:root\[data-custom-bg\] \.dashboard-chart-card,\s*:root\[data-custom-bg\] \.dashboard-map-card \{[^}]*background: var\(--surface\)/);
});

test('a aba de cores mostra a miniatura da tela no escuro e no claro, com as cores escolhidas', () => {
  const markup = new Function('choice', `
    const paletteMockColors = (value, theme) => ({ background: theme + '-fundo', surface: 's', text: 't', menu: value.menu, primary: value.primary, secondary: '#0284C7', companyActive: '#1F4E79' });
    const studioContrastColor = () => '#fff';
    ${slice('function paletteMockMarkup(', 'function paletteDots(')}
    return paletteMockMarkup(choice);
  `)({ primary: '#B4233A', menu: '#3A0C18' });
  for (const part of ['Tema escuro', 'Tema claro', 'dark-fundo', 'light-fundo', '#B4233A', '#3A0C18', '#0284C7', '#1F4E79', 'Adicionar tela', 'Ação secundária', 'Empresa ativa']) assert.ok(markup.includes(part), part);
  assert.match(app, /data-palette-mocks><\/div>/);
  assert.match(app, /querySelector\('\[data-palette-mocks\]'\)\.innerHTML = paletteMockMarkup\(choice, state\.user/);
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(css, /\.topbar-division-picker[^\{]*\{[^}]*var\(--company-active-bg/);
  assert.match(css, /\.palette-mock-secondary[^\{]*\{[^}]*var\(--sample-secondary/);
});

test('a tela Cores internas do sistema usa o mesmo painel de paletas e tamanho da fonte da Personalização', async () => {
  const fnSource = slice('async function loadSystemColorsView()', 'let dashboardWidgetData');
  const html = await new Function(`
    const state = { user: { role: 'TENANT_ADMIN', organizationName: 'Emedia' } };
    const request = async () => ({ palette: {} });
    let activeSystemPalette = null, systemPaletteDraft = null;
    const normalizedSystemPalette = (v) => v || {};
    const applySystemPaletteForTheme = () => {};
    const escapeHtml = (v) => String(v);
    const translateText = (v) => String(v);
    ${fnSource}
    return loadSystemColorsView();
  `)();
  assert.ok(html.includes('system-internal-color-card'));
  assert.ok(html.includes('system-internal-color-body'));
  assert.ok(html.includes('data-action="system-colors-back"'));
  assert.equal(html.includes('data-system-palette-theme'), false);
  assert.equal(html.includes('Usar uma paleta específica'), false);
});
