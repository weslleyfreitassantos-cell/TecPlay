const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');

test('all static interface labels have English and Spanish translations',()=>{
  execFileSync(process.execPath,['scripts/audit-interface-translations.js','--check'],{stdio:'pipe'});
  execFileSync(process.execPath,['--check','public/platform-admin.js'],{stdio:'pipe'});
});

test('recent features and language switching retain their Portuguese source',()=>{
  const base=fs.readFileSync('public/js/01-base-e-idiomas.js','utf8');
  const catalog=fs.readFileSync('public/js/01-z-interface-translations.js','utf8');
  const context=vm.createContext({language:'pt',LANGUAGE_NAMES:{pt:true,en:true,es:true},
    localStorage:{getItem(){return context.language;}}});
  vm.runInContext(base.slice(base.indexOf('const LANGUAGE_TRANSLATIONS ='),base.indexOf('let interfaceReverseTranslations')),context);
  vm.runInContext(catalog,context);
  vm.runInContext(base.slice(base.indexOf('let interfaceReverseTranslations'),base.indexOf('function translateRenderedUi')),context);
  vm.runInContext('currentLanguage = () => language',context);
  const translate=label=>{context.label=label;return vm.runInContext('translateText(label)',context);};
  for (const label of ['Mover licenças','Distribuir licenças','Na principal','Conteúdo: criar','Diagramação da playlist']) {
    context.language='en'; const english=translate(label); assert.notEqual(english,label);
    context.language='es'; const spanish=translate(english); assert.notEqual(spanish,label);
    context.language='pt'; assert.equal(translate(spanish),label);
  }
  context.language='en'; assert.equal(translate('0 disponíveis · 9 distribuídas'),'0 available · 9 distributed');
  context.language='es'; assert.equal(translate('0 disponíveis · 9 distribuídas'),'0 disponibles · 9 distribuidas');
});
