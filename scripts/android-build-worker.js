const sqlite3 = require('sqlite3');
const { createBuildWorker } = require('../src/android-build-worker');
const db = new sqlite3.Database(process.env.DATABASE_PATH || '/data/techplay.db', error => {
  if (error) { console.error('Unable to open build queue'); process.exit(1); }
  db.configure('busyTimeout', 15000);
  const worker = createBuildWorker(db);
  worker.start().then(() => {
    setInterval(() => worker.pump(), 5000);
  }).catch(() => { console.error('Unable to start build worker'); process.exit(1); });
});
