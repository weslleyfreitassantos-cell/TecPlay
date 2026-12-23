LANGUAGE_TRANSLATIONS.en['Excluir empresa'] = 'Delete company';
LANGUAGE_TRANSLATIONS.es['Excluir empresa'] = 'Eliminar empresa';
LANGUAGE_TRANSLATIONS.en['Empresa excluída.'] = 'Company deleted.';
LANGUAGE_TRANSLATIONS.es['Empresa excluída.'] = 'Empresa eliminada.';
LANGUAGE_TRANSLATIONS.en['A empresa será removida da lista. Empresas com dados vinculados precisam ser desvinculadas antes da exclusão.'] = 'The company will be removed from the list. Linked data must be detached before deletion.';
LANGUAGE_TRANSLATIONS.es['A empresa será removida da lista. Empresas com dados vinculados precisam ser desvinculadas antes da exclusão.'] = 'La empresa se eliminará de la lista. Los datos vinculados deben desvincularse antes de eliminarla.';
LANGUAGE_TRANSLATIONS.en['Não é possível excluir uma empresa com usuários, licenças, telas, subempresas ou conteúdos vinculados.'] = 'A company with linked users, licenses, screens, subsidiaries or content cannot be deleted.';
LANGUAGE_TRANSLATIONS.es['Não é possível excluir uma empresa com usuários, licenças, telas, subempresas ou conteúdos vinculados.'] = 'No se puede eliminar una empresa con usuarios, licencias, pantallas, subempresas o contenido vinculados.';
function selectedOperationsCompany() {
  if (state.user?.role !== 'SUPER_ADMIN') return null;
  try {
    const saved = JSON.parse(localStorage.getItem(`tecplay-scoped-organization-${state.user.id}`) || 'null');
    return saved?.id && saved.id !== 'all' ? { id: String(saved.id), name: saved.name || '' } : null;
  } catch (_) { return null; }
}
LANGUAGE_TRANSLATIONS.en['Selecione uma empresa'] = 'Select a company';
LANGUAGE_TRANSLATIONS.es['Selecione uma empresa'] = 'Selecciona una empresa';
function companySelectionRequired() {
  return `<section class="panel"><div class="empty"><strong>${escapeHtml(translateText('Selecione uma empresa'))}</strong><button type="button" class="btn btn-primary" data-action="select-operations-company">${icon('search')}${escapeHtml(translateText('Selecionar empresa'))}</button></div></section>`;
}
document.addEventListener('click', event => {
  if (!event.target.closest('[data-action="select-operations-company"]')) return;
  document.getElementById('companySwitcherTrigger')?.click();
});
const baseShowAppWithCompanyPicker = showApp;
showApp = async function showAppWithCompanyPicker() {
  if (state.user?.role === 'SUPER_ADMIN' && state.view !== 'organizations' && !state.organizationId) {
    try { const saved = JSON.parse(localStorage.getItem(`tecplay-scoped-organization-${state.user.id}`) || 'null'); if (saved?.id) { state.organizationId = saved.id; state.organizationName = saved.name || ''; state.playlistOrganizationId = saved.id; } } catch (_) {}
  }
  if (state.user && state.user.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN' && state.user.organizationRootId && state.organizationId === state.user.organizationRootId) {
    try {
      const linked = await requestCached('/api/org/children');
      if ((linked.organizations || []).length > 0) { state.organizationId = null; state.organizationName = ''; state.view = 'organizations'; }
    } catch (_) { /* a failed optional lookup must not block login */ }
  }
  document.getElementById('appShell')?.classList.toggle('company-picker-mode', shouldUseCompanyPickerShell());
  syncActiveCompanySwitcherAvatar();
  const result = await baseShowAppWithCompanyPicker();
  refreshUserProfileHeader();
  return result;
};
const refreshProfileHeaderBase = refreshUserProfileHeader;
refreshUserProfileHeader = function refreshProfileMenuData() {
  refreshProfileHeaderBase();
  const storeLink = document.querySelector('[data-profile-view="store"]');
  const storeSection = storeLink?.closest('[data-profile-menu-section="company"]');
  const storeAllowed = canAccessTecPlayStore();
  if (storeLink) storeLink.hidden = !storeAllowed;
  if (storeSection) storeSection.classList.toggle('hidden', !storeAllowed);
};
document.getElementById('userProfileTrigger')?.addEventListener('click', (event) => { event.stopPropagation(); const menu = document.getElementById('userProfileMenu'); const open = menu?.classList.toggle('is-open'); if (open) applyTheme(document.documentElement.dataset.theme); event.currentTarget.setAttribute('aria-expanded', String(Boolean(open))); });
document.getElementById('userProfileMenu')?.addEventListener('click', (event) => { const button = event.target.closest('[data-profile-view]'); if (!button) return; event.preventDefault(); document.getElementById('userProfileMenu')?.classList.remove('is-open'); document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false'); void navigateAppView(button); });
document.getElementById('userProfileMenu')?.addEventListener('click', (event) => { const button = event.target.closest('[data-action="open-system-colors"]'); if (!button) return; event.preventDefault(); document.getElementById('userProfileMenu')?.classList.remove('is-open'); document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false'); state.view = 'system-colors'; void renderViewQueued(); });
document.addEventListener('click', (event) => { if (!event.target.closest('.user-profile-wrap')) { document.getElementById('userProfileMenu')?.classList.remove('is-open'); document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false'); } const action = event.target.closest('[data-action]')?.dataset.action; if (action === 'profile-logout') document.getElementById('logoutBtn')?.click(); if (action === 'edit-profile') toast('A edição do perfil será disponibilizada nesta área.'); });
document.addEventListener('click', async (event) => { const target = event.target.closest('[data-action="go-overview"]'); if (!target) return; event.preventDefault(); state.organizationId = null; state.organizationName = ''; state.view = 'overview'; document.getElementById('appShell')?.classList.remove('company-picker-mode'); await renderView(); });
const baseRenderViewWithPickerShell = renderView;
renderView = async function renderViewWithPickerShell() {
  if (state.user?.role === 'SUPER_ADMIN' && state.view === 'custom-app' && !state.organizationId) {
    setHeader(); renderNav();
    document.getElementById('content').innerHTML = companySelectionRequired();
    return;
  }
  if (state.user?.role === 'SUPER_ADMIN' && ['terminals', 'activations', 'playlists', 'contents'].includes(state.view)) {
    const company = selectedOperationsCompany();
    state.organizationId = company?.id || null;
    state.organizationName = company?.name || '';
    state.playlistOrganizationId = company?.id || null;
    if (!company) {
      setHeader();
      renderNav();
      document.getElementById('content').innerHTML = companySelectionRequired();
      return;
    }
  }
  if (state.user?.role === 'SUPER_ADMIN' && state.view !== 'organizations' && !state.organizationId) { try { const saved = JSON.parse(localStorage.getItem(`tecplay-scoped-organization-${state.user.id}`) || 'null'); if (saved?.id) { state.organizationId = saved.id; state.organizationName = saved.name || ''; state.playlistOrganizationId = saved.id; } } catch (_) {} }
  document.getElementById('appShell')?.classList.toggle('company-picker-mode', shouldUseCompanyPickerShell());
  const renderGeneration = activeRenderGeneration;
  const result = await baseRenderViewWithPickerShell();
  const linkedCards = document.querySelectorAll('.linked-company-card [data-company-avatar]');
  linkedCards.forEach(avatar => {
    const source = avatar.querySelector('img')?.getAttribute('src');
    if (source) showCompanyAvatarLogo(avatar, source);
  });
  if (linkedCards.length) preloadCompanyAvatars([...linkedCards].map(avatar => ({ id: avatar.dataset.companyAvatar })));
  if (renderGeneration === renderViewGeneration && typeof refreshUserProfileHeader === 'function') refreshUserProfileHeader();
  return result;
};
function profileStorageKey() { return `tecplay-profile-${state.user?.id || state.user?.email || 'current'}`; }
function readUserProfile() { const serverProfile = state.user ? { name: state.user.name || '', avatar: state.user.avatar || '' } : {}; try { const local = JSON.parse(localStorage.getItem(profileStorageKey()) || sessionStorage.getItem(profileStorageKey()) || '{}'); return { ...local, ...serverProfile, avatar: serverProfile.avatar || local.avatar || '' }; } catch (_) { return serverProfile; } }
function refreshUserProfileHeader() { const profile = readUserProfile(); const name = String(profile.name || state.user?.name || '').trim(); const avatar = document.querySelector('[data-user-avatar]'); const nameNode = document.getElementById('userName'); const companyNode = document.querySelector('[data-division-current]'); if (nameNode) nameNode.textContent = name; if (companyNode) companyNode.textContent = state.organizationName || state.user?.organizationName || ''; syncActiveCompanySwitcherAvatar(); if (avatar) { avatar.textContent = name ? name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() : 'DL'; avatar.style.backgroundImage = profile.avatar ? `url("${profile.avatar}")` : ''; avatar.style.backgroundSize = 'cover'; avatar.style.backgroundPosition = 'top center'; avatar.style.color = profile.avatar ? 'transparent' : ''; } if (state.user && profile.avatar && !state.user.avatar && !state.user._profileMigrated) { state.user._profileMigrated = true; void request('/api/auth/profile', { method: 'PATCH', body: JSON.stringify({ name: name || state.user.name || 'Usuário', avatar: profile.avatar }) }).then((result) => { if (result.user) state.user = result.user; }).catch(() => {}); } }
function openProfileEditor() { const profile = readUserProfile(); const preview = profile.avatar ? `<img data-profile-preview src="${escapeHtml(profile.avatar)}" alt="Prévia da foto do perfil">` : '<span data-profile-preview-placeholder>DL</span>'; openModal('Configurações do usuário', `<div class="profile-editor"><div class="profile-avatar-preview">${preview}</div><div class="field"><label>Nome</label><input name="profileName" value="${escapeHtml(profile.name || state.user?.name || '')}" required maxlength="120"></div><div class="field"><label>Senha atual</label><input name="currentPassword" type="password" autocomplete="current-password"></div><div class="field"><label>Nova senha</label><input name="newPassword" type="password" autocomplete="new-password" minlength="3"></div><div class="field"><label>Foto</label><input name="avatar" type="file" accept="image/png,image/jpeg,image/webp"><small class="muted-copy">Escolha uma foto quadrada para aparecer no cabeçalho.</small></div></div>`, 'Salvar configurações', async (form) => { const file = form.get('avatar'); let avatar = profile.avatar || ''; if (file instanceof File && file.size) avatar = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); }); const name = String(form.get('profileName') || '').trim(); if (form.get('newPassword')) await request('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: form.get('currentPassword'), password: form.get('newPassword') }) }); const savedUser = await request('/api/auth/profile', { method: 'PATCH', body: JSON.stringify({ name, avatar }) }); state.user = savedUser.user || { ...state.user, name, avatar }; try { localStorage.setItem(profileStorageKey(), JSON.stringify({ name, avatar })); } catch (_) {} refreshUserProfileHeader(); toast('Configurações do usuário salvas.'); }); }
document.addEventListener('click', (event) => { const target = event.target.closest('[data-action="edit-profile"]'); if (!target) return; event.preventDefault(); event.stopImmediatePropagation(); document.getElementById('userProfileMenu')?.classList.remove('is-open'); document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false'); openProfileEditor(); }, true);
document.getElementById('modalRoot')?.addEventListener('change', (event) => { const input = event.target.closest('input[name="avatar"]'); const preview = document.querySelector('[data-profile-preview]'); if (!input || !preview || !input.files?.[0]) return; const reader = new FileReader(); reader.onload = () => { preview.src = String(reader.result); preview.hidden = false; document.querySelector('[data-profile-preview-placeholder]')?.remove(); }; reader.readAsDataURL(input.files[0]); });
queueMicrotask(() => refreshUserProfileHeader());
document.addEventListener('click', async (event) => { const button = event.target.closest('[data-action="open-company-picker"]'); if (!button) return; event.preventDefault(); event.stopImmediatePropagation(); state.programmingExpanded = false; state.contentsExpanded = false; if (state.user?.role === 'TENANT_ADMIN' && state.user.organizationRootId && state.user.organizationId !== state.user.organizationRootId) { try { const switched = await request('/api/org/switch', { method: 'POST', body: JSON.stringify({ organizationId: state.user.organizationRootId }) }); state.user = switched.user; await loadAndApplySystemPalette(); } catch (error) { toast(error.message, true); return; } } state.organizationId = null; state.organizationName = ''; state.organizationTab = 'summary'; state.view = 'organizations'; document.getElementById('appShell')?.classList.add('company-picker-mode'); document.getElementById('content')?.replaceChildren(); try { localStorage.removeItem(`tecplay-scoped-organization-${state.user?.id || ''}`); } catch (_) {} await loadAndApplySystemPalette(); void renderViewQueued(); }, true);

// Keep the selected company as the active scope while navigating the application.
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action="go-overview"]');
  if (!button || !state.organizationId) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  state.view = 'overview';
  void renderView();
}, true);
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action="open-company-picker"]');
  if (!button) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  state.programmingExpanded = false; state.contentsExpanded = false;
  state.organizationId = null; state.organizationName = ''; state.organizationTab = 'summary'; state.view = 'organizations';
  try { localStorage.removeItem(`tecplay-scoped-organization-${state.user?.id || ''}`); } catch (_) {}
  void renderViewQueued();
}, true);

async function loadOrganizationChildrenPicker() {
  const cachedOrganizations = organizationChildrenCache.get(state.organizationId);
  const data = cachedOrganizations ? { organizations: cachedOrganizations } : await request(`/api/admin/organizations/${encodeURIComponent(state.organizationId)}/children`);
  const childOrganizations = data.organizations || [];
  if (!cachedOrganizations) organizationChildrenCache.set(state.organizationId, childOrganizations);
  const organizations = [{ id: state.organizationId, name: state.organizationName || 'Empresa', isParent: true }, ...childOrganizations];
  return `<div class="linked-companies-page"><div class="view-header"><div><h2>Escolha uma empresa</h2><p>Selecione a empresa que você deseja administrar nesta empresa.</p></div><div class="view-actions"><button type="button" class="btn btn-ghost" data-action="organization-picker-back">← Voltar</button></div></div><div class="linked-companies-grid">${organizations.map((organization) => { const name = escapeHtml(organization.name || 'Empresa'); const action = organization.isParent ? 'organization-parent-select' : 'organization-child-select'; const label = organization.isParent ? 'Empresa' : 'Subempresa'; return `<article class="linked-company-card"><div class="linked-company-cover"><span class="linked-company-badge">${label}</span></div><div class="linked-company-body">${companyAvatarMarkup(organization, 'linked-company-avatar')}<h3>${name}</h3><p>BR&nbsp;&nbsp;Brasil</p><div class="linked-company-meta"><span>● Ativa</span><span>${organization.total_licenses || 0} licenças</span></div><button type="button" class="btn btn-secondary" data-action="${action}" data-id="${escapeHtml(organization.id)}" data-name="${name}">Selecionar empresa</button></div></article>`; }).join('')}</div></div>`;
}
document.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action="organization-detail"]');
  if (!target || state.user?.role !== 'SUPER_ADMIN') return;
  event.preventDefault(); event.stopImmediatePropagation();
  const parentId = target.dataset.id; const parentName = target.dataset.name || '';
  try {
    const children = organizationChildrenCache.has(parentId) ? organizationChildrenCache.get(parentId) : (await request(`/api/admin/organizations/${encodeURIComponent(parentId)}/children`)).organizations || [];
    if (!children.length) { state.organizationId = parentId; state.organizationName = parentName; state.organizationTab = 'summary'; state.view = 'overview'; state.playlistOrganizationId = parentId; try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id: parentId, name: parentName })); } catch (_) {} return void renderView(); }
    state.organizationId = parentId; state.organizationName = parentName; state.organizationTab = 'children'; state.view = 'organizations'; void renderView();
  } catch (error) { toast(error.message, true); }
}, true);

