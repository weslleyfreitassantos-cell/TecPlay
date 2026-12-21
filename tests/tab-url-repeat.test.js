const assert = require('node:assert/strict');
const test = require('node:test');
const { readAppSource } = require('./support/app-source');
const { requestTabId } = require('../src/shared/http');

const app = readAppSource();
const line = app.split('\n').find((l) => l.startsWith('function tabUrl('));
const scopedHelper = app.slice(app.indexOf('function scopedNewsUrl('), app.indexOf('function tabUrl('));
const makeTabUrl = new Function('TAB_ID', 'state', 'selectedOperationsCompany', 'playlistTargetOrg', `${scopedHelper}; ${line}; return tabUrl;`);
const tabUrl = makeTabUrl('aba-123456', { user: { role: 'TENANT_ADMIN' } }, () => null, () => '');

test('Super Admin usa a empresa selecionada em notícias e RSS', () => {
  const scoped = makeTabUrl('aba-123456', { user: { role: 'SUPER_ADMIN' }, view: 'contents' }, () => ({ id: 'company-1' }), () => '');
  assert.equal(scoped('/api/org/external-content'), '/api/organizations/company-1/external-content?tab=aba-123456');
  assert.equal(scoped('/api/org/news?summary=1'), '/api/organizations/company-1/news?summary=1&tab=aba-123456');
});

test('o endereço de mídia leva o parâmetro tab uma vez só', () => {
  assert.equal(tabUrl('/api/org/media/1/file'), '/api/org/media/1/file?tab=aba-123456');
  assert.equal(tabUrl(tabUrl('/api/org/media/1/file')), '/api/org/media/1/file?tab=aba-123456');
  assert.equal(tabUrl('/api/x?width=320&tab=aba-123456'), '/api/x?width=320&tab=aba-123456');
  assert.equal(tabUrl('https://outro.site/a.png'), 'https://outro.site/a.png');
});

test('o servidor aceita o primeiro tab quando o endereço vem repetido', () => {
  const req = (query) => ({ get: () => undefined, query });
  assert.equal(requestTabId(req({ tab: ['aba-123456', 'aba-123456'] })), 'aba-123456');
  assert.equal(requestTabId(req({ tab: 'aba-123456' })), 'aba-123456');
  assert.equal(requestTabId(req({ tab: 'x' })), '');
});
