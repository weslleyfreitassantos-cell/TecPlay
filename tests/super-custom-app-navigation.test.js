const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('Super Admin sempre vê aplicativo personalizado, com ou sem empresa selecionada',()=>{
  const source=fs.readFileSync('public/js/02-navegacao-e-dashboard.js','utf8');
  const code=source.slice(source.indexOf('function navItems()'),source.indexOf('const playlistContentSourceSections'));
  for(const organizationId of [null,'customer-example']){
    const context={state:{user:{role:'SUPER_ADMIN'},organizationId,view:'overview'}};
    const items=vm.runInNewContext(code+'; navItems()',context);
    assert.ok(items.some(([id])=>id==='custom-app'));
  }
  const editor=vm.runInNewContext(code+'; navItems()',{state:{user:{role:'TENANT_ADMIN',organizationRole:'EDITOR'},organizationId:'x'}});
  assert.ok(!editor.some(([id])=>id==='custom-app'));
});

test('Super Admin acessa o aplicativo da subempresa selecionada com seu ID original',()=>{
  const source=fs.readFileSync('public/js/05-editor-de-playlist.js','utf8');
  const helper=source.split(/\r?\n/).find(line=>line.startsWith('function whiteLabelOrganizationId()'));
  for(const id of ['customer-example','org-linked-example']){
    const result=vm.runInNewContext(helper+'; whiteLabelOrganizationId()', {state:{user:{role:'SUPER_ADMIN'},organizationId:id,directoryOrganizationId:null}});
    assert.equal(result,id);
  }
});