function bindDirectSamCompanyTrigger() {
  const button = document.getElementById('companySwitcherTrigger');
  if (!button || button.dataset.samDirectBound) return;
  button.dataset.samDirectBound = 'true';
  button.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const root = document.querySelector('[data-company-switcher]');
    const menu = document.getElementById('companySwitcherMenu');
    const open = !root?.classList.contains('is-open');
    root?.classList.toggle('is-open', open);
    if (menu) menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) await loadSamCompanySwitcherOptions();
  });
}
bindDirectSamCompanyTrigger();
new MutationObserver(bindDirectSamCompanyTrigger).observe(document.body, { childList: true, subtree: true });

// Add an individual logo field to the user modal without changing other profile forms.
function enhanceOrganizationUserModal() {
  const form = document.querySelector('form.modal');
  if (!form || !/Novo usuário|Editar usuário/.test(document.querySelector('.modal h2,.modal h3')?.textContent || '') || form.querySelector('[name="avatar"]')) return;
  const field = document.createElement('div');
  field.className = 'field';
  field.innerHTML = '<label>Logo do usuário</label><input type="file" accept="image/png,image/jpeg,image/webp"><input type="hidden" name="avatar"><small class="muted-copy">Logo individual exibida no perfil deste usuário.</small>';
  const file = field.querySelector('input[type="file"]');
  const hidden = field.querySelector('[name="avatar"]');
  file.addEventListener('change', () => { const selected = file.files?.[0]; if (!selected) return; const reader = new FileReader(); reader.onload = () => { hidden.value = String(reader.result || ''); }; reader.readAsDataURL(selected); });
  form.querySelector('[name="password"]')?.closest('.field')?.before(field);
}
new MutationObserver(enhanceOrganizationUserModal).observe(document.body, { childList: true, subtree: true });
document.addEventListener('click', async (event) => {
  const back = event.target.closest('[data-action="organization-picker-back"]');
  if (back) {
    event.preventDefault(); event.stopImmediatePropagation(); state.organizationId = null; state.organizationName = ''; state.organizationTab = 'summary'; state.view = 'organizations'; try { localStorage.removeItem(`tecplay-scoped-organization-${state.user?.id || ''}`); } catch (_) {} void renderViewQueued(); return;
  }
  const target = event.target.closest('[data-action="organization-child-select"], [data-action="organization-parent-select"]');
  if (!target) return;
  event.preventDefault(); event.stopImmediatePropagation();
  state.organizationId = target.dataset.id; state.organizationName = target.dataset.name || ''; state.organizationTab = 'summary'; state.view = 'overview'; state.playlistOrganizationId = state.organizationId;
  try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id: state.organizationId, name: state.organizationName })); } catch (_) {}
  await loadPublicBranding();
  await renderView();
}, true);



