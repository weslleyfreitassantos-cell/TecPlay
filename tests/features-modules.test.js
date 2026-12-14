const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const dir = path.join(__dirname, '..', 'src', 'features');

test('cada módulo de src/features devolve só funções, sem rodar nada ao ser criado', () => {
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.js'))) {
    const touched = [];
    const ctx = new Proxy({}, { get: (_, key) => { touched.push(String(key)); return undefined; } });
    const created = require(path.join(dir, file))(ctx);
    assert.ok(Object.keys(created).length > 0, file);
    for (const [name, value] of Object.entries(created)) assert.equal(typeof value, 'function', `${file}: ${name}`);
    assert.deepEqual(touched, [], `${file} não deve ler o contexto ao ser criado`);
  }
});

test('createApp cria cada função uma vez só e o servidor ficou pequeno', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8');
  const names = fs.readdirSync(dir).filter((name) => name.endsWith('.js')).flatMap((file) => Object.keys(require(path.join(dir, file))(new Proxy({}, { get: () => undefined }))));
  assert.equal(new Set(names).size, names.length, 'nome repetido entre módulos');
  for (const name of names) assert.doesNotMatch(server, new RegExp(`\\bfunction ${name}\\(`), `${name} ainda declarada no server.js`);
  assert.ok(server.split('\n').length < 1000);
});
