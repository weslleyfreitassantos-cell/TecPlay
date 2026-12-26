const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createRefreshHarness() {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/03-biblioteca.js'), 'utf8');
  const code = source.slice(source.indexOf('let terminalConnectivityPending'), source.indexOf('function applyTerminalFilter('));
  const communication = { innerHTML: '', querySelector() { return null; } };
  const status = { dataset: {}, innerHTML: '' };
  const row = { dataset: { terminalRow: 'screen-1' }, querySelector(selector) {
    return selector === '.terminal-communication' ? communication : selector === '.terminal-connection-status' ? status : null;
  } };
  let notice = null, response = null, options = null;
  const summary = {
    querySelector() { return notice; },
    append(element) { notice = element; element.remove = () => { notice = null; }; }
  };
  const document = {
    hidden: false, addEventListener() {},
    querySelector(selector) { return selector === '.terminal-status-summary' ? summary : null; },
    querySelectorAll() { return [row]; },
    createElement() { return { setAttribute() {} }; }
  };
  const context = vm.createContext({
    document, window: { setInterval() {}, setTimeout, clearTimeout, addEventListener() {} }, AbortController,
    state: { view: 'terminals', user: { role: 'TENANT_ADMIN', organizationId: 'org-1' } },
    request: async (url, opts) => { options = opts; if (response instanceof Error) throw response; return response; },
    terminalLastCommunication: value => 'contact:' + value,
    terminalConnectionState: value => value.connection_status,
    refreshTerminalDisplayState() {}, refreshTerminalCapture() {}, applyTerminalFilter() {},
    translateText: value => value
  });
  vm.runInContext(code, context);
  return { refresh: () => vm.runInContext('refreshTerminalConnectivity()', context), communication, status,
    respond(value) { response = value; }, get notice() { return notice; }, get options() { return options; } };
}

test('atualização ao vivo usa resposta sem cache e recupera após falha', async () => {
  const h = createRefreshHarness();
  h.respond({ terminals: [{ id: 'screen-1', last_seen_at: '2026-12-26T21:26:00.000Z', connection_status: 'ONLINE' }] });
  await h.refresh();
  assert.equal(h.options.cache, 'no-store');
  assert.equal(h.communication.innerHTML, 'contact:2026-12-26T21:26:00.000Z');
  assert.equal(h.status.innerHTML, 'ONLINE');
  h.respond(new Error('offline'));
  await h.refresh();
  assert.ok(h.notice);
  h.respond({ terminals: [{ id: 'screen-1', last_seen_at: '2026-12-26T21:26:15.000Z', connection_status: 'ONLINE' }] });
  await h.refresh();
  assert.equal(h.notice, null);
  assert.equal(h.communication.innerHTML, 'contact:2026-12-26T21:26:15.000Z');
});