async function loadOrganizationSettingsScreen() { const orgId = state.organizationId || state.user?.organizationId; if (!orgId) return '<div class="empty">Nenhuma empresa selecionada.</div>'; const orgName = state.organizationName || state.user?.organizationName || 'Empresa selecionada'; const data = await request(`/api/organizations/${encodeURIComponent(orgId)}/users`); const users = data.users || []; const roleLabel = role => role === 'ADMIN' ? 'Administrador' : role === 'EDITOR' ? 'Editor' : 'Editor'; const rows = users.map(user => `<tr><td><strong>${escapeHtml(user.name)}</strong></td><td>${escapeHtml(user.email)}</td><td>${roleLabel(user.role)}</td><td>${badge(user.status)}</td><td><button type="button" class="btn btn-ghost organization-user-edit-button" data-action="target-edit-user" data-id="${escapeHtml(user.id)}" data-name="${escapeHtml(user.name)}" data-email="${escapeHtml(user.email)}" data-role="${escapeHtml(user.role)}" data-status="${escapeHtml(user.status)}">${icon('edit')}Editar</button></td></tr>`).join(''); return `<div class="view-header"><div><h2>Usuários</h2><p>Usuários e níveis de acesso de <strong>${escapeHtml(orgName)}</strong>.</p></div><button class="btn btn-primary" data-action="target-new-user">${icon('plus')}Novo usuário</button></div><section class="panel organization-settings-panel"><div class="panel-header"><div><h3>Usuários da empresa</h3><small>Esses acessos pertencem somente à empresa selecionada.</small></div><span>${countLabel(users.length, 'usuário', 'usuários')}</span></div>${rows ? `<div class="table-wrap"><table class="organization-users-table"><thead><tr><th>Nome</th><th>E-mail</th><th>Nível de acesso</th><th>Status</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">Nenhum usuário cadastrado para esta empresa.</div>'}</section>`; }

const renderViewBeforeOrganizationSettings = renderView;
renderView = async function renderViewWithOrganizationSettings() {
  if (state.view === 'organization-settings' && state.user?.role === 'TENANT_ADMIN' && state.user?.organizationRole !== 'ADMIN') {
    state.view = 'overview';
    toast('Somente o administrador da empresa pode acessar Administração.', true);
    return renderViewBeforeOrganizationSettings();
  }
  if (state.view === 'organization-settings' && !(state.organizationId || state.platformAdminOrganizationId || state.user?.organizationId || state.user?.organizationRootId)) {
    state.view = 'organizations';
    return renderViewBeforeOrganizationSettings();
  }
  if (state.view === 'organization-settings') {
    const renderGeneration = activeRenderGeneration;
    setHeader(); renderNav(); setLoading();
    try {
      const html = await loadOrganizationSettingsScreen();
      if (renderGeneration !== renderViewGeneration) return;
      document.getElementById('content').innerHTML = html;
    } catch (error) {
      if (renderGeneration !== renderViewGeneration) return;
      if (error.status === 401) return showLogin();
      renderViewLoadError(error);
    }
    return;
  }
  return renderViewBeforeOrganizationSettings();
};
function organizationUsersPath(orgId) { return state.user?.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}/users` : '/api/org/users'; }
function canLinkExistingOrganizationUser(user) {
  return user?.role === 'SUPER_ADMIN' || (user?.role === 'TENANT_ADMIN' && user.organizationRole === 'ADMIN' && Boolean(user.organizationRootId));
}
function openLinkExistingOrganizationUser() {
  if (!canLinkExistingOrganizationUser(state.user)) return;
  const orgId = state.organizationId || state.user?.organizationId;
  const admin = state.user?.role === 'SUPER_ADMIN';
  const base = admin ? `/api/organizations/${encodeURIComponent(orgId)}` : '/api/org/users';
  const listPath = admin ? `${base}/available-users` : `${base}/available`;
  const linkPath = admin ? `${base}/users/link` : `${base}/link`;
  request(listPath).then(data => {
    const users = data.users || [];
    if (!users.length) { toast('Não há contas disponíveis para vincular a esta empresa.'); return; }
    const rows = users.map(user => {
      const companies = Array.isArray(user.organization_names) ? user.organization_names : [];
      return `<div class="user-link-option" data-user-link-option>
        <label class="user-link-choice"><input type="checkbox" name="userId" value="${escapeHtml(user.id)}">
        <span class="user-link-person"><strong>${escapeHtml(user.name)}</strong><small>${escapeHtml(user.email)}</small></span></label>
        ${companies.length ? `<div class="user-link-companies"><span>Empresas vinculadas</span><div>${companies.slice(0,3).map(name=>`<span class="user-link-company">${escapeHtml(name)}</span>`).join('')}</div>${companies.length>3 ? `<details><summary><span>Ver todas as empresas</span> (${companies.length})</summary><ul>${companies.map(name=>`<li>${escapeHtml(name)}</li>`).join('')}</ul></details>` : ''}</div>` : ''}
      </div>`;
    }).join('');
    openModal('Vincular usuário existente', `<div class="user-link-picker">
      <div class="user-link-controls">
        <div class="field"><label for="existing-user-search">Buscar por nome ou e-mail</label><input id="existing-user-search" type="search" placeholder="Digite para filtrar" autocomplete="off"></div>
        <div class="field"><label for="user-link-role">Nível de acesso nesta empresa</label><select id="user-link-role" name="role"><option value="ADMIN">Administrador</option><option value="EDITOR" selected>Editor</option></select><small class="muted-copy">Administrador: gerencia usuários, telas e a empresa. Editor: cuida de mídias e playlists.</small></div>
      </div>
      <div class="user-link-list-heading"><strong>Usuários disponíveis</strong><span><b data-user-link-count>0</b> selecionados</span></div>
      <div class="user-link-list">${rows}</div><p class="hidden muted-copy" data-user-link-empty>Nenhum usuário encontrado.</p>
    </div>`, 'Vincular', async form => {
      const ids = form.getAll('userId');
      if (!ids.length) { toast('Selecione um usuário.', true); return false; }
      let linked = 0;
      for (const userId of ids) {
        try {
          await request(linkPath, { method:'POST', body:JSON.stringify({userId, role:form.get('role')}) });
          linked++;
          const input = [...document.querySelectorAll('.user-link-choice input')].find(item=>item.value===userId);
          input?.closest('[data-user-link-option]')?.remove();
        } catch (error) {
          toast(error.message || 'Não foi possível vincular o usuário.', true);
          updateUserLinkCount();
          return false;
        }
      }
      toast(linked === 1 ? 'Usuário vinculado à empresa.' : 'Usuários vinculados à empresa.');
    }, 'btn-primary', 'user-link-modal');
    const modal = document.getElementById('activeModal');
    const search = modal.querySelector('#existing-user-search');
    search.addEventListener('input', () => {
      const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
      const query = normalize(search.value);
      const options = [...modal.querySelectorAll('[data-user-link-option]')];
      for (const option of options) option.hidden = !normalize(option.textContent).includes(query);
      modal.querySelector('[data-user-link-empty]').classList.toggle('hidden', options.some(option=>!option.hidden));
    });
    modal.addEventListener('change', updateUserLinkCount);
  }).catch(error=>toast(error.message || 'Não foi possível carregar os usuários.', true));
}
function updateUserLinkCount() {
  const modal=document.getElementById('activeModal');
  const count=modal?.querySelector('[data-user-link-count]');
  if(count) count.textContent=String(modal.querySelectorAll('.user-link-choice input:checked').length);
}
function openScopedOrganizationUserEdit(user) { const orgId = state.organizationId || state.user?.organizationId; openModal('Editar usuário', `<div class="field"><label>Nome</label><input name="name" required maxlength="120" value="${escapeHtml(user.name || '')}"></div><div class="field"><label>Usuário ou e-mail</label><input name="email" type="text" maxlength="160" required value="${escapeHtml(user.email || '')}"></div><div class="field"><label>Nova senha</label><input name="password" type="password" minlength="3" placeholder="Deixe em branco para manter a atual"></div><div class="field"><label>Nível de acesso</label><select name="role"><option value="ADMIN" ${user.role === 'ADMIN' ? 'selected' : ''}>Administrador</option><option value="EDITOR" ${user.role === 'EDITOR' || user.role === 'VIEWER' ? 'selected' : ''}>Editor</option></select><small class="muted-copy">Administrador: gerencia usuários, telas e a empresa. Editor: cuida de mídias e playlists.</small></div><div class="field"><label>Status</label><select name="status"><option value="ACTIVE" ${user.status === 'ACTIVE' ? 'selected' : ''}>Ativo</option><option value="SUSPENDED" ${user.status === 'SUSPENDED' ? 'selected' : ''}>Suspenso</option></select></div>`, 'Salvar alterações', async (form) => { const path = state.user?.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}/users/${encodeURIComponent(user.id)}` : `/api/org/users/${encodeURIComponent(user.id)}`; await request(path, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(form.entries())) }); toast('Usuário atualizado.'); }); }
async function removeScopedOrganizationUser(user) { const orgName = state.organizationName || state.user?.organizationName || 'esta empresa'; if (!window.confirm(`Remover ${user.name || 'este usuário'} de ${orgName}? Se não houver outros acessos, a conta será excluída. Os acessos a outras empresas serão preservados.`)) return; const orgId = state.organizationId || state.user?.organizationId; const path = state.user?.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}/users/${encodeURIComponent(user.id)}` : `/api/org/users/${encodeURIComponent(user.id)}`; try { await request(path, { method: 'DELETE' }); toast('Acesso removido desta empresa.'); await renderView(); } catch (error) { toast(error.message || 'Não foi possível remover o acesso.', true); } }
document.getElementById('content')?.addEventListener('click', (event) => { const target = event.target.closest('[data-action]'); if (!target) return; if (/^target-/.test(target.dataset.action)) state.organizationId = state.organizationId || state.user?.organizationId || ''; if (!state.organizationId) return; if (target.dataset.action === 'target-link-existing-user') { event.preventDefault(); event.stopImmediatePropagation(); openLinkExistingOrganizationUser(); } else if (target.dataset.action === 'target-new-user') { event.preventDefault(); event.stopImmediatePropagation(); openModal('Novo usuário', '<div class="field"><label>Nome</label><input name="name" required></div><div class="field"><label>Usuário ou e-mail</label><input name="email" type="text" maxlength="160" required></div><div class="field"><label>Senha (opcional)</label><input name="password" type="password" minlength="3"><small class="muted-copy">Em branco, você recebe um link para a pessoa criar a própria senha.</small></div><div class="field"><label>Nível de acesso</label><select name="role"><option value="ADMIN">Administrador</option><option value="EDITOR" selected>Editor</option></select><small class="muted-copy">Administrador: gerencia usuários, telas e a empresa. Editor: cuida de mídias e playlists.</small></div>', 'Criar', async (form) => { const created = await request(organizationUsersPath(state.organizationId), { method: 'POST', body: JSON.stringify(Object.fromEntries(form.entries())) }); showAccessLink(created.accessPath); toast('Usuário criado.'); }); } else if (target.dataset.action === 'target-edit-user') { event.preventDefault(); event.stopImmediatePropagation(); openScopedOrganizationUserEdit({ id: target.dataset.id, name: target.dataset.name, email: target.dataset.email, role: target.dataset.role, status: target.dataset.status }); } else if (target.dataset.action === 'target-delete-user') { event.preventDefault(); event.stopImmediatePropagation(); void removeScopedOrganizationUser({ id: target.dataset.id, name: target.dataset.name }); } }, true);
loadOrganizationSettingsScreen = async function loadOrganizationSettingsScreenScoped() { const orgId = state.organizationId || state.user?.organizationId; if (!orgId) return '<div class="empty">Nenhuma empresa selecionada.</div>'; const orgName = state.organizationName || state.user?.organizationName || 'Empresa selecionada'; const filter = state.organizationUserLifecycleStatus || 'ACTIVE'; const data = await request(organizationUsersPath(orgId) + (filter ? '?status=' + filter : '')); const users = data.users || []; const roleLabel = role => role === 'ADMIN' ? 'Administrador' : role === 'EDITOR' ? 'Editor' : 'Editor'; const rows = users.map(user => `<tr><td><strong>${escapeHtml(user.name)}</strong>${user.company_names?.length ? `<small class="organization-user-company">${user.company_names.map(escapeHtml).join(' · ')}</small>` : ''}</td><td>${escapeHtml(user.email)}</td><td>${roleLabel(user.role)}</td><td>${user.status === 'DELETED' ? '<span class="badge">' + escapeHtml(translateText('Excluído')) + '</span>' : badge(user.status)}</td><td><div class="organization-user-actions">${user.status === 'DELETED' ? `<button type="button" class="btn btn-ghost" data-action="target-restore-user" data-id="${escapeHtml(user.id)}">${icon('play')}${escapeHtml(translateText('Restaurar'))}</button>` : `<button type="button" class="btn btn-ghost organization-user-edit-button" data-action="target-edit-user" data-id="${escapeHtml(user.id)}" data-name="${escapeHtml(user.name)}" data-email="${escapeHtml(user.email)}" data-role="${escapeHtml(user.role)}" data-status="${escapeHtml(user.status)}">${icon('edit')}Editar</button> <button type="button" class="btn btn-ghost icon-btn organization-user-delete-button" title="Excluir usuário desta empresa" aria-label="Excluir ${escapeHtml(user.name)} desta empresa" data-action="target-delete-user" data-id="${escapeHtml(user.id)}" data-name="${escapeHtml(user.name)}">${icon('trash')}</button>`}</div></td></tr>`).join(''); return `<div class="view-header"><div><h2>Usuários</h2><p>Usuários e níveis de acesso de <strong>${escapeHtml(orgName)}</strong>.</p></div><div class="view-actions">${canLinkExistingOrganizationUser(state.user) ? `<button class="btn btn-secondary" data-action="target-link-existing-user">${icon('users')}Vincular usuário existente</button>` : ''}<button class="btn btn-primary" data-action="target-new-user">${icon('plus')}Novo usuário</button></div></div><section class="panel organization-settings-panel"><div class="panel-header"><div><h3>Usuários da empresa</h3><small>Esses acessos pertencem somente à empresa selecionada.</small></div><div class="organization-user-filters"><label class="sidebar-menu-search organization-user-search"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg><input type="search" data-organization-user-search placeholder="Buscar usuário" aria-label="Buscar usuário" autocomplete="off"></label>${lifecycleFilter('users',filter)}</div></div>${rows ? `<div class="table-wrap"><table class="organization-users-table"><thead><tr><th>Nome</th><th>E-mail</th><th>Nível de acesso</th><th>Status</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table></div><div class="empty hidden" data-organization-user-empty>Nenhum usuário encontrado.</div>` : '<div class="empty">Nenhum usuário cadastrado para esta empresa.</div>'}</section>`; };
function restoreSamCompanySwitcher() { const button = document.getElementById('companySwitcherTrigger'); if (button && button.dataset.action === 'open-company-picker') button.dataset.action = 'open-company-picker-dropdown'; }
// Only restore a logo after the current session identifies the user and company.
const COMPANY_AVATAR_STORAGE_PREFIX = 'tecplay-company-avatar:v2:';
const companyAvatarRequests = new WeakMap();
function companyAvatarStorageKey(id, userId = state.user?.id) {
  return userId && id ? COMPANY_AVATAR_STORAGE_PREFIX + encodeURIComponent(userId) + ':' + encodeURIComponent(id) : '';
}
function readCompanyAvatar(id) {
  const key = companyAvatarStorageKey(id);
  if (!key) return null;
  try {
    const entry = JSON.parse(localStorage.getItem(key) || 'null');
    return entry?.src?.startsWith('data:image/png;base64,') ? entry : null;
  } catch (_) { return null; }
}
function forgetCompanyAvatar(id) {
  const key = companyAvatarStorageKey(id);
  if (key) try { localStorage.removeItem(key); } catch (_) {}
}
function rememberCompanyAvatar(id, version, image) {
  const key = companyAvatarStorageKey(id);
  if (!key || !image?.naturalWidth || !image.naturalHeight) return;
  try {
    // Keep enough pixels for high-DPI displays and larger company cards.
    const scale = Math.min(1, 1536 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const bounds = typeof logoAlphaBounds === 'function'
      ? logoAlphaBounds(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
      : null;
    let output = canvas;
    if (bounds && (bounds.width < canvas.width || bounds.height < canvas.height)) {
      output = document.createElement('canvas');
      output.width = bounds.width;
      output.height = bounds.height;
      output.getContext('2d').drawImage(canvas, bounds.left, bounds.top, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
    }
    const entry = JSON.stringify({ version: version || '', src: output.toDataURL('image/png'), saved: Date.now() });
    try { localStorage.setItem(key, entry); }
    catch (_) {
      // Bound storage to this user's logos and retain the most recent entries.
      const prefix = COMPANY_AVATAR_STORAGE_PREFIX + encodeURIComponent(state.user.id) + ':';
      const keys = Object.keys(localStorage).filter(k => k.startsWith(prefix) && k !== key);
      keys.sort((a, b) => {
        try { return (JSON.parse(localStorage.getItem(a))?.saved || 0) - (JSON.parse(localStorage.getItem(b))?.saved || 0); }
        catch (_) { return 0; }
      });
      for (const old of keys) {
        localStorage.removeItem(old);
        try { localStorage.setItem(key, entry); return; } catch (_) {}
      }
    }
  } catch (_) { /* Storage may be disabled or full. */ }
}
function clearRememberedCompanyAvatars(userId) {
  if (!userId) return;
  try {
    const prefix = COMPANY_AVATAR_STORAGE_PREFIX + encodeURIComponent(userId) + ':';
    Object.keys(localStorage).filter(key => key.startsWith(prefix)).forEach(key => localStorage.removeItem(key));
  } catch (_) {}
}
// A exibição não depende da disponibilidade ou da quota do localStorage.
const companyAvatarMemory = new Map();
const companyAvatarDirectory = new Map();
function clearCompanyAvatarMemory() {
  for (const entry of companyAvatarMemory.values()) URL.revokeObjectURL(entry.src);
  companyAvatarMemory.clear();
  companyAvatarDirectory.clear();
  companyAvatarWarmRequests.clear();
}
function companyAvatarSource(id, branding = organizationBrandingCache.get(id)) {
  const directory = companyAvatarDirectory.get(String(id));
  const version = directory?.version || branding?.version || '';
  const memory = companyAvatarMemory.get(String(id));
  if (memory && (!version || memory.version === version)) return memory.src;
  const saved = readCompanyAvatar(id);
  if (saved && (!version || saved.version === version) && (!branding || branding.studio_logo_url || branding.login_logo_url)) return saved.src;
  return branding?.studio_logo_url || branding?.login_logo_url || companyAvatarDirectory.get(String(id))?.url || '';
}
function companyAvatarMarkup(organization, className) {
  const id = String(organization.id || '');
  const initial = companyDisplayInitial(organization.name);
  if (organization.avatar_url) companyAvatarDirectory.set(id, {
    url: brandingAssetRequestUrl(organization.avatar_url), version: organization.avatar_version || ''
  });
  const source = companyAvatarSource(id);
  return `<span class="${className} company-brand-avatar" data-company-avatar="${escapeHtml(id)}" data-initial="${escapeHtml(initial)}">${source ? `<img src="${escapeHtml(source)}" alt="" decoding="sync">` : '<span class="company-avatar-loading" aria-hidden="true"></span>'}</span>`;
}
function companyLogoContrastTone(image) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return '';
    context.clearRect(0, 0, 48, 48);
    context.drawImage(image, 0, 0, 48, 48);
    const pixels = context.getImageData(0, 0, 48, 48).data;
    let count = 0, brightness = 0, lightPixels = 0, darkPixels = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 96) continue;
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      brightness += luminance;
      count++;
      if (luminance >= 0.72) lightPixels++;
      else if (luminance <= 0.28) darkPixels++;
    }
    if (!count) return '';
    if (lightPixels / count >= 0.4) return 'light';
    if (darkPixels / count >= 0.4) return 'dark';
    return brightness / count >= 0.52 ? 'light' : 'dark';
  } catch (_) { return ''; }
}
function showCompanyAvatarLogo(avatar, source) {
  if (!source) return;
  const current = avatar.querySelector('img');
  if (current?.getAttribute('src') === source) {
    companyAvatarRequests.delete(avatar);
    if (current.complete && current.naturalWidth) applyCompanyAvatarContrast(avatar, current);
    else if (!current.dataset.contrastBound) {
      current.dataset.contrastBound = '1';
      current.addEventListener('load', () => applyCompanyAvatarContrast(avatar, current), { once: true });
    }
    return;
  }
  if (companyAvatarRequests.get(avatar) === source) return;
  companyAvatarRequests.set(avatar, source);
  const companyId = avatar.dataset.companyAvatar;
  const image = new Image();
  image.alt = '';
  image.addEventListener('load', () => {
    if (companyAvatarRequests.get(avatar) !== source || avatar.dataset.companyAvatar !== companyId) return;
    companyAvatarRequests.delete(avatar);
    avatar.replaceChildren(image);
    applyCompanyAvatarContrast(avatar, image);
  }, { once: true });
  image.addEventListener('error', () => {
    if (companyAvatarRequests.get(avatar) !== source) return;
    companyAvatarRequests.delete(avatar);
    if (!avatar.querySelector('img')) avatar.textContent = avatar.dataset.initial || '';
  }, { once: true });
  image.src = source;
}
function syncActiveCompanySwitcherAvatar(brandingOverride = null) {
  const avatar = document.querySelector('#companySwitcherTrigger [data-company-avatar]');
  if (!avatar) return;
  const id = String(state.organizationId || state.user?.organizationId || '');
  const name = String(state.organizationName || state.user?.organizationName || '').trim();
  const previousId = avatar.dataset.companyAvatar || '';
  const initial = companyDisplayInitial(name) || 'E';
  avatar.dataset.companyAvatar = id;
  avatar.dataset.initial = initial;
  const branding = brandingOverride || organizationBrandingCache.get(id);
  const source = companyAvatarSource(id, branding);
  if (previousId !== id) {
    companyAvatarRequests.delete(avatar);
    delete avatar.dataset.brandingRequestedId;
    delete avatar.dataset.logoTone;
    avatar.textContent = initial;
  }
  if (source) {
    const currentImage = avatar.querySelector('img');
    if (currentImage?.getAttribute('src') === source) {
      if (!avatar.dataset.logoTone) {
        if (currentImage.complete && currentImage.naturalWidth) applyCompanyAvatarContrast(avatar, currentImage);
        else currentImage.addEventListener('load', () => applyCompanyAvatarContrast(avatar, currentImage), { once: true });
      }
      return;
    }
    delete avatar.dataset.logoTone;
    showCompanyAvatarLogo(avatar, source);
  }
  if (source && branding && organizationBrandingCache.has(id)) return;
  if (!source && (previousId !== id || avatar.querySelector('img'))) {
    delete avatar.dataset.logoTone;
    avatar.textContent = initial;
  } else if (!source && !avatar.textContent.trim()) avatar.textContent = initial;
  if (!id || avatar.dataset.brandingRequestedId === id) return;
  avatar.dataset.brandingRequestedId = id;
  void preloadOrganizationBranding(id).then((loaded) => {
    if (!loaded) { delete avatar.dataset.brandingRequestedId; return; }
    if (!avatar.isConnected || avatar.dataset.companyAvatar !== id) return;
    if (String(state.organizationId || state.user?.organizationId || '') !== id) return;
    if (!loaded.studio_logo_url) { delete avatar.dataset.logoTone; avatar.textContent = initial; return; }
    showCompanyAvatarLogo(avatar, companyAvatarSource(id, loaded));
  });
}
function applyCompanyAvatarContrast(avatar, image) {
  if (!avatar.isConnected || !avatar.contains(image)) return;
  const tone = companyLogoContrastTone(image);
  if (tone) avatar.dataset.logoTone = tone;
}
const companyAvatarWarmRequests = new Map();
let companySwitcherDirectory = null;

function companySwitcherScope() {
  return state.user ? JSON.stringify([state.user.id, state.user.role, state.user.organizationRootId || state.user.organizationId || '', systemWarmGeneration]) : '';
}

async function getCompanySwitcherDirectory() {
  const scope = companySwitcherScope();
  if (!scope) return [];
  if (companySwitcherDirectory?.scope === scope && Date.now() - companySwitcherDirectory.created < 60000) return companySwitcherDirectory.promise;
  const entry = { scope, created: Date.now() };
  entry.promise = (async () => {
    if (state.user.role === 'SUPER_ADMIN') {
      const data = await request('/api/admin/company-directory');
      return (data.organizations || []).map(x => ({ ...x, isParent: !x.parent_organization_id }));
    }
    if (state.user.role === 'TENANT_ADMIN') {
      const root = { id: state.user.organizationRootId || state.user.organizationId, name: state.user.organizationRootName || state.user.organizationName, isParent: true };
      const data = await requestCached('/api/org/children');
      return root.id ? [root, ...(data.organizations || [])] : (data.organizations || []);
    }
    return [{ id: state.user.organizationId, name: state.user.organizationName }];
  })().catch(error => {
    if (companySwitcherDirectory === entry) companySwitcherDirectory = null;
    throw error;
  });
  companySwitcherDirectory = entry;
  return entry.promise;
}

function preloadCompanyAvatars(organizations) {
  const editor = state.user?.role === 'TENANT_ADMIN' && state.user.organizationRole === 'EDITOR';
  if (!(state.user?.role === 'SUPER_ADMIN' || (state.user?.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN') || editor)) return;
  const scope = companySwitcherScope();
  const generation = systemWarmGeneration;
  organizations.forEach(organization => {
    const id = String(organization.id || '');
    const key = scope + ':' + id + ':' + (organization.avatar_version || '');
    if (id && organization.avatar_url) companyAvatarDirectory.set(id, {
      url: brandingAssetRequestUrl(organization.avatar_url), version: organization.avatar_version || ''
    });
    // Markup may already contain a cached image. Bind contrast even when no
    // branding request is needed (or a warm request has already run).
    if (id) document.querySelectorAll('[data-company-avatar]').forEach(avatar => {
      if (avatar.dataset.companyAvatar !== id) return;
      const source = companyAvatarSource(id);
      if (source) showCompanyAvatarLogo(avatar, source);
    });
    if (!id || companyAvatarWarmRequests.has(key)) return;
    companyAvatarWarmRequests.set(key, true);
    queueSystemWarmTask(async () => {
      try {
        if (scope !== companySwitcherScope() || generation !== systemWarmGeneration) return;
        if (editor) {
          // Editors can read their active branding through the scoped endpoint.
          // The company administration endpoint requires an administrator.
          if (id !== activeBrandingOrganizationId()) return;
          const branding = await preloadOrganizationBranding(id);
          if (!branding) { companyAvatarWarmRequests.delete(key); return; }
          if (scope !== companySwitcherScope() || generation !== systemWarmGeneration) return;
          const source = companyAvatarSource(id, branding);
          document.querySelectorAll('[data-company-avatar]').forEach(avatar => {
            if (avatar.dataset.companyAvatar !== id) return;
            if (source) showCompanyAvatarLogo(avatar, source);
            else avatar.textContent = avatar.dataset.initial || '';
          });
          return;
        }
        const endpoint = state.user.role === 'SUPER_ADMIN'
          ? `/api/admin/organizations/${encodeURIComponent(id)}/studio-branding`
          : `/api/org/branding/${encodeURIComponent(id)}`;
        const directoryAvatar = companyAvatarDirectory.get(id);
        const branding = directoryAvatar
          ? { studio_logo_url: directoryAvatar.url, version: directoryAvatar.version }
          : (await request(endpoint)).branding || {};
        const logoUrl = branding.studio_logo_url || branding.login_logo_url;
        if (!logoUrl) {
          forgetCompanyAvatar(id);
          document.querySelectorAll('[data-company-avatar]').forEach(avatar => {
            if (avatar.dataset.companyAvatar === id && !avatar.querySelector('img')) avatar.textContent = avatar.dataset.initial || '';
          });
          return;
        }
        const previous = companyAvatarMemory.get(id);
        if (previous && previous.version === (branding.version || '')) return;
        const url = new URL(brandingAssetRequestUrl(logoUrl), window.location.href);
        url.searchParams.set('avatar', '1');
        const response = await fetch(url.href, { credentials: 'same-origin', cache: 'no-store', headers: tabRequestHeaders() });
        if (!response.ok) throw new Error('Logo indisponível');
        const objectUrl = URL.createObjectURL(await response.blob());
        try {
          const image = new Image();
          image.src = objectUrl;
          await image.decode();
          if (scope !== companySwitcherScope() || generation !== systemWarmGeneration) {
            URL.revokeObjectURL(objectUrl);
            return;
          }
          companyAvatarMemory.set(id, { src: objectUrl, version: branding.version || '' });
          rememberCompanyAvatar(id, branding.version, image);
          document.querySelectorAll('[data-company-avatar]').forEach(avatar => {
            if (avatar.dataset.companyAvatar === id) showCompanyAvatarLogo(avatar, objectUrl);
          });
          if (previous) window.setTimeout(() => URL.revokeObjectURL(previous.src), 30000);
        } catch (error) { URL.revokeObjectURL(objectUrl); throw error; }
      } catch (_) { companyAvatarWarmRequests.delete(key); }
    });
  });
}
async function refreshCompanyAvatarBranding(organizationId) {
  const id = String(organizationId || '');
  if (!id) return;
  const previous = organizationBrandingCache.get(id);
  companyAvatarWarmRequests.clear();
  companyAvatarDirectory.delete(id);
  const oldAvatar = companyAvatarMemory.get(id);
  companyAvatarMemory.delete(id);
  if (oldAvatar) window.setTimeout(() => URL.revokeObjectURL(oldAvatar.src), 30000);
  organizationBrandingCache.delete(id);
  const branding = await preloadOrganizationBranding(id);
  const source = branding?.studio_logo_url || '';
  const avatars = [...document.querySelectorAll('[data-company-avatar]')];
  const activeAvatar = document.querySelector('#companySwitcherTrigger [data-company-avatar]');
  const activeId = String(state.organizationId || state.user?.organizationId || '');
  if (activeAvatar && activeId === id) {
    activeAvatar.dataset.companyAvatar = id;
    activeAvatar.dataset.initial = companyDisplayInitial(state.organizationName || state.user?.organizationName);
    avatars.push(activeAvatar);
  }
  avatars.forEach(avatar => {
    if (avatar.dataset.companyAvatar !== id) return;
    if (!source) { delete avatar.dataset.logoTone; avatar.textContent = avatar.dataset.initial || ''; return; }
    showCompanyAvatarLogo(avatar, source);
  });
  if (previous?.objectUrls?.length) window.setTimeout(() => previous.objectUrls.forEach(url => URL.revokeObjectURL(url)), 30000);
}
window.refreshCompanyAvatarBranding = refreshCompanyAvatarBranding;
function companyFavoritesKey() {
  return 'tecplay-company-favorites:' + String(state.user?.id || '');
}
function companyFavorites() {
  try { return new Set(JSON.parse(localStorage.getItem(companyFavoritesKey()) || '[]').map(String)); }
  catch (_) { return new Set(); }
}
function companyFavoriteButton(id) {
  const active = companyFavorites().has(String(id));
  const label = active ? 'Remover dos favoritos' : 'Adicionar aos favoritos';
  return `<button type="button" class="company-favorite-button ${active ? 'is-favorite' : ''}" data-company-favorite="${escapeHtml(id)}" aria-pressed="${active}" title="${translateText(label)}" aria-label="${translateText(label)}">${icon('star')}</button>`;
}
function sortCompanyFavorites(items) {
  const favorites = companyFavorites();
  return [...items].sort((a, b) => Number(favorites.has(String(b.id))) - Number(favorites.has(String(a.id))) || String(a.name).localeCompare(String(b.name), 'pt-BR'));
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-company-favorite]');
  if (!button) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const favorites = companyFavorites();
  const id = button.dataset.companyFavorite;
  if (favorites.has(id)) favorites.delete(id); else favorites.add(id);
  try { localStorage.setItem(companyFavoritesKey(), JSON.stringify([...favorites])); } catch (_) { return; }
  const active = favorites.has(id);
  button.classList.toggle('is-favorite', active);
  button.setAttribute('aria-pressed', String(active));
  button.title = translateText(active ? 'Remover dos favoritos' : 'Adicionar aos favoritos');
  button.setAttribute('aria-label', button.title);
  const row = button.closest('.company-switcher-row');
  const card = button.closest('[data-company-card]');
  const item = row || card;
  const parent = item?.parentElement;
  if (!parent) return;
  const items = [...parent.querySelectorAll(row ? '.company-switcher-row' : '[data-company-card]')];
  items.sort((a,b) => Number(favorites.has(b.dataset.companyId)) - Number(favorites.has(a.dataset.companyId)) || a.dataset.companyName.localeCompare(b.dataset.companyName, 'pt-BR'));
  items.forEach(element => parent.appendChild(element));
  button.focus({preventScroll:true});
}, true);
async function loadSamCompanySwitcherOptions() {
  const list = document.querySelector('[data-company-switcher-list]');
  if (!list || !state.user) return;
  const search = document.querySelector('[data-company-switcher-search]');
  if (search) search.value = '';
  const scope = companySwitcherScope();
  if (list.dataset.directoryScope !== scope) {
    list.innerHTML = '<p class="topbar-company-message">Carregando empresas…</p>';
    delete list.dataset.directorySignature;
  }
  try {
    const organizations = await getCompanySwitcherDirectory();
    if (scope !== companySwitcherScope() || !list.isConnected) return;
    const action = state.user.role === 'SUPER_ADMIN' ? 'company-switch-superadmin'
      : state.user.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN' ? 'company-switch-tenant' : '';    const activeId = String(state.organizationId || state.user.organizationId || '');
    const unique = organizations
      .filter((organization, index, all) => organization.id && all.findIndex(item => String(item.id) === String(organization.id)) === index)
      .map(organization => ({ ...organization, current: String(organization.id) === activeId }));
    const ordered = sortCompanyFavorites(unique);
    const signature = JSON.stringify(ordered.map(o => [o.id, o.name, o.current, companyFavorites().has(String(o.id))]));
    if (list.dataset.directoryScope !== scope || list.dataset.directorySignature !== signature) {
      list.innerHTML = ordered.map(organization => `<div class="company-switcher-row" data-company-id="${escapeHtml(organization.id)}" data-company-name="${escapeHtml(organization.name)}"><button type="button" class="topbar-company-option ${organization.current ? 'is-current' : ''}" data-action="${action}" data-id="${escapeHtml(organization.id)}" data-name="${escapeHtml(organization.name)}">${companyAvatarMarkup(organization, 'topbar-company-option-avatar')}<span class="topbar-company-option-copy"><strong>${escapeHtml(organization.name)}</strong><small>${organization.isParent ? 'Empresa principal' : 'Empresa vinculada'}</small></span>${organization.current ? '<span class="topbar-company-option-current">Atual</span>' : ''}</button>${companyFavoriteButton(organization.id)}</div>`).join('');
      list.dataset.directoryScope = scope;
      list.dataset.directorySignature = signature;
    }
    filterCompanySwitcherOptions();
    preloadCompanyAvatars(ordered);
  } catch (_) {
    list.innerHTML = '<p class="topbar-company-message">Não foi possível carregar as empresas agora.</p>';
  }
}
function normalizeCompanySearch(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
}
function filterCompanySwitcherOptions() {
  const list = document.querySelector('[data-company-switcher-list]');
  if (!list) return;
  const query = normalizeCompanySearch(document.querySelector('[data-company-switcher-search]')?.value);
  const options = [...list.querySelectorAll('.topbar-company-option')];
  let visible = 0;
  options.forEach(option => {
    const matches = normalizeCompanySearch(option.dataset.name).includes(query);
    option.hidden = !matches;
    if (option.closest('.company-switcher-row')) option.closest('.company-switcher-row').hidden = !matches;
    if (matches) visible += 1;
  });
  let empty = list.querySelector('[data-company-search-empty]');
  if (!visible) {
    if (!empty) {
      empty = document.createElement('p');
      empty.className = 'topbar-company-message';
      empty.dataset.companySearchEmpty = '';
      empty.textContent = options.length ? 'Nenhuma empresa encontrada.' : 'Nenhuma empresa disponível.';
      list.append(empty);
    }
  } else empty?.remove();
}
document.querySelector('[data-company-switcher-search]')?.addEventListener('input', filterCompanySwitcherOptions);
document.addEventListener('click', async (event) => { const target = event.target.closest('[data-action]'); if (!target) return; const action = target.dataset.action; if (action === 'open-company-picker-dropdown') { event.preventDefault(); event.stopImmediatePropagation(); const root = document.querySelector('[data-company-switcher]'); const menu = document.getElementById('companySwitcherMenu'); const open = root?.classList.toggle('is-open'); if (menu) menu.hidden = !open; document.getElementById('companySwitcherTrigger')?.setAttribute('aria-expanded', String(Boolean(open))); if (open) { document.querySelector('[data-company-switcher-search]')?.focus({ preventScroll: true }); await loadSamCompanySwitcherOptions(); } } }, true);

function closeHeaderCompanySwitcher() {
  const root = document.querySelector('[data-company-switcher]');
  const menu = document.getElementById('companySwitcherMenu');
  root?.classList.remove('is-open');
  if (menu) menu.hidden = true;
  document.getElementById('companySwitcherTrigger')?.setAttribute('aria-expanded', 'false');
}

function switchedCompanyBranding(freshBranding, cachedBranding) {
  if (!freshBranding) return cachedBranding || null;
  const cachedAssetsMatch = cachedBranding?.version && cachedBranding.version === freshBranding.version;
  const branding = { ...(cachedAssetsMatch ? cachedBranding : {}), ...freshBranding };
  if (cachedAssetsMatch && cachedBranding.login_logo_url?.startsWith('blob:')) branding.login_logo_url = cachedBranding.login_logo_url;
  if (cachedAssetsMatch && cachedBranding.studio_logo_url?.startsWith('blob:')) branding.studio_logo_url = cachedBranding.studio_logo_url;
  return branding;
}

document.addEventListener('pointerdown', (event) => {
  const root = document.querySelector('[data-company-switcher]');
  if (!root?.classList.contains('is-open') || root.contains(event.target)) return;
  closeHeaderCompanySwitcher();
}, true);

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !document.querySelector('[data-company-switcher]')?.classList.contains('is-open')) return;
  closeHeaderCompanySwitcher();
  document.getElementById('companySwitcherTrigger')?.focus({ preventScroll: true });
});


// Ensure session data is available before the compact selector loads its options.
const loadSamCompanySwitcherOptionsOriginal = loadSamCompanySwitcherOptions;
loadSamCompanySwitcherOptions = async function () {
  if (!state.user) { try { state.user = (await request('/api/auth/me')).user || null; } catch (_) {} }
  return loadSamCompanySwitcherOptionsOriginal();
};

// Keep the compact header selector functional after later navigation listeners.
document.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  const action = target?.dataset.action;
  if (!target || !['company-switch-superadmin', 'company-switch-tenant', 'all-companies'].includes(action)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const close = () => {
    document.querySelector('[data-company-switcher]')?.classList.remove('is-open');
    const menu = document.getElementById('companySwitcherMenu');
    if (menu) menu.hidden = true;
    document.getElementById('companySwitcherTrigger')?.setAttribute('aria-expanded', 'false');
  };
  try {
    close();
    if (action === 'all-companies') {
      try { localStorage.removeItem(`tecplay-scoped-organization-${state.user.id}`); } catch (_) {}
      state.organizationId = null;
      state.organizationName = '';
      state.organizationTab = 'summary';
      state.view = 'organizations';
      await renderViewQueued();
      return;
    }
    const id = String(target.dataset.id || '');
    const name = target.dataset.name || 'Empresa';
    if (!id) return;
    if (action === 'company-switch-superadmin') {
      state.organizationId = id;
      state.organizationName = name;
      prepareCompanyBranding(id);
      syncActiveCompanySwitcherAvatar();
      try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id, name })); } catch (_) {}
      const openCustomApp = state.view === 'custom-app';
      state.organizationTab = openCustomApp ? 'white-label' : 'summary';
      state.organizationReturnView = 'organizations';
      state.view = openCustomApp ? 'custom-app' : 'overview';
      state.playlistOrganizationId = id;
      resetDashboardMapState();
      await Promise.all([loadPublicBranding(), loadAndApplySystemPalette()]);
      await renderView();
      return;
    }
    const cachedBranding = organizationBrandingCache.get(id);
    const switched = await request('/api/org/switch', { method: 'POST', body: JSON.stringify({ organizationId: id }) });
    state.user = switched.user;
    saveTenantOrganizationPreference(state.user);
    prepareCompanyBranding(id);
    // Resolve assets by organization ID. Session-relative URLs can change during a switch.
    await loadPublicBranding();
    syncActiveCompanySwitcherAvatar();
    await loadAndApplySystemPalette();
    saveTenantOrganizationPreference(state.user);
    state.organizationId = null;
    state.organizationName = '';
    state.organizationTab = 'summary';
    state.view = 'overview';
    state.playlistId = null;
    state.playlistOrganizationId = null;
    await renderView();
  } catch (error) {
    if (state.user?.role === 'TENANT_ADMIN') void loadPublicBranding();
    toast(error.message || 'Não foi possível trocar de empresa.', true);
  }
}, true);
new MutationObserver(restoreSamCompanySwitcher).observe(document.body, { childList: true, subtree: true }); restoreSamCompanySwitcher();

let tecPlayStoreCart = [];
let tecPlayStoreCategory = 'all';
let tecPlayStoreCatalog = null;
function canAccessTecPlayStore() {
  const user = state.user;
  if (user?.role !== 'TENANT_ADMIN' || user?.organizationRole !== 'ADMIN') return false;
  const rootId = String(user.organizationRootId || user.organizationId || '');
  const activeId = String(state.organizationId || user.organizationId || '');
  return Boolean(rootId && activeId === rootId);
}
const baseNavItemsWithStore = navItems;
navItems = function navItemsWithoutAccountShortcuts() {
  const items = baseNavItemsWithStore().filter(([id]) => id !== 'licenses' && id !== 'store');
  if (canAccessTecPlayStore() || (state.user?.role === 'SUPER_ADMIN' && state.organizationId)) {
    const index=items.findIndex(([id])=>id==='organization-settings');
    items.splice(index>=0?index:items.length,0,['licenses','Licenças']);
  }
  if (!items.some(([id]) => id === 'contents')) {
    const programmingIndex = items.findIndex(([id]) => id === 'playlists');
    items.splice(programmingIndex >= 0 ? programmingIndex + 1 : items.length, 0, ['contents', 'Biblioteca']);
  }
  return items;
};
const baseSetHeaderWithStore = setHeader;
setHeader = function setHeaderWithStore() {
  baseSetHeaderWithStore();
  if (state.view === 'store') {
    document.getElementById('pageTitle').textContent = 'Loja';
    document.getElementById('pageSubtitle').textContent = 'Módulos para as empresas da sua conta.';
  }
};
function tecPlayStoreProducts() { return tecPlayStoreCatalog?.products || []; }
function tecPlayStoreCartMarkup() {
  const products = tecPlayStoreProducts();
  const totalUnits = tecPlayStoreCart.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
  const items = tecPlayStoreCart.length ? tecPlayStoreCart.map((item, index) => {
    const product = products.find((entry) => entry.id === item.productId);
    if (!product) return '';
    const detail = product.billingScope === 'ORGANIZATION' ? item.organizationName : 'Compartilhado com todas as empresas';
    return `<div class="store-cart-item"><strong>${escapeHtml(product.name)}</strong><span>${escapeHtml(detail)} · Mensal</span><button type="button" class="btn btn-ghost icon-btn" data-action="store-remove-item" data-index="${index}" aria-label="Remover ${escapeHtml(product.name)}">×</button></div>`;
  }).join('') : '<p class="store-cart-empty">Adicione módulos para montar uma prévia do pedido.</p>';
  return `<aside class="store-cart"><div class="store-cart-header"><h3>Prévia do pedido</h3><span class="store-cart-count">${totalUnits}</span></div><div class="store-cart-items">${items}</div><div class="store-cart-footer"><small>Preços e provedor de pagamento ainda não foram configurados. Esta prévia não cria um pedido nem inicia uma cobrança.</small><button class="btn btn-primary" type="button" disabled>Pagamento online em preparação</button>${tecPlayStoreCart.length ? '<button class="btn btn-ghost" type="button" data-action="store-clear-cart">Limpar prévia</button>' : ''}</div></aside>`;
}
function tecPlayStoreMarkup(data) {
  const products = data.products || [];
  const categories = [['all', 'Todos'], ['modules', 'Módulos']];
  const cards = products.map((product) => {
    const scope = product.billingScope === 'ACCOUNT' ? 'Uma assinatura para toda a conta' : 'Assinatura individual por empresa';
    return `<article class="store-product-card" data-store-product-card data-category="${escapeHtml(product.category)}" data-name="${escapeHtml(product.name.toLowerCase())}"><div class="store-product-head"><span class="store-product-icon">${icon(product.icon || 'grid')}</span><span class="store-product-type">MÓDULO</span></div><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(product.description)}</p><div class="store-product-meta"><span class="store-scope-badge">${escapeHtml(scope)}</span><span>Cobrança mensal · preço a configurar</span></div><button type="button" class="btn btn-secondary" data-action="store-add-product" data-product-id="${escapeHtml(product.id)}">Adicionar à prévia</button></article>`;
  }).join('');
  return `<div class="store-page"><div class="view-header"><div><h2>Loja</h2><p>Escolha módulos para as empresas da sua conta TecPlay.</p></div></div><div class="store-payment-notice">${icon('info')}<div><strong>Catálogo preparado para pagamento online</strong><span>O checkout só será habilitado depois de configurar preços e conectar o provedor de pagamento. A contratação de telas será iniciada diretamente na página Telas.</span></div></div><div class="store-layout"><section><div class="store-toolbar"><input class="store-search" type="search" placeholder="Buscar módulo" aria-label="Buscar na Loja" data-store-search></div><div class="store-categories" role="tablist" aria-label="Categorias da Loja">${categories.map(([key, label]) => `<button type="button" class="store-category ${tecPlayStoreCategory === key ? 'is-selected' : ''}" data-store-category="${key}" aria-pressed="${tecPlayStoreCategory === key}">${label}</button>`).join('')}</div><div class="store-product-grid">${cards || '<div class="empty">Nenhum produto disponível.</div>'}</div></section>${tecPlayStoreCartMarkup()}</div></div>`;
}
function filterTecPlayStore() {
  const query = document.querySelector('[data-store-search]')?.value.trim().toLowerCase() || '';
  document.querySelectorAll('[data-store-product-card]').forEach((card) => {
    card.hidden = (tecPlayStoreCategory !== 'all' && card.dataset.category !== tecPlayStoreCategory) || (query && !card.dataset.name.includes(query));
  });
}
function openTecPlayStoreProduct(productId) {
  const product = tecPlayStoreProducts().find((entry) => entry.id === productId);
  if (!product) return;
  let fields = '';
  if (product.billingScope === 'ORGANIZATION') {
    const organizations = (tecPlayStoreCatalog?.organizations || []).filter((organization) => organization.isAccount || organization.status === 'ACTIVE');
    fields = `<div class="field"><label>Empresa</label><select name="organizationId" required>${organizations.map((organization) => `<option value="${escapeHtml(organization.id)}">${escapeHtml(organization.name)}</option>`).join('')}</select></div><div class="store-scope-description">Este módulo teria uma cobrança mensal separada para cada empresa selecionada.</div>`;
  } else {
    fields = '<div class="store-scope-description">Uma assinatura mensal cobriria a empresa principal e todas as empresas vinculadas à conta.</div>';
  }
  openModal(`Adicionar ${product.name}`, `${fields}<p class="muted-copy">Esta é somente uma prévia. A compra online ainda não pode ser concluída.</p>`, 'Adicionar à prévia', async (form) => {
    const organizationId = product.billingScope === 'ORGANIZATION' ? String(form.get('organizationId') || '') : '';
    const organization = (tecPlayStoreCatalog?.organizations || []).find((entry) => String(entry.id) === organizationId);
    if (product.billingScope === 'ORGANIZATION' && !organization) throw new Error('Selecione uma empresa válida.');
    if (product.billingScope === 'ACCOUNT' && tecPlayStoreCart.some((item) => item.productId === product.id)) { toast('Este módulo já está na prévia do pedido.'); return false; }
    if (organizationId && tecPlayStoreCart.some((item) => item.productId === product.id && item.organizationId === organizationId)) { toast('Este módulo já está na prévia para essa empresa.'); return false; }
    tecPlayStoreCart.push({ productId: product.id, quantity, organizationId, organizationName: organization?.name || '' });
    toast('Item adicionado à prévia. Nenhuma compra ou cobrança foi criada.');
  });
}
document.getElementById('content')?.addEventListener('input', (event) => { if (event.target.closest('[data-store-search]')) filterTecPlayStore(); });
document.getElementById('content')?.addEventListener('click', (event) => {
  const category = event.target.closest('[data-store-category]');
  if (category) { tecPlayStoreCategory = category.dataset.storeCategory || 'all'; document.querySelectorAll('[data-store-category]').forEach((button) => { const selected = button === category; button.classList.toggle('is-selected', selected); button.setAttribute('aria-pressed', String(selected)); }); return filterTecPlayStore(); }
  const target = event.target.closest('[data-action]');
  if (!target) return;
  if (target.dataset.action === 'store-add-product') { event.preventDefault(); openTecPlayStoreProduct(target.dataset.productId); }
  else if (target.dataset.action === 'store-remove-item') { tecPlayStoreCart.splice(Number(target.dataset.index), 1); void renderViewQueued(); }
  else if (target.dataset.action === 'store-clear-cart') { tecPlayStoreCart = []; void renderViewQueued(); }
}, true);
const baseRenderViewWithStore = renderView;
renderView = async function renderViewWithStore() {
  if (state.view !== 'store') return baseRenderViewWithStore();
  if (!canAccessTecPlayStore()) { state.view = 'overview'; return baseRenderViewWithStore(); }
  const renderGeneration = activeRenderGeneration;
  setHeader(); renderNav();
  const root = document.getElementById('content');
  root.innerHTML = '<div class="store-page"><div class="empty">Carregando a Loja…</div></div>';
  try {
    tecPlayStoreCatalog = await request('/api/studio/store/catalog');
    if (renderGeneration !== renderViewGeneration) return;
    root.innerHTML = tecPlayStoreMarkup(tecPlayStoreCatalog);
  } catch (error) {
    if (renderGeneration !== renderViewGeneration) return;
    if (error.status === 401) return showLogin();
    renderViewLoadError(error);
  }
};
const renderViewBeforeGenerationGuard = renderView;
renderView = async function renderViewWithGenerationGuard(requestedGeneration, loadingMessage) {
  const generation = Number.isSafeInteger(requestedGeneration) ? requestedGeneration : ++renderViewQueueVersion;
  if (generation !== renderViewQueueVersion) return;
  renderViewGeneration = generation;
  activeRenderGeneration = generation;
  currentViewLoadingMessage = typeof loadingMessage === 'string' && loadingMessage.trim() ? loadingMessage : 'Carregando...';
  beginViewTransition(currentViewLoadingMessage);
  try {
    return await renderViewBeforeGenerationGuard();
  } catch (error) {
    if (generation !== renderViewGeneration) return;
    if (error.status === 401) return showLogin();
    console.warn('[TechPlay] Não foi possível carregar a tela.', error);
    renderViewLoadError(error);
  } finally {
    if (generation === renderViewGeneration) finishViewTransition();
  }
};

const syncPlaylistLibrarySearchBeforeInlinePlacement = syncPlaylistLibrarySearch;
syncPlaylistLibrarySearch = function syncPlaylistLibrarySearchInlinePlacement(scope = document) {
  syncPlaylistLibrarySearchBeforeInlinePlacement(scope);
  const editor = scope.querySelector?.('[data-playlist-editor]') || document.querySelector('[data-playlist-editor]');
  const filters = editor?.querySelector('[data-playlist-library-filters]');
  const search = editor?.querySelector('[data-playlist-library-search-field]');
  const heading = editor?.querySelector('.playlist-library-column > .playlist-section-heading');
  const typeFilters = filters?.querySelector('.playlist-library-type-filters');
  const sort = filters?.querySelector('.playlist-library-sort');
  if (heading && typeFilters && typeFilters.parentElement !== heading) heading.append(typeFilters);
  if (filters && search && sort && (search.parentElement !== filters || search.nextElementSibling !== sort)) filters.insertBefore(search, sort);
};
syncPlaylistLibrarySearch(document);

function contentOrientationFilterMarkup(key, target = document) {
  const selected = contentOrientationFilters[key] || 'ALL';
  if (key === 'files') {
    const editor = target.closest?.('[data-playlist-editor]') || target.querySelector?.('[data-playlist-editor]');
    const type = editor ? state.playlistLibraryTypeFilter : state.mediaTypeFilter;
    const active = (filterType, orientation) => filterType === type && orientation === selected;
    return `<div class="content-orientation-filter media-library-combined-filters" data-orientation-filter-group="files" role="group" aria-label="${escapeHtml(translateText('Filtrar arquivos por tipo e orientação'))}"><button type="button" class="content-orientation-option${active('ALL','ALL') ? ' is-active' : ''}" data-library-media-reset="files" aria-pressed="${active('ALL','ALL')}">${escapeHtml(translateText('Todos'))}</button>${[['IMAGE','Imagens'],['VIDEO','Vídeos']].map(([value,label]) => `<button type="button" class="content-orientation-option${type === value ? ' is-active' : ''}" data-library-media-type="${value}" data-library-media-key="files" aria-pressed="${type === value}">${escapeHtml(translateText(label))}</button>`).join('')}${(target.closest?.('[data-media-library-panel]') ? [] : [['HORIZONTAL','Horizontal'],['VERTICAL','Vertical']]).map(([value,label]) => `<button type="button" class="content-orientation-option${selected === value ? ' is-active' : ''}" data-orientation-filter data-orientation-key="files" data-orientation-value="${value}" aria-pressed="${selected === value}">${escapeHtml(translateText(label))}</button>`).join('')}</div>`;
  }
  return `<div class="content-orientation-filter" data-orientation-filter-group="${key}" role="group" aria-label="${escapeHtml(translateText('Filtrar por orientação'))}">${[['ALL','Todos'],['HORIZONTAL','Horizontal'],['VERTICAL','Vertical']].map(([value,label]) => `<button type="button" class="content-orientation-option${selected === value ? ' is-active' : ''}" data-orientation-filter data-orientation-key="${key}" data-orientation-value="${value}" aria-pressed="${selected === value}">${escapeHtml(translateText(label))}</button>`).join('')}</div>`;
}
function orientationForContentCard(card) {
  const explicit = String(card.dataset.contentOrientation || '').toUpperCase();
  if (['HORIZONTAL', 'VERTICAL', 'MIXED'].includes(explicit)) return explicit;
  const width = Number(card.dataset.assetWidth || card.dataset.fileWidth || card.dataset.width || 0);
  const height = Number(card.dataset.assetHeight || card.dataset.fileHeight || card.dataset.height || 0);
  if (!width || !height) return 'UNKNOWN';
  return width >= height ? 'HORIZONTAL' : 'VERTICAL';
}
function contentOrientationForModuleResource(resource, moduleKey = resource?.module_key || '') {
  let config = resource?.config || {};
  if (typeof config === 'string') {
    try { config = JSON.parse(config); } catch (_) { config = {}; }
  }
  const explicit = String(config.orientation || config.layoutOrientation || config.layout_orientation || '').trim().toLowerCase();
  if (['vertical', 'portrait'].includes(explicit)) return 'VERTICAL';
  if (['horizontal', 'landscape'].includes(explicit)) return 'HORIZONTAL';
  const ratio = String(config.aspectRatio || config.aspect_ratio || '').replace(/\s/g, '');
  if (ratio === '9:16' || ratio === '2:3') return 'VERTICAL';
  if (ratio === '16:9' || ratio === '3:2') return 'HORIZONTAL';
  const template = String(config.templateKey || config.layoutKey || '').toLowerCase();
  if (/-vertical$|portrait/.test(template) || template === 'vertical') return 'VERTICAL';
  if (/-horizontal$|landscape/.test(template) || template === 'horizontal') return 'HORIZONTAL';
  const type = String(resource?.resource_type || '').toLowerCase();
  const url = `${resource?.url || ''} ${resource?.identifier || ''}`.toLowerCase();
  if (moduleKey === 'tiktok' || (moduleKey === 'instagram' && ['reels', 'stories'].includes(type)) || (moduleKey === 'youtube' && /shorts/.test(url))) return 'VERTICAL';
  return 'HORIZONTAL';
}
function contentOrientationForGrouping(group) {
  const items = Array.isArray(group?.items) ? group.items : [];
  const orientations = new Set(items.map((item) => Number(item.height || 0) > Number(item.width || 0) ? 'VERTICAL' : 'HORIZONTAL'));
  return orientations.size > 1 ? 'MIXED' : orientations.values().next().value || 'MIXED';
}
function applyContentOrientation(key, scope = document) {
  const filter = contentOrientationFilters[key] || 'ALL';
  scope.querySelectorAll(`[data-orientation-filter-group="${key}"] .content-orientation-option`).forEach((button) => {
    const type = button.dataset.libraryMediaType;
    const reset = button.hasAttribute('data-library-media-reset');
    const editor = button.closest('[data-playlist-editor]');
    const selectedType = editor ? state.playlistLibraryTypeFilter : state.mediaTypeFilter;
    const active = type ? selectedType === type : reset ? selectedType === 'ALL' && filter === 'ALL' : button.dataset.orientationValue === filter;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const selectors = {
    files: '[data-playlist-library-asset], [data-media-library-asset]',
    drive: '[data-google-drive-file]',
    news: '.news-card, .news-template-card',
    weather: '.weather-resource-card',
    grouping: '[data-playlist-grouping-card]',
    youtube: '[data-techplay-module-resource][data-module-key="youtube"]',
    instagram: '[data-techplay-module-resource][data-module-key="instagram"]',
    music: '[data-techplay-module-resource][data-module-key="music"]',
    tiktok: '[data-techplay-module-resource][data-module-key="tiktok"]',
    flights: '[data-techplay-module-resource][data-module-key="flights"]',
    championships: '[data-techplay-module-resource][data-module-key="championships"]',
    clock: '[data-techplay-module-resource][data-module-key="clock"]',
    rss: '[data-techplay-module-resource][data-module-key="rss"]',
    external: '[data-techplay-module-resource][data-module-key="external"]',
    frame: '[data-techplay-module-resource][data-module-key="frame"]'
  };
  const cards = [...scope.querySelectorAll(selectors[key] || '')];
  cards.forEach((card) => {
    const type = key === 'files'
      ? mediaLibraryAssetType(card)
      : String(card.dataset.assetType || card.dataset.fileType || '').toUpperCase();
    const visualType = key === 'files' || key === 'drive' ? ['IMAGE', 'VIDEO'].includes(type) : true;
    const orientation = orientationForContentCard(card);
    const matches = filter === 'ALL' || !visualType || orientation === filter;
    let matchesWithType = matches;
    if (key === 'files') {
      const isPlaylistAsset = card.matches('[data-playlist-library-asset]');
      const mediaType = isPlaylistAsset ? state.playlistLibraryTypeFilter : state.mediaTypeFilter;
      const normalizedMediaType = ['IMAGE', 'VIDEO', 'AUDIO'].includes(mediaType) ? mediaType : 'ALL';
      const searchScope = card.closest(isPlaylistAsset ? '[data-playlist-editor]' : '[data-media-library-panel]');
      const searchSelector = isPlaylistAsset ? '[data-playlist-library-search]' : '[data-media-library-search]';
      const query = normalizeSearch(searchScope?.querySelector(searchSelector)?.value || '');
      const typeMatches = !isPlaylistAsset || normalizedMediaType === 'ALL' || type === normalizedMediaType;
      const searchMatches = !query || normalizeSearch(card.dataset.assetName || '').includes(query);
      matchesWithType = (!isPlaylistAsset || matches) && typeMatches && searchMatches;
    }
    card.hidden = !matchesWithType;
  });
  if (key === 'drive') {
    scope.querySelectorAll('[data-google-drive-source]').forEach((source) => {
      const files = [...source.querySelectorAll('[data-google-drive-file]')];
      const hasVisibleFile = files.some((file) => !file.hidden);
      const query = normalizeSearch(source.closest('[data-google-drive-view], [data-google-drive-context-body]')?.querySelector('[data-google-drive-search]')?.value || '');
      const sourceText = normalizeSearch(source.dataset.googleDriveSearchText || source.textContent || '');
      source.hidden = (Boolean(query) && !sourceText.includes(query)) || (filter !== 'ALL' && files.length > 0 && !hasVisibleFile);
    });
    const root = scope.querySelector('[data-google-drive-view], [data-google-drive-context-body]') || scope;
    const sources = [...root.querySelectorAll('[data-google-drive-source]')];
    const visible = sources.filter((source) => !source.hidden).length;
    const count = root.querySelector('[data-google-drive-source-count]');
    if (count) count.textContent = `${visible} ${visible === 1 ? 'pasta' : 'pastas'}`;
    const empty = root.querySelector('[data-google-drive-search-empty]');
    if (empty) empty.classList.toggle('hidden', visible !== 0 || sources.length === 0);
  }
  if (key === 'files') {
    const mediaPanels = scope.matches?.('[data-media-library-panel]') ? [scope] : scope.querySelectorAll('[data-media-library-panel]');
    mediaPanels.forEach((panel) => {
      const visible = [...panel.querySelectorAll('[data-media-library-asset]')].filter((card) => !card.hidden).length;
      const count = panel.querySelector('[data-media-library-count]');
      if (count) count.textContent = `${visible} ${visible === 1 ? 'mídia' : 'mídias'}`;
      const empty = panel.querySelector('[data-media-library-filter-empty]');
      if (empty) empty.hidden = visible !== 0;
    });
    const editors = scope.matches?.('[data-playlist-editor]') ? [scope] : scope.querySelectorAll('[data-playlist-editor]');
    editors.forEach((editor) => {
      const visible = [...editor.querySelectorAll('[data-playlist-library-asset]')].filter((card) => !card.hidden).length;
      const count = editor.querySelector('[data-playlist-library-count]');
      if (count) count.textContent = `${visible} ${visible === 1 ? 'mídia' : 'mídias'}`;
      const empty = editor.querySelector('[data-playlist-library-search-empty]');
      if (empty) {
        empty.classList.toggle('hidden', visible !== 0 || editor.querySelectorAll('[data-playlist-library-asset]').length === 0);
        empty.textContent = filter === 'ALL' ? 'Nenhum arquivo encontrado.' : `Nenhum arquivo ${filter === 'VERTICAL' ? 'vertical' : 'horizontal'} encontrado.`;
      }
    });
  }
  if (key === 'news' || key === 'weather') {
    const cardsSelector = selectors[key];
    scope.querySelectorAll(key === 'news' ? '.news-items-panel, .news-templates-panel, [data-news-source-body]' : '.weather-module-panel').forEach((panel) => {
      const cardsInPanel = [...panel.querySelectorAll(cardsSelector)];
      const visible = cardsInPanel.filter((card) => !card.hidden).length;
      const counter = panel.querySelector('.panel-header small:last-child, .panel-header [data-content-count]');
      if (counter) counter.textContent = `${visible} ${key === 'news' ? (visible === 1 ? 'notícia' : 'notícias') : (visible === 1 ? 'previsão' : 'previsões')}`;
      const empty = panel.querySelector('[data-orientation-empty]');
      if (visible === 0 && cardsInPanel.length) {
        if (!empty) panel.querySelector('.news-card-list, .news-template-grid, .weather-resource-list')?.insertAdjacentHTML('beforeend', `<div class="empty content-orientation-empty" data-orientation-empty>Nenhum conteúdo ${filter === 'VERTICAL' ? 'vertical' : 'horizontal'} nesta categoria.</div>`);
      } else empty?.remove();
    });
  }
  if (Object.hasOwn(selectors, key) && !['files', 'drive', 'news', 'weather'].includes(key)) {
    scope.querySelectorAll(`[data-techplay-module-panel][data-module-key="${key}"]`).forEach((panel) => {
      const cards = [...panel.querySelectorAll(selectors[key])];
      const visible = cards.filter((card) => !card.hidden).length;
      const counter = panel.querySelector('[data-content-count]');
      if (counter) counter.textContent = `${visible} ${visible === 1 ? 'conteúdo' : 'conteúdos'}${key === 'frame' ? ' disponível(is)' : ' configurado(s)'}`;
      const list = panel.querySelector('.techplay-module-resource-list');
      const empty = list?.querySelector('[data-orientation-empty]');
      if (cards.length > 0 && visible === 0 && !empty) list?.insertAdjacentHTML('beforeend', `<div class="empty content-orientation-empty" data-orientation-empty>Nenhum conteúdo ${filter === 'VERTICAL' ? 'vertical' : 'horizontal'} nesta categoria.</div>`);
      else if (visible > 0) empty?.remove();
    });
  }
}
function syncContentOrientationFilters(scope = document) {
  restoreContentOrientationFilterPreferences();
  const mount = (target, key) => {
    if (!target) return;
    const existing = target.querySelector(':scope > [data-orientation-filter-group="' + key + '"]');
    if (existing && (key !== 'files' || existing.classList.contains('media-library-combined-filters'))) return;
    existing?.remove();
    if (key === 'files') target.querySelectorAll(':scope > .playlist-library-type-filters, :scope > .media-library-type-filters').forEach((filters) => filters.remove());
    target.insertAdjacentHTML('beforeend', contentOrientationFilterMarkup(key, target));
  };
  scope.querySelectorAll('.media-library-panel').forEach((panel) => {
    panel.querySelectorAll('.media-library-inline-filters, .media-library-type-filters, .media-library-combined-filters, [data-ops-media-filter-bar]').forEach(filters => filters.remove());
  });
  scope.querySelectorAll('[data-playlist-library-filters]').forEach((bar) => {
    const heading = bar.closest('.playlist-library-column')?.querySelector('.playlist-section-heading');
    heading?.querySelectorAll('.playlist-library-type-filters').forEach((typeFilters) => typeFilters.remove());
    mount(heading || bar, 'files');
  });
  scope.querySelectorAll('.google-drive-panel .panel-header').forEach((bar) => mount(bar, 'drive'));
  scope.querySelectorAll('.news-view-actions, .news-context-actions').forEach((bar) => mount(bar, 'news'));
  scope.querySelectorAll('.weather-view-actions').forEach((bar) => mount(bar, 'weather'));
  scope.querySelectorAll('.weather-module-view[data-module-context="true"] .weather-module-panel .panel-header').forEach((bar) => mount(bar, 'weather'));
  scope.querySelectorAll('[data-techplay-module-view] > .view-header, [data-techplay-module-view] > .playlist-source-heading').forEach((bar) => {
    const key = bar.closest('[data-techplay-module-view]')?.dataset.moduleKey;
    if (key && !['weather'].includes(key) && Object.hasOwn(contentOrientationFilters, key)) mount(bar, key);
  });
  scope.querySelectorAll('.playlist-grouping-library .playlist-source-heading').forEach((bar) => mount(bar, 'grouping'));
  applyContentOrientation('drive', scope);
  applyContentOrientation('news', scope);
  applyContentOrientation('weather', scope);
  Object.keys(contentOrientationFilters).filter((key) => !['files', 'drive', 'news', 'weather'].includes(key)).forEach((key) => applyContentOrientation(key, scope));
}
const showAppBeforeOrientationFilterPreferences = showApp;
showApp = async function showAppWithOrientationFilterPreferences() {
  restoreContentOrientationFilterPreferences();
  return await showAppBeforeOrientationFilterPreferences();
};
const baseApplyPlaylistLibrarySearchWithOrientation = applyPlaylistLibrarySearch;
applyPlaylistLibrarySearch = function applyPlaylistLibrarySearchWithOrientation(scope = document) { baseApplyPlaylistLibrarySearchWithOrientation(scope); applyContentOrientation('files', scope); };
const baseApplyMediaLibraryFiltersWithOrientation = applyMediaLibraryFilters;
applyMediaLibraryFilters = function applyMediaLibraryFiltersWithOrientation(scope = document) { baseApplyMediaLibraryFiltersWithOrientation(scope); applyContentOrientation('files', scope); syncMediaBulkBar(scope); };
const baseApplyGoogleDriveSearchWithOrientation = applyGoogleDriveSearch;
applyGoogleDriveSearch = function applyGoogleDriveSearchWithOrientation(scope = document) { baseApplyGoogleDriveSearchWithOrientation(scope); applyContentOrientation('drive', scope); };
const baseNewsCardMarkupWithOrientation = newsCardMarkup;
newsCardMarkup = function newsCardMarkupWithOrientation(item, context = false) {
  const key = newsTemplateKeyFromItem(item);
  const orientation = /-vertical$|portrait/i.test(key) ? 'VERTICAL' : 'HORIZONTAL';
  return baseNewsCardMarkupWithOrientation(item, context).replace('<article class="news-card"', `<article class="news-card" data-content-orientation="${orientation}"`);
};
const baseWeatherResourceCardWithOrientation = weatherResourceCard;
weatherResourceCard = function weatherResourceCardWithOrientation(resource, context = false) {
  const key = weatherTemplateKey(weatherConfig(resource));
  const orientation = /-vertical$|portrait/i.test(key) ? 'VERTICAL' : 'HORIZONTAL';
  return baseWeatherResourceCardWithOrientation(resource, context).replace('<article class="weather-resource-card ', `<article class="weather-resource-card `).replace(' data-techplay-module-resource', ` data-content-orientation="${orientation}" data-techplay-module-resource`);
};
const baseGoogleDriveFileMarkupWithOrientation = tecRedesDriveFileMarkup;
tecRedesDriveFileMarkup = function tecRedesDriveFileMarkupWithOrientation(source, file) {
  return baseGoogleDriveFileMarkupWithOrientation(source, file)
    .replace(' data-google-drive-file', ` data-file-width="${Number(file.width || 0)}" data-file-height="${Number(file.height || 0)}" data-google-drive-file`);
};
document.getElementById('content').addEventListener('click', (event) => {
  const mediaTypeButton = event.target.closest('[data-library-media-type]');
  const resetMediaFilters = event.target.closest('[data-library-media-reset="files"]');
  if (mediaTypeButton || resetMediaFilters) {
    const editor = event.target.closest('[data-playlist-editor]');
    const nextType = resetMediaFilters ? 'ALL' : mediaTypeButton.dataset.libraryMediaType;
    if (editor) {
      state.playlistLibraryTypeFilter = nextType;
      if (resetMediaFilters) contentOrientationFilters.files = 'ALL';
      applyPlaylistLibrarySearch(editor);
    } else {
      state.mediaTypeFilter = nextType;
      if (resetMediaFilters) contentOrientationFilters.files = 'ALL';
      applyMediaLibraryFilters(document);
    }
    if (resetMediaFilters) persistContentOrientationFilterPreferences();
    return;
  }
  const button = event.target.closest('[data-orientation-filter]');
  if (!button) return;
  const key = button.dataset.orientationKey;
  if (!Object.prototype.hasOwnProperty.call(contentOrientationFilters, key)) return;
  contentOrientationFilters[key] = ['ALL','HORIZONTAL','VERTICAL'].includes(button.dataset.orientationValue) ? button.dataset.orientationValue : 'ALL';
  persistContentOrientationFilterPreferences();
  if (key === 'files') { applyPlaylistLibrarySearch(document); applyMediaLibraryFilters(document); }
  else if (key === 'drive') applyGoogleDriveSearch(document);
  else applyContentOrientation(key, document);
});
const contentOrientationObserver = new MutationObserver((records) => {
  if (records.some((record) => [...record.addedNodes].some((node) => node.nodeType === 1 || node.nodeType === 11))) syncContentOrientationFilters(document.getElementById('content'));
});
contentOrientationObserver.observe(document.getElementById('content'), { childList: true, subtree: true });
syncContentOrientationFilters(document.getElementById('content'));

