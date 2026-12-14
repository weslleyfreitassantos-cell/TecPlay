const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const appSource = readAppSource();

test('White Label mantém os três blocos comerciais e estados de salvamento independentes', () => {
  assert.match(appSource, /data-action="wl-save-logo"/);
  assert.match(appSource, /data-action="wl-save-colors"/);
  assert.match(appSource, /stripSectionByHeading\(enhancedHtml, 'Gerados automaticamente'\)/);
  assert.match(appSource, /stripSectionByHeading\(enhancedHtml, 'Revisão de transparência'\)/);
  assert.match(appSource, /data-action="wl-remove-background"/);
  assert.match(appSource, /whiteLabelLogoDirty/);
});

test('White Label oculta sucessos, mantém erros visíveis e preserva o scroll após atualizar a tela', () => {
  assert.match(appSource, /if \(!isError && state\.organizationId && state\.organizationTab === 'white-label'\) return/);
  assert.match(appSource, /function refreshWhiteLabelViewPreservingScroll\(\)/);
  assert.match(appSource, /toast\(error\.message, true\)/);
  assert.match(appSource, /window\.scrollTo\(\{ top: scrollY, behavior: 'auto' \}\)/);
});

test('geração de APK fica no card final, é idempotente e mantém o mesmo job no polling', () => {
  assert.match(appSource, /Gerar versão do aplicativo/);
  assert.match(appSource, /Versões do aplicativo/);
  assert.match(appSource, /type="button" class="btn btn-primary" data-action="wl-build"/);
  assert.match(appSource, /whiteLabelBuildInFlight/);
  assert.match(appSource, /job\.is_current/);
  assert.match(appSource, /const current = builds\.find\(job => job\.is_current\)/);
  assert.match(appSource, /data-action="wl-retry-build"/);
  assert.match(appSource, /Gerar nova versão/);
  assert.match(appSource, /data-regenerate/);
  assert.match(appSource, /regenerate: target\.dataset\.regenerate === 'true'/);
  assert.match(appSource, /progress_percent/);
  assert.match(appSource, /progress_phase/);
  assert.match(appSource, /wl-build-progress/);
  assert.match(appSource, /setTimeout\(resolve, 1500\)/);
  assert.match(appSource, /refreshWhiteLabelViewPreservingScroll\(\)/);
});

test('histórico permite excluir versões concluídas ou com falha e mantém SUCCESS com download', () => {
  assert.match(appSource, /data-action="wl-delete-build"/);
  assert.match(appSource, /Excluir esta versão/);
  assert.match(appSource, /encodeURIComponent\(target\.dataset\.id\)/);
  assert.match(appSource, /method: 'DELETE'/);
  assert.match(appSource, /job\.status === 'SUCCESS' \? `?<a class="btn btn-secondary"/);
  assert.match(appSource, /const deleteButton = \['SUCCESS', 'FAILED'\]\.includes\(job\.status\)/);
  assert.match(appSource, /Excluir esta versão/);
  assert.match(appSource, /data-action="wl-retry-build"/);
  assert.match(appSource, /class="panel wl-build-history-panel"/);
  assert.match(appSource, /lastIndexOf\('<section class="panel wl-build-history-panel"><div class="panel-header"><div><h3>Versões do aplicativo/);
  assert.match(appSource, /Math\.max\(\s*html\.lastIndexOf\('<section class="panel"><div class="panel-header"><div><h3>Histórico de builds/);
});

test('card final organiza valores, salvamento e geração, e previews centralizam títulos', () => {
  assert.match(appSource, /class="wl-build-summary"/);
  assert.match(appSource, /Version Code/);
  assert.match(appSource, /class="wl-build-footer"/);
  assert.match(appSource, /data-action="wl-save"/);
  assert.match(appSource, /data-wl-build/);
  assert.match(appSource, /Versões do aplicativo/);
});
