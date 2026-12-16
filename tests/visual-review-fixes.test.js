const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const app = readAppSource();
const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
const fn = (name) => { const start = app.indexOf(`function ${name}(`); const end = app.indexOf('\n}\n', start); return new Function(`${app.slice(start, end + 2)}; return ${name};`)(); };

test('elemento com o atributo hidden some mesmo quando é botão', () => {
  assert.match(css, /^\[hidden\] \{ display: none !important; \}$/m);
});

test('gráfico de licenças compara empresas sem ligar categorias', () => {
  assert.match(app, /function dashboardLicenseComparison/);
  assert.match(app, /dashboard-license-track/);
  assert.match(app, /chartOrganizations[.]length > 1 [ ?]/);
});

test('mapa aparece no painel mesmo sem telas com localização', () => {
  const panel = fn('dashboardMapPanel');
  const empty = panel({ terminals: [] }, 2);
  assert.match(empty, /id="terminalMap"/);
  assert.match(empty, /0 telas com localização/);
  assert.match(empty, /2 telas sem localização/);
  assert.match(empty, /data-view="terminals"/);
  assert.match(panel({ terminals: [{ id: 't1' }] }, 1), /id="terminalMap"/);
});
