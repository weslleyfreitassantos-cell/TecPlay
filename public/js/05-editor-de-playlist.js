function localizeUserRoleTable() {
  const roleLabels = { ADMIN: 'Administrador', EDITOR: 'Editor' };
  document.querySelectorAll('#content table').forEach((table) => {
    const headers = [...table.querySelectorAll('thead th')];
    const roleHeader = headers.find((header) => ['Role', 'Perfil'].includes(header.textContent.trim()));
    if (!roleHeader) return;
    roleHeader.textContent = 'Perfil';
    const roleColumn = headers.indexOf(roleHeader);
    table.querySelectorAll('tbody tr').forEach((row) => {
      const cell = row.children[roleColumn];
      const role = cell?.textContent.trim();
      if (roleLabels[role]) cell.textContent = roleLabels[role];
    });
  });
}
function bindOrganizationControls() {
  if (!state.organizationId) return;
  const panel = document.querySelector('#content .panel'); if (!panel || panel.dataset.bound) return; panel.dataset.bound='1';
  localizeUserRoleTable();
  const heading = panel.querySelector('.panel-header h3')?.textContent;
  if (heading === 'Usuários') { const header=panel.querySelector('.panel-header'); if (header && !header.querySelector('[data-action="target-new-user"]')) { const b=document.createElement('button'); b.className='btn btn-primary'; b.dataset.action='target-new-user'; b.type='button'; b.textContent='Novo usuário'; header.appendChild(b); } }
  if (heading === 'Módulos') { panel.querySelectorAll('.detail-row').forEach(row=>{const value=row.querySelector('strong'); if(value){value.innerHTML='<label><input type="checkbox" data-module-toggle> '+value.innerHTML+'</label>';}}); }
  if (heading === 'Permissões') { panel.querySelectorAll('.detail-row').forEach(row=>{const value=row.querySelector('strong'); if(value){value.innerHTML='<label><input type="checkbox" data-permission-toggle> '+value.innerHTML+'</label>';}}); }
}
uiOnContentRender(bindOrganizationControls);
new MutationObserver(() => { document.querySelectorAll('.organization-access-list .detail-row').forEach(row => { const input = row.querySelector('input[data-module-toggle], input[data-permission-toggle]'); if (!input || input.dataset.initialized) return; input.checked = Boolean(row.querySelector('.badge-active')); input.dataset.initialized = '1'; }); }).observe(document.getElementById('content'), { childList: true, subtree: true });
new MutationObserver(() => { if(!state.organizationId)return; const panel=document.querySelector('#content .panel'); if(!panel||panel.dataset.actionsBound)return; const heading=panel.querySelector('.panel-header h3')?.textContent; if(heading==='Módulos'||heading==='Permissões'){panel.dataset.actionsBound='1';const actions=panel.querySelector('.actions');actions?.querySelectorAll('button').forEach((b,i)=>{if(b.dataset.action)return;b.dataset.action=heading==='Módulos'?(i?'modules-none':'modules-all'):(i?'permissions-none':'permissions-all');});if(actions&&!actions.querySelector('[data-action="modules-save"],[data-action="permissions-save"]')){const save=document.createElement('button');save.className='btn btn-primary';save.dataset.action=heading==='Módulos'?'modules-save':'permissions-save';save.textContent='Salvar';actions.appendChild(save);}}}).observe(document.getElementById('content'),{childList:true,subtree:true});
document.getElementById('content').addEventListener('click',async(event)=>{const target=event.target.closest('[data-action]');if(!target||!state.organizationId)return;const action=target.dataset.action;if(!['modules-all','modules-none','modules-save','permissions-all','permissions-none','permissions-save'].includes(action))return;const panel=target.closest('.panel');const checks=[...panel.querySelectorAll('input[type=checkbox]')];if(action.endsWith('-all')||action.endsWith('-none')){checks.forEach(c=>{c.checked=action.endsWith('-all');});return;}try{const endpoint=action.startsWith('modules')?'entitlements':'permissions';const values=checks.map((c,i)=>({feature:c.closest('.detail-row')?.querySelector('span')?.textContent||String(i),enabled:c.checked}));for(const value of values)await request(`/api/org/children/${state.organizationId}/${endpoint}`,{method:'PUT',body:JSON.stringify({[endpoint==='entitlements'?'feature':'permission']:value[endpoint==='entitlements'?'feature':'feature'],enabled:value.enabled})});toast('Alterações salvas.');await renderView();}catch(error){toast(error.message,true);}});
new MutationObserver(()=>{if(!state.organizationId)return;const panel=document.querySelector('#content .panel');if(!panel||panel.dataset.licenseBound)return;if(panel.querySelector('.panel-header h3')?.textContent!=='Licenças')return;panel.dataset.licenseBound='1';panel.querySelectorAll('tbody tr').forEach(row=>{const cell=row.querySelector('td');if(cell){const input=document.createElement('input');input.type='checkbox';input.dataset.licenseCheck='1';input.dataset.id=row.querySelector('button')?.dataset.id||'';cell.prepend(input);}});const actions=document.createElement('div');actions.className='actions';actions.innerHTML='<button class="btn btn-secondary" data-action="target-allocate">Alocar licenças</button><button class="btn btn-secondary" data-action="target-reclaim">Recolher licenças</button><button class="btn btn-danger" data-action="target-bulk-suspend">Suspender selecionadas</button><button class="btn btn-primary" data-action="target-bulk-reactivate">Reativar selecionadas</button><button class="btn btn-ghost" data-action="target-bulk-validity">Definir validade</button>';panel.querySelector('.panel-header').appendChild(actions);}).observe(document.getElementById('content'),{childList:true,subtree:true});
document.getElementById('content').addEventListener('click',async(event)=>{const target=event.target.closest('[data-action]');if(!target||!state.organizationId)return;const action=target.dataset.action;if(!['target-reclaim','target-bulk-suspend','target-bulk-reactivate'].includes(action))return;const ids=[...document.querySelectorAll('[data-license-check]:checked')].map(x=>x.dataset.id).filter(Boolean);if(!ids.length){toast('Selecione ao menos uma licença.',true);return;}try{if(action==='target-reclaim'){const preview=await request(`/api/org/children/${state.organizationId}/reclaim`,{method:'POST',body:JSON.stringify({quantity:ids.length})});if(preview.requiresConfirmation&&!confirm(licenseReclaimConfirmation(preview.impact)))return;await request(`/api/org/children/${state.organizationId}/reclaim`,{method:'POST',body:JSON.stringify({quantity:ids.length,confirm:true})});}else{await request(`/api/organizations/${state.organizationId}/licenses/${action.endsWith('suspend')?'bulk-suspend':'bulk-reactivate'}`,{method:'POST',body:JSON.stringify({licenseIds:ids})});}toast('Ação concluída.');await renderView();}catch(error){toast(error.message,true);}});
document.getElementById('content').addEventListener('click',async(event)=>{const target=event.target.closest('[data-action]');if(!target||!state.organizationId)return;const action=target.dataset.action;if(!['target-allocate','target-bulk-validity'].includes(action))return;try{if(action==='target-allocate'){const available=(await request('/api/studio/licenses')).licenses.filter(l=>l.status==='AVAILABLE'&&!l.terminal_name);if(!available.length){toast('Nenhuma licença disponível para alocação.',true);return;}openModal('Distribuir licenças',`<div class="field"><label>Quantidade para ${escapeHtml(state.organizationName || 'esta empresa')}</label><input name="quantity" type="number" inputmode="numeric" min="1" max="${available.length}" value="1" required><small class="muted-copy">Você pode distribuir até ${available.length} licença${available.length === 1 ? '' : 's'} ainda disponíveis na empresa principal.</small></div>`,'Distribuir',async form=>{const quantity=Number(form.get('quantity'));if(!Number.isInteger(quantity)||quantity<1||quantity>available.length)throw new Error(`Informe uma quantidade entre 1 e ${available.length}.`);await request(`/api/org/children/${state.organizationId}/allocate`,{method:'POST',body:JSON.stringify({quantity})});toast(`${quantity} licença${quantity === 1 ? '' : 's'} distribuída${quantity === 1 ? '' : 's'}.`);await renderView();});}else{const ids=[...document.querySelectorAll('[data-license-check]:checked')].map(x=>x.dataset.id).filter(Boolean);if(!ids.length){toast('Selecione ao menos uma licença.',true);return;}openModal('Definir validade','<div class="field"><label>Validade final</label><input name="expiresAt" type="datetime-local" required></div>','Salvar',async form=>{await request(`/api/organizations/${state.organizationId}/licenses/bulk-validity`,{method:'POST',body:JSON.stringify({licenseIds:ids,expiresAt:form.get('expiresAt')})});toast('Validade atualizada.');});}}catch(error){toast(error.message,true);}});
document.getElementById('content').addEventListener('click', async (event) => { const target=event.target.closest('[data-action]'); if(!target||!state.organizationId)return; try { if(target.dataset.action==='target-new-user'){openModal('Novo usuário','<div class="field"><label>Nome</label><input name="name" required></div><div class="field"><label>Usuário ou e-mail</label><input name="email" type="text" maxlength="160" required></div><div class="field"><label>Senha (opcional)</label><input name="password" type="password" minlength="3"><small class="muted-copy">Em branco, você recebe um link para a pessoa criar a própria senha.</small></div><div class="field"><label>Nível de acesso</label><select name="role"><option value="ADMIN">Administrador</option><option value="EDITOR" selected>Editor</option></select><small class="muted-copy">Administrador: gerencia usuários, telas e a empresa. Editor: cuida de mídias e playlists.</small></div>','Criar',async form=>{showAccessLink((await request(`/api/organizations/${state.organizationId}/users`,{method:'POST',body:JSON.stringify(Object.fromEntries(form.entries()))})).accessPath);toast('Usuário criado.');});} else if(target.dataset.action==='target-edit-user'){openOrganizationUserEdit(state.organizationId,{id:target.dataset.id,name:target.dataset.name,email:target.dataset.email,role:target.dataset.role,status:target.dataset.status});}} catch(error){toast(error.message,true);} });

document.getElementById('content').addEventListener('click', async (event) => { const target = event.target.closest('[data-action]'); const action = target?.dataset.action; if (!target || !state.organizationId || !['modules-all', 'modules-none', 'modules-save', 'permissions-all', 'permissions-none', 'permissions-save'].includes(action)) return; event.preventDefault(); event.stopImmediatePropagation(); const panel = target.closest('.panel'); const checks = [...(panel?.querySelectorAll('input[data-module-toggle], input[data-permission-toggle]') || [])]; if (action.endsWith('-all') || action.endsWith('-none')) { checks.forEach(check => { check.checked = action.endsWith('-all'); }); return; } try { const modules = action.startsWith('modules'); const catalog = modules ? ORGANIZATION_ACCESS.modules : ORGANIZATION_ACCESS.permissions; const field = modules ? 'feature' : 'permission'; const resource = modules ? 'entitlements' : 'permissions'; const labelToKey = new Map(catalog.map(item => [item.label, item.key])); const settings = checks.map(check => { const label = check.closest('.detail-row')?.querySelector('span')?.textContent.trim(); const key = labelToKey.get(label); return key ? { key, enabled: check.checked } : null; }).filter(Boolean); if (!settings.length) throw new Error('Nenhuma configuração disponível para salvar.'); if (state.user?.role === 'SUPER_ADMIN') { await request(`/api/admin/organizations/${encodeURIComponent(state.organizationId)}/access`, { method: 'PUT', body: JSON.stringify({ kind: resource, settings }) }); } else { for (const setting of settings) await request(`/api/org/children/${encodeURIComponent(state.organizationId)}/${resource}`, { method: 'PUT', body: JSON.stringify({ [field]: setting.key, enabled: setting.enabled }) }); } toast('Alterações salvas.'); await renderView(); } catch (error) { toast(error.message, true); } }, true);

