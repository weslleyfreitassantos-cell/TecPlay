const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { readAppSource } = require('./support/app-source');

const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
const app = readAppSource();

test('Design System Onda 1: tokens oficiais de raio e tema definidos no :root', () => {
  for (const token of ['--r-sm:', '--r-md:', '--r-lg:', '--r-pill:', '--border:', '--accent:']) {
    assert.ok(css.includes(token), `Token obrigatório ausente no :root: ${token}`);
  }
});

test('Design System Onda 1: bloco UI-KIT PRIMITIVES existe e tem zero cores hex hardcoded', () => {
  const marker = '/* === UI-KIT PRIMITIVES (Onda 1) === */';
  const idx = css.indexOf(marker);
  assert.ok(idx >= 0, 'Bloco UI-KIT PRIMITIVES não encontrado em public/styles.css');
  const section = css.slice(idx);
  for (const cls of ['.ui-toolbar', '.ui-pills', '.ui-pill', '.ui-card', '.ui-side-card', '.ui-badge', '.ui-toggle-row', '.ui-empty', '.ui-modal-sm', '.ui-modal-md', '.ui-modal-lg']) {
    assert.ok(section.includes(cls), `Primitivo CSS ausente: ${cls}`);
  }
  const hardcodedHex = section.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  assert.deepEqual(hardcodedHex, [], `Cores hex hardcoded proibidas no bloco UI-KIT PRIMITIVES: ${hardcodedHex.join(', ')}`);
});

test('Design System Onda 2 e 4: 00-ui-kit.js expõe os primitivos oficiais e dispatcher central de DOM', () => {
  for (const fn of ['window.uiBadge', 'window.uiPills', 'window.uiToolbar', 'window.uiSideCard', 'window.uiToggleRow', 'window.uiEmptyState', 'window.uiPageHeader', 'window.uiOnContentRender', 'window.uiOnModalRender']) {
    assert.ok(app.includes(fn), `Helper obrigatório ausente em 00-ui-kit.js: ${fn}`);
  }
  const observers = app.match(/new\s+MutationObserver\s*\(/g) || [];
  assert.ok(observers.length <= 32, `Número de MutationObservers (${observers.length}) excedeu o teto (32). Use uiOnContentRender / uiOnModalRender.`);
});