// Keep the requested destination through login and OAuth redirects on this host.
const companyDomainSelectionKey = 'tecplay-company-domain-selection';
if (new URLSearchParams(window.location.search).get('trocaEmpresa') === '1') {
  try { sessionStorage.setItem(companyDomainSelectionKey, '1'); } catch (_) {}
}
async function applyCompanyDomainSelection() {
  let requested = new URLSearchParams(window.location.search).get('trocaEmpresa') === '1';
  try { requested = requested || sessionStorage.getItem(companyDomainSelectionKey) === '1'; } catch (_) {}
  if (!requested || !state.user) return false;
  try {
    const { organization } = await request('/api/auth/organization-for-host');
    if (state.user.role === 'TENANT_ADMIN') {
      const switched = await request('/api/org/switch', { method: 'POST', body: JSON.stringify({ organizationId: organization.id }) });
      state.user = switched.user;
      saveTenantOrganizationPreference(state.user);
      state.organizationId = null;
      state.organizationName = '';
    } else if (state.user.role === 'SUPER_ADMIN') {
      state.organizationId = organization.id;
      state.organizationName = organization.name;
      state.playlistOrganizationId = organization.id;
      try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify(organization)); } catch (_) {}
    }
    state.view = 'overview';
    try { sessionStorage.removeItem(companyDomainSelectionKey); } catch (_) {}
    const url = new URL(window.location.href);
    if (url.searchParams.has('trocaEmpresa')) {
      url.searchParams.delete('trocaEmpresa');
      window.history.replaceState(null, '', url);
    }
    return false;
  } catch (_) {
    return true;
  }
}
const showAppBeforeCompanyDomainSelection = showApp;
showApp = async function showAppWithCompanyDomainSelection() {
  const selectionFailed = await applyCompanyDomainSelection();
  if (selectionFailed) {
    await showLogin();
    document.getElementById('loginError').textContent = translateText('Não foi possível trocar de empresa.');
    return;
  }
  return showAppBeforeCompanyDomainSelection();
};

