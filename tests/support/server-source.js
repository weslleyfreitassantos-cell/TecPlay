// Código do servidor para testes de texto: src/server.js mais src/shared, src/features e src/routes.
// Em features e rotas, o prefixo ctx. (acesso às variáveis de createApp) é retirado para o texto ficar como no código original.
const fs = require('node:fs');
const path = require('node:path');
const src = path.join(__dirname, '..', '..', 'src');
const filesIn = (dir) => fs.readdirSync(path.join(src, dir)).filter((name) => name.endsWith('.js')).sort().map((name) => path.join(src, dir, name));
function readServerSource() {
  const read = (file) => fs.readFileSync(file, 'utf8');
  const routes = [...filesIn('features'), ...filesIn('routes')].map((file) => read(file).replace(/\bctx\.(?=[A-Za-z_$])/g, ''));
  return [path.join(src, 'server.js'), ...filesIn('shared')].map(read).concat(routes).join('\n');
}
module.exports = { readServerSource };
