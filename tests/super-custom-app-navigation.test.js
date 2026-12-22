const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('Super Admin vê aplicativo na principal e oculta na subempresa',()=>{
  const source=fs.readFileSync('public/js/02-navegacao-e-dashboard.js','utf8');
  const code=source.slice(source.indexOf('function isAppManagedByParent()'),source.indexOf('const playlistContentSourceSections'));
  for(const organizationId of [null,'customer-example']){
    const context={state:{user:{role:'SUPER_ADMIN'},organizationId,view:'overview'},organizationBrandingCache:new Map(),selectedOperationsCompany:()=>null};
    const items=vm.runInNewContext(code+'; navItems()',context);
    assert.ok(items.some(([id])=>id==='custom-app'));
  }
  const linked=vm.runInNewContext(code+'; navItems()',{state:{user:{role:'SUPER_ADMIN'},organizationId:'linked'},organizationBrandingCache:new Map([['linked',{can_generate_app:false}]]),selectedOperationsCompany:()=>null});
  assert.ok(!linked.some(([id])=>id==='custom-app'));
  const editor=vm.runInNewContext(code+'; navItems()',{state:{user:{role:'TENANT_ADMIN',organizationRole:'EDITOR'},organizationId:'x'},organizationBrandingCache:new Map()});
  assert.ok(!editor.some(([id])=>id==='custom-app'));
  const tenant=vm.runInNewContext(code+'; navItems()',{state:{user:{role:'TENANT_ADMIN',organizationRole:'ADMIN',organizationType:'LINKED',organizationId:'linked'}},organizationBrandingCache:new Map()});
  assert.ok(!tenant.some(([id])=>id==='custom-app'));
});

test('Super Admin acessa o aplicativo da subempresa selecionada com seu ID original',()=>{
  const source=fs.readFileSync('public/js/05-editor-de-playlist.js','utf8');
  const helper=source.split(/\r?\n/).find(line=>line.startsWith('function whiteLabelOrganizationId()'));
  for(const id of ['customer-example','org-linked-example']){
    const result=vm.runInNewContext(helper+'; whiteLabelOrganizationId()', {state:{user:{role:'SUPER_ADMIN'},organizationId:id,directoryOrganizationId:null}});
    assert.equal(result,id);
  }
});
