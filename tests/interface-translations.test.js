const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const languageSource = fs.readFileSync('public/js/01-base-e-idiomas.js', 'utf8');
const moduleSource = fs.readFileSync('public/js/08-modulos-diagramacao-e-rodape.js', 'utf8');
const context = vm.createContext({});
vm.runInContext(languageSource.slice(languageSource.indexOf('const LANGUAGE_TRANSLATIONS ='), languageSource.indexOf('function translateText(value)')), context);
vm.runInContext(moduleSource.slice(moduleSource.indexOf('const TECHPLAY_MODULE_UI_CATALOG ='), moduleSource.indexOf('const TECHPLAY_MODULE_UI_KEYS')), context);
const catalog = vm.runInContext('TECHPLAY_MODULE_UI_CATALOG', context);
const translations = vm.runInContext('LANGUAGE_TRANSLATIONS', context);

test('todos os módulos exigem traduções de seus rótulos e mensagens', () => {
  const missing = [];
  for (const [key, module] of Object.entries(catalog)) {
    const labels = [module.label, module.description, module.actionLabel, module.emptyTitle, module.emptyCopy, ...(module.types || []).map(type => type[1])];
    for (const label of labels.filter(Boolean)) {
      for (const language of ['en', 'es']) {
        if (!translations[language][label]?.trim()) missing.push(`${key}: ${language}: ${label}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test('controles da diagramação têm traduções explícitas', () => {
  for (const label of ['Diagramação', 'Configurar diagramação', 'Editar diagramação', 'Nova diagramação', 'Diagramação personalizada']) {
    for (const language of ['en', 'es']) assert.ok(translations[language][label]?.trim(), `${language}: ${label}`);
  }
});
