const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { openDatabase, closeDatabase, run, get, withTransaction } = require('../src/db');

test('cópia SQLite e mídia sintética restauram integridade sem alterar a origem', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tecplay-recovery-test-'));
  const source = path.join(root, 'source.db');
  const backup = path.join(root, 'backup.db');
  const media = path.join(root, 'fixture.bin');
  const restoredMedia = path.join(root, 'restored.bin');
  let db, restored;
  const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  try {
    db = await openDatabase(source);
    await run(db, 'CREATE TABLE qualification_fixture (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    await run(db, 'INSERT INTO qualification_fixture VALUES (?, ?)', [1, 'synthetic']);
    await assert.rejects(withTransaction(db, async () => {
      await run(db, 'INSERT INTO qualification_fixture VALUES (?, ?)', [2, 'rollback']);
      throw new Error('intentional rollback');
    }), /intentional rollback/);
    await run(db, 'VACUUM INTO ?', [backup]);
    fs.writeFileSync(media, Buffer.from('synthetic media fixture'));
    fs.copyFileSync(media, restoredMedia);
    restored = await openDatabase(backup);
    assert.equal((await get(restored, 'PRAGMA integrity_check')).integrity_check, 'ok');
    assert.equal((await get(restored, 'SELECT count(*) AS n FROM qualification_fixture')).n, 1);
    assert.equal((await get(db, 'SELECT count(*) AS n FROM qualification_fixture')).n, 1);
    assert.equal(hash(media), hash(restoredMedia));
  } finally {
    if (restored) await closeDatabase(restored);
    if (db) await closeDatabase(db);
    if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('tecplay-recovery-test-')) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});