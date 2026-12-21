const fs = require('node:fs');
const cp = require('node:child_process');
const files = cp.execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8', maxBuffer: 30e6 }).split('\0').filter(Boolean);
const rules = {
  private_key: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g,
  github_token: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/g,
  aws_access_id: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  google_api_key: /\bAIza[A-Za-z0-9_-]{35}\b/g
};
const findings = [];
let scanned = 0, skipped = 0;
for (const file of files) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 2e6 || /\.(?:png|jpe?g|gif|webp|apk|zip|jar|db|sqlite|woff2?|ttf|mp[34])$/i.test(file)) { skipped++; continue; }
    const content = fs.readFileSync(file);
    if (content.includes(0)) { skipped++; continue; }
    scanned++;
    const text = content.toString('utf8');
    for (const [type, pattern] of Object.entries(rules)) {
      const count = [...text.matchAll(pattern)].length;
      if (count) findings.push({ file, type, count });
    }
  } catch { skipped++; }
}
console.log(JSON.stringify({ scope: 'working tree tracked and untracked, known token formats only', scanned, skipped, findings }, null, 2));
if (findings.length) process.exitCode = 2;
if (process.argv.includes('--history')) {
  const patches = cp.execFileSync('git', ['log', '-p', '--format=', '--no-renames', '--no-ext-diff', 'upstream/main', '--', 'src', 'public', 'scripts', 'TecPlayer/app/src'], {
    encoding: 'utf8', maxBuffer: 150e6, timeout: 90000
  });
  const history = Object.fromEntries(Object.entries(rules).map(([type, pattern]) => [type, [...patches.matchAll(pattern)].length]));
  console.log(JSON.stringify({ history: 'upstream/main source patches only', counts: history }));
  if (Object.values(history).some(Boolean)) process.exitCode = 2;
}