// Super Admin directory includes every level of the organization tree.
function companyDirectoryOrder(organizations) {
  const children = new Map();
  for (const organization of organizations) {
    const parent = organization.parent_organization_id || '';
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(organization);
  }
  const result = [], visited = new Set();
  const visit = (organization, depth) => {
    if (visited.has(organization.id)) return;
    visited.add(organization.id);
    result.push({ ...organization, depth });
    for (const child of children.get(organization.id) || []) visit(child, depth + 1);
  };
  for (const root of children.get('') || []) visit(root, 0);
  for (const organization of organizations) visit(organization, 0);
  return result;
}
function companyDirectorySearchText(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
}
Object.assign(LANGUAGE_TRANSLATIONS.en, {'A empresa perderá o acesso e ficará em Excluídos. Seus dados serão preservados para restauração.':'The company will lose access and appear under Deleted. Its data will be preserved for restoration.'});
Object.assign(LANGUAGE_TRANSLATIONS.es, {'A empresa perderá o acesso e ficará em Excluídos. Seus dados serão preservados para restauração.':'La empresa perderá el acceso y aparecerá en Eliminados. Sus datos se conservarán para restaurarlos.'});
function lifecycleFilter(name, value = '') {
  const options = name === 'users' ? [['ACTIVE','Ativos'],['DELETED','Excluídos'],['SUSPENDED','Suspensos']] : [['ALL','Todos'],['ACTIVE','Ativos'],['SUSPENDED','Suspensos'],['DELETED','Excluídos']];
  const selected = value || (name === 'users' ? 'ACTIVE' : 'ALL');
  return `<select class="lifecycle-status-select" aria-label="${escapeHtml(translateText('Filtrar status'))}" data-lifecycle-filter="${name}">${options.map(([key,label]) => `<option value="${key}" ${selected===key?'selected':''}>${escapeHtml(translateText(label))}</option>`).join('')}</select>`;
}
Object.assign(LANGUAGE_TRANSLATIONS.en, {'Filtrar status':'Filter status','Ativos e suspensos':'Active and suspended','Ativos':'Active','Suspensos':'Suspended','Excluídos':'Deleted','Restaurar':'Restore','Excluído':'Deleted'});
Object.assign(LANGUAGE_TRANSLATIONS.es, {'Filtrar status':'Filtrar estado','Ativos e suspensos':'Activos y suspendidos','Ativos':'Activos','Suspensos':'Suspendidos','Excluídos':'Eliminados','Restaurar':'Restaurar','Excluído':'Eliminado'});
function companyDirectoryRow(o) {
  const id = escapeHtml(o.id), name = escapeHtml(o.name), root = !o.parent_organization_id;
  const action = (key, label, symbol, extra = '') => `<button type="button" class="btn btn-ghost${key === 'directory-delete' ? ' directory-delete-button' : ''}" data-action="${key}" data-id="${id}" data-name="${name}" ${['reactivate-customer','directory-reactivate'].includes(key) ? 'title="Reativar empresa" aria-label="Reativar empresa"' : ''} ${extra}>${icon(symbol)}${label}</button>`;
  const actions = o.status === 'CANCELLED' ? action('directory-restore', 'Restaurar', 'play') : action('directory-open', 'Ver', 'eye') +
    (root && o.customer_id ? action('edit-customer', 'Editar', 'edit').replace(`data-id="${id}"`, `data-id="${escapeHtml(o.customer_id)}"`) : !root ? action('directory-edit', 'Editar', 'edit') : '') +
    action('directory-app', 'Aplicativo', 'personalization') +
    (root && o.customer_id ? action('add-licenses', 'Licenças', 'plus').replace(`data-id="${id}"`, `data-id="${escapeHtml(o.customer_id)}"`) : action('directory-licenses', 'Licenças', 'plus')) +
    (root && o.customer_id ? action(o.status === 'SUSPENDED' ? 'reactivate-customer' : 'suspend-customer', o.status === 'SUSPENDED' ? 'Suspenso' : 'Suspender', o.status === 'SUSPENDED' ? 'play' : 'pause').replace(`data-id="${id}"`, `data-id="${escapeHtml(o.customer_id)}"`).replace('btn btn-ghost', o.status === 'SUSPENDED' ? 'btn btn-suspended' : 'btn btn-ghost') : !root ? action(o.status === 'SUSPENDED' ? 'directory-reactivate' : 'directory-suspend', o.status === 'SUSPENDED' ? 'Suspenso' : 'Suspender', o.status === 'SUSPENDED' ? 'play' : 'pause').replace('btn btn-ghost', o.status === 'SUSPENDED' ? 'btn btn-suspended' : 'btn btn-ghost') : '') +
    action('directory-delete', 'Excluir', 'trash');
  return `<tr data-directory-row="${id}"><td><div class="directory-company-name" style="--directory-depth:${o.depth}"><strong>${name}</strong><small>${root ? 'Empresa principal' : 'Subempresa'}${o.parent_name ? ' · ' + escapeHtml(o.parent_name) : ''}</small></div></td><td>${o.status === 'CANCELLED' ? '<span class="badge">' + escapeHtml(translateText('Excluído')) + '</span>' : badge(o.status)}</td><td>${o.total_licenses}${root && Number(o.distributed_licenses) ? `<br><small class="muted-copy">${Number(o.distributed_licenses)} ${escapeHtml(translateText('Distribuídas'))} · ${Number(o.allocated_licenses)} ${escapeHtml(translateText('Na principal'))}</small>` : ''}</td><td>${o.used_licenses}</td><td>${o.available_licenses}</td><td>${o.active_terminals}/${o.total_terminals}</td><td><div class="actions company-directory-actions">${actions}</div></td></tr>`;
}
Object.assign(LANGUAGE_TRANSLATIONS.en, {'Distribuídas':'Distributed','Na principal':'At the main company'});
Object.assign(LANGUAGE_TRANSLATIONS.es, {'Distribuídas':'Distribuidas','Na principal':'En la empresa principal'});
let directoryBalanceRefresh = 0;
async function refreshCompanyDirectoryBalances() {
  if (state.view !== 'customers' || !document.querySelector('[data-directory-row]')) return;
  const generation=++directoryBalanceRefresh;
  try {
    const data=await request('/api/admin/company-directory',{cache:'no-store'});
    if (generation!==directoryBalanceRefresh || state.view!=='customers') return;
    const companies=new Map(data.organizations.map(o=>[o.id,o]));
    document.querySelectorAll('[data-directory-row]').forEach(row=>{
      const o=companies.get(row.dataset.directoryRow);
      if (!o) return;
      const template=document.createElement('tbody');
      template.innerHTML=companyDirectoryRow({...o,depth:row.querySelector('.directory-company-name')?.style.getPropertyValue('--directory-depth') || 0});
      const updated=template.firstElementChild;
      for (const index of [2,3,4,5]) if (updated?.cells[index] && row.cells[index])
        row.cells[index].innerHTML=updated.cells[index].innerHTML;
    });
  } catch (_) {}
}
window.addEventListener('license-balances-changed',refreshCompanyDirectoryBalances);
window.addEventListener('focus',refreshCompanyDirectoryBalances);
document.addEventListener('visibilitychange',()=>{ if (!document.hidden) void refreshCompanyDirectoryBalances(); });
loadCustomers = async function loadAdminCompanyDirectory() {
  const filter = state.directoryLifecycleStatus || 'ALL';
  const data = await request('/api/admin/company-directory' + (filter === 'DELETED' ? '?status=DELETED' : filter === 'ALL' ? '?status=ALL' : ''), { cache: 'no-store' });
  const organizations = companyDirectoryOrder((data.organizations || []).filter(o => !['ACTIVE','SUSPENDED'].includes(filter) || o.status === filter));
  return `<div class="view-header"><div><h2>Empresas</h2><p>Empresas e acesso administrativo</p></div><div class="directory-header-actions"><div class="directory-search"><label class="directory-search-field">${icon('search')}<input type="search" placeholder="Buscar empresa" aria-label="Buscar empresa" data-directory-search autocomplete="off" aria-expanded="false" aria-controls="directorySuggestions"></label><div id="directorySuggestions" class="directory-suggestions" hidden></div></div><button class="btn btn-primary" data-action="new-customer">${icon('plus')}Nova empresa</button></div></div><section class="panel"><div class="panel-header"><h3>Empresas cadastradas</h3>${lifecycleFilter('companies',filter)}</div><div class="table-wrap"><table class="customers-table"><thead><tr><th>Empresa</th><th>Status</th><th>Licenças</th><th>Utilizadas</th><th>Disponíveis</th><th>Telas</th><th>Ações</th></tr></thead><tbody>${organizations.map(companyDirectoryRow).join('')}</tbody></table></div><div class="empty" data-directory-empty ${organizations.length ? 'hidden' : ''}>Nenhuma empresa encontrada.</div></section><div hidden data-directory-data="${escapeHtml(JSON.stringify(organizations.map(({id,name,parent_name}) => ({id,name,parent_name}))))}"></div>`;
};
function directorySearchData() {
  try { return JSON.parse(document.querySelector('[data-directory-data]')?.dataset.directoryData || '[]'); } catch (_) { return []; }
}
function updateCompanyDirectorySearch(selectedId = '') {
  const input = document.querySelector('[data-directory-search]');
  const suggestions = document.getElementById('directorySuggestions');
  if (!input || !suggestions) return;
  const query = companyDirectorySearchText(input.value);
  const matches = directorySearchData().filter(o => !query || companyDirectorySearchText(o.name + ' ' + (o.parent_name || '')).includes(query));
  const visible = selectedId ? matches.filter(o => o.id === selectedId) : matches;
  const ids = new Set(visible.map(o => o.id));
  document.querySelectorAll('[data-directory-row]').forEach(row => { row.hidden = !ids.has(row.dataset.directoryRow); });
  const empty = document.querySelector('[data-directory-empty]');
  if (empty) empty.hidden = visible.length > 0;
  const count = document.querySelector('[data-directory-count]');
  if (count) count.textContent = countLabel(visible.length, 'registro', 'registros');
  suggestions.innerHTML = matches.map(o => `<button type="button" data-directory-select="${escapeHtml(o.id)}">${escapeHtml(o.name)}${o.parent_name ? ` <small>· ${escapeHtml(o.parent_name)}</small>` : ''}</button>`).join('');
  suggestions.hidden = !query || Boolean(selectedId) || !matches.length;
  input.setAttribute('aria-expanded', String(!suggestions.hidden));
}
document.addEventListener('input', event => {
  if (event.target.matches('[data-directory-search]')) updateCompanyDirectorySearch();
});
document.addEventListener('keydown', event => {
  if (!(event.target instanceof Element)) return;
  const input = event.target.closest('[data-directory-search]');
  if (!input) return;
  const suggestions = document.getElementById('directorySuggestions');
  if (event.key === 'Escape' && suggestions) { suggestions.hidden = true; input.setAttribute('aria-expanded', 'false'); }
  if (event.key === 'Enter' && !suggestions?.hidden) {
    const first = suggestions.querySelector('[data-directory-select]');
    if (first) { event.preventDefault(); first.click(); }
  }
  if (event.key === 'ArrowDown' && !suggestions?.hidden) { event.preventDefault(); suggestions.querySelector('button')?.focus(); }
});
document.addEventListener('click', async event => {
  const choice = event.target.closest('[data-directory-select]');
  const action = event.target.closest('[data-action]');
  if (choice) {
    const company = directorySearchData().find(o => o.id === choice.dataset.directorySelect);
    const input = document.querySelector('[data-directory-search]');
    if (company && input) { input.value = company.name; updateCompanyDirectorySearch(company.id); input.focus(); }
    return;
  }
  if (!event.target.closest('.directory-search')) {
    const suggestions = document.getElementById('directorySuggestions');
    if (suggestions) suggestions.hidden = true;
    document.querySelector('[data-directory-search]')?.setAttribute('aria-expanded', 'false');
  }
  if (!action || !['directory-open', 'directory-licenses', 'directory-app'].includes(action.dataset.action)) return;
  event.preventDefault(); event.stopImmediatePropagation();
  const id = action.dataset.id, name = action.dataset.name || '';
  if (action.dataset.action === 'directory-app') {
    rememberOrganizationList();
    state.directoryOrganizationId = id;
    state.organizationId = id; state.organizationName = name; state.organizationTab = 'white-label'; state.view = 'customers';
    await renderView();
  } else if (action.dataset.action === 'directory-open') {
    state.organizationId = id; state.organizationName = name; state.organizationTab = 'summary'; state.view = 'overview'; state.playlistOrganizationId = id;
    try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id, name })); } catch (_) {}
    await loadPublicBranding(); await renderView();
  } else {
    try {
      await showAdminSubcompanyLicenses(id);
    } catch (error) { toast(error.message, true); }
  }
}, true);

