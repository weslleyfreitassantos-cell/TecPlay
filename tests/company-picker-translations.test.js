const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/01-base-e-idiomas.js', 'utf8');
const labels = source.slice(source.indexOf('// Company picker labels'), source.indexOf('// Every module and control'));
const translate = source.slice(source.indexOf('let interfaceReverseTranslations'), source.indexOf('function translateRenderedUi('));
test('seletor de empresas traduz textos visíveis e acessíveis nos dois idiomas', () => {
  const context = vm.createContext({ LANGUAGE_TRANSLATIONS: { en: {}, es: {} }, currentLanguage: () => context.lang });
  vm.runInContext(labels + translate, context);
  const cases = [
    ['Escolher empresa', 'Choose company', 'Elegir empresa'],
    ['Escolha uma empresa', 'Choose a company', 'Elige una empresa'],
    ['Empresa principal', 'Primary company', 'Empresa principal'],
    ['Empresa vinculada', 'Linked company', 'Empresa vinculada'],
    ['Ativa', 'Active', 'Activa'],
    ['ADMINISTRADOR DA EMPRESA', 'COMPANY ADMINISTRATOR', 'ADMINISTRADOR DE LA EMPRESA'],
    ['2 telas ativas e 1 telas inativas', '2 active screens and 1 inactive screens', '2 pantallas activas y 1 pantallas inactivas'],
    ['Cadastre uma empresa para organizar usuários e telas.', 'Register a company to organize users and screens.', 'Registra una empresa para organizar usuarios y pantallas.']
  ];
  for (const [input, en, es] of cases) {
    context.lang = 'en'; assert.equal(context.translateText(input), en);
    context.lang = 'es'; assert.equal(context.translateText(input), es);
    context.lang = 'pt'; assert.equal(context.translateText(input), input);
  }
});
