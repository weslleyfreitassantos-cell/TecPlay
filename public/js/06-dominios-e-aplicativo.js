function tenantDomainUsesPlatformSubdomain(draft = tenantDomainWizard) {
  return draft?.domain_type === 'SUBDOMAIN' && !draft?.legacySubdomain;
}
function createTenantDomainDraft(domain = tenantDomainCurrent) {
  const hostname = String(domain?.hostname || '');
  const domainType = domain?.domain_type === 'ROOT' ? 'ROOT' : 'SUBDOMAIN';
  return {
    step: 0,
    hostname,
    domain_type: domainType,
    legacySubdomain: domainType === 'SUBDOMAIN' && Boolean(hostname) && !isTenantPlatformSubdomain(hostname)
  };
}
function activeTenantDomainOrganizationId() {
  return String(state.organizationId || state.user?.organizationId || state.user?.organizationRootId || '');
}
function renderTenantOrganizationDomains() {
  const organizations = tenantOrganizationDomains;
  const selectedOrganizationId = activeTenantDomainOrganizationId();
  const canConfigure = state.user?.role === 'SUPER_ADMIN' && Boolean(selectedOrganizationId);
  const rows = organizations.map((item) => {
    const registered = item.domain;
    const selected = String(item.organization_id || item.id || '') === selectedOrganizationId;
    const status = registered?.status === 'VERIFIED' ? 'Ativo e validado' : registered?.status === 'ERROR' ? 'Erro no apontamento' : registered?.status === 'PENDING' ? 'Aguardando apontamento' : 'Não configurado';
    const type = registered?.domain_type === 'ROOT' ? 'Domínio próprio' : registered ? 'Subdomínio' : '—';
    const address = registered?.access_url ? `<a href="${escapeHtml(registered.access_url)}" target="_blank" rel="noopener">${escapeHtml(registered.hostname)}</a>` : escapeHtml(registered?.hostname || '—');
    const action = canConfigure ? `<td class="domain-action-cell"><button type="button" class="btn btn-secondary" data-configure-tenant-domain="${escapeHtml(item.organization_id || item.id)}" data-company-name="${escapeHtml(item.organization_name)}">Configurar</button></td>` : '';
    return `<tr class="${selected ? 'is-selected' : ''}"><td><strong>${item.depth ? '↳ ' : ''}${escapeHtml(item.organization_name)}</strong>${item.parent_organization_name ? `<small>Empresa: ${escapeHtml(item.parent_organization_name)}</small>` : ''}${selected ? '<small>Empresa selecionada</small>' : ''}</td><td>${address}</td><td class="domain-centered-cell">${type}</td><td class="domain-centered-cell"><span class="platform-admin-status ${registered?.status === 'VERIFIED' ? 'is-active' : 'is-paused'}">${status}</span></td>${action}</tr>`;
  }).join('');
  return `<section class="panel tenant-organization-domains"><div class="panel-header"><div><h3>Domínios da empresa</h3><small>Registros de ${escapeHtml(state.user?.organizationRootName || state.organizationName || 'sua empresa')} e das empresas vinculadas.</small></div><small>${countLabel(organizations.length, 'empresa', 'empresas')}</small></div><div class="table-wrap"><table><thead><tr><th>Empresa</th><th>Endereço</th><th class="domain-centered-cell">Tipo</th><th class="domain-centered-cell">Status</th>${canConfigure ? '<th class="domain-action-cell">Ações</th>' : ''}</tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty">Nenhuma empresa encontrada.</td></tr>'}</tbody></table></div></section>`;
}
function renderTenantExistingDomainNotice() {
  const domain = tenantDomainCurrent;
  if (!domain?.hostname) return '';
  const active = String(domain.status || '').toUpperCase() === 'VERIFIED';
  return `<div class="tenant-domain-existing-notice ${active ? 'is-active' : ''}" role="status"><span aria-hidden="true">${active ? '✓' : 'i'}</span><div><strong>${active ? 'Subdomínio já configurado para esta empresa' : 'Endereço já cadastrado para esta empresa'}</strong><small>https://${escapeHtml(domain.hostname)} · ${tenantDomainStatusLabel(domain.status)}</small></div></div>`;
}
function readTenantDomainDraftHostname() {
  const prefixInput = document.querySelector('[data-tenant-domain-prefix]');
  if (prefixInput && tenantDomainUsesPlatformSubdomain()) {
    const prefix = String(prefixInput.value || '').trim().toLowerCase();
    return prefix ? `${prefix}.${tenantDomainPlatform}` : '';
  }
  const value = document.querySelector('[data-tenant-domain-input]')?.value || '';
  return String(value).trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/\.$/, '');
}
function setTenantDomainAvailabilityMessage(node, message, status = '') {
  if (!node) return;
  node.textContent = message;
  node.dataset.status = status;
  node.hidden = !message;
}
function scheduleTenantDomainAvailabilityCheck(hostname) {
  if (tenantDomainAvailabilityTimer) window.clearTimeout(tenantDomainAvailabilityTimer);
  const sequence = ++tenantDomainAvailabilitySequence;
  const node = document.querySelector('[data-tenant-domain-availability]');
  if (!tenantDomainUsesPlatformSubdomain() || tenantDomainDraftError(hostname, 'SUBDOMAIN')) {
    tenantDomainAvailability = { hostname, status: 'idle', available: null, message: '' };
    setTenantDomainAvailabilityMessage(node, '');
    return;
  }
  tenantDomainAvailability = { hostname, status: 'checking', available: null, message: 'Verificando disponibilidade…' };
  setTenantDomainAvailabilityMessage(node, tenantDomainAvailability.message, 'checking');
  tenantDomainAvailabilityTimer = window.setTimeout(async () => {
    try {
      const result = await request(`/api/studio/domain/availability?prefix=${encodeURIComponent(tenantPlatformSubdomainPrefix(hostname))}`);
      if (sequence !== tenantDomainAvailabilitySequence || hostname !== tenantDomainWizard?.hostname) return;
      tenantDomainAvailability = { hostname, status: result.available ? 'available' : 'taken', available: Boolean(result.available), message: result.message || '' };
      setTenantDomainAvailabilityMessage(node, tenantDomainAvailability.message, tenantDomainAvailability.status);
    } catch (error) {
      if (sequence !== tenantDomainAvailabilitySequence) return;
      tenantDomainAvailability = { hostname, status: 'error', available: null, message: error.message || 'Não foi possível verificar agora.' };
      setTenantDomainAvailabilityMessage(node, tenantDomainAvailability.message, 'error');
    }
  }, 250);
}
async function confirmTenantDomainAvailability(hostname) {
  if (!tenantDomainUsesPlatformSubdomain()) return true;
  const result = await request(`/api/studio/domain/availability?prefix=${encodeURIComponent(tenantPlatformSubdomainPrefix(hostname))}`);
  tenantDomainAvailability = { hostname, status: result.available ? 'available' : 'taken', available: Boolean(result.available), message: result.message || '' };
  setTenantDomainAvailabilityMessage(document.querySelector('[data-tenant-domain-availability]'), tenantDomainAvailability.message, tenantDomainAvailability.status);
  return Boolean(result.available);
}

