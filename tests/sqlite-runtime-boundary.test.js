const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const path = require('node:path');
const exec = promisify(execFile);

test('fluxos SQLite não carregam ferramentas vulneráveis de instalação', { timeout: 60000 }, async () => {
  const { stdout } = await exec(process.execPath, [path.join(__dirname, '../scripts/qualify-sqlite-runtime.cjs')], { timeout: 50000 });
  assert.match(stdout, /PASS: SQLite/);
});