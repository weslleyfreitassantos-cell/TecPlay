const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const library = fs.readFileSync('public/js/03-biblioteca.js', 'utf8');
const editor = fs.readFileSync('public/js/05-editor-de-playlist.js', 'utf8');
function setup(request) {
  const nodes = ['a', 'b'].map(id => ({ dataset: { mediaFolderCount: id }, textContent: '' }));
  const context = vm.createContext({
    document: { querySelectorAll: () => nodes },
    translateText: x => x, request, clearPreloadedRequestCache() {},
    mediaOrganizationBase: () => '/api/org', playlistTargetOrg: () => 'org'
  });
  vm.runInContext(library.slice(library.indexOf('const mediaFolderCounts ='), library.indexOf('function mediaFolderEntry(')), context);
  vm.runInContext(editor.slice(editor.indexOf('async function moveMediaAssetToFolder('), editor.indexOf("document.getElementById('content').addEventListener('change'", editor.indexOf('async function moveMediaAssetToFolder('))), context);
  vm.runInContext("rememberMediaFolders([{id:'a',asset_count:2},{id:'b',asset_count:2}],0); rememberMediaAssets([{id:'x',folder_id:'a'}],0)", context);
  return { context, nodes };
}
test('contagens mudam antes da resposta e ignoram leituras antigas', async () => {
  let finish;
  const {context, nodes} = setup(() => new Promise(resolve => { finish = resolve; }));
  const move = vm.runInContext("moveMediaAssetToFolder('x','b','org')", context);
  assert.equal(nodes[0].textContent, '1 arquivo');
  assert.equal(nodes[1].textContent, '3 arquivos');
  vm.runInContext("rememberMediaFolders([{id:'b',asset_count:2}],0)", context);
  assert.equal(vm.runInContext("mediaFolderCount({id:'b'})", context), 3);
  finish({});
  await move;
});
test('falha restaura a contagem', async () => {
  const {context, nodes} = setup(async () => { throw Error('falha'); });
  await assert.rejects(vm.runInContext("moveMediaAssetToFolder('x','b','org')", context));
  assert.equal(nodes[0].textContent, '2 arquivos');
  assert.equal(nodes[1].textContent, '2 arquivos');
});

test('retirar da pasta envia destino raiz sem excluir o arquivo', async () => {
  const calls = [];
  const { context, nodes } = setup(async (...args) => { calls.push(args); });
  await vm.runInContext("moveMediaAssetToFolder('x','','org')", context);
  assert.equal(calls[0][0], '/api/org/media/x/folder');
  assert.equal(calls[0][1].method, 'PATCH');
  assert.equal(JSON.parse(calls[0][1].body).folderId, null);
  assert.equal(nodes[0].textContent, '1 arquivo');
});

test('ação em lote aparece dentro da pasta e usa a movimentação para a raiz', () => {
  const view = fs.readFileSync('public/js/07-noticias.js', 'utf8');
  assert.match(view, /if \(state\.mediaFolderId\) \{[\s\S]*?rootAction\.dataset\.action = 'media-bulk-root'/);
  assert.match(editor, /action === 'media-bulk-root'[\s\S]*?moveMediaAssetToFolder\(box\.value, '', orgId\)/);
});