function localizeUserRoleModal() {
  const modal = document.getElementById('activeModal');
  if (!modal) return;
  const roleLabels = { ADMIN: 'Administrador', EDITOR: 'Editor' };
  modal.querySelectorAll('select[name="role"] option').forEach((option) => {
    const role = option.value || option.textContent.trim();
    const sourceLabel = roleLabels[role];
    if (!sourceLabel) return;
    const label = translateText(sourceLabel);
    option.value = role;
    if (option.textContent.trim() !== label) option.textContent = label;
  });
  const statusLabels = { ACTIVE: 'Ativo', SUSPENDED: 'Suspenso' };
  modal.querySelectorAll('select[name="status"] option').forEach((option) => {
    const status = option.value || option.textContent.trim();
    const sourceLabel = statusLabels[status];
    if (!sourceLabel) return;
    const label = translateText(sourceLabel);
    option.value = status;
    if (option.textContent.trim() !== label) option.textContent = label;
  });
  const roleLabel = modal.querySelector('select[name="role"]')?.closest('.field')?.querySelector('label');
  const localizedRoleLabel = translateText('Perfil');
  if (roleLabel && roleLabel.textContent.trim() !== localizedRoleLabel) roleLabel.textContent = localizedRoleLabel;
}
uiOnModalRender(localizeUserRoleModal);
function whiteLabelOrganizationId() { if (!state.organizationId) return ''; if (state.user?.role === 'SUPER_ADMIN') return state.organizationId; if (state.directoryOrganizationId === state.organizationId) return state.organizationId; return state.organizationId.startsWith('customer-') ? state.organizationId : `customer-${state.organizationId}`; }
async function wlJson(url, options={}) { return request(url, options); }
function wlFieldValue(input) { const key=input.dataset.wlField; const value=input.type==='number' ? Number(input.value) : input.value; return key.endsWith('_color') ? String(value || '').toUpperCase() : String(value ?? ''); }
function wlCurrentValues() { const values={}; document.querySelectorAll('[data-wl-field]').forEach(input=>{ values[input.dataset.wlField]=wlFieldValue(input); }); return values; }
function wlColorValues() { const values=wlCurrentValues(); return { primary_color: String(values.primary_color || '').toUpperCase(), background_color: String(values.background_color || '').toUpperCase() }; }
function wlSyncDirtyState() { const current=wlCurrentValues(); const colors=wlColorValues(); const dirty=Object.keys(whiteLabelBaseValues).some(key=>String(current[key] ?? '')!==String(whiteLabelBaseValues[key] ?? '')); const colorsDirty=colors.primary_color!==String(whiteLabelBaseValues.primary_color || '').toUpperCase()||colors.background_color!==String(whiteLabelBaseValues.background_color || '').toUpperCase(); const anyDirty=dirty||whiteLabelLogoDirty; const marker=document.getElementById('wl-dirty-state'); if(marker){ marker.classList.toggle('hidden',!anyDirty); marker.textContent=anyDirty?'Alterações não salvas':'Tudo salvo'; } document.querySelectorAll('[data-action="wl-save"]').forEach(save=>{save.disabled=!anyDirty && !save.closest('.wl-build-card');save.classList.toggle('wl-save-dirty',anyDirty);}); document.querySelectorAll('[data-action="wl-save-colors"]').forEach(save=>{save.disabled=!colorsDirty;save.classList.toggle('wl-save-dirty',colorsDirty);}); document.querySelectorAll('[data-action="wl-save-logo"]').forEach(save=>{save.disabled=!whiteLabelLogoDirty;save.classList.toggle('wl-save-dirty',whiteLabelLogoDirty);}); document.querySelectorAll('[data-wl-build]').forEach(build=>{const blocked=anyDirty||whiteLabelBuildInFlight||['QUEUED','BUILDING'].includes(build.dataset.status);build.disabled=blocked;const hint=document.querySelector('[data-wl-build-hint]');if(hint){hint.hidden=!blocked;hint.textContent=anyDirty?'Salve as alterações antes de gerar uma nova versão.':blocked?'Uma versão já está sendo criada.':'';}}); return anyDirty; }
function wlSyncLocalPreview() { const primary=document.querySelector('[data-wl-field="primary_color"]')?.value || '#E31B23'; const background=document.querySelector('[data-wl-field="background_color"]')?.value || '#101114'; document.querySelectorAll('[data-wl-preview-bg]').forEach(node=>{node.style.backgroundColor=background;node.style.setProperty('--wl-background',background);}); document.querySelectorAll('[data-wl-loading-line]').forEach(node=>{node.style.setProperty('--wl-accent',primary);}); document.querySelectorAll('[data-wl-preview-primary]').forEach(node=>{node.style.setProperty('--wl-accent',primary);node.style.borderColor=primary;}); }
async function refreshWhiteLabelViewPreservingScroll() { const scrollY = window.scrollY || document.documentElement.scrollTop || 0; document.getElementById('content').innerHTML = await loadWhiteLabelView(); window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' })); }
function playlistProgressToggleContents(enabled) {
  const status = translateText(enabled ? 'Ativado' : 'Desativado');
  return `<span class="playlist-progress-clock" aria-hidden="true">${icon('clock')}</span><span>${escapeHtml(translateText('Barra de progresso'))}</span><span class="playlist-progress-state">${escapeHtml(status)}</span>`;
}
function wlBuildDownloadLink(jobId) {
  const endpoint = canAccessTenantCustomApp() ? '/api/studio/android-builds/' : '/api/admin/android-builds/';
  return `<a class="btn btn-primary" href="${escapeHtml(tabUrl(endpoint + encodeURIComponent(jobId) + '/download'))}">Download APK</a>`;
}
let wlBuildEtaTimer = null;
let wlBuildEtaSamples = [];
function wlBuildEtaText(job, now = Date.now()) {
  const start = Date.parse(job.started_at || job.created_at || '');
  if (!Number.isFinite(start) || job.status === 'QUEUED') return 'Estimando término…';
  const elapsed = Math.max(0, (now - start) / 1000);
  const percent = Math.max(0, Math.min(99, Number(job.progress_percent) || 0));
  const samples = wlBuildEtaSamples.filter(n => Number.isFinite(n) && n > 0).sort((a,b) => a-b);
  const historical = samples.length ? samples[Math.floor(samples.length / 2)] : null;
  const projected = percent >= 10 && elapsed >= 5 ? elapsed * 100 / percent : null;
  if (!historical && !projected) return 'Estimando término…';
  const total = historical && projected ? historical * 0.65 + projected * 0.35 : historical || projected;
  const remaining = Math.max(1, Math.ceil(total - elapsed));
  const minutes = Math.floor(remaining / 60);
  const seconds = String(remaining % 60).padStart(2, '0');
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(now + remaining * 1000));
  return `Término estimado às ${time} · restante ${minutes}:${seconds}`;
}
function wlPaintBuildProgress(job) {
  const card = document.querySelector('.wl-build-card');
  if (!card || (job.id && card.dataset.wlJob && card.dataset.wlJob !== job.id)) return;
  if (job.id) card.dataset.wlJob = job.id;
  const progress = card.querySelector('[data-wl-progress]');
  if (!progress) return;
  const terminal = ['SUCCESS','FAILED'].includes(job.status);
  const button = card.querySelector('[data-wl-build]');
  if (button) {
    button.dataset.status = job.status;
    button.dataset.regenerate = String(job.status === 'SUCCESS');
    button.textContent = terminal ? (job.status === 'SUCCESS' ? 'Gerar nova versão' : 'Gerar APK') : 'Criando versão…';
    button.disabled = !terminal;
  }
  clearInterval(wlBuildEtaTimer);
  if (terminal) {
    progress.hidden = true;
    const download = card.querySelector('[data-wl-download]');
    if (download) download.hidden = true;
    const hint = card.querySelector('[data-wl-build-hint]');
    if (hint) {
      hint.hidden = job.status !== 'FAILED';
      hint.textContent = job.status === 'FAILED' ? job.error_summary || 'Falha ao gerar o APK.' : '';
    }
    return;
  }
  const percent = Math.max(0, Math.min(99, Number(job.progress_percent) || 0));
  progress.hidden = false;
  progress.querySelector('[data-wl-progress-phase]').textContent = job.progress_phase || 'Aguardando início';
  progress.querySelector('[data-wl-progress-percent]').textContent = percent + '%';
  const track = progress.querySelector('[role="progressbar"]');
  track.setAttribute('aria-valuenow', String(percent));
  track.firstElementChild.style.width = percent + '%';
  const eta = progress.querySelector('[data-wl-progress-eta]');
  if (eta) {
    const tick = () => {
      if (!card.isConnected) { clearInterval(wlBuildEtaTimer); return; }
      eta.textContent = wlBuildEtaText(job);
    };
    tick();
    wlBuildEtaTimer = setInterval(tick, 1000);
  }
}
const whiteLabelActivePolls = new Map();
function pollWhiteLabelBuild(jobId) {
  const token = whiteLabelBuildToken;
  const key = token + ':' + jobId;
  if (whiteLabelActivePolls.has(key)) return whiteLabelActivePolls.get(key);
  const isCurrent = () => token === whiteLabelBuildToken && state.organizationTab === 'white-label' && Boolean(state.organizationId);
  const task = (async () => {
    while (isCurrent()) {
      let job;
      try {
        const result = await wlJson(`/api/admin/android-builds/${encodeURIComponent(jobId)}`);
        job = result.job;
      } catch (_) {
        if (!isCurrent()) return null;
        const phase = document.querySelector('.wl-build-card [data-wl-progress-phase]');
        if (phase) phase.textContent = 'Reconectando ao acompanhamento…';
        await new Promise(resolve => setTimeout(resolve, 3000));
        continue;
      }
      if (!isCurrent() || !job) return job;
      wlPaintBuildProgress(job);
      if (['SUCCESS', 'FAILED'].includes(job.status)) {
        if (job.status === 'FAILED') toast('Não foi possível gerar o APK. Tente novamente.', true);
        // Update just the history so unsaved form fields are preserved.
        try {
          const html = await loadWhiteLabelView();
          if (isCurrent()) {
            const parsed = new DOMParser().parseFromString(html, 'text/html');
            const history = parsed.querySelector('.wl-build-history-panel');
            const current = document.querySelector('.wl-build-history-panel');
            if (history && current) current.replaceWith(history);
          }
        } catch (_) { /* the download remains available in the build card */ }
        return job;
      }
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
    return null;
  })().finally(() => whiteLabelActivePolls.delete(key));
  whiteLabelActivePolls.set(key, task);
  return task;
}
function wlAssetCard(label, key, profile) {
  const field=key==='tv_banner'?'tv_banner':key; const routeKey=key==='tv_banner'?'banner':key;
  const path=profile[field+'_path']; const kind=profile[field+'_kind']||'DEFAULT'; const derived=key!=='logo';
  const help={logo:'Envie a logo da sua empresa. O TecPlay ajusta automaticamente a imagem para os formatos necessários.',icon:'Gerado automaticamente a partir da logo da marca.',tv_banner:'Imagem exibida no launcher da Android TV.',splash:'Identidade exibida enquanto o aplicativo está iniciando.'}[key];
  const guide={logo:'PNG, JPG ou WEBP · alta resolução recomendada',icon:'Personalizado: formato quadrado, 512 × 512 px ou superior recomendado.',tv_banner:'Saída automática: 320 × 180 px (16:9). Se você enviar somente a logo, o TecPlay cria este banner automaticamente.',splash:'Gerada automaticamente usando a logo da marca e a cor de fundo. Adaptada automaticamente para o dispositivo.'}[key];
  const stateLabel=kind==='DEFAULT'?'Padrão TecPlay':kind==='DERIVED'?'Gerado automaticamente':'Personalizado';
  const button=key==='logo'?'Enviar logo':key==='icon'?'Personalizar ícone':key==='tv_banner'?'Personalizar banner':'Personalizar tela de abertura';
  return `<div class="panel" style="margin:0"><div class="panel-header"><h3>${label}</h3><span class="badge">${stateLabel}</span></div><p class="muted-copy">${help}</p><p class="muted-copy">${guide}</p><div style="min-height:120px;display:flex;align-items:center;justify-content:center;background:${escapeHtml(profile.background_color||'#101114')};border-radius:10px;padding:12px">${path?`<span class="muted-copy">Asset salvo: ${escapeHtml(path.split('\\').pop())}</span>`:'<span class="muted-copy">Padrão TecPlay</span>'}</div><div class="actions" style="margin-top:12px"><label class="btn btn-secondary">${button}<input type="file" data-wl-upload="${routeKey}" accept="image/png,image/jpeg,image/webp" hidden></label>${derived&&kind==='CUSTOM'?`<button class="btn btn-ghost" data-action="wl-derived" data-kind="${routeKey}">Usar gerado automaticamente</button>`:''}</div></div>`;
}async function loadWhiteLabelView() { const appOrgId = activeBrandingOrganizationId(); if (appOrgId) { await preloadOrganizationBranding(appOrgId); if (isAppManagedByParent() || organizationBrandingCache.get(String(appOrgId))?.can_generate_app === false) return '<section class="panel"><div class="empty">' + escapeHtml(translateText('O aplicativo é gerenciado pela empresa principal.')) + '</div></section>'; } const [p,b]=await Promise.all([wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`),wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds`)]); const profile=p.profile||{}; const locked=Boolean(profile.application_id_locked_at); const builds=b.builds||[]; return `<div class="view-header"><div><h2>Aplicativo Personalizado</h2><p>${escapeHtml(state.organizationName)} · identidade do aplicativo</p></div><div class="actions"><button class="btn btn-secondary" data-action="wl-restore">Restaurar identidade padrão TecPlay</button><button class="btn btn-primary" data-action="wl-save">Salvar configurações</button><button class="btn btn-primary" data-action="wl-build">Gerar APK</button></div></div><section class="panel"><div class="panel-header"><h3>Identidade do aplicativo</h3><small>configuração por empresa</small></div><div class="split-grid"><div class="field"><label>Nome do aplicativo</label><input data-wl-field="display_name" value="${escapeHtml(profile.display_name||'TecPlay')}"></div><div class="field"><label>Slug</label><input data-wl-field="slug" value="${escapeHtml(profile.slug||'tec-play')}"></div><div class="field"><label>Application ID</label><input data-wl-field="application_id" value="${escapeHtml(profile.application_id||'br.com.tecplay.player')}" ${locked?'disabled':''}></div><div class="field"><label>Versão do aplicativo</label><input data-wl-field="version_name" value="${escapeHtml(profile.version_name||'1.0.0')}"></div><div class="field"><label>Version Code</label><input type="number" min="1" data-wl-field="version_code" value="${profile.version_code||1}"></div><div class="field"><label>Cor principal</label><input type="color" data-wl-field="primary_color" value="${escapeHtml(profile.primary_color||'#E31B23')}"></div><div class="field"><label>Cor de fundo</label><input type="color" data-wl-field="background_color" value="${escapeHtml(profile.background_color||'#101114')}"></div></div>${locked?'<p class="muted-copy">Este Application ID foi bloqueado após a primeira release e não pode ser alterado.</p>':''}</section><section class="cards">${wlAssetCard('Logo da marca','logo',profile)}${wlAssetCard('Ícone do aplicativo','icon',profile)}${wlAssetCard('Banner para Android TV','tv_banner',profile)}${wlAssetCard('Tela de abertura (Splash)','splash',profile)}</section><section class="panel"><div class="panel-header"><h3>Preview do aplicativo</h3></div><div class="split-grid"><div><h4>Ícone do aplicativo</h4><div style="width:150px;height:150px;margin:auto;display:flex;align-items:center;justify-content:center;background:${escapeHtml(profile.background_color||'#101114')};text-align:center;border-radius:18px"><strong>${escapeHtml(profile.display_name||'TecPlay')}</strong></div></div><div><h4>Banner para Android TV</h4><div style="aspect-ratio:16/9;display:flex;align-items:center;justify-content:center;background:${escapeHtml(profile.background_color||'#101114')};text-align:center"><strong>${escapeHtml(profile.display_name||'TecPlay')}</strong></div></div><div><h4>Tela de abertura</h4><div style="min-height:220px;display:flex;align-items:center;justify-content:center;background:${escapeHtml(profile.background_color||'#101114')};text-align:center"><strong>${escapeHtml(profile.display_name||'TecPlay')}</strong></div></div></div></section><section class="panel"><div class="panel-header"><h3>Histórico de builds</h3></div>${builds.length?`<div class="table-wrap"><table><thead><tr><th>Versão</th><th>Code</th><th>Application ID</th><th>Status</th><th>Criado em</th><th>Tamanho</th><th>SHA-256</th><th>Ação</th></tr></thead><tbody>${builds.map(x=>`<tr><td>${escapeHtml(x.version_name||'—')}</td><td>${x.version_code||'—'}</td><td>${escapeHtml(x.application_id||'—')}</td><td>${badge(x.status)}</td><td>${date(x.created_at)}</td><td>${x.artifact_size||'—'}</td><td>${escapeHtml(x.artifact_sha256 ? `${x.artifact_sha256.slice(0,8)}…${x.artifact_sha256.slice(-8)}` : '—')}</td><td>${x.status === 'SUCCESS' ? `<a class="btn btn-secondary" href="/api/admin/android-builds/${x.id}/download">Download APK</a>` : '—'}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Nenhum build gerado.</div>'}</section>`; }

function wlFormatBytes(value) { const n=Number(value); if(!Number.isFinite(n)||n<=0)return '—'; if(n<1024)return `${n} B`; if(n<1024*1024)return `${(n/1024).toFixed(1)} KB`; return `${(n/1024/1024).toFixed(1)} MB`; }
function wlAssetState(kind) { return kind==='DEFAULT'?'Padrão TecPlay':kind==='DERIVED'?'✓ Gerado automaticamente':'Personalizado'; }
function wlAssetUrl(profile, key) { const field={banner:'tv_banner','logo-transparent':'logo_transparent'}[key]||key; if(!profile[`${field}_path`])return ''; const version=profile.updated_at||'1'; return tabUrl(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/assets/${key}?v=${encodeURIComponent(version)}`); }
function wlAssetPreview(profile, key, title) { const field={banner:'tv_banner','logo-transparent':'logo_transparent'}[key]||key; const path=profile[`${field}_path`]; const url=wlAssetUrl(profile,key); const splash=key==='splash'; const dynamic=key==='banner'||key==='splash'; const accent=profile.primary_color||'#E31B23'; const background=profile.background_color||'#101114'; const activeTransparent=profile.logo_source==='TRANSPARENT' && Boolean(profile.logo_transparent_path); const logoUrl=activeTransparent?wlAssetUrl(profile,'logo-transparent'):wlAssetUrl(profile,'logo'); const previewLogoAttr=key==='logo'?' data-wl-preview-logo':''; const image=url?`<img${previewLogoAttr} src="${escapeHtml(url)}" alt="${escapeHtml(title)}" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="wl-preview-error" hidden>Não foi possível carregar a prévia.</span>`:'<strong>Prévia padrão TecPlay</strong>'; const composedLogo=logoUrl?`<div class="wl-composite-stage"><img data-wl-preview-logo src="${escapeHtml(logoUrl)}" alt="Logo da marca" onerror="this.hidden=true"></div>`:'<strong>Logo da marca</strong>'; const content=dynamic?(logoUrl?composedLogo:image):image; return `<div class="wl-asset-preview is-${key}${dynamic?' is-dynamic-composition':''}" data-wl-preview-bg data-wl-preview-primary style="background:${escapeHtml(background)}">${content}${splash?`<span class="wl-loading-line" data-wl-loading-line style="--wl-accent:${escapeHtml(accent)}" aria-label="Indicador de carregamento"></span>`:''}<small>${escapeHtml(title)}</small></div>`; }
function wlAssetCard(label, key, profile, description) { const field=key==='banner'?'tv_banner':key; const kind=profile[`${field}_kind`]||'DEFAULT'; const path=profile[`${field}_path`]; const routeKey=key; const custom=kind==='CUSTOM'; const action=key==='logo'?(path?'Trocar logo':'Enviar logo'):'Personalizar'; return `<article class="panel"><div class="panel-header"><h3>${label}</h3><span class="badge">${wlAssetState(kind)}</span></div>${wlAssetPreview(profile,key,label)}<p class="wl-asset-description">${description}</p><div class="actions"><label class="btn ${key==='logo'?'btn-primary':'btn-ghost'}">${action}<input type="file" data-wl-upload="${routeKey}" accept="image/png,image/jpeg,image/webp" hidden></label>${custom&&key!=='logo'?`<button class="btn btn-ghost" data-action="wl-derived" data-kind="${routeKey}">Usar gerado automaticamente</button>`:''}</div></article>`; }
async function loadWhiteLabelView() { const appOrgId = activeBrandingOrganizationId(); if (appOrgId) { await preloadOrganizationBranding(appOrgId); if (isAppManagedByParent() || organizationBrandingCache.get(String(appOrgId))?.can_generate_app === false) return '<section class="panel"><div class="empty">' + escapeHtml(translateText('O aplicativo é gerenciado pela empresa principal.')) + '</div></section>'; } const [p,b]=await Promise.all([wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`),wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds`)]); const profile=p.profile||{}; const locked=Boolean(profile.application_id_locked_at); const builds=b.builds||[]; const primary=profile.primary_color||'#E31B23'; const background=profile.background_color||'#101114'; const transparencyHint=profile.logo_transparency_status==='REMOVABLE'; const transparencyLabel=profile.logo_transparency_status==='NATIVE'?'Fundo transparente':profile.logo_source==='TRANSPARENT'?'Fundo removido automaticamente':''; return `<div class="view-header"><div><h2>Aplicativo Personalizado</h2><p>${escapeHtml(state.organizationName)} · identidade do aplicativo</p></div><div class="actions"><button class="btn btn-primary" data-action="wl-save">Salvar configurações</button><button class="btn btn-primary" data-action="wl-build">Gerar APK</button><button class="btn btn-ghost" data-action="wl-restore">Restaurar identidade padrão TecPlay</button></div></div><p class="wl-intro">Envie uma logo e o TecPlay cuida do resto. O sistema gera automaticamente o ícone, o banner para Android TV e a tela de abertura.</p><section class="panel"><div class="panel-header"><h3>Identidade do aplicativo</h3><small>configuração por empresa</small></div><div class="split-grid"><div class="field"><label for="wl-display-name">Nome do aplicativo</label><input id="wl-display-name" data-wl-field="display_name" value="${escapeHtml(profile.display_name||'TecPlay')}"></div><div class="field"><label for="wl-slug">Slug</label><input id="wl-slug" data-wl-field="slug" value="${escapeHtml(profile.slug||'tec-play')}"></div><div class="field"><label for="wl-application-id">Application ID</label><input id="wl-application-id" data-wl-field="application_id" value="${escapeHtml(profile.application_id||'br.com.tecplay.player')}" ${locked?'disabled':''}>${locked?'<span class="wl-lock-note">🔒 Application ID bloqueado</span><small class="muted-copy">Este identificador foi bloqueado após a primeira release.</small>':''}</div><div class="field"><label for="wl-version-name">Versão do aplicativo</label><input id="wl-version-name" data-wl-field="version_name" value="${escapeHtml(profile.version_name||'1.0.0')}"></div><div class="field"><label for="wl-version-code">Version Code</label><input id="wl-version-code" type="number" min="1" data-wl-field="version_code" value="${profile.version_code||1}"></div><div class="field"><label for="wl-primary-color">Cor principal</label><div class="wl-color-control"><input id="wl-primary-color" type="color" data-wl-field="primary_color" value="${escapeHtml(primary)}"><output data-wl-hex-for="primary_color">${escapeHtml(primary)}</output></div><small class="muted-copy">Usada em elementos de destaque e no indicador de carregamento.</small></div><div class="field"><label for="wl-background-color">Cor de fundo</label><div class="wl-color-control"><input id="wl-background-color" type="color" data-wl-field="background_color" value="${escapeHtml(background)}"><output data-wl-hex-for="background_color">${escapeHtml(background)}</output></div><small class="muted-copy">Usada na tela de abertura e na composição automática da identidade.</small></div></div></section><section class="panel wl-logo-card"><div class="panel-header"><div><h3>Logo da marca</h3><small>Envie sua logo e o TecPlay prepara automaticamente a identidade do aplicativo.</small></div><span class="badge">${wlAssetState(profile.logo_kind||'DEFAULT')}</span></div>${wlAssetPreview(profile,'logo','logo principal')}${transparencyLabel?`<span class="wl-state derived">✓ ${transparencyLabel}</span>`:''}${profile.logo_path?'<p class="wl-asset-description">Logo atual processada. Você pode trocá-la a qualquer momento.</p>':'<p class="wl-asset-description">PNG, JPG ou WEBP · alta resolução recomendada · fundo transparente recomendado.</p>'}<div class="actions"><label class="btn btn-primary">${profile.logo_path?'Trocar logo':'Enviar logo'}<input type="file" data-wl-upload="logo" accept="image/png,image/jpeg,image/webp" hidden></label>${transparencyHint?'<button class="btn btn-secondary" data-action="wl-analyze-logo">Remover fundo automaticamente</button>':''}${profile.logo_source==='TRANSPARENT'?'<button class="btn btn-ghost" data-action="wl-use-original">Usar original</button>':''}</div>${transparencyHint?'<p class="muted-copy">O TecPlay detectou um fundo uniforme. Você pode visualizar a remoção e aplicar somente se o recorte estiver correto.</p>':''}<p class="muted-copy">Após enviar sua logo, o TecPlay gera automaticamente o ícone, o banner para Android TV e a tela de abertura. Você não precisa fazer três uploads extras.</p></section>${profile.logo_transparent_path?`<section class="panel"><div class="panel-header"><div><h3>Revisão de transparência</h3><small>Compare antes de aplicar a remoção de fundo.</small></div></div><div class="wl-generated-grid"><div><h4>Original</h4>${wlAssetPreview(profile,'logo','logo original')}</div><div><h4>Fundo removido</h4>${wlAssetPreview(profile,'logo-transparent','candidato transparente')}</div></div><div class="actions"><button class="btn btn-primary" data-action="wl-apply-transparent">Usar fundo removido</button><button class="btn btn-ghost" data-action="wl-use-original">Manter original</button></div></section>`:''}<section class="panel wl-generated-panel"><div class="panel-header"><div><h3>Gerados automaticamente</h3><small>O TecPlay adapta sua identidade para cada formato necessário.</small></div></div><div class="wl-generated-grid">${wlAssetCard('Ícone do aplicativo','icon',profile,'Usado no launcher e na lista de aplicativos.')}${wlAssetCard('Banner para Android TV','banner',profile,'Imagem exibida no launcher da Android TV · 320 × 180 px · 16:9.')}${wlAssetCard('Tela de abertura','splash',profile,'Exibida enquanto o aplicativo está iniciando.')}</div></section><details class="wl-advanced"><summary>Personalizações avançadas</summary><div class="wl-advanced-body"><p class="muted-copy">Use apenas se quiser substituir algum dos itens gerados automaticamente.</p><p class="muted-copy">Cada personalização é independente. Para voltar um item ao automático, use “Usar gerado automaticamente” no card correspondente.</p></div></details><section class="panel wl-preview-panel"><div class="panel-header"><div><h3>Preview do aplicativo</h3><small>Visualização compacta dos formatos usados no Android.</small></div></div><div class="wl-generated-grid"><div><h4>Ícone do aplicativo</h4>${wlAssetPreview(profile,'icon','launcher')}</div><div><h4>Android TV</h4>${wlAssetPreview(profile,'banner','launcher 16:9')}</div><div><h4>Tela de abertura</h4>${wlAssetPreview(profile,'splash','logo centralizada')}</div></div></section><section class="panel"><div class="panel-header"><div><h3>Histórico de builds</h3><small>Gera uma nova versão release assinada com a identidade configurada acima.</small></div></div>${builds.length?`<div class="table-wrap"><table><thead><tr><th>Versão</th><th>Code</th><th>Application ID</th><th>Status</th><th>Criado em</th><th>Tamanho</th><th>SHA-256</th><th>Ação</th></tr></thead><tbody>${builds.map(x=>`<tr><td>${escapeHtml(x.version_name||'—')}</td><td>${x.version_code||'—'}</td><td>${escapeHtml(x.application_id||'—')}</td><td>${badge(x.status)}</td><td>${date(x.created_at)}</td><td class="wl-history-size">${wlFormatBytes(x.artifact_size)}</td><td>${escapeHtml(x.artifact_sha256?`${x.artifact_sha256.slice(0,8)}…${x.artifact_sha256.slice(-8)}`:'—')}</td><td>${x.status==='SUCCESS'?`<a class="btn btn-secondary" href="/api/admin/android-builds/${x.id}/download">Download APK</a>`:'—'}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Nenhum build gerado.</div>'}</section>`; }
new MutationObserver(()=>{if(!whiteLabelOrganizationId()||state.user?.role!=='SUPER_ADMIN'||isAppManagedByParent())return;const tabs=document.querySelector('#content .tabs');if(!tabs||tabs.querySelector('[data-action="organization-white-label"]'))return;const b=document.createElement('button');b.className='btn btn-ghost';b.dataset.action='organization-white-label';b.dataset.id=whiteLabelOrganizationId();b.textContent='Aplicativo / White Label';tabs.appendChild(b);}).observe(document.getElementById('content'),{childList:true,subtree:true});
document.getElementById('content').addEventListener('click',async event=>{const target=event.target.closest('[data-action]');if(!target||!whiteLabelOrganizationId())return;try{if(target.dataset.action==='organization-white-label'){document.getElementById('content').innerHTML='<div class="panel"><div class="empty">Carregando aplicativo…</div></div>';document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-save'){const body={};document.querySelectorAll('[data-wl-field]').forEach(x=>body[x.dataset.wlField]=x.type==='number'?Number(x.value):x.value);await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`,{method:'PUT',body:JSON.stringify(body)});toast('Configurações salvas.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-restore'){if(!confirm(translateText('Restaurar a identidade visual padrão do TecPlay para esta empresa?')))return;await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/restore-default`,{method:'POST'});toast('Padrão TecPlay restaurado.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-derived'){await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/assets/${target.dataset.kind}/derived`,{method:'POST'});toast('Asset derivado atualizado.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-analyze-logo'){await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/analyze-background`,{method:'POST'});toast('Análise de fundo concluída.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-apply-transparent'){await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/apply-transparent`,{method:'POST'});toast('Versão com fundo removido aplicada.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}else if(target.dataset.action==='wl-use-original'){await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/use-original`,{method:'POST'});toast('Logo original restaurada.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}}catch(error){toast(error.message,true);}});
function licenseReclaimConfirmation(impact = {}) { const players = Number(impact.players || 0); const terminals = Number(impact.terminals || 0); if (currentLanguage() === 'en') return `This action will affect ${players} player${players === 1 ? '' : 's'} and ${terminals} terminal${terminals === 1 ? '' : 's'}. Confirm?`; if (currentLanguage() === 'es') return `Esta acción afectará a ${players} player${players === 1 ? '' : 's'} y ${terminals} terminal${terminals === 1 ? '' : 'es'}. ¿Confirmar?`; return `A ação impactará ${players} Players e ${terminals} telas. Confirmar?`; }
document.getElementById('content').addEventListener('change',async event=>{const input=event.target.closest('[data-wl-upload]');if(!input||!input.files?.[0])return;try{const form=new FormData();form.append('file',input.files[0]);await fetch(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/assets/${input.dataset.wlUpload}`,{method:'POST',body:form,credentials:'same-origin',headers:tabRequestHeaders()}).then(async r=>{if(!r.ok)throw new Error(CLIENT_ERROR_MESSAGE);});if(input.dataset.wlUpload==='logo')await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label/logo/analyze-background`,{method:'POST'});toast('Asset enviado.');document.getElementById('content').innerHTML=await loadWhiteLabelView();}catch(error){toast(error.message,true);}});
document.getElementById('content').addEventListener('input',event=>{const input=event.target.closest('[data-wl-field][type="color"]');if(!input)return;const output=document.querySelector(`[data-wl-hex-for="${input.dataset.wlField}"]`);if(output)output.value=output.textContent=input.value.toUpperCase();});
document.getElementById('content').addEventListener('click',async event=>{const target=event.target.closest('[data-action="wl-build"]');if(!target||!whiteLabelOrganizationId())return;try{target.disabled=true;const queued=await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds`,{method:'POST'});toast('Build colocado na fila.');document.getElementById('content').innerHTML=await loadWhiteLabelView();if(queued.job?.id)pollWhiteLabelBuild(queued.job.id).catch(error=>toast(error.message,true));}catch(error){toast(error.message,true);}finally{target.disabled=false;}});

function renumberPlaylistItems() { const rows = [...document.querySelectorAll('[data-playlist-item]')]; rows.forEach((row, index) => { const order = row.querySelector('.playlist-order'); if (order) order.textContent = String(index + 1); row.querySelector('[data-direction="up"]')?.toggleAttribute('disabled', index === 0); row.querySelector('[data-direction="down"]')?.toggleAttribute('disabled', index === rows.length - 1); }); const count = document.querySelector('[data-playlist-item-count]'); if (count) count.textContent = `${rows.length} itens`; }
async function openMediaAssetPlaylistModal(target) {
  const assetId = target.dataset.assetId;
  if (state.user.role !== 'SUPER_ADMIN') {
    const orgId = state.user.organizationId;
    const base = playlistBase(orgId);
    const data = await request(`${base}/playlists`);
    if (!data.playlists?.length) { toast('Crie uma playlist antes de adicionar arquivos.', true); return; }
    openModal('Adicionar à playlist', `<div class="field"><label>Selecione a playlist</label><select name="playlistId" required>${data.playlists.map((playlist) => `<option value="${escapeHtml(playlist.id)}">${escapeHtml(playlist.name)}</option>`).join('')}</select></div><div class="field"><label>Duração da imagem (segundos)</label><input name="durationSeconds" type="number" min="1" max="86400" value="10"></div>`, 'Adicionar', async (form) => { await request(`${base}/media/${encodeURIComponent(assetId)}/add-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: form.get('playlistId'), durationSeconds: form.get('durationSeconds') }) }); toast('Arquivo adicionado à playlist.'); });
    return;
  }
  const organizations = (await requestCached('/api/admin/customers')).customers.map((customer) => ({ id: `customer-${customer.id}`, name: customer.name }));
  const catalogs = await Promise.all(organizations.map(async (organization) => ({ ...organization, playlists: (await request(`/api/admin/playlists?organizationId=${encodeURIComponent(organization.id)}`)).playlists || [] })));
  const available = catalogs.filter((organization) => organization.playlists.length);
  if (!available.length) { toast('Crie uma playlist antes de adicionar arquivos.', true); return; }
  const sourceOrgId = target.dataset.orgId && target.dataset.orgId !== 'all' ? target.dataset.orgId : available[0].id;
  const defaultOrgId = available.some((organization) => organization.id === sourceOrgId) ? sourceOrgId : available[0].id;
  const organizationOptions = available.map((organization) => `<option value="${escapeHtml(organization.id)}" ${organization.id === defaultOrgId ? 'selected' : ''}>${escapeHtml(organization.name)}</option>`).join('');
  const playlistOptions = catalogs.flatMap((organization) => organization.playlists.map((playlist) => `<option value="${escapeHtml(playlist.id)}" data-organization-id="${escapeHtml(organization.id)}" ${organization.id === defaultOrgId && playlist.id === organization.playlists[0].id ? 'selected' : ''}>${escapeHtml(organization.name)} · ${escapeHtml(playlist.name)}</option>`)).join('');
  openModal('Adicionar à playlist', `<div class="field"><label>Empresa de destino</label><select name="targetOrganizationId" data-media-target-organization required>${organizationOptions}</select></div><div class="field"><label>Playlist de destino</label><select name="playlistId" data-media-target-playlist required>${playlistOptions}</select></div><div class="field"><label>Duração da imagem (segundos)</label><input name="durationSeconds" type="number" min="1" max="86400" value="10"></div>`, 'Adicionar', async (form) => { const destination = form.get('targetOrganizationId'); await request(`/api/organizations/${encodeURIComponent(destination)}/media/${encodeURIComponent(assetId)}/add-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: form.get('playlistId'), durationSeconds: form.get('durationSeconds') }) }); toast('Arquivo adicionado à playlist da empresa selecionada.'); });
  const organizationSelect = document.querySelector('[data-media-target-organization]');
  const playlistSelect = document.querySelector('[data-media-target-playlist]');
  const syncPlaylists = () => { const selectedOrgId = organizationSelect?.value; const options = [...(playlistSelect?.options || [])]; options.forEach((option) => { option.hidden = option.dataset.organizationId !== selectedOrgId; }); const selected = options.find((option) => option.dataset.organizationId === selectedOrgId); if (selected) playlistSelect.value = selected.value; };
  organizationSelect?.addEventListener('change', syncPlaylists);
  syncPlaylists();
}
function mediaFolderPathLabel(folder, folders) {
  const byId = new Map((folders || []).map((item) => [item.id, item]));
  const names = [];
  const seen = new Set();
  let current = folder;
  while (current && !seen.has(current.id)) { names.unshift(translateMediaFolderName(current)); seen.add(current.id); current = byId.get(current.parent_id); }
  return names.join(' / ');
}
async function openBulkMediaFolderModal(items = []) {
  if (!items.length) return;
  const organizationIds = [...new Set(items.map((item) => String(item.organizationId || '')).filter(Boolean))];
  if (organizationIds.length !== 1 || !organizationIds[0] || organizationIds[0] === 'all') {
    toast(translateText('Selecione arquivos de uma mesma empresa para colocá-los juntos em uma pasta.'), true);
    return;
  }
  const orgId = organizationIds[0];
  const base = mediaOrganizationBase(orgId);
  const { folders = [] } = await request(`${base}/media/folders`);
  if (!folders.length) { toast(translateText('Crie uma pasta antes de organizar arquivos.'), true); return; }
  const options = folders.map((folder) => `<option value="${escapeHtml(folder.id)}">${escapeHtml(mediaFolderPathLabel(folder, folders))}</option>`).join('');
  openModal(`${translateText('Organizar')} ${items.length} ${translateText(items.length === 1 ? 'arquivo' : 'arquivos')} ${translateText('em uma pasta')}`, `<p class="muted-copy">${escapeHtml(translateText('Os arquivos selecionados serão movidos para a pasta escolhida.'))}</p><div class="field"><label>${escapeHtml(translateText('Pasta de destino'))}</label><select name="folderId" required><option value="">${escapeHtml(translateText('Selecione a pasta'))}</option>${options}</select></div>`, translateText('Mover arquivos'), async (form) => {
    const folderId = String(form.get('folderId') || '');
    if (!folders.some((folder) => folder.id === folderId)) throw new Error(translateText('Selecione uma pasta.'));
    const results = await Promise.allSettled(items.map((item) => request(`${base}/media/${encodeURIComponent(item.id)}/folder`, { method: 'PATCH', body: JSON.stringify({ folderId }) })));
    const succeeded = results.filter((result) => result.status === 'fulfilled').length;
    const failed = results.length - succeeded;
    document.querySelectorAll('[data-media-bulk-select]:checked').forEach((box) => { box.checked = false; });
    syncMediaBulkBar();
    toast(failed ? `${succeeded} ${translateText('movidos para a pasta')}; ${failed} ${translateText('falharam')}.` : `${succeeded} ${translateText('arquivos movidos para a pasta')} “${mediaFolderPathLabel(folders.find((folder) => folder.id === folderId), folders)}”.`, failed > 0 && succeeded === 0);
  });
}
async function openLibraryAssociationModal(target) {
  const kind = target.dataset.associationKind;
  const resourceId = target.dataset.resourceId || target.dataset.groupingId || target.dataset.sourceId || target.dataset.assetId;
  if (!['asset', 'module', 'grouping', 'drive'].includes(kind) || !resourceId) return;
  const scopedOrgId = target.dataset.orgId && target.dataset.orgId !== 'all'
    ? target.dataset.orgId
    : state.organizationId || state.playlistOrganizationId || state.user?.organizationId || '';
  let catalogs;
  if (state.user?.role === 'SUPER_ADMIN' && !scopedOrgId) {
    const organizations = (await requestCached('/api/admin/customers')).customers.map((customer) => ({ id: `customer-${customer.id}`, name: customer.name }));
    catalogs = await Promise.all(organizations.map(async (organization) => ({
      ...organization,
      playlists: (await request(`/api/organizations/${encodeURIComponent(organization.id)}/playlists`)).playlists || []
    })));
  } else {
    const base = playlistBase(scopedOrgId);
    const result = await request(`${base}/playlists`);
    catalogs = [{ id: scopedOrgId, name: state.organizationName || state.user?.organizationName || 'Empresa ativa', base, playlists: result.playlists || [] }];
  }
  const available = catalogs.filter((organization) => organization.playlists.length);
  let folders = [];
  if (kind === 'asset' && scopedOrgId) {
    const folderBase = state.user?.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(scopedOrgId)}` : playlistBase(scopedOrgId);
    folders = (await request(`${folderBase}/media/folders`)).folders || [];
  }
  if (!available.length && !folders.length) { toast(kind === 'asset' ? 'Crie uma playlist ou pasta antes de associar este arquivo.' : 'Crie uma playlist antes de associar este conteúdo.', true); return; }
  const defaultOrgId = available.find((organization) => organization.id === scopedOrgId)?.id || available[0]?.id || scopedOrgId || folders[0]?.organization_id || '';
  const orgField = catalogs.length > 1
    ? `<div class="field"><label>Empresa</label><select name="targetOrganizationId" data-library-association-organization required>${available.map((organization) => `<option value="${escapeHtml(organization.id)}" ${organization.id === defaultOrgId ? 'selected' : ''}>${escapeHtml(organization.name)}</option>`).join('')}</select></div>`
    : '';
  const playlistOptions = available.flatMap((organization) => organization.playlists.map((playlist) => `<option value="${escapeHtml(playlist.id)}" data-organization-id="${escapeHtml(organization.id)}" ${organization.id === defaultOrgId && playlist.id === organization.playlists[0].id ? 'selected' : ''}>${catalogs.length > 1 ? `${escapeHtml(organization.name)} · ` : ''}${escapeHtml(playlist.name)}</option>`)).join('');
  const destinations = available.flatMap((organization) => organization.playlists.map((playlist) => ({ organization, playlist })));
  const multiPlaylistOptions = destinations.map(({ organization, playlist }, index) => `<label class="library-association-playlist-option" data-library-association-option data-organization-id="${escapeHtml(organization.id)}"><input type="checkbox" name="playlistKeys" value="${index}" data-library-association-checkbox><span>${catalogs.length > 1 ? `<small>${escapeHtml(organization.name)}</small>` : ''}<strong>${escapeHtml(playlist.name)}</strong></span></label>`).join('');
  const folderOptions = folders.map((folder) => `<option value="${escapeHtml(folder.id)}">${escapeHtml(mediaFolderPathLabel(folder, folders))}</option>`).join('');
  const zoneField = `<div class="field"><label>Bloco de destino</label><select name="zoneId" data-library-association-zone required><option value="main">Bloco 1 (padrão)</option></select><small>O conteúdo será colocado no primeiro bloco por padrão; escolha outro se quiser.</small></div>`;
  const durationField = kind === 'asset' ? `<div class="field"><label>Duração da imagem (segundos)</label><input name="durationSeconds" type="number" min="1" max="86400" value="10"></div>` : '';
  const singlePlaylistField = `<div data-library-association-single><div class="field"><label>Playlist</label><select name="playlistId" data-library-association-playlist required>${playlistOptions}</select></div>${zoneField}</div>`;
  const multiplePlaylistsField = `<div class="field library-association-multiple" data-library-association-multiple hidden><div class="library-association-select-all"><label><input type="checkbox" data-library-association-select-all aria-label="Selecionar todas as playlists da empresa selecionada"> <span>Selecionar todas as playlists</span></label><small>As playlists marcadas receberão o conteúdo no Bloco 1.</small></div><div class="library-association-playlist-list" data-library-association-list role="group" aria-label="Playlists para associação">${multiPlaylistOptions}</div></div>`;
  const modeField = available.length ? `<div class="field library-association-mode"><span>${escapeHtml(translateText('Destino'))}</span><label><input type="checkbox" data-library-association-multiple-toggle> <span>${escapeHtml(translateText('Selecionar várias playlists'))}</span></label></div>` : '';
  const destinationSelect = kind === 'asset' && folders.length ? `<div class="field"><label>${escapeHtml(translateText('Adicionar em'))}</label><select name="associationDestination" data-library-association-destination><option value="playlist" ${available.length ? '' : 'disabled'}>${escapeHtml(translateText('Playlist'))}</option><option value="folder" ${available.length ? '' : 'selected'}>${escapeHtml(translateText('Pasta da biblioteca'))}</option></select></div>` : '';
  const playlistDestination = `<div data-library-playlist-destination>${modeField}${singlePlaylistField}${multiplePlaylistsField}${durationField}</div>`;
  const folderDestination = kind === 'asset' && folders.length ? `<div data-library-folder-destination hidden><div class="field"><label>${escapeHtml(translateText('Pasta'))}</label><select name="folderId" data-library-folder-select><option value="">${escapeHtml(translateText('Selecione a pasta'))}</option>${folderOptions}</select></div><small class="muted-copy">${escapeHtml(translateText('O arquivo será movido para a pasta selecionada.'))}</small></div>` : '';
  openModal(kind === 'asset' ? 'Associar conteúdo' : 'Associar à playlist', `${orgField}${destinationSelect}${playlistDestination}${folderDestination}`, kind === 'asset' ? 'Associar' : 'Associar', async (form) => {
    if (kind === 'asset' && form.get('associationDestination') === 'folder') {
      const folder = folders.find((entry) => entry.id === form.get('folderId'));
      if (!folder) { toast('Selecione uma pasta.', true); return false; }
      await moveMediaAssetToFolder(resourceId, folder.id, folder.organization_id || scopedOrgId);
      toast(`${translateText('Arquivo movido para a pasta')} “${translateMediaFolderName(folder)}”.`);
      return;
    }
    const multiple = document.querySelector('[data-library-association-multiple-toggle]')?.checked;
    const selectedDestinations = multiple
      ? form.getAll('playlistKeys').map((key) => destinations[Number(key)]).filter(Boolean)
      : [destinations.find(({ playlist, organization }) => playlist.id === form.get('playlistId') && organization.id === (form.get('targetOrganizationId') || defaultOrgId))].filter(Boolean);
    if (!selectedDestinations.length) { toast(multiple ? 'Selecione pelo menos uma playlist.' : 'Selecione uma playlist.', true); return false; }
    const associate = ({ organization, playlist }) => {
      const base = organization.base || `/api/organizations/${encodeURIComponent(organization.id)}`;
      const zoneId = multiple ? 'main' : (form.get('zoneId') || 'main');
      let endpoint;
      let body;
      if (kind === 'module') {
        endpoint = `${base}/techplay/modules/${encodeURIComponent(target.dataset.moduleKey)}/resources/${encodeURIComponent(resourceId)}/attach-to-playlist`;
        body = { playlistId: playlist.id, zoneId };
      } else if (kind === 'grouping') {
        endpoint = `${base}/playlists/${encodeURIComponent(playlist.id)}/groupings`;
        body = { groupingId: resourceId, zoneId };
      } else if (kind === 'drive') {
        endpoint = `${base}/google-drive/public-sources/${encodeURIComponent(resourceId)}/attach-to-playlist`;
        body = { playlistId: playlist.id, playbackMode: 'ALL', zoneId };
      } else {
        endpoint = `${base}/media/${encodeURIComponent(resourceId)}/add-to-playlist`;
        body = { playlistId: playlist.id, durationSeconds: Number(form.get('durationSeconds') || 10), zoneId };
      }
      return request(endpoint, { method: 'POST', body: JSON.stringify(body) });
    };
    if (!multiple) {
      const result = await associate(selectedDestinations[0]);
      toast(result.alreadyAttached ? 'O conteúdo já estava na playlist; o bloco de destino foi atualizado.' : 'Conteúdo associado à playlist.');
      return;
    }
    const results = await Promise.allSettled(selectedDestinations.map(associate));
    const succeeded = results.filter((result) => result.status === 'fulfilled').length;
    const failed = results.length - succeeded;
    if (failed) {
      toast(`${succeeded} de ${results.length} playlists atualizadas; ${failed} falharam. Confira as permissões e tente novamente.`, true);
      return false;
    }
    toast(`Conteúdo associado a ${succeeded} playlist${succeeded === 1 ? '' : 's'}, no Bloco 1.`);
  });
  const organizationSelect = document.querySelector('[data-library-association-organization]');
  const playlistSelect = document.querySelector('[data-library-association-playlist]');
  const zoneSelect = document.querySelector('[data-library-association-zone]');
  const multipleToggle = document.querySelector('[data-library-association-multiple-toggle]');
  const multipleField = document.querySelector('[data-library-association-multiple]');
  const singleField = document.querySelector('[data-library-association-single]');
  const destinationField = document.querySelector('[data-library-playlist-destination]');
  const folderDestinationField = document.querySelector('[data-library-folder-destination]');
  const destinationSelectEl = document.querySelector('[data-library-association-destination]');
  const folderSelectEl = document.querySelector('[data-library-folder-select]');
  const selectAll = document.querySelector('[data-library-association-select-all]');
  const multiCheckboxes = [...(multipleField?.querySelectorAll('[data-library-association-checkbox]') || [])];
  const syncAssociationMode = () => {
    const folderMode = destinationSelectEl?.value === 'folder';
    const multiple = !folderMode && Boolean(multipleToggle?.checked);
    if (destinationField) destinationField.hidden = folderMode;
    if (folderDestinationField) folderDestinationField.hidden = !folderMode;
    if (multipleField) multipleField.hidden = folderMode || !multiple;
    if (singleField) singleField.hidden = folderMode || multiple;
    if (playlistSelect) playlistSelect.required = !folderMode && !multiple;
    if (zoneSelect) zoneSelect.required = !folderMode && !multiple;
    if (folderSelectEl) folderSelectEl.required = folderMode;
    if (multipleToggle) multipleToggle.disabled = folderMode;
    if (folderMode && multipleToggle) multipleToggle.checked = false;
    if (!folderMode) syncPlaylists();
  };
  const syncSelectAll = () => {
    const visible = multiCheckboxes.filter((checkbox) => !checkbox.closest('[data-library-association-option]')?.hidden);
    const checked = visible.filter((checkbox) => checkbox.checked).length;
    if (selectAll) { selectAll.checked = visible.length > 0 && checked === visible.length; selectAll.indeterminate = checked > 0 && checked < visible.length; }
  };
  const loadPlaylistZones = async () => {
    const playlistId = playlistSelect?.value;
    if (!playlistId || !zoneSelect) return;
    const option = [...playlistSelect.options].find((item) => item.value === playlistId && !item.hidden);
    const organization = catalogs.find((entry) => entry.id === (option?.dataset.organizationId || defaultOrgId));
    const base = organization?.base || `/api/organizations/${encodeURIComponent(organization?.id || defaultOrgId)}`;
    zoneSelect.disabled = true;
    try {
      const { playlist } = await request(`${base}/playlists/${encodeURIComponent(playlistId)}`);
      const frame = playlist?.frame || (playlist?.module_resources || []).find((resource) => resource.module_key === 'frame' && resource.status === 'ACTIVE');
      const configured = Array.isArray(frame?.config?.zones) ? frame.config.zones.filter((zone) => zone?.id && String(zone.id).toLowerCase() !== 'footer') : [];
      const zones = configured.length ? configured : [{ id: 'main', label: 'Bloco 1' }];
      zoneSelect.innerHTML = zones.map((zone, index) => {
        const label = String(zone.label || '').trim();
        const text = /^bloco\s+\d+/i.test(label) ? label : `Bloco ${index + 1}${label ? ` · ${label}` : ''}`;
        return `<option value="${escapeHtml(zone.id)}">${escapeHtml(text)}</option>`;
      }).join('');
      zoneSelect.value = zones[0].id;
    } catch (error) {
      zoneSelect.innerHTML = '<option value="main">Bloco 1 (padrão)</option>';
      toast(`Não foi possível carregar os blocos da playlist: ${error.message}`, true);
    } finally { zoneSelect.disabled = false; }
  };
  const syncPlaylists = () => {
    const selectedOrgId = organizationSelect?.value;
    const options = [...(playlistSelect?.options || [])];
    options.forEach((option) => { option.hidden = Boolean(selectedOrgId && option.dataset.organizationId !== selectedOrgId); });
    multiCheckboxes.forEach((checkbox) => {
      const option = checkbox.closest('[data-library-association-option]');
      option.hidden = Boolean(selectedOrgId && option.dataset.organizationId !== selectedOrgId);
      if (option.hidden) checkbox.checked = false;
    });
    const selected = options.find((option) => !option.hidden);
    if (selected) playlistSelect.value = selected.value;
    if (!multipleToggle?.checked) void loadPlaylistZones();
    syncSelectAll();
  };
  organizationSelect?.addEventListener('change', syncPlaylists);
  playlistSelect?.addEventListener('change', () => { void loadPlaylistZones(); });
  multipleToggle?.addEventListener('change', syncAssociationMode);
  destinationSelectEl?.addEventListener('change', syncAssociationMode);
  selectAll?.addEventListener('change', () => { multiCheckboxes.filter((checkbox) => !checkbox.closest('[data-library-association-option]')?.hidden).forEach((checkbox) => { checkbox.checked = selectAll.checked; }); syncSelectAll(); });
  multiCheckboxes.forEach((checkbox) => checkbox.addEventListener('change', syncSelectAll));
  syncAssociationMode();
}
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]'); if (!target) return;
  const action = target.dataset.action;
  try {
    if (action === 'media-open-upload') { if (target.disabled) return; document.querySelector('[data-media-library-upload]')?.click();
    } else if (action === 'playlist-item-schedule') {
      let scheduleButton = target;
      if (!target.dataset.itemId) {
        const row = target.closest('[data-playlist-item]');
        const editor = document.querySelector('[data-playlist-editor]');
        const mediaId = row?.dataset.mediaId;
        const duplicateIndex = [...(editor?.querySelectorAll('[data-playlist-item]') || [])].filter((itemRow) => itemRow.dataset.mediaId === mediaId).indexOf(row);
        if (!row || !editor || duplicateIndex < 0) throw new Error('Salve este conteúdo na playlist antes de agendá-lo.');
        await savePlaylistEditor();
        const savedRows = [...(document.querySelector('[data-playlist-editor]')?.querySelectorAll('[data-playlist-item]') || [])].filter((itemRow) => itemRow.dataset.mediaId === mediaId);
        scheduleButton = savedRows[duplicateIndex]?.querySelector('[data-action="playlist-item-schedule"]');
        if (!scheduleButton?.dataset.itemId) throw new Error('Salve a playlist antes de configurar o agendamento.');
      }
      await openPlaylistItemSchedule(scheduleButton);
    } else if (action === 'playlist-item-mute-toggle') {
      const row = target.closest('[data-playlist-item]');
      if (!row || row.dataset.mediaType !== 'VIDEO') return;
      const muted = row.dataset.mediaMuted !== '1';
      const label = translateText(muted ? 'Remover mudo' : 'Aplicar mudo');
      row.dataset.mediaMuted = muted ? '1' : '0';
      if (!muted && Number(row.dataset.mediaVolume) === 0) row.dataset.mediaVolume = '100';
      target.classList.toggle('is-muted', muted);
      target.title = label;
      target.setAttribute('aria-label', label);
      target.setAttribute('aria-pressed', String(muted));
      target.innerHTML = icon(muted ? 'volumeOff' : 'volumeOn');
      markPlaylistDraftChanged();
    } else if (action === 'playlist-files') { state.view = 'contents'; state.contentSection = 'files'; state.playlistSection = 'files'; state.playlistLibrarySource = 'files'; state.programmingExpanded = false; state.contentsExpanded = true; state.playlistId = null; state.mediaFolderId = ''; await renderView();
    } else if (action === 'playlist-list') { state.playlistSection = 'playlists'; state.playlistId = null; await renderView();
    } else if (action === 'media-folder-select') { state.mediaFolderId = target.dataset.folderId || ''; await renderView();
    } else if (action === 'media-folder-edit') { openMediaFolderEdit(target);
    } else if (action === 'media-folder-delete') { await deleteMediaFolderFromLibrary(target);
    } else if (action === 'media-clear-files') {
      const orgId = target.dataset.orgId || playlistTargetOrg();
      if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para esvaziar os arquivos.', true); return; }
      const base = mediaOrganizationBase(orgId);
      const preview = await request(`${base}/media/empty`, { method: 'DELETE', body: JSON.stringify({ preview: true }) });
      const protectedNames = (preview.protectedAssets || []).map((asset) => `• ${asset.name}`).join('\n');
      const message = `Arquivos que não podem ser excluídos (${preview.protectedCount || 0}) porque estão em playlists ou notícias:\n${protectedNames || '• Nenhum'}\n\n${preview.deletableCount || 0} arquivo${preview.deletableCount === 1 ? '' : 's'} livre${preview.deletableCount === 1 ? '' : 's'} será${preview.deletableCount === 1 ? '' : 'ão'} excluído${preview.deletableCount === 1 ? '' : 's'}.\n\nTem certeza que deseja excluir?`;
      if (!confirm(message)) return;
      const result = await request(`${base}/media/empty`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) });
      state.mediaFolderId = '';
      state.mediaSearch = '';
      state.mediaTypeFilter = 'ALL';
      toast(`${result.deletedCount || 0} arquivo${result.deletedCount === 1 ? '' : 's'} excluído${result.deletedCount === 1 ? '' : 's'}.`);
      await renderView();
    } else if (action === 'media-view-mode') { if (['large', 'small', 'list'].includes(target.dataset.mode)) { state.mediaViewMode = target.dataset.mode; persistMediaViewMode(state.mediaViewMode); await renderView(); }
     } else if (action === 'playlist-library-type-filter') { const filter = String(target.dataset.playlistLibraryTypeFilter || '').toUpperCase(); state.playlistLibraryTypeFilter = ['ALL', 'IMAGE', 'VIDEO'].includes(filter) ? filter : 'ALL'; applyPlaylistLibrarySearch(target.closest('[data-playlist-editor]') || document);
     } else if (action === 'media-create-folder') { const activeFolderOrgId = document.querySelector('.media-folder-open-view')?.dataset.folderOrgId || ''; const folderOrganizationId = state.user.role === 'SUPER_ADMIN' ? (activeFolderOrgId || playlistTargetOrg()) : playlistTargetOrg(); if (state.user.role === 'SUPER_ADMIN' && (!folderOrganizationId || folderOrganizationId === 'all')) { toast('Selecione uma empresa para criar a pasta.', true); return; } openModal('Nova pasta', `<div class="field"><label>${escapeHtml(translateText('Nome da pasta'))}</label><input name="name" required maxlength="120" placeholder="${escapeHtml(translateText('Ex.: Campanhas de verão'))}"></div>${state.mediaFolderId ? `<small class="muted-copy">${escapeHtml(translateText('A nova pasta será criada dentro de'))} ${escapeHtml(document.querySelector('.media-folder-open-view strong')?.textContent || '')}.</small>` : ''}`, translateText('Criar pasta'), async (form) => { const base = mediaOrganizationBase(folderOrganizationId); await request(`${base}/media/folders`, { method: 'POST', body: JSON.stringify({ name: form.get('name'), parentId: state.mediaFolderId || null }) }); toast(translateText('Pasta criada.')); });
     } else if (action === 'media-add-to-playlist') { await openMediaAssetPlaylistModal(target);
    } else if (action === 'library-associate') { event.preventDefault(); await openLibraryAssociationModal(target);
    } else if (action === 'media-asset-schedule') { await openMediaAssetSchedule(target);
    } else if (action === 'media-rename') { openMediaAssetRename(target);
    } else if (action === 'media-bulk-select-all') {
      const panel = target.closest('[data-media-library-panel]');
      const boxes = [...(panel?.querySelectorAll('[data-media-bulk-select]') || [])];
      const visible = boxes.filter(input => !input.closest('[data-media-library-asset]')?.hidden);
      const clear = visible.length > 0 && visible.every(input => input.checked);
      (clear ? boxes : visible).forEach(input => { input.checked = !clear; });
      syncMediaBulkBar(panel || document);
    } else if (action === 'media-bulk-clear') {
      document.querySelectorAll('[data-media-bulk-select]:checked').forEach((input) => { input.checked = false; });
      syncMediaBulkBar();
    } else if (action === 'media-bulk-delete') {
      const checked = [...document.querySelectorAll('[data-media-bulk-select]:checked')];
      if (!checked.length) return;
      const orgId = checked[0].dataset.orgId || playlistTargetOrg();
      if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para excluir os arquivos.', true); return; }
      if (!confirm(`Excluir ${checked.length} arquivo${checked.length === 1 ? '' : 's'} selecionado${checked.length === 1 ? '' : 's'} da biblioteca?`)) return;
      let deleted = 0; let skipped = 0;
      for (const box of checked) {
        const assetOrg = box.dataset.orgId || orgId;
        const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(assetOrg)}` : playlistBase();
        try {
          await request(`${base}/media/${encodeURIComponent(box.value)}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) });
          deleted += 1;
        } catch {
          skipped += 1;
        }
      }
      toast(skipped ? `${deleted} excluído(s); ${skipped} protegido(s) por playlist/notícia.` : `${deleted} arquivo${deleted === 1 ? '' : 's'} excluído${deleted === 1 ? '' : 's'}.`, skipped > 0 && deleted === 0);
      await renderView();
    } else if (action === 'media-bulk-playlist') {
      const checked = [...document.querySelectorAll('[data-media-bulk-select]:checked')];
      if (!checked.length) return;
      await openBulkMediaPlaylistModal(checked.map((box) => ({ id: box.value, organizationId: box.dataset.orgId || playlistTargetOrg(), name: box.dataset.assetName || 'Arquivo' })));
    } else if (action === 'media-bulk-folder') {
      const checked = [...document.querySelectorAll('[data-media-bulk-select]:checked')];
      if (!checked.length) return;
      await openBulkMediaFolderModal(checked.map((box) => ({ id: box.value, organizationId: box.dataset.orgId || playlistTargetOrg(), name: box.dataset.assetName || 'Arquivo' })));
    } else if (action === 'media-bulk-root') {
      const checked = [...document.querySelectorAll('[data-media-bulk-select]:checked')];
      if (!checked.length || target.disabled) return;
      target.disabled = true;
      let moved = 0, failed = 0;
      for (const box of checked) {
        const orgId = box.dataset.orgId || playlistTargetOrg();
        if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { failed++; continue; }
        try { await moveMediaAssetToFolder(box.value, '', orgId); moved++; }
        catch { failed++; }
      }
      await renderView();
      toast(translateText(failed ? 'Alguns arquivos não puderam ser retirados da pasta.' : 'Arquivos retirados da pasta.'), failed > 0);
    } else if (action === 'playlist-tv-preview') {
      const editor = document.querySelector('[data-playlist-editor]');
      if (editor) openPlaylistTvPreviewModal(editor);
    } else if (action === 'media-duplicate') { const orgId = target.dataset.orgId || playlistTargetOrg(); if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para duplicar o arquivo.', true); return; } const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}` : playlistBase(); await request(`${base}/media/${encodeURIComponent(target.dataset.assetId)}/duplicate`, { method: 'POST', body: JSON.stringify({}) }); toast('Arquivo duplicado.'); await renderView();
    } else if (action === 'media-delete') { const orgId = target.dataset.orgId || playlistTargetOrg(); if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para excluir o arquivo.', true); return; } const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}` : playlistBase(); const references = Number(target.dataset.playlistReferences || 0); const name = target.dataset.assetName || 'este arquivo'; if (!confirm(mediaDeleteConfirmation(name, references))) return; await request(`${base}/media/${encodeURIComponent(target.dataset.assetId)}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) }); toast('Arquivo excluído.'); await renderView();
    } else if (action === 'playlist-new') {
      const starterLayouts = [
        { key: 'fullscreen', label: 'Tela inteira', description: 'Uma única área em tela cheia.', zones: [{ id: 'main', label: 'Tela inteira', x: 0, y: 0, width: 100, height: 100 }] },
        { key: 'footer', label: 'Tela + rodapé', description: 'Conteúdo principal com faixa inferior.', zones: [{ id: 'main', label: 'Tela principal', x: 0, y: 0, width: 100, height: 82 }, { id: 'footer', label: 'Rodapé', x: 0, y: 82, width: 100, height: 18 }] },
        { key: 'split', label: 'Duas áreas', description: 'Duas colunas lado a lado.', zones: [{ id: 'main', label: 'Esquerda', x: 0, y: 0, width: 50, height: 100 }, { id: 'secondary', label: 'Direita', x: 50, y: 0, width: 50, height: 100 }] },
        { key: 'main-side-footer', label: 'Principal + lateral + rodapé', description: 'Destaque amplo, lateral e rodapé.', zones: [{ id: 'main', label: 'Principal', x: 0, y: 0, width: 68, height: 84 }, { id: 'sidebar', label: 'Lateral', x: 68, y: 0, width: 32, height: 84 }, { id: 'footer', label: 'Rodapé', x: 0, y: 84, width: 100, height: 16 }] },
        { key: 'portrait-footer', label: 'Vertical + rodapé', description: 'Tela em pé (9:16) com rodapé.', orientation: 'portrait', aspectRatio: '9:16', zones: [{ id: 'main', label: 'Principal', x: 0, y: 0, width: 100, height: 78 }, { id: 'footer', label: 'Rodapé', x: 0, y: 78, width: 100, height: 22 }] }
      ];
      let orgField = '';
      if (state.user.role === 'SUPER_ADMIN') {
        const customers = (await requestCached('/api/admin/customers')).customers;
        const selectedOrg = state.organizationId || state.playlistOrganizationId || '';
        orgField = `<div class="field"><label>Empresa</label><select name="organizationId" required>${customers.map((customer) => { const value = `customer-${customer.id}`; return `<option value="${escapeHtml(value)}" ${selectedOrg === value ? 'selected' : ''}>${escapeHtml(customer.name)}</option>`; }).join('')}</select></div>`;
      }
      const starterGrid = starterLayouts.map((layout, index) => `<label class="playlist-starter-card" data-playlist-starter-card><input type="radio" name="starterLayout" value="${escapeHtml(layout.key)}" ${index === 0 ? 'checked' : ''}>${frameLayoutCanvasMarkup(layout)}<strong>${escapeHtml(layout.label)}</strong><small>${escapeHtml(layout.description)}</small></label>`).join('');
      const body = `<div class="playlist-new-grid"><div class="field"><label>Nome da playlist</label><input name="name" required maxlength="160" placeholder="Ex.: Recepção — Tela principal"></div><div class="field"><label>Descrição (opcional)</label><input name="description" maxlength="240" placeholder="Ex.: Campanhas e avisos da unidade centro"></div>${orgField}<div class="field"><label>Modo de reprodução</label><div class="playlist-mode-segmented" role="radiogroup" aria-label="Modo de reprodução"><label class="playlist-mode-option"><input type="radio" name="playbackMode" value="LOOP" checked><span>${icon('loop')}Sequencial (Loop)</span></label><label class="playlist-mode-option"><input type="radio" name="playbackMode" value="RANDOM"><span>${icon('shuffle')}Aleatório</span></label></div></div></div><section class="playlist-starter-section"><div class="playlist-starter-heading"><strong>Formato inicial da tela</strong><small>Você pode trocar ou personalizar depois no editor.</small></div><div class="playlist-starter-grid" data-playlist-starter-grid role="radiogroup" aria-label="Formato inicial da tela">${starterGrid}</div><label class="playlist-starter-footer-toggle" data-playlist-starter-footer-wrap hidden><input type="checkbox" name="starterFooterEnabled" checked><span><strong>Já ativar rodapé interativo</strong><small>Inicia com hora certa e cotações na faixa inferior (ajustável depois).</small></span></label></section>`;
      openModal('Nova playlist', body, 'Criar playlist', async (form) => {
        const orgId = state.user.role === 'SUPER_ADMIN' ? form.get('organizationId') : state.user.organizationId;
        const playlistName = String(form.get('name') || '').trim();
        const description = String(form.get('description') || '').trim();
        const playbackMode = form.get('playbackMode') === 'RANDOM' ? 'RANDOM' : 'LOOP';
        const starterKey = String(form.get('starterLayout') || 'fullscreen');
        const starterFooterEnabled = form.get('starterFooterEnabled') !== null;
        state.playlistOrganizationId = orgId;
        const result = await request(`${playlistBase(orgId)}/playlists`, { method: 'POST', body: JSON.stringify({ name: playlistName, description, playbackMode }) });
        if (starterKey !== 'fullscreen') {
          const starter = starterLayouts.find((item) => item.key === starterKey);
          if (starter) {
            const hasFooter = starter.zones.some((zone) => zone.id === 'footer');
            try {
              const frameRes = await request(`${playlistBase(orgId)}/techplay/modules/frame/resources`, {
                method: 'POST',
                body: JSON.stringify({
                  name: `${playlistName} · ${starter.label}`,
                  resourceType: 'layout',
                  config: {
                    layoutKey: starter.key,
                    layoutLabel: starter.label,
                    orientation: starter.orientation || 'landscape',
                    footer: {
                      enabled: hasFooter && starterFooterEnabled,
                      templateKey: 'market-ticker',
                      backgroundColor: '#0F172A',
                      textColor: '#FFFFFF',
                      accentColor: '#2B6FD6',
                      logoAssetId: null,
                      weatherResourceId: null,
                      timezone: 'America/Sao_Paulo',
                      widgets: ['clock', 'quotes'],
                      currencyPairs: ['USD/BRL', 'EUR/BRL']
                    }
                  }
                })
              });
              if (frameRes.resource?.id) {
                await request(`${playlistBase(orgId)}/techplay/modules/frame/resources/${encodeURIComponent(frameRes.resource.id)}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: result.playlist.id }) });
              }
            } catch (frameError) {
              toast(frameError.message || 'Playlist criada, mas não foi possível aplicar a diagramação inicial.', true);
            }
          }
        }
        state.view = 'playlists'; state.playlistId = result.playlist.id; state.playlistOrganizationId = orgId; state.lastPlaylistId = result.playlist.id; state.lastPlaylistOrganizationId = orgId; state.playlistSection = 'files'; state.playlistLibrarySource = 'files'; await renderView();
      }, 'btn-primary', 'playlist-new-modal');
      const newPlaylistModal = document.getElementById('activeModal');
      const syncStarterFooterToggle = () => {
        const selectedKey = newPlaylistModal?.querySelector('[name="starterLayout"]:checked')?.value || 'fullscreen';
        const starter = starterLayouts.find((item) => item.key === selectedKey);
        const wrap = newPlaylistModal?.querySelector('[data-playlist-starter-footer-wrap]');
        if (wrap) wrap.hidden = !(starter?.zones || []).some((zone) => zone.id === 'footer');
      };
      newPlaylistModal?.addEventListener('change', (event) => { if (event.target.matches('[name="starterLayout"]')) syncStarterFooterToggle(); });
      syncStarterFooterToggle();
    } else if (action === 'playlist-edit') { state.programmingExpanded = true; state.contentsExpanded = false; state.view = 'playlists'; state.playlistId = target.dataset.id; state.playlistOrganizationId = target.dataset.orgId || state.user.organizationId; state.lastPlaylistId = state.playlistId; state.lastPlaylistOrganizationId = state.playlistOrganizationId; state.playlistSection = 'files'; state.playlistLibrarySource = 'files'; await renderView();
     } else if (action === 'playlist-back') { state.playlistId = null; state.playlistOrganizationId = null; state.playlistSection = 'playlists'; state.playlistLibrarySource = 'files'; await renderView();
     } else if (action === 'playlist-save') { await savePlaylistEditor(); toast('Playlist salva.');
     } else if (action === 'playlist-grouping-new') { openPlaylistGroupingEditor();
     } else if (action === 'playlist-grouping-edit') { openPlaylistGroupingEditor(target.dataset.groupingId || '');
     } else if (action === 'playlist-grouping-add') { await addPlaylistGroupingToPlaylist(target.dataset.groupingId);
     } else if (action === 'playlist-grouping-copy') { const orgId = groupingManagementOrgId(); if (!orgId) return; const base = playlistBase(orgId); await request(`${base}/playlist-groupings/${encodeURIComponent(target.dataset.groupingId)}/duplicate`, { method: 'POST', body: JSON.stringify({}) }); const response = await request(`${base}/playlist-groupings`); state.playlistGroupings = response.groupings || []; await refreshGroupingManagement(); toast('Agrupamento copiado.');
     } else if (action === 'playlist-grouping-delete') { const orgId = groupingManagementOrgId(); if (!orgId) return; if (!confirm('Excluir este agrupamento? Ele também será removido dos blocos de playlist em que foi usado. Os arquivos continuam na biblioteca.')) return; const base = playlistBase(orgId); await request(`${base}/playlist-groupings/${encodeURIComponent(target.dataset.groupingId)}`, { method: 'DELETE' }); state.playlistGroupings = (state.playlistGroupings || []).filter((group) => group.id !== target.dataset.groupingId); await refreshGroupingManagement(); toast('Agrupamento excluído.');
     } else if (action === 'playlist-edit-item') { openPlaylistItemEditor(target);
     } else if (action === 'playlist-edit-folder') { openPlaylistFolderEditor(target);
     } else if (action === 'playlist-copy-folder') { const editor = document.querySelector('[data-playlist-editor]'); if (!editor || !target.dataset.instanceId) return; const folder = target.closest('[data-playlist-folder-item]'); if (folder?.dataset.playlistIsGrouping === '1') { await addPlaylistGroupingToPlaylist(String(target.dataset.sourceId || folder.dataset.sourceId).replace(/^LOCAL_GROUPING:/, ''), editor); } else { await request(`/api/org/google-drive/playlist-instances/${encodeURIComponent(target.dataset.instanceId)}/copy`, { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) }); await refreshPlaylistEditor(); toast('Cópia da pasta criada na playlist.'); }
     } else if (action === 'playlist-remove-folder') { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const folder = target.closest('[data-playlist-folder-item]'); if (!confirm(folder?.dataset.playlistIsGrouping === '1' ? 'Remover este agrupamento da playlist? Os arquivos continuam no agrupamento e na biblioteca.' : 'Remover esta pasta da playlist? Os arquivos continuam disponíveis no Google Drive.')) return; if (folder?.dataset.playlistIsGrouping === '1') { playlistFolderBlockNodes(folder).forEach((node) => node.remove()); renumberPlaylistItems(); markPlaylistDraftChanged(); } else { if (target.dataset.instanceId) await request(`/api/org/google-drive/playlist-instances/${encodeURIComponent(target.dataset.instanceId)}`, { method: 'DELETE', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) }); else await request(`/api/org/google-drive/public-sources/${encodeURIComponent(target.dataset.sourceId)}/detach-from-playlist`, { method: 'DELETE', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) }); toast('Pasta removida da playlist.'); await refreshPlaylistEditor(); }
     } else if (action === 'playlist-toggle-mode') { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const mode = target.dataset.mode === 'RANDOM' ? 'LOOP' : 'RANDOM'; const label = mode === 'RANDOM' ? 'Aleatório' : 'Loop'; editor.dataset.playlistMode = mode; target.dataset.mode = mode; target.setAttribute('aria-pressed', String(mode === 'RANDOM')); target.title = `Modo de reprodução: ${label}`; target.innerHTML = `${icon(mode === 'RANDOM' ? 'shuffle' : 'loop')}<span>${label}</span>`; if (mode === 'RANDOM') shufflePlaylistPreview(editor); else restorePlaylistPreview(editor); renumberPlaylistItems(); markPlaylistDraftChanged();
    } else if (action === 'playlist-toggle-progress-bar') { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const next = target.dataset.enabled !== '1'; editor.dataset.playlistProgressBar = next ? '1' : '0'; target.dataset.enabled = next ? '1' : '0'; target.classList.toggle('is-active', next); target.setAttribute('aria-pressed', String(next)); target.innerHTML = playlistProgressToggleContents(next); target.title = translateText(next ? 'Ocultar barra de carregamento nos itens' : 'Exibir barra de carregamento nos itens'); markPlaylistDraftChanged();
     } else if (action === 'playlist-move-item') { const item = target.closest('[data-playlist-item]'); const sibling = target.dataset.direction === 'up' ? item?.previousElementSibling : item?.nextElementSibling; if (item && sibling?.matches('[data-playlist-item]')) { item.parentElement.insertBefore(item, target.dataset.direction === 'up' ? sibling : sibling.nextSibling); renumberPlaylistItems(); markPlaylistDraftChanged(); }
       } else if (action === 'playlist-move-folder') { const folder = target.closest('[data-playlist-folder-item]'); const list = folder?.parentElement; const entries = list ? [...list.children].filter((entry) => entry.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item]')) : []; const index = folder ? entries.indexOf(folder) : -1; const sibling = index >= 0 ? entries[index + (target.dataset.direction === 'up' ? -1 : 1)] : null; if (folder && sibling) { movePlaylistFolderBlock(folder, sibling, target.dataset.direction === 'up', list); renumberPlaylistItems(); markPlaylistDraftChanged(); }
     } else if (action === 'playlist-copy-item') {
       const item = target.closest('[data-playlist-item]');
       const editor = document.querySelector('[data-playlist-editor]');
       if (!item || !editor) return;
       const base = playlistBase(editor.dataset.orgId);
       const sourceAssetId = item.dataset.mediaId;
       const duplicate = await request(`${base}/media/${encodeURIComponent(sourceAssetId)}/duplicate`, { method: 'POST', body: JSON.stringify({}) });
       const sourceSchedule = (() => { try { return JSON.parse(item.dataset.playlistSchedule || '{}'); } catch (_) { return {}; } })();
       const duration = Number(item.querySelector('[data-playlist-duration]')?.value || (item.dataset.mediaType === 'IMAGE' ? 10 : -1));
       const copyHtml = playlistItemMarkup({ ...duplicate.asset, id: '', media_asset_id: duplicate.asset.id, duration_seconds: duration, schedule: sourceSchedule });
       const wrapper = document.createElement('div');
       wrapper.innerHTML = copyHtml.trim();
       const copy = wrapper.firstElementChild;
       if (!copy) throw new Error('Não foi possível criar a cópia na playlist.');
       copy.dataset.playlistSchedule = JSON.stringify(sourceSchedule);
       copy.classList.remove('is-dragging');
       item.parentElement.insertBefore(copy, item.nextSibling);
       renumberPlaylistItems();
       await savePlaylistEditor();
       if (sourceSchedule.enabled) {
         const savedCopy = [...(document.querySelector('[data-playlist-editor]')?.querySelectorAll('[data-playlist-item]') || [])].find((row) => row.dataset.mediaId === duplicate.asset.id);
         const scheduleButton = savedCopy?.querySelector('[data-action="playlist-item-schedule"]');
         if (scheduleButton?.dataset.itemId) await request(`${base}/playlists/${encodeURIComponent(editor.dataset.playlistId)}/items/${encodeURIComponent(scheduleButton.dataset.itemId)}/schedule`, { method: 'PATCH', body: JSON.stringify(sourceSchedule) });
         await refreshPlaylistEditor();
       }
       toast('Cópia criada na biblioteca e na playlist.');
    } else if (action === 'playlist-duplicate') { const base = playlistBase(target.dataset.orgId || state.user.organizationId); await request(`${base}/playlists/${target.dataset.id}/duplicate`, { method: 'POST', body: JSON.stringify({}) }); toast('Playlist duplicada.'); state.playlistId = null; state.view = 'playlists'; state.playlistSection = 'playlists'; await renderView();
    } else if (action === 'playlist-delete') { if (!confirm(translateText('Excluir esta playlist? Os arquivos de mídia continuarão disponíveis para outras playlists.'))) return; const base = playlistBase(target.dataset.orgId || state.user.organizationId); await request(`${base}/playlists/${target.dataset.id}`, { method: 'DELETE' }); toast('Playlist excluída.'); state.playlistId = null; await renderView();
     } else if (action === 'playlist-preview-asset') { if (target.dataset.mediaType === 'IMAGE') void preloadDriveImage(target.dataset.mediaUrl, 'high'); previewPlaylistMedia(target.dataset.mediaUrl, target.dataset.mediaType, target.dataset.mediaName, target.dataset.mediaThumbnail);
    } else if (action === 'news-preview') { const url = target.dataset.newsPreviewUrl; if (url) previewPlaylistMedia(url, 'IMAGE', target.dataset.newsPreviewName || 'Pré-visualização da notícia', url, { zoomable: true });
    } else if (action === 'playlist-duration-custom') {
      const wrap = target.closest('.playlist-duration-video');
      const input = wrap?.querySelector('[data-playlist-duration]');
      if (!wrap || !input) return;
      wrap.classList.remove('is-natural');
      if (input.value === '-1') input.value = '15';
      input.focus();
      input.select();
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (action === 'playlist-duration-natural') {
      const wrap = target.closest('.playlist-duration-video');
      const input = wrap?.querySelector('[data-playlist-duration]');
      if (!wrap || !input) return;
      wrap.classList.add('is-natural');
      input.value = '-1';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (action === 'playlist-quick-add') {
      const row = target.closest('[data-playlist-library-asset]');
      const editor = row?.closest('[data-playlist-editor]');
      if (!row || !editor) return;
      const activeList = [...editor.querySelectorAll('[data-playlist-items]')].find((el) => !el.closest('[hidden]')) || editor.querySelector('[data-playlist-items]');
      const count = insertPlaylistAssetsAt([{ id: row.dataset.assetId, media_asset_id: row.dataset.assetId, media_type: row.dataset.assetType, original_filename: row.dataset.assetName, url: row.dataset.assetUrl, mime_type: row.dataset.assetMime, size_bytes: Number(row.dataset.assetSize || 0), width: Number(row.dataset.assetWidth || 0), height: Number(row.dataset.assetHeight || 0) }], null, false, activeList);
      if (count) {
        const zoneId = activeList?.dataset.zoneId || '';
        const navCount = zoneId ? editor.querySelector(`[data-action="playlist-region-select"][data-zone-id="${CSS.escape(zoneId)}"] [data-playlist-region-nav-count]`) : null;
        if (navCount && activeList) {
          const totalInZone = activeList.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]').length;
          navCount.textContent = `${totalInZone} ${totalInZone === 1 ? 'item' : 'itens'}`;
        }
        target.classList.add('is-added');
        target.innerHTML = icon('check');
        window.setTimeout(() => { if (document.body.contains(target)) { target.classList.remove('is-added'); target.innerHTML = icon('plus'); } }, 1200);
        markPlaylistDraftChanged();
      }
    } else if (action === 'playlist-remove-item') { target.closest('[data-playlist-item]')?.remove(); renumberPlaylistItems(); markPlaylistDraftChanged(); if (!document.querySelector('[data-playlist-item]')) document.querySelector('[data-playlist-items]')?.insertAdjacentHTML('beforeend', '<div class="empty playlist-items-empty">Adicione imagens ou vídeos à playlist.</div>');
    } else if (action === 'terminal-capture') {
      const at = target.dataset.captureAt || '';
      const name = target.dataset.terminalName || 'Tela';
      const fallback = at ? '<img class="terminal-live-fallback" alt="" src="' +
        escapeHtml(terminalCaptureUrl(target.dataset.terminalId, at)) + '">' :
        '<div class="terminal-preview-empty">' + icon('terminals') + '</div>';
      const off = target.dataset.screenOff === '1';
      const caption = at
        ? `<p class="muted-copy" style="margin:10px 0 0;font-size:12px;">${escapeHtml(translateText('Última captura'))}: ${escapeHtml(date(at))} · ${escapeHtml(translateText('Atualizada automaticamente a cada 5 min'))}</p>`
        : `<p class="muted-copy" style="margin:10px 0 0;font-size:12px;">${escapeHtml(translateText('Aguardando primeira captura do aparelho (a cada 5 min).'))}</p>`;
      const content = '<div class="terminal-live-dialog" data-terminal-id="' + escapeHtml(target.dataset.terminalId) + '" data-screen-off="' + (off ? '1' : '0') + '" data-screen-unknown="' + (target.dataset.screenUnknown || '0') + '">' + fallback +
        '<span class="terminal-screen-off">' + escapeHtml(translateText('Monitor desligado')) + '</span>' +
        '<span class="terminal-monitor-unknown">' + escapeHtml(translateText('Estado do monitor indisponível')) + '</span></div>' + caption;
      infoModal(name + ' · ' + translateText('Captura da tela'), content);
    } else if (action === 'terminal-preview') {
      const url = target.dataset.url || '';
      const mediaType = target.dataset.mediaType || 'IMAGE';
      const terminalName = target.dataset.terminalName || 'Tela';
      const playlistName = target.dataset.playlistName || '';
      const playlistId = target.dataset.playlistId || '';
      const orgId = target.dataset.orgId || state.user?.organizationId || '';
      const mediaName = target.dataset.name || 'Conteúdo atual';
      const title = [terminalName, playlistName || mediaName].filter(Boolean).join(' · ');
      if (playlistId && typeof openTvPreviewModalData === 'function') {
        try {
          const base = state.user?.role === 'SUPER_ADMIN' && orgId ? `/api/organizations/${encodeURIComponent(orgId)}` : '/api/org';
          const { playlist } = await request(`${base}/playlists/${encodeURIComponent(playlistId)}`);
          const frameConfig = playlist?.frame?.config || {};
          const configuredZones = Array.isArray(frameConfig.zones) && frameConfig.zones.length
            ? frameConfig.zones
            : [{ id: 'main', label: 'Tela inteira', x: 0, y: 0, width: 100, height: 100 }];
          const defaultZoneId = configuredZones.find((z) => z.id !== 'footer')?.id || 'main';
          const entries = (playlist?.items || []).map((item) => {
            const mType = String(item.media_type || 'IMAGE').toUpperCase();
            const fileUrl = item.media_asset_id ? tabUrl(`${base}/media/${encodeURIComponent(item.media_asset_id)}/file`) : '';
            const rawDur = item.duration_seconds;
            const duration = rawDur === null || rawDur === undefined || rawDur === '' ? (mType === 'VIDEO' ? -1 : 10) : Number(rawDur);
            return {
              url: fileUrl,
              mediaType: mType,
              duration,
              name: item.original_filename || 'Mídia',
              zoneId: item.zone_id || defaultZoneId,
              thumb: fileUrl,
              showProgressBar: item.show_progress_bar,
              youtubeShowcase: item.youtube_showcase || null
            };
          });
          openTvPreviewModalData({
            title: [terminalName, playlist?.name || playlistName || mediaName].filter(Boolean).join(' · '),
            frameConfig,
            showProgressBar: playlist?.show_progress_bar,
            frameId: playlist?.frame?.resource_id || playlist?.frame?.id || '',
            entries,
            zoneFits: playlist?.zone_fit || {},
            zonePositions: playlist?.zone_positions || {},
            orgId,
            playlistId,
            mediaBase: base,
            cleanStage: true
          });
          return;
        } catch (err) {
          console.warn('terminal-preview tv modal fallback:', err);
        }
      }
      if (!url) return;
      previewPlaylistMedia(url, mediaType, title, url, { zoomable: mediaType === 'IMAGE' });
    } else if (action === 'terminal-edit-playlist') {
      if (!target.dataset.playlistId) return;
      state.programmingExpanded = true;
      state.contentsExpanded = false;
      state.view = 'playlists';
      state.playlistId = target.dataset.playlistId;
      state.playlistOrganizationId = target.dataset.orgId || state.user.organizationId;
      state.lastPlaylistId = state.playlistId;
      state.lastPlaylistOrganizationId = state.playlistOrganizationId;
      state.playlistSection = 'files';
      state.playlistLibrarySource = 'files';
      await renderView();
    } else if (action === 'terminal-playlist') {
      let orgId = target.dataset.orgId || state.user.organizationId;
      if (state.user.role === 'SUPER_ADMIN' && !orgId) {
        const detail = await request(`/api/admin/terminals/${encodeURIComponent(target.dataset.id)}`);
        orgId = detail.terminal?.organization_id || '';
      }
      if (!orgId) throw new Error('Não foi possível identificar a empresa da tela.');
      const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}` : '/api/org';
      const playlistEndpoint = state.user.role === 'SUPER_ADMIN'
        ? `/api/admin/playlists?organizationId=${encodeURIComponent(orgId)}`
        : `${base}/playlists`;
      const available = (await request(playlistEndpoint)).playlists;
      const currentId = target.dataset.playlistId || '';
      const currentName = available.find((playlist) => playlist.id === currentId)?.name || 'Nenhuma playlist';
      openModal('Selecionar playlist', `<p class="muted-copy">Terminal: ${escapeHtml(target.closest('tr')?.querySelector('td strong')?.textContent || '')}</p><div class="field"><label>Playlist atual</label><strong class="modal-current-value">${escapeHtml(currentName)}</strong></div><div class="field"><label>Nova playlist</label><select name="playlistId"><option value="">Nenhuma playlist</option>${available.map((playlist) => `<option value="${escapeHtml(playlist.id)}" ${playlist.id === currentId ? 'selected' : ''}>${escapeHtml(playlist.name)}</option>`).join('')}</select></div>`, 'Aplicar', async (form) => { await request(`${base}/terminals/${target.dataset.id}/playlist`, { method: 'PUT', body: JSON.stringify({ playlistId: form.get('playlistId') || null }) }); invalidateDashboardMap(); });
    } else if (action === 'terminal-location') { const endpoint = state.user.role === 'SUPER_ADMIN' ? `/api/admin/terminals/${target.dataset.id}` : `/api/studio/terminals/${target.dataset.id}`; const detail = await request(endpoint); const terminal = detail.terminal || {}; openModal('Definir localização', `<p class="muted-copy">Clique no mapa para marcar o ponto real da tela ou ajuste as coordenadas abaixo.</p><div class="field"><label>Nome/local</label><input name="locationLabel" value="${escapeHtml(terminal.location_label || '')}" placeholder="Recepção Matriz"></div><div class="split-grid"><div class="field"><label>Latitude</label><input name="latitude" type="number" step="0.000001" inputmode="decimal" min="-90" max="90" value="${escapeHtml(terminal.latitude ?? '')}" required></div><div class="field"><label>Longitude</label><input name="longitude" type="number" step="0.000001" inputmode="decimal" min="-180" max="180" value="${escapeHtml(terminal.longitude ?? '')}" required></div></div>`, 'Salvar localização', async (form) => { const orgId = target.dataset.orgId || state.user.organizationId; const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}` : '/api/org'; await request(`${base}/terminals/${target.dataset.id}/location`, { method: 'PUT', body: JSON.stringify({ locationLabel: form.get('locationLabel'), latitude: form.get('latitude'), longitude: form.get('longitude') }) }); invalidateDashboardMap(); }); }
  } catch (error) { toast(error.message, true); }
});
document.getElementById('content').addEventListener('change', async (event) => { const input = event.target.closest('[data-media-library-upload]'); if (!input || !input.files?.length) return; const orgId = input.dataset.orgId || playlistTargetOrg(); try { if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) throw new Error('Selecione uma empresa antes de enviar arquivos.'); await uploadPlaylistFiles(input.files, orgId, state.mediaFolderId); toast('Arquivos enviados para a biblioteca.'); } catch (error) { toast(error.message, true); } finally { input.value = ''; } });
document.getElementById('content').addEventListener('change', async (event) => {
  const inlineSelect = event.target.closest('[data-terminal-inline-playlist]');
  if (inlineSelect) {
    const terminalId = inlineSelect.dataset.id;
    const orgId = inlineSelect.dataset.orgId || state.user?.organizationId || '';
    const base = state.user?.role === 'SUPER_ADMIN' && orgId ? `/api/organizations/${encodeURIComponent(orgId)}` : '/api/org';
    const playlistId = inlineSelect.value || null;
    inlineSelect.disabled = true;
    const trigger = inlineSelect.parentElement.querySelector('.terminal-playlist-trigger');
    trigger.disabled = true;
    try {
      await request(`${base}/terminals/${encodeURIComponent(terminalId)}/playlist`, { method: 'PUT', body: JSON.stringify({ playlistId }) });
      const row = inlineSelect.closest('tr');
      const selectBtn = row?.querySelector('[data-action="terminal-playlist"]');
      if (selectBtn) selectBtn.dataset.playlistId = playlistId || '';
      const editBtn = row?.querySelector('[data-action="terminal-edit-playlist"]');
      if (editBtn) {
        editBtn.dataset.playlistId = playlistId || '';
        editBtn.disabled = !playlistId;
        editBtn.title = playlistId ? 'Editar playlist' : 'Nenhuma playlist vinculada';
      }
      invalidateDashboardMap();
      clearPreloadedRequestCache();
      toast('Playlist da tela atualizada.');
    } catch (error) {
      inlineSelect.value = inlineSelect.dataset.previousValue || '';
      syncTerminalPlaylistLabel(inlineSelect);
      toast(error.message || 'Não foi possível atualizar a playlist da tela.', true);
    } finally {
      inlineSelect.disabled = false;
      trigger.disabled = false;
    }
    return;
  }
  const organizationSelect = event.target.closest('[data-media-organization]'); if (!organizationSelect) return; state.playlistOrganizationId = organizationSelect.value; state.mediaFolderId = ''; await renderView(); });
function mediaOrganizationBase(orgId) { return state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}` : '/api/org'; }
async function moveMediaAssetToFolder(assetId, folderId, orgId) {
  const base = mediaOrganizationBase(orgId || playlistTargetOrg());
  const key = String(assetId);
  const from = mediaAssetFolders.get(key) || '';
  const to = String(folderId || '');
  const known = mediaAssetFolders.has(key);
  pendingMediaFolderMoves++;
  mediaFolderCountRevision++;
  if (known && from !== to) {
    mediaAssetFolders.set(key, to);
    changeMediaFolderCount(from, -1);
    changeMediaFolderCount(to, 1);
  }
  try {
    await request(`${base}/media/${encodeURIComponent(assetId)}/folder`, { method: 'PATCH', body: JSON.stringify({ folderId: folderId || null }) });
  } catch (error) {
    if (known && from !== to) {
      mediaAssetFolders.set(key, from);
      changeMediaFolderCount(to, -1);
      changeMediaFolderCount(from, 1);
    }
    throw error;
  } finally {
    pendingMediaFolderMoves--;
    mediaFolderCountRevision++;
    clearPreloadedRequestCache();
  }
}
document.getElementById('content').addEventListener('change', async (event) => {
  const input = event.target.closest('[data-playlist-upload]');
  if (!input?.files?.length) return;
  const editor = input.closest('[data-playlist-editor]');
  try {
    const assets = await uploadPlaylistFiles(input.files, editor.dataset.orgId, '', { refresh: false });
    const added = await associateMediaAssetsWithPlaylist(assets, editor);
    toast(added === 1 ? '1 arquivo enviado para a playlist.' : added + ' arquivos enviados para a playlist.');
  } catch (error) { toast(error.message, true); }
  input.value = '';
});
async function associateMediaAssetsWithPlaylist(assets, editor) { const base = playlistBase(editor.dataset.orgId); let added = 0; for (const asset of assets || []) { try { await request(`${base}/media/${encodeURIComponent(asset.id)}/add-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId, durationSeconds: asset.media_type === 'IMAGE' ? 10 : -1 }) }); added += 1; } catch (error) { if (error.code !== 'MEDIA_ALREADY_IN_PLAYLIST') throw error; } } await refreshPlaylistEditor(); return added; }
function isExternalFileDrag(dataTransfer) { const types = [...(dataTransfer?.types || [])]; return types.includes('Files') && !types.some((type) => type.startsWith('application/x-tecplay-')); }
document.getElementById('content').addEventListener('dragover', (event) => {
  const folder = event.target.closest('[data-media-folder-drop]');
  const library = event.target.closest('[data-media-library-dropzone]');
  const externalFiles = isExternalFileDrag(event.dataTransfer);
  if (folder) { event.preventDefault(); event.dataTransfer.dropEffect = externalFiles ? 'copy' : 'move'; folder.classList.add('is-drag-over'); }
  if (library && !folder) {
    event.preventDefault();
    event.dataTransfer.dropEffect = externalFiles ? 'copy' : 'move';
    library.classList.toggle('is-drag-over', externalFiles);
    library.classList.toggle('is-media-drop-over', !externalFiles);
  }
  const zone = event.target.closest('[data-playlist-dropzone]');
  if (zone) { event.preventDefault(); const draggedItem = document.querySelector('[data-playlist-item].is-dragging, [data-playlist-folder-item].is-dragging'); event.dataTransfer.dropEffect = draggedItem ? 'move' : 'copy'; updatePlaylistDropIndicator(event); }
  const item = event.target.closest('[data-playlist-item]'); if (item) event.preventDefault();
});
document.getElementById('content').addEventListener('dragleave', (event) => { event.target.closest('[data-media-folder-drop]')?.classList.remove('is-drag-over'); event.target.closest('[data-media-library-dropzone]')?.classList.remove('is-drag-over', 'is-media-drop-over'); if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget)) clearPlaylistDropIndicator(); });
document.getElementById('content').addEventListener('drop', async (event) => { const folder = event.target.closest('[data-media-folder-drop]'); if (folder) { event.preventDefault(); folder.classList.remove('is-drag-over'); const files = event.dataTransfer?.files; try { if (files?.length) { const orgId = folder.dataset.folderOrgId || playlistTargetOrg(); if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) throw new Error('Selecione uma empresa para enviar o arquivo.'); await uploadPlaylistFiles(files, orgId, folder.dataset.folderId || ''); } else { const raw = event.dataTransfer?.getData('application/x-tecplay-library-asset') || event.dataTransfer?.getData('text/plain'); if (raw) { const payload = JSON.parse(raw); const assetId = payload.assetId || payload.media_asset_id; if (!assetId) throw new Error('Não foi possível identificar o arquivo arrastado.'); const folderOrg = folder.dataset.folderOrgId || payload.orgId || playlistTargetOrg(); if (payload.orgId && folderOrg && payload.orgId !== folderOrg) throw new Error('O arquivo e a pasta precisam pertencer à mesma empresa.'); await moveMediaAssetToFolder(assetId, folder.dataset.folderId || '', folderOrg); await renderView(); } } } catch (error) { toast(error.message, true); } return; } const zone = event.target.closest('[data-playlist-dropzone]'); const draggedItem = document.querySelector('[data-playlist-item].is-dragging'); if (zone && draggedItem) { event.preventDefault(); const item = event.target.closest('[data-playlist-item]'); if (item && item !== draggedItem) item.parentElement.insertBefore(draggedItem, event.clientY < item.getBoundingClientRect().top + item.offsetHeight / 2 ? item : item.nextSibling); draggedItem.classList.remove('is-dragging'); zone.classList.remove('is-dragging'); clearPlaylistDropIndicator(); renumberPlaylistItems(); markPlaylistDraftChanged(); return; } if (zone) { event.preventDefault(); zone.classList.remove('is-dragging'); const editor = document.querySelector('[data-playlist-editor]'); const files = event.dataTransfer?.files; try { if (files?.length) { const assets = await uploadPlaylistFiles(files, editor.dataset.orgId, '', { refresh: false }); const added = await associateMediaAssetsWithPlaylist(assets, editor); toast(`${added} arquivo${added === 1 ? '' : 's'} adicionado${added === 1 ? '' : 's'} automaticamente à playlist.`); } else { const raw = event.dataTransfer?.getData('application/x-tecplay-media') || event.dataTransfer?.getData('text/plain'); if (raw) { const payload = JSON.parse(raw); const added = await associateMediaAssetsWithPlaylist([{ id: payload.media_asset_id, media_type: payload.media_type }], editor); toast(added ? 'Arquivo associado automaticamente à playlist.' : 'O arquivo já estava na playlist.'); } } } catch (error) { toast(error.message, true); } return; } const library = event.target.closest('[data-media-library-dropzone]'); if (library) { event.preventDefault(); library.classList.remove('is-drag-over'); const files = event.dataTransfer?.files; if (!files?.length) return; try { const orgId = playlistTargetOrg(); if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) throw new Error('Selecione uma empresa antes de enviar arquivos.'); await uploadPlaylistFiles(files, orgId, state.mediaFolderId); toast('Arquivos enviados para a biblioteca.'); } catch (error) { toast(error.message, true); } } });
document.getElementById('content').addEventListener('dragstart', (event) => { const mediaAsset = event.target.closest('[data-media-library-asset]'); if (mediaAsset) { const payload = { media_asset_id: mediaAsset.dataset.assetId, media_type: mediaAsset.dataset.assetType, original_filename: mediaAsset.dataset.assetName, mime_type: mediaAsset.dataset.assetMime, size_bytes: Number(mediaAsset.dataset.assetSize || 0), width: Number(mediaAsset.dataset.assetWidth || 0) || null, height: Number(mediaAsset.dataset.assetHeight || 0) || null, duration_seconds: mediaAsset.dataset.assetType === 'IMAGE' ? 10 : -1 }; event.dataTransfer.setData('application/x-tecplay-library-asset', JSON.stringify({ assetId: mediaAsset.dataset.assetId, orgId: mediaAsset.dataset.assetOrgId || '', ...payload })); event.dataTransfer.setData('application/x-tecplay-media', JSON.stringify(payload)); event.dataTransfer.setData('text/plain', JSON.stringify(payload)); event.dataTransfer.effectAllowed = 'copyMove'; mediaAsset.classList.add('is-dragging'); return; } const libraryAsset = event.target.closest('[data-playlist-library-asset]'); if (libraryAsset) { const payload = { media_asset_id: libraryAsset.dataset.assetId, media_type: libraryAsset.dataset.assetType, original_filename: libraryAsset.dataset.assetName, mime_type: libraryAsset.dataset.assetMime, size_bytes: Number(libraryAsset.dataset.assetSize || 0), width: Number(libraryAsset.dataset.assetWidth || 0) || null, height: Number(libraryAsset.dataset.assetHeight || 0) || null, duration_seconds: libraryAsset.dataset.assetType === 'IMAGE' ? 10 : -1, url: libraryAsset.dataset.assetUrl }; event.dataTransfer.setData('application/x-tecplay-media', JSON.stringify(payload)); event.dataTransfer.setData('text/plain', JSON.stringify(payload)); event.dataTransfer.effectAllowed = 'copy'; libraryAsset.classList.add('is-dragging'); return; } const item = event.target.closest('[data-playlist-item]'); if (item) { item.classList.add('is-dragging'); event.dataTransfer.effectAllowed = 'move'; } });
document.getElementById('content').addEventListener('dragend', (event) => { event.target.closest('[data-playlist-item]')?.classList.remove('is-dragging'); event.target.closest('[data-playlist-library-asset]')?.classList.remove('is-dragging'); event.target.closest('[data-media-library-asset]')?.classList.remove('is-dragging'); clearMediaDropIndicators(); });

async function initLocationPickerMap() {
  const body = document.querySelector('#activeModal .modal-body');
  const mapRoot = body?.querySelector('[data-location-picker-map]');
  if (!body || !mapRoot || mapRoot.dataset.ready === 'true') return;
  const latitudeInput = body.querySelector('[name="latitude"]');
  const longitudeInput = body.querySelector('[name="longitude"]');
  if (!latitudeInput || !longitudeInput) return;
  mapRoot.dataset.ready = 'true';
  const currentLatitude = Number(latitudeInput.value);
  const currentLongitude = Number(longitudeInput.value);
  const hasLocation = latitudeInput.value.trim() !== '' && longitudeInput.value.trim() !== '' && Number.isFinite(currentLatitude) && Number.isFinite(currentLongitude)
    && currentLatitude >= -90 && currentLatitude <= 90
    && currentLongitude >= -180 && currentLongitude <= 180;
  const defaultCenter = [-54.5, -14.2];
  const validLngLat = (lngLat) => Number.isFinite(Number(lngLat?.lng)) && Number.isFinite(Number(lngLat?.lat))
    && Number(lngLat.lat) >= -90 && Number(lngLat.lat) <= 90
    && Number(lngLat.lng) >= -180 && Number(lngLat.lng) <= 180;
  const setInputs = (lngLat) => {
    longitudeInput.value = Number(lngLat.lng).toFixed(6);
    latitudeInput.value = Number(lngLat.lat).toFixed(6);
  };
  const tools = document.createElement('div');
  tools.className = 'location-picker-tools';
  tools.innerHTML = `<button type="button" class="btn btn-secondary btn-sm" data-picker-layer>${escapeHtml(translateText('Imagem de satélite'))}</button>
    <a class="btn btn-secondary btn-sm" data-picker-google target="_blank" rel="noopener noreferrer">${escapeHtml(translateText('Abrir no Google Maps'))}</a>
    <p class="muted-copy" data-picker-address aria-live="polite"></p>
    <button type="button" class="btn btn-ghost btn-sm" data-picker-use-address hidden>${escapeHtml(translateText('Usar endereço'))}</button>`;
  mapRoot.after(tools);
  const address = tools.querySelector('[data-picker-address]');
  const useAddress = tools.querySelector('[data-picker-use-address]');
  const labelInput = body.querySelector('[name="locationLabel"]');
  let lookupTimer, lookupVersion = 0, selectedAddress = '';
  const updateAddress = (lngLat) => {
    const version = ++lookupVersion;
    clearTimeout(lookupTimer);
    selectedAddress = '';
    useAddress.hidden = true;
    address.textContent = '';
    tools.querySelector('[data-picker-google]').href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(lngLat.lat + ',' + lngLat.lng);
    lookupTimer = setTimeout(async () => {
      try {
        const query = new URLSearchParams({ latitude: String(lngLat.lat), longitude: String(lngLat.lng), detail: '1' });
        const result = await request(techPlayModulePath('weather', '/reverse-geocode?' + query.toString()));
        if (version !== lookupVersion || !tools.isConnected) return;
        const location = result.location || {};
        selectedAddress = location.addressLabel || [location.neighborhood, location.city, location.state].filter(Boolean).join(', ');
        address.textContent = selectedAddress;
        useAddress.hidden = !selectedAddress || !labelInput;
      } catch (_) {
        if (version === lookupVersion) address.textContent = translateText('Endereço não disponível para este ponto.');
      }
    }, 700);
  };
  useAddress.addEventListener('click', () => { if (labelInput && selectedAddress) labelInput.value = selectedAddress.slice(0, 180); });
  try { await ensureDashboardMapLibrary(); } catch (_) {}
  if (!mapRoot.isConnected) return;
  if (!window.maplibregl) {
    mapRoot.innerHTML = '<div class="map-picker-fallback">Mapa interativo indisponível no momento. Informe latitude e longitude manualmente.</div>';
    return;
  }
  try {
    const map = new window.maplibregl.Map({
      container: mapRoot,
      style: dashboardMapStyleUrl(),
      center: hasLocation ? [currentLongitude, currentLatitude] : defaultCenter,
      zoom: hasLocation ? 17 : 3.15,
      minZoom: 2,
      maxZoom: 20,
      attributionControl: true
    });
    map.addControl(new window.maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    if (window.maplibregl.FullscreenControl) map.addControl(new window.maplibregl.FullscreenControl(), 'top-right');
    let marker = null;
    const setMarker = (lngLat, { center = false } = {}) => {
      if (!validLngLat(lngLat)) return false;
      const normalized = { lng: Number(lngLat.lng), lat: Number(lngLat.lat) };
      marker?.remove();
      marker = new window.maplibregl.Marker({ color: '#e31b23', draggable: true }).setLngLat(normalized).addTo(map);
      marker.on('dragend', () => {
        const point = marker.getLngLat();
        setInputs(point);
        updateAddress(point);
      });
      setInputs(normalized);
      updateAddress(normalized);
      if (center) map.easeTo({ center: [normalized.lng, normalized.lat], zoom: Math.max(map.getZoom(), 16), duration: 250 });
      return true;
    };
    if (hasLocation) setMarker({ lng: currentLongitude, lat: currentLatitude });
    const syncMarkerFromInputs = () => {
      if (!latitudeInput.value.trim() || !longitudeInput.value.trim()) { marker?.remove(); marker = null; return; }
      const latitude = Number(latitudeInput.value);
      const longitude = Number(longitudeInput.value);
      if (validLngLat({ lat: latitude, lng: longitude })) setMarker({ lat: latitude, lng: longitude }, { center: true });
    };
    latitudeInput.addEventListener('change', syncMarkerFromInputs);
    longitudeInput.addEventListener('change', syncMarkerFromInputs);
    map.on('click', (event) => setMarker(event.lngLat));
    const satelliteStyle = {
      version: 8,
      sources: { imagery: { type: 'raster', tileSize: 256, tiles: ['https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], attribution: 'Imagery © Esri and contributors' } },
      layers: [{ id: 'imagery', type: 'raster', source: 'imagery' }]
    };
    let satellite = false;
    const layer = tools.querySelector('[data-picker-layer]');
    layer.addEventListener('click', () => {
      satellite = !satellite;
      map.setStyle(satellite ? satelliteStyle : dashboardMapStyleUrl());
      layer.textContent = translateText(satellite ? 'Mapa' : 'Imagem de satélite');
    });
    map.once('load', () => map.resize());
    window.requestAnimationFrame(() => map.resize());
    const observer = new MutationObserver(() => {
      if (!mapRoot.isConnected) { observer.disconnect(); clearTimeout(lookupTimer); ++lookupVersion; map.remove(); }
    });
    observer.observe(document.getElementById('modalRoot'), { childList: true, subtree: true });
  } catch (error) {
    mapRoot.innerHTML = '<div class="map-picker-fallback">Não foi possível carregar o mapa. Informe latitude e longitude manualmente.</div>';
  }
}

uiOnModalRender(() => {
  const body = document.querySelector('#activeModal .modal-body');
  if (!body || body.dataset.locationPickerSkip === 'true' || body.dataset.locationPickerReady === 'true') return;
  const latitudeInput = body.querySelector('[name="latitude"]');
  const longitudeInput = body.querySelector('[name="longitude"]');
  if (!latitudeInput || !longitudeInput) return;
  body.dataset.locationPickerReady = 'true';
  const hint = body.querySelector('p.muted-copy');
  if (hint) hint.textContent = translateText('Arraste o pino, clique no mapa ou informe as coordenadas. Ao salvar, a posição manual será mantida.');
  const firstField = body.querySelector('.field');
  firstField?.insertAdjacentHTML('beforebegin', '<div class="location-picker-map" data-location-picker-map aria-label="Mapa para selecionar a localização da tela"></div>');
  window.requestAnimationFrame(initLocationPickerMap);
});

const loadReportsWithResultPanels = loadReports;
loadReports = async function loadReportsCompact() {
  const html = await loadReportsWithResultPanels();
  const root = document.createElement('div');
  root.innerHTML = html;
  const formatSelect = root.querySelector('[data-report-format]');
  if (formatSelect) formatSelect.innerHTML = `<option value="pdf" ${state.reportExportFormat === 'pdf' ? 'selected' : ''}>PDF</option><option value="csv" ${state.reportExportFormat === 'csv' ? 'selected' : ''}>CSV</option>`;
  const generateButton = root.querySelector('[data-action="reports-generate"]');
  const exportButton = root.querySelector('[data-action="reports-export"]');
  if (generateButton && exportButton) {
    const actionGroup = document.createElement('div');
    actionGroup.className = 'report-action-buttons';
    generateButton.parentNode.insertBefore(actionGroup, generateButton);
    actionGroup.append(generateButton, exportButton);
  }
  // "Aplicar filtros" só atualiza a tela; quem gera o arquivo é "Exportar" (PDF ou CSV).
  return root.innerHTML;
};

function readDataTransferJson(dataTransfer, types) {
  for (const type of types) {
    try {
      const raw = dataTransfer?.getData(type);
      if (raw) return JSON.parse(raw);
    } catch (_) { /* outro formato pode estar disponível */ }
  }
  return null;
}
function clearPlaylistDropIndicator() { document.querySelector('[data-playlist-drop-indicator]')?.remove(); }
function playlistVisibleEntryNodes(list) { return [...(list?.children || [])].filter((node) => node.matches?.('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')); }
function playlistDropTargetForEvent(event, list, excludedNodes = []) {
  const excluded = new Set(excludedNodes);
  const direct = event.target.closest?.(playlistFolderEntrySelector());
  if (direct?.parentElement === list && !excluded.has(direct)) return direct;
  return playlistVisibleEntryNodes(list).find((node) => !excluded.has(node) && event.clientY < node.getBoundingClientRect().top + node.getBoundingClientRect().height / 2) || null;
}
function playlistDropInsertAt(event, list, excludedSourceId = '') {
  const entries = playlistVisibleEntryNodes(list).filter((node) => !excludedSourceId || node.dataset.sourceId !== excludedSourceId);
  const targetIndex = entries.findIndex((node) => event.clientY < node.getBoundingClientRect().top + node.getBoundingClientRect().height / 2);
  return targetIndex === -1 ? entries.length : targetIndex;
}
function positionPlaylistDropIndicator(list, targetItem, before) {
  if (!list) return;
  let indicator = document.querySelector('[data-playlist-drop-indicator]');
  if (!indicator) {
    indicator = document.createElement('div');
    indicator.dataset.playlistDropIndicator = '';
    indicator.className = 'playlist-drop-indicator';
    indicator.setAttribute('aria-hidden', 'true');
  }
  if (indicator.parentElement !== list) list.appendChild(indicator);
  const targetBlock = playlistEntryBlockNodes(targetItem);
  let anchor = targetBlock.length ? targetBlock[before ? 0 : targetBlock.length - 1] : null;
  let effectiveBefore = before;
  if (!anchor) {
    const visibleEntries = playlistVisibleEntryNodes(list);
    if (visibleEntries.length) {
      anchor = visibleEntries[visibleEntries.length - 1];
      effectiveBefore = false;
    }
  }
  const listRect = list.getBoundingClientRect();
  const anchorRect = anchor?.getBoundingClientRect();
  const rawTop = anchorRect
    ? (effectiveBefore ? anchorRect.top - 5 : anchorRect.bottom + 3) - listRect.top + list.scrollTop
    : 14;
  const maxTop = Math.max(8, list.scrollHeight - 10);
  indicator.style.top = `${Math.max(8, Math.min(maxTop, Math.round(rawTop)))}px`;
}
function updatePlaylistDropIndicator(event) {
  const zone = event.target.closest?.('[data-playlist-dropzone]');
  if (!zone) return;
  const list = zone.querySelector('[data-playlist-items]') || zone;
  const draggedItem = document.querySelector('[data-playlist-item].is-dragging');
  if (draggedItem || document.querySelector('[data-playlist-folder-item].is-dragging')) return;
  const draggedLibraryAsset = document.querySelector('[data-playlist-library-asset].is-dragging, [data-media-library-asset].is-dragging');
  const transferTypes = [...(event.dataTransfer?.types || [])];
      const isExternalMedia = transferTypes.includes('Files') || transferTypes.includes('application/x-tecplay-media') || transferTypes.includes('application/x-tecplay-library-asset') || transferTypes.includes('application/x-tecplay-google-drive') || transferTypes.includes('application/x-tecplay-google-drive-folder') || transferTypes.includes('application/x-tecplay-playlist-grouping');
  if (!draggedItem && !draggedLibraryAsset && !isExternalMedia) return;
  const targetItem = playlistDropTargetForEvent(event, list);
  if (draggedItem && targetItem === draggedItem) { clearPlaylistDropIndicator(); return; }
  const before = Boolean(targetItem && event.clientY < targetItem.getBoundingClientRect().top + targetItem.offsetHeight / 2);
  positionPlaylistDropIndicator(list, targetItem?.parentElement === list ? targetItem : null, before);
}
function clearMediaDropIndicators() { clearPlaylistDropIndicator(); document.querySelectorAll('[data-media-folder-drop].is-drag-over').forEach((node) => node.classList.remove('is-drag-over')); document.querySelectorAll('[data-media-library-dropzone].is-drag-over').forEach((node) => node.classList.remove('is-drag-over', 'is-media-drop-over')); document.querySelectorAll('.playlist-sequence-entry.is-drop-target').forEach((node) => node.classList.remove('is-drop-target')); }
async function handleMediaDrop(event) {
  const target = event.target;
  const folder = target.closest?.('[data-media-folder-drop]');
  const playlistZone = target.closest?.('[data-playlist-items]') || target.closest?.('[data-playlist-dropzone]');
  const library = target.closest?.('[data-media-library-dropzone]');
  if (!folder && !playlistZone && !library) return false;
  const dataTransfer = event.dataTransfer;
  const mediaPayload = readDataTransferJson(dataTransfer, ['application/x-tecplay-media']);
  const libraryPayload = readDataTransferJson(dataTransfer, ['application/x-tecplay-library-asset']);
  const payload = libraryPayload || mediaPayload;
  // Arrastar uma mídia do próprio sistema também traz a miniatura como arquivo: ignorar.
  const files = payload ? [] : [...(dataTransfer?.files || [])].filter((file) => file?.name);
  if (!files.length && !payload) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  clearMediaDropIndicators();
  try {
    if (folder) {
      const orgId = folder.dataset.folderOrgId || playlistTargetOrg();
      if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) throw new Error('Selecione uma empresa para enviar o arquivo.');
      if (files.length) { await uploadPlaylistFiles(files, orgId, folder.dataset.folderId || ''); return true; }
      const assetId = payload.assetId || payload.media_asset_id;
      if (!assetId) return true;
      if (payload.orgId && orgId && payload.orgId !== orgId) throw new Error('O arquivo e a pasta precisam pertencer à mesma empresa.');
      await moveMediaAssetToFolder(assetId, folder.dataset.folderId || '', orgId);
      await renderView();
      return true;
    }
    if (playlistZone) {
      const editor = document.querySelector('[data-playlist-editor]');
      if (!editor) return true;
      const targetItem = target.closest?.('[data-playlist-item]');
      const targetList = target.closest?.('[data-playlist-items]') || editor.querySelector('[data-playlist-region]:not([hidden]) [data-playlist-items]') || editor.querySelector('[data-playlist-items]');
      const insertBefore = Boolean(targetItem && event.clientY < targetItem.getBoundingClientRect().top + targetItem.offsetHeight / 2);
      let assets = [];
      if (files.length) {
        assets = await uploadPlaylistFiles(files, editor.dataset.orgId, '', { refresh: false });
      } else if (payload.media_asset_id) {
        assets = [payload];
      }
      const normalizedAssets = assets.map((asset) => ({ ...asset, media_asset_id: asset.media_asset_id || asset.id, url: asset.url || `${playlistBase(editor.dataset.orgId)}/media/${encodeURIComponent(asset.media_asset_id || asset.id)}/file` }));
      if (insertPlaylistAssetsAt(normalizedAssets, targetItem, insertBefore, targetList)) markPlaylistDraftChanged();
      return true;
    }
    if (library) {
      const orgId = playlistTargetOrg();
      if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) throw new Error('Selecione uma empresa antes de enviar arquivos.');
      if (files.length) { await uploadPlaylistFiles(files, orgId, state.mediaFolderId); return true; }
      const assetId = payload.assetId || payload.media_asset_id;
      if (!assetId) return true;
      if (payload.orgId && orgId && payload.orgId !== orgId) throw new Error('O arquivo e a pasta precisam pertencer à mesma empresa.');
      await moveMediaAssetToFolder(assetId, '', orgId);
      await renderView();
      return true;
    }
  } catch (error) { toast(error.message, true); }
  return true;
}
function playlistFolderBlockNodes(folder) {
  const nodes = folder ? [folder] : [];
  const instanceId = folder?.dataset.instanceId || '';
  const sourceId = folder?.dataset.sourceId || '';
  let sibling = folder?.nextElementSibling;
  while (sibling?.hasAttribute('data-playlist-hidden-drive-item')) {
    const siblingInstanceId = sibling.dataset.playlistFolderInstanceId || '';
    const sameInstance = instanceId ? siblingInstanceId === instanceId : !siblingInstanceId && sibling.dataset.playlistSourceId === sourceId;
    if (!sameInstance) break;
    nodes.push(sibling);
    sibling = sibling.nextElementSibling;
  }
  return nodes;
}
function playlistEntryBlockNodes(entry) {
  return entry?.matches?.('[data-playlist-folder-item]') ? playlistFolderBlockNodes(entry) : (entry ? [entry] : []);
}
function movePlaylistFolderBlock(folder, target, before = false, list = folder?.parentElement) {
  if (!folder || !list) return false;
  const block = playlistFolderBlockNodes(folder);
  const targetBlock = playlistEntryBlockNodes(target);
  if (!block.length || targetBlock.some((node) => block.includes(node))) return false;
  const reference = targetBlock.length ? (before ? targetBlock[0] : targetBlock[targetBlock.length - 1].nextSibling) : list.querySelector('.playlist-items-empty');
  block.forEach((node) => list.insertBefore(node, reference || null));
  return true;
}
function playlistFolderEntrySelector() {
  return '[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]';
}
const playlistLoopOrderSnapshots = new WeakMap();
function playlistPreviewBlocks(editor) {
  const list = editor?.querySelector('[data-playlist-items]');
  if (!list) return [];
  const blocks = [];
  [...list.children].forEach((node) => {
    if (node.matches('[data-playlist-folder-item]')) blocks.push(playlistFolderBlockNodes(node).filter((item) => item.parentElement === list));
    else if (node.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-module-resource]')) blocks.push([node]);
  });
  return blocks.filter((block) => block.length);
}
function applyPlaylistPreviewBlocks(list, blocks) {
  const empty = list?.querySelector('.playlist-items-empty');
  blocks.flat().forEach((node) => list.insertBefore(node, empty || null));
}
function shufflePlaylistPreview(editor) {
  const list = editor?.querySelector('[data-playlist-items]');
  const blocks = playlistPreviewBlocks(editor);
  if (!list || blocks.length < 2) return;
  playlistLoopOrderSnapshots.set(editor, blocks.map((block) => block.slice()));
  const shuffled = blocks.slice();
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }
  const unchanged = shuffled.every((block, index) => block[0] === blocks[index][0]);
  if (unchanged) [shuffled[0], shuffled[shuffled.length - 1]] = [shuffled[shuffled.length - 1], shuffled[0]];
  applyPlaylistPreviewBlocks(list, shuffled);
}
function restorePlaylistPreview(editor) {
  const list = editor?.querySelector('[data-playlist-items]');
  if (!list) return;
  const currentBlocks = playlistPreviewBlocks(editor);
  const snapshot = playlistLoopOrderSnapshots.get(editor);
  if (snapshot?.length) {
    const currentNodes = new Set(currentBlocks.flat());
    const restored = snapshot.filter((block) => block.every((node) => currentNodes.has(node)));
    const restoredNodes = new Set(restored.flat());
    applyPlaylistPreviewBlocks(list, [...restored, ...currentBlocks.filter((block) => !restoredNodes.has(block[0]))]);
  }
  playlistLoopOrderSnapshots.delete(editor);
}
document.getElementById('content').addEventListener('drop', (event) => { handleMediaDrop(event); }, true);

function openPlaylistCard(card, sourceOverride = '') {
  const edit = card?.querySelector('[data-action="playlist-edit"]');
  if (!edit) return;
  const source = Object.prototype.hasOwnProperty.call(playlistContextualSourceMeta, sourceOverride)
    ? sourceOverride
    : state.playlistSection !== 'playlists' && Object.prototype.hasOwnProperty.call(playlistContextualSourceMeta, state.playlistSection) ? state.playlistSection : 'files';
  state.programmingExpanded = true;
  state.contentsExpanded = false;
  state.view = 'playlists';
  state.playlistSection = source;
  state.playlistLibrarySource = source;
  state.playlistItemSearch = '';
  state.googleDriveSearch = '';
  state.playlistId = edit.dataset.id;
  state.playlistOrganizationId = edit.dataset.orgId || state.user.organizationId;
  state.lastPlaylistId = state.playlistId;
  state.lastPlaylistOrganizationId = state.playlistOrganizationId;
  return renderView();
}
function syncPlaylistCardNavigation(scope = document) {
  scope.querySelectorAll?.('[data-playlist-card]').forEach((card) => {
    if (card.dataset.cardNavigationBound) return;
    card.dataset.cardNavigationBound = '1';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    const name = card.querySelector('.playlist-card-info h3')?.textContent?.trim() || 'playlist';
    card.setAttribute('aria-label', `Abrir playlist ${name}`);
  });
}

const playlistContextualSourceMeta = {
  powerbi: {
    title: 'Power BI',
    description: 'Campanhas com links de painéis do Power BI para exibir nas telas',
    emptyTitle: 'Nenhuma campanha Power BI cadastrada',
    emptyCopy: 'Cadastre um link do Power BI na Biblioteca para adicioná-lo à playlist.'
  },
  templates: {
    title: 'Templates',
    description: 'Modelos prontos e templates da empresa para adicionar à playlist',
    emptyTitle: 'Nenhum template criado',
    emptyCopy: 'Crie um template na Biblioteca para adicioná-lo à playlist.'
  },
  shared: {
    title: 'Compartilhados',
    description: 'Conteúdos, templates, campanhas e playlists compartilhados pela plataforma (somente leitura)',
    emptyTitle: 'Nenhum conteúdo compartilhado disponível',
    emptyCopy: 'Conteúdos liberados pelo administrador da plataforma aparecerão aqui para uso na playlist.'
  },
  grouping: {
    title: 'Agrupamento',
    description: 'Pastas com qualquer conteúdo disponível para esta empresa',
    emptyTitle: 'Nenhum agrupamento criado',
    emptyCopy: 'Crie uma pasta e adicione nela qualquer conteúdo que deseja usar nas playlists.'
  },
  rss: {
    title: 'RSS',
    description: 'Fontes RSS cadastradas para esta empresa',
    emptyTitle: 'Nenhuma fonte RSS cadastrada',
    emptyCopy: 'Cadastre uma fonte RSS para usá-la nas notícias desta empresa.'
  },
  news: {
    title: 'Notícias',
    description: 'Notícias criadas para esta empresa',
    emptyTitle: 'Nenhuma notícia criada',
    emptyCopy: 'As notícias cadastradas aparecerão aqui para você adicionar à playlist.'
  },
  weather: {
    title: 'Previsão do tempo',
    description: 'Previsões configuradas para esta empresa',
    emptyTitle: 'Nenhuma previsão configurada',
    emptyCopy: 'As configurações de previsão do tempo aparecerão aqui para você adicionar à playlist.'
  },
  youtube: {
    title: 'YouTube',
    description: 'Conteúdos do YouTube para esta empresa',
    emptyTitle: 'Nenhum conteúdo do YouTube configurado',
    emptyCopy: 'Os conteúdos do YouTube aparecerão aqui para você adicionar à playlist.'
  },
  instagram: {
    title: 'Instagram',
    description: 'Fotos, Reels e Stories para esta empresa',
    emptyTitle: 'Nenhum conteúdo do Instagram configurado',
    emptyCopy: 'As fontes de Fotos, Reels e Stories aparecerão aqui para você adicionar à playlist.'
  },
  drive: {
    title: 'Google Drive',
    description: 'Arquivos do Google Drive para esta empresa',
    emptyTitle: 'Nenhum arquivo do Google Drive configurado',
    emptyCopy: 'Os arquivos do Google Drive aparecerão aqui para você adicionar à playlist.'
  },
  music: {
    title: 'Música',
    description: 'Conteúdos musicais para esta empresa',
    emptyTitle: 'Nenhuma música configurada',
    emptyCopy: 'As músicas cadastradas aparecerão aqui para você adicionar à playlist.'
  },
  tiktok: {
    title: 'TikTok',
    description: 'Conteúdos do TikTok para esta empresa',
    emptyTitle: 'Nenhum conteúdo do TikTok configurado',
    emptyCopy: 'Os conteúdos do TikTok aparecerão aqui para você adicionar à playlist.'
  },
  flights: {
    title: 'Voos',
    description: 'Informações de voos para esta empresa',
    emptyTitle: 'Nenhuma configuração de voos',
    emptyCopy: 'As informações de voos aparecerão aqui para você adicionar à playlist.'
  },
  championships: {
    title: 'Campeonatos',
    description: 'Campeonatos para esta empresa',
    emptyTitle: 'Nenhum campeonato configurado',
    emptyCopy: 'Os campeonatos cadastrados aparecerão aqui para você adicionar à playlist.'
  },
  clock: {
    title: 'Hora certa',
    description: 'Configuração de hora certa para esta empresa',
    emptyTitle: 'Nenhuma hora certa configurada',
    emptyCopy: 'A configuração de hora certa aparecerá aqui para você adicionar à playlist.'
  }
};

function playlistGroupingLibraryMarkup(groupings = []) {
  const cards = groupings.map((group) => {
    const items = group.items || [];
    const count = Number(group.asset_count || items.length);
    const defaultSeconds = Number(group.default_duration_seconds || 0);
    const estimatedSeconds = items.reduce((total, item) => total + (defaultSeconds || (Number(item.duration_seconds) > 0 ? Number(item.duration_seconds) : Number(item.natural_duration) > 0 ? Number(item.natural_duration) : item.media_type === 'IMAGE' ? 10 : 0)), 0);
    const durationText = estimatedSeconds ? ` · ${Math.floor(estimatedSeconds / 60)}m ${Math.round(estimatedSeconds % 60)}s` : '';
    return `<article class="playlist-grouping-card" draggable="true" data-playlist-grouping-card data-content-orientation="${contentOrientationForGrouping(group)}" data-grouping-id="${escapeHtml(group.id)}" data-grouping-name="${escapeHtml(group.name)}"><span class="playlist-grouping-card-icon">${icon('folderTree')}</span><span class="playlist-grouping-card-copy"><strong title="${escapeHtml(group.name)}">${escapeHtml(group.name)}</strong><small>${count} mídia${count === 1 ? '' : 's'}${durationText}</small></span><span class="playlist-grouping-card-actions"><button class="btn btn-secondary icon-btn" type="button" data-action="library-associate" data-association-kind="grouping" data-grouping-id="${escapeHtml(group.id)}" data-org-id="${escapeHtml(group.organization_id || state.playlistOrganizationId || state.organizationId || '')}" title="Associar a uma playlist" aria-label="Associar agrupamento a uma playlist">${icon('plus')}</button><button class="btn btn-ghost icon-btn" type="button" data-action="playlist-grouping-edit" data-grouping-id="${escapeHtml(group.id)}" title="Editar agrupamento" aria-label="Editar agrupamento">${icon('edit')}</button><button class="btn btn-ghost icon-btn" type="button" data-action="playlist-grouping-copy" data-grouping-id="${escapeHtml(group.id)}" title="Copiar agrupamento" aria-label="Copiar agrupamento">${icon('copy')}</button><button class="btn btn-ghost icon-btn" type="button" data-action="playlist-grouping-delete" data-grouping-id="${escapeHtml(group.id)}" title="Excluir agrupamento" aria-label="Excluir agrupamento">${icon('trash')}</button></span></article>`;
  }).join('');
  return `<section class="playlist-context-source playlist-grouping-library" data-playlist-context-source="grouping"><div class="playlist-source-heading"><button type="button" class="btn btn-secondary" data-action="playlist-grouping-new">${icon('plus')}<span>Novo agrupamento</span></button></div><div class="playlist-grouping-list">${cards || '<div class="playlist-source-empty"><div class="playlist-source-empty-icon">' + icon('folderTree') + '</div><strong>Nenhum agrupamento criado</strong><span>Crie uma pasta e adicione imagens ou vídeos para começar.</span></div>'}</div></section>`;
}

function groupingManagementOrgId() {
  if (state.view === 'contents' && state.contentSection === 'grouping') return state.groupingOrganizationId || '';
  return document.querySelector('[data-playlist-editor]')?.dataset.orgId || '';
}

async function refreshGroupingManagement() {
  if (state.view === 'contents' && state.contentSection === 'grouping') await renderView();
  else await refreshPlaylistEditor();
}

async function loadContentGroupings() {
  const { orgId, customers } = await libraryOrganizationContext();
  const organizations = customers.map((customer) => ({ id: `customer-${customer.id}`, name: customer.name }));
  if (orgId && orgId !== 'all' && !organizations.some((org) => org.id === orgId)) {
    organizations.push({ id: orgId, name: state.organizationName || state.user.organizationName || orgId });
  }
  const selected = state.organizationId || (orgId !== 'all' ? orgId : organizations.find((org) => org.id === state.groupingOrganizationId)?.id || organizations[0]?.id);
  state.groupingOrganizationId = selected || '';
  const header = `<div class="view-header"><div><h2>${escapeHtml(translateText('Agrupamento'))}</h2><p>${escapeHtml(translateText('Pastas de mídia da empresa para usar nas playlists'))}</p></div></div>`;
  if (!selected) return `${header}<section class="panel"><div class="empty">${escapeHtml(translateText('Nenhuma empresa disponível.'))}</div></section>`;
  const base = playlistBase(selected);
  const [groups, media] = await Promise.all([requestCached(`${base}/playlist-groupings`), requestCached(`${base}/media?includeFolders=1`)]);
  state.playlistGroupings = groups.groupings || [];
  state.playlistGroupingResources = groups.available_resources || [];
  state.playlistGroupingAssets = (media.assets || []).map((asset) => ({ ...asset, url: asset.url || `${base}/media/${encodeURIComponent(asset.id)}/file` }));
  const selector = !state.organizationId && organizations.length > 1 ? `<div class="field"><label>${escapeHtml(translateText('Empresa'))}<select data-grouping-organization>${organizations.map((org) => `<option value="${escapeHtml(org.id)}" ${org.id === selected ? 'selected' : ''}>${escapeHtml(org.name)}</option>`).join('')}</select></label></div>` : '';
  return `${header}<section class="panel">${selector}${playlistGroupingLibraryMarkup(state.playlistGroupings)}</section>`;
}

document.getElementById('content').addEventListener('change', (event) => {
  if (!event.target.matches('[data-grouping-organization]')) return;
  state.groupingOrganizationId = event.target.value;
  state.playlistOrganizationId = event.target.value;
  void renderView();
});

function openPlaylistGroupingEditor(groupingId = '') {
  const orgId = groupingManagementOrgId();
  if (!orgId) return;
  const group = (state.playlistGroupings || []).find((item) => item.id === groupingId);
  const selected = new Set((group?.items || []).map((item) => item.media_asset_id));
  const assets = (state.playlistGroupingAssets || []).filter((asset) => ['IMAGE', 'VIDEO'].includes(asset.media_type));
  const assetOptions = assets.length ? assets.map((asset) => `<label class="playlist-grouping-asset-option"><input type="checkbox" name="assetId" value="${escapeHtml(asset.id)}" ${selected.has(asset.id) ? 'checked' : ''}><span class="playlist-grouping-asset-icon">${icon(asset.media_type === 'VIDEO' ? 'video' : 'image')}</span><span><strong>${escapeHtml(asset.original_filename || 'Mídia')}</strong><small>${escapeHtml([asset.media_type, mediaFileFormat(asset), mediaFileSize(asset)].filter(Boolean).join(' · '))}</small></span></label>`).join('') : '<div class="empty">A biblioteca ainda não tem imagens ou vídeos.</div>';
  const body = `<div class="field"><label for="playlist-grouping-name">Nome do agrupamento</label><input id="playlist-grouping-name" name="name" maxlength="140" value="${escapeHtml(group?.name || '')}" placeholder="Ex.: Campanha de verão" required></div><div class="field"><label for="playlist-grouping-duration">Duração padrão por mídia (segundos)</label><input id="playlist-grouping-duration" name="defaultDurationSeconds" type="number" min="0" max="86400" step="1" value="${Number(group?.default_duration_seconds || 0)}"><small class="muted-copy">Use 0 para manter a duração de cada item.</small></div><div class="field"><label>Enviar imagens ou vídeos para a biblioteca</label><input name="uploadFiles" type="file" accept="image/*,video/*" multiple><small class="muted-copy">Os arquivos enviados também serão incluídos neste agrupamento.</small></div><div class="playlist-grouping-assets-heading"><strong>Mídias do agrupamento</strong><small>Marque os arquivos que devem ficar nesta pasta.</small></div><div class="playlist-grouping-asset-list">${assetOptions}</div>`;
  openModal(group ? 'Editar agrupamento' : 'Novo agrupamento', body, group ? 'Salvar alterações' : 'Criar agrupamento', async (form) => {
    const ids = [...form.getAll('assetId')].map(String);
    const uploads = form.getAll('uploadFiles').filter((file) => file instanceof File && file.size > 0);
    const uploaded = uploads.length ? await uploadPlaylistFiles(uploads, orgId, '', { refresh: false }) : [];
    const itemIds = [...new Set([...ids, ...uploaded.filter((asset) => ['IMAGE', 'VIDEO'].includes(asset.media_type)).map((asset) => asset.id)])];
    const base = playlistBase(orgId);
    const path = group ? `${base}/playlist-groupings/${encodeURIComponent(group.id)}` : `${base}/playlist-groupings`;
    await request(path, { method: group ? 'PATCH' : 'POST', body: JSON.stringify({ name: form.get('name'), defaultDurationSeconds: form.get('defaultDurationSeconds'), items: itemIds }) });
    const response = await request(`${base}/playlist-groupings`);
    state.playlistGroupings = response.groupings || [];
    toast(group ? 'Agrupamento atualizado.' : 'Agrupamento criado.');
  }, 'btn-primary', 'playlist-grouping-edit-modal');
}

async function addPlaylistGroupingToPlaylist(groupingId, editor = document.querySelector('[data-playlist-editor]'), targetEntry = null, before = false) {
  if (!editor) return;
  const base = playlistBase(editor.dataset.orgId);
  const targetList = targetEntry?.closest('[data-playlist-items]');
  const zoneId = targetList?.dataset.zoneId || targetList?.closest('[data-playlist-region]')?.dataset.zoneId || (currentPlaylistSequenceSelection.playlistId === editor.dataset.playlistId ? currentPlaylistSequenceSelection.zoneId : '') || 'main';
  const result = await request(`${base}/playlists/${encodeURIComponent(editor.dataset.playlistId)}/groupings`, { method: 'POST', body: JSON.stringify({ groupingId, zoneId }) });
  if (targetEntry) {
    await refreshPlaylistEditor();
    const list = document.querySelector('[data-playlist-items]');
    const folder = list?.querySelector(`[data-playlist-folder-item][data-instance-id="${CSS.escape(result.instanceId)}"]`);
    const selector = targetEntry.matches('[data-playlist-folder-item]') ? `[data-playlist-folder-item][data-instance-id="${CSS.escape(targetEntry.dataset.instanceId || '')}"]` : `[data-playlist-item][data-media-id="${CSS.escape(targetEntry.dataset.mediaId || '')}"]`;
    const target = list?.querySelector(selector);
    if (folder && target && folder !== target) list.insertBefore(folder, before ? target : target.nextSibling);
    renumberPlaylistItems();
    await savePlaylistEditor();
  } else await refreshPlaylistEditor();
  toast('Agrupamento adicionado à playlist.');
}

function playlistContextualSourceMarkup(source) {
  const meta = playlistContextualSourceMeta[source];
  if (!meta) return '';
  if (source === 'grouping') return playlistGroupingLibraryMarkup(state.playlistGroupings || []);
  if (source === 'templates') return `<div class="playlist-context-source" data-playlist-context-source="templates" data-playlist-templates-source><div class="playlist-source-heading"><div><h3>Templates</h3><small>${escapeHtml(translateText('Templates prontos da empresa para adicionar à playlist.'))}</small></div><button class="btn btn-secondary" type="button" data-action="playlist-open-templates-library">${icon('plus')}<span>${escapeHtml(translateText('Novo template'))}</span></button></div><div data-playlist-templates-body><div class="empty">${escapeHtml(translateText('Carregando...'))}</div></div></div>`;
  if (source === 'shared') return `<div class="playlist-context-source" data-playlist-context-source="shared" data-playlist-shared-source><div class="playlist-source-heading"><div><h3>${escapeHtml(translateText('Compartilhados'))}</h3><small>${escapeHtml(translateText('Conteúdos liberados pela plataforma (somente leitura).'))}</small></div>${state.user?.role === 'SUPER_ADMIN' ? `<button class="btn btn-secondary" type="button" data-action="platform-share-new">${icon('plus')}<span>${escapeHtml(translateText('Compartilhar'))}</span></button>` : '<span class="playlist-source-status">Plataforma</span>'}</div><div data-playlist-shared-body><div class="empty">${escapeHtml(translateText('Carregando...'))}</div></div></div>`;
  if (source === 'powerbi') return `<div class="playlist-context-source" data-playlist-context-source="powerbi"><div class="playlist-source-heading"><div><h3>Power BI</h3><small>${escapeHtml(translateText('Campanhas de Power BI disponíveis para vincular a esta playlist.'))}</small></div><button class="btn btn-secondary" type="button" data-pbi-add>${icon('plus')}<span>${escapeHtml(translateText('Adicionar campanha'))}</span></button></div><div data-powerbi-playlist-source><div class="empty">${escapeHtml(translateText('Carregando...'))}</div></div></div>`;
  if (source === 'rss') return `<div class="playlist-context-source playlist-rss-context-source" data-playlist-context-source="rss"><div class="playlist-source-heading"><div><h3>RSS</h3><small>Gerencie as fontes desta empresa; fontes existentes ficam listadas aqui.</small></div><button class="btn btn-secondary" type="button" data-action="external-source-new">${icon('rss')}<span>Adicionar fonte RSS</span></button></div><div data-external-content-view data-playlist-rss-sources class="playlist-rss-source-list"><div class="empty">Carregando fontes RSS…</div></div></div>`;
  const sourceIcons = { frame: 'layout', grouping: 'folderTree', rss: 'rss', news: 'news', weather: 'weather', youtube: 'youtube', instagram: 'instagram', drive: 'drive', music: 'music', tiktok: 'tiktok', powerbi: 'chart', flights: 'flights', championships: 'trophy', clock: 'clock' };
  return `<div class="playlist-context-source" data-playlist-context-source="${escapeHtml(source)}"><div class="playlist-source-heading"><div><h3>${escapeHtml(meta.title)}</h3><small>${escapeHtml(meta.description)}</small></div><span class="playlist-source-status">Biblioteca</span></div><div class="playlist-source-empty"><div class="playlist-source-empty-icon">${icon(sourceIcons[source] || 'folder')}</div><strong>${escapeHtml(meta.emptyTitle)}</strong><span>${escapeHtml(meta.emptyCopy)}</span></div></div>`;
}

const basePlaylistEditorMarkupWithSources = playlistEditorMarkup;
playlistEditorMarkup = function playlistEditorMarkupWithSources(playlist, assets, orgId) {
  const markup = basePlaylistEditorMarkupWithSources(playlist, assets, orgId);
  const contextualSources = Object.keys(playlistContextualSourceMeta);
  const source = contextualSources.includes(state.playlistLibrarySource) ? state.playlistLibrarySource : 'files';
  const root = document.createElement('div');
  root.innerHTML = markup;
  const editor = root.querySelector('[data-playlist-editor]');
  const column = editor?.querySelector('.playlist-library-column');
  if (!editor || !column) return markup;
  editor.dataset.playlistLibrarySource = source;
  if (source === 'files') {
    const heading = column.querySelector('.playlist-section-heading');
    const title = heading?.querySelector('h3');
    const details = heading?.querySelector('small');
    if (title) {
      title.dataset.i18nSource = 'Imagens e vídeos';
      title.textContent = translateText(title.dataset.i18nSource);
    }
    if (details) {
      details.dataset.playlistLibraryCount = '';
      details.textContent = `${assets.length} ${assets.length === 1 ? 'mídia disponível' : 'mídias disponíveis'} nesta empresa`;
    }
  }
  if (source !== 'files') column.innerHTML = playlistContextualSourceMarkup(source);
  return root.innerHTML;
};

const playlistEditorMarkupBeforeRegionGroups = playlistEditorMarkup;
playlistEditorMarkup = function playlistEditorMarkupWithRegionGroups(playlist, assets, orgId) {
  const markup = playlistEditorMarkupBeforeRegionGroups(playlist, assets, orgId);
  const root = document.createElement('div');
  root.innerHTML = markup;
  const editor = root.querySelector('[data-playlist-editor]');
  const list = editor?.querySelector('[data-playlist-items]');
  if (!editor || !list) return markup;

  const source = editor.dataset.playlistLibrarySource || 'files';
  // Preserve o painel até syncPlaylistClearControl transferir o botão de
  // diagramação para a barra de ações; o painel visual é removido depois.

  const configuredZones = Array.isArray(currentPlaylistFrameZones) ? currentPlaylistFrameZones : [];
  const isFooterZone = (zoneOrId) => String(typeof zoneOrId === 'object' ? zoneOrId?.id : zoneOrId || '').toLowerCase() === 'footer';
  const playableZones = configuredZones.filter((zone) => !isFooterZone(zone));
  const zones = playableZones.length ? playableZones : [{ id: 'main', label: 'Tela principal' }];
  const firstZone = zones[0];
  const singleFullscreenZone = zones.length === 1 && Number(firstZone.x || 0) === 0 && Number(firstZone.y || 0) === 0 && Number(firstZone.width || 100) >= 99.9 && Number(firstZone.height || 100) >= 99.9;
  const sequenceMode = zones.every((zone) => /^sequence-\d+$/.test(String(zone.id || ''))) || singleFullscreenZone;
  const rememberedSequenceZone = currentPlaylistSequenceSelection.playlistId === editor.dataset.playlistId
    && zones.some((zone) => zone.id === currentPlaylistSequenceSelection.zoneId)
    ? currentPlaylistSequenceSelection.zoneId
    : zones[0].id;
  currentPlaylistSequenceSelection = { playlistId: editor.dataset.playlistId, zoneId: rememberedSequenceZone };
  editor.dataset.playlistSequenceMode = sequenceMode ? 'true' : 'false';
  editor.dataset.frameResourceId = editor.querySelector('[data-action="techplay-module-edit"][data-module-key="frame"]')?.dataset.resourceId || '';
  const defaultZone = zones[0];
  const groups = new Map(zones.map((zone) => [zone.id, []]));
  let legacyFooterItems = 0;
  const originalNodes = [...list.children];
  const consumed = new Set();

  originalNodes.forEach((node) => {
    if (consumed.has(node) || node.matches('.playlist-items-empty, .playlist-region-empty')) return;
    if (node.matches('[data-playlist-hidden-drive-item]')) {
      const zoneId = defaultZone.id;
      node.dataset.zoneId = zoneId;
      groups.get(zoneId)?.push(node);
      return;
    }
    if (!node.matches('[data-playlist-item], [data-playlist-folder-item], [data-playlist-module-resource]')) return;
    const block = node.matches('[data-playlist-folder-item]') ? playlistFolderBlockNodes(node) : [node];
    block.forEach((entry) => consumed.add(entry));
    if (node.matches('[data-playlist-item]') && isFooterZone(node.dataset.zoneId)) {
      legacyFooterItems += 1;
      block.forEach((entry) => entry.remove());
      return;
    }
    const requestedZoneId = node.matches('[data-playlist-item], [data-playlist-module-resource], [data-playlist-folder-item]') ? node.dataset.zoneId : defaultZone.id;
    const zone = zones.find((candidate) => candidate.id === requestedZoneId) || defaultZone;
    block.forEach((entry) => {
      if (entry.matches('[data-playlist-item]')) {
        entry.dataset.zoneId = zone.id;
        entry.querySelector('.playlist-item-region, .playlist-item-region-label')?.remove();
      } else if (entry.matches('[data-playlist-hidden-drive-item]')) entry.dataset.zoneId = zone.id;
      groups.get(zone.id)?.push(entry);
    });
  });

  const regionGroups = document.createElement('div');
  regionGroups.className = 'playlist-region-groups playlist-sequence-groups';
  regionGroups.dataset.playlistRegions = '';
  regionGroups.dataset.selectedZone = rememberedSequenceZone;
  regionGroups.setAttribute('aria-label', 'Conteúdo separado por região da diagramação');
  const regionNav = document.createElement('aside');
  regionNav.className = 'playlist-region-nav';
  regionNav.setAttribute('aria-label', sequenceMode ? 'Blocos em tela cheia' : 'Regiões da playlist');
  const regionWorkspace = document.createElement('div');
  regionWorkspace.className = 'playlist-region-workspace';
  zones.forEach((zone, zoneIndex) => {
    const zoneEntries = groups.get(zone.id) || [];
    const entryCount = zoneEntries.filter((entry) => entry.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')).length;
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'playlist-region-select';
    select.dataset.action = 'playlist-region-select';
    select.dataset.zoneId = zone.id;
    select.setAttribute('aria-pressed', String(zone.id === rememberedSequenceZone));
    {
      select.classList.add('playlist-sequence-select');
      select.setAttribute('aria-label', `Abrir bloco ${zoneIndex + 1}`);
      select.title = `Bloco ${zoneIndex + 1}`;
      select.innerHTML = `<span class="playlist-sequence-number">${zoneIndex + 1}</span><span class="playlist-sequence-label">Bloco ${zoneIndex + 1}</span><span class="playlist-sequence-count" data-playlist-region-nav-count>${entryCount} ${entryCount === 1 ? 'item' : 'itens'}</span>`;
      if (!sequenceMode) select.insertAdjacentHTML('afterbegin', zoneMapMarkup(configuredZones, zone.id, currentPlaylistFrameResource?.config?.orientation));
      const entry = document.createElement('div');
      entry.className = 'playlist-sequence-entry';
      entry.append(select);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-ghost icon-btn playlist-sequence-delete';
      remove.dataset.action = sequenceMode ? 'playlist-sequence-delete' : 'playlist-spatial-delete';
      remove.dataset.zoneId = zone.id;
      remove.title = `Excluir bloco ${zoneIndex + 1}`;
      remove.setAttribute('aria-label', `Excluir bloco ${zoneIndex + 1}`);
      remove.disabled = zones.length <= 1 || !editor.dataset.frameResourceId;
      remove.innerHTML = icon('trash');
      entry.append(remove);
      regionNav.append(entry);
    }
    const panel = document.createElement('section');
    panel.className = 'playlist-region-panel';
    panel.dataset.playlistRegion = '';
    panel.dataset.zoneId = zone.id;
    panel.hidden = zone.id !== rememberedSequenceZone;
    const panelHeader = document.createElement('div');
    panelHeader.className = 'playlist-region-panel-heading';
    panelHeader.innerHTML = `<div><h4>Bloco ${zoneIndex + 1}</h4>${sequenceMode ? '<p>Grupo em tela cheia</p>' : ''}</div>`;
    if (!sequenceMode) panelHeader.insertAdjacentHTML('afterbegin', zoneMapMarkup(configuredZones, zone.id, currentPlaylistFrameResource?.config?.orientation));
    const itemSearchField = zoneIndex === 0 ? editor.querySelector('.playlist-item-search-field') : null;
    if (itemSearchField) {
      const searchLabel = itemSearchField.querySelector('span');
      if (searchLabel) searchLabel.textContent = 'Pesquisa';
      const searchInput = itemSearchField.querySelector('input');
      if (searchInput) {
        searchInput.placeholder = 'Nome do conteúdo';
        searchInput.setAttribute('aria-label', 'Pesquisar item da playlist');
      }
      panelHeader.append(itemSearchField);
    }
    const content = document.createElement('div');
    content.className = 'playlist-region-content';
    const zoneList = document.createElement('div');
    zoneList.className = 'playlist-items playlist-dropzone playlist-region-list';
    zoneList.dataset.playlistItems = '';
    zoneList.dataset.playlistDropzone = '';
    zoneList.dataset.zoneId = zone.id;
    zoneList.setAttribute('aria-label', `Mídias da região ${zone.label}`);
    zoneEntries.forEach((entry) => zoneList.append(entry));
    if (!zoneEntries.some((entry) => entry.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]'))) {
      const empty = document.createElement('div');
      empty.className = 'playlist-region-empty';
      empty.textContent = source === 'files' ? 'Arraste mídias da Biblioteca para esta região.' : 'Nenhuma mídia nesta região.';
      zoneList.append(empty);
    }
    const searchEmpty = document.createElement('div');
    searchEmpty.className = 'playlist-region-empty playlist-region-search-empty';
    searchEmpty.dataset.playlistRegionSearchEmpty = '';
    searchEmpty.hidden = true;
    searchEmpty.textContent = 'Nenhuma mídia corresponde à pesquisa nesta região.';
    zoneList.append(searchEmpty);
    content.append(zoneList);
    panel.append(panelHeader, content);
    regionWorkspace.append(panel);
  });
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'btn btn-secondary playlist-sequence-add';
  add.dataset.action = 'playlist-sequence-add';
  add.title = 'Adicionar bloco';
  add.setAttribute('aria-label', 'Adicionar bloco');
  add.disabled = zones.length >= 12;
  add.innerHTML = `${icon('plus')}<span>Novo bloco</span>`;
  regionNav.append(add);

  const itemCount = [...regionWorkspace.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')].length;
  const count = editor.querySelector('[data-playlist-item-count]');
  if (count) count.textContent = `${itemCount} ${itemCount === 1 ? 'item' : 'itens'}`;
  if (legacyFooterItems) {
    const notice = document.createElement('div');
    notice.className = 'playlist-legacy-footer-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = `${legacyFooterItems} mídia${legacyFooterItems === 1 ? '' : 's'} antiga${legacyFooterItems === 1 ? '' : 's'} do rodapé foi${legacyFooterItems === 1 ? '' : 'ram'} retirada${legacyFooterItems === 1 ? '' : 's'} da sequência. Os arquivos continuam na Biblioteca; salve a playlist para confirmar a remoção.`;
    regionGroups.append(notice);
  }
  regionGroups.append(regionNav, regionWorkspace);
  list.replaceWith(regionGroups);
  return root.innerHTML;
};

const playlistRegionShuffleSnapshots = new WeakMap();
renumberPlaylistItems = function renumberPlaylistItemsByRegion() {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  let total = 0;
  editor.querySelectorAll('[data-playlist-region]:not(.playlist-region-footer)').forEach((region) => {
    const list = region.querySelector('[data-playlist-items]');
    const entries = playlistVisibleEntryNodes(list);
    entries.forEach((row, index) => {
      const order = row.querySelector('.playlist-order');
      if (order) order.textContent = String(index + 1);
      row.dataset.playlistOrder = String(index);
      row.querySelector('[data-direction="up"]')?.toggleAttribute('disabled', index === 0);
      row.querySelector('[data-direction="down"]')?.toggleAttribute('disabled', index === entries.length - 1);
    });
    const count = region.querySelector('[data-playlist-region-count]');
    if (count) count.textContent = String(entries.length);
    const navCount = [...editor.querySelectorAll('[data-action="playlist-region-select"]')].find((button) => button.dataset.zoneId === region.dataset.zoneId)?.querySelector('[data-playlist-region-nav-count]');
    if (navCount) navCount.textContent = `${entries.length} ${entries.length === 1 ? 'item' : 'itens'}`;
    total += entries.length;
  });
  const count = editor.querySelector('[data-playlist-item-count]');
  if (count) count.textContent = `${total} ${total === 1 ? 'item' : 'itens'}`;
};
applyPlaylistItemSearch = function applyPlaylistItemSearchAcrossRegions(scope = document) {
  const root = scope.querySelector?.('[data-playlist-editor]') || scope;
  const input = root.querySelector?.('[data-playlist-item-search]');
  if (!input) return;
  const query = normalizeSearch(input.value);
  const rows = [...root.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')];
  let visible = 0;
  rows.forEach((row) => {
    const matches = !query || normalizeSearch(row.dataset.playlistSearch || row.textContent || '').includes(query);
    row.hidden = !matches;
    if (matches) visible += 1;
  });
  root.querySelectorAll('[data-playlist-region]:not(.playlist-region-footer)').forEach((region) => {
    const matches = [...region.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')].filter((row) => !row.hidden).length;
    region.classList.toggle('playlist-region-no-match', Boolean(query) && matches === 0);
    region.querySelector('[data-playlist-region-search-empty]')?.toggleAttribute('hidden', !query || matches > 0);
    const count = region.querySelector('[data-playlist-region-count]');
    if (count) count.textContent = String(query ? matches : region.querySelectorAll(':scope > .playlist-region-content [data-playlist-item]:not([data-playlist-hidden-drive-item]), :scope > .playlist-region-content [data-playlist-folder-item], :scope > .playlist-region-content [data-playlist-module-resource]').length);
    const navButton = [...root.querySelectorAll('[data-action="playlist-region-select"]')].find((button) => button.dataset.zoneId === region.dataset.zoneId);
    const navCount = navButton?.querySelector('[data-playlist-region-nav-count]');
    if (navCount) navCount.textContent = `${matches} ${matches === 1 ? 'item' : 'itens'}`;
  });
  const count = root.querySelector('[data-playlist-item-count]');
  if (count) count.textContent = query ? `${visible} de ${rows.length} itens` : `${rows.length} ${rows.length === 1 ? 'item' : 'itens'}`;
  root.querySelector('[data-playlist-item-search-empty]')?.classList.toggle('hidden', !query || visible !== 0 || rows.length === 0);
};
const syncPlaylistItemSearchBeforeRegions = syncPlaylistItemSearch;
syncPlaylistItemSearch = function syncPlaylistItemSearchWithRegionCounts(scope = document) {
  syncPlaylistItemSearchBeforeRegions(scope);
  const editor = scope.querySelector?.('[data-playlist-editor]') || document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  renumberPlaylistItems();
};
shufflePlaylistPreview = function shufflePlaylistPreviewByRegion(editor) {
  if (!editor) return;
  const snapshots = new Map();
  editor.querySelectorAll('[data-playlist-items]').forEach((list) => {
    const entries = playlistVisibleEntryNodes(list);
    const blocks = entries.map((node) => playlistEntryBlockNodes(node).filter((entry) => entry.parentElement === list)).filter((block) => block.length);
    if (blocks.length < 2) return;
    snapshots.set(list.dataset.zoneId || 'main', blocks.map((block) => block.slice()));
    const shuffled = blocks.slice();
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
    }
    if (shuffled.every((block, index) => block[0] === blocks[index][0])) [shuffled[0], shuffled[shuffled.length - 1]] = [shuffled[shuffled.length - 1], shuffled[0]];
    shuffled.flat().forEach((node) => list.appendChild(node));
  });
  if (snapshots.size) playlistRegionShuffleSnapshots.set(editor, snapshots);
  renumberPlaylistItems();
};
restorePlaylistPreview = function restorePlaylistPreviewByRegion(editor) {
  if (!editor) return;
  const snapshots = playlistRegionShuffleSnapshots.get(editor);
  if (snapshots) {
    editor.querySelectorAll('[data-playlist-items]').forEach((list) => {
      const blocks = snapshots.get(list.dataset.zoneId || 'main');
      if (blocks) blocks.flat().forEach((node) => list.appendChild(node));
    });
  }
  playlistRegionShuffleSnapshots.delete(editor);
  renumberPlaylistItems();
};

document.getElementById('content')?.addEventListener('click', (event) => {
  const spatialDelete = event.target.closest('[data-action="playlist-spatial-delete"]');
  if (spatialDelete) {
    event.preventDefault();
    event.stopImmediatePropagation();
    void removePlaylistSpatialBlock(spatialDelete.closest('[data-playlist-editor]'), spatialDelete.dataset.zoneId);
    return;
  }
  const sequenceAdd = event.target.closest('[data-action="playlist-sequence-add"]');
  const sequenceDelete = event.target.closest('[data-action="playlist-sequence-delete"]');
  const sequenceSelect = event.target.closest('[data-action="playlist-region-select"]');
  if (sequenceAdd) {
    event.preventDefault();
    event.stopImmediatePropagation();
    void addPlaylistSequenceBlock(sequenceAdd.closest('[data-playlist-editor]'));
    return;
  }
  if (sequenceDelete) {
    event.preventDefault();
    event.stopImmediatePropagation();
    void removePlaylistSequenceBlock(sequenceDelete.closest('[data-playlist-editor]'), sequenceDelete.dataset.zoneId);
    return;
  }
  if (sequenceSelect?.closest('.playlist-sequence-groups')) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const layout = sequenceSelect.closest('[data-playlist-regions]');
    const selectedZone = sequenceSelect.dataset.zoneId;
    currentPlaylistSequenceSelection = { playlistId: sequenceSelect.closest('[data-playlist-editor]')?.dataset.playlistId || '', zoneId: selectedZone };
    layout.dataset.selectedZone = selectedZone;
    layout.querySelectorAll('[data-action="playlist-region-select"]').forEach((button) => button.setAttribute('aria-pressed', String(button === sequenceSelect)));
    layout.querySelectorAll('[data-playlist-region]').forEach((panel) => { panel.hidden = panel.dataset.zoneId !== selectedZone; });
    return;
  }
  const regionToggle = event.target.closest('[data-action="playlist-region-toggle"]');
  if (regionToggle) {
    const layout = regionToggle.closest('[data-playlist-regions]');
    const collapsed = layout.classList.toggle('regions-collapsed');
    regionToggle.setAttribute('aria-expanded', String(!collapsed));
    regionToggle.setAttribute('aria-label', collapsed ? 'Expandir regiões' : 'Recolher regiões');
    regionToggle.title = collapsed ? 'Expandir regiões' : 'Recolher regiões';
    return;
  }
  const selectRegion = event.target.closest('[data-action="playlist-region-select"]');
  const addMedia = event.target.closest('[data-action="playlist-region-add-media"]');
  if (selectRegion) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const layout = selectRegion.closest('[data-playlist-regions]');
    const selectedZone = selectRegion.dataset.zoneId;
    layout.dataset.selectedZone = selectedZone;
    layout.querySelectorAll('[data-action="playlist-region-select"]').forEach((button) => button.setAttribute('aria-pressed', String(button === selectRegion)));
    layout.querySelectorAll('[data-playlist-region]').forEach((panel) => { panel.hidden = panel.dataset.zoneId !== selectedZone; });
    return;
  }
  if (!addMedia) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const editor = addMedia.closest('[data-playlist-editor]');
  const region = addMedia.closest('[data-playlist-region]');
  const list = region?.querySelector('[data-playlist-items]');
  const assets = [...(editor?.querySelectorAll('[data-playlist-library-asset]') || [])];
  if (!editor || !list || !assets.length) return toast('Não há mídias disponíveis na Biblioteca.', true);
  const body = `<p class="muted-copy">Escolha os arquivos que serão reproduzidos na região <strong>${escapeHtml(region.querySelector('.playlist-region-title')?.textContent || 'selecionada')}</strong>.</p><div class="playlist-region-picker">${assets.map((asset) => `<label><input type="checkbox" name="assetIds" value="${escapeHtml(asset.dataset.assetId)}"><span><strong>${escapeHtml(asset.dataset.assetName || 'Mídia')}</strong><small>${escapeHtml(asset.dataset.assetType || 'Arquivo')}</small></span></label>`).join('')}</div>`;
  openModal('Adicionar mídia à região', body, 'Adicionar selecionadas', async (form) => {
    const selectedIds = new Set(form.getAll('assetIds').map(String));
    const selected = assets.filter((asset) => selectedIds.has(asset.dataset.assetId)).map((asset) => ({ id: asset.dataset.assetId, media_asset_id: asset.dataset.assetId, media_type: asset.dataset.assetType, original_filename: asset.dataset.assetName, url: asset.dataset.assetUrl, mime_type: asset.dataset.assetMime, size_bytes: Number(asset.dataset.assetSize || 0), width: Number(asset.dataset.assetWidth || 0), height: Number(asset.dataset.assetHeight || 0) }));
    if (!selected.length) throw new Error('Selecione ao menos um arquivo.');
    insertPlaylistAssetsAt(selected, null, false, list);
    await savePlaylistEditor({ refresh: false });
    toast(`${selected.length} mídia${selected.length === 1 ? '' : 's'} adicionada${selected.length === 1 ? '' : 's'} à região.`);
  }, 'btn-primary', 'playlist-region-picker-modal');
}, true);

function playlistSequenceZones(count) {
  return Array.from({ length: count }, (_, index) => ({ id: `sequence-${index + 1}`, label: `Bloco ${index + 1}`, x: 0, y: 0, width: 100, height: 100 }));
}
async function savePlaylistSequenceConfig(editor, zones, resourceId = '') {
  const framePath = techPlayModulePath('frame');
  const existingConfig = currentPlaylistFrameResource?.config || {};
  const orientation = existingConfig.orientation === 'portrait' ? 'portrait' : 'landscape';
  const existingFooter = existingConfig.footer || {};
  const footerEnabled = existingFooter.enabled === true;
  const existingFooterZone = (Array.isArray(existingConfig.zones) ? existingConfig.zones : []).find((zone) => String(zone?.id || '').toLowerCase() === 'footer');
  const footerHeight = footerEnabled ? Math.min(40, Math.max(8, Number(existingFooterZone?.height || 12))) : 0;
  const finalZones = footerEnabled
    ? [
        ...zones.map((zone) => ({ ...zone, x: 0, y: 0, width: 100, height: 100 - footerHeight })),
        existingFooterZone ? { ...existingFooterZone, id: 'footer', x: 0, y: 100 - footerHeight, width: 100, height: footerHeight } : { id: 'footer', label: 'Rodapé', x: 0, y: 100 - footerHeight, width: 100, height: footerHeight },
      ]
    : zones;
  const config = {
    layoutKey: 'custom',
    layoutLabel: 'Sequências em tela cheia',
    orientation,
    baseLayoutKey: footerEnabled ? 'footer' : 'fullscreen',
    sequenceMode: true,
    zones: finalZones,
    footer: { ...existingFooter, enabled: footerEnabled },
  };
  let saved;
  if (!resourceId) {
    saved = await request(`${framePath}/resources`, { method: 'POST', body: JSON.stringify({ name: 'Sequências da playlist', resourceType: 'layout', config }) });
    resourceId = saved.resource?.id;
    if (!resourceId) throw new Error('Não foi possível criar o recurso de sequência.');
    await request(`${framePath}/resources/${encodeURIComponent(resourceId)}/attach-to-playlist`, { method: 'POST', body: JSON.stringify({ playlistId: editor.dataset.playlistId }) });
  } else {
    saved = await request(`${framePath}/resources/${encodeURIComponent(resourceId)}`, { method: 'PATCH', body: JSON.stringify({ config }) });
  }
  editor.dataset.frameResourceId = resourceId;
  currentPlaylistFrameResource = saved.resource || { resource_id: resourceId, id: resourceId, config };
  currentPlaylistFrameZones = finalZones;
  scheduleMediaOrientationWarnings();
  return resourceId;
}
async function addSpatialPlaylistBlock(editor) {
  const result = await request(`${playlistBase(editor.dataset.orgId)}/playlists/${encodeURIComponent(editor.dataset.playlistId)}/blocks`, { method: 'POST', body: '{}' });
  clearPreloadedRequestCache();
  await refreshPlaylistEditor();
  document.querySelector(`[data-playlist-editor] [data-action="playlist-region-select"][data-zone-id="${CSS.escape(result.zoneId)}"]`)?.click();
  toast('Bloco adicionado à playlist.');
}
async function addPlaylistSequenceBlock(editor) {
  if (!editor || !techPlayModuleCanManage()) return;
  const groups = editor.querySelector('[data-playlist-regions]');
  if (!groups) return;
  const currentZones = [...groups.querySelectorAll('[data-playlist-region]')];
  const sequenceMode = editor.dataset.playlistSequenceMode === 'true';
  if (currentZones.length >= 12) { toast('A playlist pode ter até 12 blocos.', true); return false; }
  if (!sequenceMode || editor.dataset.frameResourceId) {
    try { await addSpatialPlaylistBlock(editor); return true; }
    catch (error) { toast(error.message || 'Não foi possível adicionar o bloco.', true); return false; }
  }
  const nextCount = currentZones.length + 1;
  const zones = playlistSequenceZones(nextCount);
  try {
    const resourceId = editor.dataset.frameResourceId || '';
    await savePlaylistSequenceConfig(editor, zones, resourceId);
    if (!sequenceMode) editor.querySelectorAll('[data-playlist-item], [data-playlist-folder-item], [data-playlist-hidden-drive-item]').forEach((row) => { row.dataset.zoneId = 'sequence-1'; });
    await savePlaylistEditor({ refresh: false });
    clearPreloadedRequestCache();
    await refreshPlaylistEditor();
    document.querySelector(`[data-playlist-editor] [data-action="playlist-region-select"][data-zone-id="sequence-${nextCount}"]`)?.click();
    toast('Bloco adicionado à playlist.');
    return true;
  } catch (error) {
    toast(error.message || 'Não foi possível adicionar o bloco.', true);
    return false;
  }
}
async function removePlaylistSpatialBlock(editor, zoneId) {
  if (!editor || !zoneId || !confirm('Excluir este bloco? Se houver conteúdo, ele será movido para o primeiro bloco restante.')) return;
  try {
    await request(`${playlistBase(editor.dataset.orgId)}/playlists/${encodeURIComponent(editor.dataset.playlistId)}/blocks/${encodeURIComponent(zoneId)}`, { method: 'DELETE' });
    clearPreloadedRequestCache();
    await refreshPlaylistEditor();
    toast('Bloco excluído da playlist.');
  } catch (error) {
    toast(error.message || 'Não foi possível excluir o bloco.', true);
  }
}
async function removePlaylistSequenceBlock(editor, zoneId) {
  if (!editor || !zoneId || !confirm('Excluir este bloco e as mídias que pertencem a ele?')) return;
  const groups = editor.querySelector('[data-playlist-regions]');
  const panels = [...groups.querySelectorAll('[data-playlist-region]')];
  if (panels.length <= 1) return toast('A playlist precisa manter pelo menos um bloco.', true);
  try {
    const removed = groups.querySelector(`[data-playlist-region][data-zone-id="${CSS.escape(zoneId)}"]`);
    removed?.querySelectorAll('[data-playlist-item], [data-playlist-folder-item], [data-playlist-hidden-drive-item]').forEach((row) => row.remove());
    removed?.remove();
    groups.querySelector(`.playlist-sequence-entry:has([data-action="playlist-region-select"][data-zone-id="${CSS.escape(zoneId)}"])`)?.remove();
    const keptPanels = [...groups.querySelectorAll('[data-playlist-region]')];
    const zones = playlistSequenceZones(keptPanels.length);
    currentPlaylistSequenceSelection = { playlistId: editor.dataset.playlistId, zoneId: zones[0].id };
    keptPanels.forEach((panel, index) => {
      const oldId = panel.dataset.zoneId;
      const nextId = zones[index].id;
      const select = groups.querySelector(`[data-action="playlist-region-select"][data-zone-id="${CSS.escape(oldId)}"]`);
      const removeButton = groups.querySelector(`[data-action="playlist-sequence-delete"][data-zone-id="${CSS.escape(oldId)}"]`);
      panel.dataset.zoneId = nextId;
      panel.querySelector('[data-playlist-items]').dataset.zoneId = nextId;
      panel.querySelectorAll('[data-playlist-item], [data-playlist-folder-item], [data-playlist-hidden-drive-item]').forEach((row) => { row.dataset.zoneId = nextId; });
      panel.querySelector('h4').textContent = `Bloco ${index + 1}`;
      if (select) {
        select.dataset.zoneId = nextId;
        select.title = `Bloco ${index + 1}`;
        select.setAttribute('aria-label', `Abrir bloco ${index + 1}`);
        select.querySelector('.playlist-sequence-number').textContent = String(index + 1);
        const seqLabel = select.querySelector('.playlist-sequence-label');
        if (seqLabel) seqLabel.textContent = `Bloco ${index + 1}`;
      }
      if (removeButton) { removeButton.dataset.zoneId = nextId; removeButton.title = `Excluir bloco ${index + 1}`; removeButton.setAttribute('aria-label', `Excluir bloco ${index + 1}`); }
    });
    await savePlaylistSequenceConfig(editor, zones, editor.dataset.frameResourceId || '');
    await savePlaylistEditor({ refresh: false });
    clearPreloadedRequestCache();
    await refreshPlaylistEditor();
  } catch (error) {
    toast(error.message || 'Não foi possível excluir o bloco.', true);
  }
}

const baseSetHeaderWithPlaylistSources = setHeader;
setHeader = function setHeaderWithPlaylistEditorContext() {
  baseSetHeaderWithPlaylistSources();
  if (state.view === 'playlists' && state.playlistId) {
    document.getElementById('pageTitle').textContent = 'Playlists';
    document.getElementById('pageSubtitle').textContent = 'Conteúdo e playlists das telas';
  }
};


uiOnContentRender((root) => syncPlaylistCardNavigation(root), { immediate: true });
document.getElementById('content').addEventListener('click', (event) => {
  const card = event.target.closest('[data-playlist-card]');
  if (!card || event.target.closest('[data-action]')) return;
  openPlaylistCard(card);
});
document.getElementById('content').addEventListener('keydown', (event) => {
  const card = event.target.closest('[data-playlist-card]');
  if (!card || event.target.closest('[data-action]') || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  openPlaylistCard(card);
});

let playlistSelectionAnchor = null;
function playlistSelectableRows(scope = document) {
  const editor = scope?.matches?.('[data-playlist-editor]') ? scope : scope?.querySelector?.('[data-playlist-editor]') || document.querySelector('[data-playlist-editor]');
  const lists = [...(editor?.querySelectorAll('[data-playlist-items]') || [])];
  return lists.flatMap((list) => [...list.children]).filter((row) => row.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]') && !row.hidden);
}
function syncPlaylistClearControl(scope = document) {
  const editor = scope.querySelector?.('[data-playlist-editor]');
  const heading = editor?.querySelector('.playlist-items-heading');
  const toggle = heading?.querySelector('[data-action="playlist-toggle-mode"]') || editor?.querySelector('.playlist-items-heading-actions [data-action="playlist-toggle-mode"]');
  if (!heading || !toggle) return;
  toggle.setAttribute('aria-label', toggle.title || 'Modo de reprodução');
  let actions = editor.querySelector('.playlist-items-heading-actions');
  if (!actions) {
    actions = document.createElement('div');
    actions.className = 'actions playlist-items-heading-actions';
    toggle.replaceWith(actions);
    actions.appendChild(toggle);
  }
  const framePanel = editor.querySelector('[data-playlist-frame-panel]');
  if (framePanel) {
    framePanel.querySelectorAll('[data-action="techplay-module-new"], [data-action="techplay-module-edit"], [data-action="techplay-module-detach"]').forEach((button) => {
      const detach = button.dataset.action === 'techplay-module-detach';
      const label = detach ? 'Desvincular diagramação' : 'Configurar diagramação';
      button.title = label;
      button.setAttribute('aria-label', label);
      if (!detach) button.innerHTML = icon('monitor');
      actions.prepend(button);
    });
    framePanel.remove();
  }
  let tvPreview = actions.querySelector('[data-action="playlist-tv-preview"]');
  if (!tvPreview) {
    tvPreview = document.createElement('button');
    tvPreview.type = 'button';
    tvPreview.className = 'btn btn-secondary playlist-tv-preview-trigger';
    tvPreview.dataset.action = 'playlist-tv-preview';
    tvPreview.title = 'Pré-visualizar na TV';
    tvPreview.setAttribute('aria-label', 'Pré-visualizar na TV');
    tvPreview.innerHTML = `${icon('play')}<span>Prévia TV</span>`;
    actions.prepend(tvPreview);
  }
  let clear = actions.querySelector('[data-action="playlist-clear"]');
  if (!clear) {
    clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'btn btn-danger playlist-mode-toggle';
    clear.dataset.action = 'playlist-clear';
    clear.title = 'Esvaziar playlist';
    clear.setAttribute('aria-label', 'Esvaziar playlist');
    clear.innerHTML = `${icon('trash')}<span>Esvaziar playlist</span>`;
    actions.appendChild(clear);
  }
  clear.disabled = !editor.querySelector('[data-playlist-item], [data-playlist-folder-item], [data-playlist-module-resource]');
  let removeSelected = actions.querySelector('[data-action="playlist-remove-selected"]');
  if (!removeSelected) {
    removeSelected = document.createElement('button');
    removeSelected.type = 'button';
    removeSelected.className = 'btn btn-danger playlist-remove-selected';
    removeSelected.dataset.action = 'playlist-remove-selected';
    removeSelected.title = 'Excluir itens selecionados da playlist';
    removeSelected.setAttribute('aria-label', 'Excluir itens selecionados da playlist');
    removeSelected.innerHTML = `${icon('trashSelected')}<span>Excluir selecionados</span>`;
    actions.appendChild(removeSelected);
  }
  const selectedRows = playlistSelectableRows(editor).filter((row) => row.classList.contains('is-selected'));
  removeSelected.hidden = selectedRows.length === 0;
  removeSelected.disabled = selectedRows.length === 0;
  const selectedLabel = translateText(`Excluir selecionados${selectedRows.length ? ` (${selectedRows.length})` : ''}`);
  const selectedText = removeSelected.querySelector('span');
  if (selectedText && selectedText.textContent !== selectedLabel) selectedText.textContent = selectedLabel;

  const groupToolbarActions = (key, label, selectors) => {
    let group = actions.querySelector(`[data-playlist-toolbar-group="${key}"]`);
    if (!group) {
      group = document.createElement('div');
      group.className = 'playlist-toolbar-group';
      group.dataset.playlistToolbarGroup = key;
      const caption = document.createElement('span');
      caption.className = 'playlist-toolbar-group-label';
      caption.textContent = translateText(label);
      group.append(caption);
      actions.append(group);
    }
    for (const selector of selectors) {
      const button = actions.querySelector(selector);
      if (button && button.parentElement !== group) group.append(button);
    }
  };
  groupToolbarActions('preview', 'Visualização', ['[data-action="techplay-module-new"]', '[data-action="techplay-module-edit"]', '[data-action="techplay-module-detach"]', '[data-action="playlist-tv-preview"]']);
  groupToolbarActions('secondary', 'Ações secundárias', ['[data-action="playlist-toggle-mode"]', '[data-action="playlist-toggle-progress-bar"]', '[data-action="playlist-clear"]', '[data-action="playlist-remove-selected"]']);
  const nameField = editor.querySelector('.playlist-name-field');
  if (nameField) {
    let toolbar = editor.querySelector('.playlist-toolbar-row');
    if (!toolbar) {
      toolbar = document.createElement('div');
      toolbar.className = 'playlist-toolbar-row';
      nameField.insertAdjacentElement('afterend', toolbar);
    }
    if (nameField.parentElement !== toolbar) toolbar.insertBefore(nameField, toolbar.firstChild);
    const save = toolbar.querySelector('[data-action="playlist-save"]');
    if (actions.parentElement !== toolbar) toolbar.insertBefore(actions, save || null);
  }
}
uiOnContentRender((root) => syncPlaylistClearControl(root), { immediate: true });
document.getElementById('content').addEventListener('click', (event) => {
  const row = event.target.closest?.('[data-playlist-items] > [data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-items] > [data-playlist-folder-item], [data-playlist-items] > [data-playlist-module-resource]');
  if (!row || event.target.closest('button, input, select, textarea, a, [data-action], .media-preview-trigger')) return;
  const rows = playlistSelectableRows(document);
  const index = rows.indexOf(row);
  if (index < 0) return;
  const toggle = event.ctrlKey || event.metaKey;
  if (event.shiftKey && playlistSelectionAnchor && rows.includes(playlistSelectionAnchor)) {
    const anchorIndex = rows.indexOf(playlistSelectionAnchor);
    const start = Math.min(anchorIndex, index);
    const end = Math.max(anchorIndex, index);
    rows.forEach((candidate, candidateIndex) => candidate.classList.toggle('is-selected', candidateIndex >= start && candidateIndex <= end));
  } else if (toggle) {
    row.classList.toggle('is-selected');
    playlistSelectionAnchor = row;
  } else {
    rows.forEach((candidate) => candidate.classList.remove('is-selected'));
    row.classList.add('is-selected');
    playlistSelectionAnchor = row;
  }
  syncPlaylistClearControl(document.getElementById('content'));
  event.preventDefault();
});
document.getElementById('content').addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a' || event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  const editor = event.target.closest('[data-playlist-editor]');
  const rows = playlistSelectableRows(editor);
  if (!editor || !rows.length) return;
  rows.forEach((row) => row.classList.add('is-selected'));
  playlistSelectionAnchor = rows[0];
  syncPlaylistClearControl(editor);
  event.preventDefault();
});
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action="playlist-clear"]');
  if (!target || target.disabled) return;
  const editor = target.closest('[data-playlist-editor]') || document.querySelector('[data-playlist-editor]');
  if (!editor || !editor.querySelector('[data-playlist-item], [data-playlist-folder-item], [data-playlist-module-resource]')
    || !confirm(translateText('Esvaziar playlist? Todos os itens serão removidos.'))) return;
  target.disabled = true;
  editor.inert = true;
  try {
    if (playlistDraftDirty) await savePlaylistEditor({ refresh: false });
    await playlistSaveQueue.catch(() => {});
    await request(`${playlistBase(editor.dataset.orgId)}/playlists/${encodeURIComponent(editor.dataset.playlistId)}/contents`, { method: 'DELETE' });
    playlistDraftRevision += 1;
    playlistDraftDirty = false;
    clearPreloadedRequestCache();
    await refreshPlaylistEditor();
    toast('Playlist esvaziada.');
  } catch (error) {
    toast(error.message || 'Não foi possível esvaziar a playlist.', true);
  } finally {
    editor.inert = false;
    target.disabled = false;
    syncPlaylistClearControl(document.getElementById('content'));
  }
}, false);
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action="playlist-remove-selected"]');
  if (!target || target.disabled) return;
  const editor = document.querySelector('[data-playlist-editor]');
  const rows = playlistSelectableRows(editor).filter((row) => row.classList.contains('is-selected'));
  if (!editor || !rows.length || !confirm(`Excluir ${rows.length} item${rows.length === 1 ? '' : 's'} selecionado${rows.length === 1 ? '' : 's'} da playlist?\n\nOs arquivos continuarão disponíveis na biblioteca.`)) return;
  target.disabled = true;
  rows.forEach((row) => {
    if (row.matches('[data-playlist-folder-item]')) playlistFolderBlockNodes(row).forEach((node) => node.remove());
    else {
      if (row.matches('[data-playlist-module-resource]')) {
        const removed = new Set(JSON.parse(editor.dataset.removedModuleItemIds || '[]'));
        removed.add(row.dataset.playlistModuleItemId);
        editor.dataset.removedModuleItemIds = JSON.stringify([...removed]);
      }
      row.remove();
    }
  });
  playlistSelectionAnchor = null;
  const list = editor.querySelector('[data-playlist-items]');
  if (list && !list.querySelector('[data-playlist-item], [data-playlist-folder-item], [data-playlist-module-resource]')) list.insertAdjacentHTML('beforeend', '<div class="playlist-items-empty" aria-hidden="true"></div>');
  renumberPlaylistItems();
  markPlaylistDraftChanged();
  syncPlaylistClearControl(document.getElementById('content'));
}, false);

function normalizeTopRightBackButtons(scope = document) {
  scope.querySelectorAll?.('.view-header .back-link').forEach((button) => {
    const header = button.closest('.view-header');
    if (!header) return;
    button.classList.add('top-right-back-button');
    if (button.parentElement !== header && !button.closest('.playlist-editor-actions, .playlist-editor-header-actions')) header.append(button);
  });
}
uiOnContentRender((root) => normalizeTopRightBackButtons(root), { immediate: true });

function canAccessTenantCustomApp() {
  return state.user?.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN' && Boolean(state.user.organizationId || state.organizationId);
}
function whiteLabelApiUrl(url) {
  if (!canAccessTenantCustomApp()) return url;
  return String(url)
    .replace(/^\/api\/admin\/organizations\/[^/]+\/white-label/, '/api/studio/white-label')
    .replace(/^\/api\/admin\/organizations\/[^/]+\/android-builds/, '/api/studio/android-builds')
    .replace(/^\/api\/admin\/android-builds/, '/api/studio/android-builds');
}
const originalWhiteLabelJson = wlJson;
wlJson = (url, options = {}) => originalWhiteLabelJson(whiteLabelApiUrl(url), options);


let tenantBrandingData = null;
let tenantBrandingInheritanceData = null;
let tenantBackgroundDirty = false;
let tenantBackgroundPendingFile = null;
let tenantBackgroundPendingPreviewUrl = '';
let tenantFaviconPendingFile = null;
let tenantFaviconPendingPreviewUrl = '';
let tenantDomainWizard = null;
let tenantDomainWizardDismissed = false;
let tenantDomainCurrent = null;
let tenantDomainWizardOrganizationId = '';
let tenantOrganizationDomains = [];
let tenantDomainPlatform = 'grupotec.dev.br';
let tenantDomainAvailabilityTimer = 0;
let tenantDomainAvailabilitySequence = 0;
let tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };

function isTenantPlatformSubdomain(hostname) {
  const normalized = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  const suffix = String(tenantDomainPlatform || 'grupotec.dev.br').trim().toLowerCase();
  return normalized.endsWith(`.${suffix}`) && normalized.split('.').length === suffix.split('.').length + 1;
}
function tenantPlatformSubdomainPrefix(hostname) {
  if (!isTenantPlatformSubdomain(hostname)) return '';
  return String(hostname).slice(0, -(String(tenantDomainPlatform).length + 1));
}
