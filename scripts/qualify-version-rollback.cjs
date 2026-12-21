const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const Module = require('node:module');
const assert = require('node:assert/strict');
const source = cp.execFileSync('git', ['show', 'upstream/main:src/db.js'], { encoding: 'utf8' });
const oldModule = new Module(path.resolve('src/db-qualification-baseline.js'), module);
oldModule.filename = path.resolve('src/db-qualification-baseline.js');
oldModule.paths = Module._nodeModulePaths(path.dirname(oldModule.filename));
oldModule._compile(source, oldModule.filename);
const old = oldModule.exports;
const current = require('../src/db');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-version-rollback-'));
const dbPath = path.join(root, 'upgrade.db');
const backup = path.join(root, 'backup.db');
const restoredPath = path.join(root, 'restored.db');
(async () => {
  let db, upgraded, restored;
  try {
    db = await old.openDatabase(dbPath);
    await old.run(db, 'CREATE TABLE rollback_fixture (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    await old.run(db, 'INSERT INTO rollback_fixture VALUES (?, ?)', [1, 'synthetic']);
    await old.run(db, 'VACUUM INTO ?', [backup]);
    await old.closeDatabase(db); db = null;
    upgraded = await current.openDatabase(dbPath);
    assert.equal((await current.get(upgraded, 'SELECT value FROM rollback_fixture WHERE id=1')).value, 'synthetic');
    assert.equal((await current.get(upgraded, 'PRAGMA integrity_check')).integrity_check, 'ok');
    await current.closeDatabase(upgraded); upgraded = null;
    fs.copyFileSync(backup, restoredPath);
    restored = await old.openDatabase(restoredPath);
    assert.equal((await old.get(restored, 'SELECT value FROM rollback_fixture WHERE id=1')).value, 'synthetic');
    assert.equal((await old.get(restored, 'PRAGMA integrity_check')).integrity_check, 'ok');
    console.log('PASS: base upstream, migração candidata e restauração da cópia na base upstream.');
  } finally {
    if (db) await old.closeDatabase(db);
    if (upgraded) await current.closeDatabase(upgraded);
    if (restored) await old.closeDatabase(restored);
    if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('tecplay-version-rollback-'))
      fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });