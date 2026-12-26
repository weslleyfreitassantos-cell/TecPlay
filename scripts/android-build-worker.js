const sqlite3 = require('sqlite3');
const { createBuildWorker } = require('../src/android-build-worker');
const db = new sqlite3.Database(process.env.DATABASE_PATH || '/data/techplay.db', error => {
  if (error) { console.error('Unable to open build queue'); process.exit(1); }
  db.configure('busyTimeout', 15000);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;', (pragmaError) => {
    if (pragmaError) { console.error('Unable to configure build queue database'); process.exit(1); }
    const worker = createBuildWorker(db);
    let timer = null;
    const shutdown = () => {
      if (timer) clearInterval(timer);
      if (typeof worker.stop === 'function') worker.stop();
      db.close(() => process.exit(0));
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
    worker.start().then(() => {
      timer = setInterval(() => worker.pump(), 5000);
    }).catch(() => { console.error('Unable to start build worker'); process.exit(1); });
  });
});