document.getElementById('content').addEventListener('click', async event => {
  const button = event.target.closest('[data-action="directory-edit"], [data-action="directory-suspend"], [data-action="directory-reactivate"]');
  if (!button) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const base = '/api/admin/organizations/' + encodeURIComponent(button.dataset.id);
  const name = button.dataset.name || '';
  if (button.dataset.action === 'directory-edit') {
    openModal('Editar empresa', organizationEditForm(name), 'Salvar alterações', async form => {
      await request(base, { method: 'PATCH', body: JSON.stringify({ name: form.get('name') }) });
      toast('Empresa atualizada.');
    });
    return;
  }
  const suspend = button.dataset.action === 'directory-suspend';
  if (!confirm(translateText(suspend ? 'Suspender esta empresa?' : 'Reativar esta empresa?'))) return;
  try {
    await request(base + (suspend ? '/suspend' : '/reactivate'), { method: 'POST' });
    toast(translateText(suspend ? 'Empresa suspensa.' : 'Empresa reativada.'));
    await renderView();
  } catch (error) { toast(error.message, true); }
}, true);

// Filter the selected company's user table while typing.
document.addEventListener('input', (event) => {
  const input = event.target.closest?.('[data-organization-user-search]');
  if (!input) return;
  const panel = input.closest('.organization-settings-panel');
  if (!panel) return;
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
  const query = normalize(input.value);
  let visible = 0;
  panel.querySelectorAll('.organization-users-table tbody tr').forEach(row => {
    const matches = normalize(row.cells[0]?.textContent + ' ' + row.cells[1]?.textContent).includes(query);
    row.hidden = !matches;
    if (matches) visible++;
  });
  panel.querySelector('[data-organization-user-empty]')?.classList.toggle('hidden', visible > 0);
});

document.addEventListener('change', event => {
  const filter = event.target.closest?.('[data-lifecycle-filter]');
  if (!filter) return;
  if (filter.dataset.lifecycleFilter === 'companies') state.directoryLifecycleStatus = filter.value;
  else state.organizationUserLifecycleStatus = filter.value;
  void renderViewQueued();
});
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action="directory-restore"], [data-action="target-restore-user"]');
  if (!button) return;
  event.preventDefault(); event.stopImmediatePropagation();
  try {
    const id = encodeURIComponent(button.dataset.id);
    const path = button.dataset.action === 'directory-restore' ? `/api/admin/organizations/${id}/restore` : `${organizationUsersPath(state.organizationId || state.user.organizationId)}/${id}/restore`;
    await request(path, { method:'POST' });
    toast(translateText('Restaurar') + ' ✓');
    await renderViewQueued();
  } catch (error) { toast(error.message, true); }
}, true);
