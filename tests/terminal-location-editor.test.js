const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/36-localizacao-aparelho.js', 'utf8');

test('botão de localização abre o editor e salva na empresa da tela', async () => {
  let click, submit, saved, markup;
  const terminal = { id: 'screen-1', organization_id: 'org-1', name: 'Tela', latitude: -12, longitude: -38 };
  const context = vm.createContext({
    state: { user: { role: 'SUPER_ADMIN' } },
    escapeHtml: String, translateText: String, localizedText: value => value,
    request: async (url, options) => {
      if (!options) return { terminal };
      saved = { url, options };
    },
    infoModal: () => {},
    openModal: (title, body, label, handler) => { markup = body; submit = handler; },
    invalidateDashboardMap: () => {}, toast: () => {},
    document: {
      addEventListener: () => {},
      querySelector: selector => selector.includes('data-location-edit')
        ? { addEventListener: (_, handler) => { click = handler; } } : null
    }
  });
  vm.runInContext(source, context);
  await context.openTerminalLocationMap({ dataset: { id: 'screen-1', orgId: 'org-1' } });
  assert.equal(typeof click, 'function');
  click();
  assert.match(markup, /name="latitude"/);
  assert.match(markup, /name="longitude"/);
  await submit(new Map([['locationLabel', 'Recepção'], ['latitude', '-12.9'], ['longitude', '-38.5']]));
  assert.equal(saved.url, '/api/organizations/org-1/terminals/screen-1/location');
  assert.equal(saved.options.method, 'PUT');
  assert.equal(JSON.parse(saved.options.body).latitude, '-12.9');
});
