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
      (Array.isArray(m.licenseIds) ? '<details><summary>'+t('Licenças')+'</summary>'+m.licenseIds.map(escapeHtml).join(', ')+'</details>' : '')+'</div>';
  }).join('');
  return '<div class="view-header"><div><h2>'+t('Licenças')+'</h2><p>'+escapeHtml(data.root.name)+' · '+t('Distribuição de licenças')+'</p></div></div>'+
    '<section class="panel"><div class="panel-header"><h3>'+t('Saldo da empresa principal')+'</h3></div><div class="license-summary-grid">'+cards.map(([label,value])=>'<article class="license-summary-card"><span>'+t(label)+'</span><strong>'+Number(value || 0)+'</strong></article>').join('')+'</div></section>'+
    '<section class="panel"><div class="panel-header"><div><h3>'+t('Distribuir licenças')+'</h3><small>'+t('Uma licença permite ativar uma tela.')+'</small></div></div><div class="distribution-list">'+(rows || '<p>'+t('Nenhuma subempresa cadastrada.')+'</p>')+'</div></section>'+
    '<section class="panel"><div class="panel-header"><h3>'+t('Histórico de transferências')+'</h3></div><div class="distribution-list">'+(history || '<p>'+t('Sem registros.')+'</p>')+
    '<div class="license-history-pages"><button class="btn btn-ghost" data-distribution-page="'+(data.page-1)+'" '+(data.page<=1?'disabled':'')+'>'+t('Anterior')+'</button><span>'+data.page+' / '+Math.max(1,Math.ceil(data.historyTotal/25))+'</span><button class="btn btn-ghost" data-distribution-page="'+(data.page+1)+'" '+(data.page*25>=data.historyTotal?'disabled':'')+'>'+t('Próxima')+'</button></div></div></section>';
}
const legacyLoadLicenses = loadLicenses;
loadLicenses = async function() {
  const root=licenseDistributionRootId();
  if (!root || (state.user.role !== 'SUPER_ADMIN' && !canAccessTecPlayStore())) return legacyLoadLicenses();
  const data=await request('/api/license-distribution?organizationId='+encodeURIComponent(root)+'&page='+Number(state.distributionPage || 1));
  return licenseDistributionMarkup(data);
};
document.getElementById('content').addEventListener('click', async event => {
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
