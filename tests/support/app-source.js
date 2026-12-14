// Código do painel como o navegador recebe: as partes de public/js juntas, na ordem.
const { appBundle } = require('../../src/app-bundle');
module.exports = { readAppSource: () => appBundle().code };
