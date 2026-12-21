const assert = require('node:assert/strict');
const http = require('node:http');
const zlib = require('node:zlib');
const test = require('node:test');
const { createSafeFetch, isPublicAddress } = require('../src/safe-fetch');

async function withServer(handler, fn) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try { await fn(server.address().port); } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
}
// Permite apenas o servidor local do teste; o resto segue a regra real.
const testFetch = createSafeFetch({ isAllowedAddress: (ip) => ip === '127.0.0.1' || isPublicAddress(ip) });

test('isPublicAddress recusa faixas internas', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:a00:1::', 'nao-e-ip']) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '::ffff:8.8.8.8']) assert.equal(isPublicAddress(ip), true, ip);
});

test('recusa enderecos internos escritos de formas diferentes', async () => {
  const safeFetch = createSafeFetch();
  for (const url of ['http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://169.254.169.254/latest', 'file:///etc/passwd', 'ftp://example.com/']) {
    await assert.rejects(safeFetch(url), { code: 'BLOCKED_ADDRESS' }, url);
  }
});

test('recusa nome que resolve para endereco interno', async () => {
  const safeFetch = createSafeFetch({ lookup: (host, options, callback) => callback(null, [{ address: '10.0.0.5', family: 4 }]) });
  await assert.rejects(safeFetch('http://interno.exemplo/'), { code: 'BLOCKED_ADDRESS' });
});

test('revalida o destino de cada redirecionamento', () => withServer((req, res) => { res.writeHead(302, { Location: 'http://10.0.0.1/segredo' }); res.end(); }, async (port) => {
  await assert.rejects(testFetch(`http://127.0.0.1:${port}/`), { code: 'BLOCKED_ADDRESS' });
}));

test('verificação manual não segue redirecionamentos', () => withServer((req, res) => {
  res.writeHead(302, { Location: 'http://10.0.0.1/segredo' }); res.end();
}, async (port) => {
  const response = await testFetch(`http://127.0.0.1:${port}/`, { redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'http://10.0.0.1/segredo');
}));

test('segue redirecionamento permitido e descompacta gzip', () => withServer((req, res) => {
  if (req.url === '/a') { res.writeHead(301, { Location: '/b' }); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'application/rss+xml', 'Content-Encoding': 'gzip' });
  return res.end(zlib.gzipSync('<rss>ok</rss>'));
}, async (port) => {
  const response = await testFetch(`http://127.0.0.1:${port}/a`);
  assert.equal(response.ok, true);
  assert.equal(response.headers.get('content-type'), 'application/rss+xml');
  assert.equal(await response.text(), '<rss>ok</rss>');
}));

test('limita o tamanho da resposta, inclusive descompactada', () => withServer((req, res) => {
  if (req.url === '/bomba') { res.writeHead(200, { 'Content-Encoding': 'gzip' }); return res.end(zlib.gzipSync(Buffer.alloc(5000))); }
  res.writeHead(200); return res.end(Buffer.alloc(5000));
}, async (port) => {
  const small = createSafeFetch({ maxBytes: 1000, isAllowedAddress: (ip) => ip === '127.0.0.1' });
  await assert.rejects(small(`http://127.0.0.1:${port}/`), { code: 'RESPONSE_TOO_LARGE' });
  await assert.rejects(small(`http://127.0.0.1:${port}/bomba`), { code: 'RESPONSE_TOO_LARGE' });
}));
