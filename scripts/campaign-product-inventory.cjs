// Inventário estrutural local. Não lê dados, configurações privadas ou conteúdo de mídia.
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');
const root = path.resolve(__dirname, '..');
const relative = file => path.relative(root, file).split(path.sep).join('/');
function files(dir, suffix) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? files(file, suffix) : entry.name.endsWith(suffix) ? [file] : [];
  });
}
function name(node) {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type === 'MemberExpression' && !node.computed) return [name(node.object), name(node.property)].filter(Boolean).join('.');
  return null;
}
function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  if (node.type) visit(node);
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc') continue;
    if (Array.isArray(value)) value.forEach(item => walk(item, visit));
    else if (value && typeof value === 'object') walk(value, visit);
  }
}
const routes = [];
for (const file of [...files(path.join(root, 'src'), '.js')]) {
  const tree = acorn.parse(fs.readFileSync(file, 'utf8'), { ecmaVersion: 'latest', locations: true, sourceType: 'script' });
  const constants = new Map();
  walk(tree, node => {
    if (node.type !== 'VariableDeclarator' || node.id.type !== 'Identifier' || node.init?.type !== 'Literal' || typeof node.init.value !== 'string') return;
    const key = node.id.name;
    constants.set(key, constants.has(key) && constants.get(key) !== node.init.value ? null : node.init.value);
  });
  function literalPath(node) {
    if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
    if (node?.type === 'Identifier') return constants.get(node.name) || null;
    if (node?.type === 'BinaryExpression' && node.operator === '+') {
      const left = literalPath(node.left), right = literalPath(node.right);
      return left != null && right != null ? left + right : null;
    }
    return null;
  }
  walk(tree, node => {
    if (node.type !== 'CallExpression') return;
    const callee = name(node.callee);
    const match = /^(?:ctx\.)?app\.(get|post|put|patch|delete)$/.exec(callee || '');
    const url = literalPath(node.arguments[0]);
    if (!match || !url?.startsWith('/')) return;
    routes.push({ method: match[1].toUpperCase(), path: url, file: relative(file), line: node.loc.start.line,
      middleware: node.arguments.slice(1).map(name).filter(Boolean) });
  });
}
const db = fs.readFileSync(path.join(root, 'src/db.js'), 'utf8');
const tableMatches = [...db.matchAll(/CREATE TABLE IF NOT EXISTS\s+([\w]+)\s*\(/g)];
const tables = [...new Set(tableMatches.map(m => m[1]))].map(name => ({ name,
  lines: tableMatches.filter(m => m[1] === name).map(m => db.slice(0, m.index).split('\n').length) }));
const views = [];
for (const file of files(path.join(root, 'public/js'), '.js')) {
  const source = fs.readFileSync(file, 'utf8');
  for (const m of source.matchAll(/\bfunction\s+((?:load[A-Z]\w*|\w*(?:View|Page)))\s*\(/g))
    views.push({ name: m[1], file: relative(file), line: source.slice(0, m.index).split('\n').length });
}
const android = files(path.join(root, 'TecPlayer/app/src/main/java'), '.kt').map(relative);
const result = { description: 'Índice estrutural. Middleware nomeado é parcial; validar autorização no código da rota.', routes, tables, views, android };
const output = JSON.stringify(result, null, 2) + '\n';
if (process.argv[2]) fs.writeFileSync(path.resolve(root, process.argv[2]), output, { flag: 'wx' });
else process.stdout.write(output);
