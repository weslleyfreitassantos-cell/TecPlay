const { gzip } = require('node:zlib');
const { promisify } = require('node:util');
const gzipAsync = promisify(gzip);

// Assets are immutable for the lifetime of a production process. Share the
// compression work between concurrent requests and retain both representations.
function createAssetDelivery() {
  const compressed = new Map();
  return async function sendAsset(req, res, body, type, etag) {
    const versioned = typeof req.query.v === 'string' && Boolean(req.query.v);
    res.type(type).set('ETag', `W/${etag}`).vary('Accept-Encoding');
    const immutable = versioned && process.env.NODE_ENV === 'production';
    res.set('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache');
    const validators = String(req.get('if-none-match') || '').split(',').map(value => value.trim().replace(/^W\//, ''));
    if (validators.includes('*') || validators.includes(etag)) return res.status(304).end();
    const source = Buffer.isBuffer(body) ? body : Buffer.from(body);
    if (req.get('accept-encoding') && req.acceptsEncodings('gzip', 'identity') === 'gzip') {
      if (!compressed.has(etag)) {
        const pending = gzipAsync(source).catch(error => { compressed.delete(etag); throw error; });
        compressed.set(etag, pending);
      }
      const encoded = await compressed.get(etag);
      res.set('Content-Encoding', 'gzip').set('Content-Length', String(encoded.length));
      return res.end(encoded);
    }
    res.set('Content-Length', String(source.length));
    return res.end(source);
  };
}

module.exports = { createAssetDelivery };
