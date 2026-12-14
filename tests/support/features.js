// Carrega módulos de src/features para testar funções do servidor sem subir o app.
// ctx resolve primeiro os valores passados em extra, depois as funções dos próprios módulos.
const path = require('node:path');
function loadFeatures(names, extra = {}) {
  const merged = {};
  const ctx = new Proxy({}, { get: (_, key) => (key in extra ? extra[key] : merged[key]) });
  for (const name of names) Object.assign(merged, require(path.join(__dirname, '..', '..', 'src', 'features', name))(ctx));
  return merged;
}
module.exports = { loadFeatures };
