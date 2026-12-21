const fs = require('node:fs');
const audit = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const lock = require('../package-lock.json').packages;
const packages = Object.entries(audit.vulnerabilities).map(([name, item]) => ({
  name, severity: item.severity, direct: item.isDirect, range: item.range,
  installations: item.nodes.map(node => ({ path: node, version: lock[node]?.version })),
  via: item.via.map(v => typeof v === 'string' ? v : ({
    id: v.source, title: v.title, severity: v.severity, range: v.range, url: v.url
  })),
  fix: item.fixAvailable
}));
fs.writeFileSync('docs/evidence/dependency-audit-20261220.json', JSON.stringify({
  command: 'npm audit --omit=dev --json', date: '2026-12-20',
  metadata: audit.metadata.vulnerabilities, packages
}, null, 2) + '\n');