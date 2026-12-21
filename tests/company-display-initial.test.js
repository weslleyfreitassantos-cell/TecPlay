const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public/js/01-base-e-idiomas.js'),'utf8');
const helper=source.slice(source.lastIndexOf('function companyDisplayInitial('));
const initial=vm.runInNewContext(helper+';companyDisplayInitial');
test('iniciais de empresa ignoram marcadores de homologação',()=>{
 assert.equal(initial('[DEMO] Rede Varejo'),'R');
 assert.equal(initial('  [DEMO] [TESTE] Évora'),'É');
 assert.equal(initial('Coca-Cola'),'C');
 assert.equal(initial('[DEMO]'),'D');
 assert.equal(initial(null),'');
});
