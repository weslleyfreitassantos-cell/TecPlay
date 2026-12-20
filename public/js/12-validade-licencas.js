async function mountLicenseValidity(modal, organizationId) {
  const root=modal.querySelector('[data-license-validity]'); if (!root) return;
  const t=s=>escapeHtml(translateText(s));
  root.innerHTML='<h4>'+t('Validade das licenças existentes')+'</h4><p>'+t('Carregando…')+'</p>';
  const endpoint='/api/admin/organizations/'+encodeURIComponent(organizationId)+'/license-validity';
  let licenses;
  try { licenses=(await request(endpoint)).licenses || []; }
  catch (_) { if(root.isConnected) root.innerHTML='<p>'+t('Não foi possível carregar as licenças.')+'</p>'; return; }
  if (!root.isConnected) return;
  root.innerHTML='<h4>'+t('Validade das licenças existentes')+'</h4><p class="muted-copy">'+t('Selecione licenças específicas ou todas. A alteração é salva ao aplicar.')+'</p>'+
    '<label><input type="checkbox" data-valid-all> '+t('Todas as licenças')+'</label>'+
    '<input type="search" data-valid-search placeholder="'+t('Buscar licença ou tela')+'">'+
    '<div data-valid-list class="license-validity-list"></div><small data-valid-count aria-live="polite"></small>'+
    '<div class="license-management-grid"><div class="field"><label>'+t('Perfil')+'</label><select data-valid-type><option value="TRIAL">'+t('Período de teste')+'</option><option value="STANDARD">'+t('Licença definitiva')+'</option></select></div>'+
    '<div class="field"><label>'+t('Data inicial (opcional)')+'</label><input type="datetime-local" data-valid-from></div>'+
    '<div class="field"><label>'+t('Validade final (opcional)')+'</label><input type="datetime-local" data-valid-until></div></div>'+
    '<button type="button" class="btn btn-secondary" data-valid-apply>'+t('Aplicar validade')+'</button>';
  const all=root.querySelector('[data-valid-all]'), search=root.querySelector('[data-valid-search]'), list=root.querySelector('[data-valid-list]');
  const selected=new Set();
  function draw() {
    const q=search.value.trim().toLocaleLowerCase();
    const matches=licenses.filter(l=>(l.license_number+' '+(l.terminal_name||'')).toLocaleLowerCase().includes(q));
    list.innerHTML=matches.slice(0,100).map(l=>'<label class="license-validity-row"><input type="checkbox" data-valid-id="'+escapeHtml(l.id)+'" '+(all.checked||selected.has(l.id)?'checked ':'')+(all.checked?'disabled':'')+'><span><strong>'+escapeHtml(l.license_number)+'</strong> '+escapeHtml(l.terminal_name||'')+'<small>'+escapeHtml(l.license_type==='TRIAL'?translateText('Período de teste'):translateText('Licença definitiva'))+' · '+escapeHtml(l.valid_until?date(l.valid_until):'—')+'</small></span></label>').join('') || '<p>'+t('Nenhuma licença encontrada.')+'</p>';
    root.querySelector('[data-valid-count]').textContent=translateText('Selecionadas')+': '+(all.checked?licenses.length:selected.size)+(matches.length>100?' · '+translateText('Mostrando os primeiros 100 resultados. Refine a busca.'):'');
  }
  all.addEventListener('change',draw); search.addEventListener('input',draw);
  list.addEventListener('change',e=>{const id=e.target.dataset.validId;if(!id)return;e.target.checked?selected.add(id):selected.delete(id);draw();});
  root.querySelector('[data-valid-apply]').addEventListener('click',async e=>{
    const button=e.currentTarget, type=root.querySelector('[data-valid-type]').value, validFrom=root.querySelector('[data-valid-from]').value, validUntil=root.querySelector('[data-valid-until]').value;
    if(!all.checked&&!selected.size){toast(translateText('Selecione pelo menos uma licença.'),true);return;}
    if(!validFrom||(type==='TRIAL'&&!validUntil)||(validUntil&&new Date(validUntil)<=new Date(validFrom))){toast(translateText('Selecione uma data inicial e uma data final posterior para o teste.'),true);return;}
    button.disabled=true;
    try {
      await request(endpoint,{method:'PATCH',body:JSON.stringify({all:all.checked,licenseIds:[...selected],type,validFrom:new Date(validFrom).toISOString(),validUntil:validUntil?new Date(validUntil).toISOString():null})});
      licenses=(await request(endpoint,{cache:'no-store'})).licenses||[]; selected.clear();all.checked=false;draw();toast(translateText('Validade atualizada.'));
    } catch(error){toast(error.message,true);} finally {button.disabled=false;}
  });
  draw();
}
