function customerTable(customers) { if (!customers.length) return `<div class="empty"><strong>Nenhuma empresa cadastrada</strong>Crie a primeira empresa para começar.</div>`; return `<div class="table-wrap"><table class="customers-table"><thead><tr><th>Empresa</th><th>Status</th><th>Licenças</th><th>Utilizadas</th><th>Disponíveis</th><th>Telas</th><th>Ações</th></tr></thead><tbody>${customers.map((c) => `<tr><td><strong>${escapeHtml(c.name)}</strong><br><small class="muted-copy">${escapeHtml(c.slug)}</small></td><td>${badge(c.status)}</td><td>${c.total_licenses}</td><td>${c.used_licenses}</td><td>${c.available_licenses}</td><td>${c.active_terminals}/${c.total_terminals}</td><td><div class="actions"><button class="btn btn-secondary" data-action="customer-detail" data-id="${c.id}">${icon('eye')}Ver</button><button class="btn btn-ghost" data-action="edit-customer" data-id="${c.id}">${icon('edit')}Editar</button><button class="btn btn-ghost" data-action="customer-white-label" data-id="${c.id}" data-name="${escapeHtml(c.name)}">Aplicativo</button><button class="btn btn-ghost" data-action="add-licenses" data-id="${c.id}">${icon('plus')}Licenças</button>${c.status === 'SUSPENDED' ? `<button class="btn btn-primary" data-action="reactivate-customer" data-id="${c.id}">${icon('play')}Reativar</button>` : `<button class="btn btn-danger" data-action="suspend-customer" data-id="${c.id}">${icon('pause')}Suspender</button>`}</div></td></tr>`).join('')}</tbody></table></div>`; }
async function loadCustomers() { const data = await requestCached('/api/admin/customers'); return `<div class="view-header"><div><h2>Empresas</h2><p>Empresas e acesso administrativo</p></div><button class="btn btn-primary" data-action="new-customer">${icon('plus')}Nova empresa</button></div><section class="panel"><div class="panel-header"><h3>Empresas cadastradas</h3><small>${countLabel(data.customers.length, 'registro', 'registros')}</small></div>${customerTable(data.customers)}</section>`; }

function normalizeSearch(value) { return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
function applyLicenseSearch() { const input = document.querySelector('[data-license-search]'); if (!input) return; const query = normalizeSearch(input.value); const rows = [...document.querySelectorAll('[data-license-row]')]; let visible = 0; rows.forEach((row) => { const matches = !query || row.dataset.licenseSearch.includes(query); row.hidden = !matches; if (matches) visible += 1; }); const counter = document.querySelector('[data-license-count]'); if (counter) counter.textContent = `${visible} registros`; const empty = document.querySelector('[data-license-search-empty]'); if (empty) empty.classList.toggle('hidden', visible !== 0 || rows.length === 0); }
function licenseTable(licenses, admin) { if (!licenses.length) return `<div class="empty"><strong>Nenhuma licença</strong>As licenças aparecerão aqui.</div>`; return `<div class="table-wrap"><table><thead><tr><th>Licença</th>${admin ? '<th>Empresa</th>' : ''}<th>Tipo</th><th>Status</th><th>Tela</th><th>Validade</th><th>Proprietário</th><th>Alocada para</th><th>Ações</th></tr></thead><tbody>${licenses.map((l) => { const searchText = normalizeSearch([l.license_number, l.name, l.terminal_name, l.customer_name, l.owner_organization_name, l.allocated_organization_name].filter(Boolean).join(' ')); return `<tr data-license-row data-license-search="${escapeHtml(searchText)}"><td><strong>${escapeHtml(l.license_number)}</strong></td>${admin ? `<td>${escapeHtml(l.customer_name)}</td>` : ''}<td>${escapeHtml(l.license_type || l.type || 'STANDARD')}</td><td>${badge(l.status)}</td><td>${escapeHtml(l.terminal_name || 'Disponível')}</td><td>${l.valid_until || l.expires_at ? date(l.valid_until || l.expires_at) : 'Sem prazo'}</td><td>${escapeHtml(l.owner_organization_name || l.owner_organization_id || '—')}</td><td>${escapeHtml(l.allocated_organization_name || l.allocated_organization_id || '—')}</td><td><div class="actions table-actions"><button class="btn btn-secondary icon-btn" title="Ver detalhes da licença" aria-label="Ver detalhes da licença" data-action="license-detail" data-id="${l.id}">${icon('eye')}</button>${admin ? (['AVAILABLE', 'ACTIVE'].includes(l.status) ? `<button class="btn btn-danger icon-btn" title="Suspender licença" aria-label="Suspender licença" data-action="suspend-license" data-id="${l.id}">${icon('close')}</button>` : l.status === 'SUSPENDED' ? `<button class="btn btn-primary icon-btn" title="Reativar licença" aria-label="Reativar licença" data-action="reactivate-license" data-id="${l.id}">${icon('play')}</button>` : '') : ''}</div></td></tr>`; }).join('')}</tbody></table></div>`; }
function licenseDistributionMarkup(companies, availableCount) {
  if (!companies.length) return `<section class="panel license-distribution-panel"><div class="panel-header"><div><h3>Distribuir licenças</h3><small>Informe a quantidade para cada empresa vinculada.</small></div></div><div class="license-distribution-empty"><p>Cadastre uma empresa vinculada para informar quantas licenças ela receberá.</p><button type="button" class="btn btn-secondary" data-action="new-organization">Cadastrar empresa</button></div></section>`;
  const options = companies.map((company) => `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)}</option>`).join('');
  const unavailable = availableCount < 1;
  return `<section class="panel license-distribution-panel"><div class="panel-header"><div><h3>Distribuir licenças</h3><small>Informe quantas telas cada empresa poderá ativar.</small></div></div><div class="license-distribution-form" data-license-distribution-form><label class="license-distribution-field"><span>Empresa</span><select data-license-distribution-company aria-label="Empresa que receberá as licenças"><option value="">Selecione uma empresa</option>${options}</select></label><label class="license-distribution-field"><span>Quantidade</span><input type="number" min="1" max="${availableCount}" value="1" step="1" inputmode="numeric" data-license-distribution-quantity aria-label="Quantidade de licenças para distribuir" ${unavailable ? 'disabled' : ''}></label><button type="button" class="btn btn-primary" data-action="distribute-company-licenses" data-available-count="${availableCount}" disabled>Distribuir</button></div><p class="license-distribution-note">A quantidade será adicionada ao saldo da empresa e poderá ser usada para ativar telas.</p>${unavailable ? '<p class="license-distribution-warning">Não há licenças livres na conta principal.</p>' : ''}</section>`;
}
function licenseSummaryMarkup(summary, accountScope = false) {
  const total = Number(summary?.total_licenses || 0);
  const used = Number(summary?.used_licenses || 0);
  const available = Number(summary?.available_licenses || 0);
  const cards = [
    ['Total de licenças', total, accountScope ? 'Na conta inteira' : 'Alocadas para esta empresa'],
    ['Em uso', used, 'Vinculadas a telas ativas'],
    [accountScope ? 'Livres para distribuir' : 'Disponíveis', available, accountScope ? 'Ainda na conta principal' : 'Podem ativar novas telas'],
  ];
  return `<section class="panel license-summary-panel"><div class="panel-header"><div><h3>${accountScope ? 'Saldo de licenças da conta' : 'Quantidade de licenças da empresa'}</h3><small>${accountScope ? 'Distribuição em números entre as empresas da conta.' : 'Uma licença permite ativar uma tela.'}</small></div></div><div class="license-summary-grid">${cards.map(([label, value, hint]) => `<article class="license-summary-card"><span>${label}</span><strong>${value}</strong><small>${hint}</small></article>`).join('')}</div></section>`;
}
function licenseCompanyBalancesMarkup(companies) {
  if (!companies.length) return '';
  const rows = companies.map((company) => `<div class="license-company-balance" data-license-company-balance="${escapeHtml(company.id)}"><strong>${escapeHtml(company.name)}</strong><span><small>Total</small><b>${Number(company.total_licenses || 0)}</b></span><span><small>Em uso</small><b>${Number(company.used_licenses || 0)}</b></span><span><small>Disponíveis</small><b>${Number(company.available_licenses || 0)}</b></span></div>`).join('');
  return `<section class="panel license-company-balances"><div class="panel-header"><div><h3>Quantidade por empresa</h3><small>Licenças distribuídas e utilizadas.</small></div><small>${countLabel(companies.length, 'empresa', 'empresas')}</small></div><div class="license-company-balance-list">${rows}</div></section>`;
}
async function loadLicenses() {
  const admin = state.user.role === 'SUPER_ADMIN';
  const canDistribute = !admin && canAccessTecPlayStore();
  const scopedOrganizationId = admin && state.organizationId && state.organizationId !== 'all' ? state.organizationId : '';
  const licenseQuery = scopedOrganizationId ? `?organizationId=${encodeURIComponent(scopedOrganizationId)}` : '';
  let data; let customerData = { customers: [] }; let accountData = null;
  if (admin) [data, customerData] = await Promise.all([requestCached(`/api/admin/licenses${licenseQuery}`), requestCached('/api/admin/customers')]);
  else if (canDistribute) accountData = await requestCached('/api/org/children');
  else data = await requestCached('/api/studio/licenses/summary');
  const licenses = admin ? (state.licenseCustomerId ? data.licenses.filter((license) => license.customer_id === state.licenseCustomerId) : data.licenses) : [];
  const availableCount = canDistribute ? Math.max(0, Number(accountData?.summary?.available_licenses ?? licenses.filter((license) => license.status === 'AVAILABLE' && !license.terminal_name).length)) : 0;
  const childCompanies = canDistribute ? (accountData?.organizations || []) : [];
  const companies = childCompanies.filter((company) => company.status === 'ACTIVE');
  const subtitle = admin ? (scopedOrganizationId ? `Licenças de ${escapeHtml(state.organizationName || 'empresa selecionada')}` : 'Controle por empresa') : canDistribute ? 'Quantidade da conta e distribuição entre empresas' : 'Quantidade disponível para esta empresa';
  if (!admin) {
    const summary = canDistribute ? accountData?.summary : data?.summary;
    const balance = licenseSummaryMarkup(summary, canDistribute);
    const companyBalances = canDistribute ? licenseCompanyBalancesMarkup(childCompanies) : '';
    const distribution = canDistribute ? licenseDistributionMarkup(companies, availableCount) : '';
    return `<div class="view-header"><div><h2>Licenças</h2><p>${subtitle}</p></div></div>${balance}${companyBalances}${distribution}`;
  }
  const filters = `<div class="filters license-filters">${!scopedOrganizationId ? `<select data-license-filter="customerId" aria-label="Filtrar licenças por empresa"><option value="">Todas as empresas</option>${customerData.customers.map((customer) => `<option value="${escapeHtml(customer.id)}" ${state.licenseCustomerId === customer.id ? 'selected' : ''}>${escapeHtml(customer.name)}</option>`).join('')}</select>` : ''}<label class="license-search-field"><span>Pesquisar</span><input type="search" data-license-search value="${escapeHtml(state.licenseSearch)}" placeholder="Licença, tela ou empresa" aria-label="Pesquisar licença, tela ou empresa"></label></div>`;
  return `<div class="view-header"><div><h2>Licenças</h2><p>${subtitle}</p></div></div><section class="panel"><div class="panel-header"><h3>Registro de licenças</h3><small data-license-count>${countLabel(licenses.length, 'registro', 'registros')}</small></div>${filters}${licenseTable(licenses, admin)}<div class="empty license-search-empty hidden" data-license-search-empty>Nenhuma licença encontrada para essa busca.</div></section>`;
}
function syncLicenseDistributionButton(root = document) {
  const form = root.querySelector('[data-license-distribution-form]');
  if (!form) return;
  const company = form.querySelector('[data-license-distribution-company]')?.value || '';
  const quantity = Number(form.querySelector('[data-license-distribution-quantity]')?.value);
  const available = Number(form.querySelector('[data-action="distribute-company-licenses"]')?.dataset.availableCount || 0);
  const button = form.querySelector('[data-action="distribute-company-licenses"]');
  if (button) button.disabled = !company || !Number.isInteger(quantity) || quantity < 1 || quantity > available;
}
document.getElementById('content').addEventListener('change', (event) => { if (event.target.closest('[data-license-distribution-company], [data-license-distribution-quantity]')) syncLicenseDistributionButton(document.getElementById('content')); });
document.getElementById('content').addEventListener('input', (event) => { if (event.target.closest('[data-license-distribution-quantity]')) syncLicenseDistributionButton(document.getElementById('content')); });
const SCHEDULE_WEEKDAYS = [['mon','Segunda'],['tue','Terça'],['wed','Quarta'],['thu','Quinta'],['fri','Sexta'],['sat','Sábado'],['sun','Domingo']];
function parseScheduleJson(input) { try { const parsed = JSON.parse(input || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch (_) { return {}; } }
function scheduleDaySummary(value) {
  if (!value) return '';
  const windows = Array.isArray(value) ? value : [value];
  return windows.map(({ startTime = '', endTime = '' }) => startTime && endTime ? `${startTime}–${endTime}` : startTime ? `Após ${startTime}` : endTime ? `Até ${endTime}` : 'Dia todo').join(' · ');
}
function scheduleWeekdayPickerMarkup(selectedDays, daySchedules) {
  const selected = new Set(Array.isArray(selectedDays) ? selectedDays : []);
  const choices = SCHEDULE_WEEKDAYS.map(([day, label]) => `<label class="schedule-day-choice${selected.has(day) ? ' is-selected' : ''}"><input type="checkbox" data-schedule-day-select="${day}" ${selected.has(day) ? 'checked' : ''}><span>${label}</span></label>`).join('');
  const hours = SCHEDULE_WEEKDAYS.map(([day, label]) => `<div class="schedule-hours-row"><span>${label}</span><small data-schedule-day-summary="${day}">${escapeHtml(scheduleDaySummary(daySchedules?.[day]) || 'Usa o horário geral')}</small><small data-schedule-day-status="${day}">${selected.has(day) ? 'Ativo' : 'Desmarcado'}</small><button type="button" class="btn btn-secondary btn-sm" data-schedule-day-hours="${day}" data-schedule-day-label="${label}">Configurar horários</button></div>`).join('');
  return `<div class="schedule-day-picker" data-schedule-day-picker>${choices}</div><input type="hidden" name="daysJson" value="${escapeHtml(JSON.stringify([...selected]))}"><input type="hidden" name="daySchedulesJson" value="${escapeHtml(JSON.stringify(daySchedules || {}))}"><div class="schedule-hours-list">${hours}</div>`;
}
function refreshScheduleDayButtons(form) {
  const days = new Set(JSON.parse(form.elements.daysJson.value || '[]'));
  const daySchedules = parseScheduleJson(form.elements.daySchedulesJson.value);
  form.querySelectorAll('[data-schedule-day-select]').forEach((input) => {
    const active = days.has(input.dataset.scheduleDaySelect);
    input.checked = active;
    input.closest('.schedule-day-choice')?.classList.toggle('is-selected', active);
  });
  form.querySelectorAll('[data-schedule-day-summary]').forEach((summary) => { summary.textContent = scheduleDaySummary(daySchedules[summary.dataset.scheduleDaySummary]) || 'Usa o horário geral'; });
  form.querySelectorAll('[data-schedule-day-status]').forEach((status) => { status.textContent = days.has(status.dataset.scheduleDayStatus) ? 'Ativo' : 'Desmarcado'; });
}
function openScheduleDayDialog(form, day, label) {
  document.querySelector('[data-schedule-day-dialog]')?.remove();
  const daySchedules = parseScheduleJson(form.elements.daySchedulesJson.value);
  const savedValue = daySchedules[day];
  const saved = Array.isArray(savedValue) ? savedValue : savedValue ? [savedValue] : [];
  const windows = saved.length ? saved : [{ startTime: '', endTime: '' }];
  const windowMarkup = (window = {}) => `<div class="schedule-time-window"><label>De <input type="time" data-schedule-window-start value="${escapeHtml(window.startTime || '')}"></label><label>Até <input type="time" data-schedule-window-end value="${escapeHtml(window.endTime || '')}"></label><button type="button" class="icon-btn" data-schedule-window-remove aria-label="Remover faixa" title="Remover faixa">${icon('trash')}</button></div>`;
  const dialog = document.createElement('div');
  dialog.className = 'schedule-day-dialog-backdrop';
  dialog.dataset.scheduleDayDialog = '';
  dialog.dataset.scheduleDay = day;
  dialog.innerHTML = `<section class="schedule-day-dialog" role="dialog" aria-modal="true" aria-labelledby="schedule-day-dialog-title"><h3 id="schedule-day-dialog-title">Horários de ${escapeHtml(label)}</h3><p class="muted-copy">Configure uma ou mais faixas. A seleção de dias é controlada separadamente no formulário.</p><div class="schedule-time-windows" data-schedule-time-windows>${windows.map(windowMarkup).join('')}</div><button type="button" class="btn btn-secondary" data-schedule-window-add>Adicionar horário</button><div class="schedule-day-dialog-actions"><button type="button" class="btn btn-ghost" data-schedule-day-cancel>Cancelar</button><button type="button" class="btn btn-primary" data-schedule-day-save>Salvar horários</button></div></section>`;
  document.body.append(dialog);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-schedule-day-cancel]')) { dialog.remove(); return; }
    if (event.target.closest('[data-schedule-window-add]')) { dialog.querySelector('[data-schedule-time-windows]').insertAdjacentHTML('beforeend', windowMarkup()); return; }
    if (event.target.closest('[data-schedule-window-remove]')) { event.target.closest('.schedule-time-window')?.remove(); return; }
    if (!event.target.closest('[data-schedule-day-save]')) return;
    const ranges = [...dialog.querySelectorAll('.schedule-time-window')].map((row) => ({ startTime: row.querySelector('[data-schedule-window-start]').value || null, endTime: row.querySelector('[data-schedule-window-end]').value || null })).filter((range) => range.startTime || range.endTime);
    if (ranges.some(({ startTime, endTime }) => startTime && endTime && startTime >= endTime)) { toast('O horário final deve ser posterior ao horário inicial.', true); return; }
    if (ranges.length > 1 && ranges.some((range) => !range.startTime || !range.endTime)) { toast('Preencha início e fim em cada faixa quando houver mais de um horário.', true); return; }
    const sortedRanges = [...ranges].sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    if (sortedRanges.some((range, index) => index > 0 && sortedRanges[index - 1].endTime && range.startTime && sortedRanges[index - 1].endTime > range.startTime)) { toast('As faixas de horário não podem se sobrepor.', true); return; }
    const selectedDay = dialog.dataset.scheduleDay;
    const currentSchedules = parseScheduleJson(form.elements.daySchedulesJson.value);
    if (ranges.length) currentSchedules[selectedDay] = ranges;
    else delete currentSchedules[selectedDay];
    form.elements.daySchedulesJson.value = JSON.stringify(currentSchedules);
    dialog.remove();
    refreshScheduleDayButtons(form);
  });
  dialog.querySelector('[data-schedule-window-start], [data-schedule-day-save]')?.focus();
}
function bindScheduleDayPicker(form) {
  if (!form || form.dataset.scheduleDayPickerBound) return;
  form.dataset.scheduleDayPickerBound = 'true';
  form.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-schedule-day-hours]');
    if (trigger) openScheduleDayDialog(form, trigger.dataset.scheduleDayHours, trigger.dataset.scheduleDayLabel);
  });
  form.addEventListener('change', (event) => {
    const input = event.target.closest('[data-schedule-day-select]');
    if (!input) return;
    const days = new Set(JSON.parse(form.elements.daysJson.value || '[]'));
    if (input.checked) days.add(input.dataset.scheduleDaySelect); else days.delete(input.dataset.scheduleDaySelect);
    form.elements.daysJson.value = JSON.stringify(SCHEDULE_WEEKDAYS.map(([day]) => day).filter((day) => days.has(day)));
    refreshScheduleDayButtons(form);
  });
}
async function openPlaylistItemSchedule(button) {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor || !button.dataset.itemId) return;
  const orgId = editor.dataset.orgId || playlistTargetOrg();
  const base = playlistBase(orgId);
  const entryType = button.dataset.scheduleKind || 'item';
  const terminalPath = state.user?.role === 'SUPER_ADMIN'
    ? `/api/organizations/${encodeURIComponent(orgId)}/terminals`
    : '/api/studio/terminals';
  const [detail, terminalResult] = await Promise.all([
    request(`${base}/playlists/${encodeURIComponent(editor.dataset.playlistId)}`),
    request(terminalPath)
  ]);
  const entries = detail.playlist || {};
  const item = entryType === 'item' ? (entries.items || []).find((entry) => entry.id === button.dataset.itemId)
    : entryType === 'folder' ? (entries.google_drive_instances || []).find((entry) => entry.id === button.dataset.itemId)
      : (entries.module_resources || []).find((entry) => entry.id === button.dataset.itemId);
  if (!item) throw new Error('Não encontrei este conteúdo na playlist. Atualize a tela e tente novamente.');
  const schedule = item.schedule || {};
  const terminals = (terminalResult.terminals || []).filter((terminal) => terminal.status === 'ACTIVE');
  const daySchedules = schedule.daySchedules || {};
  const selectedDays = Array.isArray(schedule.days) ? schedule.days : Object.keys(daySchedules);
  const selectedTerminals = Array.isArray(schedule.terminalIds) ? schedule.terminalIds : [];
  const screenOptions = terminals.map((terminal) => `<label class="playlist-schedule-screen"><input type="checkbox" name="terminalIds" value="${escapeHtml(terminal.id)}" ${selectedTerminals.includes(terminal.id) ? 'checked' : ''}><span><strong>${escapeHtml(terminal.name || 'Tela')}</strong><small>${escapeHtml(terminal.location_label || terminal.license_number || 'Tela cadastrada')}</small></span></label>`).join('');
  const modulePlaybackNote = entryType === 'module' ? 'Este módulo ainda não é reproduzido pelo player; o agendamento fica salvo na playlist até a reprodução do módulo ser implementada.' : '';
  const body = `<p class="muted-copy">Defina as regras que quiser usar. Datas, horários, limites e telas podem ficar vazios; sem limite de telas, vale para todas.${modulePlaybackNote ? ` ${escapeHtml(modulePlaybackNote)}` : ''}</p>
    <div class="playlist-schedule-layout"><fieldset class="playlist-schedule-fieldset playlist-schedule-days-panel"><legend>Dias da semana</legend><p class="muted-copy">Escolha em quais dias o conteúdo pode passar.</p>${scheduleWeekdayPickerMarkup(selectedDays, daySchedules)}</fieldset>
    <fieldset class="playlist-schedule-fieldset playlist-schedule-date-panel"><legend>Período</legend><div class="field"><label for="playlist-schedule-start-date">Data de início <span class="muted-copy">(opcional)</span></label><input id="playlist-schedule-start-date" type="date" name="startDate" value="${escapeHtml(schedule.startDate || '')}"></div><div class="field"><label for="playlist-schedule-end-date">Data de término <span class="muted-copy">(opcional)</span></label><input id="playlist-schedule-end-date" type="date" name="endDate" value="${escapeHtml(schedule.endDate || '')}"></div></fieldset>
    <fieldset class="playlist-schedule-fieldset playlist-schedule-general-panel"><legend>Horário geral <span class="muted-copy">(opcional; usado nos dias sem faixas próprias)</span></legend><div class="split-grid"><div class="field"><label for="playlist-schedule-start-time">De</label><input id="playlist-schedule-start-time" type="time" name="startTime" value="${escapeHtml(schedule.startTime || '')}"></div><div class="field"><label for="playlist-schedule-end-time">Até</label><input id="playlist-schedule-end-time" type="time" name="endTime" value="${escapeHtml(schedule.endTime || '')}"></div></div></fieldset>
    <fieldset class="playlist-schedule-fieldset playlist-schedule-limits-panel"><legend>Limites de exibição <span class="muted-copy">(opcionais)</span></legend><div class="split-grid"><div class="field"><label for="playlist-schedule-hour-limit">Por hora</label><input id="playlist-schedule-hour-limit" type="number" name="maxPerHour" min="1" max="60" step="1" placeholder="Sem limite" value="${escapeHtml(schedule.maxPerHour ?? '')}"></div><div class="field"><label for="playlist-schedule-day-limit">Por dia</label><input id="playlist-schedule-day-limit" type="number" name="maxPerDay" min="1" max="1000" step="1" placeholder="Sem limite" value="${escapeHtml(schedule.maxPerDay ?? '')}"></div><div class="field"><label for="playlist-schedule-month-limit">Por mês</label><input id="playlist-schedule-month-limit" type="number" name="maxPerMonth" min="1" max="30000" step="1" placeholder="Sem limite" value="${escapeHtml(schedule.maxPerMonth ?? '')}"></div></div></fieldset></div>
    <fieldset class="playlist-schedule-fieldset"><legend>Telas autorizadas <span class="muted-copy">(opcional; vazio = todas)</span></legend>${terminals.length ? `<div class="playlist-schedule-screen-list">${screenOptions}</div>` : '<div class="empty playlist-schedule-empty">Não há telas ativas cadastradas nesta empresa.</div>'}</fieldset>
    ${schedule.enabled ? '<button type="button" class="btn btn-ghost playlist-schedule-clear" data-playlist-schedule-clear>Remover agendamento</button>' : ''}`;
  openModal('Agendamento do conteúdo', body, 'Salvar agendamento', async (form) => {
    const data = Object.fromEntries(form.entries());
    data.days = JSON.parse(form.get('daysJson') || '[]');
    data.daySchedules = parseScheduleJson(form.get('daySchedulesJson'));
    delete data.daysJson;
    delete data.daySchedulesJson;
    data.terminalIds = form.getAll('terminalIds');
    data.maxPerHour = data.maxPerHour === '' ? null : Number(data.maxPerHour);
    data.maxPerDay = data.maxPerDay === '' ? null : Number(data.maxPerDay);
    data.maxPerMonth = data.maxPerMonth === '' ? null : Number(data.maxPerMonth);
    if (data.startDate && data.endDate && data.endDate < data.startDate) throw new Error('A data de término deve ser igual ou posterior à data de início.');
    if (data.startTime && data.endTime && data.endTime <= data.startTime) throw new Error('O horário final deve ser posterior ao horário inicial.');
    if (!data.days.length && !data.startDate && !data.endDate && !data.startTime && !data.endTime && !data.terminalIds.length && !data.maxPerHour && !data.maxPerDay && !data.maxPerMonth) throw new Error('Defina ao menos uma regra, como dia, data ou horário.');
    await request(`${base}/playlists/${encodeURIComponent(editor.dataset.playlistId)}/entries/${encodeURIComponent(entryType)}/${encodeURIComponent(button.dataset.itemId)}/schedule`, { method: 'PATCH', body: JSON.stringify(data) });
    toast('Agendamento salvo.');
  }, 'btn-primary', 'playlist-item-schedule-modal');
  const modal = document.getElementById('activeModal');
  bindScheduleDayPicker(modal);
  modal?.addEventListener('click', async (event) => {
    if (!event.target.closest('[data-playlist-schedule-clear]')) return;
    try {
      await request(`${base}/playlists/${encodeURIComponent(editor.dataset.playlistId)}/entries/${encodeURIComponent(entryType)}/${encodeURIComponent(button.dataset.itemId)}/schedule`, { method: 'DELETE' });
      document.getElementById('modalRoot').innerHTML = '';
      await refreshPlaylistEditor();
      toast('Agendamento removido.');
    } catch (error) { toast(error.message, true); }
  });
}

