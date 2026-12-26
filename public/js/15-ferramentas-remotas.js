[
  ['Ferramentas remotas', 'Remote tools', 'Herramientas remotas'],
  ['Visão geral', 'Overview', 'Vista general'], ['Shell de diagnóstico', 'Diagnostic shell', 'Shell de diagnóstico'],
  ['Selecione uma empresa para configurar a conexão MCP.', 'Select a company to configure the MCP connection.', 'Selecciona una empresa para configurar la conexión MCP.'],
  ['Conexão MCP', 'MCP connection', 'Conexión MCP'], ['Ativar acesso remoto', 'Enable remote access', 'Activar acceso remoto'],
  ['Desativar acesso remoto', 'Disable remote access', 'Desactivar acceso remoto'],
  ['Sem dados do Player', 'No player data', 'Sin datos del reproductor'],
  ['Comando enviado', 'Command sent', 'Comando enviado'], ['Aguardando resposta', 'Waiting for response', 'Esperando respuesta'],
  ['Comando expirado ou cancelado', 'Command expired or cancelled', 'Comando caducado o cancelado'],
  ['Comando não permitido', 'Command not allowed', 'Comando no permitido'],
  ['Comandos: status, memory, storage, network, refresh.', 'Commands: status, memory, storage, network, refresh.', 'Comandos: status, memory, storage, network, refresh.'],
  ['Enviar comando', 'Send command', 'Enviar comando'], ['Gerar token', 'Generate token', 'Generar token'],
  ['Revogar', 'Revoke', 'Revocar'], ['Copiar', 'Copy', 'Copiar'], ['Fechar', 'Close', 'Cerrar'],
  ['Copie o token agora. Ele será exibido apenas uma vez.', 'Copy the token now. It is shown only once.', 'Copia el token ahora. Solo se muestra una vez.'],
  ['Acesso MCP somente leitura para esta empresa.', 'Read-only MCP access for this organization.', 'Acceso MCP de solo lectura para esta empresa.'],
  ['Última atualização', 'Last update', 'Última actualización'], ['Falha na operação', 'Operation failed', 'Error en la operación'],
  ['Acesso remoto desativado', 'Remote access disabled', 'Acceso remoto desactivado'],
  ['Ative o acesso remoto nesta tela para executar diagnósticos.', 'Enable remote access on this screen to run diagnostics.', 'Activa el acceso remoto en esta pantalla para ejecutar diagnósticos.'],
  ['O token permite consultar as telas desta empresa.', 'The token can read this organization’s screens.', 'El token permite consultar las pantallas de esta empresa.']
  , ['CPU do Player', 'Player CPU', 'CPU del reproductor'], ['Memória', 'Memory', 'Memoria'],
  ['Espaço livre', 'Free storage', 'Espacio libre'], ['Rede', 'Network', 'Red'],
  ['Sem histórico suficiente', 'Insufficient history', 'Historial insuficiente']
  , ['Permitir criar e editar campanhas', 'Allow creating and editing campaigns', 'Permitir crear y editar campañas'],
  ['Permitir publicar em telas', 'Allow publishing to screens', 'Permitir publicar en pantallas'],
  ['Permitir relatórios, localização e diagnósticos', 'Allow reports, location and diagnostics', 'Permitir informes, ubicación y diagnósticos'],
  ['Permitir comandos remotos', 'Allow remote commands', 'Permitir comandos remotos'],
  ['Permitir criar, editar e excluir empresas', 'Allow creating, editing and deleting organizations', 'Permitir crear, editar y eliminar empresas'],
  ['O token do editor acessa somente as empresas permitidas ao usuário.', 'The editor token only accesses organizations allowed for the user.', 'El token del editor solo accede a las empresas permitidas al usuario.'],
  ['O token do Super Admin pode acessar todas as empresas ativas. As operações respeitam as permissões selecionadas.', 'A Super Admin token can access all active organizations. Operations follow the selected permissions.', 'El token del Super Admin puede acceder a todas las empresas activas. Las operaciones respetan los permisos seleccionados.'],
  ['Restringir ferramentas por token', 'Restrict tools per token', 'Restringir herramientas por token'],
  ['Usar somente as ferramentas selecionadas', 'Use selected tools only', 'Usar solo las herramientas seleccionadas'],
  ['O token acessa a empresa selecionada e suas subempresas ativas, conforme as permissões concedidas.', 'The token accesses the selected organization and its active subsidiaries, subject to granted permissions.', 'El token accede a la empresa seleccionada y sus subempresas activas, según los permisos concedidos.']
  , ['Histórico de comandos', 'Command history', 'Historial de comandos'],
  ['Comandos recentes enviados pelo Studio.', 'Recent commands sent from Studio.', 'Comandos recientes enviados desde Studio.'],
  ['Nenhum comando registrado.', 'No commands recorded.', 'No hay comandos registrados.'],
  ['Todos os estados', 'All statuses', 'Todos los estados'],
  ['Pendente', 'Pending', 'Pendiente'], ['Enviado', 'Sent', 'Enviado'],
  ['Concluído', 'Completed', 'Completado'], ['Cancelado', 'Cancelled', 'Cancelado'],
  ['Expirado', 'Expired', 'Caducado'], ['Ver resultado', 'View result', 'Ver resultado'],
  ['Os logs internos do Android permanecem no dispositivo. Aqui aparecem os comandos do Studio.', 'Android internal logs remain on the device. This view shows Studio commands.', 'Los registros internos de Android permanecen en el dispositivo. Aquí se muestran los comandos de Studio.'],
  ['Internet validada', 'Internet validated', 'Internet validado'], ['Internet não validada', 'Internet not validated', 'Internet sin validar'],
  ['Portal de acesso', 'Captive portal', 'Portal de acceso'], ['Conexão offline', 'Connection offline', 'Conexión sin acceso'],
  ['Validação indisponível', 'Validation unavailable', 'Validación no disponible'],
  ['Download do Player', 'Player download', 'Descarga del reproductor'], ['Upload do Player', 'Player upload', 'Subida del reproductor'],
  ['Tráfego indisponível', 'Traffic unavailable', 'Tráfico no disponible'],
  ['Sem medição recente', 'No recent measurement', 'Sin medición reciente'],
  ['Sem fio', 'Wireless', 'Inalámbrica'], ['Cabeada', 'Wired', 'Cableada'], ['Celular', 'Cellular', 'Celular'],
  ['Outra rede', 'Other network', 'Otra red']
].forEach(([pt, en, es]) => localizedText(pt, en, es));

