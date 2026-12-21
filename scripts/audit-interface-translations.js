// Checks static interface strings. User-provided names and interpolated values
// remain data and are deliberately excluded.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const acorn = require('acorn');
const directory = path.join(__dirname, '..', 'public', 'js');
const base = fs.readFileSync(path.join(directory, '01-base-e-idiomas.js'), 'utf8');
const context = vm.createContext({});
vm.runInContext(base.slice(base.indexOf('const LANGUAGE_TRANSLATIONS ='), base.indexOf('function translateText(value)')), context);
const translations = vm.runInContext('LANGUAGE_TRANSLATIONS', context);
const labels = new Map();
function add(value, file) {
  const text = String(value || '').trim();
  if (!/[A-Za-zÀ-ÿ]/.test(text) || /[<>{}\n]/.test(text) || text.length > 350) return;
  if (!labels.has(text)) labels.set(text, new Set());
  labels.get(text).add(file);
}
function scanMarkup(value, file) {
  for (const match of value.matchAll(/>([^<>\n]+)</g)) add(match[1], file);
  for (const match of value.matchAll(/(?:placeholder|title|aria-label)="([^"{}]+)"/g)) add(match[1], file);
}
function walk(node, file) {
  if (!node || typeof node !== 'object') return;
  if (file==='platform-admin.js' && node.type==='ArrayExpression' &&
      node.elements[0]?.type==='Literal' && node.elements[1]?.type==='Literal' &&
      typeof node.elements[0].value==='string' && /^[a-z][a-z_.-]+$/.test(node.elements[0].value))
    add(node.elements[1].value,file);
  if (node.type === 'CallExpression' && node.callee.type === 'Identifier' &&
      ['translateText', 'localizedText', 't'].includes(node.callee.name) && node.arguments[0]?.type === 'Literal')
    add(node.arguments[0].value, file);
  if (node.type === 'TemplateElement') scanMarkup(node.value.cooked || '', file);
  if (node.type === 'Literal' && typeof node.value === 'string') scanMarkup(node.value, file);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(child => walk(child, file));
    else if (value && typeof value.type === 'string') walk(value, file);
  }
}
function literal(node) { return node?.type === 'Literal' ? node.value : undefined; }
function registerTranslations(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'CallExpression' && node.callee?.name === 'localizedText') {
    const [pt,en,es]=node.arguments.map(literal);
    if (typeof pt==='string' && typeof en==='string' && typeof es==='string') {
      translations.en[pt]=en; translations.es[pt]=es;
    }
  }
  if (node.type === 'AssignmentExpression' && node.left?.type === 'MemberExpression' &&
      node.left.object?.type === 'MemberExpression' && node.left.object.object?.name === 'LANGUAGE_TRANSLATIONS') {
    const lang=node.left.object.property.name, key=literal(node.left.property), value=literal(node.right);
    if (translations[lang] && typeof key==='string' && typeof value==='string') translations[lang][key]=value;
  }
  if (node.type === 'CallExpression' && node.callee?.object?.name === 'Object' && node.callee.property?.name === 'assign' &&
      node.arguments[0]?.object?.name === 'LANGUAGE_TRANSLATIONS' && node.arguments[1]?.type === 'ObjectExpression') {
    const lang=node.arguments[0].property.name;
    if (translations[lang]) for (const prop of node.arguments[1].properties) {
      const key=literal(prop.key) ?? prop.key?.name, value=literal(prop.value);
      if (typeof key==='string' && typeof value==='string') translations[lang][key]=value;
    }
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(registerTranslations);
    else if (value && typeof value.type==='string') registerTranslations(value);
  }
}
const platform=path.join(directory,'..','platform-admin.js');
const platformAst=acorn.parse(fs.readFileSync(platform,'utf8'),{ecmaVersion:'latest',sourceType:'script'});
registerTranslations(platformAst);
walk(platformAst,'platform-admin.js');
scanMarkup(fs.readFileSync(path.join(directory,'..','index.html'),'utf8')
  .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,''),'index.html');
for (const file of fs.readdirSync(directory).filter(name => name.endsWith('.js'))) {
  const source = fs.readFileSync(path.join(directory, file), 'utf8');
  const ast=acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  registerTranslations(ast);
  walk(ast, file);
}
const exceptions=new Set(JSON.parse(fs.readFileSync(path.join(__dirname,'interface-translation-exceptions.json'),'utf8')));
const missing = [...labels].filter(([label]) => !exceptions.has(label) && (!translations.en[label] || !translations.es[label]));
for (const [label, files] of missing.sort((a,b) => a[0].localeCompare(b[0])))
  process.stdout.write(JSON.stringify({label, files:[...files], en:!!translations.en[label], es:!!translations.es[label]})+'\n');
process.stderr.write(`${labels.size} labels, ${missing.length} missing translations\n`);
if (process.argv.includes('--check') && missing.length) process.exitCode = 1;
