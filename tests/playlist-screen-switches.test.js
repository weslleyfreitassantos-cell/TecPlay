const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('individual switches affect only their own screen; select all is explicit',async()=>{
  const makeSwitch=()=>({checked:false,handlers:{},addEventListener(event,fn){this.handlers[event]=fn;},
    closest(){return {classList:{toggle(){}}};}});
  const switches=[makeSwitch(),makeSwitch(),makeSwitch()];
  const all={handlers:{},addEventListener(event,fn){this.handlers[event]=fn;}};
  const count={};
  const modal={querySelectorAll(){return switches;},querySelector(selector){
    return selector==='[data-playlist-select-all]'?all:count;
  }};
  let submit,body;
  const writes=[];
  const screens=[{id:'reception',name:'Recepção',playlist_id:'other'},
    {id:'office',name:'Escritório',playlist_id:'other'},{id:'hall',name:'Hall',playlist_id:'other'}];
  const context=vm.createContext({
    state:{user:{role:'SUPER_ADMIN'}},translateText:x=>x,escapeHtml:x=>String(x),toast(){},
    document:{getElementById(id){return id==='activeModal'?modal:{addEventListener(){}};}},
    async request(url,options){if(!options?.method)return {terminals:screens}; writes.push([url,JSON.parse(options.body)]);},
    openModal(title,html,label,callback){body=html;submit=callback;}
  });
  vm.runInContext(fs.readFileSync('public/js/12-playlist-telas.js','utf8'),context);
  await context.openPlaylistScreenSelector({dataset:{id:'playlist',orgId:'org',name:'Playlist'}});
  assert.match(body,/role="switch"/);
  switches[0].checked=true; switches[0].handlers.change();
  assert.equal(switches[1].checked,false);
  assert.equal(switches[2].checked,false);
  await submit({getAll(){return ['reception'];}});
  assert.equal(writes.length,1);
  assert.match(writes[0][0],/terminals\/reception\/playlist$/);
  assert.equal(writes[0][1].playlistId,'playlist');
  all.handlers.click();
  assert.ok(switches.every(s=>s.checked));
});