function remoteMetricsMarkup(data, samples = []) {
  const tr = translateText, number = n => new Intl.NumberFormat(currentLanguage() === 'pt' ? 'pt-BR' : currentLanguage(), { maximumFractionDigits: 1 }).format(n);
  const bytes = n => !Number.isFinite(n) ? '—' : n >= 1073741824 ? number(n / 1073741824) + ' GB' : number(n / 1048576) + ' MB';
  const percent = t => t.memoryTotalBytes > 0 && Number.isFinite(t.memoryAvailableBytes)
    ? Math.max(0, 100 * (1 - t.memoryAvailableBytes / t.memoryTotalBytes)) : null;
  const series = (key, index) => {
    const t = samples[index].telemetry || {};
    if (key === 'cpu') return t.processCpuPercent ?? null;
    if (key === 'memory') return percent(t);
    if (!index || !Number.isFinite(t.rxBytes) || !Number.isFinite(t.txBytes)) return null;
    const prev = samples[index - 1], p = prev.telemetry || {}, seconds = (Date.parse(samples[index].at) - Date.parse(prev.at)) / 1000;
    if (!Number.isFinite(p.rxBytes) || !Number.isFinite(p.txBytes) || seconds <= 0 || seconds > 60 || t.rxBytes < p.rxBytes || t.txBytes < p.txBytes) return null;
    return (t.rxBytes + t.txBytes - p.rxBytes - p.txBytes) / seconds;
  };
  function graph(key, fixedMax) {
    const values = samples.map((_, i) => series(key, i));
    const valid = values.filter(v => v !== null && Number.isFinite(v));
    if (valid.length < 2) return `<small>${tr('Sem histórico suficiente')}</small>`;
    const max = Math.max(fixedMax || 1, ...valid);
    let points = '', segments = [];
    values.forEach((v, i) => {
      const gap = i && Date.parse(samples[i].at) - Date.parse(samples[i - 1].at) > 60_000;
      if (v === null || !Number.isFinite(v) || gap) { if (points) segments.push(points); points = ''; }
      if (v !== null && Number.isFinite(v)) points += `${(i * 300 / Math.max(1, values.length - 1)).toFixed(1)},${(76 - 70 * v / max).toFixed(1)} `;
    });
    if (points) segments.push(points);
    return `<svg viewBox="0 0 300 80" role="img" aria-label="${tr('Última atualização')}"><path d="M0 76H300" stroke="currentColor" opacity=".25"/>${segments.map(p => `<polyline points="${p}" fill="none" stroke="currentColor" stroke-width="2"/>`).join('')}</svg>`;
  }
  const t = data || {}, cpu = Number.isFinite(t.processCpuPercent) ? number(t.processCpuPercent) + '%' : '—';
  const mem = percent(t), memory = mem === null ? '—' : number(mem) + '% · ' + bytes(t.memoryAvailableBytes);
  const network = { WIFI: 'Sem fio', ETHERNET: 'Cabeada', CELLULAR: 'Celular', VPN: 'VPN', OTHER: 'Outra rede', OFFLINE: 'Conexão offline' };
  const stale = !samples.length || Date.now() - Date.parse(samples.at(-1).at) > 60_000;
  const validation = stale ? 'Sem medição recente' : t.network === 'OFFLINE' ? 'Conexão offline' : t.networkCaptivePortal === true ? 'Portal de acesso' :
    t.networkValidated === true ? 'Internet validada' : t.networkValidated === false ? 'Internet não validada' : 'Validação indisponível';
  const latest = samples.at(-1), previous = samples.at(-2);
  const seconds = latest && previous ? (Date.parse(latest.at) - Date.parse(previous.at)) / 1000 : 0;
  const rate = key => {
    const a = previous?.telemetry?.[key], b = latest?.telemetry?.[key];
    if (!(seconds > 0 && seconds <= 60) || Date.now() - Date.parse(latest.at) > 60_000 ||
      !Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
    const perSecond = (b - a) / seconds;
    return perSecond >= 1048576 ? number(perSecond / 1048576) + ' MB/s' : perSecond >= 1024 ? number(perSecond / 1024) + ' KB/s' : number(perSecond) + ' B/s';
  };
  const networkCard = `<article class="remote-metric remote-network-metric"><small>${tr('Rede')}</small><strong>${escapeHtml(network[t.network] ? tr(network[t.network]) : '—')}</strong>
    <span class="remote-network-state">${tr(validation)}</span><div class="remote-network-rates">
    <span>↓ ${tr('Download do Player')} <b>${escapeHtml(rate('rxBytes') || '—')}</b></span>
    <span>↑ ${tr('Upload do Player')} <b>${escapeHtml(rate('txBytes') || '—')}</b></span></div>
    ${rate('rxBytes') === null && rate('txBytes') === null ? `<small>${tr('Tráfego indisponível')}</small>` : graph('network', 0)}</article>`;
  return [['CPU do Player', cpu, 'cpu', 100], ['Memória', memory, 'memory', 100],
    ['Espaço livre', bytes(t.storageAvailableBytes), null, 0]]
    .map(([label, value, key, max]) => `<article class="remote-metric"><small>${tr(label)}</small><strong>${escapeHtml(value)}</strong>${key ? graph(key, max) : ''}</article>`).join('') + networkCard;
}

function openRemoteTools(orgId, screenId) {
  const isMcpAccountModal = !screenId;
  if (!isMcpAccountModal && !orgId) return;
  const tr = translateText;
  const base = orgId ? '/api/remote/organizations/' + encodeURIComponent(orgId) : '';
  const tokenBase = isMcpAccountModal ? '/api/remote/mcp/tokens' : base + '/agent-token';
  const screen = screenId ? base + '/screens/' + encodeURIComponent(screenId) : '';
  const dialog = document.createElement('dialog');
  dialog.className = 'remote-tools-dialog';
  dialog.innerHTML = `<header><h2>${tr(screenId ? 'Ferramentas remotas' : 'Conexão MCP')}</h2><button type="button" data-remote-close>${tr('Fechar')}</button></header>
    ${screenId ? `<nav class="remote-tools-tabs" aria-label="${tr('Ferramentas remotas')}">${[['overview','Visão geral','▦'],['shell','Shell de diagnóstico','›_'],['logs','Histórico de comandos','≡']].map(([id,label,icon]) => `<button type="button" data-remote-tab="${id}"><span class="remote-tab-icon" aria-hidden="true">${icon}</span>${tr(label)}</button>`).join('')}</nav>` : ''}
    <section data-remote-panel="overview"><p data-remote-summary></p><button type="button" data-remote-toggle></button><div class="remote-metrics" data-remote-metrics></div></section>
    <section data-remote-panel="logs" hidden><div class="remote-log-heading"><h3>${tr('Histórico de comandos')}</h3><p>${tr('Comandos recentes enviados pelo Studio.')}</p></div>
      <p class="remote-log-note">${tr('Os logs internos do Android permanecem no dispositivo. Aqui aparecem os comandos do Studio.')}</p>
      <label class="remote-log-filter">${tr('Todos os estados')} <select data-remote-log-filter><option value="">${tr('Todos os estados')}</option>${[['PENDING','Pendente'],['DISPATCHED','Enviado'],['COMPLETED','Concluído'],['CANCELLED','Cancelado'],['EXPIRED','Expirado']].map(([key,label]) => `<option value="${key}">${tr(label)}</option>`).join('')}</select></label>
      <div data-remote-logs class="remote-log-list" aria-live="polite"></div></section>
    <section data-remote-panel="shell" hidden><p>${tr('Comandos: status, memory, storage, network, refresh.')}</p>
      <pre class="remote-tools-console" aria-live="polite"></pre><form data-remote-command><input name="command" autocomplete="off" aria-label="${tr('Enviar comando')}" placeholder="status" required><button>${tr('Enviar comando')}</button></form></section>
      <section data-remote-panel="mcp" hidden><p data-remote-mcp-desc>${tr(state.user?.role === 'SUPER_ADMIN' ? 'O token MCP é da sua conta de Super Admin e acessa todas as empresas ativas, independentemente de qual empresa esteja selecionada.' : 'O token MCP é da sua conta e respeita automaticamente todas as empresas e permissões do seu usuário.')}</p><div class="remote-mcp-address"><span class="remote-mcp-address-label">${tr('Endereço')}</span><div class="remote-mcp-address-field"><code data-remote-mcp-endpoint>${escapeHtml(location.origin + '/api/mcp')}</code><button type="button" data-remote-copy-endpoint><span data-remote-copy-label aria-live="polite">${tr('Copiar')}</span></button></div></div>
      <label class="remote-scope" data-remote-scope-wrap="write"><input type="checkbox" data-remote-write> ${tr('Permitir criar e editar campanhas')}</label>
      <label class="remote-scope" data-remote-scope-wrap="publish"><input type="checkbox" data-remote-publish disabled> ${tr('Permitir publicar em telas')}</label>
        <label class="remote-scope" data-remote-scope-wrap="insights"><input type="checkbox" data-remote-insights> ${tr('Permitir relatórios, localização e diagnósticos')}</label>
        <label class="remote-scope" data-remote-scope-wrap="device-command" ${state.user?.organizationRole === 'EDITOR' && state.user?.role !== 'SUPER_ADMIN' ? 'hidden' : ''}><input type="checkbox" data-remote-device-command> ${tr('Permitir comandos remotos')}</label>
        <label class="remote-scope" data-remote-scope-wrap="organizations" ${state.user?.role !== 'SUPER_ADMIN' && state.user?.organizationRole === 'EDITOR' ? 'hidden' : ''}><input type="checkbox" data-remote-organizations> ${tr('Permitir criar, editar e excluir empresas')}</label>
        <details><summary>${tr('Restringir ferramentas por token')}</summary>
          <label class="remote-scope"><input type="checkbox" data-remote-restrict> ${tr('Usar somente as ferramentas selecionadas')}</label>
          <div data-remote-catalog></div></details>
      <div class="remote-token-footer">
        <button type="button" class="btn btn-primary" data-remote-token-create>${tr('Gerar token')}</button>
        <div data-remote-tokens class="remote-token-list"></div>
      </div>
      <div data-remote-token-secret hidden><p>${tr('Copie o token agora. Ele será exibido apenas uma vez.')}</p><div class="remote-token-copy-row"><input readonly aria-label="Token"><button type="button" data-remote-copy>${tr('Copiar')}</button></div></div></section>
    <p data-remote-error role="alert"></p>`;
  document.body.append(dialog);
  const q = selector => dialog.querySelector(selector);
  const post = (url, body = {}) => request(url, { method: 'POST', body: JSON.stringify(body) });
  let enabled = false, tab = 'overview', closed = false, loading = false;
  let copyFeedbackTimer;
  const pending = new Map(), seen = new Set();
  let lastCommands = [], logSignature = '';
  function renderLogs() {
    const filter = q('[data-remote-log-filter]')?.value || '';
    const commands = lastCommands.map(cmd => ({ ...cmd, displayStatus: ['PENDING','DISPATCHED'].includes(cmd.status) && Date.parse(cmd.expires_at) < Date.now() ? 'EXPIRED' : cmd.status }));
    const signature = JSON.stringify([commands, filter]);
    if (signature === logSignature) return;
    logSignature = signature;
    const list = q('[data-remote-logs]'); if (!list) return;
    const expanded = new Set([...list.querySelectorAll('details[open]')].map(el => el.dataset.commandId));
    const labels = { PENDING: 'Pendente', DISPATCHED: 'Enviado', COMPLETED: 'Concluído', CANCELLED: 'Cancelado', EXPIRED: 'Expirado' };
    list.innerHTML = commands.filter(cmd => !filter || cmd.displayStatus === filter).map(cmd =>
      `<article class="remote-log-entry"><div><strong>${escapeHtml(cmd.command)}</strong><time>${escapeHtml(new Date(cmd.created_at).toLocaleString())}</time></div>
      <span class="remote-log-status" data-status="${escapeHtml(cmd.displayStatus)}">${tr(labels[cmd.displayStatus] || 'Falha na operação')}</span>
      ${cmd.result ? `<details data-command-id="${escapeHtml(cmd.id)}" ${expanded.has(cmd.id) ? 'open' : ''}><summary>${tr('Ver resultado')}</summary><pre>${escapeHtml(JSON.stringify(cmd.result, null, 2))}</pre></details>` : ''}</article>`
    ).join('') || `<p class="remote-log-empty">${tr('Nenhum comando registrado.')}</p>`;
  }
  q('[data-remote-log-filter]')?.addEventListener('change', renderLogs);
  q('[data-remote-write]').addEventListener('change', event => {
    const publish = q('[data-remote-publish]');
    publish.disabled = !event.target.checked;
    if (publish.disabled) publish.checked = false;
  });
  const consoleLine = value => { const box = q('.remote-tools-console'); box.textContent += value + '\n'; box.scrollTop = box.scrollHeight; };
  const fail = () => { if (!closed) q('[data-remote-error]').textContent = tr('Falha na operação'); };
  function selectTab(value) {
    tab = value;
    dialog.querySelectorAll('[data-remote-panel]').forEach(el => { el.hidden = el.dataset.remotePanel !== value; });
    dialog.querySelectorAll('[data-remote-tab]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.remoteTab === value)));
    if (value === 'mcp') void loadTokens();
  }
  async function refresh() {
    if (loading || closed) return;
    loading = true;
    try {
      const data = await request(screen);
      if (closed) return;
      enabled = data.enabled;
      lastCommands = data.commands || []; renderLogs();
      q('[data-remote-summary]').textContent = data.reportedAt ? tr('Última atualização') + ': ' + new Date(data.reportedAt).toLocaleString() : tr('Sem dados do Player');
      q('[data-remote-toggle]').textContent = tr(enabled ? 'Desativar acesso remoto' : 'Ativar acesso remoto');
      q('[data-remote-metrics]').innerHTML = data.enabled ? remoteMetricsMarkup(data.telemetry, data.samples) : '';
      q('[data-remote-command] button').disabled = !enabled;
      for (const cmd of data.commands || []) {
        if (!pending.has(cmd.id) || seen.has(cmd.id)) continue;
        if (cmd.status === 'COMPLETED') { consoleLine(cmd.command + '\n' + JSON.stringify(cmd.result, null, 2)); seen.add(cmd.id); }
        else if (['CANCELLED'].includes(cmd.status) || Date.parse(cmd.expires_at) < Date.now()) {
          consoleLine(tr('Comando expirado ou cancelado')); seen.add(cmd.id);
        }
      }
    } catch { fail(); } finally { loading = false; }
  }
  async function loadTokens() {
    try {
      const data = await request(tokenBase);
      if (closed) return;
      if (data.capabilities) {
        const cap = data.capabilities;
        const toggleScope = (key, allowed) => {
          const wrap = q(`[data-remote-scope-wrap="${key}"]`);
          if (!wrap) return;
          wrap.hidden = !allowed;
          if (!allowed) {
            const input = wrap.querySelector('input[type="checkbox"]');
            if (input) input.checked = false;
          }
        };
        toggleScope('write', cap.canWrite);
        toggleScope('publish', cap.canPublish);
        toggleScope('insights', cap.canInsights);
        toggleScope('device-command', cap.canDeviceCommand);
        toggleScope('organizations', cap.canManageOrgs);
      }
      const catalog = q('[data-remote-catalog]');
      if (!catalog.childElementCount) for (const name of data.toolCatalog || []) {
        const label = document.createElement('label'), input = document.createElement('input');
        label.className = 'remote-scope'; input.type = 'checkbox'; input.value = name;
        label.append(input, document.createTextNode(name)); catalog.append(label);
      }
      const list = q('[data-remote-tokens]'); list.replaceChildren();
      const tokens = data.tokens || [];
      if (!tokens.length) return;
      const row = document.createElement('div'), button = document.createElement('button');
      row.className = 'remote-token-row';
      let selected = tokens[0];
      button.type = 'button'; button.textContent = tr('Revogar');
      button.onclick = async () => {
        button.disabled = true;
        try { await post(tokenBase + '/' + encodeURIComponent(selected.id) + '/revoke'); await loadTokens(); }
        catch { button.disabled = false; fail(); }
      };
      row.append(button);
      if (tokens.length === 1) {
        const time = document.createElement('time');
        time.dateTime = selected.created_at;
        time.textContent = new Date(selected.created_at).toLocaleString();
        row.append(time);
      } else {
        const dates = document.createElement('select');
        dates.setAttribute('aria-label', tr('Token'));
        tokens.forEach(token => {
          const option = document.createElement('option');
          option.value = token.id;
          option.textContent = new Date(token.created_at).toLocaleString();
          dates.append(option);
        });
        dates.onchange = () => { selected = tokens.find(token => token.id === dates.value) || tokens[0]; };
        row.append(dates);
      }
      list.append(row);
    } catch { fail(); }
  }
  dialog.addEventListener('click', async event => {
    const target = event.target.closest('button'); if (!target) return;
    try {
      if (target.hasAttribute('data-remote-close')) dialog.close();
      else if (target.dataset.remoteTab) selectTab(target.dataset.remoteTab);
      else if (target.hasAttribute('data-remote-toggle')) { await post(screen + '/settings', { enabled: !enabled }); await refresh(); }
      else if (target.hasAttribute('data-remote-token-create')) {
        const scopes = ['read'];
        if (q('[data-remote-write]').checked) scopes.push('campaigns:write');
        if (q('[data-remote-publish]').checked) scopes.push('campaigns:publish');
        if (q('[data-remote-device-command]').checked) scopes.push('devices:command');
        if (q('[data-remote-organizations]')?.checked) scopes.push('organizations:manage');
          if (q('[data-remote-insights]').checked) scopes.push('insights:read');
          const tools = q('[data-remote-restrict]').checked
            ? [...dialog.querySelectorAll('[data-remote-catalog] input:checked')].map(input => input.value) : undefined;
          const data = await post(tokenBase, { scopes, tools });
        if (closed) return;
        q('[data-remote-token-secret] input').value = data.token; q('[data-remote-token-secret]').hidden = false; await loadTokens();
      } else if (target.hasAttribute('data-remote-copy-endpoint')) {
        await navigator.clipboard.writeText(q('[data-remote-mcp-endpoint]')?.textContent?.trim() || (location.origin + '/api/mcp'));
        if (closed) return;
        clearTimeout(copyFeedbackTimer);
        const label = target.querySelector('[data-remote-copy-label]');
        label.textContent = tr('Copiado');
        target.classList.add('is-copied');
        copyFeedbackTimer = setTimeout(() => { label.textContent = tr('Copiar'); target.classList.remove('is-copied'); }, 1000);
      } else if (target.hasAttribute('data-remote-copy')) {
        await navigator.clipboard.writeText(q('[data-remote-token-secret] input').value);
        if (closed) return;
        clearTimeout(copyFeedbackTimer);
        target.textContent = tr('Copiado');
        copyFeedbackTimer = setTimeout(() => { target.textContent = tr('Copiar'); }, 1000);
      }
    } catch { fail(); }
  });
  q('[data-remote-command]').addEventListener('submit', async event => {
    event.preventDefault();
    const input = event.currentTarget.elements.command, command = input.value.trim().toLowerCase();
    if (!['status','memory','storage','network','refresh'].includes(command)) { consoleLine(tr('Comando não permitido')); return; }
    try {
      const data = await post(screen + '/commands', { command });
      pending.set(data.id, command); input.value = ''; consoleLine('> ' + command + '\n' + tr('Aguardando resposta')); await refresh();
    } catch { fail(); }
  });
  const timer = screenId ? setInterval(() => void refresh(), 3000) : null;
  dialog.addEventListener('close', () => { closed = true; clearInterval(timer); clearTimeout(copyFeedbackTimer); q('[data-remote-token-secret] input').value = ''; dialog.remove(); }, { once: true });
  selectTab(screenId ? tab : 'mcp'); dialog.showModal(); if (screenId) void refresh();
}

function canConfigureMcp() {
  return Boolean(state.user && (state.user.role === 'SUPER_ADMIN' || state.user.role === 'TENANT_ADMIN'));
}

const mcpProfileSection = document.querySelector('[data-profile-menu-section="company"]');
if (mcpProfileSection) {
  const item = document.createElement('button');
  item.type = 'button'; item.className = 'profile-menu-item'; item.hidden = true;
  item.dataset.action = 'open-mcp-config'; item.setAttribute('role', 'menuitem');
  item.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 12h8M7 7l-3 3a3 3 0 0 0 4 4l3-3M17 17l3-3a3 3 0 0 0-4-4l-3 3"/></svg><span>${translateText('Conexão MCP')}</span>`;
  mcpProfileSection.append(item);
}

document.getElementById('userProfileTrigger')?.addEventListener('click', () => {
  const item = document.querySelector('[data-action="open-mcp-config"]');
  const section = item?.closest('[data-profile-menu-section="company"]');
  if (item) {
    item.hidden = !canConfigureMcp();
    const label = item.querySelector('span');
    if (label) label.textContent = translateText('Conexão MCP');
  }
  if (section) section.classList.toggle('hidden', !canConfigureMcp() && !canAccessTecPlayStore());
});
document.getElementById('userProfileMenu')?.addEventListener('click', event => {
  if (!event.target.closest('[data-action="open-mcp-config"]')) return;
  event.preventDefault();
  if (!canConfigureMcp()) return;
  document.getElementById('userProfileMenu')?.classList.remove('is-open');
  document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false');
  openRemoteTools(null, null);
});
document.getElementById('content').addEventListener('click', event => {
  const button = event.target.closest('[data-action="terminal-remote-tools"]');
  if (button) openRemoteTools(button.dataset.orgId, button.dataset.id);
});
