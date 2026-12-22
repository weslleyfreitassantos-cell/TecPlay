const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { gunzipSync } = require('node:zlib');
const http = require('node:http');
const { createAssetDelivery } = require('../src/asset-delivery');

test('versioned assets support gzip, identity and conditional requests', async () => {
  const previousEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const app = express();
  const send = createAssetDelivery();
  const body = 'const example = 1;'.repeat(500);
  app.get('/asset', (req, res, next) => send(req, res, body, 'application/javascript', '"example"').catch(next));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const get = (headers, query = '?v=1') => new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port: server.address().port, path: '/asset' + query, headers }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
  try {
    const compressed = await get({ 'accept-encoding': 'gzip' });
    assert.equal(compressed.headers['content-encoding'], 'gzip');
    assert.equal(gunzipSync(compressed.body).toString(), body);
    assert.match(compressed.headers['cache-control'], /immutable/);
    const plain = await get({ 'accept-encoding': 'identity' }, '');
    assert.equal(plain.body.toString(), body);
    assert.equal(plain.headers['cache-control'], 'no-cache');
    assert.equal((await get({ 'if-none-match': compressed.headers.etag })).status, 304);
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }
});
