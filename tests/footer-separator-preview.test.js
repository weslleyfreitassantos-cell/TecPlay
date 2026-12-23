const assert = require('node:assert/strict');
const test = require('node:test');
const { readAppSource } = require('./support/app-source');

const app = readAppSource();
const start = app.indexOf('function footerTvBarMarkup(');
const helpers = app.slice(app.indexOf('function footerWeatherIcon('), start);
const footerTvBarMarkup = new Function('escapeHtml', `${helpers}${app.slice(start, app.indexOf('\n}\n', start) + 2)}; return footerTvBarMarkup;`)((value) => String(value));

test('a prévia do rodapé usa o separador escolhido e a cor dele', () => {
  const widgets = ['clock', 'weather', 'quotes'];
  const chevron = footerTvBarMarkup({ widgets, accentColor: '#2B6FD6' });
  assert.equal((chevron.match(/tvbar-sep is-chevron/g) || []).length, 2);
  assert.match(chevron, /--tvbar-sep:#2B6FD6/, 'sem cor própria usa a de destaque');
  const slash = footerTvBarMarkup({ widgets, accentColor: '#2B6FD6', separatorStyle: 'slash', separatorColor: '#F59E0B' });
  assert.equal((slash.match(/tvbar-sep is-slash/g) || []).length, 2);
  assert.match(slash, /--tvbar-sep:#F59E0B/);
});

test('a prévia mostra o rodapé no idioma escolhido para a TV', () => {
  const widgets = ['clock', 'weather', 'quotes'];
  const english = footerTvBarMarkup({ widgets, language: 'en' });
  assert.match(english, /Today/);
  assert.match(english, /Dollar/);
  assert.match(english, /R\$ 5\.74/);
  const spanish = footerTvBarMarkup({ widgets, language: 'es' });
  assert.match(spanish, /Hoy/);
  assert.match(spanish, /R\$ 5,74/);
  assert.match(footerTvBarMarkup({ widgets }), /Hoje/, 'português é o padrão');
});

test('a diagramação tem as abas Modelo e áreas e Rodapé interativo', () => {
  assert.match(app, /function syncFrameEditorTabs\(/);
  assert.match(app, /data-frame-tab="layout"/);
  assert.match(app, /data-frame-tab="footer"/);
  assert.match(app, /data-frame-footer-tab-badge/);
});
