const { readServerSource } = require('./support/server-source');
const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const app = readAppSource();
const server = [readServerSource(), ...['src/android-build-worker.js', 'src/techplay-modules.js'].filter((f) => fs.existsSync(path.join(__dirname, '..', f))).map(read)].join('\n');

test('toda ação registrada na auditoria tem nome em português', () => {
  const labels = new Set([...app.match(/AUDIT_ACTION_LABELS = \{([\s\S]*?)\};/)[1].matchAll(/([A-Z0-9_]+):/g)].map((m) => m[1]));
  const actions = new Set();
  for (const call of server.matchAll(/audit\(db,([^;]{0,400})/g)) {
    const codes = [...call[1].matchAll(/'([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)'/g)].map((m) => m[1]);
    if (codes.length > 1) actions.add(codes[1]);
  }
  const missing = [...actions].filter((code) => !labels.has(code));
  assert.deepEqual(missing, []);
});

test('contagens usam singular e plural', () => {
  assert.doesNotMatch(app, /\$\{[^}]*\.length\} registros</);
  assert.doesNotMatch(app, /\$\{[^}]*\.length\} empresas</);
  assert.doesNotMatch(app, /\$\{[^}]*\.length\} (usuários|arquivos|playlists)</);
  assert.match(app, /function countLabel\(/);
});

test('sem o termo White Label nas telas', () => {
  assert.doesNotMatch(app, />[^<]{0,30}White Label[^<]{0,30}</);
});