function tenantDomainStatusLabel(status) {
  return ({ VERIFIED: 'Ativo e validado', PENDING: 'Aguardando apontamento', ERROR: 'Apontamento não validado' }[status] || 'Ainda não configurado');
}
function tenantDomainStepSidebar(step, managedSubdomain = false) {
  const labels = ['Endereço', managedSubdomain ? 'Automático' : 'DNS', 'Marca', 'Revisar'];
  return `<aside class="tenant-domain-wizard-steps"><ol>${labels.map((label, index) => {
    const stateClass = index === step ? 'is-current' : index < step ? 'is-complete' : '';
    const stateLabel = index === step ? 'Em andamento' : index < step ? 'Concluído' : 'Pendente';
    return `<li class="${stateClass}"><span>${index < step ? '✓' : index + 1}</span><div><strong>${label}</strong><small>${stateLabel}</small></div></li>`;
  }).join('')}</ol><p>O domínio só será cadastrado ao concluir a revisão.</p></aside>`;
}
function tenantDomainDraftError(hostname, domainType) {
  if (!hostname || /[\s/?#:@]/.test(hostname)) return 'Informe somente o domínio, sem caminho, porta ou protocolo.';
  const labels = hostname.split('.');
  const normalized = String(hostname || '').toLowerCase();
  const platformSuffix = String(tenantDomainPlatform || 'grupotec.dev.br').toLowerCase();
  const isPlatformDomain = normalized === platformSuffix || normalized.endsWith(`.${platformSuffix}`);
  if (isPlatformDomain && domainType === 'ROOT') return 'Esse endereço pertence à plataforma. Escolha “Subdomínio da plataforma”.';
  if (isPlatformDomain && domainType === 'SUBDOMAIN' && tenantDomainUsesPlatformSubdomain()) {
    const prefix = normalized.slice(0, -(platformSuffix.length + 1));
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(prefix)) return 'Digite apenas um nome de subdomínio, sem pontos ou espaços.';
  }
  if (labels.length < (domainType === 'ROOT' ? 2 : 3) || hostname.length > 253 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label) || label.length > 63)) {
    return domainType === 'ROOT' ? 'Informe um domínio raiz válido, como suaempresa.com.br.' : 'Informe um subdomínio válido, como painel.suaempresa.com.br.';
  }
  return '';
}
const TENANT_MULTI_LABEL_PUBLIC_SUFFIXES = new Set(['ac.uk','co.uk','gov.uk','ltd.uk','me.uk','net.uk','nhs.uk','org.uk','plc.uk','police.uk','sch.uk','com.au','edu.au','gov.au','net.au','org.au','asn.au','id.au','com.br','edu.br','gov.br','mil.br','net.br','org.br','art.br','blog.br','eco.br','emp.br','esp.br','etc.br','far.br','imb.br','ind.br','inf.br','jor.br','lel.br','mus.br','odo.br','ppg.br','pro.br','psc.br','psi.br','qsl.br','rec.br','slg.br','tmp.br','tur.br','tv.br','vet.br','zlg.br','co.jp','ne.jp','or.jp','ac.jp','go.jp','co.nz','net.nz','org.nz','govt.nz','ac.nz','com.mx','org.mx','gob.mx','edu.mx','com.ar','com.cn','net.cn','org.cn','com.sg','com.tr','com.tw','co.in','firm.in','net.in','org.in','gen.in','ind.in']);
function tenantDomainIsApex(hostname) {
  const labels = String(hostname || '').trim().toLowerCase().replace(/\.$/, '').split('.');
  if (labels.length < 2) return false;
  return labels.length === (TENANT_MULTI_LABEL_PUBLIC_SUFFIXES.has(labels.slice(-2).join('.')) ? 3 : 2);
}
function tenantDomainDnsRows(hostname, domainType, target) {
  if (domainType === 'SUBDOMAIN' && isTenantPlatformSubdomain(hostname)) {
    return `<div class="tenant-domain-managed-dns"><strong>Configuração automática</strong><p>A plataforma configura o endereço <b>.${escapeHtml(tenantDomainPlatform)}</b> em segundo plano. Você só escolhe o nome; não precisa ajustar DNS nem validar manualmente.</p></div>`;
  }
  const isApex = tenantDomainIsApex(hostname);
  const recordType = isApex ? 'ALIAS / ANAME' : 'CNAME';
  const recordName = isApex ? '@' : (String(hostname || '').split('.')[0] || 'painel');
  const copyButton = (value, label) => `<button class="btn btn-ghost tenant-domain-copy" type="button" data-action="tenant-domain-copy" data-copy-value="${escapeHtml(value)}" aria-label="Copiar ${label}">Copiar</button>`;
  return `<div class="tenant-domain-dns-records"><div class="tenant-domain-dns-heading"><strong>Registro para criar no seu provedor DNS</strong><small>O nome do tipo de registro pode variar conforme o provedor.</small></div><div class="tenant-domain-dns-row"><span>Tipo</span><code>${recordType}</code></div><div class="tenant-domain-dns-row"><span>Nome</span><div><code>${escapeHtml(recordName)}</code>${copyButton(recordName, 'nome')}</div></div><div class="tenant-domain-dns-row"><span>Destino</span><div><code>${escapeHtml(target)}</code>${copyButton(target, 'destino')}</div></div></div>`;
}
function tenantDomainWizardBody(step, target) {
  const draft = tenantDomainWizard || { hostname: '', domain_type: 'SUBDOMAIN' };
  const type = draft.domain_type === 'ROOT' ? 'ROOT' : 'SUBDOMAIN';
  const hostname = String(draft.hostname || '');
  const safeHostname = escapeHtml(hostname);
  if (step === 0) {
    const subdomainSelected = type === 'SUBDOMAIN';
    const platformSubdomain = subdomainSelected && !draft.legacySubdomain;
    const prefix = tenantPlatformSubdomainPrefix(hostname);
    const addressField = platformSubdomain
      ? `<div class="field tenant-domain-address-field"><label for="tenant-domain-subdomain-prefix">Escolha seu subdomínio</label><div class="tenant-domain-url-field"><span>https://</span><input id="tenant-domain-subdomain-prefix" data-tenant-domain-prefix value="${escapeHtml(prefix)}" placeholder="painel" autocomplete="off" spellcheck="false" aria-describedby="tenant-domain-address-help tenant-domain-address-error tenant-domain-availability"><span class="tenant-domain-fixed-suffix">.${escapeHtml(tenantDomainPlatform)}</span></div><small id="tenant-domain-address-help" class="muted-copy">Digite apenas o nome. O endereço completo usará o domínio da plataforma.</small><small id="tenant-domain-availability" class="tenant-domain-availability" data-tenant-domain-availability role="status" ${tenantDomainAvailability.hostname === hostname ? '' : 'hidden'} data-status="${escapeHtml(tenantDomainAvailability.status)}">${tenantDomainAvailability.hostname === hostname ? escapeHtml(tenantDomainAvailability.message) : ''}</small><small id="tenant-domain-address-error" class="tenant-domain-address-error" data-tenant-domain-error role="status" hidden></small></div>`
      : `<div class="field tenant-domain-address-field"><label for="tenant-domain-hostname">Qual endereço seus clientes vão acessar?</label><div class="tenant-domain-url-field"><span>https://</span><input id="tenant-domain-hostname" data-tenant-domain-input value="${safeHostname}" placeholder="${subdomainSelected ? 'painel.suaempresa.com.br' : 'suaempresa.com.br'}" autocomplete="url" spellcheck="false" aria-describedby="tenant-domain-address-help tenant-domain-address-error"></div><small id="tenant-domain-address-help" class="muted-copy">Digite apenas o domínio, sem caminhos ou portas. Você poderá trocar o endereço antes de concluir.</small><small id="tenant-domain-address-error" class="tenant-domain-address-error" data-tenant-domain-error role="status" hidden></small></div>`;
    return `<div class="tenant-domain-type-cards">
      <button class="tenant-domain-type-card ${subdomainSelected ? 'is-selected' : ''}" type="button" data-action="tenant-domain-mode" data-domain-type="SUBDOMAIN" aria-pressed="${subdomainSelected}">
        <span class="tenant-domain-type-icon">◎</span><span><strong>Subdomínio da plataforma</strong><small>Escolha um nome · por exemplo, painel.${escapeHtml(tenantDomainPlatform)}</small></span>${subdomainSelected ? '<b aria-hidden="true">✓</b>' : ''}
      </button>
      <button class="tenant-domain-type-card ${!subdomainSelected ? 'is-selected' : ''}" type="button" data-action="tenant-domain-mode" data-domain-type="ROOT" aria-pressed="${!subdomainSelected}">
        <span class="tenant-domain-type-icon">◇</span><span><strong>Domínio próprio</strong><small>Seu endereço principal · por exemplo, suaempresa.com.br</small></span>${!subdomainSelected ? '<b aria-hidden="true">✓</b>' : ''}
      </button>
    </div>
    ${addressField}
    <div class="tenant-domain-address-preview"><span>Prévia do endereço</span><strong data-tenant-domain-preview>https://${safeHostname || (subdomainSelected ? `painel.${tenantDomainPlatform}` : 'suaempresa.com.br')}</strong></div>`;
  }
  if (step === 1) {
    if (type === 'SUBDOMAIN' && isTenantPlatformSubdomain(hostname)) {
      return `<div class="tenant-domain-browser-preview"><div><i></i><i></i><i></i><span>Endereço que será usado pelos clientes</span></div><strong>https://${safeHostname}</strong></div>${tenantDomainDnsRows(hostname, type, target)}<div class="tenant-domain-help-note"><span aria-hidden="true">✓</span><p>Ao salvar, o TecPlay ativa o endereço e o encaminha automaticamente para esta empresa.</p></div>`;
    }
    return `<div class="tenant-domain-browser-preview"><div><i></i><i></i><i></i><span>Endereço que será usado pelos clientes</span></div><strong>https://${safeHostname}</strong></div><p class="tenant-domain-step-copy">No painel DNS onde seu domínio está registrado, crie este apontamento:</p>
      ${tenantDomainDnsRows(hostname, type, target)}
      <div class="tenant-domain-help-note"><span aria-hidden="true">ⓘ</span><p>${tenantDomainIsApex(hostname) ? 'Para domínio raiz, use ALIAS/ANAME ou CNAME flattening se o seu provedor oferecer. O TecPlay confere se os endereços A/AAAA resultantes correspondem ao destino.' : 'Para este subdomínio, crie um CNAME com o nome mostrado acima. O destino deve ser exatamente o endereço indicado, sem adicionar https://.'} Depois de salvar, aguarde a propagação do DNS; ela pode levar algum tempo.</p></div>`;
  }
  if (step === 2) {
    const brand = tenantBrandingData || {};
    const brandName = escapeHtml(state.user?.organizationName || state.user?.organizationRootName || 'Sua empresa');
    const platformSubdomain = type === 'SUBDOMAIN' && isTenantPlatformSubdomain(hostname);
    const logo = brandingPreviewUrl(brand.studio_logo_url) || brandingPreviewUrl(brand.login_logo_url);
    const color = escapeHtml(brand.studio_primary_color || '#2B6FD6');
    const inherited = Boolean(tenantBrandingInheritanceData?.inherited);
    const logoAction = inherited
      ? '<button class="btn btn-secondary tenant-domain-brand-upload" type="button" data-action="tenant-domain-edit-brand">Ajustar identidade em Personalização</button>'
      : `<label class="btn btn-secondary tenant-domain-brand-upload">${logo ? 'Trocar logo' : 'Enviar logo'}<input type="file" data-tenant-domain-brand-upload accept="image/png,image/jpeg,image/webp" hidden></label>`;
    return `<div class="tenant-domain-brand-preview"><div class="tenant-domain-brand-logo">${logo ? `<img src="${escapeHtml(logo)}" alt="Logo da empresa">` : `<span>${escapeHtml(companyDisplayInitial(brandName))}</span>`}</div><div class="tenant-domain-brand-copy"><small>IDENTIDADE DA EMPRESA</small><strong>${brandName}</strong><span>${platformSubdomain ? 'A marca configurada será aplicada quando o endereço for salvo.' : 'A marca já configurada será aplicada automaticamente neste domínio após a validação.'}</span></div><span class="tenant-domain-brand-color" style="--tenant-domain-brand-color:${color}" aria-label="Cor principal da marca"></span></div>
      <div class="tenant-domain-help-note"><span aria-hidden="true">ⓘ</span><p>A logo, as cores e a aparência da tela de acesso ficam na Personalização. Você também pode enviar ou trocar a logo aqui; ela será salva na mesma identidade usada no login.</p></div>
      <div class="tenant-domain-brand-actions">${logoAction}<button class="btn btn-ghost" type="button" data-action="tenant-domain-edit-brand">Abrir Personalização</button></div>`;
  }
  const managedSubdomain = type === 'SUBDOMAIN' && isTenantPlatformSubdomain(hostname);
  const recordType = managedSubdomain ? 'DNS gerenciado pela plataforma' : tenantDomainIsApex(hostname) ? 'ALIAS / ANAME' : 'CNAME';
  const recordName = tenantDomainIsApex(hostname) ? '@' : (hostname.split('.')[0] || 'painel');
  const brandName = escapeHtml(state.user?.organizationName || state.user?.organizationRootName || 'Sua empresa');
  const dnsSummary = managedSubdomain ? recordType : `${recordType} · ${escapeHtml(recordName)} → ${escapeHtml(target)}`;
  const identitySummary = managedSubdomain ? `${brandName} · aplicada neste endereço ao salvar` : `${brandName} · aplicada após validar o DNS`;
  const nextStep = managedSubdomain ? 'O subdomínio será ativado automaticamente ao salvar.' : 'O TecPlay salva o endereço como pendente. Depois que o DNS estiver configurado, valide o apontamento para ativá-lo.';
  return `<div class="tenant-domain-review-list"><div><span>Endereço</span><strong>https://${safeHostname}</strong></div><div><span>Tipo</span><strong>${managedSubdomain ? 'Subdomínio da plataforma' : type === 'ROOT' ? 'Domínio próprio' : 'Subdomínio'}</strong></div><div><span>Registro DNS</span><strong>${dnsSummary}</strong></div><div><span>Identidade</span><strong>${identitySummary}</strong></div></div>
    <div class="tenant-domain-help-note"><span aria-hidden="true">✓</span><p>${nextStep}</p></div>`;
}
function renderTenantDomainWizard(target) {
  const step = Math.max(0, Math.min(3, Number(tenantDomainWizard?.step) || 0));
  const managedSubdomain = tenantDomainWizard?.domain_type === 'SUBDOMAIN' && isTenantPlatformSubdomain(tenantDomainWizard?.hostname);
  const headings = [
    ['Qual endereço vai ter a sua marca?', 'Escolha como seus clientes vão acessar a experiência da empresa.'],
    managedSubdomain ? ['Endereço provisionado automaticamente', 'A plataforma configura DNS e encaminhamento em segundo plano.'] : ['Configure o apontamento DNS', 'Faça este ajuste no provedor onde o domínio está registrado.'],
    ['Confira a identidade da empresa', 'A personalização existente será usada automaticamente no novo endereço.'],
    ['Revise antes de cadastrar', 'Confira o endereço, o apontamento e a marca associados.']
  ];
  const isLastStep = step === headings.length - 1;
  return `<section class="panel tenant-domain-wizard">
    <header class="tenant-domain-wizard-header"><div><span class="tenant-domain-wizard-icon">◎</span><div><h3>${tenantDomainCurrent?.hostname ? 'Editar domínio' : 'Novo domínio'}</h3><small>Seu endereço com a identidade da empresa, em poucos passos</small></div></div><button class="icon-btn" type="button" data-action="tenant-domain-cancel" aria-label="Fechar assistente">×</button></header>
    ${renderTenantExistingDomainNotice()}
    <div class="tenant-domain-wizard-layout">${tenantDomainStepSidebar(step, managedSubdomain)}<div class="tenant-domain-wizard-main"><div class="tenant-domain-wizard-heading"><small>PASSO ${step + 1}/4</small><h4>${headings[step][0]}</h4><p>${headings[step][1]}</p></div><div class="tenant-domain-wizard-step-body">${tenantDomainWizardBody(step, target)}</div>
    <footer class="tenant-domain-wizard-footer"><button class="btn btn-ghost" type="button" data-action="tenant-domain-cancel">Cancelar</button><div>${step > 0 ? '<button class="btn btn-secondary" type="button" data-action="tenant-domain-back">Anterior</button>' : ''}<button class="btn btn-primary" type="button" data-action="${isLastStep ? 'tenant-domain-save' : 'tenant-domain-next'}">${isLastStep ? 'Cadastrar domínio' : 'Próximo'}</button></div></footer></div></div></section>`;
}
function renderTenantDomainCurrent(domain, target) {
  const statusClass = domain.status === 'VERIFIED' ? 'badge-active' : domain.status === 'ERROR' ? 'badge-danger' : 'badge-pending';
  const managedSubdomain = domain.domain_type === 'SUBDOMAIN' && isTenantPlatformSubdomain(domain.hostname);
  const recordType = managedSubdomain ? 'DNS gerenciado pela plataforma' : tenantDomainIsApex(domain.hostname) ? 'ALIAS / ANAME' : 'CNAME';
  const recordName = tenantDomainIsApex(domain.hostname) ? '@' : (String(domain.hostname || '').split('.')[0] || 'painel');
  const message = domain.last_error
    ? `<p class="tenant-domain-message is-error">${escapeHtml(domain.last_error)}</p>`
    : domain.status === 'VERIFIED'
      ? `<p class="tenant-domain-message is-success">${managedSubdomain ? 'Subdomínio ativo. O endereço e a identidade da empresa são servidos automaticamente.' : 'O domínio está validado. A identidade da empresa é aplicada neste endereço.'}</p>`
      : '<p class="tenant-domain-message">Configure o registro DNS abaixo e valide o apontamento para ativar o domínio.</p>';
  return `<section class="panel tenant-domain-current"><div class="panel-header"><div><h3>Domínio da empresa</h3><small>Endereço e status da identidade pública.</small></div><span class="badge ${statusClass}">${tenantDomainStatusLabel(domain.status)}</span></div>
    <div class="tenant-domain-current-body"><div class="tenant-domain-current-address"><small>ENDEREÇO</small><strong>https://${escapeHtml(domain.hostname)}</strong><span>${managedSubdomain ? 'Subdomínio da plataforma' : domain.domain_type === 'ROOT' ? 'Domínio próprio' : 'Subdomínio'}</span></div>
    ${tenantDomainDnsRows(domain.hostname, domain.domain_type || 'SUBDOMAIN', target)}${message}
    <div class="actions tenant-domain-actions">${managedSubdomain ? '' : '<button class="btn btn-primary" type="button" data-action="tenant-domain-verify">Validar apontamento</button>'}<button class="btn btn-secondary" type="button" data-action="tenant-domain-start">Editar domínio</button>${domain.access_url ? `<a class="btn btn-ghost" href="${escapeHtml(domain.access_url)}" target="_blank" rel="noopener">Abrir domínio</a>` : ''}</div></div></section>`;
}
function renderTenantDomainLocally() {
  if (state.view !== 'domain') return;
  setHeader();
  renderNav();
  const domain = tenantDomainCurrent || {};
  const target = domain.target_host || 'tecplayer.grupotec.dev.br';
  const content = tenantDomainWizard
    ? renderTenantDomainWizard(target)
    : domain.hostname
      ? renderTenantDomainCurrent(domain, target)
      : state.user?.role === 'SUPER_ADMIN' && tenantOrganizationDomains.some(item => String(item.organization_id || item.id) === activeTenantDomainOrganizationId())
        ? ''
        : `<section class="panel tenant-domain-empty"><span class="tenant-domain-empty-icon">◎</span><h3>Nenhum domínio cadastrado</h3><p>Adicione um endereço próprio para apresentar a marca da empresa aos seus clientes.</p><button class="btn btn-primary" type="button" data-action="tenant-domain-start">Adicionar domínio</button></section>`;
  document.getElementById('content').innerHTML = `<div class="view-header"><div><h2>Domínio</h2><p>Consulte os domínios da empresa e configure o endereço da empresa ativa.</p></div></div>${renderTenantOrganizationDomains()}${content}`;
}
async function loadTenantDomainView() {
  const [data, brandingData, organizationsData] = await Promise.all([request('/api/studio/domain'), request('/api/studio/branding'), request('/api/studio/domains')]);
  const domain = data.domain || {};
  const activeOrganizationId = activeTenantDomainOrganizationId();
  if (tenantDomainWizardOrganizationId && tenantDomainWizardOrganizationId !== activeOrganizationId) {
    tenantDomainWizard = null;
    tenantDomainWizardDismissed = false;
    tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };
  }
  tenantDomainWizardOrganizationId = activeOrganizationId;
  tenantDomainPlatform = data.platform_domain || tenantDomainPlatform || 'grupotec.dev.br';
  const target = data.cname_target || domain.target_host || 'app.tecplayer.com';
  tenantBrandingData = brandingData.branding || {};
  tenantBrandingInheritanceData = brandingData.inheritance || {};
  tenantDomainCurrent = domain;
  const organizationDomains = organizationsData.organizations || [];
  tenantOrganizationDomains = organizationDomains;
  if (domain.hostname && tenantDomainWizard && !tenantDomainWizard.hostname) tenantDomainWizard = createTenantDomainDraft(domain);
  if (domain.hostname && !tenantDomainWizard) tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };
  const content = tenantDomainWizard
    ? renderTenantDomainWizard(target)
    : domain.hostname
      ? renderTenantDomainCurrent(domain, target)
      : state.user?.role === 'SUPER_ADMIN' && tenantOrganizationDomains.some(item => String(item.organization_id || item.id) === activeTenantDomainOrganizationId())
        ? ''
        : `<section class="panel tenant-domain-empty"><span class="tenant-domain-empty-icon">◎</span><h3>Nenhum domínio cadastrado</h3><p>Adicione um endereço próprio para apresentar a marca da empresa aos seus clientes.</p><button class="btn btn-primary" type="button" data-action="tenant-domain-start">Adicionar domínio</button></section>`;
  return `<div class="view-header"><div><h2>Domínio</h2><p>Consulte os domínios da empresa e configure o endereço da empresa ativa.</p></div></div>${renderTenantOrganizationDomains()}${content}`;
}
function tenantBrandingCard(kind, label, description, branding) {
  return studioBrandingCard(kind, label, description, branding).replaceAll('data-studio-branding-', 'data-tenant-branding-').replaceAll('data-action="studio-branding-', 'data-action="tenant-branding-');
}
function identityFileDescription(info, hasFile) {
  if (!hasFile) return translateText('Nenhuma imagem selecionada.');
  if (!info) return translateText('Imagem salva.');
  return `${info.name} · ${info.format} · ${info.width} × ${info.height} px`;
}
function describeIdentityFile(element, file) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  element.textContent = file.name;
  image.onload = () => {
    element.textContent = identityFileDescription({ name: file.name, format: (file.type.split('/')[1] || file.name.split('.').pop()).toUpperCase(), width: image.naturalWidth, height: image.naturalHeight }, true);
    URL.revokeObjectURL(url);
  };
  image.onerror = () => URL.revokeObjectURL(url);
  image.src = url;
}
function tenantBrandIdentityMarkup(branding) {
  const favicon = brandingPreviewUrl(branding.favicon_url);
  const logoColorEnabled = /^#[0-9A-F]{6}$/i.test(branding.logo_color || '');
  const logoColor = logoColorEnabled ? branding.logo_color : '#0B4A78';
  const faviconLabel = branding.favicon_has_custom ? 'Trocar favicon' : 'Selecionar favicon';
  const defaultTitle = branding.site_title || branding.organization_name || 'Subdomínio';
  const siteTitle = branding.site_title_custom || defaultTitle;
  const titleIsCustom = Boolean(branding.site_title_custom);
  const verifiedDomain = String(branding.domain_hostname || '').trim().toLowerCase();
  const domainIsSafe = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))+$/i.test(verifiedDomain);
  const domainVerified = String(branding.domain_status || '').toUpperCase() === 'VERIFIED' && domainIsSafe;
  const currentDomain = branding.domain_hostname ? `${translateText('Endereço')}: ${branding.domain_hostname}${domainVerified ? '' : ` · ${translateText('DNS pendente')}`}` : `${translateText('Endereço')}: —`;
  const publicAccessLink = domainVerified
    ? `<a class="btn btn-secondary tenant-public-login-link" data-tenant-public-access-link href="https://${escapeHtml(verifiedDomain)}/" target="_blank" rel="noopener noreferrer">${translateText('Abrir página de acesso')}</a>`
    : '';
  return `<section class="tenant-brand-identity"><div class="tenant-brand-identity-heading"><div><h4>${translateText('Identidade do sistema')}</h4><small>${translateText('Configure a logo do login e do menu, o favicon e o nome da aba.')}</small></div></div><div class="tenant-brand-identity-grid"><div class="tenant-site-title-field"><div><strong>Nome da aba</strong><span class="tenant-auto-value" data-tenant-site-title-mode>${titleIsCustom ? 'Personalizado' : 'Automático'}</span></div><input type="text" data-tenant-site-title value="${escapeHtml(siteTitle)}" maxlength="80" aria-label="Nome da aba do navegador" placeholder="Nome da empresa ou do domínio"><small>Edite o texto que aparece ao lado do favicon; deixe vazio para usar o nome do domínio.</small><small class="muted-copy" data-tenant-domain-hostname>${escapeHtml(currentDomain)}</small>${publicAccessLink}</div><div class="tenant-logo-color-field"><label class="tenant-logo-color-toggle"><input type="checkbox" data-tenant-logo-color-enabled ${logoColorEnabled ? 'checked' : ''}><span><strong>Aplicar cor à logo</strong><small>A cor escolhida será aplicada no login e no menu. O favicon permanece independente.</small></span></label><div class="wl-color-control"><input type="color" aria-label="Cor da logo" data-tenant-logo-color value="${escapeHtml(logoColor)}" ${logoColorEnabled ? '' : 'disabled'}><input class="wl-hex-input" type="text" data-tenant-logo-color-hex value="${escapeHtml(logoColor)}" maxlength="7" inputmode="text" aria-label="Código hexadecimal da cor da logo" ${logoColorEnabled ? '' : 'disabled'}></div><small class="muted-copy">Use uma logo com fundo transparente para aplicar a cor com precisão.</small></div><section class="tenant-identity-asset"><strong>Favicon</strong><div class="tenant-identity-asset-body"><div class="tenant-favicon-tab-preview"><img data-tenant-favicon-preview src="${escapeHtml(favicon || '/techplay-favicon.png')}" alt="Prévia do favicon"></div><div class="tenant-favicon-controls"><label class="btn btn-secondary tenant-favicon-upload">${translateText(faviconLabel)}<input type="file" data-tenant-favicon-upload accept="image/png,image/jpeg,image/webp" hidden></label><small class="muted-copy" data-tenant-favicon-file-name>${escapeHtml(identityFileDescription(branding.favicon_file_info, branding.favicon_has_custom))}</small></div></div></section><section class="tenant-identity-asset"><strong>${translateText('Logo do sistema')}</strong><div class="tenant-identity-asset-body"><div class="tenant-favicon-tab-preview tenant-system-logo-preview">${branding.studio_logo_url ? `<img data-tenant-branding-preview src="${escapeHtml(brandingPreviewUrl(branding.studio_logo_url))}" alt="Logo do sistema">` : '<span>—</span>'}</div><div>${systemLogoControl(branding, 'tenant')}<small class="muted-copy" data-tenant-logo-file-name>${escapeHtml(identityFileDescription(branding.studio_logo_file_info, Boolean(branding.studio_logo_url)))}</small></div></div></section></div></section>`;
}
function tenantBackgroundCard(branding) {
  return studioBackgroundCard(branding, tenantBrandIdentityMarkup(branding)).replaceAll('data-studio-', 'data-tenant-').replaceAll('data-action="studio-background-', 'data-action="tenant-background-');
}
function tenantBrandingInheritanceMarkup(inheritance) {
  const currentSource = inheritance?.source_organization_id || '';
  const sourceName = escapeHtml(inheritance?.source_organization_name || inheritance?.effective_organization_name || 'outra empresa');
  if (!inheritance?.can_choose_source && !inheritance?.inherited) return '';
  if (inheritance?.inherited && !inheritance?.can_choose_source) {
    return `<section class="panel tenant-branding-inheritance"><div><h3>Identidade visual compartilhada</h3><p>Esta empresa está usando a identidade visual de <strong>${sourceName}</strong>.</p><small>As configurações locais continuam salvas. Você pode voltar a usá-las a qualquer momento.</small></div><button class="btn btn-secondary" type="button" data-action="tenant-branding-use-own">Usar configuração própria</button></section>`;
  }
  const options = (inheritance.sources || []).map(source => `<option value="${escapeHtml(source.id)}" ${String(source.id) === currentSource ? 'selected' : ''}>${escapeHtml(source.name)}</option>`).join('');
  return `<section class="panel tenant-branding-inheritance"><div><h3>Origem da identidade visual</h3><p>Use a configuração própria desta empresa ou herde a identidade visual de outra empresa ativa da mesma conta.</p><small>Alterações na empresa de origem serão refletidas aqui. Domínio, usuários, licenças e app personalizado continuam independentes.</small></div><label for="tenant-branding-source">Identidade visual</label><select id="tenant-branding-source" data-tenant-branding-source><option value="" ${currentSource ? '' : 'selected'}>Configuração própria desta empresa</option>${options}</select>${inheritance.inherited ? `<p class="tenant-branding-inherited-note">Herdando de <strong>${sourceName}</strong>. Os valores próprios desta empresa permanecem salvos.</p>` : ''}</section>`;
}
async function loadTenantPersonalizationView() {
  const data = await request('/api/studio/branding');
  tenantBrandingData = data.branding || {};
  applyCompanyStudioBranding(tenantBrandingData);
  tenantBrandingInheritanceData = data.inheritance || {};
  tenantBackgroundDirty = false;
  tenantBackgroundPendingFile = null;
  tenantFaviconPendingFile = null;
  if (tenantFaviconPendingPreviewUrl) URL.revokeObjectURL(tenantFaviconPendingPreviewUrl);
  tenantFaviconPendingPreviewUrl = '';
  if (tenantBackgroundPendingPreviewUrl) URL.revokeObjectURL(tenantBackgroundPendingPreviewUrl);
  tenantBackgroundPendingPreviewUrl = '';
  const inherited = Boolean(tenantBrandingInheritanceData.inherited);
  const domainStep = ['Endereço', 'DNS', 'Marca', 'Revisar'][Math.max(0, Math.min(3, Number(tenantDomainWizard?.step) || 0))];
  const resumeDomain = tenantDomainWizard
    ? `<section class="panel tenant-domain-resume"><div><strong>Cadastro de domínio em andamento</strong><p>Você está na etapa “${domainStep}”. Salve os ajustes de marca e volte ao cadastro para continuar.</p></div><button class="btn btn-secondary" type="button" data-action="tenant-domain-resume">Voltar ao domínio</button></section>`
    : '';
  return `<div class="view-header"><div><h2>Personalização</h2><p>Personalize o login e a identidade visual exibidos no domínio da sua empresa.</p></div></div>${resumeDomain}${tenantBrandingInheritanceMarkup(tenantBrandingInheritanceData)}<fieldset class="tenant-branding-fields" ${inherited ? 'disabled' : ''}><section class="studio-branding-grid">${tenantBackgroundCard(tenantBrandingData)}</section></fieldset>${systemInternalColorCard(tenantBrandingData, 'tenant', inherited)}`;
}
function ensureTenantPrimaryColorControl() {
  const card = document.querySelector('[data-tenant-background-card]');
  if (!card || card.querySelector('[data-tenant-primary-color]')) return;
  const value = tenantBrandingData?.studio_primary_color || '#2B6FD6';
  const wrapper = document.createElement('div');
  wrapper.className = 'field studio-primary-color-field';
  wrapper.innerHTML = `<label for="tenant-primary-color">Cor de destaque da marca</label><div class="wl-color-control"><input id="tenant-primary-color" type="color" data-tenant-primary-color value="${escapeHtml(value)}"><input class="wl-hex-input" type="text" data-tenant-primary-hex value="${escapeHtml(value)}" maxlength="7" inputmode="text" aria-label="HEX da cor de destaque da marca"></div><small class="muted-copy">Usada na tela de acesso personalizada. Para mudar as cores da interface, use “Cores internas do sistema”.</small>`;
  card.querySelector('[data-tenant-login-color-grid]')?.prepend(wrapper);
}
function tenantBackgroundFormValues() {
  return {
    site_title: document.querySelector('[data-tenant-site-title]')?.value.trim() || '',
    mode: document.querySelector('select[data-tenant-background-mode]')?.value || 'SOLID',
    color: document.querySelector('[data-tenant-background-color]')?.value || '#0A111E',
    color2: document.querySelector('[data-tenant-background-color2]')?.value || '#101114',
    direction: document.querySelector('[data-tenant-background-direction]')?.value || 'to right',
    overlay_opacity: Number(document.querySelector('[data-tenant-background-opacity]')?.value || 0.35),
    studio_primary_color: document.querySelector('[data-tenant-primary-color]')?.value || tenantBrandingData?.studio_primary_color || '#2B6FD6',
    login_card_mode: document.querySelector('[data-tenant-login-card-transparent]')?.checked ? 'TRANSPARENT' : 'SOLID',
    login_card_color: document.querySelector('[data-tenant-login-card-color]')?.value || tenantBrandingData?.login_card_color || '#E7EDF3',
    logo_color_enabled: Boolean(document.querySelector('[data-tenant-logo-color-enabled]')?.checked),
    logo_color: document.querySelector('[data-tenant-logo-color]')?.value || tenantBrandingData?.logo_color || '#0B4A78'
  };
}
function syncTenantBackgroundFields() {
  const mode = document.querySelector('select[data-tenant-background-mode]')?.value || 'SOLID';
  document.querySelectorAll('[data-tenant-background-card]').forEach(card => {
    card.querySelectorAll('[data-tenant-background-fields]').forEach(fields => {
      const visible = String(fields.dataset.tenantBackgroundFields || '').split(/\s+/).includes(mode);
      fields.hidden = !visible; fields.style.display = visible ? 'block' : 'none'; fields.setAttribute('aria-hidden', String(!visible));
    });

  });
}
function markTenantBackgroundDirty() {
  tenantBackgroundDirty = true;
  const button = document.querySelector('[data-action="tenant-background-save"]');
  if (button) button.disabled = false;
  const stateLine = document.querySelector('[data-tenant-background-dirty-state]');
  if (stateLine) { stateLine.textContent = 'Alterações não salvas'; stateLine.classList.add('is-dirty'); }
}
function syncTenantBackgroundPreview() {
  const previews = [...document.querySelectorAll('[data-tenant-login-preview]')];
  const values = tenantBackgroundFormValues();
  const contrast = studioContrastColor(values.login_card_color);
  previews.forEach(preview => {
    const imageUrl = tenantBackgroundPendingPreviewUrl || preview.dataset.previewImageUrl || preview.dataset.imageUrl || '';
    preview.dataset.previewImageUrl = tenantBackgroundPendingPreviewUrl || preview.dataset.previewImageUrl || '';
    preview.dataset.loginCardMode = values.login_card_mode;
    preview.style.cssText = `${studioBackgroundStyle({ mode: values.mode, color: values.color, color2: values.color2, direction: values.direction, overlay_opacity: values.overlay_opacity, image_url: imageUrl })}--studio-preview-card-color:${values.login_card_color};--studio-preview-card-text:${contrast};--studio-preview-primary-color:${values.studio_primary_color};`;
  });
  scheduleStudioLoginPreviewFit();
  const output = document.querySelector('[data-tenant-background-opacity-value]');
  if (output) output.textContent = `${Math.round(values.overlay_opacity * 100)}%`;
  syncTenantBrandIdentityPreview(values);
}
let tenantLogoTintFrame = 0;
let tenantLogoTintPending = null;
const TENANT_LOGO_PREVIEW_MAX_SIZE = 256;
const SIDEBAR_LOGO_MAX_SIZE = 2048;
const TENANT_LOGO_PREVIEW_SELECTOR = '#content .studio-login-preview-card img, #content .studio-login-simulation img, #content .studio-sidebar-simulation img, #content .brand-mock-logo img, #content [data-tenant-branding-preview], img[data-studio-logo="studio"]';
function scheduleTenantLogoPreviewTint(enabled, color) {
  tenantLogoTintPending = { enabled, color };
  if (tenantLogoTintFrame) return;
  tenantLogoTintFrame = window.requestAnimationFrame(() => {
    tenantLogoTintFrame = 0;
    const update = tenantLogoTintPending;
    tenantLogoTintPending = null;
    if (!update) return;
    document.querySelectorAll(TENANT_LOGO_PREVIEW_SELECTOR).forEach(image => {
      if (image.matches('[data-studio-logo]')) return;
      if (image.complete && image.naturalWidth) tintTenantPreviewImage(image, update.enabled, update.color);
      else if (image.dataset.tenantTintReady !== 'true') {
        image.dataset.tenantTintReady = 'true';
        image.addEventListener('load', () => {
          const latest = state.view === 'tenant-personalization' && !image.matches('[data-studio-logo]')
            ? tenantBackgroundFormValues()
            : { logo_color_enabled: /^#[0-9A-F]{6}$/i.test(studioBrandingData?.logo_color || ''), logo_color: studioBrandingData?.logo_color || '#0B4A78' };
          tintTenantPreviewImage(image, latest.logo_color_enabled, latest.logo_color);
        }, { once: true });
      }
    });
  });
}
const logoTintSources = new Map();
function tintTenantPreviewImage(image, enabled, color, savedAsset = false) {
  if (!image) return;
  const rawSource = image.dataset.tenantTintSource || image.currentSrc || image.src;
  const sourceUrl = new URL(rawSource, window.location.href);
  if (!savedAsset && /^\/api\/(?:public\/branding\/assets\/|studio\/branding\/assets\/|org\/branding\/[^/]+\/assets\/|admin\/organizations\/[^/]+\/studio-branding\/assets\/)/.test(sourceUrl.pathname)) sourceUrl.searchParams.set('original', '1');
  const source = sourceUrl.href;
  if (!source) return;
  image.dataset.tenantTintSource = source;
  const generation = Number(image.dataset.tenantTintGeneration || 0) + 1;
  image.dataset.tenantTintGeneration = String(generation);
  const applyColor = enabled && /^#[0-9A-F]{6}$/i.test(color || '');
  const sidebarLogo = image.matches('img[data-studio-logo="studio"]');
  const renderKey = applyColor ? `${color}:${sidebarLogo ? 'sidebar' : 'normal'}` : 'original-sidebar';
  if (!applyColor && !sidebarLogo) {
    if (image.dataset.tenantTinted || image.src !== source) image.src = source;
    image.dataset.tenantTinted = '';
    image.dataset.tenantTintColor = '';
    return;
  }
  if (image.dataset.tenantTintColor === renderKey) return;
  if (!logoTintSources.has(source)) {
    logoTintSources.set(source, new Promise((resolve, reject) => {
      const original = new Image();
      original.onload = () => resolve(original);
      original.onerror = () => { logoTintSources.delete(source); reject(new Error('Image unavailable')); };
      original.src = source;
    }));
  }
  logoTintSources.get(source).then(original => {
    if (image.dataset.tenantTintGeneration !== String(generation)) return;
    const maxSize = sidebarLogo ? SIDEBAR_LOGO_MAX_SIZE : TENANT_LOGO_PREVIEW_MAX_SIZE;
    const scale = Math.min(1, maxSize / Math.max(original.naturalWidth, original.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(original.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(original.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(original, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    if (applyColor) recolorLogoPixels(pixels.data, color, canvas.width, canvas.height);
    context.putImageData(pixels, 0, 0);
    let result = canvas;
    if (sidebarLogo) {
      const bounds = logoAlphaBounds(pixels.data, canvas.width, canvas.height);
      if (bounds && (bounds.width < canvas.width || bounds.height < canvas.height)) {
        result = document.createElement('canvas');
        result.width = bounds.width;
        result.height = bounds.height;
        result.getContext('2d').drawImage(canvas, bounds.left, bounds.top, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
      }
    }
    image.dataset.tenantTintColor = renderKey;
    image.dataset.tenantTinted = 'true';
    image.src = result.toDataURL('image/png');
  }).catch(() => {});
}
function syncTenantBrandIdentityPreview(values = tenantBackgroundFormValues()) {
  const enabled = Boolean(values.logo_color_enabled);
  const color = values.logo_color || '#0B4A78';
  const colorInput = document.querySelector('[data-tenant-logo-color]');
  const hexInput = document.querySelector('[data-tenant-logo-color-hex]');
  if (colorInput) colorInput.disabled = !enabled;
  if (hexInput) hexInput.disabled = !enabled;
  if (colorInput && colorInput.value !== color) colorInput.value = color;
  if (hexInput && hexInput.value !== color) hexInput.value = color;
  scheduleTenantLogoPreviewTint(enabled, color);
}
function syncSavedInternalLogoColor() {
  const color = studioBrandingData?.logo_color || '#0B4A78';
  scheduleTenantLogoPreviewTint(/^#[0-9A-F]{6}$/i.test(color), color);
}
function bindTenantBackgroundControls() {
  const siteTitle = document.querySelector('[data-tenant-site-title]');
  if (siteTitle && siteTitle.dataset.bound !== 'true') { siteTitle.addEventListener('input', () => { const mode = document.querySelector('[data-tenant-site-title-mode]'); if (mode) mode.textContent = siteTitle.value.trim() ? 'Personalizado' : 'Automático'; markTenantBackgroundDirty(); }); siteTitle.dataset.bound = 'true'; }
  const mode = document.querySelector('[data-tenant-background-mode]');
  if (mode && mode.dataset.bound !== 'true') { mode.addEventListener('change', () => { syncTenantBackgroundFields(); syncTenantBackgroundPreview(); markTenantBackgroundDirty(); }); mode.dataset.bound = 'true'; }
  const transparent = document.querySelector('[data-tenant-login-card-transparent]');
  if (transparent && transparent.dataset.bound !== 'true') { transparent.addEventListener('change', () => { syncTenantBackgroundFields(); markTenantBackgroundDirty(); syncTenantBackgroundPreview(); }); transparent.dataset.bound = 'true'; }
  const logoColorEnabled = document.querySelector('[data-tenant-logo-color-enabled]');
  if (logoColorEnabled && logoColorEnabled.dataset.bound !== 'true') { logoColorEnabled.addEventListener('change', () => { markTenantBackgroundDirty(); syncTenantBackgroundPreview(); }); logoColorEnabled.dataset.bound = 'true'; }
  syncTenantBackgroundFields(); syncTenantBackgroundPreview();
}
function stageTenantBackgroundFile(file) {
  if (!file) return;
  const mode = document.querySelector('[data-tenant-background-mode]');
  if (mode?.value === 'SOLID') { mode.value = 'IMAGE'; syncTenantBackgroundFields(); }
  if (tenantBackgroundPendingPreviewUrl) URL.revokeObjectURL(tenantBackgroundPendingPreviewUrl);
  tenantBackgroundPendingFile = file; tenantBackgroundPendingPreviewUrl = URL.createObjectURL(file);
  const fileName = document.querySelector('[data-tenant-background-file-name]');
  if (fileName) fileName.textContent = `Arquivo selecionado: ${file.name}`;
  markTenantBackgroundDirty(); syncTenantBackgroundPreview();
}
function stageTenantFaviconFile(file) {
  if (!file) return;
  if (tenantFaviconPendingPreviewUrl) URL.revokeObjectURL(tenantFaviconPendingPreviewUrl);
  tenantFaviconPendingFile = file;
  tenantFaviconPendingPreviewUrl = URL.createObjectURL(file);
  const preview = document.querySelector('[data-tenant-favicon-preview]');
  if (preview) { preview.src = tenantFaviconPendingPreviewUrl; }
  const fileName = document.querySelector('[data-tenant-favicon-file-name]');
  if (fileName) describeIdentityFile(fileName, file);
  const label = document.querySelector('.tenant-favicon-upload');
  if (label) label.childNodes[0].textContent = 'Favicon selecionado';
  markTenantBackgroundDirty(); syncTenantBackgroundPreview();
}
async function refreshTenantPersonalizationView({ preserveBackgroundDraft = false } = {}) {
  const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
  const draft = preserveBackgroundDraft && tenantBackgroundDirty ? { values: tenantBackgroundFormValues(), image: tenantBackgroundPendingFile, favicon: tenantFaviconPendingFile } : null;
  const html = await loadTenantPersonalizationView();
  document.getElementById('content').innerHTML = html;
  ensureTenantPrimaryColorControl();
  bindTenantBackgroundControls();
  if (draft) {
    const set = (selector, value) => { const field = document.querySelector(selector); if (field && value != null) field.value = String(value); };
    const v = draft.values;
    for (const [selector, value] of [['[data-tenant-site-title]', v.site_title], ['[data-tenant-background-mode]', v.mode], ['[data-tenant-background-color]', v.color], ['[data-tenant-background-hex]', v.color], ['[data-tenant-background-color2]', v.color2], ['[data-tenant-background-hex2]', v.color2], ['[data-tenant-background-direction]', v.direction], ['[data-tenant-background-opacity]', v.overlay_opacity], ['[data-tenant-primary-color]', v.studio_primary_color], ['[data-tenant-primary-hex]', v.studio_primary_color], ['[data-tenant-login-card-color]', v.login_card_color], ['[data-tenant-login-card-hex]', v.login_card_color]]) set(selector, value);
    const transparent = document.querySelector('[data-tenant-login-card-transparent]');
    if (transparent) transparent.checked = v.login_card_mode === 'TRANSPARENT';
    const tint = document.querySelector('[data-tenant-logo-color-enabled]');
    if (tint) tint.checked = v.logo_color_enabled;
    set('[data-tenant-logo-color]', v.logo_color); set('[data-tenant-logo-color-hex]', v.logo_color);
    syncTenantBackgroundFields();
    if (draft.image) stageTenantBackgroundFile(draft.image);
    if (draft.favicon) stageTenantFaviconFile(draft.favicon);
    markTenantBackgroundDirty(); syncTenantBackgroundPreview();
  }
  window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' }));
}

const baseSetHeaderWithTenantSections = setHeader;
setHeader = function setHeaderWithTenantSections() {
  baseSetHeaderWithTenantSections();
  if (state.view === 'domain') { document.getElementById('pageTitle').textContent = 'Domínio'; document.getElementById('pageSubtitle').textContent = 'Configure o endereço e valide o DNS da sua empresa.'; }
  if (state.view === 'tenant-personalization') { document.getElementById('pageTitle').textContent = 'Personalização'; document.getElementById('pageSubtitle').textContent = 'Identidade visual exclusiva do seu domínio.'; }
};
const baseRenderViewWithTenantSections = renderView;
renderView = async function renderViewWithTenantSections() {
  if (!['domain', 'tenant-personalization'].includes(state.view) || !(canAccessTenantCustomApp() || (state.user?.role === 'SUPER_ADMIN' && state.organizationId))) return baseRenderViewWithTenantSections();
  const renderGeneration = activeRenderGeneration;
  setHeader(); renderNav(); setLoading();
  try {
    const html = state.view === 'domain' ? await loadTenantDomainView() : await loadTenantPersonalizationView();
    if (renderGeneration !== renderViewGeneration) return;
    const root = document.getElementById('content'); root.innerHTML = html;
    if (state.view === 'tenant-personalization') { ensureTenantPrimaryColorControl(); bindTenantBackgroundControls(); }
  } catch (error) { if (renderGeneration !== renderViewGeneration) return; if (error.status === 401) return showLogin(); renderViewLoadError(error); }
};
document.getElementById('content').addEventListener('click', async event => {
  const button = event.target.closest('[data-configure-tenant-domain]');
  if (!button || state.user?.role !== 'SUPER_ADMIN' || state.view !== 'domain') return;
  event.preventDefault();
  button.disabled = true;
  try {
    const id = button.dataset.configureTenantDomain, name = button.dataset.companyName || '';
    if (String(state.organizationId) !== String(id)) {
      state.organizationId = id; state.organizationName = name; state.playlistOrganizationId = id;
      try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id, name })); } catch (_) {}
      await loadPublicBranding();
      await renderView();
    }
    if (state.view !== 'domain' || String(state.organizationId) !== String(id)) return;
    tenantDomainWizard = createTenantDomainDraft(tenantDomainCurrent);
    tenantDomainWizardOrganizationId = id;
    tenantDomainWizardDismissed = false;
    tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };
    renderTenantDomainLocally();
  } catch (error) { toast(error.message, true); }
  finally { button.disabled = false; }
});

document.getElementById('content').addEventListener('click', async event => {
  const target = event.target.closest('[data-action]');
  if (!target || !['domain', 'tenant-personalization'].includes(state.view)) return;
  const action = target.dataset.action;
  try {
    if (action === 'tenant-domain-start') {
      tenantDomainWizard = createTenantDomainDraft(tenantDomainCurrent);
      tenantDomainWizardOrganizationId = activeTenantDomainOrganizationId();
      tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };
      tenantDomainWizardDismissed = false;
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-resume') {
      if (!tenantDomainWizard) return;
      state.view = 'domain';
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-cancel') {
      tenantDomainWizard = null;
      tenantDomainWizardDismissed = true;
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-mode') {
      if (tenantDomainWizard) {
        tenantDomainWizard.hostname = readTenantDomainDraftHostname();
        tenantDomainWizard.domain_type = target.dataset.domainType === 'ROOT' ? 'ROOT' : 'SUBDOMAIN';
        tenantDomainWizard.legacySubdomain = tenantDomainWizard.domain_type === 'SUBDOMAIN'
          && Boolean(tenantDomainCurrent?.hostname)
          && tenantDomainWizard.hostname === tenantDomainCurrent.hostname
          && !isTenantPlatformSubdomain(tenantDomainWizard.hostname);
        tenantDomainAvailability = { hostname: '', status: 'idle', available: null, message: '' };
      }
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-next') {
      if (tenantDomainWizard) {
        if (document.querySelector('[data-tenant-domain-input]')) tenantDomainWizard.hostname = readTenantDomainDraftHostname();
        const error = tenantDomainDraftError(tenantDomainWizard.hostname, tenantDomainWizard.domain_type);
        if (error) {
          const errorNode = document.querySelector('[data-tenant-domain-error]');
          if (errorNode) { errorNode.textContent = error; errorNode.hidden = false; }
          document.querySelector('[data-tenant-domain-input]')?.focus();
          return;
        }
        if (tenantDomainUsesPlatformSubdomain()) {
          const available = await confirmTenantDomainAvailability(tenantDomainWizard.hostname);
          if (!available) return;
        }
        tenantDomainWizard.step = Math.min(3, tenantDomainWizard.step + 1);
      }
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-back') {
      if (tenantDomainWizard) {
        const hostname = readTenantDomainDraftHostname();
        if (hostname) tenantDomainWizard.hostname = hostname;
        tenantDomainWizard.step = Math.max(0, tenantDomainWizard.step - 1);
      }
      return renderTenantDomainLocally();
    }
    if (action === 'tenant-domain-save') {
      if (!tenantDomainWizard) return;
      tenantDomainWizard.hostname = readTenantDomainDraftHostname() || tenantDomainWizard.hostname;
      const error = tenantDomainDraftError(tenantDomainWizard.hostname, tenantDomainWizard.domain_type);
      if (error) return toast(error, true);
      if (tenantDomainUsesPlatformSubdomain() && !await confirmTenantDomainAvailability(tenantDomainWizard.hostname)) return;
      target.disabled = true;
      const result = await request('/api/studio/domain', { method: 'PUT', body: JSON.stringify({ hostname: tenantDomainWizard.hostname, domain_type: tenantDomainWizard.domain_type }) });
      tenantDomainWizard = null;
      tenantDomainWizardDismissed = true;
      toast(result.domain?.status === 'VERIFIED' ? 'Endereço cadastrado e ativado.' : 'Domínio cadastrado. Configure o DNS e valide o apontamento para ativá-lo.');
      return await renderView();
    }
    if (action === 'tenant-domain-edit-brand') {
      state.view = 'tenant-personalization';
      return await renderView();
    }
    if (action === 'tenant-domain-copy') {
      await navigator.clipboard.writeText(target.dataset.copyValue || '');
      return toast('Registro copiado.');
    }
    if (action === 'tenant-domain-verify') {
      const result = await request('/api/studio/domain/verify', { method: 'POST', body: JSON.stringify({}) });
      const verified = result.domain?.status === 'VERIFIED';
      toast(verified ? 'Domínio validado e ativado.' : result.domain?.last_error || 'O DNS ainda não corresponde ao destino indicado.', !verified);
      return await renderView();
    }
    if (action === 'tenant-branding-use-own') {
      await request('/api/studio/branding/inheritance', { method: 'PUT', body: JSON.stringify({ source_organization_id: null }) });
      toast('A identidade visual própria da empresa foi reativada.');
      return await refreshTenantPersonalizationView();
    }
    if (action.startsWith('tenant-branding-')) {
      const kind = target.dataset.kind;
      const endpoint = action === 'tenant-branding-save' ? `/api/studio/branding/${kind}/save` : action === 'tenant-branding-remove-background' ? `/api/studio/branding/${kind}/remove-background` : `/api/studio/branding/${kind}/use-original`;
      await request(endpoint, { method: 'POST', body: action === 'tenant-branding-save' ? JSON.stringify({ variant: target.dataset.variant || 'ORIGINAL' }) : undefined }); toast('Logo atualizada.'); await refreshTenantPersonalizationView({ preserveBackgroundDraft: true }); void window.refreshCompanyAvatarBranding?.(activeTenantDomainOrganizationId()); return;
    }
    if (action === 'tenant-background-save') {
      target.disabled = true; const values = tenantBackgroundFormValues();
      if (tenantBackgroundPendingFile) { const form = new FormData(); form.append('file', tenantBackgroundPendingFile); form.append('mode', values.mode); const response = await fetch('/api/studio/branding/login-background', { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }); const body = await response.json().catch(() => ({})); if (!response.ok || body.success === false) throw new Error(body.message || 'Falha ao salvar a imagem de fundo.'); }
      await request('/api/studio/branding/login-background', { method: 'PUT', body: JSON.stringify(values) });
      if (tenantFaviconPendingFile) { const form = new FormData(); form.append('file', tenantFaviconPendingFile); const response = await fetch('/api/studio/branding/favicon', { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }); const body = await response.json().catch(() => ({})); if (!response.ok || body.success === false) throw new Error(body.message || 'Falha ao salvar o favicon.'); }
      toast('Personalização salva.'); await refreshTenantPersonalizationView(); void window.refreshCompanyAvatarBranding?.(activeTenantDomainOrganizationId()); return;
    }
    if (action === 'tenant-background-remove') {
      target.disabled = true;
      await request('/api/studio/branding/login-background', { method: 'DELETE' });
      tenantBackgroundPendingFile = null;
      if (tenantBackgroundPendingPreviewUrl) URL.revokeObjectURL(tenantBackgroundPendingPreviewUrl);
      tenantBackgroundPendingPreviewUrl = '';
      toast('Imagem de fundo excluída.'); return await refreshTenantPersonalizationView();
    }
  } catch (error) { target.disabled = false; toast(error.message, true); }
});
document.getElementById('content').addEventListener('input', event => {
  const input = event.target.closest('[data-tenant-domain-input], [data-tenant-domain-prefix]');
  if (state.view !== 'domain' || !input || !tenantDomainWizard) return;
  const hostname = input.matches('[data-tenant-domain-prefix]')
    ? (String(input.value || '').trim().toLowerCase() ? `${String(input.value || '').trim().toLowerCase()}.${tenantDomainPlatform}` : '')
    : input.value.trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/\.$/, '');
  tenantDomainWizard.hostname = hostname;
  const preview = document.querySelector('[data-tenant-domain-preview]');
  if (preview) preview.textContent = 'https://' + (hostname || (tenantDomainUsesPlatformSubdomain() ? `painel.${tenantDomainPlatform}` : tenantDomainWizard.domain_type === 'ROOT' ? 'suaempresa.com.br' : 'painel.suaempresa.com.br'));
  const errorNode = document.querySelector('[data-tenant-domain-error]');
  if (errorNode) {
    const error = hostname ? tenantDomainDraftError(hostname, tenantDomainWizard.domain_type) : '';
    errorNode.textContent = error;
    errorNode.hidden = !error;
  }
  scheduleTenantDomainAvailabilityCheck(hostname);
});
document.getElementById('content').addEventListener('change', async event => {
  const wizardLogo = event.target.closest('[data-tenant-domain-brand-upload]');
  if (wizardLogo?.files?.[0] && state.view === 'domain') {
    const uploadLabel = wizardLogo.closest('label');
    if (uploadLabel) uploadLabel.classList.add('is-loading');
    wizardLogo.disabled = true;
    try {
      const form = new FormData();
      form.append('file', wizardLogo.files[0]);
      const response = await fetch('/api/studio/branding/studio', { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.success === false) throw new Error(body.message || 'Falha ao enviar a logo.');
      tenantBrandingData = body.branding || tenantBrandingData;
      toast('Logo salva na identidade da empresa.');
      renderTenantDomainLocally();
    } catch (error) { toast(error.message || 'Falha ao enviar a logo.', true); }
    finally { if (uploadLabel) uploadLabel.classList.remove('is-loading'); }
    return;
  }
  if (state.view !== 'tenant-personalization') return;
  const favicon = event.target.closest('[data-tenant-favicon-upload]');
  if (favicon?.files?.[0]) { stageTenantFaviconFile(favicon.files[0]); favicon.value = ''; return; }
  const sourceSelector = event.target.closest('[data-tenant-branding-source]');
  if (sourceSelector) {
    sourceSelector.disabled = true;
    try {
      await request('/api/studio/branding/inheritance', { method: 'PUT', body: JSON.stringify({ source_organization_id: sourceSelector.value || null }) });
      toast(sourceSelector.value ? 'Herança de identidade visual ativada.' : 'A identidade visual própria foi reativada.');
      await refreshTenantPersonalizationView();
    } catch (error) { sourceSelector.disabled = false; toast(error.message, true); }
    return;
  }
  const logo = event.target.closest('[data-tenant-branding-upload]');
  if (logo?.files?.[0]) { try { const form = new FormData(); form.append('file', logo.files[0]); const response = await fetch(`/api/studio/branding/${logo.dataset.tenantBrandingUpload}`, { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }); const body = await response.json().catch(() => ({})); if (!response.ok || body.success === false) throw new Error(body.message || 'Falha ao enviar a logo.'); await refreshTenantPersonalizationView({ preserveBackgroundDraft: true }); } catch (error) { toast(error.message, true); } return; }
  const background = event.target.closest('[data-tenant-background-upload]');
  if (background?.files?.[0]) { stageTenantBackgroundFile(background.files[0]); background.value = ''; }
});
document.getElementById('content').addEventListener('input', event => {
  if (state.view !== 'tenant-personalization' || !event.target.closest('[data-tenant-background-card]')) return;
  const logoColor = event.target.closest('[data-tenant-logo-color]'); const logoColorHex = event.target.closest('[data-tenant-logo-color-hex]');
  if (logoColor || logoColorHex) { const value = (logoColor ? logoColor.value : logoColorHex.value).trim().toUpperCase(); if (/^#[0-9A-F]{6}$/.test(value)) { document.querySelector('[data-tenant-logo-color]').value = value; document.querySelector('[data-tenant-logo-color-hex]').value = value; markTenantBackgroundDirty(); syncTenantBackgroundPreview(); } return; }
  const primary = event.target.closest('[data-tenant-primary-color]'); const primaryHex = event.target.closest('[data-tenant-primary-hex]');
  if (primary || primaryHex) { const value = (primary ? primary.value : primaryHex.value).trim().toUpperCase(); if (/^#[0-9A-F]{6}$/.test(value)) { document.querySelector('[data-tenant-primary-color]').value = value; document.querySelector('[data-tenant-primary-hex]').value = value; markTenantBackgroundDirty(); syncTenantBackgroundPreview(); } return; }
  const cardHex = event.target.closest('[data-tenant-login-card-hex]');
  if (cardHex && /^#[0-9A-F]{6}$/i.test(cardHex.value.trim())) document.querySelector('[data-tenant-login-card-color]').value = cardHex.value.trim().toUpperCase();
  const cardColor = event.target.closest('[data-tenant-login-card-color]');
  if (cardColor) document.querySelector('[data-tenant-login-card-hex]').value = cardColor.value.toUpperCase();
  markTenantBackgroundDirty(); syncTenantBackgroundPreview();
});

// The White Label renderer is wrapped by the build/progress enhancements above.
// Rewrite only the generated links for the tenant route; Super Admin markup is untouched.
queueMicrotask(() => {
const baseWhiteLabelRenderer = loadWhiteLabelView;
  loadWhiteLabelView = async function tenantWhiteLabelRenderer() {
    const html = await baseWhiteLabelRenderer();
    if (!canAccessTenantCustomApp()) return html;
    const organizationRoute = `/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`;
    return html.split(organizationRoute).join('/api/studio/white-label').replace(/\/api\/admin\/organizations\/[^/]+\/android-builds/g, '/api/studio/android-builds').split('/api/admin/android-builds').join('/api/studio/android-builds');
  };
});

function tenantNewsEnabled() { return (state.user?.role === 'SUPER_ADMIN' && Boolean(selectedOperationsCompany()?.id)) || state.user?.role === 'TENANT_ADMIN' && state.user.organizationRole === 'ADMIN' && state.user.organizationType === 'CUSTOMER'; }
function newsViewShellMarkup() {
  return '<div class="view-header news-view-header"><div><h2>Notícias</h2><p>Escolha um template, personalize o conteúdo e adicione à playlist.</p></div><div class="view-actions news-view-actions"><form class="news-search-form" data-news-search-form><label><span>Buscar notícia</span><input type="search" data-news-search placeholder="Nome ou canal" aria-label="Buscar por nome da notícia ou canal"></label></form><button class="btn btn-primary" data-action="news-create">' + icon('plus') + '<span>Nova notícia</span></button></div></div><div data-news-view class="news-view"><div class="panel"><div class="empty">Carregando templates…</div></div></div>';
}
function externalContentShellMarkup() {
  return '<div class="view-header"><div><h2>Fontes (RSS)</h2><p>Cadastre os RSS que alimentarão os templates de notícias.</p></div><div class="view-actions"><button class="btn btn-primary" data-action="external-source-new">' + icon('rss') + '<span>Adicionar fonte e referência</span></button></div></div><div data-external-content-view class="external-content-view"><div class="panel"><div class="empty">Carregando informações externas…</div></div></div>';
}
const baseLoadProgrammingPlaceholderWithNews = loadProgrammingPlaceholder;
loadProgrammingPlaceholder = function loadProgrammingPlaceholderWithNews(section) {
  if (['news', 'external'].includes(section) && state.user?.role === 'SUPER_ADMIN' && !selectedOperationsCompany()?.id) return companySelectionRequired();
  if (section === 'news' && tenantNewsEnabled()) return newsViewShellMarkup();
  if (section === 'external' && tenantNewsEnabled()) return externalContentShellMarkup();
  return baseLoadProgrammingPlaceholderWithNews(section);
};
const basePlaylistContextualSourceMarkupWithNews = playlistContextualSourceMarkup;
playlistContextualSourceMarkup = function playlistContextualSourceMarkupWithNews(source) {
  if (source !== 'news') return basePlaylistContextualSourceMarkupWithNews(source);
  return '<div class="playlist-context-source" data-playlist-context-source="news" data-news-playlist-source><div class="playlist-source-heading"><div><h3>Notícias</h3><small>Crie ou selecione uma notícia para adicionar à playlist.</small></div><button class="btn btn-secondary news-context-create" type="button" data-action="news-create">' + icon('plus') + '<span>Nova notícia</span></button></div><div class="news-context-actions"><form class="news-search-form" data-news-search-form><label><span>Buscar notícia</span><input type="search" data-news-search placeholder="Nome ou canal" aria-label="Buscar notícias por nome ou canal"></label></form></div><div data-news-source-body class="news-source-body"><div class="empty">Carregando notícias…</div></div></div>';
};
const baseRenderNavWithExternalContent = renderNav;
renderNav = function renderNavWithExternalContent() {
  baseRenderNavWithExternalContent();
  if (state.programmingExpanded || state.contentsExpanded) window.requestAnimationFrame(() => preloadProgrammingData(state.playlistId || state.lastPlaylistId || ''));
};
const baseSetHeaderWithExternalContent = setHeader;
setHeader = function setHeaderWithExternalContent() {
  baseSetHeaderWithExternalContent();
  if (state.view === 'playlists' && state.playlistSection === 'external') {
    document.getElementById('pageTitle').textContent = 'Informações externas';
    document.getElementById('pageSubtitle').textContent = 'Fontes RSS para alimentar as notícias';
  }
};
