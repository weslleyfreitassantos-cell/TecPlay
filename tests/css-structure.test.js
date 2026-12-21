const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Uma chave `}` esquecida (comum após mesclar CSS de vários lados) deixa todo o CSS seguinte preso dentro de um
// @media e some no celular. O teste confere que cada `{` tem o seu `}` e que nenhum `}` sobra.
test('public/styles.css tem chaves balanceadas e nenhum @media fica aberto', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
  let depth = 0;
  let line = 1;
  for (const ch of css) {
    if (ch === '\n') line += 1;
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      assert.ok(depth >= 0, `chave } sobrando perto da linha ${line}`);
    }
  }
  assert.equal(depth, 0, 'há um bloco CSS sem fechar (provável @media aberto)');
});
