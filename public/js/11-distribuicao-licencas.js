Object.assign(LANGUAGE_TRANSLATIONS.en, {
  'Mover licenças':'Move licenses','Mover':'Move','Origem':'Source','Destino':'Destination',
  'Licença disponível':'Available license',
  'Selecione as licenças ou telas que deseja mover. A playlist atual será desvinculada.':'Select the licenses or screens to move. The current playlist will be unassigned.',
  'Selecione a origem, o destino e as licenças.':'Select the source, destination and licenses.',
  'Mover telas selecionadas? As playlists atuais serão desvinculadas.':'Move selected screens? Their current playlists will be unassigned.'
});
Object.assign(LANGUAGE_TRANSLATIONS.es, {
  'Mover licenças':'Mover licencias','Mover':'Mover','Origem':'Origen','Destino':'Destino',
  'Licença disponível':'Licencia disponible',
  'Selecione as licenças ou telas que deseja mover. A playlist atual será desvinculada.':'Seleccione las licencias o pantallas que desea mover. Se desvinculará la lista actual.',
  'Selecione a origem, o destino e as licenças.':'Seleccione el origen, el destino y las licencias.',
  'Mover telas selecionadas? As playlists atuais serão desvinculadas.':'¿Mover las pantallas seleccionadas? Se desvincularán sus listas actuales.'
});
function licenseDistributionRootId() {
  return state.user?.role === 'SUPER_ADMIN' ? String(state.organizationId || '') : String(state.user?.organizationRootId || state.user?.organizationId || '');
}
function licenseDistributionMarkup(data) {
  const t = text => escapeHtml(translateText(text));
  const root = data.companies.find(c => c.id === data.root.id) || {};
  const children = data.companies.filter(c => c.id !== data.root.id);
  const cards = [['Total da conta',data.companies.reduce((sum,c)=>sum+Number(c.total || 0),0)],['Saldo da empresa principal',root.total],['Em uso',root.used],['Disponíveis para distribuir',root.available]];
  const rows = children.map(c => '<div class="distribution-company"><div class="distribution-name"><strong>'+escapeHtml(c.name)+'</strong><small>'+t('Total')+' '+Number(c.total)+' · '+t('Em uso')+' '+Number(c.used)+' · '+t('Disponíveis')+' '+Number(c.available)+'</small></div>'+
    '<div class="distribution-controls"><input type="number" min="1" max="100000" step="1" value="1" aria-label="'+t('Quantidade de licenças')+'" data-distribution-quantity>'+
    '<button type="button" class="btn btn-secondary" data-distribution-action="assign" data-child="'+escapeHtml(c.id)+'" '+(c.status !== 'ACTIVE' || !root.available ? 'disabled' : '')+'>'+t('Atribuir')+'</button>'+
    '<button type="button" class="btn btn-ghost" data-distribution-action="return" data-child="'+escapeHtml(c.id)+'" '+(!c.total ? 'disabled' : '')+'>'+t('Devolver')+'</button></div></div>').join('');
  const history = data.history.map(h => {
    const m=h.metadata || {};
    return '<div class="distribution-history-row"><strong>'+Number(m.quantity || 1)+' · '+escapeHtml(m.fromName || '—')+' → '+escapeHtml(m.toName || '—')+'</strong><small>'+escapeHtml(date(h.created_at))+' · '+escapeHtml(h.actor_name || '—')+'</small>'+
      (Array.isArray(m.licenses) ? '<details><summary>'+t('Licenças')+'</summary>'+m.licenses.map(l=>escapeHtml((l.terminalName ? l.terminalName+' · ' : '')+l.number)).join('<br>')+'</details>' : Array.isArray(m.licenseIds) ? '<details><summary>'+t('Licenças')+'</summary>'+m.licenseIds.map(escapeHtml).join(', ')+'</details>' : '')+'</div>';
  }).join('');
  return '<div class="view-header"><div><h2>'+t('Licenças')+'</h2><p>'+escapeHtml(data.root.name)+' · '+t('Distribuição de licenças')+'</p></div></div>'+
    '<section class="panel"><div class="panel-header"><h3>'+t('Saldo da empresa principal')+'</h3></div><div class="license-summary-grid">'+cards.map(([label,value])=>'<article class="license-summary-card"><span>'+t(label)+'</span><strong>'+Number(value || 0)+'</strong></article>').join('')+'</div></section>'+
    '<section class="panel"><div class="panel-header"><div><h3>'+t('Distribuir licenças')+'</h3><small>'+t('Uma licença permite ativar uma tela.')+'</small></div><button type="button" class="btn btn-secondary" data-move-licenses>'+t('Mover licenças')+'</button></div><div class="distribution-list">'+(rows || '<p>'+t('Nenhuma subempresa cadastrada.')+'</p>')+'</div></section>'+
    '<section class="panel"><div class="panel-header"><h3>'+t('Histórico de transferências')+'</h3></div><div class="distribution-list">'+(history || '<p>'+t('Sem registros.')+'</p>')+
    '<div class="license-history-pages"><button class="btn btn-ghost" data-distribution-page="'+(data.page-1)+'" '+(data.page<=1?'disabled':'')+'>'+t('Anterior')+'</button><span>'+data.page+' / '+Math.max(1,Math.ceil(data.historyTotal/25))+'</span><button class="btn btn-ghost" data-distribution-page="'+(data.page+1)+'" '+(data.page*25>=data.historyTotal?'disabled':'')+'>'+t('Próxima')+'</button></div></div></section>';
}
const legacyLoadLicenses = loadLicenses;
loadLicenses = async function() {
  const root=licenseDistributionRootId();
  if (!root || (state.user.role !== 'SUPER_ADMIN' && !canAccessTecPlayStore())) return legacyLoadLicenses();
  const data=await request('/api/license-distribution?organizationId='+encodeURIComponent(root)+'&page='+Number(state.distributionPage || 1), { cache: 'no-store' });
  return licenseDistributionMarkup(data);
};
document.getElementById('content').addEventListener('click', async event => {
  if (event.target.closest('[data-move-licenses]')) { await showNamedLicenseTransfer(); return; }
  const page=event.target.closest('[data-distribution-page]');
  if (page) { state.distributionPage=Number(page.dataset.distributionPage); await renderViewQueued(); return; }
  const button=event.target.closest('[data-distribution-action]');
  if (!button) return;
  const quantity=Number(button.closest('.distribution-controls').querySelector('[data-distribution-quantity]').value);
  if (!Number.isInteger(quantity) || quantity<1 || quantity>100000) { toast(translateText('Quantidade inválida.'),true); return; }
  const payload={organizationId:licenseDistributionRootId(),childId:button.dataset.child,direction:button.dataset.distributionAction,quantity};
  button.disabled=true;
  try {
    let result=await request('/api/license-distribution',{method:'POST',body:JSON.stringify(payload)});
    if (result.preview) {
      if (!window.confirm(translateText('Esta operação desativará telas vinculadas. Deseja continuar?'))) return;
      result=await request('/api/license-distribution',{method:'POST',body:JSON.stringify({...payload,confirmActive:true})});
    }
    state.distributionPage=1;
    toast(translateText('Transferência registrada.'));
    await renderViewQueued();
  } catch(error) { toast(error.message,true); }
  finally { if (button.isConnected) button.disabled=false; }
});

