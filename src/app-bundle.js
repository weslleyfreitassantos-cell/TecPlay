// O painel (public/js/*.js) é escrito em partes por assunto e servido como um arquivo só em /app.js.
// As partes são juntadas na ordem do nome (01-, 02-...), porque funções mais abaixo envolvem as de cima.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createAssetDelivery } = require('./asset-delivery');
const sendAsset = createAssetDelivery();

const APP_PARTS_DIR = path.join(__dirname, '..', 'public', 'js');
let cached = null;

function appBundle() {
  if (cached && process.env.NODE_ENV === 'production') return cached;
  const files = fs.readdirSync(APP_PARTS_DIR).filter((name) => name.endsWith('.js')).sort().map((name) => path.join(APP_PARTS_DIR, name));
  const stamp = files.map((file) => `${file}:${fs.statSync(file).mtimeMs}`).join('|');
  if (cached?.stamp === stamp) return cached;
  const code = files.map((file) => fs.readFileSync(file, 'utf8')).join('');
  cached = { stamp, code, etag: `"${crypto.createHash('sha1').update(code).digest('hex')}"` };
  return cached;
}

function serveAppBundle(req, res, next) {
  try {
    const { code, etag } = appBundle();
    return sendAsset(req, res, code, 'application/javascript', etag).catch(next);
  } catch (error) { return next(error); }
}

module.exports = { APP_PARTS_DIR, appBundle, serveAppBundle };
