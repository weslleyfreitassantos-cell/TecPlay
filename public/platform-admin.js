(() => {
  if (typeof state === 'undefined' || typeof request !== 'function') return;
  LANGUAGE_TRANSLATIONS.en['Excluir usuário'] = 'Delete user';
  LANGUAGE_TRANSLATIONS.es['Excluir usuário'] = 'Eliminar usuario';
  LANGUAGE_TRANSLATIONS.en['A conta perderá o acesso e poderá ser restaurada em Excluídos.'] = 'The account will be deleted and will lose access to all linked companies.';
  LANGUAGE_TRANSLATIONS.es['A conta perderá o acesso e poderá ser restaurada em Excluídos.'] = 'La cuenta se eliminará y perderá el acceso a todas las empresas vinculadas.';
  LANGUAGE_TRANSLATIONS.en['Usuário excluído.'] = 'User deleted.';
  LANGUAGE_TRANSLATIONS.es['Usuário excluído.'] = 'Usuario eliminado.';
  LANGUAGE_TRANSLATIONS.en['Sem empresa vinculada'] = 'No linked company';
  LANGUAGE_TRANSLATIONS.es['Sem empresa vinculada'] = 'Sin empresa vinculada';

  LANGUAGE_TRANSLATIONS.en['Tipo de domínio'] = 'Domain type';
  LANGUAGE_TRANSLATIONS.es['Tipo de domínio'] = 'Tipo de dominio';
  LANGUAGE_TRANSLATIONS.en['Destino DNS:'] = 'DNS target:';
  LANGUAGE_TRANSLATIONS.es['Destino DNS:'] = 'Destino DNS:';
  LANGUAGE_TRANSLATIONS.en['painel.suaempresa.com.br'] = 'panel.yourcompany.com';
  LANGUAGE_TRANSLATIONS.es['painel.suaempresa.com.br'] = 'panel.suempresa.com';
  LANGUAGE_TRANSLATIONS.en['Configurar domínio'] = 'Configure domain';
  LANGUAGE_TRANSLATIONS.es['Configurar domínio'] = 'Configurar dominio';
  LANGUAGE_TRANSLATIONS.en['Salvar domínio'] = 'Save domain';
  LANGUAGE_TRANSLATIONS.es['Salvar domínio'] = 'Guardar dominio';
  LANGUAGE_TRANSLATIONS.en['Domínio salvo para esta empresa.'] = 'Domain saved for this company.';
  LANGUAGE_TRANSLATIONS.es['Domínio salvo para esta empresa.'] = 'Dominio guardado para esta empresa.';
  LANGUAGE_TRANSLATIONS.en['Domínio validado.'] = 'Domain verified.';
  LANGUAGE_TRANSLATIONS.es['Domínio validado.'] = 'Dominio validado.';
  LANGUAGE_TRANSLATIONS.en['DNS pendente.'] = 'DNS pending.';
  LANGUAGE_TRANSLATIONS.es['DNS pendente.'] = 'DNS pendiente.';
  LANGUAGE_TRANSLATIONS.en['Configurar'] = 'Configure';
  LANGUAGE_TRANSLATIONS.es['Configurar'] = 'Configurar';
  const sections = [
    ['overview', 'Visão geral'],
    ['companies', 'Empresas'],
    ['domains', 'Domínios'],
    ['licenses', 'Licenças'],
    ['terminals', 'Telas'],
    ['activations', 'Ativações'],
    ['users', 'Usuários'],
    ['access', 'Acesso'],
    ['audit', 'Auditoria'],
    ['reports', 'Relatórios'],
  ];
  state.platformAdminSection = state.platformAdminSection || 'overview';
  state.platformAdminUserQuery = state.platformAdminUserQuery || '';
  state.platformAdminUserRole = state.platformAdminUserRole || '';
  state.platformAdminUserOffset = state.platformAdminUserOffset || 0;

  const organizationAccessCatalog = {
    modules: [
      ['image', 'Imagem'], ['video', 'Vídeo'], ['instagram', 'Instagram'], ['youtube', 'YouTube'],
      ['google_drive', 'Google Drive'], ['tiktok', 'TikTok'], ['rss', 'RSS'], ['reports', 'Relatórios'],
    ],
    permissions: [
      ['content.view', 'Conteúdo: visualizar'], ['content.create', 'Conteúdo: criar'],
      ['content.edit', 'Conteúdo: editar'], ['content.delete', 'Conteúdo: excluir'],
      ['youtube.view', 'YouTube: visualizar'], ['instagram.view', 'Instagram: visualizar'],
      ['drive.view', 'Google Drive: visualizar'], ['users.view', 'Usuários: visualizar'],
      ['reports.view', 'Relatórios: visualizar'], ['licenses.view', 'Licenças: visualizar'],
      ['terminals.view', 'Telas: visualizar'], ['players.view', 'Players: visualizar'],
    ],
  };

  const originalRenderNav = renderNav;
  renderNav = function renderNavWithPlatformAdmin() {
    originalRenderNav();
    if (state.user?.role !== 'SUPER_ADMIN') return;
    const group = document.querySelector('.nav-group[data-nav-group="administration"] .nav-group-items');
    if (!group) return;
    if (!group.querySelector('[data-platform-admin-shortcut="users"]')) {
      const usersActive = state.view === 'platform-admin' && state.platformAdminSection === 'users';
      const usersButton = document.createElement('button');
      usersButton.type = 'button';
      usersButton.className = `nav-btn${usersActive ? ' active' : ''}`;
      usersButton.dataset.view = 'platform-admin';
      usersButton.dataset.platformAdminShortcut = 'users';
      usersButton.dataset.platformAdminSection = 'users';
      if (usersActive) usersButton.setAttribute('aria-current', 'page');
      usersButton.title = 'Usuários da plataforma';
      usersButton.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="7" r="3"/><path d="M2.5 19v-1.5A5.5 5.5 0 0 1 8 12h1"/><circle cx="17" cy="16" r="5"/><path d="M12 16h10M17 11a8 8 0 0 1 0 10M17 11a8 8 0 0 0 0 10"/></svg><span>${escape(translateText('Usuários da plataforma'))}</span>`;
      group.prepend(usersButton);
    }
    if (!group.querySelector('[data-platform-admin-shortcut="domains"]')) {
      const domainsButton = document.createElement('button');
      domainsButton.type = 'button';
      domainsButton.className = `nav-btn${state.view === 'platform-admin' && state.platformAdminSection === 'domains' ? ' active' : ''}`;
      domainsButton.dataset.view = 'platform-admin';
      domainsButton.dataset.platformAdminShortcut = 'domains';
      domainsButton.dataset.platformAdminSection = 'domains';
      if (state.view === 'platform-admin' && state.platformAdminSection === 'domains') domainsButton.setAttribute('aria-current', 'page');
      domainsButton.title = 'Domínios de todas as empresas';
      domainsButton.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg><span>Domínios da plataforma</span>';
      group.append(domainsButton);
    }
    if (!group.querySelector('[data-view="platform-admin"]')) {
      const active = state.view === 'platform-admin' && state.platformAdminSection !== 'users';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `nav-btn${active ? ' active' : ''}`;
      button.dataset.view = 'platform-admin';
      button.dataset.platformAdminSection = 'overview';
      if (active) button.setAttribute('aria-current', 'page');
      button.title = 'Plataforma';
      button.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/></svg><span>Plataforma</span>';
      group.append(button);
    }
  };

  const originalSetHeader = setHeader;
  setHeader = function setHeaderWithPlatformAdmin() {
    originalSetHeader();
    if (state.view !== 'platform-admin') return;
    const title = document.getElementById('pageTitle');
    const subtitle = document.getElementById('pageSubtitle');
    if (title) title.textContent = 'Plataforma';
    if (subtitle) subtitle.textContent = 'Gestão global do TecPlay e das empresas';
  };

  const number = (value) => new Intl.NumberFormat('pt-BR').format(Number(value) || 0);
  const escape = (value) => typeof escapeHtml === 'function' ? escapeHtml(value ?? '') : String(value ?? '');
  const statusLabel = (status) => status === 'ACTIVE' ? 'Ativa' : status === 'SUSPENDED' ? 'Suspensa' : status || '—';

  function sectionTabs() {
    return `<nav class="platform-admin-tabs" aria-label="Seções da administração">${sections.map(([id, label]) => `<button type="button" data-platform-admin-section="${id}" class="${state.platformAdminSection === id ? 'is-active' : ''}" aria-current="${state.platformAdminSection === id ? 'page' : 'false'}">${label}</button>`).join('')}</nav>`;
  }

  function companyRows(customers, limit = customers.length) {
    if (!customers.length) return '<tr><td class="platform-admin-empty" colspan="6">Nenhuma empresa cadastrada.</td></tr>';
    return customers.slice(0, limit).map((customer) => {
      const status = statusLabel(customer.status);
      const companyName = escape(customer.name || 'Empresa');
      return `<tr data-platform-company-row data-search="${escape(`${customer.name || ''} ${customer.slug || ''}`).toLowerCase()}">
        <td><strong>${companyName}</strong><small>${escape(customer.slug || '')}</small></td>
        <td><span class="platform-admin-status ${customer.status === 'ACTIVE' ? 'is-active' : 'is-paused'}">${escape(status)}</span></td>
        <td>${number(customer.active_terminals || 0)} / ${number(customer.total_terminals || 0)}</td>
        <td>${number(customer.used_licenses || 0)} / ${number(customer.total_licenses || 0)}<small>${number(customer.available_licenses || 0)} disponíveis</small></td>
        <td>${number(customer.user_count || 0)}</td>
        <td class="platform-admin-row-actions">
          <button type="button" class="btn btn-secondary" data-action="platform-admin-configure-company" data-id="${escape(customer.id)}" data-name="${companyName}">Configurar</button>
          <button type="button" class="btn btn-primary" data-action="platform-admin-enter-company" data-id="${escape(customer.id)}" data-name="${companyName}">Entrar na empresa</button>
        </td>
      </tr>`;
    }).join('');
  }

  function companyTable(customers, limit = customers.length) {
    return `<div class="table-wrap platform-admin-table-wrap"><table><thead><tr><th>Empresa</th><th>Status</th><th>Telas ativas</th><th>Licenças</th><th>Usuários</th><th>Acesso</th></tr></thead><tbody>${companyRows(customers, limit)}</tbody></table></div>`;
  }

  async function loadAdminOverview() {
    const [summaryResult, customerResult] = await Promise.all([
      request('/api/admin/summary'),
      request('/api/admin/customers'),
    ]);
    const summary = summaryResult.summary || {};
    const customers = customerResult.customers || [];
    return `<div class="platform-admin-section-heading"><div><p class="eyebrow">TECPLAY · VISÃO DA PLATAFORMA</p><h2>Administração</h2><p>Acompanhe empresas e entre no workspace certo para fazer alterações.</p></div><button class="btn btn-primary" data-action="new-customer">${icon('plus')} Nova empresa</button></div>
      <div class="platform-admin-metrics">
        <article><span>Empresas</span><strong>${number(Number(summary.active_customers || 0) + Number(summary.suspended_customers || 0))}</strong><small>${number(summary.active_customers)} ativas · ${number(summary.suspended_customers)} suspensas</small></article>
        <article><span>Telas online</span><strong>${number(summary.online_devices)}</strong><small>${number(summary.offline_devices)} offline</small></article>
        <article><span>Licenças</span><strong>${number(summary.used_licenses)} / ${number(summary.total_licenses)}</strong><small>${number(summary.available_licenses)} disponíveis</small></article>
        <article><span>Ativações pendentes</span><strong>${number(summary.pending_activations)}</strong><small>${number(summary.total_playlists)} playlists cadastradas</small></article>
      </div>
      <section class="panel platform-admin-panel"><div class="panel-header"><div><h3>Empresas</h3><small>Selecione uma empresa para operar dentro do workspace dela.</small></div><button type="button" class="btn btn-secondary" data-platform-admin-section="companies">Ver todas</button></div>${companyTable(customers, 8)}</section>`;
  }

  async function loadAdminCompanies() {
    const data = await request('/api/admin/customers');
    const customers = data.customers || [];
    return `<div class="platform-admin-section-heading"><div><p class="eyebrow">GESTÃO DA PLATAFORMA</p><h2>Empresas</h2><p>Consulte o uso e abra o workspace de cada empresa.</p></div><button class="btn btn-primary" data-action="new-customer">${icon('plus')} Nova empresa</button></div>
      <label class="platform-admin-search"><span class="icon" aria-hidden="true">⌕</span><input type="search" data-platform-company-search placeholder="Buscar por empresa ou identificador" aria-label="Buscar empresas"></label>
      <section class="panel platform-admin-panel"><div class="panel-header"><h3>${number(customers.length)} empresas</h3><small>Os dados de conteúdo permanecem no escopo de cada empresa.</small></div>${companyTable(customers)}</section>`;
  }

  async function loadAdminDomains() {
    const customerData = await request('/api/admin/customers');
    const customers = customerData.customers || [];
    const trees = await Promise.all(customers.map(async (customer) => {
      const result = await request(`/api/admin/organizations/${encodeURIComponent(`customer-${customer.id}`)}/domains`);
      return result.organizations || [];
    }));
    const organizations = trees.flat();
    const rows = organizations.map((item) => {
      const domain = item.domain;
      const status = domain?.status === 'VERIFIED' ? 'Ativo e validado' : domain?.status === 'ERROR' ? 'Erro no apontamento' : domain?.status === 'PENDING' ? 'Aguardando apontamento' : 'Não configurado';
      const type = domain?.domain_type === 'ROOT' ? 'Domínio próprio' : domain ? 'Subdomínio' : '—';
      const address = domain?.access_url ? `<a href="${escape(domain.access_url)}" target="_blank" rel="noopener">${escape(domain.hostname)}</a>` : escape(domain?.hostname || '—');
      const name = `${item.depth ? '↳ ' : ''}${escape(item.organization_name)}`;
      return `<tr data-platform-domain-row data-search="${escape(`${item.organization_name} ${item.parent_organization_name || ''} ${domain?.hostname || ''}`).toLowerCase()}"><td><strong>${name}</strong>${item.parent_organization_name ? `<small>Empresa: ${escape(item.parent_organization_name)}</small>` : ''}</td><td>${address}</td><td>${type}</td><td><span class="platform-admin-status ${domain?.status === 'VERIFIED' ? 'is-active' : 'is-paused'}">${status}</span></td></tr>`;
    }).join('');
    return `<div class="platform-admin-section-heading"><div><p class="eyebrow">GESTÃO DA PLATAFORMA</p><h2>Domínios</h2><p>Consulte os domínios próprios e subdomínios das empresas e subempresas.</p></div></div><label class="platform-admin-search"><span class="icon" aria-hidden="true">⌕</span><input type="search" data-platform-domain-search placeholder="Buscar por empresa ou domínio" aria-label="Buscar domínios"></label><section class="panel platform-admin-panel"><div class="panel-header"><div><h3>Domínios cadastrados</h3><small>O tipo e o status são exibidos separadamente para cada empresa.</small></div><small>${number(organizations.length)} empresas</small></div><div class="table-wrap platform-admin-table-wrap"><table><thead><tr><th>Empresa</th><th>Endereço</th><th>Tipo</th><th>Status</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="platform-admin-empty">Nenhuma empresa cadastrada.</td></tr>'}</tbody></table></div></section>`;
  }

  const platformAdminCompanyActions = (customerId, companyName) => `<div class="platform-admin-company-header-actions">
    <button type="button" class="btn btn-ghost" data-action="back-to-clients">Voltar à administração</button>
    <button type="button" class="btn btn-secondary" data-action="edit-customer" data-id="${escape(customerId)}">Editar cadastro</button>
    <button type="button" class="btn btn-secondary" data-action="add-licenses" data-id="${escape(customerId)}">Licenças</button>
    <button type="button" class="btn btn-secondary" data-action="platform-admin-company-white-label" data-id="${escape(customerId)}" data-name="${escape(companyName)}">Identidade do aplicativo</button>
    <button type="button" class="btn btn-primary" data-action="platform-admin-enter-company" data-id="${escape(customerId)}" data-name="${escape(companyName)}">Entrar na empresa</button>
  </div>`;

  const baseLoadOrganizationDetail = loadOrganizationDetail;
  async function loadAdminCompanyDomain(orgId, orgName) {
    const data = await request(`/api/admin/organizations/${encodeURIComponent(orgId)}/domain`);
    const domain = data.domain || {};
    const statusClass = domain.status === 'VERIFIED' ? 'badge-active' : domain.status === 'ERROR' ? 'badge-danger' : 'badge-pending';
    const statusText = domain.status === 'VERIFIED' ? 'Ativo e validado' : domain.status === 'ERROR' ? 'Apontamento não validado' : domain.status === 'PENDING' ? 'Aguardando apontamento' : 'Ainda não configurado';
    const target = data.cname_target || domain.target_host || 'app.tecplayer.com';
    return `<section class="panel tenant-domain-panel platform-company-domain-panel"><div class="panel-header"><div><h3>Domínio da empresa</h3><small>Configuração exclusiva de ${escape(orgName || 'esta empresa')}.</small></div><span class="badge ${statusClass}">${statusText}</span></div><div class="split-grid tenant-domain-grid"><div class="field"><label for="platform-company-domain-hostname">Subdomínio</label><input id="platform-company-domain-hostname" data-platform-company-domain-hostname value="${escape(domain.hostname || '')}" placeholder="painel.suaempresa.com" autocomplete="off"><small class="muted-copy">Informe o subdomínio completo, sem caminhos ou portas.</small></div><div class="tenant-domain-instructions"><strong>Como apontar</strong><p>No painel DNS do domínio, crie um registro <b>CNAME</b>:</p><div class="tenant-dns-row"><span>Nome</span><code>${escape(domain.hostname ? domain.hostname.split('.')[0] : 'painel')}</code></div><div class="tenant-dns-row"><span>Destino</span><code>${escape(target)}</code></div><small class="muted-copy">Depois de salvar no provedor DNS, aguarde a propagação e valide o apontamento.</small></div></div><div class="actions tenant-domain-actions"><button class="btn btn-primary" type="button" data-action="platform-company-domain-save">Salvar subdomínio</button>${domain.hostname ? '<button class="btn btn-secondary" type="button" data-action="platform-company-domain-verify">Validar apontamento</button>' : ''}${domain.access_url ? `<a class="btn btn-ghost" href="${escape(domain.access_url)}" target="_blank" rel="noopener">Abrir domínio</a>` : ''}</div>${domain.last_error ? `<p class="tenant-domain-message is-error">${escape(domain.last_error)}</p>` : domain.status === 'VERIFIED' ? '<p class="tenant-domain-message is-success">O domínio está validado e associado a esta empresa.</p>' : '<p class="tenant-domain-message">O domínio só ficará ativo depois que o CNAME apontar para o destino indicado.</p>'}</section>`;
  }

  loadOrganizationDetail = async function loadOrganizationDetailWithPlatformAdminActions(orgId, orgName, tab = 'summary') {
    const isPlatformCompany = state.user?.role === 'SUPER_ADMIN' && String(orgId).startsWith('customer-');
    let html = await baseLoadOrganizationDetail(orgId, orgName, tab === 'domain' && isPlatformCompany ? 'summary' : tab);
    if (tab === 'users') {
      html = html.replace('<div class="panel-header"><h3>Usuários</h3></div>', '<div class="panel-header"><div><h3>Usuários</h3><small>O perfil vale para esta empresa. O status da conta vale para todas as empresas.</small></div></div>');
    }
    if (!isPlatformCompany) return html;
    const customerId = String(orgId).slice('customer-'.length);
    const actions = platformAdminCompanyActions(customerId, orgName || 'Empresa');
    html = html
      .replace(/<p>Empresa selecionada:[\s\S]*?· escopo organizacional<\/p>/, '<p>Configurações da empresa · escopo administrativo</p>')
      .replace(/<button[^>]*data-action="back-to-clients"[^>]*>[\s\S]*?<\/button>/, actions);
    const tabsMatch = html.match(/<div class="tabs">([\s\S]*?)<\/div>/);
    if (tabsMatch && !tabsMatch[0].includes('data-tab="domain"')) {
      const domainTab = `<button class="btn ${tab === 'domain' ? 'btn-primary' : 'btn-ghost'}" data-action="organization-tab" data-id="${escape(orgId)}" data-name="${escape(orgName || '')}" data-tab="domain">Domínio</button>`;
      html = html.replace(tabsMatch[0], `<div class="tabs">${tabsMatch[1]}${domainTab}</div>`);
    }
    if (tab === 'domain') {
      const panel = await loadAdminCompanyDomain(orgId, orgName);
      const panelStart = html.lastIndexOf('<section class="panel">');
      const panelEnd = panelStart >= 0 ? html.indexOf('</section>', panelStart) + '</section>'.length : -1;
      if (panelStart >= 0 && panelEnd > panelStart) html = `${html.slice(0, panelStart)}${panel}${html.slice(panelEnd)}`;
    }
    return html;
  };

  document.getElementById('content')?.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action="platform-company-domain-save"], [data-action="platform-company-domain-verify"]');
    if (!target || state.user?.role !== 'SUPER_ADMIN' || !String(state.organizationId || '').startsWith('customer-')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const organizationId = encodeURIComponent(state.organizationId);
    try {
      target.disabled = true;
      if (target.dataset.action === 'platform-company-domain-save') {
        const hostname = document.querySelector('[data-platform-company-domain-hostname]')?.value || '';
        await request(`/api/admin/organizations/${organizationId}/domain`, { method: 'PUT', body: JSON.stringify({ hostname }) });
        toast('Domínio salvo para esta empresa.');
      } else {
        await request(`/api/admin/organizations/${organizationId}/domain/verify`, { method: 'POST', body: JSON.stringify({}) });
        toast('Validação do domínio concluída.');
      }
      await renderViewQueued();
    } catch (error) {
      target.disabled = false;
      toast(error.message || 'Não foi possível atualizar o domínio.', true);
    }
  }, true);

  document.getElementById('content')?.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action="target-new-user"], [data-action="target-edit-user"]');
    if (!target || state.user?.role !== 'SUPER_ADMIN' || !String(state.organizationId || '').startsWith('customer-')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const organizationId = encodeURIComponent(state.organizationId);
    const companyName = escape(state.organizationName || 'esta empresa');
    if (target.dataset.action === 'target-new-user') {
      openModal('Adicionar usuário à empresa', `<p class="platform-admin-user-scope-note"><strong>O perfil define o acesso somente a ${companyName}.</strong> Nome, e-mail e senha pertencem à conta do usuário.</p><div class="field"><label>Nome</label><input name="name" maxlength="120" required></div><div class="field"><label>Usuário ou e-mail</label><input name="email" type="text" maxlength="160" required></div><div class="field"><label>Senha inicial</label><input name="password" type="password" minlength="3" required></div><div class="field"><label>Perfil nesta empresa</label><select name="role"><option value="EDITOR" selected>Editor</option><option value="ADMIN">Administrador</option></select></div>`, 'Criar acesso', async (form) => {
        await request(`/api/admin/organizations/${organizationId}/users`, { method: 'POST', body: JSON.stringify(Object.fromEntries(form.entries())) });
        toast('Acesso criado para esta empresa.');
      });
      return;
    }
    const user = { id: target.dataset.id, name: target.dataset.name, email: target.dataset.email, role: target.dataset.role };
    openModal('Configurar acesso do usuário', `<p class="platform-admin-user-scope-note"><strong>O perfil vale somente para ${companyName}.</strong> Nome, e-mail e senha alteram a conta do usuário em todas as empresas às quais ela tem acesso. O status da conta é global.</p><div class="field"><label>Nome da conta</label><input name="name" maxlength="120" value="${escape(user.name)}" required></div><div class="field"><label>Usuário ou e-mail da conta</label><input name="email" type="text" maxlength="160" value="${escape(user.email)}" required></div><div class="field"><label>Nova senha</label><input name="password" type="password" minlength="3" placeholder="Deixe em branco para manter a senha"></div><div class="field"><label>Perfil nesta empresa</label><select name="role"><option value="EDITOR" ${user.role === 'EDITOR' || user.role === 'VIEWER' ? 'selected' : ''}>Editor</option><option value="ADMIN" ${user.role === 'ADMIN' ? 'selected' : ''}>Administrador</option></select></div>`, 'Salvar acesso', async (form) => {
      await request(`/api/admin/organizations/${organizationId}/users/${encodeURIComponent(user.id)}`, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(form.entries())) });
      toast('Acesso atualizado.');
    });
  }, true);

  async function loadAdminUsers(role = '') {
    const query = new URLSearchParams({ limit: '50', offset: String(state.platformAdminUserOffset || 0) });
    if (state.platformAdminUserQuery) query.set('q', state.platformAdminUserQuery);
    query.set('status', state.platformAdminUserStatus || 'ACTIVE');
    if (role) query.set('role', role);
    else if (state.platformAdminUserRole) query.set('role', state.platformAdminUserRole);
    const data = await request(`/api/admin/users?${query}`);
    const users = data.users || [];
    const page = data.pagination || { total: users.length, limit: 50, offset: 0 };
    const rows = users.length ? users.map((user) => {
      const links = user.company_links || [];
      const companies = links.length ? links.map(link => `<div><strong>${escape(link.name)}</strong><small>${escape(translateText(link.parent_organization_id ? 'Subempresa' : 'Empresa principal'))}${link.parent_organization_id && link.parent_name ? ' · ' + escape(link.parent_name) : ''}</small></div>`).join('') : escape(user.customer_name || (user.role === 'SUPER_ADMIN' ? 'Acesso à plataforma' : 'Sem empresa vinculada'));
      const edit = user.deleted_at ? '' : `<button type="button" class="btn btn-ghost" data-action="platform-admin-edit-user" data-id="${escape(user.id)}" data-name="${escape(user.name)}" data-email="${escape(user.email)}" data-status="${escape(user.status)}">${icon('edit')}Editar</button>`;
      const remove = user.deleted_at ? `<button type="button" class="btn btn-ghost" data-action="platform-admin-restore-user" data-id="${escape(user.id)}">${escape(translateText('Restaurar'))}</button>` : user.id === state.user.id ? '' : `<button type="button" class="btn btn-ghost directory-delete-button" aria-label="Excluir" title="Excluir" data-action="platform-admin-delete-user" data-id="${escape(user.id)}" data-name="${escape(user.name)}">${icon('trash')}</button>`;
      const actions = `<div class="actions">${edit}${remove}</div>`;
      return `<tr><td><strong>${escape(user.name)}</strong><small>${escape(user.email)}</small></td><td>${user.role === 'SUPER_ADMIN' ? 'Super Admin' : (user.organization_roles || '').split(',').includes('EDITOR') && !(user.organization_roles || '').split(',').includes('ADMIN') ? 'Editor' : 'Administrador de empresa'}</td><td>${companies}</td><td>${user.deleted_at ? 'Excluído' : user.status === 'ACTIVE' ? 'Ativo' : 'Suspenso'}</td><td>${user.created_at ? new Date(user.created_at).toLocaleDateString('pt-BR') : '—'}</td><td>${actions}</td></tr>`;
    }).join('') : '<tr><td colspan="6" class="platform-admin-empty">Nenhum usuário corresponde à busca.</td></tr>';
    return `<div class="platform-admin-section-heading"><div><p class="eyebrow">ACESSO GLOBAL</p><h2>Usuários</h2><p>Consulta de contas e empresas associadas. Papéis são definidos no servidor.</p></div></div>
      <form class="platform-admin-user-filters" data-platform-user-search-form><label class="platform-admin-search"><span class="icon" aria-hidden="true">⌕</span><input type="search" name="q" value="${escape(state.platformAdminUserQuery)}" placeholder="Buscar nome, e-mail ou empresa" aria-label="Buscar usuários"></label><select class="platform-user-role-select" name="role" aria-label="Filtrar papel"><option value="" ${!state.platformAdminUserRole ? 'selected' : ''}>Todos os papéis</option><option value="TENANT_ADMIN" ${state.platformAdminUserRole === 'TENANT_ADMIN' ? 'selected' : ''}>Administradores de empresa</option><option value="EDITOR" ${state.platformAdminUserRole === 'EDITOR' ? 'selected' : ''}>Editor</option><option value="SUPER_ADMIN" ${state.platformAdminUserRole === 'SUPER_ADMIN' ? 'selected' : ''}>Super Admins</option></select><select class="lifecycle-status-select" name="status" aria-label="Filtrar status">${[['ACTIVE','Ativos'],['DELETED','Excluídos'],['SUSPENDED','Suspensos']].map(([key,label]) => `<option value="${key}" ${(state.platformAdminUserStatus || 'ACTIVE')===key?'selected':''}>${escape(translateText(label))}</option>`).join('')}</select></form>
      <section class="panel platform-admin-panel"><div class="panel-header"><h3>Contas</h3><small>${number(page.total)} registros</small></div><div class="table-wrap platform-admin-table-wrap"><table><thead><tr><th>Conta</th><th>Papel</th><th>Empresa</th><th>Status</th><th>Criada em</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table></div><footer class="platform-admin-pagination"><span>${page.total ? `${page.offset + 1}–${Math.min(page.offset + users.length, page.total)} de ${page.total}` : '0 registros'}</span><div><button class="btn btn-ghost" type="button" data-action="platform-admin-users-page" data-offset="${Math.max(0, page.offset - page.limit)}" ${page.offset <= 0 ? 'disabled' : ''}>Anterior</button><button class="btn btn-ghost" type="button" data-action="platform-admin-users-page" data-offset="${page.offset + page.limit}" ${page.offset + users.length >= page.total ? 'disabled' : ''}>Próxima</button></div></footer></section>`;
  }

  async function loadAdminAccess() {
    const query = new URLSearchParams({ limit: '100', role: 'SUPER_ADMIN' });
    const data = await request(`/api/admin/users?${query}`);
    const users = data.users || [];
    const rows = users.length ? users.map((user) => `<tr><td><strong>${escape(user.name)}</strong><small>${escape(user.email)}</small></td><td>${user.status === 'ACTIVE' ? 'Ativo' : 'Suspenso'}</td><td>${user.created_at ? new Date(user.created_at).toLocaleDateString('pt-BR') : '—'}</td></tr>`).join('') : '<tr><td colspan="3" class="platform-admin-empty">Nenhuma conta Super Admin encontrada.</td></tr>';
    return `<div class="platform-admin-section-heading"><div><p class="eyebrow">GOVERNANÇA</p><h2>Acesso à plataforma</h2><p>Contas com privilégio global podem consultar e administrar todas as empresas.</p></div></div><div class="platform-admin-notice"><strong>Alteração de privilégio</strong><span>O TecPlay ainda não tem um fluxo auditável para conceder ou revogar Super Admin pela interface. Esta lista é somente para consulta; não altere o papel de uma conta nesta tela.</span></div><section class="panel platform-admin-panel"><div class="panel-header"><h3>Super Admins</h3><small>${number(data.pagination?.total ?? users.length)} contas</small></div><div class="table-wrap platform-admin-table-wrap"><table><thead><tr><th>Conta</th><th>Status</th><th>Criada em</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }

  async function loadPlatformAdmin() {
    if (state.user?.role !== 'SUPER_ADMIN') throw new Error('Esta área é exclusiva para Super Admin.');
    const section = sections.some(([id]) => id === state.platformAdminSection) ? state.platformAdminSection : 'overview';
    let content;
    if (section === 'overview') content = await loadAdminOverview();
    else if (section === 'companies') content = await loadAdminCompanies();
    else if (section === 'domains') content = await loadAdminDomains();
    else if (section === 'licenses') content = await loadLicenses();
    else if (section === 'terminals') content = await loadTerminals();
    else if (section === 'activations') content = await loadActivations();
    else if (section === 'users') content = await loadAdminUsers();
    else if (section === 'access') content = await loadAdminAccess();
    else if (section === 'audit') content = await loadAudit();
    else if (section === 'reports') content = await loadReports();
    return `<div class="platform-admin-shell">${sectionTabs()}<div class="platform-admin-content">${content}</div></div>`;
  }

  const originalRenderView = renderView;
  const originalLoadTenantDomainView = loadTenantDomainView;
  loadTenantDomainView = async function loadTenantDomainViewForSuperAdmin() {
    const organizationId = state.organizationId || state.user?.organizationId || state.user?.organizationRootId;
    if (state.user?.role !== 'SUPER_ADMIN' || !organizationId) return originalLoadTenantDomainView();
    const data = await request(`/api/admin/organizations/${encodeURIComponent(organizationId)}/domains`);
    const organizations = data.organizations || [];
    const rows = organizations.map((item) => {
      const domain = item.domain;
      const status = domain?.status === 'VERIFIED' ? 'Ativo e validado' : domain?.status === 'ERROR' ? 'Erro no apontamento' : domain?.status === 'PENDING' ? 'Aguardando apontamento' : 'Não configurado';
      const type = domain?.domain_type === 'ROOT' ? 'Domínio próprio' : domain ? 'Subdomínio' : '—';
      const address = domain?.access_url ? `<a href="${escape(domain.access_url)}" target="_blank" rel="noopener">${escape(domain.hostname)}</a>` : escape(domain?.hostname || '—');
      const name = `${item.depth ? '↳ ' : ''}${escape(item.organization_name)}`;
      return `<tr><td><strong>${name}</strong>${item.parent_organization_name ? `<small>Empresa: ${escape(item.parent_organization_name)}</small>` : ''}</td><td>${address}</td><td>${type}</td><td><span class="platform-admin-status ${domain?.status === 'VERIFIED' ? 'is-active' : 'is-paused'}">${status}</span></td><td><button type="button" class="btn btn-secondary" data-configure-company-domain="${escape(item.organization_id)}" data-company-name="${escape(item.organization_name)}">Configurar</button></td></tr>`;
    }).join('');
    return `<div class="view-header"><div><h2>Domínios</h2><p>Domínios de ${escape(state.organizationName || organizations[0]?.organization_name || 'esta empresa')} e das empresas vinculadas.</p></div></div><section class="panel platform-admin-panel"><div class="panel-header"><div><h3>Domínios da empresa</h3><small>Esta lista inclui a empresa selecionada e todas as suas subempresas.</small></div><small>${number(organizations.length)} empresas</small></div><div class="table-wrap platform-admin-table-wrap"><table><thead><tr><th>Empresa</th><th>Endereço</th><th>Tipo</th><th>Status</th><th>Ações</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="platform-admin-empty">Nenhuma empresa encontrada.</td></tr>'}</tbody></table></div></section>`;
  };

  async function openScopedDomainConfiguration(orgId, orgName) {
    const data = await request(`/api/admin/organizations/${encodeURIComponent(orgId)}/domain`);
    const domain = data.domain || {};
    const type = domain.domain_type || 'SUBDOMAIN';
    const body = `<p><strong>${escape(orgName)}</strong></p>
      <div class="field"><label>Tipo de domínio</label><select name="domain_type"><option value="SUBDOMAIN" ${type === 'SUBDOMAIN' ? 'selected' : ''}>Subdomínio</option><option value="ROOT" ${type === 'ROOT' ? 'selected' : ''}>Domínio próprio</option></select></div>
      <div class="field"><label>Endereço</label><input name="hostname" required autocomplete="off" value="${escape(domain.hostname || '')}" placeholder="painel.suaempresa.com.br"></div>
      <p class="muted-copy">Destino DNS: <strong>${escape(data.cname_target || '')}</strong></p>
      ${domain.hostname ? '<button type="button" class="btn btn-secondary" data-configure-domain-verify>Validar apontamento</button>' : ''}
      ${domain.last_error ? `<p class="tenant-domain-message is-error">${escape(domain.last_error)}</p>` : ''}`;
    openModal('Configurar domínio', body, 'Salvar domínio', async (form) => {
      await request(`/api/admin/organizations/${encodeURIComponent(orgId)}/domain`, { method: 'PUT', body: JSON.stringify({ hostname: form.get('hostname'), domain_type: form.get('domain_type') }) });
      toast('Domínio salvo para esta empresa.');
    });
    document.querySelector('[data-configure-domain-verify]')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const result = await request(`/api/admin/organizations/${encodeURIComponent(orgId)}/domain/verify`, { method: 'POST', body: JSON.stringify({}) });
        document.getElementById('modalRoot').innerHTML = '';
        toast(result.domain?.status === 'VERIFIED' ? 'Domínio validado.' : result.domain?.last_error || 'DNS pendente.', result.domain?.status !== 'VERIFIED');
        await renderView();
      } catch (error) { button.disabled = false; toast(error.message, true); }
    });
  }
  document.getElementById('content')?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-configure-company-domain]');
    if (!button || state.user?.role !== 'SUPER_ADMIN') return;
    button.disabled = true;
    try { await openScopedDomainConfiguration(button.dataset.configureCompanyDomain, button.dataset.companyName); }
    catch (error) { toast(error.message, true); }
    finally { button.disabled = false; }
  });
  renderView = async function renderViewWithPlatformAdmin() {
    if (state.view !== 'platform-admin' || state.user?.role !== 'SUPER_ADMIN') {
      document.getElementById('appShell')?.classList.remove('platform-admin-mode');
      return originalRenderView();
    }
    if (state.organizationId) {
      state.platformAdminOrganizationId = state.organizationId;
      state.platformAdminOrganizationName = state.organizationName || '';
    }
    // Global administration keeps the active company for the header and subsequent navigation.
    state.organizationTab = 'summary';
    state.playlistOrganizationId = null;
    document.getElementById('appShell')?.classList.add('platform-admin-mode');
    setHeader();
    renderNav();
    setLoading('Carregando administração…');
    const root = document.getElementById('content');
    try {
      root.innerHTML = await loadPlatformAdmin();
      root.removeAttribute('aria-busy');
      if (typeof refreshUserProfileHeader === 'function') refreshUserProfileHeader();
    } catch (error) {
      root.innerHTML = `<section class="panel"><div class="empty"><strong>Não foi possível carregar a administração</strong>${escape(error?.message || 'Tente atualizar a tela.')}</div></section>`;
      root.removeAttribute('aria-busy');
    }
  };

  document.getElementById('content')?.addEventListener('click', async (event) => {
    const companyAction = event.target.closest('[data-action="platform-admin-configure-company"], [data-action="platform-admin-enter-company"], [data-action="platform-admin-company-white-label"]');
    if (companyAction) {
      const action = companyAction.dataset.action;
      const customerId = companyAction.dataset.id;
      const companyName = companyAction.dataset.name || 'Empresa';
      if (!customerId) return;
      event.preventDefault();
      if (action === 'platform-admin-configure-company') {
        state.organizationReturnView = 'platform-admin';
        state.organizationListScrollY = 0;
        state.organizationId = `customer-${customerId}`;
        state.organizationName = companyName;
        try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id: state.organizationId, name: companyName })); } catch (_) {}
        state.organizationTab = 'summary';
        state.view = 'organizations';
        await renderViewQueued();
      } else if (action === 'platform-admin-enter-company') {
        state.organizationReturnView = 'platform-admin';
        state.organizationListScrollY = 0;
        state.organizationId = `customer-${customerId}`;
        state.organizationName = companyName;
        try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id: state.organizationId, name: companyName })); } catch (_) {}
        state.organizationTab = 'summary';
        state.view = 'overview';
        await renderViewQueued();
      } else if (action === 'platform-admin-company-white-label') {
        state.organizationReturnView = 'platform-admin';
        state.organizationListScrollY = 0;
        state.organizationId = `customer-${customerId}`;
        state.organizationName = companyName;
        state.organizationTab = 'white-label';
        state.view = 'customers';
        if (typeof resetWhiteLabelLogoDraft === 'function') resetWhiteLabelLogoDraft();
        if (typeof whiteLabelBuildToken !== 'undefined') whiteLabelBuildToken += 1;
        await renderViewQueued();
      }
      return;
    }
    const sectionButton = event.target.closest('[data-platform-admin-section]');
    if (sectionButton) {
      event.preventDefault();
      state.platformAdminSection = sectionButton.dataset.platformAdminSection;
      state.platformAdminUserOffset = 0;
      await renderViewQueued();
      return;
    }
    const action = event.target.closest('[data-action="platform-admin-users-page"]');
    if (action) {
      state.platformAdminUserOffset = Math.max(0, Number(action.dataset.offset) || 0);
      await renderViewQueued();
    }
  });

  document.getElementById('content')?.addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-action="platform-admin-edit-user"]');
    if (edit) {
      const self = edit.dataset.id === state.user.id;
      openModal('Editar usuário', `<div class="field"><label>Nome</label><input name="name" required maxlength="120" value="${escape(edit.dataset.name)}"></div><div class="field"><label>Usuário ou e-mail</label><input name="email" required maxlength="160" value="${escape(edit.dataset.email)}"></div><div class="field"><label>Nova senha</label><input name="password" type="password" placeholder="Deixe em branco para manter a senha"></div><div class="field"><label>Status</label><select name="status"><option value="ACTIVE" ${edit.dataset.status === 'ACTIVE' ? 'selected' : ''}>Ativo</option><option value="SUSPENDED" ${edit.dataset.status === 'SUSPENDED' ? 'selected' : ''} ${self ? 'disabled' : ''}>Suspenso</option></select></div>`, 'Salvar alterações', async form => {
        await request('/api/admin/users/'+encodeURIComponent(edit.dataset.id), { method:'PATCH', body:JSON.stringify(Object.fromEntries(form.entries())) });
        toast('Usuário atualizado.');
      });
      return;
    }
    const restore = event.target.closest('[data-action="platform-admin-restore-user"]');
    if (restore) {
      try { await request(`/api/admin/users/${encodeURIComponent(restore.dataset.id)}/restore`, { method:'POST' }); await renderViewQueued(); }
      catch (error) { toast(error.message, true); }
      return;
    }
    const button = event.target.closest('[data-action="platform-admin-delete-user"]');
    if (!button) return;
    openModal('Excluir usuário', `<p><strong>${escape(button.dataset.name)}</strong></p><p>A conta perderá o acesso e poderá ser restaurada em Excluídos.</p>`, 'Excluir', async () => {
      await request(`/api/admin/users/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) });
      toast('Usuário excluído.');
    }, 'btn-danger');
  });

  document.getElementById('content')?.addEventListener('change', (event) => {
    if (!event.target.matches('[data-platform-user-search-form] select')) return;
    event.target.form.requestSubmit();
  });

  document.getElementById('content')?.addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-platform-user-search-form]');
    if (!form) return;
    event.preventDefault();
    const values = new FormData(form);
    state.platformAdminUserQuery = String(values.get('q') || '').trim();
    state.platformAdminUserRole = String(values.get('role') || '');
    state.platformAdminUserStatus = String(values.get('status') || '');
    state.platformAdminUserOffset = 0;
    await renderViewQueued();
  });

  let globalUserSearchTimer;
  let globalUserSearchVersion = 0;
  document.getElementById('content')?.addEventListener('input', (event) => {
    const input = event.target.closest('[data-platform-user-search-form] input[name="q"]');
    if (!input) return;
    const form = input.form;
    const version = ++globalUserSearchVersion;
    clearTimeout(globalUserSearchTimer);
    globalUserSearchTimer = setTimeout(async () => {
      if (!form?.isConnected) return;
      state.platformAdminUserQuery = input.value.trim();
      state.platformAdminUserOffset = 0;
      try {
        const html = await loadAdminUsers();
        if (version !== globalUserSearchVersion || !form.isConnected) return;
        const fragment = document.createElement('div');
        fragment.innerHTML = html;
        const next = fragment.querySelector('.platform-admin-panel');
        const current = form.parentElement.querySelector('.platform-admin-panel');
        if (next && current) current.replaceWith(next);
      } catch (error) {
        if (version === globalUserSearchVersion && form.isConnected) toast(error.message, true);
      }
    }, 250);
  });
  document.getElementById('content')?.addEventListener('input', (event) => {
    const domainInput = event.target.closest('[data-platform-domain-search]');
    if (domainInput) {
      const query = domainInput.value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
      document.querySelectorAll('[data-platform-domain-row]').forEach((row) => {
        const value = row.dataset.search.normalize('NFD').replace(/[̀-ͯ]/g, '');
        row.hidden = Boolean(query && !value.includes(query));
      });
      return;
    }
    const input = event.target.closest('[data-platform-company-search]');
    if (!input) return;
    const query = input.value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    document.querySelectorAll('[data-platform-company-row]').forEach((row) => {
      const value = row.dataset.search.normalize('NFD').replace(/[̀-ͯ]/g, '');
      row.hidden = Boolean(query && !value.includes(query));
    });
  });
})();