async function showNamedLicenseTransfer() {
  const t=s=>escapeHtml(translateText(s)), root=licenseDistributionRootId();
  try {
    const [inventory, distribution]=await Promise.all([
      request('/api/license-distribution/inventory?organizationId='+encodeURIComponent(root),{cache:'no-store'}),
      request('/api/license-distribution?organizationId='+encodeURIComponent(root),{cache:'no-store'})
    ]);
    const companies=distribution.companies;
    const options=companies.map(c=>'<option value="'+escapeHtml(c.id)+'">'+escapeHtml(c.name)+'</option>').join('');
    openModal('Mover licenças','<div class="license-management-form"><div class="license-management-grid">'+
      '<div class="field"><label>'+t('Origem')+'</label><select name="fromId">'+options+'</select></div>'+
      '<div class="field"><label>'+t('Destino')+'</label><select name="toId">'+options+'</select></div></div>'+
      '<p class="muted-copy">'+t('Selecione as licenças ou telas que deseja mover. A playlist atual será desvinculada.')+'</p>'+
      '<div data-license-choices class="distribution-list"></div></div>','Mover',async form=>{
        const ids=form.getAll('licenseId'), fromId=form.get('fromId'), toId=form.get('toId');
        if (!ids.length || fromId===toId) { toast(translateText('Selecione a origem, o destino e as licenças.'),true); return false; }
        const payload={organizationId:root,direction:'move',fromId,toId,licenseIds:ids};
        let result=await request('/api/license-distribution',{method:'POST',body:JSON.stringify(payload)});
        if (result.preview) {
          if (!window.confirm(translateText('Mover telas selecionadas? As playlists atuais serão desvinculadas.'))) return false;
          result=await request('/api/license-distribution',{method:'POST',body:JSON.stringify({...payload,confirmActive:true})});
        }
        state.distributionPage=1; toast(translateText('Transferência registrada.'));
      },'btn-primary','license-management-modal');
    const modal=document.getElementById('activeModal'), from=modal.querySelector('[name=fromId]'), to=modal.querySelector('[name=toId]');
    if (companies.length>1) { from.value=companies[1].id; to.value=companies[0].id; }
    const renderChoices=()=>{
      const rows=inventory.licenses.filter(l=>l.organization_id===from.value);
      modal.querySelector('[data-license-choices]').innerHTML=rows.map(l=>
        '<label class="distribution-company license-move-choice"><input type="checkbox" name="licenseId" value="'+escapeHtml(l.id)+'"><span><strong>'+
        escapeHtml(l.terminal_name || translateText('Licença disponível'))+'</strong><small class="terminal-name-license">'+escapeHtml(l.license_number)+'</small></span></label>'
      ).join('') || '<p>'+t('Sem registros.')+'</p>';
    };
    from.addEventListener('change',renderChoices); renderChoices();
  } catch(error) { toast(error.message,true); }
}
async function showAdminSubcompanyLicenses(id) {
  const endpoint='/api/admin/organizations/'+encodeURIComponent(id)+'/license-management';
  const data=await request(endpoint);
  const t=text=>escapeHtml(translateText(text));
  const historyMarkup=entries=>entries.map(entry=>{
    const m=entry.metadata || {};
    return '<div class="license-history-row"><strong>'+t(entry.action==='LICENSE_ISSUED_TO_ORGANIZATION'?'Adicionar novas licenças':'Transferência registrada.')+' · '+Number(m.quantity || 1)+'</strong><span>'+escapeHtml(date(entry.created_at))+' · '+escapeHtml(entry.actor_name || '—')+'</span></div>';
  }).join('');
  openModal('Licenças · '+data.child.name,
    '<div class="license-management-form">'+
    '<section class="license-quantity-panel"><div><h4>'+t('Licenças da subempresa')+'</h4><p class="muted-copy">'+escapeHtml(data.child.name)+'</p></div>'+
    '<div><strong>'+Number(data.childBalance.total)+'</strong> · '+t('Em uso')+' '+Number(data.childBalance.used)+' · '+t('Disponíveis')+' '+Number(data.childBalance.available)+'</div></section>'+
    '<section class="license-validity-panel"><div class="license-management-grid">'+
    '<div class="field"><label>'+t('Operação')+'</label><select name="mode"><option value="issue">'+t('Adicionar novas licenças')+'</option><option value="transfer" '+(!data.rootBalance.available?'disabled':'')+'>'+t('Transferir do saldo principal')+'</option></select></div>'+
    '<div class="field"><label>'+t('Quantidade de licenças')+'</label><input name="quantity" type="number" min="1" max="500" step="1" value="1" required></div></div>'+
    '<p class="muted-copy" data-license-mode-note>'+t('Novas licenças aumentam o total contratado da conta.')+'</p>'+
    '<div class="license-management-grid" data-issue-dates><div class="field"><label>'+t('Data inicial (opcional)')+'</label><input type="datetime-local" name="validFrom"></div>'+
    '<div class="field"><label>'+t('Validade final (opcional)')+'</label><input type="datetime-local" name="validUntil"></div></div></section>'+
    '<section class="license-validity-panel" data-license-validity></section>'+
    '<section class="license-history-panel"><h4>'+t('Histórico de alterações')+'</h4><div data-sub-license-history>'+ (historyMarkup(data.history)||'<p>'+t('Sem registros.')+'</p>')+'</div>'+
    (data.historyTotal>20?'<button type="button" class="btn btn-ghost" data-sub-license-more>'+t('Próxima')+'</button>':'')+'</section></div>',
    'Adicionar',async form=>{
      const quantity=Number(form.get('quantity')),mode=form.get('mode');
      if(!Number.isInteger(quantity)||quantity<1||quantity>500){toast(translateText('Quantidade inválida.'),true);return false;}
      if(mode==='transfer'){
        const result=await request('/api/license-distribution',{method:'POST',body:JSON.stringify({organizationId:data.root.id,childId:id,direction:'assign',quantity})});
        if(result.preview){
          if(!window.confirm(translateText('Esta operação desativará telas vinculadas. Deseja continuar?')))return false;
          await request('/api/license-distribution',{method:'POST',body:JSON.stringify({organizationId:data.root.id,childId:id,direction:'assign',quantity,confirmActive:true})});
        }
      }else{
        await request(endpoint,{method:'POST',body:JSON.stringify({quantity,validFrom:form.get('validFrom'),validUntil:form.get('validUntil')})});
      }
      toast(translateText('Operação registrada.'));
    },'btn-primary','license-management-modal');
  const modal=document.getElementById('activeModal');
  void mountLicenseValidity(modal, id);
  const mode=modal.querySelector('[name="mode"]'), quantity=modal.querySelector('[name="quantity"]');
  mode.addEventListener('change',()=>{
    const transfer=mode.value==='transfer';
    modal.querySelector('[data-issue-dates]').hidden=transfer;
    modal.querySelector('[data-license-mode-note]').textContent=translateText(transfer?'Transferências usam o saldo da empresa principal.':'Novas licenças aumentam o total contratado da conta.');
    quantity.max=String(transfer?Math.min(500,Number(data.rootBalance.available)):500);
  });
  let page=1;
  modal.querySelector('[data-sub-license-more]')?.addEventListener('click',async event=>{
    const button=event.currentTarget; button.disabled=true;
    try{
      const next=await request(endpoint+'?page='+(page+1)); page++;
      modal.querySelector('[data-sub-license-history]').insertAdjacentHTML('beforeend',historyMarkup(next.history));
      button.hidden=page*20>=next.historyTotal;
    }catch(error){toast(error.message,true);}finally{button.disabled=false;}
  });
}
