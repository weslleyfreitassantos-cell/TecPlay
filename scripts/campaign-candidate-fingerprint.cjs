// Identifica o conteúdo local relevante sem registrar dados ou segredos.
const cp = require('node:child_process');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const names = cp.execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\0').filter(Boolean).filter(file => /^(?:src\/|public\/|tests\/|scripts\/|TecPlayer\/app\/src\/).+\.(?:js|cjs|kt|xml|css|html)$/.test(file)
    || /^(?:package(?:-lock)?\.json|TecPlayer\/(?:build\.gradle(?:\.kts)?|settings\.gradle(?:\.kts)?|app\/build\.gradle(?:\.kts)?))$/.test(file))
  .filter(file => fs.existsSync(path.join(root, file))).sort();
const hash = crypto.createHash('sha256');
for (const file of names) {
  const bytes = fs.readFileSync(path.join(root, file));
  hash.update(file + '\0' + bytes.length + '\0'); hash.update(bytes);
}
console.log(JSON.stringify({ algorithm: 'sha256', files: names.length, fingerprint: hash.digest('hex') }));