document.getElementById('content').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action="distribute-company-licenses"]');
  if (!button || !canAccessTecPlayStore()) return;
  event.preventDefault(); event.stopImmediatePropagation();
  const form = button.closest('[data-license-distribution-form]');
  const companyId = form?.querySelector('[data-license-distribution-company]')?.value || '';
  const quantity = Number(form?.querySelector('[data-license-distribution-quantity]')?.value);
  const available = Number(button.dataset.availableCount || 0);
  if (!companyId || !Number.isInteger(quantity) || quantity < 1 || quantity > available) { toast('Selecione uma empresa e informe uma quantidade válida.', true); return; }
  button.disabled = true;
  try {
    const result = await request(`/api/org/children/${encodeURIComponent(companyId)}/allocate`, { method: 'POST', body: JSON.stringify({ quantity }) });
    const companyName = result.organization?.name || form.querySelector('[data-license-distribution-company] option:checked')?.textContent || 'empresa';
    toast(`${quantity} ${quantity === 1 ? 'licença distribuída' : 'licenças distribuídas'} para ${companyName}.`);
    await renderView();
  } catch (error) {
    toast(error.message, true);
    syncLicenseDistributionButton(document.getElementById('content'));
  }
}, true);

function terminalPreviewMiniLayout(t, base) {
  const layout = t.preview_layout;
  if (!layout || !Array.isArray(layout.zones) || !layout.zones.length) return '';
  const zoneMedia = layout.zone_media || {};
  const footer = layout.footer || null;
  const zonesHtml = layout.zones.map((zone) => {
    const style = `left:${Number(zone.x) || 0}%;top:${Number(zone.y) || 0}%;width:${Number(zone.width) || 100}%;height:${Number(zone.height) || 100}%`;
    if (zone.id === 'footer' && footer) {
      const bg = escapeHtml(footer.backgroundColor || '#0F172A');
      const accent = escapeHtml(footer.accentColor || '#2B6FD6');
      if (typeof footerTvBarMarkup === 'function') {
        const logoUrl = footer.logoAssetId ? tabUrl(base + '/media/' + encodeURIComponent(footer.logoAssetId) + '/file') : '';
        const bar = footerTvBarMarkup({ ...footer, logoThumbUrl: logoUrl });
        const tall = ['split-banner', 'ticker-bar', 'modular', 'canvas'].includes(footer.layoutStyle);
        return `<span class="terminal-preview-mini-zone terminal-preview-mini-footer" style="${style}"><span class="tvbar-frame terminal-preview-mini-tvbar${tall ? ' is-split-banner' : ''}">${bar}</span></span>`;
      }
      return `<span class="terminal-preview-mini-zone terminal-preview-mini-footer" style="${style};background:${bg};border-top-color:${accent}"></span>`;
    }
    const media = zoneMedia[zone.id];
    if (media && media.asset_id) {
      const mUrl = tabUrl(base + '/media/' + encodeURIComponent(media.asset_id) + '/file');
      const inner = previewFramingMarkup(mUrl, media.media_type, layout.zone_fit?.[zone.id], layout.zone_positions?.[zone.id]);
      return `<span class="terminal-preview-mini-zone" style="${style}">${inner}</span>`;
    }
    return `<span class="terminal-preview-mini-zone is-empty" style="${style}"></span>`;
  }).join('');
  return `<span class="terminal-preview-mini-stage${layout.orientation === 'portrait' ? ' is-portrait' : ''}" aria-hidden="true">${zonesHtml}</span>`;
}
function terminalCaptureUrl(id, at) {
  const base = state.user?.role === 'SUPER_ADMIN' ? '/api/admin' : '/api/studio';
  return tabUrl(base + '/terminals/' + encodeURIComponent(id) + '/capture') + '&capture=' + encodeURIComponent(at || '');
}
function terminalLiveUrl(id) {
  const base = state.user?.role === 'SUPER_ADMIN' ? '/api/admin' : '/api/studio';
  return tabUrl(base + '/terminals/' + encodeURIComponent(id) + '/live');
}
function terminalLiveImage() {
  // Captura periódica leve (a cada 5 min) substitui stream MJPEG contínuo.
  return '';
}
// Match the capture dialog to the actual device frame, including non-16:9 tablets.
function fitTerminalLiveDialog(img) {
  const dialog = img.closest('.terminal-live-dialog');
  if (!dialog || !img.naturalWidth || !img.naturalHeight) return;
  dialog.style.setProperty('--terminal-capture-ratio', String(img.naturalWidth / img.naturalHeight));
}
if (typeof document !== 'undefined') {
  document.addEventListener('load', (event) => {
    if (event.target.matches?.('.terminal-live-dialog img')) fitTerminalLiveDialog(event.target);
  }, true);
}
function terminalPreview(t) {
  if (t.status === 'INACTIVE') {
    const logo = tabUrl('/api/terminals/' + encodeURIComponent(t.id) + '/activation-logo');
    return '<div class="terminal-preview"><div class="terminal-preview-screen terminal-preview-inactive">' +
      '<img src="' + escapeHtml(logo) + '" alt="" loading="lazy"><span>' + escapeHtml(translateText('Ative sua tela')) + '</span></div></div>';
  }
  const url = t.capture_at ? terminalCaptureUrl(t.id, t.capture_at) : '';
  const media = url ? '<img class="terminal-preview-media" src="' + escapeHtml(url) + '" alt="Captura do equipamento" loading="lazy">' :
    '<div class="terminal-preview-empty">' + icon('terminals') + '</div>';
  const off = t.screen_power_state === 'OFF';
  const unknown = t.screen_power_state === 'UNKNOWN';
  return '<div class="terminal-preview"><button type="button" data-screen-off="' + (off ? '1' : '0') + '" data-screen-unknown="' + (unknown ? '1' : '0') + '" class="terminal-preview-screen is-clickable' + (url ? ' has-content' : '') +
    '" data-action="terminal-capture" data-terminal-id="' + escapeHtml(t.id) + '" data-terminal-name="' + escapeHtml(t.name || 'Tela') +
    '" data-capture-at="' + escapeHtml(t.capture_at || '') + '" title="' + escapeHtml(translateText('Ver captura da tela')) + '">' + media +
    '<span class="terminal-screen-off">' + escapeHtml(translateText('Monitor desligado')) + '</span>' +
    '<span class="terminal-monitor-unknown">' + escapeHtml(translateText('Estado do monitor indisponível')) + '</span>' +
    '<span class="terminal-preview-zoom" aria-hidden="true">' + icon('eye') + '</span></button></div>';
}
function refreshTerminalDisplayState(row, terminal) {
  const button = row.querySelector('[data-action="terminal-capture"]');
  if (!button) return;
  const value = terminal.screen_power_state === 'OFF' ? '1' : '0';
  const unknown = terminal.screen_power_state === 'UNKNOWN' ? '1' : '0';
  if (button.dataset.screenOff === value && button.dataset.screenUnknown === unknown) return;
  button.dataset.screenOff = value;
  button.dataset.screenUnknown = unknown;
  button.dispatchEvent(new CustomEvent('terminal-display-change', { bubbles: true, detail: { id: terminal.id, off: value, unknown } }));
}
if (typeof document !== 'undefined') document.addEventListener('terminal-display-change', (event) => {
  document.querySelectorAll('.terminal-live-dialog[data-terminal-id]').forEach((dialog) => {
    if (dialog.dataset.terminalId !== event.detail.id) return;
    dialog.dataset.screenOff = event.detail.off;
    dialog.dataset.screenUnknown = event.detail.unknown;
  });
});
function refreshTerminalCapture(row, terminal) {
  const button = row.querySelector('[data-action="terminal-capture"]');
  if (!button || !terminal.capture_at || button.dataset.captureAt === terminal.capture_at || button.dataset.loadingCapture) return;
  const url = terminalCaptureUrl(terminal.id, terminal.capture_at);
  button.dataset.loadingCapture = terminal.capture_at;
  const image = new Image();
  image.onload = () => {
    if (!button.isConnected) return;
    image.className = 'terminal-preview-media';
    image.alt = 'Captura do equipamento';
    button.querySelector('.terminal-preview-media, .terminal-preview-empty')?.replaceWith(image);
    button.classList.add('has-content');
    button.dataset.captureAt = terminal.capture_at;
    delete button.dataset.loadingCapture;
  };
  image.onerror = () => { delete button.dataset.loadingCapture; };
  image.src = url;
}
function terminalConnectionState(t) { if (t.status === 'INACTIVE' || t.connection_status === 'INACTIVE') return '<span class="terminal-connection-state is-offline"><strong>' + escapeHtml(translateText('Inativo')) + '</strong></span>'; const online = t.connection_status === 'ONLINE'; return `<span class="terminal-connection-state ${online ? 'is-online' : 'is-offline'}" aria-label="${online ? 'Online' : 'Offline'}" title="${online ? 'Online' : 'Offline'}">${icon(online ? 'wifi' : 'wifiOff')}<strong>${online ? 'ON' : 'OFF'}</strong></span>`; }
function terminalStatusSummary(terminals) { const online = terminals.filter((terminal) => terminal.connection_status === 'ONLINE').length; return `<div class="terminal-status-summary" aria-label="Filtrar players por status"><button type="button" class="terminal-status-filter is-all is-selected" data-action="terminal-filter" data-terminal-filter="ALL" aria-pressed="true">Todos <strong>${terminals.length}</strong></button><button type="button" class="terminal-status-filter is-online" data-action="terminal-filter" data-terminal-filter="ONLINE" aria-pressed="false">Online <strong>${online}</strong></button><button type="button" class="terminal-status-filter is-offline" data-action="terminal-filter" data-terminal-filter="OFFLINE" aria-pressed="false">Offline <strong>${terminals.length - online}</strong></button></div>`; }
localizedText('Atualização da conexão indisponível', 'Connection updates unavailable', 'Actualización de conexión no disponible');
let terminalConnectivityPending = false;
function terminalConnectivityNotice(failed) {
  const summary = document.querySelector('.terminal-status-summary');
  if (!summary) return;
  let notice = summary.querySelector('.terminal-connectivity-notice');
  if (!failed) { notice?.remove(); return; }
  if (!notice) {
    notice = document.createElement('small');
    notice.className = 'terminal-connectivity-notice muted-copy';
    notice.setAttribute('role', 'status');
    notice.textContent = translateText('Atualização da conexão indisponível');
    summary.append(notice);
  }
}
async function refreshTerminalConnectivity() {
  if (document.hidden || state.view !== 'terminals' || !state.user || terminalConnectivityPending || !document.querySelector('.terminal-status-summary')) return;
  const admin = state.user.role === 'SUPER_ADMIN';
  const org = admin ? selectedOperationsCompany()?.id : state.user.organizationId;
  if (!org) return;
  terminalConnectivityPending = true;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4500);
  try {
    const endpoint = admin ? '/api/admin/terminals/connectivity?organizationId=' + encodeURIComponent(org) : '/api/studio/terminals/connectivity';
    const data = await request(endpoint, { cache: 'no-store', signal: controller.signal });
    const currentOrg = admin ? selectedOperationsCompany()?.id : state.user?.organizationId;
    if (state.view !== 'terminals' || currentOrg !== org) return;
    terminalConnectivityNotice(false);
    const byId = new Map((data.terminals || []).map(item => [item.id, item]));
    const rows = [...document.querySelectorAll('[data-terminal-row]')];
    let online = 0;
    for (const row of rows) {
      const terminal = byId.get(row.dataset.terminalRow);
      const status = row.querySelector('.terminal-connection-status');
      if (!terminal || !status) continue;
      const preview = row.querySelector('td[data-label="Prévia"]');
      if (preview && (terminal.status === 'INACTIVE') !== Boolean(preview.querySelector('.terminal-preview-inactive'))) {
        preview.innerHTML = terminalPreview(terminal);
      }
      const communication = row.querySelector('.terminal-communication');
      if (communication && communication.querySelector('time')?.getAttribute('datetime') !== (terminal.last_seen_at || undefined)) {
        communication.innerHTML = terminalLastCommunication(terminal.last_seen_at);
      }
      refreshTerminalDisplayState(row, terminal);
      refreshTerminalCapture(row, terminal);
      const ip = row.querySelector('.terminal-ip');
      if (ip && terminal.local_ip_address && ip.textContent !== terminal.local_ip_address) ip.textContent = terminal.local_ip_address;
      const isOnline = terminal.connection_status === 'ONLINE';
      if (isOnline) online++;
      if (status.dataset.connection !== String(terminal.connection_status)) { status.innerHTML = terminalConnectionState(terminal); status.dataset.connection = String(terminal.connection_status); }
      const android = row.querySelector('.terminal-android-version');
      const androidVersion = String(terminal.android_version || '').trim();
      if ((android?.dataset.androidVersion || '') !== androidVersion) {
        if (android) android.outerHTML = terminalAndroidVersion(androidVersion);
        else row.querySelector('td[data-label="Tela"]')?.insertAdjacentHTML('beforeend', terminalAndroidVersion(androidVersion));
      }
      const version = row.querySelector('.terminal-app-version');
      const currentVersion = String(terminal.app_version || '').replace(/^v/i, '');
      if ((version?.dataset.version || '') !== currentVersion) {
        if (version) version.outerHTML = terminalAppVersion(currentVersion);
        else row.querySelector('td[data-label="Tela"]')?.insertAdjacentHTML('beforeend', terminalAppVersion(currentVersion));
      }
    }
    for (const [filter, count] of [['ALL', rows.length], ['ONLINE', online], ['OFFLINE', rows.length - online]]) {
      const counter = document.querySelector(`[data-terminal-filter="${filter}"] strong`);
      if (counter) counter.textContent = String(count);
    }
    applyTerminalFilter(document.querySelector('[data-terminal-filter].is-selected')?.dataset.terminalFilter || 'ALL');
  } catch (_) {
    if (state.view === 'terminals') terminalConnectivityNotice(true);
  }
  finally { window.clearTimeout(timeout); terminalConnectivityPending = false; }
}
window.setInterval(() => void refreshTerminalConnectivity(), 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshTerminalConnectivity(); });
window.addEventListener('focus', () => void refreshTerminalConnectivity());
window.addEventListener('online', () => void refreshTerminalConnectivity());
function applyTerminalFilter(filter) {
  const selected = ['ONLINE', 'OFFLINE'].includes(filter) ? filter : 'ALL';
  document.querySelectorAll('[data-terminal-filter]').forEach((button) => {
    const active = button.dataset.terminalFilter === selected;
    button.classList.toggle('is-selected', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('.terminal-table tbody tr').forEach((row) => {
    const connection = row.querySelector('.terminal-connection-state')?.classList.contains('is-online') ? 'ONLINE' : 'OFFLINE';
    const name = row.querySelector('.terminal-name-trigger')?.firstChild?.textContent || '';
    const query = document.querySelector('[data-terminal-name-search]')?.value || '';
    row.hidden = (selected !== 'ALL' && connection !== selected) || !normalizeSearch(name).includes(normalizeSearch(query));
  });
  const empty = document.querySelector('[data-terminal-search-empty]');
  if (empty) empty.hidden = !document.querySelector('.terminal-table tbody tr[hidden]') || Boolean(document.querySelector('.terminal-table tbody tr:not([hidden])'));
}
document.addEventListener('input', (event) => {
  if (!event.target.matches('[data-terminal-name-search]')) return;
  const selected = document.querySelector('[data-terminal-filter].is-selected')?.dataset.terminalFilter || 'ALL';
  applyTerminalFilter(selected);
});
function terminalNameEditor(terminal) {
  const name = escapeHtml(terminal.name || '');
  const label = escapeHtml(translateText('Nome da tela'));
  return `<div class="terminal-name-editor"><button type="button" class="terminal-name-trigger" data-terminal-name-edit data-i18n-ignore title="${label}">${name}<span aria-hidden="true">${icon('edit')}</span></button>
    <form data-terminal-name-form data-id="${escapeHtml(terminal.id)}" data-org-id="${escapeHtml(terminal.organization_id || '')}" hidden>
      <input name="name" aria-label="${label}" value="${name}" maxlength="120">
    </form></div>`;
}
document.addEventListener('click', (event) => {
  const edit = event.target.closest('[data-terminal-name-edit]');
  if (!edit) return;
  const editor = edit.closest('.terminal-name-editor');
  const trigger = editor.querySelector('[data-terminal-name-edit]');
  const form = editor.querySelector('[data-terminal-name-form]');
  trigger.hidden = true;
  form.hidden = false;
  form.elements.namedItem('name').focus();
  form.elements.namedItem('name').select();
});
document.addEventListener('keydown', (event) => {
  if (!(event.target instanceof Element)) return;
  const form = event.target.closest('[data-terminal-name-form]');
  if (event.key === 'Escape' && form && !form.dataset.saving) {
    event.preventDefault();
    closeTerminalNameEditor(form);
    form.parentElement.querySelector('[data-terminal-name-edit]').focus();
  }
});
function closeTerminalNameEditor(form) {
  const trigger = form.parentElement.querySelector('[data-terminal-name-edit]');
  form.hidden = true;
  form.elements.namedItem('name').value = trigger.dataset.name || trigger.firstChild.textContent;
  trigger.hidden = false;
}
document.addEventListener('focusout', (event) => {
  const form = event.target.closest('[data-terminal-name-form]');
  if (form && !form.hidden && !form.dataset.saving) form.requestSubmit();
});
document.addEventListener('submit', async (event) => {
  const form = event.target.closest('[data-terminal-name-form]');
  if (!form) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const name = form.elements.namedItem('name').value.trim();
  if (form.dataset.saving) return;
  const trigger = form.parentElement.querySelector('[data-terminal-name-edit]');
  if (!name || name === (trigger.dataset.name || trigger.firstChild.textContent)) {
    closeTerminalNameEditor(form);
    return;
  }
  const base = state.user.role === 'SUPER_ADMIN'
    ? '/api/organizations/' + encodeURIComponent(form.dataset.orgId)
    : '/api/org';
  form.dataset.saving = 'true';
  const input = form.elements.namedItem('name');
  input.readOnly = true;
  try {
    const result = await request(base + '/terminals/' + encodeURIComponent(form.dataset.id) + '/name', {
      method: 'PUT', body: JSON.stringify({ name })
    });
    const savedName = result.terminal?.name ?? name;
    trigger.firstChild.replaceWith(document.createTextNode(savedName));
    trigger.dataset.name = savedName;
    form.elements.namedItem('name').value = savedName;
    form.hidden = true;
    trigger.hidden = false;
    if (document.activeElement === input) trigger.focus();
    clearPreloadedRequestCache();
    invalidateDashboardMap();
    toast(translateText('Tela atualizada'));
  } catch (error) { toast(error.message, true); }
  finally { delete form.dataset.saving; input.readOnly = false; }
}, true);
function terminalTable(terminals, admin, playlists = []) {
  if (!terminals.length) return `<div class="empty"><strong>Nenhuma tela cadastrada</strong>Adicione uma tela para começar a acompanhar reprodução e conectividade.</div>`;
  const hasInline = Array.isArray(playlists);
  const playlistOptions = (selectedId, organizationId) => `<option value="">Nenhuma playlist</option>${playlists.filter(p => state.user.role !== 'SUPER_ADMIN' || p.organization_id === organizationId).map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}`;
  return `<div class="table-wrap terminal-table-wrap"><table class="terminal-table"><thead><tr><th>Prévia</th><th class="terminal-col-screen">Tela</th>${admin ? '<th>Empresa</th>' : ''}<th class="terminal-col-communication">Última comunicação</th><th class="terminal-col-device">Aparelho</th><th class="terminal-col-status">Status</th><th class="terminal-col-playlist">Playlist</th><th>Ações</th></tr></thead><tbody>${terminals.map((t) => `<tr data-terminal-row="${escapeHtml(t.id)}"><td data-label="Prévia">${terminalPreview(t)}</td><td data-label="Tela">${terminalNameEditor(t)}${terminalAppVersion(t.app_version)}${terminalAndroidVersion(t.android_version)}</td>${admin ? `<td data-label="Empresa">${escapeHtml(t.customer_name)}</td>` : ''}<td data-label="Última comunicação" class="terminal-communication">${terminalLastCommunication(t.last_seen_at)}</td><td data-label="Aparelho" title="Identificador: ${escapeHtml(t.device_uuid || '—')}">${escapeHtml(t.manufacturer || '—')} · ${escapeHtml(t.model || '—')}<br><code class="terminal-ip">${escapeHtml(t.local_ip_address || translateText('IP local não informado'))}</code></td><td data-label="Status" class="terminal-status-cell"><div class="terminal-connection-status">${terminalConnectionState(t)}</div></td><td data-label="Playlist">${hasInline ? `${terminalPlaylistPicker(t, playlistOptions(t.playlist_id || '', t.organization_id))}` : escapeHtml(t.playlist_name || 'Nenhuma playlist')}</td><td data-label="Ações"><div class="actions terminal-actions table-actions"><button class="btn btn-ghost icon-btn" type="button" title="${escapeHtml(translateText('Ferramentas remotas'))}" aria-label="${escapeHtml(translateText('Ferramentas remotas'))}" data-action="terminal-remote-tools" data-id="${escapeHtml(t.id)}" data-org-id="${escapeHtml(t.organization_id || '')}">${icon('wrench')}</button><button class="btn btn-ghost icon-btn" title="${t.playlist_id ? 'Editar playlist' : 'Nenhuma playlist vinculada'}" aria-label="Editar playlist" data-action="terminal-edit-playlist" data-playlist-id="${escapeHtml(t.playlist_id || '')}" data-org-id="${escapeHtml(t.organization_id || '')}" ${t.playlist_id ? '' : 'disabled'}>${icon('edit')}</button><button class="btn btn-ghost icon-btn" title="Ver localização" aria-label="Ver localização" data-action="terminal-location-map" data-id="${t.id}" data-org-id="${escapeHtml(t.organization_id || '')}">${icon('location')}</button>${t.status === 'INACTIVE' ? `<button class="btn btn-ghost icon-btn" title="Reativar tela" aria-label="Reativar tela" data-action="reactivate-terminal" data-id="${t.id}">${icon('play')}</button>` : `<button class="btn btn-ghost icon-btn" title="Substituir aparelho" aria-label="Substituir aparelho" data-action="replace-device" data-id="${t.id}">${icon('replace')}</button><button class="btn btn-danger icon-btn" title="Desativar tela" aria-label="Desativar tela" data-action="deactivate-terminal" data-id="${t.id}">${icon('power')}</button>`}</div></td></tr>`).join('')}</tbody></table></div>`;
}
function terminalAppVersion(value) {
  const version = String(value || '').trim();
  const normalized = version.replace(/^v/i, '');
  return normalized ? '<small class="muted-copy terminal-app-version" data-version="' + escapeHtml(normalized) + '">' + escapeHtml(translateText('Versão')) + ': ' + escapeHtml(normalized) + '</small>' : '';
}
function terminalAndroidVersion(value) {
  const version = String(value || '').trim();
  return version ? '<small class="muted-copy terminal-android-version" data-android-version="' + escapeHtml(version) + '">' + icon('android') + ' Android: ' + escapeHtml(version) + '</small>' : '';
}
function terminalLastCommunication(value) {
  const timestamp = value ? new Date(value) : null;
  if (!timestamp || Number.isNaN(timestamp.getTime())) return '<small class="terminal-last-contact">' + escapeHtml(translateText('Sem comunicação registrada')) + '</small>';
  const locale = currentLanguage() === 'en' ? 'en-US' : currentLanguage() === 'es' ? 'es-ES' : 'pt-BR';
  const day = timestamp.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const time = timestamp.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  return '<time datetime="' + escapeHtml(timestamp.toISOString()) + '">' + escapeHtml(day + ' · ' + time) + '</time>';
}
let terminalExtrasGeneration = 0;
async function loadTerminals() {
  const admin = state.user.role === 'SUPER_ADMIN';
  const scopedOrg = admin ? selectedOperationsCompany()?.id : '';
  if (admin && !scopedOrg) return `<div class="view-header"><div><h2>Telas</h2><p>Equipamento, prévia de conteúdo e conectividade das telas</p></div></div>${companySelectionRequired()}`;
  const query = scopedOrg ? `?organizationId=${encodeURIComponent(scopedOrg)}` : '';
  const generation = ++terminalExtrasGeneration;
  const activations = requestCached(admin ? '/api/admin/activations' + query : '/api/studio/activations').then(value => ({ value })).catch(error => ({ error }));
  const playlists = requestCached(admin ? '/api/admin/playlists' + query : '/api/org/playlists').catch(() => null);
  const endpoint = admin ? '/api/admin/terminals' + query : '/api/studio/terminals';
  let data;
  try { data = await request(endpoint, { cache: 'no-store' }); }
  catch (error) {
    if (error.status && ![502, 503, 504].includes(error.status)) throw error;
    await new Promise(resolve => window.setTimeout(resolve, 300));
    data = await request(endpoint, { cache: 'no-store' });
  }
  const terminals = (data.terminals || []).filter(item => !scopedOrg || item.organization_id === scopedOrg);
  // Refresh immediately once the table is mounted, then continue polling.
  window.setTimeout(() => void refreshTerminalConnectivity(), 0);
  // Secondary requests never delay the screen list. Enrich its controls once ready.
  void Promise.all([activations, playlists]).then(([activationResult, playlistsResult]) => window.setTimeout(() => {
    const target = document.querySelector(`[data-terminal-extras="${generation}"]`);
    if (!target || state.view !== 'terminals' || generation !== terminalExtrasGeneration) return;
    const rows = target.previousElementSibling?.querySelectorAll('[data-terminal-row]') || [];
    const terminalById = new Map(terminals.map(item => [item.id, item]));
    if (Array.isArray(playlistsResult?.playlists)) for (const row of rows) {
      const terminal = terminalById.get(row.dataset.terminalRow);
      const cell = row.querySelector('[data-label="Playlist"]');
      if (!terminal || !cell) continue;
      const options = '<option value="">Nenhuma playlist</option>' + playlistsResult.playlists
        .filter(p => !admin || p.organization_id === terminal.organization_id)
        .map(p => `<option value="${escapeHtml(p.id)}" ${p.id === terminal.playlist_id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('');
      cell.innerHTML = terminalPlaylistPicker(terminal, options);
    }
    const pendingActivations = (activationResult.value?.activations || []).filter(item => item.status === 'PENDING');
  const activationPanel = activationResult.error
    ? `<section class="panel activation-requests-panel"><div class="panel-header"><h3>Solicitações de ativação</h3></div><div class="empty">Não foi possível carregar as solicitações agora.</div></section>`
    : pendingActivations.length
      ? `<section class="panel activation-requests-panel"><div class="panel-header"><div><h3>Solicitações de ativação</h3><small>Vincule as TVs que estão aguardando acesso.</small></div><small>${pendingActivations.length} pendentes</small></div>${activationTable(pendingActivations, admin && !scopedOrg)}</section>`
      : '';
    target.innerHTML = activationPanel;
  }, 0)).catch(() => {});
  return `<div class="view-header"><div><h2>Telas</h2><p>Equipamento, prévia de conteúdo e conectividade das telas</p></div><div class="actions terminal-header-actions"><label class="sidebar-menu-search terminal-name-search"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg><input type="search" data-terminal-name-search placeholder="Buscar tela" aria-label="Buscar tela" autocomplete="off"></label><button class="btn btn-primary terminal-panel-add-screen" type="button" data-action="activate-screen">${icon('monitor')}<span>Adicionar tela</span></button></div></div><section class="panel"><div class="panel-header terminal-panel-header"><h3>Telas vinculadas</h3>${terminalStatusSummary(terminals)}</div>${terminalTable(terminals, admin && !scopedOrg, null)}${terminals.length ? '<div class="empty" data-terminal-search-empty hidden>Nenhuma tela encontrada.</div>' : ''}</section><div data-terminal-extras="${generation}"></div>`;
}
function playlistDuration(seconds) { const value = Number(seconds || 0); if (!value) return '—'; return `${Math.floor(value / 60)}m ${Math.round(value % 60)}s`; }
function playlistAssetPreviewUrl(playlist, item) { const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(playlist.organization_id)}/media` : '/api/org/media'; return tabUrl(`${base}/${encodeURIComponent(item.media_asset_id)}/file`); }
function playlistCompositePreview(playlist) {
  const layout = playlist.preview_layout;
  if (!layout || !Array.isArray(layout.zones) || !layout.zones.length) return '';
  const base = state.user.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(playlist.organization_id)}/media` : '/api/org/media';
  const zoneMedia = layout.zone_media || {};
  const fallbackItem = (playlist.preview_items || []).find((item) => ['IMAGE', 'VIDEO'].includes(item.media_type)) || null;
  const footer = layout.footer && layout.footer.enabled ? layout.footer : null;
  const isPortrait = layout.orientation === 'portrait';
  const zonesHtml = layout.zones.map((zone) => {
    const style = `left:${Number(zone.x) || 0}%;top:${Number(zone.y) || 0}%;width:${Number(zone.width) || 100}%;height:${Number(zone.height) || 100}%`;
    if (zone.id === 'footer' && footer) {
      if (typeof footerTvBarMarkup === 'function') {
        const logoUrl = footer.logoAssetId ? tabUrl(`${base}/${encodeURIComponent(footer.logoAssetId)}/file`) : '';
        const barHtml = footerTvBarMarkup({
          ...footer,
          logoThumbUrl: logoUrl
        });
        const isTall = ['split-banner', 'ticker-bar', 'modular', 'canvas'].includes(footer.layoutStyle);
        return `<div class="playlist-mini-zone playlist-mini-footer-zone" style="${style}"><div class="tvbar-frame playlist-mini-footer-tvbar${isTall ? ' is-split-banner' : ''}">${barHtml}</div></div>`;
      }
      const bg = escapeHtml(footer.backgroundColor || '#0F172A');
      const accent = escapeHtml(footer.accentColor || '#2B6FD6');
      return `<div class="playlist-mini-zone playlist-mini-footer-zone" style="${style};background:${bg};border-top:2px solid ${accent}"></div>`;
    }
    const media = zoneMedia[zone.id] || (zone.id === 'main' && fallbackItem ? { asset_id: fallbackItem.media_asset_id, media_type: fallbackItem.media_type, name: fallbackItem.original_filename } : null);
    if (media && media.asset_id) {
      const mUrl = tabUrl(`${base}/${encodeURIComponent(media.asset_id)}/file`);
      const inner = previewFramingMarkup(mUrl, media.media_type, layout.zone_fit?.[zone.id], layout.zone_positions?.[zone.id]);
      return `<div class="playlist-mini-zone" style="${style}">${inner}</div>`;
    }
    return `<div class="playlist-mini-zone is-empty" style="${style}"><span>${escapeHtml(zone.label || '')}</span></div>`;
  }).join('');
  const zoneCount = layout.zones.length;
  return `<div class="playlist-card-preview is-layout-preview" aria-label="Prévia da playlist ${escapeHtml(playlist.name)}"><div class="playlist-mini-stage${isPortrait ? ' is-portrait' : ''}">${zonesHtml}</div><span class="playlist-carousel-counter playlist-layout-badge">${zoneCount} ${zoneCount === 1 ? 'região' : 'regiões'}</span></div>`;
}
function playlistCardPreview(playlist) {
  const composite = playlistCompositePreview(playlist);
  if (composite) return composite;
  const items = (playlist.preview_items || []).filter((item) => ['IMAGE', 'VIDEO'].includes(item.media_type));
  if (!items.length) return `<div class="playlist-card-preview playlist-card-preview-empty">${icon('playlists')}<span>Nenhum conteúdo</span></div>`;
  const slides = items.map((item, index) => {
    const url = playlistAssetPreviewUrl(playlist, item);
    const name = item.original_filename || 'Conteúdo';
    const media = previewFramingMarkup(url, item.media_type, playlist.zone_fit?.main, playlist.zone_positions?.main);
    return `<div class="playlist-carousel-slide ${index === 0 ? 'is-active' : ''}" data-playlist-carousel-slide>${media}</div>`;
  }).join('');
  return `<div class="playlist-card-preview" data-playlist-carousel aria-label="Prévia da playlist ${escapeHtml(playlist.name)}"><div class="playlist-card-carousel-track">${slides}</div><span class="playlist-carousel-counter" data-playlist-carousel-counter>1/${items.length}</span></div>`;
}
function playlistCard(playlist) { const searchText = normalizeSearch([playlist.name, playlist.organization_name].filter(Boolean).join(' ')); const itemCount = Number(playlist.item_count || 0); return `<article class="playlist-card" data-playlist-card data-playlist-search="${escapeHtml(searchText)}"><div class="playlist-card-content">${playlistCardPreview(playlist)}<div class="playlist-card-info"><h3>${escapeHtml(playlist.name)}</h3><p>${itemCount} ${itemCount === 1 ? 'item' : 'itens'}${playlist.duration_seconds ? ` · ${escapeHtml(playlistDuration(playlist.duration_seconds))}` : ''}</p>${playlist.organization_name ? `<small class="playlist-card-owner">${escapeHtml(playlist.organization_name)}</small>` : ''}</div></div><div class="actions playlist-card-actions"><button class="btn btn-secondary icon-btn" data-action="playlist-edit" data-id="${escapeHtml(playlist.id)}" data-org-id="${escapeHtml(playlist.organization_id)}" title="Editar playlist" aria-label="Editar playlist">${icon('edit')}</button><button class="btn btn-ghost icon-btn" data-action="playlist-duplicate" data-id="${escapeHtml(playlist.id)}" data-org-id="${escapeHtml(playlist.organization_id)}" title="Copiar playlist" aria-label="Copiar playlist">${icon('copy')}</button><button class="btn btn-danger icon-btn" data-action="playlist-delete" data-id="${escapeHtml(playlist.id)}" data-org-id="${escapeHtml(playlist.organization_id)}" title="Excluir playlist" aria-label="Excluir playlist">${icon('trash')}</button><button class="btn btn-ghost icon-btn" data-action="playlist-assign-screens" data-id="${escapeHtml(playlist.id)}" data-org-id="${escapeHtml(playlist.organization_id)}" data-name="${escapeHtml(playlist.name)}" title="${escapeHtml(translateText('Associar às telas'))}" aria-label="${escapeHtml(translateText('Associar às telas'))}">${icon('plus')}</button></div></article>`; }
const playlistNameCollator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
function sortPlaylistsByName(playlists) {
  return [...playlists].sort((a, b) => playlistNameCollator.compare(String(a.name || '').trim(), String(b.name || '').trim())
    || String(a.id || '').localeCompare(String(b.id || '')));
}
function playlistViewMode() {
  try { return localStorage.getItem('tecplay-playlist-view') === 'list' ? 'list' : 'cards'; }
  catch (_) { return 'cards'; }
}
function playlistViewIcon(mode) {
  return mode === 'list' ? icon('list') : '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';
}
function playlistViewPicker() {
  const mode = playlistViewMode();
  return `<details class="playlist-view-picker" data-playlist-view-picker><summary aria-label="${escapeHtml(translateText('Visualização'))}" title="${escapeHtml(translateText('Visualização'))}"><span class="playlist-view-icon" data-mode="${mode}">${playlistViewIcon(mode)}</span></summary><div class="playlist-view-menu">${[['cards', 'Cards'], ['list', 'Lista']].map(([value, label]) => `<button type="button" data-playlist-view-option="${value}" aria-pressed="${mode === value}">${playlistViewIcon(value)}<span>${escapeHtml(translateText(label))}</span></button>`).join('')}</div></details>`;
}
document.addEventListener('click', event => {
  const option = event.target.closest('[data-playlist-view-option]');
  const picker = option?.closest('[data-playlist-view-picker]');
  if (picker) {
    const mode = option.dataset.playlistViewOption === 'list' ? 'list' : 'cards';
    try { localStorage.setItem('tecplay-playlist-view', mode); } catch (_) {}
    const panel = document.querySelector('.playlist-list-panel');
    if (panel) panel.dataset.playlistView = mode;
    picker.querySelectorAll('[data-playlist-view-option]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.playlistViewOption === mode)));
    const indicator = picker.querySelector('.playlist-view-icon');
    indicator.dataset.mode = mode;
    indicator.innerHTML = playlistViewIcon(mode);
    picker.open = false;
    picker.querySelector('summary').focus();
  } else {
    document.querySelectorAll('[data-playlist-view-picker][open]').forEach(open => {
      if (!open.contains(event.target)) open.open = false;
    });
  }
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !(event.target instanceof Element)) return;
  const picker = event.target.closest('[data-playlist-view-picker][open]');
  if (picker) { picker.open = false; picker.querySelector('summary').focus(); }
});
function playlistTable(playlists) { if (!playlists.length) return `<div class="empty"><strong>Nenhuma playlist criada ainda.</strong>Crie uma playlist para começar a programar as telas.</div>`; return `<div class="playlist-card-list">${sortPlaylistsByName(playlists).map(playlistCard).join('')}</div>`; }
function applyPlaylistSearch() { const input = document.querySelector('[data-playlist-search]'); if (!input) return; const query = normalizeSearch(input.value); const cards = [...document.querySelectorAll('[data-playlist-card]')]; let visible = 0; cards.forEach((card) => { const matches = !query || card.dataset.playlistSearch.includes(query); card.hidden = !matches; if (matches) visible += 1; }); const counter = document.querySelector('[data-playlist-count]'); if (counter) counter.textContent = `${visible} ${visible === 1 ? 'playlist' : 'playlists'}`; const empty = document.querySelector('[data-playlist-search-empty]'); if (empty) empty.classList.toggle('hidden', visible !== 0 || cards.length === 0); }
function applyPlaylistLibrarySearch(scope = document) { const root = scope.querySelector?.('[data-playlist-editor]') || scope; const input = root.querySelector?.('[data-playlist-library-search]'); const list = root.querySelector?.('.media-library'); if (!input || !list) return; const query = normalizeSearch(input.value); const type = ['IMAGE', 'VIDEO'].includes(state.playlistLibraryTypeFilter) ? state.playlistLibraryTypeFilter : 'ALL'; const sort = ['recent', 'oldest', 'largest', 'smallest'].includes(state.playlistLibrarySort) ? state.playlistLibrarySort : 'recent'; const rows = [...root.querySelectorAll('[data-playlist-library-asset]')]; rows.sort((left, right) => { if (sort === 'largest' || sort === 'smallest') { const sizeDelta = Number(right.dataset.assetSize || 0) - Number(left.dataset.assetSize || 0); return sort === 'largest' ? sizeDelta : -sizeDelta; } const dateDelta = String(right.dataset.assetCreatedAt || '').localeCompare(String(left.dataset.assetCreatedAt || '')); return sort === 'recent' ? dateDelta : -dateDelta; }); rows.forEach((row) => list.appendChild(row)); let visible = 0; rows.forEach((row) => { const assetType = String(row.dataset.assetType || '').toUpperCase(); const matches = (!query || normalizeSearch(row.dataset.playlistLibrarySearch || row.dataset.assetName || '').includes(query)) && (type === 'ALL' || assetType === type); row.hidden = !matches; if (matches) visible += 1; }); root.querySelectorAll('[data-playlist-library-type-filter]').forEach((button) => { const active = button.dataset.playlistLibraryTypeFilter === type; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); }); const sortInput = root.querySelector('[data-playlist-library-sort]'); if (sortInput) sortInput.value = sort; const count = root.querySelector('[data-playlist-library-count]'); if (count) count.textContent = `${visible} ${visible === 1 ? 'mídia' : 'mídias'}`; const empty = root.querySelector('[data-playlist-library-search-empty]'); if (empty) empty.classList.toggle('hidden', visible !== 0 || rows.length === 0); }
function syncPlaylistLibrarySearch(scope = document) { const editor = scope.querySelector?.('[data-playlist-editor]'); const column = editor?.querySelector('.playlist-library-column'); const list = column?.querySelector('.media-library'); const heading = column?.querySelector('.playlist-section-heading'); if (!editor || !column || !list) return; let field = column.querySelector('[data-playlist-library-search-field]'); if (!field) { field = document.createElement('label'); field.className = 'playlist-library-search'; field.dataset.playlistLibrarySearchField = ''; field.innerHTML = '<span>Pesquisar arquivo</span><input type="search" data-playlist-library-search placeholder="Nome do arquivo" aria-label="Pesquisar arquivo">'; (heading || column).appendChild(field); } const input = field.querySelector('[data-playlist-library-search]'); if (input && input.value !== state.playlistLibrarySearch) input.value = state.playlistLibrarySearch; let filters = column.querySelector('[data-playlist-library-filters]'); if (!filters) { filters = document.createElement('div'); filters.className = 'playlist-library-filters'; filters.dataset.playlistLibraryFilters = ''; filters.innerHTML = '<div class="playlist-library-type-filters" role="group" aria-label="Filtrar por tipo"><button type="button" class="playlist-library-type-filter" data-action="playlist-library-type-filter" data-playlist-library-type-filter="ALL" aria-pressed="false">Todos</button><button type="button" class="playlist-library-type-filter" data-action="playlist-library-type-filter" data-playlist-library-type-filter="IMAGE" aria-pressed="false">Imagens</button><button type="button" class="playlist-library-type-filter" data-action="playlist-library-type-filter" data-playlist-library-type-filter="VIDEO" aria-pressed="false">Vídeos</button></div><label class="playlist-library-sort"><span>Ordenar</span><select data-playlist-library-sort aria-label="Ordenar arquivos"><option value="recent">Mais recentes</option><option value="oldest">Mais antigos</option><option value="largest">Maior tamanho</option><option value="smallest">Menor tamanho</option></select></label>'; column.insertBefore(filters, list); } editor.querySelectorAll('[data-playlist-library-asset]').forEach((row) => { const meta = state.playlistLibraryAssetMeta.get(row.dataset.assetId); if (meta) { row.dataset.assetCreatedAt = meta.createdAt; row.dataset.assetSchedule = JSON.stringify(meta.schedule || {}); } row.dataset.playlistLibrarySearch = normalizeSearch(row.dataset.assetName || row.querySelector('strong')?.textContent || ''); const actions = row.querySelector('.media-library-row-actions'); if (actions && !actions.querySelector('[data-action="media-asset-schedule"]')) { const schedule = meta?.schedule || {}; const scheduled = Boolean(schedule.enabled); const button = document.createElement('button'); button.type = 'button'; button.className = `btn btn-ghost icon-btn playlist-schedule-trigger${scheduled ? ' is-scheduled' : ''}`; button.dataset.action = 'media-asset-schedule'; button.dataset.assetId = row.dataset.assetId; button.dataset.orgId = row.dataset.assetOrgId || editor.dataset.orgId || ''; button.dataset.assetSchedule = JSON.stringify(schedule); button.title = scheduled ? 'Editar agendamento' : 'Agendar arquivo'; button.setAttribute('aria-label', scheduled ? 'Editar agendamento do arquivo' : 'Agendar arquivo'); button.innerHTML = icon('schedule'); actions.prepend(button); } }); let empty = column.querySelector('[data-playlist-library-search-empty]'); if (!empty) { empty = document.createElement('div'); empty.className = 'empty playlist-library-search-empty hidden'; empty.dataset.playlistLibrarySearchEmpty = ''; empty.textContent = 'Nenhum arquivo encontrado.'; list.after(empty); } applyPlaylistLibrarySearch(editor); }
function applyPlaylistItemSearch(scope = document) { const root = scope.querySelector?.('[data-playlist-editor]') || scope; const input = root.querySelector?.('[data-playlist-item-search]'); const list = root.querySelector?.('[data-playlist-items]'); if (!input || !list) return; const query = normalizeSearch(input.value); const rows = [...list.children].filter((row) => row.matches('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]')); let visible = 0; rows.forEach((row) => { const matches = !query || normalizeSearch(row.dataset.playlistSearch || row.textContent || '').includes(query); row.hidden = !matches; if (matches) visible += 1; }); const count = root.querySelector('[data-playlist-item-count]'); if (count) count.textContent = query ? `${visible} de ${rows.length} itens` : `${rows.length} ${rows.length === 1 ? 'item' : 'itens'}`; const empty = root.querySelector('[data-playlist-item-search-empty]'); if (empty) empty.classList.toggle('hidden', !query || visible !== 0 || rows.length === 0); }
function syncPlaylistItemSearch(scope = document) { const editor = scope.querySelector?.('[data-playlist-editor]'); const input = editor?.querySelector('[data-playlist-item-search]'); if (!editor || !input) return; if (input.value !== state.playlistItemSearch) input.value = state.playlistItemSearch; applyPlaylistItemSearch(editor); }
function applyGoogleDriveSearch(scope = document) { const root = scope.querySelector?.('[data-google-drive-view], [data-google-drive-context-body]') || scope; const input = root.querySelector?.('[data-google-drive-search]'); const list = root.querySelector?.('.google-drive-source-list'); if (!input || !list) return; const query = normalizeSearch(input.value); const rows = [...list.querySelectorAll('[data-google-drive-source]')]; let visible = 0; rows.forEach((row) => { const text = normalizeSearch(row.dataset.googleDriveSearchText || row.querySelector('.google-drive-source-summary-main strong')?.textContent || ''); const matches = !query || text.includes(query); row.hidden = !matches; if (matches) visible += 1; }); const count = root.querySelector('[data-google-drive-source-count]'); if (count) count.textContent = query ? `${visible} de ${rows.length} pastas` : `${rows.length} pasta${rows.length === 1 ? '' : 's'}`; const empty = root.querySelector('[data-google-drive-search-empty]'); if (empty) empty.classList.toggle('hidden', !query || visible !== 0 || rows.length === 0); }
function isAudioMediaCard(card) { const mime = String(card.dataset.assetMime || '').toLowerCase(); const name = String(card.dataset.assetName || ''); return mime.startsWith('audio/') || /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|wma|aiff?)$/i.test(name); }
function mediaLibraryAssetType(card) {
  const mime = String(card.dataset.assetMime || '').toLowerCase().split(';', 1)[0].trim();
  const name = String(card.dataset.assetName || '').toLowerCase();
  const extension = name.match(/\.([a-z0-9]+)$/)?.[1] || '';
  const videoExtensions = new Set(['mp4', 'm4v', 'mov', 'webm', 'avi', 'mkv', 'mpeg', 'mpg', '3gp', 'ts', 'ogv']);
  const imageExtensions = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif', 'tif', 'tiff', 'heic']);
  const audioExtensions = new Set(['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'wma', 'aiff', 'aif']);
  if (mime.startsWith('video/') || videoExtensions.has(extension)) return 'VIDEO';
  if (mime.startsWith('image/') || imageExtensions.has(extension)) return 'IMAGE';
  if (mime.startsWith('audio/') || audioExtensions.has(extension)) return 'AUDIO';
  const declared = String(card.dataset.assetType || '').toUpperCase();
  return ['IMAGE', 'VIDEO', 'AUDIO'].includes(declared) ? declared : 'FILE';
}
const MEDIA_LIBRARY_FILTERS = [
  { value: 'ALL', label: 'Todos' }, { value: 'IMAGE', label: 'Imagens' }, { value: 'VIDEO', label: 'Vídeos' },
  { value: 'HORIZONTAL', label: 'Horizontal' }, { value: 'VERTICAL', label: 'Vertical' },
];
function matchesMediaFilter(filter, { type, width, height }) {
  if (filter === 'IMAGE' || filter === 'VIDEO') return type === filter;
  if (filter === 'HORIZONTAL') return width > 0 && width >= height;
  if (filter === 'VERTICAL') return height > width;
  return true;
}
// fim dos filtros da biblioteca
function applyMediaLibraryFilters(scope = document) { const panel = scope.querySelector?.('[data-media-library-panel]') || scope; const input = panel.querySelector?.('[data-media-library-search]'); if (!input) return; const query = normalizeSearch(input.value); const type = MEDIA_LIBRARY_FILTERS.some((filter) => filter.value === state.mediaTypeFilter) ? state.mediaTypeFilter : 'ALL'; const cards = [...panel.querySelectorAll('[data-media-library-asset]')]; let visible = 0; cards.forEach((card) => { const matchesType = matchesMediaFilter(type, { type: mediaLibraryAssetType(card), width: Number(card.dataset.assetWidth || 0), height: Number(card.dataset.assetHeight || 0) }); const matches = (!query || normalizeSearch(card.dataset.assetName || '').includes(query)) && matchesType; card.hidden = !matches; if (matches) visible += 1; }); panel.querySelectorAll('[data-media-type-filter]').forEach((button) => { const active = button.dataset.mediaTypeFilter === type; button.classList.toggle('active', active); button.setAttribute('aria-pressed', active ? 'true' : 'false'); }); const count = panel.querySelector('[data-media-library-count]'); if (count) count.textContent = `${visible} ${visible === 1 ? 'mídia' : 'mídias'}`; const empty = panel.querySelector('[data-media-library-filter-empty]'); if (empty) empty.hidden = visible !== 0 || cards.length === 0; }
function syncMediaLibraryFilters(scope = document) { const panel = scope.querySelector?.('[data-media-library-panel]') || scope; const input = panel.querySelector?.('[data-media-library-search]'); if (!input) return; if (input.value !== state.mediaSearch) input.value = state.mediaSearch; applyMediaLibraryFilters(panel); }
const applyMediaLibraryFiltersBeforeVisibleCount = applyMediaLibraryFilters;
applyMediaLibraryFilters = function applyMediaLibraryFiltersWithVisibleCount(scope = document) {
  const panel = scope.querySelector?.('[data-media-library-panel]') || scope;
  applyMediaLibraryFiltersBeforeVisibleCount(panel);
  const count = panel.querySelector('.media-library-panel .panel-header small');
  if (!count) return;
  const visible = [...panel.querySelectorAll('[data-media-library-asset]')].filter((card) => !card.hidden).length;
  count.textContent = `${visible} ${visible === 1 ? 'mídia' : 'mídias'}`;
};
function bindPlaylistCarousels(scope = document) { bindVideoThumbnails(scope); scope.querySelectorAll('[data-playlist-carousel]').forEach((carousel) => { if (carousel.dataset.carouselBound) return; carousel.dataset.carouselBound = '1'; const slides = [...carousel.querySelectorAll('[data-playlist-carousel-slide]')]; const counter = carousel.querySelector('[data-playlist-carousel-counter]'); let active = 0; const show = (index) => { active = (index + slides.length) % slides.length; slides.forEach((slide, slideIndex) => slide.classList.toggle('is-active', slideIndex === active)); if (counter) counter.textContent = `${active + 1}/${slides.length}`; }; show(0); if (slides.length < 2) return; const timer = window.setInterval(() => { if (!document.body.contains(carousel)) return window.clearInterval(timer); show(active + 1); }, 1000); }); }
function playlistTargetOrg() { return state.user.role === 'SUPER_ADMIN' ? state.playlistOrganizationId : state.user.organizationId; }
function syncPlaylistEditorHeaderActions(scope = document) {
  const editor = scope.querySelector('[data-playlist-editor]');
  const header = editor?.previousElementSibling?.classList.contains('view-header') ? editor.previousElementSibling : null;
  const sourceTabs = scope.querySelector('[data-playlist-source-list]')?.closest('nav');
  if (!header || !editor || !sourceTabs) return;
  header.querySelector('.detail-title p')?.remove();
  const back = header.querySelector('[data-action="playlist-back"]');
  let headerActions = header.querySelector('.playlist-editor-header-actions');
  if (!headerActions) {
    headerActions = document.createElement('div');
    headerActions.className = 'playlist-editor-header-actions';
    header.append(headerActions);
  }
  if (back) headerActions.append(back);
  if (sourceTabs.parentElement !== editor && !sourceTabs.contains(editor)) editor.insertBefore(sourceTabs, editor.firstElementChild);

  const nameField = editor.querySelector('.playlist-name-field');
  if (!nameField) return;
  let toolbar = editor.querySelector('.playlist-toolbar-row');
  if (!toolbar) {
    toolbar = document.createElement('div');
    toolbar.className = 'playlist-toolbar-row';
    nameField.insertAdjacentElement('afterend', toolbar);
  } else if (nameField.parentElement !== toolbar && nameField.nextElementSibling !== toolbar) {
    nameField.insertAdjacentElement('afterend', toolbar);
  }
  labelPlaylistToolbar(editor);
}
// Texto curto ao lado dos ícones da barra do editor (o nome completo continua na dica).
function labelPlaylistToolbar(editor) {
  editor.querySelectorAll('.playlist-name-field ~ * button[aria-label], .playlist-toolbar-row button[aria-label], .playlist-name-field button[aria-label]').forEach((button) => {
    const isLayout = button.dataset.moduleKey === 'frame' && ['techplay-module-new', 'techplay-module-edit'].includes(button.dataset.action);
    const label = isLayout ? 'Configurar diagramação' : button.dataset.toolbarSource || button.getAttribute('aria-label') || '';
    const text = label === 'Configurar diagramação' ? 'Diagramação' : label === 'Esvaziar playlist' ? 'Esvaziar' : label.startsWith('Modo de reprodução: ') ? label.slice('Modo de reprodução: '.length) : '';
    if (!text) return;
    button.dataset.toolbarSource = label;
    let span = button.querySelector('.toolbar-label') || button.querySelector(':scope > span');
    if (span) span.classList.add('toolbar-label');
    if (!span) { span = document.createElement('span'); span.className = 'toolbar-label'; button.append(span); }
    const shown = translateText(text);
    if (span.textContent !== shown) span.textContent = shown;
  });
}
const playlistEditorHeaderObserver = new MutationObserver(() => syncPlaylistEditorHeaderActions(document.getElementById('content')));
playlistEditorHeaderObserver.observe(document.getElementById('content'), { childList: true });
function playlistBase(orgId = playlistTargetOrg()) { return state.user.role === 'SUPER_ADMIN' && orgId ? `/api/organizations/${encodeURIComponent(orgId)}` : state.user.role === 'SUPER_ADMIN' ? '/api/admin' : '/api/org'; }
function flightBoardCard(title, description, emptyTitle, modifier = '') { return `<article class="flight-board-card ${modifier}"><div class="flight-board-card-header">${icon('flights')}<div><h3>${title}</h3><p>${description}</p></div></div><div class="empty"><strong>${emptyTitle}</strong>Selecione um aeroporto para acompanhar os voos.</div></article>`; }
function loadProgrammingPlaceholder(section) { const content = { news: { title: 'Notícias', description: 'Configure as notícias que serão exibidas nas telas.', message: 'A área de notícias está pronta para receber sua configuração.' }, weather: { title: 'Previsão do tempo', description: 'Configure a previsão do tempo que será exibida nas telas.', message: 'A área de previsão do tempo está pronta para receber sua configuração.' }, youtube: { title: 'YouTube', description: 'Configure conteúdos do YouTube para as telas.', message: 'A área do YouTube está pronta para receber sua configuração.' }, drive: { title: 'Google Drive', description: 'Configure arquivos do Google Drive para as telas.', message: 'A área do Google Drive está pronta para receber sua configuração.' }, music: { title: 'Música', description: 'Configure conteúdos musicais para as telas.', message: 'A área de música está pronta para receber sua configuração.' }, tiktok: { title: 'TikTok', description: 'Configure conteúdos do TikTok para as telas.', message: 'A área do TikTok está pronta para receber sua configuração.' }, flights: { title: 'Voos', description: 'Configure as chegadas e partidas aéreas das telas.' }, championships: { title: 'Campeonatos', description: 'Configure os campeonatos que serão exibidos nas telas.', message: 'A área de campeonatos está pronta para receber sua configuração.' }, clock: { title: 'Hora certa', description: 'Configure a hora certa que será exibida nas telas.', message: 'A área de hora certa está pronta para receber sua configuração.' } }[section]; if (!content) return loadPlaylists(); if (section === 'flights') return `<div class="view-header"><div><h2>${content.title}</h2><p>${content.description}</p></div></div><section class="panel flight-module-panel"><div class="panel-header"><div><h3>Movimentação aérea</h3><small>Chegadas e partidas aéreas</small></div></div><div class="flight-module-grid">${flightBoardCard('Chegadas', 'Voos previstos para pousar', 'Nenhuma chegada configurada', 'flight-board-card-arrivals')}${flightBoardCard('Partidas', 'Voos previstos para decolar', 'Nenhuma partida configurada', 'flight-board-card-departures')}</div></section>`; return `<div class="view-header"><div><h2>${content.title}</h2><p>${content.description}</p></div></div><section class="panel"><div class="empty"><strong>${content.title}</strong>${content.message}</div></section>`; }
document.addEventListener('click', (event) => {
  if (!event.target.closest('[data-open-new-playlist]')) return;
  const started = Date.now();
  const timer = setInterval(() => {
    const button = document.querySelector('[data-action="playlist-new"]');
    if (button) button.click();
    if (button || Date.now() - started > 5000) clearInterval(timer);
  }, 100);
}, true);
function playlistListMarkup(data, playlistsPath) { const key = playlistListViewKey(playlistsPath); return `<div data-playlist-list-view data-playlist-list-key="${escapeHtml(key)}"><div class="view-header playlist-view-header"><div><h2>Playlists</h2><p>Conteúdo e playlists das telas</p></div><div class="view-actions"><button class="btn btn-primary playlist-editor-header-action" data-action="playlist-new">${icon('plus')}<span>Nova playlist</span></button></div></div><div class="playlist-search-row"><label class="playlist-search-field"><span>Pesquisar playlist</span><input type="search" data-playlist-search value="${escapeHtml(state.playlistSearch)}" placeholder="Nome da playlist" aria-label="Pesquisar playlist"></label>${playlistViewPicker()}</div><section class="panel playlist-list-panel" data-playlist-view="${playlistViewMode()}"><div class="panel-header"><div><h3>Playlists</h3><small data-playlist-count>${data.playlists.length} ${data.playlists.length === 1 ? 'playlist' : 'playlists'}</small></div></div>${playlistTable(data.playlists)}<div class="empty playlist-search-empty hidden" data-playlist-search-empty>Nenhuma playlist encontrada para essa busca.</div></section></div>`; }
async function loadPlaylists() { const scopedOrganizationId = state.user.role === 'SUPER_ADMIN' ? (selectedOperationsCompany()?.id || '') : ''; if (state.user.role === 'SUPER_ADMIN' && !scopedOrganizationId) return companySelectionRequired(); const playlistsPath = state.user.role === 'SUPER_ADMIN' ? `/api/admin/playlists${scopedOrganizationId ? `?organizationId=${encodeURIComponent(scopedOrganizationId)}` : ''}` : '/api/org/playlists'; const data = await requestCached(playlistsPath); preloadPlaylistPreviewImages(data.playlists || []); return playlistListMarkup(data, playlistsPath); }
async function libraryOrganizationContext() {
  if (state.user.role !== 'SUPER_ADMIN') return { orgId: state.user.organizationId, customers: [] };
  const customers = [];
  const selected = selectedOperationsCompany()?.id || '';
  state.playlistOrganizationId = selected;
  return { orgId: selected, customers };
}
function mediaFileFormat(asset) {
  const mime = String(asset.mime_type || '').toLowerCase();
  const extension = String(asset.original_filename || '').split('.').pop();
  return (mime === 'video/mp4' ? 'MP4' : extension || mime.split('/').pop() || asset.media_type || 'Arquivo').toUpperCase();
}
function mediaFileSize(asset) {
  const bytes = Number(asset.size_bytes || 0);
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
function mediaFileResolution(asset) { return asset.width && asset.height ? `${asset.width} × ${asset.height}` : '—'; }
function mediaAssetsNewestFirst(assets, sort = 'recent') {
  const direction = sort === 'oldest' ? 1 : -1;
  return [...(assets || [])].sort((left, right) => {
    const leftTime = Date.parse(left.created_at || '') || 0;
    const rightTime = Date.parse(right.created_at || '') || 0;
    return (leftTime - rightTime) * direction || String(left.id || '').localeCompare(String(right.id || '')) * direction;
  });
}
function sortMediaLibraryCards(scope = document, sort = state.mediaLibrarySort) {
  const grid = scope.querySelector?.('.media-library-grid');
  if (!grid) return;
  const direction = sort === 'oldest' ? 1 : -1;
  [...grid.querySelectorAll('[data-media-library-asset]')].sort((left, right) => {
    const leftTime = Date.parse(left.dataset.assetCreatedAt || '') || 0;
    const rightTime = Date.parse(right.dataset.assetCreatedAt || '') || 0;
    return (leftTime - rightTime) * direction || String(left.dataset.assetId || '').localeCompare(String(right.dataset.assetId || '')) * direction;
  }).forEach((card) => grid.appendChild(card));
}
// Keep folder counts responsive while moves are being saved.
const mediaFolderCounts = new Map();
const mediaAssetFolders = new Map();
let mediaFolderCountRevision = 0;
let pendingMediaFolderMoves = 0;
function rememberMediaFolders(folders, revision) {
  if (pendingMediaFolderMoves || revision !== mediaFolderCountRevision) return;
  for (const folder of folders) mediaFolderCounts.set(String(folder.id), Number(folder.asset_count || 0));
}
function rememberMediaAssets(assets, revision) {
  if (pendingMediaFolderMoves || revision !== mediaFolderCountRevision) return;
  for (const asset of assets) {
    mediaAssetFolders.set(String(asset.id), String(asset.folder_id || ''));
  }
}
function mediaFolderCount(folder) {
  return mediaFolderCounts.get(String(folder.id)) ?? Number(folder.asset_count || 0);
}
function changeMediaFolderCount(id, delta) {
  if (!id || !mediaFolderCounts.has(id)) return;
  const count = Math.max(0, mediaFolderCounts.get(id) + delta);
  mediaFolderCounts.set(id, count);
  const label = count === 1 ? translateText('arquivo') : translateText('arquivos');
  document.querySelectorAll('[data-media-folder-count]').forEach(node => {
    if (node.dataset.mediaFolderCount === id) node.textContent = count + ' ' + label;
  });
}
function mediaFolderEntry(folder, orgId, allOrganizations = false) {
  const active = Boolean(folder.id && folder.id === state.mediaFolderId);
  const folderOrgId = folder.organization_id || (allOrganizations ? '' : orgId);
  const label = String(folder.name || '').trim();
  const displayLabel = translateMediaFolderName(folder);
  const count = mediaFolderCount(folder);
  const owner = allOrganizations && folder.organization_name ? `<small class="media-folder-owner">${escapeHtml(folder.organization_name)}</small>` : '';
  const controls = `<span class="media-folder-card-actions"><button type="button" class="icon-btn folder-action-button" data-action="media-folder-edit" data-folder-id="${escapeHtml(folder.id)}" data-folder-org-id="${escapeHtml(folderOrgId)}" data-folder-name="${escapeHtml(label)}" data-folder-translations="${escapeHtml(folder.name_translations || '')}" title="${escapeHtml(translateText('Editar pasta'))}" aria-label="${escapeHtml(translateText('Editar pasta'))}">${icon('edit')}</button><button type="button" class="icon-btn folder-action-button folder-delete-button" data-action="media-folder-delete" data-folder-id="${escapeHtml(folder.id)}" data-folder-org-id="${escapeHtml(folderOrgId)}" data-folder-name="${escapeHtml(label)}" data-folder-count="${count}" title="${escapeHtml(translateText('Excluir pasta'))}" aria-label="${escapeHtml(translateText('Excluir pasta'))}">${icon('trash')}</button></span>`;
  return `<article class="media-folder-card folder-chip-drop ${active ? 'active' : ''}" data-media-folder-drop data-folder-id="${escapeHtml(folder.id)}" data-folder-org-id="${escapeHtml(folderOrgId)}" data-folder-name="${escapeHtml(label)}" title="${escapeHtml(translateText('Arraste arquivos para uma pasta'))}"><button type="button" class="media-folder-card-open" data-action="media-folder-select" data-folder-id="${escapeHtml(folder.id)}" aria-label="${escapeHtml(`${translateText('Abrir pasta')}: ${displayLabel}`)}">${icon(active ? 'folderOpen' : 'folder')}<span class="media-folder-card-copy"><strong ${mediaFolderDisplayAttribute(folder)}>${escapeHtml(displayLabel)}</strong>${owner}<small data-media-folder-count="${escapeHtml(folder.id)}">${count} ${escapeHtml(count === 1 ? translateText('arquivo') : translateText('arquivos'))}</small></span><span class="media-folder-card-chevron" aria-hidden="true">›</span></button>${controls}</article>`;
}
async function openMediaAssetSchedule(button) {
  const orgId = button.dataset.orgId || playlistTargetOrg();
  if (!orgId || orgId === 'all') throw new Error('Selecione uma empresa para agendar o arquivo.');
  const moduleResource = button.dataset.scheduleKind === 'module-resource';
  const assetId = button.dataset.assetId || button.dataset.resourceId;
  if (!assetId) throw new Error('Não foi possível identificar o conteúdo. Atualize a categoria e tente novamente.');
  const base = mediaOrganizationBase(orgId);
  const terminalPath = state.user?.role === 'SUPER_ADMIN' ? `/api/organizations/${encodeURIComponent(orgId)}/terminals` : '/api/studio/terminals';
  const terminalResult = await request(terminalPath);
  let schedule = {};
  try { schedule = JSON.parse(button.dataset.assetSchedule || '{}'); } catch (_) { schedule = {}; }
  if (!moduleResource && !Object.keys(schedule).length) {
    const library = await request(`${base}/media?includeFolders=1`);
    schedule = (library.assets || []).find((asset) => asset.id === assetId)?.schedule || {};
  }
  const terminals = (terminalResult.terminals || []).filter((terminal) => terminal.status === 'ACTIVE');
  const daySchedules = schedule.daySchedules || {};
  const selectedDays = Array.isArray(schedule.days) ? schedule.days : Object.keys(daySchedules);
  const selectedTerminals = Array.isArray(schedule.terminalIds) ? schedule.terminalIds : [];
  const screenOptions = terminals.map((terminal) => `<label class="playlist-schedule-screen"><input type="checkbox" name="terminalIds" value="${escapeHtml(terminal.id)}" ${selectedTerminals.includes(terminal.id) ? 'checked' : ''}><span><strong>${escapeHtml(terminal.name || 'Tela')}</strong><small>${escapeHtml(terminal.location_label || terminal.license_number || 'Tela cadastrada')}</small></span></label>`).join('');
  const body = `<p class="muted-copy">${moduleResource ? 'Este agendamento pertence a este recurso e será refletido em todas as playlists que o utilizam.' : 'Este agendamento pertence ao arquivo da biblioteca e será refletido em todas as playlists e telas que usam esta mídia.'} Datas, horários e limites podem ficar vazios.</p>
    <div class="playlist-schedule-layout"><fieldset class="playlist-schedule-fieldset playlist-schedule-days-panel"><legend>Dias da semana</legend><p class="muted-copy">Escolha em quais dias o conteúdo pode passar.</p>${scheduleWeekdayPickerMarkup(selectedDays, daySchedules)}</fieldset>
    <fieldset class="playlist-schedule-fieldset playlist-schedule-date-panel"><legend>Período</legend><div class="field"><label for="media-schedule-start-date">Data de início <span class="muted-copy">(opcional)</span></label><input id="media-schedule-start-date" type="date" name="startDate" value="${escapeHtml(schedule.startDate || '')}"></div><div class="field"><label for="media-schedule-end-date">Data de término <span class="muted-copy">(opcional)</span></label><input id="media-schedule-end-date" type="date" name="endDate" value="${escapeHtml(schedule.endDate || '')}"></div></fieldset>
    <fieldset class="playlist-schedule-fieldset playlist-schedule-general-panel"><legend>Horário geral <span class="muted-copy">(opcional; usado nos dias sem faixas próprias)</span></legend><div class="split-grid"><div class="field"><label for="media-schedule-start-time">De</label><input id="media-schedule-start-time" type="time" name="startTime" value="${escapeHtml(schedule.startTime || '')}"></div><div class="field"><label for="media-schedule-end-time">Até</label><input id="media-schedule-end-time" type="time" name="endTime" value="${escapeHtml(schedule.endTime || '')}"></div></div></fieldset>
    <fieldset class="playlist-schedule-fieldset playlist-schedule-limits-panel"><legend>Limites de exibição <span class="muted-copy">(opcionais)</span></legend><div class="split-grid"><div class="field"><label for="media-schedule-hour-limit">Por hora</label><input id="media-schedule-hour-limit" type="number" name="maxPerHour" min="1" max="60" step="1" placeholder="Sem limite" value="${escapeHtml(schedule.maxPerHour ?? '')}"></div><div class="field"><label for="media-schedule-day-limit">Por dia</label><input id="media-schedule-day-limit" type="number" name="maxPerDay" min="1" max="1000" step="1" placeholder="Sem limite" value="${escapeHtml(schedule.maxPerDay ?? '')}"></div><div class="field"><label for="media-schedule-month-limit">Por mês</label><input id="media-schedule-month-limit" type="number" name="maxPerMonth" min="1" max="30000" step="1" placeholder="Sem limite" value="${escapeHtml(schedule.maxPerMonth ?? '')}"></div></div></fieldset></div>
    <fieldset class="playlist-schedule-fieldset"><legend>Telas autorizadas <span class="muted-copy">(opcional; vazio = todas)</span></legend>${terminals.length ? `<div class="playlist-schedule-screen-list">${screenOptions}</div>` : '<div class="empty playlist-schedule-empty">Não há telas ativas cadastradas nesta empresa.</div>'}</fieldset>
    ${schedule.enabled ? '<button type="button" class="btn btn-ghost playlist-schedule-clear" data-media-schedule-clear>Remover agendamento</button>' : ''}`;
  const endpoint = moduleResource
    ? `${base}/techplay/modules/${encodeURIComponent(button.dataset.moduleKey)}/resources/${encodeURIComponent(assetId)}/schedule`
    : `${base}/media/${encodeURIComponent(assetId)}/schedule`;
  openModal(moduleResource ? 'Agendamento do conteúdo' : 'Agendamento do arquivo', body, 'Salvar agendamento', async (form) => {
    const data = Object.fromEntries(form.entries());
    data.days = JSON.parse(form.get('daysJson') || '[]');
    data.daySchedules = parseScheduleJson(form.get('daySchedulesJson'));
    delete data.daysJson;
    delete data.daySchedulesJson;
    data.terminalIds = form.getAll('terminalIds');
    data.maxPerHour = data.maxPerHour === '' ? null : Number(data.maxPerHour);
    data.maxPerDay = data.maxPerDay === '' ? null : Number(data.maxPerDay);
    data.maxPerMonth = data.maxPerMonth === '' ? null : Number(data.maxPerMonth);
    if (data.startDate && data.endDate && data.endDate < data.startDate) throw new Error('A data de término deve ser igual ou posterior à data de início.');
    if (data.startTime && data.endTime && data.endTime <= data.startTime) throw new Error('O horário final deve ser posterior ao horário inicial.');
    if (!data.days.length && !data.startDate && !data.endDate && !data.startTime && !data.endTime && !data.terminalIds.length && !data.maxPerHour && !data.maxPerDay && !data.maxPerMonth) throw new Error('Defina ao menos uma regra, como dia, data ou horário.');
    await request(endpoint, { method: 'PATCH', body: JSON.stringify(data) });
    toast(moduleResource ? 'Agendamento salvo e refletido nas playlists deste conteúdo.' : 'Agendamento do arquivo salvo e refletido nas playlists.');
  }, 'btn-primary', 'media-asset-schedule-modal');
  bindScheduleDayPicker(document.getElementById('activeModal'));
  document.getElementById('activeModal')?.addEventListener('click', async (event) => {
    if (!event.target.closest('[data-media-schedule-clear]')) return;
    try {
      await request(endpoint, { method: 'DELETE' });
      document.getElementById('modalRoot').innerHTML = '';
      await renderView();
      toast(moduleResource ? 'Agendamento removido do conteúdo e das playlists.' : 'Agendamento removido da biblioteca e das playlists.');
    } catch (error) { toast(error.message, true); }
  });
}
function mediaLibraryUsageLabel(asset) {
  const count = Number(asset.playlist_count || asset.playlist_references || 0);
  const label = count === 1 ? translateText('Em 1 playlist') : count > 1 ? count + ' ' + translateText('playlists') : translateText('Sem uso');
  return asset.playlist_names ? label + ' · ' + asset.playlist_names : label;
}
function mediaLibraryCard(asset, base, showOrganization = false, assetIndex = 0) {
  const url = asset.url || `${base}/media/${encodeURIComponent(asset.id)}/file`;
  const thumbnailUrl = asset.thumbnail_url || url;
  const organizationId = asset.organization_id || '';
  const createdAt = asset.created_at || '';
  const scheduled = Boolean(asset.schedule?.enabled);
  const scheduleButton = `<button class="btn btn-ghost icon-btn playlist-schedule-trigger${scheduled ? ' is-scheduled' : ''}" type="button" data-action="media-asset-schedule" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(organizationId)}" data-asset-schedule="${escapeHtml(JSON.stringify(asset.schedule || {}))}" title="${scheduled ? 'Editar agendamento' : 'Agendar arquivo'}" aria-label="${scheduled ? 'Editar agendamento do arquivo' : 'Agendar arquivo'}">${icon('schedule')}</button>`;
  const scheduleStatus = scheduled ? '<small class="badge badge-active media-schedule-status">Agendamento ativo</small>' : '';
  return `<article class="media-library-card" draggable="true" data-media-library-asset data-asset-id="${escapeHtml(asset.id)}" data-asset-org-id="${escapeHtml(organizationId)}" data-asset-type="${escapeHtml(asset.media_type)}" data-asset-name="${escapeHtml(asset.original_filename)}" data-asset-created-at="${escapeHtml(createdAt)}" data-asset-mime="${escapeHtml(asset.mime_type || '')}" data-asset-size="${Number(asset.size_bytes || 0)}" data-asset-width="${Number(asset.width || 0)}" data-asset-height="${Number(asset.height || 0)}" title="Arraste para uma pasta ou playlist"><div class="media-library-card-preview"><label class="media-card-select" title="Selecionar arquivo"><input type="checkbox" data-media-bulk-select value="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(organizationId)}" data-asset-name="${escapeHtml(asset.original_filename)}" data-playlist-references="${Number(asset.playlist_references || 0)}" aria-label="Selecionar ${escapeHtml(asset.original_filename)}"></label>${mediaPreviewButton(url, asset.media_type, asset.original_filename, thumbnailUrl, { eager: assetIndex < 8 })}</div><div class="media-library-card-body"><small class="media-file-meta ops-media-usage" title="${escapeHtml(asset.playlist_names || '')}">${escapeHtml(Number(asset.playlist_count || 0) === 1 ? translateText('Em 1 playlist') : Number(asset.playlist_count || 0) > 1 ? Number(asset.playlist_count) + ' ' + translateText('playlists') : translateText('Sem uso'))}${Number(asset.footer_playlist_count || 0) > 0 ? ' · Rodapé' : ''}</small>${asset.playlist_names ? `<small class="media-file-meta media-usage-names" title="${escapeHtml(asset.playlist_names)}">${escapeHtml(asset.playlist_names)}</small>` : ''}<strong title="${escapeHtml(asset.original_filename)}">${escapeHtml(asset.original_filename)}</strong>${showOrganization && asset.organization_name ? `<small class="media-file-meta"><span class="media-meta-label">Empresa</span> ${escapeHtml(asset.organization_name)}</small>` : ''}<small class="media-file-meta"><span class="media-meta-label">${escapeHtml(mediaFileFormat(asset))}</span> · ${escapeHtml(mediaFileSize(asset))}</small><small class="media-file-meta"><span class="media-meta-label">Resolução</span> ${escapeHtml(mediaFileResolution(asset))}</small>${mediaAspectMarkup(asset)}<small class="media-file-meta media-file-added"><span class="media-meta-label">Adicionado</span> <time datetime="${escapeHtml(createdAt)}">${escapeHtml(createdAt ? date(createdAt) : '—')}</time></small>${scheduleStatus}<div class="media-library-card-actions">${scheduleButton}<button class="btn btn-primary icon-btn media-add-button" type="button" data-action="library-associate" data-association-kind="asset" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(organizationId)}" title="${escapeHtml(translateText('Associar à playlist ou pasta'))}" aria-label="${escapeHtml(translateText('Associar à playlist ou pasta'))}">${icon('plus')}</button><button class="btn btn-ghost icon-btn media-edit-button" type="button" data-action="media-rename" title="Editar arquivo" aria-label="Editar arquivo"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m4 20 4.5-1 9.8-9.8a2.1 2.1 0 0 0-3-3L5.5 16 4 20Z"/></svg></button><button class="btn btn-secondary icon-btn media-duplicate-button" type="button" data-action="media-duplicate" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(organizationId)}" title="Duplicar arquivo" aria-label="Duplicar arquivo">${icon('copy')}</button><button class="btn btn-danger icon-btn media-delete-button" type="button" data-action="media-delete" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(organizationId)}" data-asset-name="${escapeHtml(asset.original_filename)}" data-playlist-references="${Number(asset.playlist_references || 0)}" title="Excluir arquivo da biblioteca" aria-label="Excluir arquivo da biblioteca">${icon('trash')}</button></div></div></article>`;
}
function mediaDeleteConfirmation(name, references) {
  const lang = currentLanguage();
  if (lang === 'en') return `Delete "${name}" from the library?${references ? `\n\nIt is in ${references} playlist${references === 1 ? '' : 's'} and will also be removed from it${references === 1 ? '' : 'them'}.` : ''}`;
  if (lang === 'es') return `¿Eliminar "${name}" de la biblioteca?${references ? `\n\nEstá en ${references} playlist${references === 1 ? '' : 's'} y también se eliminará de ella${references === 1 ? '' : 's'}.` : ''}`;
  return `Excluir "${name}" da biblioteca?${references ? `\n\nEle está em ${references} playlist${references === 1 ? '' : 's'} e também será removido dela${references === 1 ? '' : 's'}.` : ''}`;
}
function openMediaFolderEdit(target) {
  const folderId = target.dataset.folderId;
  const orgId = target.dataset.folderOrgId || playlistTargetOrg();
  if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para editar a pasta.', true); return; }
  const base = mediaOrganizationBase(orgId);
  openModal('Editar pasta', `<div class="field"><label>Nome da pasta</label><input name="name" required maxlength="120" value="${escapeHtml(target.dataset.folderName || '')}"></div>`, 'Salvar pasta', async (form) => { await request(`${base}/media/folders/${encodeURIComponent(folderId)}`, { method: 'PATCH', body: JSON.stringify({ name: form.get('name') }) }); toast('Pasta atualizada.'); await renderView(); });
}
function openMediaAssetRename(target) {
  const card = target.closest('[data-media-library-asset], [data-playlist-library-asset]');
  const assetId = target.dataset.assetId || card?.dataset.assetId;
  const orgId = target.dataset.orgId || card?.dataset.assetOrgId || playlistTargetOrg();
  if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para renomear o arquivo.', true); return; }
  const base = mediaOrganizationBase(orgId);
  openModal('Editar nome do arquivo', `<div class="field"><label>Nome do arquivo</label><input name="name" required maxlength="240" value="${escapeHtml(target.dataset.assetName || card?.dataset.assetName || '')}" autofocus></div>`, 'Salvar nome', async (form) => {
    const name = String(form.get('name') || '').trim();
    const result = await request(`${base}/media/${encodeURIComponent(assetId)}`, { method: 'PATCH', body: JSON.stringify({ name }) });
    const savedName = result.asset?.original_filename || name;
    const row = [...document.querySelectorAll('[data-playlist-library-asset]')].find((candidate) => candidate.dataset.assetId === assetId);
    if (row) {
      row.dataset.assetName = savedName;
      row.dataset.playlistLibrarySearch = normalizeSearch(savedName);
      const label = row.querySelector('.media-library-row-copy strong');
      if (label) label.textContent = label.title = savedName;
      row.querySelectorAll('[data-asset-name]').forEach((button) => { button.dataset.assetName = savedName; });
      row.querySelector('[data-media-name]')?.setAttribute('data-media-name', savedName);
    }
    document.querySelectorAll('[data-playlist-item][data-media-id]').forEach((item) => {
      if (item.dataset.mediaId !== assetId) return;
      const label = item.querySelector('.playlist-item-main strong');
      if (label) label.textContent = label.title = savedName;
      item.querySelectorAll('[data-media-name]').forEach((preview) => preview.dataset.mediaName = savedName);
    });
    if (card) {
      card.dataset.assetName = savedName;
      const title = card.querySelector('.media-library-card-body > strong');
      if (title) title.textContent = title.title = savedName;
      card.querySelectorAll('[data-asset-name]').forEach((button) => { button.dataset.assetName = savedName; });
    }
    document.getElementById('modalRoot').innerHTML = '';
    toast('Nome do arquivo atualizado.');
    return false;
  });
}
async function deleteMediaFolderFromLibrary(target) {
  const folderId = target.dataset.folderId;
  const orgId = target.dataset.folderOrgId || playlistTargetOrg();
  if (state.user.role === 'SUPER_ADMIN' && (!orgId || orgId === 'all')) { toast('Selecione uma empresa para excluir a pasta.', true); return; }
  const assetCount = Number(target.dataset.folderCount || 0);
  const message = `Excluir a pasta "${target.dataset.folderName || 'esta pasta'}"?${assetCount ? `\n\nOs ${assetCount} arquivo${assetCount === 1 ? '' : 's'} serão mantidos e voltarão para Todos os arquivos.` : ''}`;
  if (!confirm(message)) return;
  const base = mediaOrganizationBase(orgId);
  await request(`${base}/media/folders/${encodeURIComponent(folderId)}`, { method: 'DELETE' });
  if (state.mediaFolderId === folderId) state.mediaFolderId = '';
  toast('Pasta excluída.');
  await renderView();
}
const MEDIA_LIBRARY_ACCEPT = '';
async function loadMediaLibrary() {
  const { orgId, customers } = await libraryOrganizationContext();
  if (!orgId) return `<section class="panel"><div class="empty">Nenhuma empresa disponível.</div></section>`;
  const allOrganizations = orgId === 'all'; const base = allOrganizations ? '/api/admin' : playlistBase(orgId); const folderQuery = state.mediaFolderId ? `?folderId=${encodeURIComponent(state.mediaFolderId)}` : '';
  const countRevision = mediaFolderCountRevision;
  const [folderData, mediaData] = await Promise.all([requestCached(allOrganizations ? '/api/admin/media/folders' : `${base}/media/folders`), requestCached(allOrganizations ? `/api/admin/media${folderQuery}` : `${base}/media${folderQuery}`)]);
  const folders = folderData.folders || []; const assets = mediaAssetsNewestFirst(mediaData.assets || [], state.mediaLibrarySort).map((asset) => ({ ...asset, url: asset.url || `${base}/media/${encodeURIComponent(asset.id)}/file` }));
  rememberMediaFolders(folders, countRevision);
  rememberMediaAssets(assets, countRevision);
  const activeFolder = folders.find((folder) => folder.id === state.mediaFolderId) || null;
  if (state.mediaFolderId && !activeFolder) { state.mediaFolderId = ''; return loadMediaLibrary(); }
  const folderById = new Map(folders.map((folder) => [folder.id, folder]));
  const folderPath = [];
  const seenFolderIds = new Set();
  let pathFolder = activeFolder;
  while (pathFolder && !seenFolderIds.has(pathFolder.id)) { folderPath.unshift(pathFolder); seenFolderIds.add(pathFolder.id); pathFolder = folderById.get(pathFolder.parent_id) || null; }
  const visibleFolders = folders.filter((folder) => state.mediaFolderId ? folder.parent_id === state.mediaFolderId : !folder.parent_id);
  void preloadMediaLibraryThumbnails(assets);
  // Visible previews load on demand; do not download the entire library when opening it.
  const organizationPicker = '';
  const uploadButton = `<button class="btn btn-primary media-library-upload-button" type="button" data-action="media-open-upload" title="${allOrganizations ? 'Selecione uma empresa para enviar arquivos.' : 'Enviar arquivos'}" aria-label="Enviar arquivos" ${allOrganizations ? 'disabled' : ''}>${icon('upload')}<span>Enviar arquivos</span></button><input type="file" data-media-library-upload data-org-id="${escapeHtml(orgId)}" accept="${MEDIA_LIBRARY_ACCEPT}" multiple hidden>`;
  const folderCards = visibleFolders.map((folder) => mediaFolderEntry(folder, orgId, allOrganizations)).join('');
  const folderBreadcrumbs = activeFolder ? `<nav class="media-folder-breadcrumbs" aria-label="${escapeHtml(translateText('Caminho da pasta'))}"><button type="button" class="folder-chip media-folder-clear" data-action="media-folder-select" data-folder-id="">${icon('arrowLeft')}<span>${escapeHtml(translateText('Biblioteca'))}</span></button>${folderPath.map((folder, index) => index === folderPath.length - 1 ? `<span class="media-folder-breadcrumb-current" aria-current="page" ${mediaFolderDisplayAttribute(folder)}>${escapeHtml(translateMediaFolderName(folder))}</span>` : `<button type="button" class="media-folder-breadcrumb-link" data-action="media-folder-select" data-folder-id="${escapeHtml(folder.id)}" ${mediaFolderDisplayAttribute(folder)}>${escapeHtml(translateMediaFolderName(folder))}</button>`).join('<span class="media-folder-breadcrumb-separator" aria-hidden="true">/</span>')}</nav>` : '';
  const folderBar = activeFolder ? `${folderBreadcrumbs}<div class="media-folder-open-view" data-media-folder-drop data-folder-id="${escapeHtml(activeFolder.id)}" data-folder-org-id="${escapeHtml(activeFolder.organization_id || orgId)}"><span class="media-folder-open-icon">${icon('folderOpen')}</span><div><strong ${mediaFolderDisplayAttribute(activeFolder)}>${escapeHtml(translateMediaFolderName(activeFolder))}</strong><small>${escapeHtml(translateText('Arquivos e subpastas desta pasta'))}</small></div><span class="media-folder-open-count" data-media-folder-count="${escapeHtml(activeFolder.id)}">${mediaFolderCount(activeFolder)} ${escapeHtml(translateText(mediaFolderCount(activeFolder) === 1 ? 'arquivo' : 'arquivos'))}</span></div>` : '';
  const folderGrid = folderCards ? `<div class="media-folder-grid" aria-label="${escapeHtml(translateText('Pastas da biblioteca'))}">${folderCards}</div>` : '';
  const assetsMarkup = assets.length ? `<div class="media-library-grid media-view-${state.mediaViewMode}">${assets.map((asset, assetIndex) => mediaLibraryCard(asset, base, allOrganizations, assetIndex)).join('')}</div>` : (visibleFolders.length ? '' : `<div class="empty media-folder-empty" ${activeFolder ? 'data-media-folder-drop data-folder-id="' + escapeHtml(activeFolder.id) + '" data-folder-org-id="' + escapeHtml(activeFolder.organization_id || orgId) + '"' : ''}>${escapeHtml(translateText(activeFolder ? 'Esta pasta está vazia. Arraste arquivos para cá.' : (folders.length ? 'Esta biblioteca ainda não tem arquivos fora das pastas.' : 'Envie imagens e vídeos ou arraste os arquivos para esta área.')))}</div>`);
  const viewModeButtons = [['large', 'Ícones grandes'], ['small', 'Ícones pequenos'], ['list', 'Lista']].map(([mode, label]) => `<button class="media-view-mode ${state.mediaViewMode === mode ? 'active' : ''}" data-action="media-view-mode" data-mode="${mode}">${label}</button>`).join('');
  return `<section class="panel media-library-panel" data-media-library-dropzone><div class="panel-header"><div><h3>${escapeHtml(translateText('Biblioteca de mídias'))}</h3><small>${countLabel(assets.length, 'arquivo', 'arquivos')}${!state.mediaFolderId && visibleFolders.length ? ` · ${visibleFolders.length} ${escapeHtml(translateText(visibleFolders.length === 1 ? 'pasta' : 'pastas'))}` : ''}</small></div><div class="media-library-panel-tools">${organizationPicker}${uploadButton}<button class="btn btn-secondary media-new-folder-button" data-action="media-create-folder" title="Nova pasta" aria-label="Nova pasta">${icon('folder')}<span>${escapeHtml(translateText('Nova pasta'))}</span></button><button class="btn btn-ghost media-clear-files-button" data-action="media-clear-files" data-org-id="${escapeHtml(orgId)}" title="Esvaziar arquivos" aria-label="Esvaziar arquivos">${icon('trash')}<span>Esvaziar</span></button></div></div>${folderBar}${folderGrid}<div class="media-library-toolbar"><span class="muted-copy">${escapeHtml(translateText('Arraste qualquer arquivo para esta biblioteca ou para uma pasta.'))}</span><div class="media-view-modes" role="group" aria-label="${escapeHtml(translateText('Modo de visualização'))}">${viewModeButtons}</div></div>${assetsMarkup}</section>`;
}
const driveImagePreloadCache = new Map();
function preloadDriveImage(url, priority = 'low') {
  const rawUrl = String(url || '');
  const normalizedUrl = rawUrl.includes('tab=') ? rawUrl : tabUrl(rawUrl);
  if (!normalizedUrl || typeof Image === 'undefined') return Promise.resolve(false);
  const cached = driveImagePreloadCache.get(normalizedUrl);
  if (cached) return cached;
  const image = new Image();
  image.decoding = 'async';
  try { image.fetchPriority = priority; } catch (_) {}
  const promise = new Promise((resolve) => {
    image.addEventListener('load', () => resolve(true), { once: true });
    image.addEventListener('error', () => { driveImagePreloadCache.delete(normalizedUrl); resolve(false); }, { once: true });
  });
  driveImagePreloadCache.set(normalizedUrl, promise);
  image.src = normalizedUrl;
  return promise;
}
function preloadTecRedesDriveThumbnails(sources) {
  let index = 0;
  (sources || []).forEach((source) => (source.files || []).forEach((file) => {
    if (file.media_type !== 'IMAGE') return;
    void preloadDriveImage(file.thumbnail_url || file.url, index++ < (sources || []).length ? 'high' : 'low');
  }));
}
function preloadPlaylistLibraryThumbnails(assets) {
  let imageIndex = 0;
  (assets || []).forEach((asset) => {
    if (asset.media_type !== 'IMAGE') return;
    const url = asset.thumbnail_url || asset.url;
    if (!url) return;
    if (imageIndex++ < 16) void preloadDriveImage(url, 'high');
  });
}
function preloadMediaLibraryThumbnails(assets) {
  const entries = [];
  const critical = [];
  (assets || []).forEach((asset) => {
    if (asset.media_type !== 'IMAGE') return;
    const thumbnailUrl = asset.thumbnail_url || asset.url;
    if (!thumbnailUrl || entries.length >= 64) return;
    entries.push({ thumbnailUrl, fullUrl: asset.url || thumbnailUrl });
  });
  const criticalCount = Math.min(8, entries.length);
  if (!criticalCount) return Promise.resolve([]);
  let cursor = 0;
  let criticalCompleted = 0;
  let resolveCritical;
  const criticalReady = new Promise((resolve) => { resolveCritical = resolve; });
  const worker = async () => {
    while (cursor < entries.length) {
      const index = cursor++;
      const entry = entries[index];
      let loaded = await preloadDriveImage(entry.thumbnailUrl, index < criticalCount ? 'high' : 'low');
      if (!loaded && entry.fullUrl && entry.fullUrl !== entry.thumbnailUrl) loaded = await preloadDriveImage(entry.fullUrl, 'low');
      if (index < criticalCount) {
        critical[index] = loaded;
        criticalCompleted += 1;
        if (criticalCompleted === criticalCount) resolveCritical(critical);
      }
    }
  };
  const workerCount = Math.min(3, entries.length);
  void Promise.all(Array.from({ length: workerCount }, () => worker())).catch(() => {});
  return criticalReady;
}
function preloadPlaylistPreviewImages(playlists) {
  (playlists || []).forEach((playlist) => {
    (playlist.preview_items || []).forEach((item) => {
      if (item.media_type !== 'IMAGE') return;
      const url = playlistAssetPreviewUrl(playlist, item);
      if (url) void preloadDriveImage(url, 'low');
    });
  });
}
function mediaPreviewButton(url, mediaType, name, thumbnailUrl = url, options = {}) {
  url = tabUrl(url);
  thumbnailUrl = tabUrl(thumbnailUrl);
  if (mediaType === 'FILE') return '<a class="media-preview-trigger media-generic-file" href="' + escapeHtml(url) + '" target="_blank" rel="noopener" title="Abrir arquivo"><span class="media-thumb"><span class="media-thumb-file-icon">' + icon('reports') + '</span></span></a>';
  if (mediaType === 'AUDIO') return `<button class="media-preview-trigger" type="button" title="Ouvir áudio" data-action="playlist-preview-asset" data-media-url="${escapeHtml(url)}" data-media-type="AUDIO" data-media-name="${escapeHtml(name)}"><span class="media-thumb media-audio-thumb">${icon('music')}</span></button>`;
  const image = mediaType === 'IMAGE';
  const preview = image
    ? `<img draggable="false" src="${escapeHtml(thumbnailUrl)}" alt="${escapeHtml(name)}" loading="${options.eager ? 'eager' : 'lazy'}"${options.eager ? ' fetchpriority="high"' : ''} decoding="async" data-media-thumbnail-image data-media-full-url="${escapeHtml(url)}">`
    : `<video class="media-thumb-video" muted preload="metadata" playsinline data-video-thumbnail aria-label="Miniatura de ${escapeHtml(name)}" src="${escapeHtml(url)}"></video><span class="media-thumb-play">${icon('play')}</span>`;
  return `<button class="media-preview-trigger${options.drive ? ' drive-preview-trigger' : ''}" type="button" title="${image ? 'Ampliar imagem' : 'Pré-visualizar vídeo'}" data-action="playlist-preview-asset" data-media-url="${escapeHtml(url)}" data-media-thumbnail="${image ? escapeHtml(thumbnailUrl) : ''}" data-media-type="${escapeHtml(mediaType)}" data-media-name="${escapeHtml(name)}"${options.drive ? ' data-drive-preview-target' : ''}><span class="media-thumb${image ? '' : ' media-thumb-video-wrap'}">${preview}</span></button>`;
}
function bindImageThumbnails(scope = document) {
  scope.querySelectorAll('[data-media-thumbnail-image]').forEach((image) => {
    if (image.dataset.thumbnailBound) return;
    image.dataset.thumbnailBound = '1';
    image.addEventListener('error', () => {
      if (!image.dataset.thumbnailFullRetried && image.dataset.mediaFullUrl) {
        image.dataset.thumbnailFullRetried = '1';
        image.src = tabUrl(image.dataset.mediaFullUrl);
        return;
      }
      if (!image.dataset.thumbnailRetried) {
        image.dataset.thumbnailRetried = '1';
        window.setTimeout(() => {
          if (!document.body.contains(image)) return;
          const separator = image.src.includes('?') ? '&' : '?';
          image.src = `${image.src}${separator}retry=1`;
        }, 350);
        return;
      }
      const fallback = document.createElement('span');
      fallback.className = 'media-thumb-fallback';
      fallback.textContent = 'Prévia indisponível';
      image.replaceWith(fallback);
    });
  });
}
function bindVideoThumbnails(scope = document) {
  scope.querySelectorAll('[data-video-thumbnail]').forEach((video) => {
    if (video.dataset.thumbnailState) return;
    video.dataset.thumbnailState = 'loading';
    video.preload = 'none';
    const isNearlyBlackFrame = (canvas) => {
      try {
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return false;
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let totalLuminance = 0, visiblePixels = 0, sampledPixels = 0;
        const step = Math.max(4, Math.floor(Math.max(canvas.width, canvas.height) / 120));
        for (let y = 0; y < canvas.height; y += step) {
          for (let x = 0; x < canvas.width; x += step) {
            const offset = (y * canvas.width + x) * 4;
            const luminance = pixels[offset] * .2126 + pixels[offset + 1] * .7152 + pixels[offset + 2] * .0722;
            sampledPixels += 1;
            totalLuminance += luminance;
            if (luminance > 30) visiblePixels += 1;
          }
        }
        if (!sampledPixels) return false;
        return totalLuminance / sampledPixels < 24 && visiblePixels / sampledPixels < .12;
      } catch (_) { return false; }
    };
    const fallbackTime = () => {
      const duration = Number(video.duration);
      if (!Number.isFinite(duration) || duration <= .2) return 1;
      return Math.min(Math.max(duration * .15, .5), 2, Math.max(.1, duration - .05));
    };
    const seekTo = (time, onSeeked) => {
      if (video.dataset.thumbnailState !== 'loading') return;
      let settled = false;
      const captureOnce = () => {
        if (settled) return;
        settled = true;
        onSeeked();
      };
      video.addEventListener('seeked', captureOnce, { once: true });
      try {
        video.currentTime = Math.max(0, Number(time) || 0);
        window.requestAnimationFrame(() => {
          if (video.readyState >= 2 && Math.abs(video.currentTime - Number(time || 0)) < .05) captureOnce();
        });
      } catch (_) { captureOnce(); }
    };
    const capture = () => {
      if (video.dataset.thumbnailState !== 'loading' || !document.body.contains(video)) return;
      if (!video.videoWidth || !video.videoHeight) {
        const attempts = Number(video.dataset.thumbnailCaptureAttempts || 0) + 1;
        video.dataset.thumbnailCaptureAttempts = String(attempts);
        if (attempts < 25) window.setTimeout(capture, 80);
        return;
      }
      try {
        const maxWidth = 320;
        const scale = Math.min(1, maxWidth / video.videoWidth);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        if (!video.dataset.thumbnailFallbackAttempted && isNearlyBlackFrame(canvas)) {
          video.dataset.thumbnailFallbackAttempted = '1';
          seekTo(fallbackTime(), capture);
          return;
        }
        const image = document.createElement('img');
        image.className = 'media-thumb-video-image' + (video.classList.contains('preview-framed-foreground') ? ' preview-framed-foreground' : '');
        if (video.classList.contains('preview-framed-foreground')) image.style.cssText = video.style.cssText;
        image.alt = video.getAttribute('aria-label') || 'Miniatura do vídeo';
        image.src = canvas.toDataURL('image/jpeg', .82);
        video.replaceWith(image);
        video.dataset.thumbnailState = 'ready';
      } catch (_) { video.dataset.thumbnailState = 'fallback'; }
    };
    const seekToFirstFrame = () => {
      if (video.dataset.thumbnailState !== 'loading') return;
      try { video.currentTime = 0; } catch (_) {}
      seekTo(0, capture);
    };
    if (video.readyState >= 2) seekToFirstFrame();
    else video.addEventListener('loadeddata', seekToFirstFrame, { once: true });
    video.addEventListener('error', () => { video.dataset.thumbnailState = 'fallback'; }, { once: true });
    const loadThumbnail = () => {
      if (video.dataset.thumbnailState !== 'loading' || !document.body.contains(video)) return;
      video.preload = 'metadata';
      video.load();
    };
    window.setTimeout(loadThumbnail, 0);
  });
  bindImageThumbnails(scope);
}
const playlistThumbnailObserver = new MutationObserver((records) => {
  for (const record of records) {
    for (const node of record.addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE || !node.isConnected) continue;
      if (node.matches('[data-video-thumbnail],[data-media-thumbnail-image]')) bindVideoThumbnails(node.parentElement);
      else if (node.querySelector('[data-video-thumbnail],[data-media-thumbnail-image]')) bindVideoThumbnails(node);
    }
  }
});
playlistThumbnailObserver.observe(document.getElementById('content'), { childList: true, subtree: true });
function playlistDrivePlaylistEntries(playlist) {
  const items = playlist.items || [];
  const sources = playlist.google_drive_sources || [];
  const sourceMap = new Map(sources.map((source) => [String(source.source_id), source]));
  const groups = new Map();
  const regular = [];
  items.forEach((item, index) => {
    const sourceId = item.source_type === 'GOOGLE_DRIVE' && item.remote_source_id ? String(item.remote_source_id) : '';
    if (!sourceId || !sourceMap.has(sourceId)) return regular.push({ kind: 'media', item, order: Number(item.sort_order ?? index) });
    if (!groups.has(sourceId)) groups.set(sourceId, { kind: 'folder', source: sourceMap.get(sourceId), files: [], order: Number(item.sort_order ?? index) });
    groups.get(sourceId).files.push(item);
  });
  sources.forEach((source) => {
    const sourceId = String(source.source_id);
    if (!groups.has(sourceId)) groups.set(sourceId, { kind: 'folder', source, files: [], order: Number.MAX_SAFE_INTEGER });
  });
  return [...regular, ...groups.values()].sort((a, b) => a.order - b.order);
}
playlistDrivePlaylistEntries = function playlistDrivePlaylistEntriesPreservingBlocks(playlist) {
  const items = playlist.items || [];
  const sources = playlist.google_drive_sources || [];
  const instances = playlist.google_drive_instances || [];
  const sourceMap = new Map(sources.map((source) => [String(source.source_id), source]));
  const instanceMap = new Map(instances.map((instance) => [String(instance.id), instance]));
  const entries = [];
  const folders = new Map();
  const seenInstances = new Set();
  items.forEach((item, index) => {
    const instanceId = item.drive_folder_instance_id ? String(item.drive_folder_instance_id) : '';
    const instance = instanceId ? instanceMap.get(instanceId) : null;
    const sourceId = instance?.source_id ? String(instance.source_id) : item.source_type === 'GOOGLE_DRIVE' && item.remote_source_id ? String(item.remote_source_id) : '';
    const source = instance || sourceMap.get(sourceId);
    if (!sourceId || !source) {
      entries.push({ kind: 'media', item, order: Number(item.sort_order ?? index), firstIndex: index });
      return;
    }
    const blockKey = instanceId ? `instance:${instanceId}` : `legacy:${sourceId}`;
    let folder = folders.get(blockKey);
    if (!folder) {
      folder = { kind: 'folder', blockKey, instanceId, sourceId, source, isGrouping: sourceId.startsWith('LOCAL_GROUPING:'), files: [], order: Number(item.sort_order ?? index), firstIndex: index };
      folders.set(blockKey, folder);
      entries.push(folder);
    }
    folder.order = Math.min(folder.order, Number(item.sort_order ?? index));
    if (instanceId) seenInstances.add(instanceId);
    folder.files.push(item);
  });
  instances.forEach((instance) => {
    const instanceId = String(instance.id);
    if (!seenInstances.has(instanceId)) {
      const sourceId = String(instance.source_id);
      entries.push({ kind: 'folder', blockKey: `instance:${instanceId}`, instanceId, sourceId, source: instance, isGrouping: sourceId.startsWith('LOCAL_GROUPING:'), files: [], order: Number(instance.sort_order ?? Number.MAX_SAFE_INTEGER), firstIndex: items.length + instances.indexOf(instance) });
    }
  });
  const seenSources = new Set(entries.filter((entry) => entry.kind === 'folder').map((entry) => entry.sourceId));
  sources.forEach((source) => {
    const sourceId = String(source.source_id);
    if (!seenSources.has(sourceId) && !instances.some((instance) => String(instance.source_id) === sourceId)) entries.push({ kind: 'folder', blockKey: `legacy:${sourceId}`, instanceId: '', sourceId, source, files: [], order: Number.MAX_SAFE_INTEGER, firstIndex: items.length + sources.indexOf(source) });
  });
  return entries.sort((a, b) => a.order - b.order || a.firstIndex - b.firstIndex);
};
function playlistFolderBlockNodes(folder) {
  if (!folder?.matches?.('[data-playlist-folder-item]')) return [];
  const instanceId = String(folder.dataset.instanceId || folder.dataset.playlistFolderInstanceId || '');
  if (!instanceId) return [folder];
  const editor = folder.closest('[data-playlist-editor]') || folder.parentElement;
  const relatedItems = [...(editor?.querySelectorAll('[data-playlist-hidden-drive-item][data-playlist-folder-instance-id]') || [])]
    .filter((item) => item.dataset.playlistFolderInstanceId === instanceId);
  return [folder, ...relatedItems];
}
function playlistHiddenDriveItemMarkup(item, sourceId = '', instanceId = '') {
  const duration = item.duration_seconds === null || item.duration_seconds === undefined ? (item.media_type === 'IMAGE' ? 10 : -1) : Number(item.duration_seconds);
  const url = item.url || `/api/org/media/${encodeURIComponent(item.media_asset_id)}/file`;
  const folderInstanceId = item.drive_folder_instance_id || instanceId || '';
  return `<div class="playlist-hidden-drive-item" hidden data-playlist-item data-playlist-hidden-drive-item data-playlist-source-id="${escapeHtml(sourceId)}" data-playlist-folder-instance-id="${escapeHtml(folderInstanceId)}" data-media-id="${escapeHtml(item.media_asset_id)}" data-media-type="${escapeHtml(item.media_type)}" data-media-name="${escapeHtml(item.original_filename || item.name || 'Arquivo')}" data-media-url="${escapeHtml(url)}" data-media-mime="${escapeHtml(item.mime_type || '')}" data-media-size="${Number(item.size_bytes || 0)}" data-media-width="${Number(item.width || 0)}" data-media-height="${Number(item.height || 0)}" data-media-muted="${item.muted ? '1' : '0'}" data-playlist-sort-order="${Number(item.sort_order || 0)}"><input type="number" value="${escapeHtml(duration)}" data-playlist-duration></div>`;
}
function playlistFolderMarkup(entry, index, total) {
  const source = entry.source || {};
  const instanceId = entry.instanceId || source.id || '';
  const isGrouping = Boolean(entry.isGrouping || String(source.source_id || entry.sourceId || '').startsWith('LOCAL_GROUPING:'));
  const name = source.source_name || source.name || (isGrouping ? 'Agrupamento' : 'Pasta do Google Drive');
  const itemsPerTurn = Number(source.items_per_turn || (source.playback_mode === 'ONE_PER_TURN' ? 1 : 0));
  const mode = itemsPerTurn > 0 ? `${itemsPerTurn} arquivo${itemsPerTurn === 1 ? '' : 's'} por rodada` : 'Todos os arquivos em sequência';
  const muted = Number(source.muted) === 1;
  const groupingId = isGrouping ? String(source.source_id || entry.sourceId || '').replace(/^LOCAL_GROUPING:/, '') : '';
  const groupingObj = isGrouping ? (state.playlistGroupings || []).find((g) => g.id === groupingId) : null;
  const count = isGrouping ? Math.max(entry.files.length, Number(groupingObj?.asset_count || 0)) : entry.files.length;
  const countLabel = isGrouping ? `${count} conteúdo${count === 1 ? '' : 's'}` : `${count} arquivo${count === 1 ? '' : 's'}`;
  const durationSeconds = Number(source.duration_seconds || 0);
  const estimatedSeconds = entry.files.reduce((sum, item) => sum + (Number(item.duration_seconds) > 0 ? Number(item.duration_seconds) : Number(item.natural_duration) > 0 ? Number(item.natural_duration) : item.media_type === 'IMAGE' ? 10 : 0), 0);
  const totalDuration = durationSeconds > 0 ? durationSeconds * count : estimatedSeconds;
  const durationLabel = totalDuration ? ` · ${Math.floor(totalDuration / 60)}m ${Math.round(totalDuration % 60)}s` : '';
  const editLabel = isGrouping ? 'Editar agrupamento' : 'Editar pasta da playlist';
  const removeLabel = isGrouping ? 'Remover agrupamento' : 'Remover pasta da playlist';
  return `<div class="playlist-folder-item${isGrouping ? ' playlist-grouping-item' : ''}" draggable="true" data-playlist-folder-item data-playlist-is-grouping="${isGrouping ? '1' : '0'}" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}" data-playlist-folder-instance-id="${escapeHtml(instanceId)}" data-playlist-source-name="${escapeHtml(name)}" data-playlist-playback-mode="${escapeHtml(source.playback_mode || 'ALL')}" data-playlist-items-per-turn="${itemsPerTurn}" data-playlist-muted="${muted ? '1' : '0'}" data-playlist-folder-duration="${durationSeconds}"><span class="drag-handle" title="Pasta da playlist">⋮⋮</span><span class="playlist-order">${index + 1}</span><span class="playlist-folder-icon">${icon(isGrouping ? 'folderTree' : 'folder')}</span><span class="playlist-item-main"><strong>${escapeHtml(name)}</strong><small class="playlist-item-meta">${countLabel} · ${escapeHtml(mode)}${durationLabel}${muted ? ' · Sem áudio' : ''}</small></span><span class="playlist-item-actions"><button class="btn btn-ghost icon-btn" type="button" title="${editLabel}" aria-label="${editLabel}" data-action="playlist-edit-folder" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" type="button" title="${removeLabel}" aria-label="${removeLabel}" data-action="playlist-remove-folder" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}">${icon('trash')}</button></span></div>`;
}
function playlistEditorMarkup(playlist, assets, orgId) {
  const items = playlist.items || [];
  const frameResource = playlist.frame || (playlist.module_resources || []).find((resource) => resource.module_key === 'frame' && resource.status === 'ACTIVE') || null;
  currentPlaylistFrameResource = frameResource;
  currentPlaylistFrameZones = Array.isArray(frameResource?.config?.zones) ? frameResource.config.zones : [];
  const entries = playlistDrivePlaylistEntries(playlist);
  const moduleResources = (playlist.module_resources || []).filter((resource) => resource.module_key !== 'frame');
  const totalEntries = entries.length + moduleResources.length;
  const playbackMode = playlist.playback_mode === 'RANDOM' ? 'RANDOM' : 'LOOP';
  const playbackLabel = playbackMode === 'RANDOM' ? 'Aleatório' : 'Loop';
  const showProgressBar = Number(playlist.show_progress_bar) === 1;
  const progressBarTitle = showProgressBar ? 'Ocultar barra de carregamento nos itens' : 'Exibir barra de carregamento nos itens';
  const moduleRows = moduleResources.map((resource) => `<div class="playlist-module-item" draggable="true" data-playlist-module-resource data-playlist-module-item-id="${escapeHtml(resource.id)}" data-zone-id="${escapeHtml(resource.zone_id || 'main')}" data-playlist-search="${escapeHtml(normalizeSearch([resource.name, techPlayModuleTypeLabel(techPlayModuleUi(resource.module_key), resource.resource_type), 'Conteúdo associado'].join(' ')))}" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.resource_id)}"><span class="drag-handle" aria-label="Arraste para reordenar">⋮⋮</span><span class="playlist-order"></span><span class="playlist-module-item-icon">${icon(techPlayModuleUi(resource.module_key)?.icon || 'folder')}</span><span class="playlist-item-main"><strong>${escapeHtml(resource.name)}</strong><small class="playlist-item-meta">${escapeHtml(techPlayModuleTypeLabel(techPlayModuleUi(resource.module_key), resource.resource_type))} · Conteúdo associado</small></span><span class="playlist-duration"><input type="number" min="1" max="86400" step="1" value="${escapeHtml(String(Number(resource.duration_seconds || 15)))}" data-playlist-module-duration data-playlist-module-item-id="${escapeHtml(resource.id)}" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.resource_id)}" aria-label="Duração em segundos"><span>s</span></span><div class="playlist-item-actions"><button class="btn btn-ghost icon-btn playlist-schedule-trigger${resource.schedule?.enabled ? ' is-scheduled' : ''}" type="button" title="${resource.schedule?.enabled ? 'Editar agendamento' : 'Agendar conteúdo'}" aria-label="${resource.schedule?.enabled ? 'Editar agendamento' : 'Agendar conteúdo'}" data-action="media-asset-schedule" data-schedule-kind="module-resource" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.resource_id)}" data-org-id="${escapeHtml(resource.organization_id || orgId)}" data-asset-schedule="${escapeHtml(JSON.stringify(resource.schedule || {}))}">${icon('schedule')}</button><button class="btn btn-secondary icon-btn" type="button" title="Editar conteúdo" aria-label="Editar conteúdo" data-action="techplay-module-edit" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.resource_id)}">${icon('edit')}</button><button class="btn btn-secondary icon-btn" type="button" title="Duplicar conteúdo na playlist" aria-label="Duplicar conteúdo na playlist" data-action="techplay-module-copy" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.resource_id)}" data-playlist-module-item-id="${escapeHtml(resource.id)}">${icon('copy')}</button><button class="btn btn-danger icon-btn" type="button" title="Remover conteúdo da playlist" aria-label="Remover conteúdo da playlist" data-action="techplay-module-detach" data-module-key="${escapeHtml(resource.module_key)}" data-resource-id="${escapeHtml(resource.resource_id)}">${icon('trash')}</button></div></div>`);
  const legacyModuleOrder = moduleResources.length && moduleResources.every((resource) => Number(resource.sort_order || 0) < 1000) && entries.every((entry) => Number(entry.order || 0) < 1000);
  const orderedRows = [
    ...entries.map((entry, index) => ({ kind: 'entry', entry, index, order: Number(entry.order ?? index), tie: index })),
    ...moduleResources.map((resource, index) => ({ kind: 'module', resource, index, order: legacyModuleOrder ? Number.MAX_SAFE_INTEGER - moduleResources.length + index : Number(resource.sort_order || 0), tie: entries.length + index }))
  ].sort((left, right) => left.order - right.order || left.tie - right.tie);
  const entryRows = orderedRows.map((row, index) => row.kind === 'module'
    ? moduleRows[row.index]
    : row.entry.kind === 'folder'
      ? `${playlistFolderMarkup(row.entry, index, totalEntries)}${row.entry.files.map((item) => playlistHiddenDriveItemMarkup(item, row.entry.source?.source_id || row.entry.sourceId || '', row.entry.instanceId || '')).join('')}`
      : playlistItemMarkup(row.entry.item, index, totalEntries)).join('');
  const hiddenDriveItems = '';
  const frameVertical = frameResource && (frameResource.config?.orientation === 'portrait' || frameResource.config?.aspectRatio === '9:16' || frameResource.config?.layoutKey === 'portrait-footer');
  const framePreview = frameResource ? `<div class="playlist-frame-panel is-configured" data-playlist-frame-panel><div class="playlist-frame-preview${frameVertical ? ' is-portrait' : ''}" aria-label="Prévia de ${escapeHtml(frameResource.config?.layoutLabel || frameResource.name)}">${currentPlaylistFrameZones.map((zone) => `<span class="playlist-frame-preview-zone" style="left:${Number(zone.x) || 0}%;top:${Number(zone.y) || 0}%;width:${Number(zone.width) || 0}%;height:${Number(zone.height) || 0}%">${escapeHtml(zone.label)}</span>`).join('')}</div><div class="playlist-frame-copy"><strong>${escapeHtml(frameResource.name)} · ${escapeHtml(frameResource.config?.layoutLabel || 'Diagramação')}</strong><small>${frameVertical ? 'Orientação vertical · 9:16. ' : ''}Escolha a região de reprodução em cada mídia. Esta diagramação pode ser reutilizada em outras playlists.</small></div><div class="playlist-frame-actions"><button class="btn btn-secondary" type="button" data-action="techplay-module-edit" data-module-key="frame" data-resource-id="${escapeHtml(frameResource.resource_id)}">${icon('edit')}<span>Alterar</span></button><button class="btn btn-ghost icon-btn" type="button" title="Desvincular diagramação da playlist" aria-label="Desvincular diagramação da playlist" data-action="techplay-module-detach" data-module-key="frame" data-resource-id="${escapeHtml(frameResource.resource_id)}">${icon('close')}</button></div></div>` : `<div class="playlist-frame-panel" data-playlist-frame-panel><div class="playlist-frame-empty"><span>${icon('layout')}</span><div><strong>Diagramação da playlist</strong><small>Escolha uma divisão de tela. Depois, indique em qual região cada mídia será exibida.</small></div></div><button class="btn btn-secondary" type="button" data-action="techplay-module-new" data-module-key="frame" data-resource-type="layout">${icon('layout')}<span>Configurar diagramação</span></button></div>`;
  return `<div class="view-header"><div class="detail-title"><button class="btn btn-ghost back-link" data-action="playlist-back">← Voltar</button><h2>${escapeHtml(playlist.name)}</h2></div><span class="playlist-save-status playlist-autosave-note is-saved" data-playlist-save-status role="status" aria-live="polite"><i class="playlist-save-dot" aria-hidden="true"></i><span>Salvo</span></span></div><section class="panel playlist-editor" data-playlist-editor data-playlist-version="${Number(playlist.version)}" data-playlist-id="${escapeHtml(playlist.id)}" data-org-id="${escapeHtml(orgId)}" data-playlist-description="${escapeHtml(playlist.description || '')}" data-playlist-mode="${playbackMode}" data-playlist-progress-bar="${showProgressBar ? '1' : '0'}"><div class="playlist-layout"><aside class="playlist-library-column"><div class="playlist-section-heading"><div><h3>Biblioteca</h3><small>Arquivos disponíveis para esta empresa</small></div><label class="btn btn-ghost playlist-upload-button">${icon('plus')}<span>Enviar arquivos</span><input type="file" data-playlist-upload multiple accept="image/*,video/*,audio/*" hidden></label></div><div class="media-library" data-playlist-library-scroll>${assets.length ? assets.map((asset, assetIndex) => `<div class="media-library-row" draggable="true" data-playlist-library-asset data-asset-id="${escapeHtml(asset.id)}" data-asset-org-id="${escapeHtml(asset.organization_id || orgId)}" data-asset-type="${escapeHtml(asset.media_type)}" data-asset-name="${escapeHtml(asset.original_filename)}" data-asset-url="${escapeHtml(asset.url)}" data-asset-mime="${escapeHtml(asset.mime_type || '')}" data-asset-size="${Number(asset.size_bytes || 0)}" data-asset-width="${Number(asset.width || 0)}" data-asset-height="${Number(asset.height || 0)}">${mediaPreviewButton(asset.url, asset.media_type, asset.original_filename, asset.thumbnail_url || asset.url, { eager: assetIndex < 8 })}<span class="media-library-row-copy"><strong title="${escapeHtml(asset.original_filename)}">${escapeHtml(asset.original_filename)}</strong><small>${escapeHtml([asset.media_type, mediaFileFormat(asset), mediaFileSize(asset), mediaFileResolution(asset)].join(' | '))}</small><small class="media-row-usage">${escapeHtml(mediaLibraryUsageLabel(asset))}</small></span><div class="media-library-row-actions"><button class="btn btn-primary icon-btn media-library-row-add" type="button" data-action="playlist-quick-add" data-asset-id="${escapeHtml(asset.id)}" data-asset-type="${escapeHtml(asset.media_type)}" title="Adicionar à playlist" aria-label="Adicionar à playlist">${icon('plus')}</button><button class="btn btn-ghost icon-btn media-library-row-edit" type="button" data-action="media-rename" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(asset.organization_id || orgId)}" data-asset-name="${escapeHtml(asset.original_filename)}" title="Editar nome do arquivo" aria-label="Editar nome do arquivo">${icon('edit')}</button><button class="btn btn-secondary icon-btn media-library-row-duplicate" type="button" data-action="media-duplicate" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(asset.organization_id || orgId)}" title="Duplicar arquivo" aria-label="Duplicar arquivo">${icon('copy')}</button><button class="btn btn-danger icon-btn media-library-row-delete" type="button" data-action="media-delete" data-asset-id="${escapeHtml(asset.id)}" data-org-id="${escapeHtml(asset.organization_id || orgId)}" data-asset-name="${escapeHtml(asset.original_filename)}" data-playlist-references="${Number(asset.playlist_references || 0)}" title="Excluir arquivo da biblioteca" aria-label="Excluir arquivo da biblioteca">${icon('trash')}</button></div></div>`).join('') : '<div class="empty">Nenhuma mídia enviada ainda.</div>'}</div></aside><div class="playlist-canvas-column" data-playlist-dropzone><label class="playlist-item-search-field"><span>Pesquisar item da playlist</span><input type="search" data-playlist-item-search value="${escapeHtml(state.playlistItemSearch)}" placeholder="Nome do arquivo ou pasta" aria-label="Pesquisar item da playlist"></label>${framePreview}<section class="playlist-items-panel"><div class="playlist-section-heading playlist-items-heading"><div class="playlist-items-heading-title"><h3 id="playlist-items-title">Itens da playlist</h3><small data-playlist-item-count>${totalEntries} ${totalEntries === 1 ? 'item' : 'itens'}</small></div><button class="btn btn-ghost playlist-mode-toggle" type="button" data-action="playlist-toggle-mode" data-mode="${playbackMode}" aria-pressed="${playbackMode === 'RANDOM'}" title="Modo de reprodução: ${playbackLabel}">${icon(playbackMode === 'RANDOM' ? 'shuffle' : 'loop')}<span>${playbackLabel}</span></button><button class="btn btn-ghost playlist-progress-toggle${showProgressBar ? ' is-active' : ''}" type="button" data-action="playlist-toggle-progress-bar" data-enabled="${showProgressBar ? '1' : '0'}" aria-pressed="${showProgressBar}" title="${progressBarTitle}">${playlistProgressToggleContents(showProgressBar)}</button></div><div class="field playlist-name-field"><label for="playlist-name">Nome da playlist</label><input id="playlist-name" data-playlist-field="name" value="${escapeHtml(playlist.name)}"></div><div class="playlist-items playlist-dropzone" data-playlist-items data-playlist-dropzone aria-label="Itens da playlist">${entryRows}${hiddenDriveItems}${moduleRows}${totalEntries ? '' : '<div class="playlist-items-empty" aria-hidden="true"></div>'}</div><div class="empty playlist-item-search-empty hidden" data-playlist-item-search-empty>Nenhum item encontrado para essa busca.</div></section></div></div></section>`;
}
const playlistEditorMarkupWithoutHeaderBack = playlistEditorMarkup;
playlistEditorMarkup = function playlistEditorMarkupWithBackInSourceBar(playlist, assets, orgId) {
  return playlistEditorMarkupWithoutHeaderBack(playlist, assets, orgId)
    .replace('<button class="btn btn-ghost back-link" data-action="playlist-back">← Voltar</button>', '')
    .replace('</span></span></div><section class="panel playlist-editor"', '</span></span><button class="btn btn-primary playlist-header-save" type="button" data-action="playlist-save">' + icon('check') + '<span>' + escapeHtml(translateText('Salvar playlist')) + '</span></button></div></div><section class="panel playlist-editor"')
    .replace('<span class="playlist-save-status playlist-autosave-note is-saved"', '<div class="playlist-header-save-controls"><span class="playlist-save-status playlist-autosave-note is-saved"');
};

function playlistItemMarkup(item, index, total = Number.POSITIVE_INFINITY) { const image = item.media_type === 'IMAGE'; const url = item.url || `/api/org/media/${encodeURIComponent(item.media_asset_id)}/file`; const name = item.original_filename || item.name || 'Mídia'; const requestedDuration = item.duration_seconds; const duration = requestedDuration === null || requestedDuration === undefined || requestedDuration === '' ? (image ? 10 : -1) : Number(requestedDuration); const metadata = [item.media_type || 'Arquivo', mediaFileFormat(item), mediaFileSize(item), mediaFileResolution(item)].join(' | '); const durationControl = image ? `<input type="number" min="1" step="1" value="${escapeHtml(duration)}" data-playlist-duration aria-label="Duração da imagem em segundos">` : `<input type="number" min="-1" step="1" value="${escapeHtml(duration)}" data-playlist-duration aria-label="Duração do vídeo em segundos (-1 = duração natural)" title="-1 = duração natural; informe os segundos para limitar o vídeo">`; return `<div class="playlist-item" draggable="true" data-playlist-item data-media-id="${escapeHtml(item.media_asset_id)}" data-media-type="${escapeHtml(item.media_type)}" data-playlist-sort-order="${Number(item.sort_order || index)}" data-media-source-type="${escapeHtml(item.shared_origin_id ? 'PLATFORM_SHARED' : (item.source_type || ''))}"><span class="drag-handle" title="Arrastar">⋮⋮</span><span class="playlist-order">${index + 1}</span>${mediaPreviewButton(url, item.media_type, name)}<span class="playlist-item-main"><strong>${escapeHtml(name)}</strong><small class="playlist-item-meta" title="${escapeHtml(metadata)}">${escapeHtml(metadata)}</small></span><span class="playlist-duration${image ? '' : ' playlist-duration-video'}">${durationControl}<span>s</span></span><div class="playlist-item-actions"><button class="btn btn-ghost icon-btn" type="button" title="Editar arquivo" aria-label="Editar arquivo" data-action="playlist-edit-item">${icon('edit')}</button><button class="btn btn-ghost icon-btn" type="button" title="Copiar arquivo" aria-label="Copiar arquivo" data-action="playlist-copy-item">${icon('copy')}</button><button class="btn btn-danger icon-btn" type="button" title="Excluir da playlist" aria-label="Excluir da playlist" data-action="playlist-remove-item">${icon('trash')}</button></div></div>`; }
function insertPlaylistAssetsAt(assets, targetItem = null, insertBefore = false, targetList = null) {
  const editor = document.querySelector('[data-playlist-editor]');
  const list = targetList || targetItem?.closest('[data-playlist-items]') || editor?.querySelector('[data-playlist-items]');
  if (!editor || !list || !assets?.length) return 0;
  list.querySelector('.playlist-region-empty')?.remove();
  list.querySelector('.playlist-items-empty')?.remove();
  const zoneId = list.dataset.zoneId || list.closest('[data-playlist-region]')?.dataset.zoneId || 'main';
  const fragment = document.createDocumentFragment();
  assets.forEach((asset) => {
    const normalized = { ...asset, id: '', duration_seconds: asset.media_type === 'IMAGE' ? 10 : -1, media_asset_id: asset.media_asset_id || asset.id, url: asset.url || `${playlistBase(editor.dataset.orgId)}/media/${encodeURIComponent(asset.media_asset_id || asset.id)}/file` };
    if (!normalized.media_asset_id || !normalized.media_type) return;
    const row = document.createElement('div');
    row.innerHTML = playlistItemMarkup(normalized, 0).trim();
    if (row.firstElementChild) {
      row.firstElementChild.dataset.zoneId = zoneId;
      fragment.appendChild(row.firstElementChild);
    }
  });
  const count = fragment.childNodes.length;
  if (!count) return 0;
  if (targetItem?.parentElement === list) list.insertBefore(fragment, insertBefore ? targetItem : targetItem.nextSibling);
  else list.appendChild(fragment);
  renumberPlaylistItems();
  return count;
}
function appendPlaylistAsset(asset) { const editor = document.querySelector('[data-playlist-items]'); insertPlaylistAssetsAt([asset], editor?.querySelector('[data-playlist-item]') || null, true); }
function previewPlaylistMedia(url, mediaType, name, thumbnailUrl = '', options = {}) {
  if (mediaType === 'AUDIO') { infoModal(name, `<div class="media-preview-dialog media-preview-audio"><span>${icon('music')}</span><audio controls autoplay preload="metadata" src="${escapeHtml(url)}"></audio></div>`); return; }
  if (mediaType === 'VIDEO') {
    infoModal(name, `<div class="media-preview-dialog"><video class="media-preview-video" controls preload="metadata" src="${escapeHtml(url)}"></video></div>`);
    return;
  }
  const previewUrl = thumbnailUrl || url;
  infoModal(name, `<div class="media-preview-dialog"><img class="media-preview-image" src="${escapeHtml(previewUrl)}" alt="${escapeHtml(name)}" loading="eager" fetchpriority="high" decoding="async"></div>`);
  const modal = document.querySelector('#activeModal .media-preview-image');
  if (options.zoomable && modal) {
    const shell = modal.closest('.modal');
    let zoom = 1;
    shell?.classList.add('is-zoomable');
    modal.classList.add('media-preview-zoomable');
    const applyZoom = () => {
      modal.style.width = zoom === 1 ? '' : `${zoom * 100}%`;
      modal.style.maxHeight = zoom === 1 ? '' : 'none';
      modal.style.cursor = zoom === 1 ? 'zoom-in' : 'grab';
    };
    modal.addEventListener('wheel', (event) => {
      event.preventDefault();
      zoom = Math.max(1, Math.min(4, zoom + (event.deltaY < 0 ? 0.2 : -0.2)));
      applyZoom();
    }, { passive: false });
    modal.addEventListener('dblclick', () => { zoom = 1; applyZoom(); });
    applyZoom();
  }
  if (!modal || previewUrl === url) return;
  void preloadDriveImage(url, 'high').then((loaded) => {
    if (loaded && document.body.contains(modal)) modal.src = url;
  });
}
playlistFolderMarkup = function playlistFolderMarkupWithMode(entry, index, total) {
  const source = entry.source || {};
  const instanceId = entry.instanceId || source.id || '';
  const isGrouping = Boolean(entry.isGrouping || String(source.source_id || entry.sourceId || '').startsWith('LOCAL_GROUPING:'));
  const name = source.source_name || source.name || (isGrouping ? 'Agrupamento' : 'Pasta do Google Drive');
  const itemsPerTurn = Number(source.items_per_turn || (source.playback_mode === 'ONE_PER_TURN' ? 1 : 0));
  const mode = itemsPerTurn > 0 ? `${itemsPerTurn} arquivo${itemsPerTurn === 1 ? '' : 's'} por rodada` : 'Todos os arquivos em sequência';
  const muted = Number(source.muted) === 1;
  const groupingId = isGrouping ? String(source.source_id || entry.sourceId || '').replace(/^LOCAL_GROUPING:/, '') : '';
  const groupingObj = isGrouping ? (state.playlistGroupings || []).find((g) => g.id === groupingId) : null;
  const count = isGrouping ? Math.max(entry.files.length, Number(groupingObj?.asset_count || 0)) : entry.files.length;
  const countLabel = isGrouping ? `${count} conteúdo${count === 1 ? '' : 's'}` : `${count} arquivo${count === 1 ? '' : 's'}`;
  const durationSeconds = Number(source.duration_seconds || 0);
  const estimatedSeconds = entry.files.reduce((sum, item) => sum + (Number(item.duration_seconds) > 0 ? Number(item.duration_seconds) : Number(item.natural_duration) > 0 ? Number(item.natural_duration) : item.media_type === 'IMAGE' ? 10 : 0), 0);
  const totalDuration = durationSeconds > 0 ? durationSeconds * count : estimatedSeconds;
  const durationLabel = totalDuration ? ` · ${Math.floor(totalDuration / 60)}m ${Math.round(totalDuration % 60)}s` : '';
  const editLabel = isGrouping ? 'Editar agrupamento' : 'Editar pasta da playlist';
  const removeLabel = isGrouping ? 'Remover agrupamento' : 'Remover pasta da playlist';
  return `<div class="playlist-folder-item${isGrouping ? ' playlist-grouping-item' : ''}" draggable="true" data-playlist-folder-item data-playlist-is-grouping="${isGrouping ? '1' : '0'}" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}" data-playlist-folder-instance-id="${escapeHtml(instanceId)}" data-playlist-source-name="${escapeHtml(name)}" data-playlist-playback-mode="${escapeHtml(source.playback_mode || 'ALL')}" data-playlist-items-per-turn="${itemsPerTurn}" data-playlist-muted="${muted ? '1' : '0'}" data-playlist-folder-duration="${durationSeconds}"><span class="drag-handle" title="Pasta da playlist">⋮⋮</span><span class="playlist-order">${index + 1}</span><span class="playlist-folder-icon">${icon(isGrouping ? 'folderTree' : 'folder')}</span><span class="playlist-item-main"><strong>${escapeHtml(name)}</strong><small class="playlist-item-meta">${countLabel} · ${escapeHtml(mode)}${durationLabel}${muted ? ' · Sem áudio' : ''}</small></span><span class="playlist-item-actions"><button class="btn btn-ghost icon-btn" type="button" title="${editLabel}" aria-label="${editLabel}" data-action="playlist-edit-folder" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" type="button" title="${removeLabel}" aria-label="${removeLabel}" data-action="playlist-remove-folder" data-source-id="${escapeHtml(source.source_id || '')}" data-instance-id="${escapeHtml(instanceId)}">${icon('trash')}</button></span></div>`;
};
const playlistFolderMarkupWithoutSchedule = playlistFolderMarkup;
playlistFolderMarkup = function playlistFolderMarkupWithSchedule(entry, index, total) {
  const html = playlistFolderMarkupWithoutSchedule(entry, index, total);
  const source = entry.source || {};
  const instanceId = entry.instanceId || source.id || '';
  const scheduled = Boolean(source.schedule?.enabled);
  const button = `<button class="btn btn-ghost icon-btn playlist-schedule-trigger${scheduled ? ' is-scheduled' : ''}" type="button" title="${scheduled ? 'Editar agendamento' : 'Agendar agrupamento'}" aria-label="${scheduled ? 'Editar agendamento do agrupamento' : 'Agendar agrupamento'}" data-action="playlist-item-schedule" data-schedule-kind="folder" data-item-id="${escapeHtml(instanceId)}">${icon('schedule')}</button>`;
  return html.replace('<span class="playlist-item-actions">', `<span class="playlist-item-actions">${button}`);
};
function playlistVideoLengthLabel(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return '';
  const total = Math.max(1, Math.round(value));
  const hours = Math.floor(total / 3600), minutes = Math.floor(total % 3600 / 60), remainder = total % 60;
  return [hours ? `${hours} h` : '', minutes ? `${minutes} min` : '', remainder ? `${remainder} s` : ''].filter(Boolean).join(' ');
}
playlistItemMarkup = function playlistItemMarkupWithEdit(item, index, total = Number.POSITIVE_INFINITY) { const image = item.media_type === 'IMAGE'; const url = item.url || `/api/org/media/${encodeURIComponent(item.media_asset_id)}/file`; const name = item.original_filename || item.name || 'Mídia'; const requestedDuration = item.duration_seconds; const duration = requestedDuration === null || requestedDuration === undefined || requestedDuration === '' ? (image ? 10 : -1) : Number(requestedDuration); const isNaturalVideo = !image && Number(duration) === -1; const videoLength = image ? '' : playlistVideoLengthLabel(item.natural_duration); const metadata = [item.media_type || 'Arquivo', mediaFileFormat(item), mediaFileSize(item), mediaFileResolution(item), videoLength].filter(Boolean).join(' | '); const durationControl = image ? `<input type="number" min="1" step="1" value="${escapeHtml(duration)}" data-playlist-duration aria-label="Duração da imagem em segundos">` : `<input type="number" min="-1" step="1" value="${escapeHtml(duration)}" placeholder="—" data-playlist-duration aria-label="Duração do vídeo em segundos (-1 = duração natural)" title="-1 = duração natural; informe os segundos para limitar o vídeo">`; const videoDurationSuffix = image ? '' : `<button type="button" class="playlist-duration-reset" data-action="playlist-duration-natural" title="Usar duração natural" aria-label="Usar duração natural">×</button>`; return `<div class="playlist-item" draggable="true" data-playlist-item data-media-id="${escapeHtml(item.media_asset_id)}" data-media-type="${escapeHtml(item.media_type)}" data-playlist-sort-order="${Number(item.sort_order || index)}" data-media-source-type="${escapeHtml(item.shared_origin_id ? 'PLATFORM_SHARED' : (item.source_type || ''))}"><span class="drag-handle" title="Arrastar">⋮⋮</span><span class="playlist-order">${index + 1}</span>${mediaPreviewButton(url, item.media_type, name)}<span class="playlist-item-main"><strong>${escapeHtml(name)}</strong><small class="playlist-item-meta" title="${escapeHtml(metadata)}">${escapeHtml(metadata)}</small></span><span class="playlist-duration${image ? '' : ' playlist-duration-video'}${isNaturalVideo ? ' is-natural' : ''}">${durationControl}<span>s</span>${videoDurationSuffix}</span><div class="playlist-item-actions"><button class="btn btn-ghost icon-btn" type="button" title="Editar arquivo" aria-label="Editar arquivo" data-action="playlist-edit-item">${icon('edit')}</button><button class="btn btn-ghost icon-btn" type="button" title="Copiar arquivo" aria-label="Copiar arquivo" data-action="playlist-copy-item">${icon('copy')}</button><button class="btn btn-danger icon-btn" type="button" title="Excluir da playlist" aria-label="Excluir da playlist" data-action="playlist-remove-item">${icon('trash')}</button></div></div>`; };
function playlistItemEditForm(row) { const editor = document.querySelector('[data-playlist-editor]'); const name = row.querySelector('.playlist-item-main strong')?.textContent?.trim() || 'Mídia'; const metadata = row.querySelector('.playlist-item-meta')?.textContent?.trim() || 'Arquivo'; const duration = row.querySelector('[data-playlist-duration]')?.value || ''; const remote = row.dataset.mediaSourceType === 'GOOGLE_DRIVE'; const isVideo = row.dataset.mediaType === 'VIDEO'; const muted = row.dataset.mediaMuted === '1'; const playlistDefaultProgress = editor?.dataset.playlistProgressBar === '1'; const progressChecked = row.dataset.showProgressBar === '1' ? true : row.dataset.showProgressBar === '0' ? false : playlistDefaultProgress; const muteField = isVideo && typeof uiToggleRow === 'function' ? uiToggleRow({ name: 'muted', checked: muted, label: translateText('Sem áudio'), description: translateText('Reproduz este vídeo sem som nesta playlist.') }) : ''; const progressField = typeof uiToggleRow === 'function' ? uiToggleRow({ name: 'showProgressBar', checked: progressChecked, label: translateText('Barra de carregamento'), description: translateText('Exibe uma barra fina de progresso na base deste item na TV.') }) : ''; return `<div class="media-edit-layout"><div class="media-edit-preview">${row.querySelector('.media-preview-trigger')?.outerHTML || ''}</div><div class="media-edit-summary"><strong>${escapeHtml(metadata.split(' | ')[0] || 'Arquivo')}</strong><span>${escapeHtml(metadata)}</span></div></div><div class="field"><label>Nome do arquivo</label><input name="name" value="${escapeHtml(name)}" maxlength="240" required></div><div class="field"><label>Tempo na playlist (segundos)</label><input name="durationSeconds" type="number" min="${row.dataset.mediaType === 'IMAGE' ? '1' : '-1'}" step="1" value="${escapeHtml(duration)}" required><small class="muted-copy">Use -1 em vídeos para manter a duração natural.</small></div>${muteField}${progressField}<div class="field"><label>Substituir arquivo</label><input name="replacementFile" type="file" accept="${MEDIA_LIBRARY_ACCEPT}" ${remote ? 'disabled' : ''}>${remote ? '<small class="muted-copy">Este arquivo veio do Google Drive e é atualizado pela sincronização da pasta.</small>' : '<small class="muted-copy">O novo arquivo mantém o mesmo lugar na playlist.</small>'}</div>`; }
async function requestMultipart(path, form) { clearPreloadedRequestCache(); const response = await fetch(path, { method: 'PUT', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }); const body = await response.json().catch(() => ({})); if (!response.ok || body.success === false) { const error = new Error(body.message || CLIENT_ERROR_MESSAGE); error.status = response.status; error.code = body.code; throw error; } return body; }
function openPlaylistItemEditor(target) { const row = target.closest('[data-playlist-item]'); if (!row) return; const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const assetId = row.dataset.mediaId; openModal('Editar arquivo', playlistItemEditForm(row), 'Salvar alterações', async (form) => { const base = playlistBase(editor.dataset.orgId); const name = String(form.get('name') || '').trim(); await request(`${base}/media/${encodeURIComponent(assetId)}`, { method: 'PATCH', body: JSON.stringify({ name }) }); const replacement = form.get('replacementFile'); if (replacement instanceof File && replacement.size) { const replacementForm = new FormData(); replacementForm.append('file', replacement); await requestMultipart(`${base}/media/${encodeURIComponent(assetId)}/file`, replacementForm); } const duration = form.get('durationSeconds'); const input = row.querySelector('[data-playlist-duration]'); if (input && input.value !== duration) { input.value = duration; markPlaylistDraftChanged(); } if (row.dataset.mediaType === 'VIDEO') { const nextMuted = form.get('muted') === 'on' ? '1' : '0'; if ((row.dataset.mediaMuted || '0') !== nextMuted) { row.dataset.mediaMuted = nextMuted; markPlaylistDraftChanged(); } } const nextProgress = form.get('showProgressBar') === 'on' ? '1' : '0'; const prevEffectiveProgress = row.dataset.showProgressBar === '1' ? '1' : row.dataset.showProgressBar === '0' ? '0' : (editor.dataset.playlistProgressBar === '1' ? '1' : '0'); if (prevEffectiveProgress !== nextProgress) { row.dataset.showProgressBar = nextProgress; markPlaylistDraftChanged(); } toast('Arquivo atualizado.'); }, 'btn-primary', 'media-edit-modal ui-modal-md'); }
function openPlaylistFolderEditor(target) {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  const folder = target.closest('[data-playlist-folder-item]');
  if (folder?.dataset.playlistIsGrouping === '1') {
    const instanceId = folder.dataset.instanceId;
    const files = [...editor.querySelectorAll('[data-playlist-hidden-drive-item]')].filter((row) => row.dataset.playlistFolderInstanceId === instanceId);
    const groupingId = String(folder.dataset.sourceId || '').replace(/^LOCAL_GROUPING:/, '');
    const grouping = (state.playlistGroupings || []).find((item) => item.id === groupingId);
    const libraryAssets = (state.playlistGroupingAssets || []).filter((asset) => ['IMAGE', 'VIDEO'].includes(asset.media_type));
    const assetsById = new Map(libraryAssets.map((asset) => [asset.id, asset]));
    const choices = Array.from({ length: 101 }, (_, index) => index);
    const currentItemsPerTurn = Number(folder.dataset.playlistItemsPerTurn || 0);
    const currentMuted = folder.dataset.playlistMuted === '1';
    const currentDuration = Number(folder.dataset.playlistFolderDuration || 0);
    const renderSelectedAsset = (asset) => `<article class="playlist-grouping-selected-card" data-grouping-selected-asset="${escapeHtml(asset.id)}" draggable="true"><span class="playlist-grouping-picker-thumb">${mediaPreviewButton(asset.url || '', asset.media_type, asset.original_filename || 'Mídia', asset.url || '')}</span><span><strong title="${escapeHtml(asset.original_filename || 'Mídia')}">${escapeHtml(asset.original_filename || 'Mídia')}</strong><small>${escapeHtml([asset.media_type, mediaFileFormat(asset), mediaFileSize(asset)].filter(Boolean).join(' · '))}</small></span><button class="btn btn-ghost icon-btn" type="button" data-grouping-remove-asset="${escapeHtml(asset.id)}" title="Remover do agrupamento" aria-label="Remover ${escapeHtml(asset.original_filename || 'mídia')}">${icon('trash')}</button></article>`;
    const renderPickerAsset = (asset) => `<article class="playlist-grouping-picker-card" data-grouping-picker-asset="${escapeHtml(asset.id)}" draggable="true"><span class="playlist-grouping-picker-thumb">${mediaPreviewButton(asset.url || '', asset.media_type, asset.original_filename || 'Mídia', asset.url || '')}</span><span><strong title="${escapeHtml(asset.original_filename || 'Mídia')}">${escapeHtml(asset.original_filename || 'Mídia')}</strong><small>${escapeHtml([asset.media_type, mediaFileFormat(asset), mediaFileSize(asset)].filter(Boolean).join(' · '))}</small></span><button class="btn btn-secondary btn-sm" type="button" data-grouping-add-asset="${escapeHtml(asset.id)}">Adicionar</button></article>`;
    const currentAssets = files.map((row) => assetsById.get(row.dataset.mediaId)).filter(Boolean);
    const selectedMarkup = currentAssets.map(renderSelectedAsset).join('') || '<div class="empty playlist-grouping-selected-empty">Arraste imagens ou vídeos para esta área ou use “Selecionar arquivos”.</div>';
    const pickerMarkup = libraryAssets.map(renderPickerAsset).join('') || '<div class="empty">A biblioteca ainda não tem imagens ou vídeos.</div>';
    const body = `<div class="playlist-folder-edit-intro"><p class="muted-copy">Edite o nome, escolha as mídias e configure como esta pasta participa do loop. As regras de áudio e duração são herdadas pelas mídias do agrupamento.</p></div><div class="field playlist-grouping-name-field"><label for="playlist-grouping-playlist-name">Nome do agrupamento</label><input id="playlist-grouping-playlist-name" name="groupingName" maxlength="140" value="${escapeHtml(grouping?.name || folder.dataset.playlistSourceName || 'Agrupamento')}" required></div><div class="playlist-folder-edit-layout playlist-grouping-playlist-edit-layout"><section class="playlist-folder-files-panel"><div class="playlist-folder-panel-heading"><div><h4>Mídias agrupadas</h4><small data-grouping-selected-count>${currentAssets.length} arquivo${currentAssets.length === 1 ? '' : 's'}</small></div><button class="btn btn-secondary" type="button" data-grouping-toggle-picker>${icon('folder')} Selecionar arquivos</button></div><div class="playlist-grouping-selected-list" data-grouping-selected-list>${selectedMarkup}</div><section class="playlist-grouping-picker" data-grouping-picker hidden><div class="playlist-grouping-picker-heading"><div><strong>Biblioteca de imagens e vídeos</strong><small>Arraste para o agrupamento ou clique em Adicionar.</small></div><input type="search" data-grouping-picker-search placeholder="Buscar arquivo" aria-label="Buscar imagem ou vídeo"></div></section><div class="playlist-grouping-picker-list" data-grouping-picker-list hidden>${pickerMarkup}</div></section><section class="playlist-folder-settings-panel"><div class="playlist-folder-panel-heading"><div><h4>Regras do bloco</h4><small>Aplicadas a todo o conteúdo da pasta</small></div><span class="badge">${icon('folderTree')} Agrupamento</span></div><div class="field"><label for="playlist-folder-items-per-turn">Mídias por rodada</label><select id="playlist-folder-items-per-turn" name="itemsPerTurn">${choices.map((value) => `<option value="${value}" ${value === currentItemsPerTurn ? 'selected' : ''}>${value === 0 ? 'Sequência completa a cada loop' : `${value} mídia${value === 1 ? '' : 's'} por rodada`}</option>`).join('')}</select><small class="muted-copy">Com 0, reproduz toda a pasta em sequência. Com 1 ou mais, mostra essa quantidade por loop da playlist.</small></div><div class="field"><label for="playlist-folder-duration">Duração padrão por mídia (segundos)</label><input id="playlist-folder-duration" name="durationSeconds" type="number" min="0" max="86400" value="${currentDuration}" step="1"><small class="muted-copy">0 mantém a duração de cada mídia. Imagens sem tempo definido usam 10 segundos.</small></div><label class="playlist-folder-mute-option"><input type="checkbox" name="muted" ${currentMuted ? 'checked' : ''}><span><strong>Aplicar volume zero</strong><small>Todos os vídeos desta pasta serão reproduzidos sem áudio.</small></span></label></section></div>`;
    openModal('Editar agrupamento na playlist', body, 'Salvar alterações', async (form) => {
      if (!grouping) throw new Error('Não foi possível localizar este agrupamento. Atualize a playlist e tente novamente.');
      const selectedAssetIds = [...modal.querySelectorAll('[data-grouping-selected-asset]')].map((item) => item.dataset.groupingSelectedAsset);
      if (new Set(selectedAssetIds).size !== selectedAssetIds.length) throw new Error('Remova mídias repetidas antes de salvar.');
      const existingItemDurations = new Map((grouping.items || []).map((item) => [item.media_asset_id, Number(item.duration_seconds || 0)]));
      const items = selectedAssetIds.map((assetId) => ({ mediaAssetId: assetId, durationSeconds: existingItemDurations.get(assetId) || 0 }));
      const base = playlistBase(editor.dataset.orgId);
      await request(`${base}/playlist-groupings/${encodeURIComponent(grouping.id)}`, { method: 'PATCH', body: JSON.stringify({ name: form.get('groupingName'), defaultDurationSeconds: grouping.default_duration_seconds, items }) });
      const groupingResponse = await request(`${base}/playlist-groupings`);
      state.playlistGroupings = groupingResponse.groupings || [];
      await refreshPlaylistEditor();
      const updatedFolder = [...document.querySelectorAll('[data-playlist-folder-item]')].find((item) => item.dataset.instanceId === instanceId);
      if (!updatedFolder) throw new Error('O agrupamento foi salvo, mas não foi possível atualizar a playlist. Reabra o editor.');
      const itemsPerTurn = Number(form.get('itemsPerTurn') || 0);
      updatedFolder.dataset.playlistSourceName = String(form.get('groupingName') || '').trim();
      updatedFolder.dataset.playlistItemsPerTurn = String(itemsPerTurn);
      updatedFolder.dataset.playlistPlaybackMode = itemsPerTurn > 0 ? 'ONE_PER_TURN' : 'ALL';
      updatedFolder.dataset.playlistMuted = form.get('muted') === 'on' ? '1' : '0';
      updatedFolder.dataset.playlistFolderDuration = String(Math.max(0, Number(form.get('durationSeconds') || 0)));
      await savePlaylistEditor({ refresh: false });
      toast('Agrupamento atualizado.');
    }, 'btn-primary', 'playlist-folder-edit-modal');
    const modal = document.querySelector('#activeModal');
    if (modal) { bindImageThumbnails(modal); bindVideoThumbnails(modal); }
    const selectedList = modal?.querySelector('[data-grouping-selected-list]');
    const pickerList = modal?.querySelector('[data-grouping-picker-list]');
    const syncSelection = () => {
      const ids = [...modal.querySelectorAll('[data-grouping-selected-asset]')].map((item) => item.dataset.groupingSelectedAsset);
      modal.querySelectorAll('[data-grouping-picker-asset]').forEach((card) => { const selected = ids.includes(card.dataset.groupingPickerAsset); card.classList.toggle('is-selected', selected); const button = card.querySelector('[data-grouping-add-asset]'); if (button) button.textContent = selected ? 'Adicionado' : 'Adicionar'; });
      const count = modal.querySelector('[data-grouping-selected-count]');
      if (count) count.textContent = `${ids.length} arquivo${ids.length === 1 ? '' : 's'}`;
      if (!ids.length && selectedList) selectedList.innerHTML = '<div class="empty playlist-grouping-selected-empty">Arraste imagens ou vídeos para esta área ou use “Selecionar arquivos”.</div>';
      else selectedList?.querySelector('.playlist-grouping-selected-empty')?.remove();
    };
    const addAsset = (assetId) => { if (!selectedList || selectedList.querySelector(`[data-grouping-selected-asset="${CSS.escape(assetId)}"]`)) return; const asset = assetsById.get(assetId); if (asset) { selectedList.querySelector('.playlist-grouping-selected-empty')?.remove(); selectedList.insertAdjacentHTML('beforeend', renderSelectedAsset(asset)); syncSelection(); } };
    modal?.querySelector('[data-grouping-toggle-picker]')?.addEventListener('click', () => { const picker = modal.querySelector('[data-grouping-picker]'); const list = modal.querySelector('[data-grouping-picker-list]'); const opened = picker.hidden; picker.hidden = !opened; list.hidden = !opened; modal.classList.toggle('has-grouping-picker', opened); if (opened) modal.querySelector('[data-grouping-picker-search]')?.focus(); });
    modal?.addEventListener('click', (event) => { const add = event.target.closest('[data-grouping-add-asset]'); const remove = event.target.closest('[data-grouping-remove-asset]'); if (add) addAsset(add.dataset.groupingAddAsset); if (remove) { modal.querySelector(`[data-grouping-selected-asset="${CSS.escape(remove.dataset.groupingRemoveAsset)}"]`)?.remove(); syncSelection(); } });
    modal?.querySelector('[data-grouping-picker-search]')?.addEventListener('input', (event) => { const query = event.target.value.trim().toLocaleLowerCase(); modal.querySelectorAll('[data-grouping-picker-asset]').forEach((card) => { card.hidden = !card.textContent.toLocaleLowerCase().includes(query); }); });
    modal?.addEventListener('dragstart', (event) => { const card = event.target.closest('[data-grouping-picker-asset]'); if (!card) return; event.dataTransfer?.setData('text/plain', card.dataset.groupingPickerAsset); if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'; });
    selectedList?.addEventListener('dragover', (event) => { if (event.dataTransfer?.types.includes('text/plain')) { event.preventDefault(); selectedList.classList.add('is-drop-target'); } });
    selectedList?.addEventListener('dragleave', (event) => { if (!selectedList.contains(event.relatedTarget)) selectedList.classList.remove('is-drop-target'); });
    selectedList?.addEventListener('drop', (event) => { event.preventDefault(); selectedList.classList.remove('is-drop-target'); addAsset(event.dataTransfer?.getData('text/plain') || ''); });
    syncSelection();
    return;
  }
  const sourceId = target.dataset.sourceId || folder?.dataset.sourceId || '';
  const instanceId = target.dataset.instanceId || folder?.dataset.instanceId || folder?.dataset.playlistFolderInstanceId || '';
  if (!sourceId || !instanceId) return;
  const files = [...editor.querySelectorAll('[data-playlist-hidden-drive-item]')].filter((row) => row.dataset.playlistFolderInstanceId === instanceId);
  const currentName = folder?.dataset.playlistSourceName || folder?.querySelector('.playlist-item-main strong')?.textContent?.trim() || 'Pasta do Google Drive';
  const currentItemsPerTurn = Number(folder?.dataset.playlistItemsPerTurn || (folder?.dataset.playlistPlaybackMode === 'ONE_PER_TURN' ? 1 : 0));
  const currentMuted = folder?.dataset.playlistMuted === '1';
  const choices = [...new Set([0, ...Array.from({ length: Math.min(Math.max(files.length, 3), 10) }, (_, index) => index + 1), files.length].filter((value) => value >= 0 && (value === 0 || value <= Math.max(files.length, 1))))];
  const fileCards = files.length ? files.map((row, index) => {
    const name = row.dataset.mediaName || `Arquivo ${index + 1}`;
    const url = row.dataset.mediaUrl || '';
    const mediaType = row.dataset.mediaType || 'IMAGE';
    const metadata = [mediaType, row.dataset.mediaMime?.split('/').pop()?.toUpperCase(), mediaFileSize({ size_bytes: Number(row.dataset.mediaSize || 0) }), mediaFileResolution({ width: Number(row.dataset.mediaWidth || 0), height: Number(row.dataset.mediaHeight || 0) })].filter(Boolean).join(' · ');
    return `<article class="playlist-folder-file-card"><div class="playlist-folder-file-preview">${mediaPreviewButton(url, mediaType, name, url, { eager: index < 4, drive: true })}</div><div class="playlist-folder-file-copy"><strong title="${escapeHtml(name)}">${escapeHtml(name)}</strong><small>${escapeHtml(metadata)}</small><small>${row.dataset.mediaMuted === '1' ? 'Sem áudio aplicado' : 'Áudio original'}</small></div></article>`;
  }).join('') : '<div class="empty">Nenhum arquivo compatível foi encontrado nesta pasta.</div>';
  const body = `<div class="field"><label for="playlist-folder-name">Nome da pasta na playlist</label><input id="playlist-folder-name" name="sourceName" maxlength="140" value="${escapeHtml(currentName)}" required><small class="muted-copy">Esse nome aparece no início do item da playlist.</small></div><div class="playlist-folder-edit-layout"><section class="playlist-folder-files-panel"><div class="playlist-folder-panel-heading"><div><h4>Arquivos da pasta</h4><small>${files.length} arquivo${files.length === 1 ? '' : 's'} sincronizado${files.length === 1 ? '' : 's'}</small></div><span class="badge">Drive público</span></div><div class="playlist-folder-file-list">${fileCards}</div></section><section class="playlist-folder-settings-panel"><div class="playlist-folder-panel-heading"><div><h4>Regras da pasta</h4><small>Aplicadas quando a pasta chegar na playlist</small></div></div><div class="field"><label for="playlist-folder-items-per-turn">Arquivos por rodada</label><select id="playlist-folder-items-per-turn" name="itemsPerTurn">${choices.map((value) => `<option value="${value}" ${value === currentItemsPerTurn ? 'selected' : ''}>${value === 0 ? 'Todos os arquivos em sequência' : `${value} arquivo${value === 1 ? '' : 's'} por rodada`}</option>`).join('')}</select><small class="muted-copy">Com 1, a pasta entrega um arquivo e volta para o restante da playlist. Com 2 ou 3, entrega essa quantidade por rodada.</small></div><label class="playlist-folder-mute-option"><input type="checkbox" name="muted" ${currentMuted ? 'checked' : ''}><span>Aplicar mudo a todos os arquivos</span></label></section></div>`;
  openModal('Editar pasta da playlist', body, 'Salvar configuração', async (form) => {
    const itemsPerTurn = Number(form.get('itemsPerTurn') || 0);
    await request(`/api/org/google-drive/playlist-instances/${encodeURIComponent(instanceId)}`, { method: 'PATCH', body: JSON.stringify({ playlistId: editor.dataset.playlistId, sourceName: form.get('sourceName'), playbackMode: itemsPerTurn === 1 ? 'ONE_PER_TURN' : 'ALL', itemsPerTurn, muted: form.get('muted') === 'on' }) });
    await refreshPlaylistEditor();
    toast('Pasta atualizada.');
  }, 'btn-primary', 'playlist-folder-edit-modal');
}
savePlaylistEditor = async function savePlaylistEditorWithDriveItems(options = {}) { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const allRows = [...editor.querySelectorAll('[data-playlist-item]')]; const entryNodes = [...editor.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item]')]; const folderPositions = new Map([...editor.querySelectorAll('[data-playlist-folder-item]')].map((row, index) => [row.dataset.sourceId, entryNodes.indexOf(row)])); const sourceOffsets = new Map(); const items = allRows.map((row, index) => { const input = row.querySelector('[data-playlist-duration]'); const fallback = row.dataset.mediaType === 'IMAGE' ? 10 : -1; let sortOrder = entryNodes.indexOf(row); if (row.hasAttribute('data-playlist-hidden-drive-item')) { const folderPosition = folderPositions.get(row.dataset.playlistSourceId); const offset = sourceOffsets.get(row.dataset.playlistSourceId) || 0; sourceOffsets.set(row.dataset.playlistSourceId, offset + 1); sortOrder = (Number.isFinite(folderPosition) ? folderPosition : index) * 1000 + offset; } else sortOrder = (Number.isFinite(sortOrder) ? sortOrder : index) * 1000; return { mediaAssetId: row.dataset.mediaId, sortOrder, durationSeconds: input?.value === '' || input?.value === undefined ? fallback : Number(input.value) }; }); const base = playlistBase(editor.dataset.orgId); await request(`${base}/playlists/${editor.dataset.playlistId}`, { method: 'PUT', body: JSON.stringify({ name: editor.querySelector('[data-playlist-field="name"]').value, description: editor.dataset.playlistDescription || '', playbackMode: editor.dataset.playlistMode || 'LOOP', items }) }); if (options.refresh !== false) await refreshPlaylistEditor(); };
renumberPlaylistItems = function renumberPlaylistEntries() { const entries = [...document.querySelectorAll('[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item]')]; entries.forEach((row, index) => { const order = row.querySelector('.playlist-order'); if (order) order.textContent = String(index + 1); row.querySelector('[data-direction="up"]')?.toggleAttribute('disabled', index === 0); row.querySelector('[data-direction="down"]')?.toggleAttribute('disabled', index === entries.length - 1); }); const folders = document.querySelectorAll('[data-playlist-folder-item]').length; const modules = document.querySelectorAll('[data-playlist-module-resource]').length; const count = document.querySelector('[data-playlist-item-count]'); if (count) count.textContent = `${entries.length + modules} itens`; };
async function loadPlaylistEditor(playlistId, orgId) { const base = playlistBase(orgId); const [detail, media, groupingResult] = await Promise.all([requestCached(`${base}/playlists/${playlistId}`), requestCached(`${base}/media?includeFolders=1`), requestCached(`${base}/playlist-groupings`)]); state.playlistId = playlistId; state.playlistOrganizationId = orgId; state.lastPlaylistId = playlistId; state.lastPlaylistOrganizationId = orgId; const contextualSource = Object.prototype.hasOwnProperty.call(playlistContextualSourceMeta, state.playlistLibrarySource) ? state.playlistLibrarySource : 'files'; state.playlistLibrarySource = contextualSource; state.playlistSection = contextualSource; const playlist = { ...detail.playlist, items: (detail.playlist.items || []).map((item) => ({ ...item, url: `${base}/media/${encodeURIComponent(item.media_asset_id)}/file` })) }; const assets = (media.assets || []).map((asset) => ({ ...asset, url: `${base}/media/${encodeURIComponent(asset.id)}/file` })); state.playlistGroupingAssets = assets; state.playlistGroupingResources = groupingResult.available_resources || []; state.playlistGroupings = (groupingResult.groupings || []).map((group) => ({ ...group, items: (group.items || []).map((item) => ({ ...item, url: `${base}/media/${encodeURIComponent(item.media_asset_id)}/file` })) })); preloadPlaylistLibraryThumbnails(assets); return playlistEditorMarkup(playlist, assets, orgId); }
const baseLoadPlaylistEditorWithLibrary = loadPlaylistEditor;
loadPlaylistEditor = async function loadPlaylistEditorWithLibraryMetadata(playlistId, orgId) { const html = await baseLoadPlaylistEditorWithLibrary(playlistId, orgId); state.playlistLibraryAssetMeta = new Map((state.playlistGroupingAssets || []).map((asset) => [asset.id, { createdAt: asset.created_at || asset.updated_at || '', schedule: asset.schedule || {} }])); return html; };
async function refreshPlaylistEditor(options = {}) { if (!state.playlistId) return renderView(); const scrollY = window.scrollY || 0; const contentRoot = document.getElementById('content'); const previous = contentRoot.querySelector('[data-playlist-editor]'); const id = state.playlistId; const org = playlistTargetOrg(); const html = await loadPlaylistEditor(id, org); if (options.guard && (!previous?.isConnected || state.playlistId !== id || playlistDraftDirty || playlistDraftRevision !== options.revision)) return; contentRoot.innerHTML = `${programmingSourceTabsMarkup()}${html}`; syncPlaylistLibrarySearch(contentRoot); syncPlaylistItemSearch(contentRoot); bindVideoThumbnails(contentRoot); revealActiveContentSourceTab(contentRoot); window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' })); }
function handlePlaylistDraftFieldChange(event) {
  const field = event.target.closest('[data-playlist-field="name"], [data-playlist-duration]');
  if (!field || !field.closest('[data-playlist-editor]')) return;
  if (field.matches('[data-playlist-duration]')) {
    field.closest('.playlist-duration-video')?.classList.toggle('is-natural', field.value === '' || Number(field.value) === -1);
  }
  markPlaylistDraftChanged();
}
document.getElementById('content').addEventListener('input', handlePlaylistDraftFieldChange);
document.getElementById('content').addEventListener('change', handlePlaylistDraftFieldChange);
async function savePlaylistEditor(options = {}) { const editor = document.querySelector('[data-playlist-editor]'); if (!editor) return; const items = [...editor.querySelectorAll('[data-playlist-item]')].map((row, index) => { const input = row.querySelector('[data-playlist-duration]'); const fallback = row.dataset.mediaType === 'IMAGE' ? 10 : -1; return { mediaAssetId: row.dataset.mediaId, sortOrder: index, durationSeconds: input?.value === '' || input?.value === undefined ? fallback : Number(input.value) }; }); const base = playlistBase(editor.dataset.orgId); await request(`${base}/playlists/${editor.dataset.playlistId}`, { method: 'PUT', body: JSON.stringify({ name: editor.querySelector('[data-playlist-field="name"]').value, description: editor.dataset.playlistDescription || '', playbackMode: editor.dataset.playlistMode || 'LOOP', items }) }); if (options.refresh !== false) await refreshPlaylistEditor(); }
savePlaylistEditor = async function savePlaylistEditorWithFolderState(options = {}) {
  const editor = document.querySelector('[data-playlist-editor]');
  if (!editor) return;
  const allRows = [...editor.querySelectorAll('[data-playlist-item]')];
  const rowPositions = new Map();
  const folderPositionByHiddenRow = new Map();
  const currentFolderPositions = new Map();
  const visibleEntrySelector = '[data-playlist-item]:not([data-playlist-hidden-drive-item]), [data-playlist-folder-item], [data-playlist-module-resource]';
  editor.querySelectorAll('[data-playlist-items]').forEach((list) => {
    [...list.children].filter((row) => row.matches(visibleEntrySelector)).forEach((row, position) => {
      rowPositions.set(row, position);
      if (row.matches('[data-playlist-folder-item]')) {
        currentFolderPositions.set(row.dataset.instanceId || row.dataset.sourceId, position);
      }
    });
  });
  allRows.forEach((row) => {
    if (!row.hasAttribute('data-playlist-hidden-drive-item')) return;
    const folderKey = row.dataset.playlistFolderInstanceId || row.dataset.playlistSourceId;
    folderPositionByHiddenRow.set(row, currentFolderPositions.get(folderKey));
  });
  const sourceOffsets = new Map();
  const items = allRows.map((row, index) => {
    const input = row.querySelector('[data-playlist-duration]');
    const fallback = row.dataset.mediaType === 'IMAGE' ? 10 : -1;
    let sortOrder = rowPositions.get(row);
    if (row.hasAttribute('data-playlist-hidden-drive-item')) {
      const folderPosition = folderPositionByHiddenRow.get(row);
      const offsetKey = Number.isFinite(folderPosition) ? folderPosition : row.dataset.playlistFolderInstanceId || row.dataset.playlistSourceId;
      const offset = sourceOffsets.get(offsetKey) || 0;
      sourceOffsets.set(offsetKey, offset + 1);
      sortOrder = (Number.isFinite(folderPosition) ? folderPosition : index) * 1000 + offset;
    } else sortOrder = (Number.isFinite(sortOrder) ? sortOrder : index) * 1000;
    return { playlistItemId: row.dataset.playlistItemId || row.dataset.itemId || undefined, mediaAssetId: row.dataset.mediaId, folderInstanceId: row.dataset.playlistFolderInstanceId || null, zoneId: row.dataset.zoneId || 'main', sortOrder, durationSeconds: input?.value === '' || input?.value === undefined ? fallback : Number(input.value), muted: row.dataset.mediaMuted === '1' ? 1 : 0, volumePercent: Number(row.dataset.mediaVolume ?? 100), showProgressBar: row.dataset.showProgressBar === '1' ? 1 : row.dataset.showProgressBar === '0' ? 0 : null };
  });
  const folderInstances = [...editor.querySelectorAll('[data-playlist-folder-item]')].map((row) => ({ id: row.dataset.instanceId || row.dataset.sourceId, sourceName: row.dataset.playlistSourceName || row.querySelector('.playlist-item-main strong')?.textContent?.trim() || 'Pasta do Google Drive', playbackMode: row.dataset.playlistPlaybackMode || 'ALL', itemsPerTurn: Number(row.dataset.playlistItemsPerTurn || 0), muted: row.dataset.playlistMuted === '1', durationSeconds: Number(row.dataset.playlistFolderDuration || 0), sortOrder: (currentFolderPositions.get(row.dataset.instanceId || row.dataset.sourceId) ?? 0) * 1000 }));
  const moduleResources = collectPlaylistModuleOrder(editor, rowPositions);
  const removedModuleItemIds = JSON.parse(editor.dataset.removedModuleItemIds || '[]');
  const base = playlistBase(editor.dataset.orgId);
  setPlaylistSaveStatus('saving');
  try {
    const saved = await request(`${base}/playlists/${editor.dataset.playlistId}`, { method: 'PUT', body: JSON.stringify({ expectedVersion: Number(editor.dataset.playlistVersion), name: editor.querySelector('[data-playlist-field="name"]').value, description: editor.dataset.playlistDescription || '', playbackMode: editor.dataset.playlistMode || 'LOOP', showProgressBar: editor.dataset.playlistProgressBar === '1', items, folderInstances, moduleResources, removedModuleItemIds }) });
    if (saved.playlist) editor.dataset.playlistVersion = String(saved.playlist.version);
    const sent = new Set(removedModuleItemIds);
    editor.dataset.removedModuleItemIds = JSON.stringify(JSON.parse(editor.dataset.removedModuleItemIds || '[]').filter((id) => !sent.has(id)));
    setPlaylistSaveStatus('saved');
    if (options.refresh !== false) await refreshPlaylistEditor();
  } catch (error) {
    setPlaylistSaveStatus('error');
    if ([400, 403, 404].includes(error.status) && error.detail) error.message = translateText(error.detail);
    throw error;
  }
};
function collectPlaylistModuleOrder(editor, rowPositions) {
  const seen = new Set();
  const resources = [];
  for (const row of editor.querySelectorAll('[data-playlist-module-resource]')) {
    const id = (row.getAttribute('data-playlist-module-item-id') || '').trim();
    const position = rowPositions.get(row);
    // Only persisted associations can be reordered. Ignore duplicate render nodes.
    if (!id || seen.has(id) || !Number.isSafeInteger(position) || position < 0) continue;
    seen.add(id);
    resources.push({ id, sortOrder: position * 1000, zoneId: row.dataset.zoneId || 'main' });
  }
  return resources;
}
function setPlaylistSaveStatus(status = 'saved') {
  clearTimeout(setPlaylistSaveStatus.timer);
  document.querySelectorAll('[data-playlist-save-status]').forEach((badgeEl) => {
    badgeEl.classList.remove('is-saved', 'is-saving', 'is-error');
    badgeEl.classList.add(`is-${status}`, 'is-visible');
    const label = badgeEl.querySelector('span');
    if (!label) return;
    label.textContent = translateText(status === 'saving' ? 'Salvando…' : status === 'error' ? 'Erro ao salvar' : 'Salvo');
  });
  if (status !== 'saving') setPlaylistSaveStatus.timer = window.setTimeout(() => {
    document.querySelectorAll('[data-playlist-save-status]').forEach((badgeEl) => badgeEl.classList.remove('is-visible'));
  }, 1800);
}
const playlistItemMarkupWithoutMutedState = playlistItemMarkup;
playlistItemMarkup = function playlistItemMarkupWithMutedState(item, index, total = Number.POSITIVE_INFINITY) {
  const markup = playlistItemMarkupWithoutMutedState(item, index, total);
  const marker = `data-playlist-sort-order="${Number(item.sort_order || index)}"`;
  return markup.replace(marker, `${marker} data-media-muted="${item.muted ? '1' : '0'}"`);
};
const playlistItemMarkupWithSearch = playlistItemMarkup;
playlistItemMarkup = function playlistItemMarkupWithSearchData(item, index, total = Number.POSITIVE_INFINITY) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = playlistItemMarkupWithSearch(item, index, total).trim();
  const row = wrapper.firstElementChild;
  if (row) {
    row.dataset.playlistSearch = normalizeSearch([item.original_filename || item.name || 'Mídia', [item.media_type || 'Arquivo', mediaFileFormat(item), mediaFileSize(item), mediaFileResolution(item)].join(' | ')].join(' '));
    const drag = row.querySelector('.drag-handle');
    const order = row.querySelector('.playlist-order');
    const preview = row.querySelector('.media-preview-trigger');
    if (preview && item.news_item_id && item.media_type === 'IMAGE') {
      preview.dataset.action = 'news-rss-preview';
      preview.dataset.newsId = item.news_item_id;
      preview.title = 'Pré-visualizar notícias atuais do RSS';
      preview.setAttribute('aria-label', preview.title);
    }
    const main = row.querySelector('.playlist-item-main');
    const duration = row.querySelector('.playlist-duration');
    const actions = row.querySelector('.playlist-item-actions');
    row.dataset.playlistItemId = item.id || '';
    row.dataset.mediaVolume = String(Math.max(0, Math.min(100, Number(item.volume_percent ?? 100))));
    if (item.show_progress_bar === 1 || item.show_progress_bar === true) row.dataset.showProgressBar = '1';
    else if (item.show_progress_bar === 0 || item.show_progress_bar === false) row.dataset.showProgressBar = '0';
    row.dataset.mediaMuted = (Number(item.muted) === 1 || Number(item.volume_percent ?? 100) === 0) ? '1' : '0';
    const dimensions = mediaDimensions(item.width, item.height);
    if (dimensions) { row.dataset.mediaWidth = String(dimensions.width); row.dataset.mediaHeight = String(dimensions.height); }
    const metadata = main?.querySelector('.playlist-item-meta');
    if (metadata && ['IMAGE', 'VIDEO'].includes(item.media_type) && dimensions) {
      const resolution = document.createElement('small');
      resolution.className = 'playlist-item-resolution';
      const videoLength = item.media_type === 'VIDEO' ? playlistVideoLengthLabel(item.natural_duration) : '';
      resolution.textContent = `${dimensions.width} × ${dimensions.height} px${videoLength ? ' · ' + videoLength : ''}`;
      metadata.hidden = true;
      metadata.after(resolution);
    }
    row.dataset.playlistSchedule = JSON.stringify(item.schedule || {});
    if (actions) {
      actions.insertAdjacentHTML('afterbegin', `<button class="btn btn-ghost icon-btn playlist-schedule-trigger${item.schedule?.enabled ? ' is-scheduled' : ''}" type="button" title="${item.schedule?.enabled ? 'Editar agendamento' : 'Agendar conteúdo'}" aria-label="${item.schedule?.enabled ? 'Editar agendamento' : 'Agendar conteúdo'}" data-action="playlist-item-schedule" data-item-id="${escapeHtml(item.id || '')}">${icon('schedule')}</button>`);
      if (item.media_type === 'VIDEO') {
        const muted = Number(item.muted) === 1 || Number(item.volume_percent ?? 100) === 0;
        const muteLabel = muted ? 'Remover mudo' : 'Aplicar mudo';
        const muteButton = document.createElement('button');
        muteButton.className = `btn btn-ghost icon-btn playlist-item-mute-trigger${muted ? ' is-muted' : ''}`;
        muteButton.type = 'button';
        muteButton.title = translateText(muteLabel);
        muteButton.setAttribute('aria-label', translateText(muteLabel));
        muteButton.setAttribute('aria-pressed', String(muted));
        muteButton.dataset.action = 'playlist-item-mute-toggle';
        muteButton.innerHTML = icon(muted ? 'volumeOff' : 'volumeOn');
        actions.querySelector('[data-action="playlist-item-schedule"]')?.insertAdjacentElement('afterend', muteButton);
      }
    }
    const primary = document.createElement('div');
    primary.className = 'playlist-item-primary';
    [drag, order, preview, main].filter(Boolean).forEach((element) => primary.append(element));
    const controls = document.createElement('div');
    controls.className = 'playlist-item-controls';
    const settings = document.createElement('div');
    settings.className = 'playlist-item-settings';
    if (duration) {
      const durationField = document.createElement('label');
      durationField.className = 'playlist-item-duration-setting';
      durationField.innerHTML = '<span>Duração</span>';
      durationField.append(duration);
      settings.append(durationField);
    }
    controls.append(settings);
    if (actions) controls.append(actions);
    row.replaceChildren(primary, controls);
    const zones = currentPlaylistFrameZones.filter((zone) => zone.id !== 'footer');
    row.dataset.zoneId = String(item.zone_id || '').toLowerCase() === 'footer'
      ? 'footer'
      : (zones.some((zone) => zone.id === item.zone_id) ? item.zone_id : (zones[0]?.id || 'main'));
  }
  return row?.outerHTML || '';
};
const playlistFolderMarkupWithSearch = playlistFolderMarkup;
playlistFolderMarkup = function playlistFolderMarkupWithSearchData(entry, index, total) {
  const markup = playlistFolderMarkupWithSearch(entry, index, total);
  const wrapper = document.createElement('div');
  wrapper.innerHTML = markup.trim();
  const row = wrapper.firstElementChild;
  const source = entry.source || {};
  const name = source.source_name || source.name || 'Pasta do Google Drive';
  if (row) row.dataset.playlistSearch = normalizeSearch([name, row.querySelector('.playlist-item-meta')?.textContent || ''].join(' '));
  return row?.outerHTML || '';
};
const playlistFolderMarkupWithCopy = playlistFolderMarkup;
playlistFolderMarkup = function playlistFolderMarkupWithCopyAction(entry, index, total) {
  const markup = playlistFolderMarkupWithCopy(entry, index, total);
  const removeButton = '<button class="btn btn-danger icon-btn" type="button" title="Remover pasta da playlist" aria-label="Remover pasta da playlist" data-action="playlist-remove-folder"';
  const copyButton = '<button class="btn btn-ghost icon-btn" type="button" title="Copiar pasta da playlist" aria-label="Copiar pasta da playlist" data-action="playlist-copy-folder"';
  const instanceId = entry.instanceId || entry.source?.id || '';
  const sourceId = entry.sourceId || entry.source?.source_id || '';
  const copied = markup.replace(removeButton, `${copyButton} data-source-id="${escapeHtml(sourceId)}" data-instance-id="${escapeHtml(instanceId)}">${icon('copy')}</button>${removeButton}`);
  return copied;
};
let uploadToastHideTimer = null;

function renderUploadProgressToast(state) {
  let toastEl = document.querySelector('[data-upload-progress-toast]');
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'upload-progress-toast';
    toastEl.setAttribute('data-upload-progress-toast', '');
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  clearTimeout(uploadToastHideTimer);
  const pct = Math.max(0, Math.min(100, Math.round(Number(state.percent || 0))));
  toastEl.classList.toggle('is-error', state.status === 'error');
  toastEl.classList.toggle('is-done', state.status === 'done');
  toastEl.hidden = false;
  if (!toastEl.querySelector('[data-upload-cancel]')) {
    toastEl.innerHTML = '<div class="upload-progress-head"><strong></strong><span></span></div><div class="upload-progress-file"></div><div class="upload-progress-bar"><span></span></div><button type="button" class="btn btn-ghost upload-cancel-button" data-upload-cancel></button>';
  }
  toastEl.querySelector('.upload-progress-head strong').textContent = translateText(state.title || 'Enviando arquivos…');
  toastEl.querySelector('.upload-progress-head span').textContent = pct + '%';
  toastEl.querySelector('.upload-progress-file').textContent = state.detail || '';
  toastEl.querySelector('.upload-progress-bar span').style.width = pct + '%';
  const cancelButton = toastEl.querySelector('[data-upload-cancel]');
  cancelButton.textContent = translateText('Cancelar envio');
  cancelButton.hidden = !(activeMediaUpload?.cancellable && state.status === 'uploading');
  if (state.status === 'done' || state.status === 'error' || state.status === 'cancelled') {
    uploadToastHideTimer = setTimeout(() => {
      if (toastEl) toastEl.hidden = true;
    }, state.status === 'error' ? 4200 : 2200);
  }
}

async function uploadPlaylistFiles(files, orgId, folderId = '', options = {}) {
  if (!files?.length) return [];
  if (activeMediaUpload) throw new Error('Aguarde o envio atual terminar.');
  const operation = { controller: new AbortController(), cancellable: true };
  activeMediaUpload = operation;
  try {
    return await performPlaylistUpload(files, orgId, folderId, { ...options, signal: operation.controller.signal });
  } catch (error) {
    if (!operation.controller.signal.aborted) throw error;
    renderUploadProgressToast({ title: 'Envio cancelado', detail: '', percent: 0, status: 'cancelled' });
    throw new Error('Envio cancelado.');
  } finally {
    if (activeMediaUpload === operation) activeMediaUpload = null;
  }
}
async function performPlaylistUpload(files, orgId, folderId = '', options = {}) {
  if (!files?.length) return [];
  const selected = [...files];
  if (selected.some((file) => file.type === 'video/mp4' || /\.mp4$/i.test(file.name))) {
    const assets = await uploadPlaylistFilesInParts(selected, orgId, folderId, options.signal);
    if (options.refresh !== false) {
      if (document.querySelector('[data-playlist-editor]')) await refreshPlaylistEditor();
      else await renderView();
    }
    return assets;
  }
  const form = new FormData();
  selected.forEach((file) => form.append('files', file));
  if (folderId) form.append('folderId', folderId);
  const base = playlistBase(orgId);
  const summaryName = selected.length === 1 ? selected[0].name : `${selected.length} arquivos (${selected[0].name}…)`;
  renderUploadProgressToast({ title: 'Enviando arquivos…', detail: summaryName, percent: 4, status: 'uploading' });
  const body = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${base}/media`);
    xhr.withCredentials = true;
    const abort = () => xhr.abort();
    options.signal?.addEventListener('abort', abort, { once: true });
    xhr.addEventListener('loadend', () => options.signal?.removeEventListener('abort', abort));
    xhr.addEventListener('abort', () => reject(new Error('Envio cancelado.')));
    const headers = typeof tabRequestHeaders === 'function' ? tabRequestHeaders() : {};
    Object.entries(headers).forEach(([k, v]) => { if (v !== undefined && v !== null) xhr.setRequestHeader(k, String(v)); });
    xhr.upload.addEventListener('progress', (event) => {
      if (!event.lengthComputable) return;
      const pct = Math.min(96, Math.max(5, Math.round((event.loaded / event.total) * 100)));
      renderUploadProgressToast({ title: 'Enviando arquivos…', detail: summaryName, percent: pct, status: 'uploading' });
    });
    xhr.upload.addEventListener('load', () => {
      if (activeMediaUpload) activeMediaUpload.cancellable = false;
      renderUploadProgressToast({ title: 'Processando arquivo…', detail: summaryName, percent: 99, status: 'uploading' });
    });
    xhr.addEventListener('load', () => {
      let parsed = {};
      try { parsed = JSON.parse(xhr.responseText || '{}'); } catch { parsed = {}; }
      if (xhr.status < 200 || xhr.status >= 300 || parsed.success === false) {
        const error = new Error(parsed.message || CLIENT_ERROR_MESSAGE);
        error.status = xhr.status;
        error.code = parsed.code;
        error.detail = parsed.message;
        renderUploadProgressToast({ title: 'Falha no envio', detail: error.message, percent: 100, status: 'error' });
        reject(error);
        return;
      }
      renderUploadProgressToast({ title: 'Envio concluído', detail: summaryName, percent: 100, status: 'done' });
      resolve(parsed);
    });
    xhr.addEventListener('error', () => {
      const error = new Error(CLIENT_ERROR_MESSAGE);
      renderUploadProgressToast({ title: 'Falha no envio', detail: error.message, percent: 100, status: 'error' });
      reject(error);
    });
    if (options.signal?.aborted) { reject(new Error('Envio cancelado.')); return; }
    xhr.send(form);
  });
  if (options.refresh !== false) {
    if (document.querySelector('[data-playlist-editor]')) await refreshPlaylistSourcePreservingDraft();
    else await renderView();
  }
  return body.assets || [];
}

// Refresh the source column and tabs while keeping the live playlist draft intact.
async function refreshPlaylistSourcePreservingDraft() {
  const current = document.querySelector('[data-playlist-editor]');
  if (!current || !playlistDraftDirty) return refreshPlaylistEditor();
  const root = document.createElement('div');
  root.innerHTML = `${programmingSourceTabsMarkup()}${await loadPlaylistEditor(state.playlistId, playlistTargetOrg())}`;
  if (!current.isConnected) return;
  const next = root.querySelector('[data-playlist-editor]');
  const column = next?.querySelector('.playlist-library-column');
  if (!column) return;
  current.querySelector('.playlist-library-column')?.replaceWith(column);
  current.dataset.playlistLibrarySource = next.dataset.playlistLibrarySource;
  const oldTabs = document.querySelector('#content .content-source-tabs');
  const newTabs = root.querySelector('.content-source-tabs');
  if (oldTabs && newTabs) oldTabs.replaceWith(newTabs);
  bindVideoThumbnails(current);
  revealActiveContentSourceTab(document.getElementById('content'));
}
function terminalPlaylistPicker(terminal, options) {
  const optionSelect = document.createElement('select');
  optionSelect.innerHTML = options;
  const label = optionSelect.selectedOptions[0]?.textContent || translateText('Nenhuma playlist');
  return `<div class="terminal-playlist-picker"><select hidden class="terminal-inline-playlist" data-terminal-inline-playlist data-id="${escapeHtml(terminal.id)}" data-org-id="${escapeHtml(terminal.organization_id || '')}" aria-label="${escapeHtml(translateText('Playlist'))}">${options}</select><button type="button" class="terminal-playlist-trigger ${label.length > 44 ? 'has-very-long-name' : label.length > 26 ? 'has-long-name' : ''}" aria-haspopup="listbox" aria-expanded="false" aria-label="${escapeHtml(translateText('Selecionar playlist'))}"><span>${escapeHtml(label)}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button></div>`;
}

let terminalPlaylistPopup = null;
function closeTerminalPlaylistPopup(restoreFocus = false) {
  if (!terminalPlaylistPopup) return;
  const { panel, trigger } = terminalPlaylistPopup;
  panel.remove();
  trigger.setAttribute('aria-expanded', 'false');
  terminalPlaylistPopup = null;
  if (restoreFocus && trigger.isConnected) trigger.focus();
}
function syncTerminalPlaylistLabel(select) {
  const trigger = select.parentElement.querySelector('.terminal-playlist-trigger');
  const label = select.selectedOptions[0]?.textContent || '';
  trigger.querySelector('span').textContent = label;
  trigger.title = label;
  trigger.classList.toggle('has-long-name', label.length > 26);
  trigger.classList.toggle('has-very-long-name', label.length > 44);
}
document.addEventListener('click', event => {
  const trigger = event.target.closest('.terminal-playlist-trigger');
  if (!trigger) {
    if (terminalPlaylistPopup && !terminalPlaylistPopup.panel.contains(event.target)) closeTerminalPlaylistPopup();
    return;
  }
  if (terminalPlaylistPopup?.trigger === trigger) { closeTerminalPlaylistPopup(true); return; }
  closeTerminalPlaylistPopup();
  const select = trigger.parentElement.querySelector('select');
  const panel = document.createElement('div');
  panel.className = 'terminal-playlist-popup';
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = translateText('Pesquisar playlist');
  search.setAttribute('aria-label', search.placeholder);
  const list = document.createElement('div');
  list.className = 'terminal-playlist-options';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', translateText('Playlist'));
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  for (const option of select.options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = option.textContent;
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(option.selected));
    button.classList.toggle('has-long-name', button.textContent.length > 26);
    button.classList.toggle('has-very-long-name', button.textContent.length > 44);
    button.addEventListener('click', () => {
      const previous = select.value;
      select.value = option.value;
      closeTerminalPlaylistPopup(true);
      if (previous === select.value) return;
      select.dataset.previousValue = previous;
      syncTerminalPlaylistLabel(select);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    list.append(button);
  }
  const empty = document.createElement('p');
  empty.className = 'terminal-playlist-empty';
  empty.textContent = translateText('Nenhuma playlist encontrada.');
  empty.hidden = true;
  search.addEventListener('input', () => {
    let count = 0;
    for (const button of list.querySelectorAll('button')) {
      button.hidden = !normalize(button.textContent).includes(normalize(search.value));
      if (!button.hidden) count++;
    }
    empty.hidden = count > 0;
  });
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closeTerminalPlaylistPopup(true); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...list.querySelectorAll('button:not([hidden])')];
      if (!items.length) return;
      e.preventDefault();
      const index = items.indexOf(document.activeElement);
      items[(index + (e.key === 'ArrowDown' ? 1 : index < 0 ? 0 : -1) + items.length) % items.length].focus();
    }
  });
  panel.append(search, list, empty);
  document.body.append(panel);
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(Math.max(rect.width, 260), window.innerWidth - 16);
  panel.style.width = width + 'px';
  panel.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
  const below = window.innerHeight - rect.bottom - 8;
  const above = rect.top - 8;
  panel.style.maxHeight = Math.max(100, Math.min(340, Math.max(below, above))) + 'px';
  panel.style.top = (below >= above ? rect.bottom + 4 : Math.max(8, rect.top - panel.offsetHeight - 4)) + 'px';
  terminalPlaylistPopup = { panel, trigger };
  trigger.setAttribute('aria-expanded', 'true');
  search.focus();
});
window.addEventListener('resize', () => closeTerminalPlaylistPopup());
window.addEventListener('scroll', event => {
  if (terminalPlaylistPopup && !terminalPlaylistPopup.panel.contains(event.target)) closeTerminalPlaylistPopup();
}, true);
