async function uploadNewsLogo(file) { const form = new FormData(); form.append('file', file); const response = await fetch(tabUrl('/api/org/news/logo'), { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() }); const body = await response.json().catch(() => ({})); if (!response.ok || body.success === false) { const error = new Error(body.message || CLIENT_ERROR_MESSAGE); error.status = response.status; error.code = body.code; throw error; } return body.assets || []; }
async function loadOrganizations() { const data = await requestCached('/api/org/children'); const canManage = state.user?.role === 'SUPER_ADMIN' || state.user?.organizationRole === 'ADMIN' || (state.user?.role === 'TENANT_ADMIN' && !state.user?.organizationRole); return `<div class="view-header"><div><h2>Empresas vinculadas</h2><p>Empresas vinculadas do seu escopo TecPlay</p></div><button class="btn btn-primary" data-action="new-organization">${icon('plus')}Nova empresa</button></div><section class="panel"><div class="panel-header"><h3>Empresas</h3><small>${countLabel(data.organizations.length, 'registro', 'registros')}</small></div>${data.organizations.length ? `<div class="table-wrap"><table><thead><tr><th>Empresa</th><th>Licenças</th><th>Em uso</th><th>Usuários</th><th>Ações</th></tr></thead><tbody>${data.organizations.map((o) => `<tr><td><strong>${escapeHtml(o.name)}</strong><br>${badge(o.status)}</td><td>${o.total_licenses || 0}</td><td>${o.used_licenses || 0}</td><td>${o.users || 0}</td><td><div class="actions table-actions organization-actions"><button class="btn btn-secondary icon-btn" title="Abrir empresa" aria-label="Abrir empresa" data-action="organization-detail" data-id="${o.id}" data-name="${escapeHtml(o.name)}">${icon('folderOpen')}</button>${canManage ? `${o.status === 'SUSPENDED' ? `<button class="btn btn-secondary icon-btn" title="Reativar empresa" aria-label="Reativar empresa" data-action="reactivate-organization" data-id="${o.id}" data-name="${escapeHtml(o.name)}">${icon('play')}</button>` : `<button class="btn btn-danger icon-btn" title="Suspender empresa" aria-label="Suspender empresa" data-action="suspend-organization" data-id="${o.id}" data-name="${escapeHtml(o.name)}">${icon('pause')}</button>`}<button class="btn btn-ghost icon-btn" title="Editar empresa" aria-label="Editar empresa" data-action="edit-organization" data-id="${o.id}" data-name="${escapeHtml(o.name)}">${icon('edit')}</button><button class="btn btn-danger icon-btn" title="Excluir empresa" aria-label="Excluir empresa" data-action="delete-organization" data-id="${o.id}" data-name="${escapeHtml(o.name)}">${icon('trash')}</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nenhuma empresa vinculada.</div>'}</section>`; }
async function loadOrganizationDetail(orgId, orgName, tab='summary') { const data=await Promise.all([request(`/api/organizations/${orgId}/licenses`),request(`/api/organizations/${orgId}/users`),request(`/api/organizations/${orgId}/entitlements`),request(`/api/organizations/${orgId}/permissions`),request(`/api/organizations/${orgId}/audit`)]); const licenses=data[0].licenses, users=data[1].users, modules=data[2].entitlements, permissions=data[3].permissions, audit=data[4].audit; const moduleCatalog=['Imagem','Vídeo','Instagram','YouTube','Google Drive','TikTok','RSS','Relatórios']; const permissionCatalog=['conteúdo:visualizar','conteúdo:criar','conteúdo:editar','conteúdo:excluir','YouTube:visualizar','Instagram:visualizar','Drive:visualizar','usuários:visualizar','relatórios:visualizar','licenças:visualizar','telas:visualizar','Players:visualizar']; const moduleRows=moduleCatalog.map(feature=>modules.find(x=>x.feature===feature)||{feature,enabled:false}); const permissionRows=permissionCatalog.map(permission=>permissions.find(x=>x.permission===permission)||{permission,enabled:false}); const labels={summary:'Resumo',licenses:'Licenças',terminals:'Telas',players:'Players',users:'Usuários',modules:'Módulos',permissions:'Permissões',audit:'Auditoria'}; let body=''; if(tab==='licenses') body=licenseTable(licenses,false); else if(tab==='users') body='<div class="table-wrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Role</th><th>Status</th></tr></thead><tbody>'+users.map(u=>'<tr><td>'+escapeHtml(u.name)+'</td><td>'+escapeHtml(u.email)+'</td><td>'+escapeHtml(u.role)+'</td><td>'+badge(u.status)+'</td></tr>').join('')+'</tbody></table></div>'; else if(tab==='modules') body='<div class="actions"><button class="btn btn-secondary">Habilitar todos</button><button class="btn btn-ghost">Desabilitar todos</button></div><div class="detail-list">'+moduleRows.map(x=>detailRow(x.feature,badge(x.enabled?'ACTIVE':'SUSPENDED'))).join('')+'</div>'; else if(tab==='permissions') body='<div class="actions"><button class="btn btn-secondary">Habilitar todos</button><button class="btn btn-ghost">Desabilitar todos</button></div><div class="detail-list">'+permissionRows.map(x=>detailRow(x.permission,badge(x.enabled?'ACTIVE':'SUSPENDED'))).join('')+'</div>'; else if(tab==='audit') body='<div class="table-wrap"><table><thead><tr><th>Data</th><th>Ação</th><th>Entidade</th><th>Motivo</th></tr></thead><tbody>'+audit.map(a=>'<tr><td>'+date(a.created_at)+'</td><td>'+escapeHtml(a.action)+'</td><td>'+escapeHtml(a.entity_type)+'</td><td>'+escapeHtml(a.reason||'—')+'</td></tr>').join('')+'</tbody></table></div>'; else if(tab==='terminals'||tab==='players') body='<div class="empty">Nenhuma tela nesta empresa.</div>'; else body='<div class="cards">'+statCard('Licenças alocadas',licenses.length,'blue','licenses')+statCard('Disponíveis',licenses.filter(l=>l.status==='AVAILABLE').length,'green','overview')+statCard('Usuários',users.length,'purple','customers')+statCard('Players',0,'amber','terminals')+'</div>'; const nav=Object.keys(labels); return '<div class="view-header organization-detail-header"><div class="detail-title"><h2>'+escapeHtml(orgName)+'</h2><p>Empresa selecionada: '+escapeHtml(orgName)+' · escopo organizacional</p></div><button class="btn btn-ghost back-link organization-back-link" data-action="back-to-clients">← Voltar</button></div><div class="tabs">'+nav.map(x=>'<button class="btn '+(tab===x?'btn-primary':'btn-ghost')+'" data-action="organization-tab" data-id="'+orgId+'" data-name="'+escapeHtml(orgName)+'" data-tab="'+x+'">'+labels[x]+'</button>').join('')+'</div><section class="panel"><div class="panel-header"><h3>'+labels[tab]+'</h3></div>'+body+'</section>'; }

function activationTable(activations, admin) { if (!activations.length) return `<div class="empty"><strong>Nenhuma tela aguardando ativação</strong>Quando uma TV solicitar acesso, ela aparecerá aqui.</div>`; return `<div class="table-wrap"><table><thead><tr><th>Código</th><th>Dispositivo</th>${admin ? '<th>Empresa</th>' : ''}<th>Criada em</th><th>Expira em</th><th>Status</th>${!admin ? '<th>Ações</th>' : ''}</tr></thead><tbody>${activations.map((a) => `<tr><td><strong class="activation-code">${escapeHtml(a.activation_code)}</strong></td><td>${escapeHtml(a.manufacturer)} · ${escapeHtml(a.model)}<br><small class="muted-copy">${escapeHtml(a.device_uuid)}</small></td>${admin ? `<td>${escapeHtml(a.customer_name || 'Aguardando empresa')}</td>` : ''}<td>${date(a.created_at)}</td><td>${date(a.expires_at)}</td><td>${badge(a.status)}</td>${!admin ? `<td>${a.status === 'PENDING' ? `<button class="btn btn-primary" data-action="activate-request" data-code="${escapeHtml(a.activation_code)}">${icon('activations')}Ativar</button>` : '—'}</td>` : ''}</tr>`).join('')}</tbody></table></div>`; }
async function loadActivations() {
  const admin = state.user.role === 'SUPER_ADMIN';
  const data = await requestCached(admin ? '/api/admin/activations' : '/api/studio/activations');
  const action = admin ? '' : `<button class="btn btn-primary" type="button" data-action="activate-screen">${icon('monitor')}Ativar tela</button>`;
  return `<div class="view-header"><div><h2>Ativações</h2><p>Códigos temporários de ativação</p></div>${action}</div><section class="panel"><div class="panel-header"><h3>Solicitações recentes</h3><small>código válido por 15 minutos</small></div>${activationTable(data.activations, admin)}</section>`;
}

const ORGANIZATION_ACCESS = { modules: [{ key: 'image', label: 'Imagem' }, { key: 'video', label: 'Vídeo' }, { key: 'instagram', label: 'Instagram' }, { key: 'youtube', label: 'YouTube' }, { key: 'google_drive', label: 'Google Drive' }, { key: 'tiktok', label: 'TikTok' }, { key: 'rss', label: 'RSS' }, { key: 'reports', label: 'Relatórios' }], permissions: [{ key: 'content.view', label: 'Conteúdo: visualizar' }, { key: 'content.create', label: 'Conteúdo: criar' }, { key: 'content.edit', label: 'Conteúdo: editar' }, { key: 'content.delete', label: 'Conteúdo: excluir' }, { key: 'youtube.view', label: 'YouTube: visualizar' }, { key: 'instagram.view', label: 'Instagram: visualizar' }, { key: 'drive.view', label: 'Google Drive: visualizar' }, { key: 'users.view', label: 'Usuários: visualizar' }, { key: 'reports.view', label: 'Relatórios: visualizar' }, { key: 'licenses.view', label: 'Licenças: visualizar' }, { key: 'terminals.view', label: 'Telas: visualizar' }, { key: 'players.view', label: 'Players: visualizar' }] };
const baseLoadOrganizationDetail = loadOrganizationDetail;
loadOrganizationDetail = async function loadOrganizationDetailWithAccessCatalog(orgId, orgName, tab = 'summary') { const html = await baseLoadOrganizationDetail(orgId, orgName, tab); const catalog = ORGANIZATION_ACCESS[tab]; if (!catalog) return html; const resource = tab === 'modules' ? 'entitlements' : 'permissions'; const data = await request(`/api/organizations/${encodeURIComponent(orgId)}/${resource}`); const field = tab === 'modules' ? 'feature' : 'permission'; const values = data[resource] || []; const rows = catalog.map(item => { const current = values.find(value => value[field] === item.key); return detailRow(item.label, badge(current?.enabled ? 'ACTIVE' : 'SUSPENDED')); }).join(''); const panelStart = html.lastIndexOf('<section class="panel">'); const action = tab === 'modules' ? 'modules' : 'permissions'; const title = tab === 'modules' ? 'Módulos' : 'Permissões'; const panel = `<section class="panel organization-access-panel"><div class="panel-header"><div><h3>${title}</h3><small>Controle o acesso disponível para esta empresa.</small></div></div><div class="actions organization-access-actions"><button class="btn btn-secondary" data-action="${action}-all">Habilitar todos</button><button class="btn btn-ghost" data-action="${action}-none">Desabilitar todos</button><button class="btn btn-primary" data-action="${action}-save">Salvar</button></div><div class="detail-list organization-access-list">${rows}</div></section>`; return panelStart >= 0 ? `${html.slice(0, panelStart)}${panel}` : html; };

const AUDIT_ENTITY_LABELS = { LICENSE: 'Licença', MEMBERSHIP: 'Usuário', ORGANIZATION: 'Empresa', TERMINAL: 'Tela', DEVICE: 'Dispositivo', MEDIA_ASSET: 'Arquivo', PLAYLIST: 'Playlist', WHITE_LABEL: 'Personalização', ANDROID_BUILD: 'Versão do aplicativo' };
function auditEntityLabel(entity) { return AUDIT_ENTITY_LABELS[entity] || String(entity || '—').replace(/_/g, ' ').toLowerCase().replace(/^./, value => value.toUpperCase()); }
function auditReasonLabel(reason) { return ({ PAYMENT_OVERDUE: 'Pagamento em atraso', ADMINISTRATIVE: 'Administrativo', CONTRACT_ENDED: 'Contrato encerrado', OTHER: 'Outro', TERMINAL_REACTIVATION: 'Reativação da tela' })[reason] || reason || '—'; }
const baseLoadOrganizationDetailWithAccessCatalog = loadOrganizationDetail;
loadOrganizationDetail = async function loadOrganizationDetailWithAuditLabels(orgId, orgName, tab = 'summary') { const html = await baseLoadOrganizationDetailWithAccessCatalog(orgId, orgName, tab); if (tab !== 'audit') return html; const data = await request(`/api/organizations/${encodeURIComponent(orgId)}/audit`); const rows = (data.audit || []).map(item => `<tr><td>${date(item.created_at)}</td><td>${auditBadge(item.action)}</td><td>${escapeHtml(auditEntityLabel(item.entity_type))}</td><td>${escapeHtml(auditReasonLabel(item.reason))}</td></tr>`).join(''); const panelStart = html.lastIndexOf('<section class="panel">'); const panel = `<section class="panel organization-audit-panel"><div class="panel-header"><div><h3>Auditoria</h3><small>Histórico das ações desta empresa.</small></div></div>${rows ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Ação</th><th>Entidade</th><th>Motivo</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">Nenhuma ação registrada para esta empresa.</div>'}</section>`; return panelStart >= 0 ? `${html.slice(0, panelStart)}${panel}` : html; };
const baseLoadOrganizationDetailWithAuditLabels = loadOrganizationDetail;
loadOrganizationDetail = async function loadOrganizationDetailWithUserActions(orgId, orgName, tab = 'summary') { const html = await baseLoadOrganizationDetailWithAuditLabels(orgId, orgName, tab); if (tab !== 'users') return html; const data = await request(`/api/organizations/${encodeURIComponent(orgId)}/users`); const rows = (data.users || []).map(user => `<tr><td>${escapeHtml(user.name)}</td><td>${escapeHtml(user.email)}</td><td>${escapeHtml(user.role)}</td><td><span class="organization-user-status">${badge(user.status)}</span></td><td><button type="button" class="btn btn-ghost organization-user-edit-button" title="Editar usuário" aria-label="Editar usuário" data-action="target-edit-user" data-id="${escapeHtml(user.id)}" data-name="${escapeHtml(user.name)}" data-email="${escapeHtml(user.email)}" data-role="${escapeHtml(user.role)}" data-status="${escapeHtml(user.status)}">${icon('edit')}Editar</button></td></tr>`).join(''); const panelStart = html.lastIndexOf('<section class="panel">'); const panel = `<section class="panel"><div class="panel-header"><h3>Usuários</h3></div>${rows ? `<div class="table-wrap"><table class="organization-users-table"><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Status</th><th>Ações</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">Nenhum usuário cadastrado.</div>'}</section>`; return panelStart >= 0 ? `${html.slice(0, panelStart)}${panel}` : html; };

async function loadContentExposureReport() { const admin = state.user.role === 'SUPER_ADMIN'; const endpoint = admin ? '/api/admin/reports/playback' : '/api/studio/reports/playback'; const query = new URLSearchParams(); if (admin && state.organizationId) query.set('organizationId', state.organizationId); if (state.reportFilters.from) query.set('from', state.reportFilters.from); if (state.reportFilters.to) query.set('to', state.reportFilters.to); const data = await requestCached(`${endpoint}${query.toString() ? `?${query}` : ''}`); state.reportData = data; const summary = data.summary || {}; const total = Number(summary.total_plays || 0); const contents = Number(summary.unique_assets || 0); const players = Number(summary.unique_terminals || 0); const rows = (data.content || []).slice().sort((a,b) => Number(b.play_count || 0) - Number(a.play_count || 0)).slice(0, 10).map((row) => `<tr><td><strong>${escapeHtml(row.original_filename)}</strong></td><td>${row.play_count || 0}</td><td>${row.terminal_count || 0}</td></tr>`).join(''); const metric = (symbol, value, label) => `<div class="content-report-metric"><span>${icon(symbol)}</span><strong>${value}</strong><small>${label}</small></div>`; return `<div class="content-report-page"><div class="content-report-header"><div><span class="eyebrow">RELATÓRIO</span><h2>Exibição de Conteúdo</h2></div><div class="content-report-export"><button class="btn btn-ghost" data-action="reports-export" data-report-export-format="csv">${icon('download')} CSV</button><button class="btn btn-ghost" data-action="reports-export" data-report-export-format="pdf">${icon('reportPdf')} PDF</button></div></div><div class="content-report-layout"><aside class="content-report-filters panel"><strong>PERÍODO</strong><div class="content-report-dates"><input type="date" data-report-filter="from" value="${escapeHtml(state.reportFilters.from)}"><input type="date" data-report-filter="to" value="${escapeHtml(state.reportFilters.to)}"></div><div class="content-report-presets"><button>Hoje</button><button>7 dias</button><button class="is-active">30 dias</button><button>90 dias</button><button>Este mês</button><button>Mês passado</button></div><strong class="content-report-filter-title">FILTRAR POR</strong>${['Tela','Conteúdo','Playlist','Canal'].map((label) => `<button class="content-report-filter-row" type="button">${icon('eye')}<span>${label}</span><b>⌄</b></button>`).join('')}<button class="content-report-clear" type="button">Limpar filtros ↻</button></aside><main class="content-report-main"><div class="content-report-status"><i></i>${total} exibições · atualizado agora</div><div class="content-report-metrics">${metric('eye', total, 'exibições no período')}${metric('image', contents, 'conteúdos exibidos')}${metric('chart', players, 'média por dia com exibição')}${metric('refresh', '—', 'dia de pico')}</div><div class="content-report-chart-grid"><section class="panel content-report-chart"><div class="panel-header"><h3>${icon('chart')} Exibições por dia</h3><small>BARRAS + MÉDIA MÓVEL DE 7 DIAS</small></div><div class="content-report-empty">${icon('eye')}<span>${total ? `${total} exibições registradas no período.` : 'Nenhuma exibição no período e filtros escolhidos.'}</span></div></section><section class="panel content-report-chart"><div class="panel-header"><h3>${icon('tag')} Por etiqueta</h3><small>10 MAIORES</small></div><div class="content-report-empty">${icon('tag')}<span>Nenhuma etiqueta registrada no período.</span></div></section></div><section class="panel content-report-ranking"><div class="panel-header"><h3>${icon('list')} Ranking de conteúdos</h3><small>MAIS EXIBIDOS PRIMEIRO</small></div>${rows ? `<div class="table-wrap"><table><thead><tr><th>Conteúdo</th><th>Exibições</th><th>Players</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="content-report-empty">Nenhuma exibição no período e filtros escolhidos.</div>'}</section></main></div></div>`; }
function reportExportLines() {
  const data = state.reportData || {}; const summary = data.summary || {}; const t = translateText;
  const organization = document.querySelector('[data-report-organization] option:checked')?.textContent?.trim() || state.user?.organizationName || (currentLanguage() === 'en' ? 'My company' : currentLanguage() === 'es' ? 'Mi empresa' : 'Minha empresa');
  const asset = document.querySelector('[data-exposure-filter="assetId"] option:checked')?.textContent?.trim() || document.querySelector('[data-report-asset] option:checked')?.textContent?.trim() || t('Todos os arquivos');
  const rangeSeparator = currentLanguage() === 'en' ? 'to' : currentLanguage() === 'es' ? 'hasta' : 'até';
  const selectedFilters = [...document.querySelectorAll('[data-exposure-filter]')].filter(el => el.value).map(el => el.closest('label')?.querySelector('span')?.textContent?.trim() + ': ' + el.selectedOptions[0].textContent.trim());
  const lines = [t('RELATÓRIO DE REPRODUÇÕES'), `${t('Empresa')}: ${organization}`, `${t('Arquivo')}: ${asset}`, `${t('Período')}: ${state.reportFilters.from || '—'} ${rangeSeparator} ${state.reportFilters.to || '—'}`, '', `${t('Reproduções')}: ${summary.total_plays || 0} | ${t('Conteúdos')}: ${summary.unique_assets || 0} | ${t('Players')}: ${summary.unique_terminals || 0}`];
  if (selectedFilters.length) lines.splice(4, 0, ...selectedFilters);
  lines.push(t('Fuso horário: America/Sao_Paulo'), t('Exibições por dia (Brasília)'));
  for (const day of data.days || []) lines.push(day.day + ': ' + day.play_count);
  lines.push('', t('RESUMO POR CONTEÚDO'));
  if (data.content?.length) data.content.forEach((row) => lines.push(`${row.original_filename} · ${t(row.media_type)} · ${row.play_count} ${t('reproduções')} · ${row.terminal_count} ${t('players')}`)); else lines.push(t('Nenhuma reprodução registrada no período.'));
  lines.push('', t('HORÁRIOS DAS EXIBIÇÕES')); if ((data.summary?.total_plays || 0) > (data.events?.length || 0)) lines.push(t('O detalhamento está limitado aos últimos 200 eventos.'));
  if (data.events?.length) data.events.forEach((row) => lines.push(`${date(row.played_at)} · ${row.original_filename} · ${row.playlist_name} · ${row.terminal_name} · ${row.device_uuid}`)); else lines.push(t('O player ainda não informou nenhuma exibição.'));
  return lines;
}
function normalizeReportExportText(value) { return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '?'); }
function wrapReportExportLine(value, width = 104) { const text = normalizeReportExportText(value); if (!text) return ['']; const words = text.split(/\s+/); const lines = []; let line = ''; words.forEach((word) => { if (!line) line = word; else if (`${line} ${word}`.length <= width) line += ` ${word}`; else { lines.push(line); line = word; } }); if (line) lines.push(line); return lines; }
function downloadReportBlob(blob, filename) { if (!blob) return; const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename; document.body.appendChild(link); link.click(); window.setTimeout(() => { link.remove(); URL.revokeObjectURL(url); }, 0); }
function downloadReportImage(lines) { const lineHeight = 25; const margin = 54; const canvas = document.createElement('canvas'); canvas.width = 1500; canvas.height = Math.max(720, margin * 2 + lines.length * lineHeight); const context = canvas.getContext('2d'); context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); context.fillStyle = '#0b1730'; context.font = '600 22px Segoe UI, Arial, sans-serif'; const sectionSummary = translateText('RESUMO POR CONTEÚDO'); const sectionTimes = translateText('HORÁRIOS DAS EXIBIÇÕES'); lines.forEach((line, index) => { if (index === 0) { context.font = '700 30px Segoe UI, Arial, sans-serif'; context.fillStyle = '#07152c'; } else if (line === sectionSummary || line === sectionTimes) { context.font = '700 18px Segoe UI, Arial, sans-serif'; context.fillStyle = '#075f92'; } else { context.font = '600 18px Segoe UI, Arial, sans-serif'; context.fillStyle = '#26364d'; } context.fillText(String(line).slice(0, 150), margin, margin + index * lineHeight); }); canvas.toBlob((blob) => downloadReportBlob(blob, `relatorio-reproducoes-${new Date().toISOString().slice(0, 10)}.png`), 'image/png'); }
function pdfEscape(value) { return normalizeReportExportText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); }
function downloadReportPdf(lines) { const wrapped = lines.flatMap((line) => wrapReportExportLine(line)); const pageSize = 52; const pages = []; for (let index = 0; index < wrapped.length; index += pageSize) pages.push(wrapped.slice(index, index + pageSize)); const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']; const pageRefs = []; pages.forEach((page) => { const pageRef = objects.length + 1; const contentRef = pageRef + 1; pageRefs.push(pageRef); const stream = `BT\n/F1 10 Tf\n42 750 Td\n${page.map((line, index) => `${index ? '0 -14 Td ' : ''}(${pdfEscape(line)}) Tj`).join('\n')}\nET`; objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentRef} 0 R >>`); objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`); }); objects[1] = `<< /Type /Pages /Kids [${pageRefs.map((ref) => `${ref} 0 R`).join(' ')}] /Count ${pages.length} >>`; let pdf = '%PDF-1.4\n'; const offsets = [0]; objects.forEach((object, index) => { offsets[index + 1] = pdf.length; pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; }); const xref = pdf.length; pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n `).join('\n')}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`; downloadReportBlob(new Blob([pdf], { type: 'application/pdf' }), `relatorio-reproducoes-${new Date().toISOString().slice(0, 10)}.pdf`); }
function reportCsvCell(value) {
  let text = String(value ?? '');
  if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
function reportCsvDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('sv-SE', {
    timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'
  }).formatToParts(date).map(part => [part.type, part.value]));
  return parts.year+'-'+parts.month+'-'+parts.day+' '+parts.hour+':'+parts.minute+':'+parts.second;
}
function downloadReportCsv() {
  const data = state.reportData || {};
  const rows = [['Conteúdo','Tipo','Reproduções','Players','Primeira exibição','Última exibição'],
    ...(data.content || []).map(row => [row.original_filename,row.media_type,row.play_count,row.terminal_count,
      reportCsvDate(row.first_played_at),reportCsvDate(row.last_played_at)])];
  const csv = rows.map(row => row.map(reportCsvCell).join(';')).join('\r\n');
  downloadReportBlob(new Blob(['\uFEFF'+csv], {type:'text/csv;charset=utf-8'}),
    'relatorio-exibicao-conteudo-'+new Date().toISOString().slice(0,10)+'.csv');
}
function downloadPlaybackReport() { if (!state.reportData) return; const format = document.querySelector('[data-report-format]')?.value || state.reportExportFormat; const lines = reportExportLines(); if (format === 'csv') downloadReportCsv(); else downloadReportPdf(lines); }
async function loadReports() { const admin = state.user.role === 'SUPER_ADMIN'; const scopedOrganization = admin ? state.organizationId : ''; if (scopedOrganization) state.reportOrganizationId = scopedOrganization; let customers = []; if (admin) { customers = (await requestCached('/api/admin/customers')).customers || []; if (!scopedOrganization && state.reportOrganizationId && !customers.some((customer) => `customer-${customer.id}` === state.reportOrganizationId)) state.reportOrganizationId = ''; } let assets = []; if (!admin || state.reportOrganizationId) { const mediaEndpoint = admin ? `/api/admin/media?organizationId=${encodeURIComponent(state.reportOrganizationId)}` : '/api/org/media'; assets = (await requestCached(mediaEndpoint)).assets || []; if (state.reportAssetId && !assets.some((asset) => asset.id === state.reportAssetId)) state.reportAssetId = ''; } else state.reportAssetId = ''; const query = new URLSearchParams(); if (admin && state.reportOrganizationId) query.set('organizationId', state.reportOrganizationId); if (state.reportAssetId) query.set('assetId', state.reportAssetId); if (state.reportFilters.from) query.set('from', state.reportFilters.from); if (state.reportFilters.to) query.set('to', state.reportFilters.to); const endpoint = admin ? '/api/admin/reports/playback' : '/api/studio/reports/playback'; const data = await requestCached(`${endpoint}${query.toString() ? `?${query}` : ''}`); state.reportData = data; const summary = data.summary || {}; const organizationFilter = admin ? `<label class="report-filter-field"><span>Empresa</span><select data-report-organization aria-label="Empresa"><option value="">Todas as empresas</option>${customers.map((customer) => `<option value="customer-${escapeHtml(customer.id)}" ${state.reportOrganizationId === `customer-${customer.id}` ? 'selected' : ''}>${escapeHtml(customer.name)}</option>`).join('')}</select></label>` : ''; const assetPlaceholder = admin && !state.reportOrganizationId ? 'Selecione uma empresa primeiro' : assets.length ? 'Todos os arquivos' : 'Nenhum arquivo disponível'; const assetFilter = `<label class="report-filter-field report-file-filter"><span>Arquivo do relatório</span><select data-report-asset aria-label="Arquivo do relatório" ${admin && !state.reportOrganizationId ? 'disabled' : ''}><option value="">${assetPlaceholder}</option>${assets.map((asset) => `<option value="${escapeHtml(asset.id)}" ${state.reportAssetId === asset.id ? 'selected' : ''}>${escapeHtml(asset.original_filename)} · ${escapeHtml(mediaFileFormat(asset))}</option>`).join('')}</select></label>`; const filters = `<div class="filters report-filters">${organizationFilter}${assetFilter}<label class="report-filter-field"><span>De</span><input type="date" data-report-filter="from" value="${escapeHtml(state.reportFilters.from)}"></label><label class="report-filter-field"><span>Até</span><input type="date" data-report-filter="to" value="${escapeHtml(state.reportFilters.to)}"></label><label class="report-filter-field report-format-filter"><span>Formato</span><select data-report-format aria-label="Formato do relatório"><option value="pdf" ${state.reportExportFormat === 'pdf' ? 'selected' : ''}>PDF</option><option value="image" ${state.reportExportFormat === 'image' ? 'selected' : ''}>Imagem</option></select></label><button class="btn btn-primary" data-action="reports-generate">${icon('refresh')}Gerar relatório</button><button class="btn btn-secondary report-export-button" data-action="reports-export">${icon('download')}Baixar relatório</button></div>`; const contentRows = (data.content || []).map((row) => `<tr><td><strong>${escapeHtml(row.original_filename)}</strong></td><td>${escapeHtml(row.media_type)}</td><td>${row.play_count}</td><td>${row.terminal_count}</td><td>${date(row.first_played_at)}</td><td>${date(row.last_played_at)}</td></tr>`).join(''); const eventRows = (data.events || []).map((row) => `<tr><td>${date(row.played_at)}</td><td><strong>${escapeHtml(row.original_filename)}</strong><br><small>${escapeHtml(row.media_type)}</small></td><td>${escapeHtml(row.playlist_name)}</td><td>${escapeHtml(row.terminal_name)}</td><td><small>${escapeHtml(row.device_uuid)}</small></td></tr>`).join(''); return `<div class="view-header"><div><h2>Relatórios</h2><p>Exibições de conteúdo nos players</p></div></div><section class="panel reports-panel"><div class="panel-header"><div><h3>Reproduções</h3><small>Horários e quantidade de vezes que cada conteúdo foi exibido</small></div></div>${filters}<div class="cards report-metrics">${statCard('Reproduções', summary.total_plays || 0, 'blue', 'play')} ${statCard('Conteúdos', summary.unique_assets || 0, 'green', 'playlists')} ${statCard('Players', summary.unique_terminals || 0, 'purple', 'terminals')}</div></section><section class="panel"><div class="panel-header"><div><h3>Resumo por conteúdo</h3><small>Contagem consolidada no período</small></div></div>${contentRows ? `<div class="table-wrap"><table><thead><tr><th>Conteúdo</th><th>Tipo</th><th>Reproduções</th><th>Players</th><th>Primeira exibição</th><th>Última exibição</th></tr></thead><tbody>${contentRows}</tbody></table></div>` : '<div class="empty">Nenhuma reprodução registrada no período.</div>'}</section><section class="panel"><div class="panel-header"><div><h3>Horários das exibições</h3><small>Últimas passagens registradas</small></div><small>${countLabel(data.events?.length, 'registro', 'registros')}</small></div>${eventRows ? `<div class="table-wrap"><table><thead><tr><th>Horário</th><th>Conteúdo</th><th>Playlist</th><th>Tela</th><th>Dispositivo</th></tr></thead><tbody>${eventRows}</tbody></table></div>` : '<div class="empty">O player ainda não informou nenhuma exibição.</div>'}</section>`; }

async function loadAudit() { const customers = state.user.role === 'SUPER_ADMIN' ? (await requestCached('/api/admin/customers')).customers : []; const query = new URLSearchParams(); if (state.auditFilters.customerId) query.set('customerId', state.auditFilters.customerId); if (state.auditFilters.actionGroup) query.set('actionGroup', state.auditFilters.actionGroup); if (state.auditFilters.action) query.set('action', state.auditFilters.action); const data = await request(`/api/admin/audit${query.toString() ? `?${query}` : ''}`); const t = (text) => escapeHtml(translateText(text)); const auditItems = data.audit || []; const actions = [...new Set(auditItems.map((item) => item.action))].sort(); const filters = `<div class="rpt-filterbar-grid audit-filters"><label class="rpt-field"><span>${t('Empresa')}</span><select data-audit-filter="customerId"><option value="">${t('Todas as empresas')}</option>${customers.map((c) => `<option value="${c.id}" ${state.auditFilters.customerId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}</select></label><label class="rpt-field"><span>${t('Categoria')}</span><select data-audit-filter="actionGroup"><option value="">${t('Todas as ações')}</option>${Object.entries(AUDIT_GROUP_LABELS).map(([value, label]) => `<option value="${value}" ${state.auditFilters.actionGroup === value ? 'selected' : ''}>${escapeHtml(translateText(label))}</option>`).join('')}</select></label><label class="rpt-field"><span>${t('Ação')}</span><select data-audit-filter="action" ${actions.length ? '' : 'disabled'}><option value="">${t('Ação específica')}</option>${actions.map((a) => `<option value="${escapeHtml(a)}" ${state.auditFilters.action === a ? 'selected' : ''}>${escapeHtml(auditActionLabel(a))}</option>`).join('')}</select></label></div>`; const auditRows = auditItems.map((a) => `<tr><td class="report-time-cell rpt-num">${date(a.created_at)}</td><td>${auditBadge(a.action)}</td><td>${escapeHtml(a.customer_name || '—')}</td><td><strong>${escapeHtml(a.actor_name || 'Player')}</strong></td><td>${escapeHtml(a.reason || '—')}</td></tr>`); return `<div class="rpt-page"><div class="view-header"><div><h2>${t('Auditoria')}</h2><p>${t('Registro das ações administrativas')}</p></div></div><section class="panel rpt-filterbar">${filters}</section><section class="panel rpt-card"><div class="panel-header"><div><h3>${t('Eventos')}</h3><small class="muted">${t('Filtre por empresa, categoria ou ação específica')}</small></div><span class="rpt-stat-chip">${escapeHtml(countLabel(auditItems.length, 'registro', 'registros'))}</span></div>${auditRows.length ? pagedTableHtml({ id: 'audit-events', tableClass: 'report-table', head: `<th>${t('Data')}</th><th>${t('Ação')}</th><th>${t('Empresa')}</th><th>${t('Responsável')}</th><th>${t('Motivo')}</th>`, rows: auditRows }) : `<div class="rpt-empty-state">${icon('reports')}<p>${t('Nenhuma ação registrada para este filtro.')}</p></div>`}</section></div>`; }

async function renderView() {
  if (state.view !== 'overview') {
    dashboardMapViewState = { center: null, zoom: null };
    dashboardMapShouldFit = true;
  }
  const renderGeneration = activeRenderGeneration;
  if (state.view === 'organization-settings' && state.user?.role === 'TENANT_ADMIN' && state.user?.organizationRole !== 'ADMIN') {
    state.view = 'overview';
    toast('Somente o administrador da empresa pode acessar Administração.', true);
  }
  const preserveWhiteLabelScroll = Boolean(state.organizationId && state.organizationTab === 'white-label');
  const scrollY = preserveWhiteLabelScroll ? (window.scrollY || document.documentElement.scrollTop || 0) : 0;
  setHeader();
  renderNav();
  try {
    const html = state.organizationId && state.organizationTab === 'white-label' ? await loadWhiteLabelView()
      : state.organizationId && state.organizationTab === 'children' ? await loadOrganizationChildrenPicker()
        : state.organizationId && state.view === 'overview' ? await loadOverview()
          : state.organizationId && state.view === 'organizations' ? await loadOrganizationDetail(state.organizationId,state.organizationName,state.organizationTab)
            : state.view === 'overview' ? await loadOverview()
              : state.view === 'customers' ? await loadCustomers()
                : state.view === 'organizations' ? await loadOrganizations()
                  : state.view === 'licenses' ? await loadLicenses()
                    : state.view === 'terminals' ? await loadTerminals()
                      : state.view === 'news' ? newsViewShellMarkup()
                        : state.view === 'contents' ? state.contentSection === 'files' ? await loadMediaLibrary() : state.contentSection === 'grouping' ? await loadContentGroupings() : await loadProgrammingPlaceholder(state.contentSection)
                          : state.view === 'playlists' ? (state.playlistId ? await loadPlaylistEditor(state.playlistId, playlistTargetOrg()) : state.playlistSection === 'external' ? loadProgrammingPlaceholder(state.playlistSection) : await loadPlaylists())
                            : state.view === 'activations' ? await loadTerminals()
                                  : state.view === 'personalization' ? await loadPersonalizationView()
                                    : state.view === 'system-colors' ? await loadSystemColorsView()
                                : state.view === 'reports' ? await loadContentExposureReport()
                                  : await loadAudit();
    if (renderGeneration !== renderViewGeneration) return;
    const contentRoot = document.getElementById('content');
    contentRoot.innerHTML = state.view === 'playlists' && state.playlistId
        ? `${programmingSourceTabsMarkup()}${html}`
        : state.view === 'contents' ? `${contentsSourceTabsMarkup()}${html}` : html;
    if (state.view !== 'tenant-personalization') syncSavedInternalLogoColor();
    revealActiveContentSourceTab(contentRoot);
    bindImageThumbnails(contentRoot);
    bindVideoThumbnails(contentRoot);
    if (state.view === 'personalization') {
      ensureStudioPrimaryColorControl();
      bindStudioBackgroundMode();
      bindStudioBackgroundUpload();
      syncStudioBackgroundFields();
      syncStudioBackgroundPreview();
    }
    if (state.view === 'licenses') applyLicenseSearch();
    if (state.view === 'playlists' && !state.playlistId && document.querySelector('[data-playlist-search]')) {
      applyPlaylistSearch();
      bindPlaylistCarousels(contentRoot);
    }
    if (state.view === 'playlists' && state.playlistId) {
      syncPlaylistLibrarySearch(contentRoot);
      syncPlaylistItemSearch(contentRoot);
    }
    if (state.view === 'overview') window.requestAnimationFrame(initDashboardWidgets);
    if (preserveWhiteLabelScroll) window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' }));
  } catch (error) {
    if (renderGeneration !== renderViewGeneration) return;
    if (error.status === 401) return showLogin();
    console.warn('[TechPlay] Não foi possível carregar a tela.', error);
    throw error;
  }
}

function infoModal(title, body, modalClass = '') {
  const root = document.getElementById('modalRoot');
  const previousFocus = document.activeElement;
  root.innerHTML = `<div class="modal-backdrop"><section class="modal ${escapeHtml(modalClass)}" id="activeModal" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}"><div class="modal-header"><h3>${escapeHtml(title)}</h3></div><div class="modal-body">${body}</div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>${escapeHtml(translateText('Fechar'))}</button></div></section></div>`;
  const backdrop = root.querySelector('.modal-backdrop');
  const close = () => {
    if (!backdrop.isConnected) return;
    root.replaceChildren();
    if (previousFocus?.isConnected) previousFocus.focus();
  };
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop || event.target.closest('[data-close-modal]')) close();
  });
  backdrop.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
  });
  backdrop.querySelector('[data-close-modal]')?.focus();
}
function openModal(title, body, submitLabel, onSubmit, submitTone = 'btn-primary', modalClass = '', stack = false) {
  const root = document.getElementById('modalRoot');
  const opener = document.activeElement;
  const previous = stack && root.childNodes.length ? document.createDocumentFragment() : null;
  if (previous) previous.append(...root.childNodes);
  const footer = submitLabel === 'Fechar'
    ? '<button type="button" class="btn ' + escapeHtml(submitTone) + '" data-close-modal>Fechar</button>'
    : '<button type="button" class="btn btn-ghost" data-close-modal>Cancelar</button><button type="submit" class="btn ' + escapeHtml(submitTone) + '">' + escapeHtml(submitLabel) + '</button>';
  root.innerHTML = '<div class="modal-backdrop" data-close-modal><form class="modal ' + escapeHtml(modalClass) +
    '" id="activeModal" role="dialog" aria-modal="true" aria-labelledby="activeModalTitle"><div class="modal-header"><h3 id="activeModalTitle">' +
    escapeHtml(title) + '</h3></div><div class="modal-body">' + body + '</div><div class="modal-footer">' + footer + '</div></form></div>';
  const backdrop = root.querySelector('.modal-backdrop');
  const modal = root.querySelector('#activeModal');
  const focusable = () => [...modal.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')]
    .filter(element => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
  const close = () => {
    if (backdrop.parentElement === root) root.replaceChildren(...(previous ? [previous] : []));
    if (opener?.isConnected) opener.focus();
  };
  backdrop.addEventListener('click', event => {
    if (event.target === backdrop || event.target.closest('button[data-close-modal]')) {
      event.stopPropagation();
      close();
    }
  });
  modal.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== 'Tab') return;
    const elements = focusable();
    if (!elements.length) { event.preventDefault(); return; }
    const first = elements[0], last = elements[elements.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  modal.addEventListener('submit', async event => {
    event.preventDefault();
    const button = modal.querySelector('button[type=submit]');
    if (!button) return;
    button.disabled = true;
    try {
      const result = await onSubmit(new FormData(modal));
      if (result === false) { button.disabled = false; return; }
      close();
      await renderView();
    } catch (error) { toast(error.message, true); button.disabled = false; }
  });
  const firstField = focusable().find(element => element.matches('input, select, textarea'));
  (firstField || focusable()[0])?.focus();
}
function customerForm() { return `<div class="field"><label>Nome da empresa</label><input name="name" required placeholder="Coca-Cola"></div><div class="field"><label>Nome do administrador (opcional)</label><input name="adminName" placeholder="Administrador"></div><div class="field"><label>E-mail do administrador (opcional)</label><input name="adminEmail" type="email" placeholder="admin@cliente.local"></div><div class="field"><label>Senha inicial</label><input name="adminPassword" type="password" minlength="8" placeholder="mínimo 8 caracteres"></div>`; }
function organizationEditForm(name) { return `<div class="field"><label>Nome da empresa</label><input name="name" value="${escapeHtml(name)}" maxlength="120" required></div>`; }
function openOrganizationEdit(organizationId, name) { openModal('Editar empresa', organizationEditForm(name), 'Salvar alterações', async (form) => { await request(`/api/org/children/${encodeURIComponent(organizationId)}`, { method: 'PATCH', body: JSON.stringify({ name: form.get('name') }) }); toast('Empresa atualizada.'); }); }
function openOrganizationUserEdit(organizationId, user) { openModal('Editar usuário', `<div class="field"><label>Nome</label><input name="name" required maxlength="120" value="${escapeHtml(user.name || '')}"></div><div class="field"><label>Usuário ou e-mail</label><input name="email" type="text" maxlength="160" required value="${escapeHtml(user.email || '')}"></div><div class="field"><label>Nova senha</label><input name="password" type="password" minlength="3" placeholder="Deixe em branco para manter a atual"></div><div class="field"><label>Perfil</label><select name="role"><option value="ADMIN" ${user.role === 'ADMIN' ? 'selected' : ''}>Administrador</option><option value="EDITOR" ${user.role === 'EDITOR' || user.role === 'VIEWER' ? 'selected' : ''}>Editor</option></select><small class="muted-copy">Administrador: gerencia usuários, telas e a empresa. Editor: cuida de mídias e playlists.</small></div><div class="field"><label>Status</label><select name="status"><option value="ACTIVE" ${user.status === 'ACTIVE' ? 'selected' : ''}>Ativo</option><option value="SUSPENDED" ${user.status === 'SUSPENDED' ? 'selected' : ''}>Suspenso</option></select></div>`, 'Salvar alterações', async (form) => { await request(`/api/organizations/${encodeURIComponent(organizationId)}/users/${encodeURIComponent(user.id)}`, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(form.entries())) }); }); }
function customerEditForm(customer, admin) { return `<div class="field"><label>Nome da empresa</label><input name="name" value="${escapeHtml(customer.name)}" required></div><div class="field"><label>Nome do administrador</label><input name="adminName" value="${escapeHtml(admin?.name || '')}" required></div><div class="field"><label>E-mail do administrador</label><input name="adminEmail" type="email" value="${escapeHtml(admin?.email || '')}" required></div><div class="field"><label>Nova senha (opcional)</label><input name="adminPassword" type="password" minlength="8" placeholder="Deixe em branco para manter a atual"><small class="muted-copy">A senha só é alterada se você preencher este campo.</small></div>`; }
async function openCustomerEdit(customerId) { const data = await request(`/api/admin/customers/${customerId}`); const admin = data.users.find((user) => user.role === 'TENANT_ADMIN') || data.users[0] || null; openModal('Editar empresa', customerEditForm(data.customer, admin), 'Salvar alterações', async (form) => { await request(`/api/admin/customers/${customerId}`, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(form.entries())) }); toast('Empresa atualizada.'); }); }
function licenseForm(summary = {}) {
  const total = Math.max(0, Number(summary.total_licenses || 0));
  const t = text => escapeHtml(translateText(text));
  return `<div class="license-management-form">
    <section class="license-quantity-panel">
      <div><h4>${t('Quantidade de licenças')}</h4><p class="muted-copy">${t('Total existente')}: <strong>${total}</strong></p></div>
      <div class="license-stepper">
        <button type="button" class="btn btn-ghost" data-license-step="-1" aria-label="${t('Diminuir licenças')}">−</button>
        <input name="totalLicenses" type="number" min="0" max="100000" step="1" value="${total}" aria-label="${t('Quantidade de licenças')}">
        <button type="button" class="btn btn-ghost" data-license-step="1" aria-label="${t('Adicionar licenças')}">+</button>
      </div>
      <small class="muted-copy" data-license-change aria-live="polite">${t('Nenhuma alteração pendente.')}</small>
    </section>
    <section class="license-validity-panel">
      <h4>${t('Validade das novas licenças')}</h4>
      <div class="license-management-grid">
        <div class="field"><label>${t('Data inicial (opcional)')}</label><input name="validFrom" type="datetime-local"></div>
        <div class="field"><label>${t('Validade final (opcional)')}</label><input name="validUntil" type="datetime-local"></div>
      </div>
      <small class="muted-copy">${t('As datas são aplicadas às licenças adicionadas. Sem data final, não há prazo definido.')}</small>
    </section>
    <section class="license-validity-panel" data-license-validity></section>
    <section class="license-history-panel"><h4>${t('Histórico de alterações')}</h4><div data-license-history aria-live="polite"></div></section>
  </div>`;
}
async function showCustomerDetail(customerId) {
  const data = await request(`/api/admin/customers/${customerId}`);
  const c = data.customer, s = data.summary || {}, initial = Number(s.total_licenses || 0);
  const t = text => escapeHtml(translateText(text));
  openModal(`Licenças · ${c.name}`, `${licenseForm(s)}
    <div class="detail-list compact-list license-management-summary">${detailRow('Status', badge(c.status))}${detailRow('Em uso', s.used_licenses || 0)}${detailRow('Disponíveis', s.available_licenses || 0)}${detailRow('Suspensas', s.suspended_licenses || 0)}${detailRow('Expiradas', s.expired_licenses || 0)}${detailRow('Telas autorizadas', s.authorized_devices || 0)}${detailRow('Telas ativas', s.active_terminals || 0)}${detailRow('Usuários', data.users.length)}</div>`,
    'Salvar', async form => {
      const payload = Object.fromEntries(form.entries());
      const total = Number(payload.totalLicenses);
      if (!Number.isInteger(total) || total < 0 || total > 100000) { toast('Quantidade inválida.', true); return false; }
      await request(`/api/admin/customers/${customerId}/licenses`, { method:'PATCH', body:JSON.stringify({ ...payload, totalLicenses:total }) });
      toast('Licenças salvas.');
    }, 'btn-primary', 'license-management-modal');
  const modal = document.getElementById('activeModal');
  void mountLicenseValidity(modal, `customer-${customerId}`);
  const input = modal.querySelector('[name="totalLicenses"]');
  const update = () => {
    const value = Number(input.value), delta = value - initial;
    modal.querySelector('[data-license-change]').textContent = !delta ? translateText('Nenhuma alteração pendente.') : `${delta > 0 ? '+' : ''}${delta} · ${translateText('Alteração pendente')}`;
    modal.querySelector('[data-license-step="-1"]').disabled = value <= 0;
    modal.querySelector('[data-license-step="1"]').disabled = value >= 100000;
  };
  modal.querySelectorAll('[data-license-step]').forEach(button => button.addEventListener('click', () => {
    input.value = String(Math.max(0, Math.min(100000, (Number(input.value) || 0) + Number(button.dataset.licenseStep))));
    update();
  }));
  input.addEventListener('input', update); update();
  const history = modal.querySelector('[data-license-history]');
  async function loadHistory(page = 1) {
    try {
      const result = await request(`/api/admin/customers/${customerId}/license-history?page=${page}`);
      if (!modal.isConnected) return;
      history.innerHTML = result.entries.length ? result.entries.map(entry => {
        const m = entry.metadata || {};
        const quantity = entry.action === 'LICENSE_VALIDITY_CHANGED' ? 0 : entry.action === 'LICENSE_QUANTITY_ADJUSTED' ? m.quantity : entry.action === 'LICENSE_CREATED' ? 1 : -1;
        const change = `${quantity > 0 ? '+' : ''}${quantity || 0}`;
        const totals = m.previousTotal !== undefined ? ` · ${m.previousTotal} → ${m.newTotal}` : '';
        return `<div class="license-history-row"><strong>${entry.action === 'LICENSE_VALIDITY_CHANGED' ? t('Validade das licenças existentes') + ' · ' + escapeHtml(m.licenseNumber || '') : escapeHtml(change) + ' ' + t('Licenças') + escapeHtml(totals)}</strong>
          <span>${escapeHtml(date(entry.created_at))} · ${escapeHtml(entry.actor_name || '—')}</span>
          ${m.validUntil ? `<small>${t('Validade final')}: ${escapeHtml(date(m.validUntil))}</small>` : ''}</div>`;
      }).join('') + `<div class="license-history-pages"><button type="button" class="btn btn-ghost" data-history-page="${page-1}" ${page <= 1 ? 'disabled' : ''}>${t('Anterior')}</button><span>${page} / ${Math.ceil(result.total/20)}</span><button type="button" class="btn btn-ghost" data-history-page="${page+1}" ${page*20 >= result.total ? 'disabled' : ''}>${t('Próxima')}</button></div>` : `<p class="muted-copy">${t('Sem registros.')}</p>`;
      history.querySelectorAll('[data-history-page]').forEach(button => button.addEventListener('click', () => void loadHistory(Number(button.dataset.historyPage))));
    } catch (_) { if (modal.isConnected) history.textContent = translateText('Não foi possível carregar o histórico.'); }
  }
  void loadHistory();
}
async function showLicenseDetail(licenseId) { const path = state.user.role === 'SUPER_ADMIN' ? `/api/admin/licenses/${licenseId}` : `/api/studio/licenses/${licenseId}`; const data = await request(path); const l = data.license; infoModal(l.license_number, `<div class="detail-list compact-list">${detailRow('Status', badge(l.status))}${detailRow('Empresa', escapeHtml(l.customer_name))}${detailRow('Tela', escapeHtml(l.terminal_name || 'Disponível'))}${detailRow('Validade', l.valid_until ? date(l.valid_until) : 'Sem prazo')}${detailRow('Dispositivo', escapeHtml(l.device_uuid || '—'))}${detailRow('Conexão', badge(l.connection_status || 'NEVER'))}${detailRow('Último heartbeat', date(l.last_seen_at))}</div><h4>Histórico da licença</h4>${data.audit.slice(0, 8).map((a) => `<p class="audit-line">${date(a.created_at)} · <strong>${escapeHtml(a.action)}</strong></p>`).join('') || '<p class="muted-copy">Sem registros.</p>'}`); }
async function openActivation(code = '') { const data = await request('/api/studio/licenses'); const available = data.licenses.filter((license) => license.status === 'AVAILABLE'); openModal('Ativar Player', `<div class="field"><label>Código da tela</label><input name="activationCode" value="${escapeHtml(code)}" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="734921"></div><div class="field"><label>Nome da tela</label><input name="terminalName" required placeholder="Loja Shopping Barra - TV 01"></div><div class="field"><label>Licença disponível</label><select name="licenseId" required>${available.map((l) => `<option value="${l.id}">${escapeHtml(l.license_number)}</option>`).join('')}</select></div>`, 'Confirmar ativação', async (form) => { if (!available.length) throw new Error('Todas as licenças desta empresa já estão em uso.'); await request('/api/studio/activate', { method: 'POST', body: JSON.stringify({ activationCode: form.get('activationCode'), terminalName: form.get('terminalName'), licenseId: form.get('licenseId') }) }); invalidateDashboardMap(); toast('Player ativado com sucesso.'); }); }
function openReplacement(terminalId) { openModal('Substituir aparelho', '<p class="muted-copy">Informe o código exibido no novo aparelho. A tela e a licença atuais serão mantidas; o aparelho anterior deixará de funcionar.</p><div class="field"><label>Código do novo aparelho</label><input name="activationCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="734921"></div>', 'Substituir', async (form) => { const endpoint = state.user.role === 'SUPER_ADMIN' ? `/api/admin/terminals/${terminalId}/replace-device` : `/api/studio/terminals/${terminalId}/replace-device`; await request(endpoint, { method: 'POST', body: JSON.stringify({ activationCode: form.get('activationCode') }) }); toast('Aparelho substituído; licença e tela preservadas.'); }); }
function openReactivation(terminalId) { openModal('Reativar tela', '<p class="muted-copy">Abra o player que será usado nesta tela e informe o código de ativação exibido nele. A tela e a licença atuais serão mantidas.</p><div class="field"><label>Código da tela</label><input name="activationCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="734921"></div>', 'Reativar', async (form) => { const endpoint = state.user.role === 'SUPER_ADMIN' ? `/api/admin/terminals/${terminalId}/reactivate` : `/api/studio/terminals/${terminalId}/reactivate`; await request(endpoint, { method: 'POST', body: JSON.stringify({ activationCode: form.get('activationCode') }) }); toast('Tela reativada; licença e aparelho vinculados novamente.'); }); }

document.querySelectorAll('[data-language-select]').forEach(select => select.addEventListener('change', event => applyLanguage(event.target.value)));
document.querySelector('.sidebar-home-button')?.addEventListener('click', () => { void goToOverview(); });
document.getElementById('themeToggle').addEventListener('click', () => { applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'); document.getElementById('userProfileMenu')?.classList.remove('is-open'); document.getElementById('userProfileTrigger')?.setAttribute('aria-expanded', 'false'); });
function syncSystemColorsEditor() {
  const theme = systemPaletteEditingTheme;
  const colors = systemPaletteDraft[theme];
  const effectivePrimary = systemPaletteDraft.enabled[theme] ? colors.primary : systemPaletteDraft.sharedPrimary;
  document.querySelectorAll('[data-system-palette-theme]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.systemPaletteTheme === theme)));
  document.querySelectorAll('[data-system-palette-color]').forEach(input => {
    const key = input.dataset.systemPaletteColor;
    input.value = colors[key];
    const output = document.querySelector(`[data-system-palette-value="${key}"]`);
    if (output) output.textContent = colors[key];
  });
  const enabledToggle = document.querySelector('[data-system-palette-enabled]');
  if (enabledToggle) enabledToggle.checked = Boolean(systemPaletteDraft.enabled[theme]);
  const preview = document.querySelector('[data-system-palette-preview]');
  if (preview) {
    preview.dataset.theme = theme;
    preview.style.setProperty('--sample-primary', effectivePrimary);
    preview.style.setProperty('--sample-secondary', colors.secondary);
    preview.style.setProperty('--sample-button-text', studioContrastColor(effectivePrimary));
    const menuColor = systemPaletteDraft.sharedMenu || (theme === 'light' ? '#14324B' : '#171717');
    preview.style.setProperty('--sample-sidebar', menuColor);
    preview.style.setProperty('--sample-sidebar-text', studioContrastColor(menuColor));
    const heading = preview.querySelector('.system-palette-sample-main > strong');
    if (heading) heading.textContent = `Pré-visualização ${theme === 'dark' ? 'Escuro' : 'Claro'}`;
  }
  syncSystemMenuColorControl();
}
function syncSystemMenuColorControl() {
  const color = systemPaletteDraft.sharedMenu || (systemPaletteEditingTheme === 'light' ? '#14324B' : '#171717');
  document.querySelectorAll('[data-system-menu-color], [data-system-menu-color-hex]').forEach(input => { input.value = color; });
}
function stageSharedSystemMenuColor(value) {
  if (!/^#[0-9A-F]{6}$/i.test(value)) return;
  systemPaletteDraft.sharedMenu = value.toUpperCase();
  activeSystemPalette = normalizedSystemPalette(systemPaletteDraft);
  applySystemPaletteForTheme();
  syncSystemMenuColorControl();
  syncSystemColorsEditor();
  document.querySelectorAll('[data-system-internal-color-state], [data-system-colors-save-state]').forEach(line => { line.textContent = 'Cor do menu e da barra superior atualizada na prévia. Salve para aplicar permanentemente.'; });
}
function syncSystemInternalColorControl() {
  const color = systemPaletteDraft.sharedBackground || (document.documentElement.dataset.theme === 'light' ? '#F2F7FA' : '#081522');
  document.querySelectorAll('[data-system-internal-color]').forEach(input => { input.value = color; });
  document.querySelectorAll('[data-system-internal-color-value]').forEach(output => { output.textContent = color; });
  document.querySelectorAll('[data-system-internal-preview]').forEach(preview => { preview.style.setProperty('--system-internal-preview-color', color); preview.classList.toggle('is-active', Boolean(systemPaletteDraft.sharedBackground)); const label = preview.querySelector('small'); if (label) label.textContent = systemPaletteDraft.sharedBackground ? 'Cor interna aplicada' : 'Padrão do tema atual'; });
}
function stageSharedSystemColor(value) {
  if (!/^#[0-9A-F]{6}$/i.test(value)) return;
  systemPaletteDraft.sharedBackground = value.toUpperCase();
  systemPaletteDraft.enabled = { dark: false, light: false };
  activeSystemPalette = normalizedSystemPalette(systemPaletteDraft);
  applySystemPaletteForTheme();
  syncSystemInternalColorControl();
  syncSystemColorsEditor();
  document.querySelectorAll('[data-system-internal-color-state]').forEach(line => { line.textContent = 'Alteração não salva. A interface já mostra a prévia.'; });
}
function stageSystemPaletteColor(key, value) {
  if (!['primary', 'secondary'].includes(key) || !/^#[0-9A-F]{6}$/i.test(value)) return;
  systemPaletteDraft[systemPaletteEditingTheme][key] = value.toUpperCase();
  activeSystemPalette = normalizedSystemPalette(systemPaletteDraft);
  if (systemPaletteEditingTheme === document.documentElement.dataset.theme) applySystemPaletteForTheme(systemPaletteEditingTheme);
  const saveState = document.querySelector('[data-system-colors-save-state]');
  if (saveState) saveState.textContent = 'Alterações ainda não salvas. A interface mostra a prévia ao vivo.';
  syncSystemColorsEditor();
}
document.getElementById('content')?.addEventListener('input', event => {
  const shared = event.target.closest('[data-system-internal-color]');
  if (shared) stageSharedSystemColor(shared.value);
  const menuColor = event.target.closest('[data-system-menu-color], [data-system-menu-color-hex]');
  if (menuColor) stageSharedSystemMenuColor(menuColor.value.trim().toUpperCase());
  const input = event.target.closest('[data-system-palette-color]');
  if (input) stageSystemPaletteColor(input.dataset.systemPaletteColor, input.value);
});
document.getElementById('content')?.addEventListener('change', event => {
  const toggle = event.target.closest('[data-system-palette-enabled]');
  if (!toggle) return;
  systemPaletteDraft.enabled[systemPaletteEditingTheme] = toggle.checked;
  activeSystemPalette = normalizedSystemPalette(systemPaletteDraft);
  if (systemPaletteEditingTheme === document.documentElement.dataset.theme) applySystemPaletteForTheme(systemPaletteEditingTheme);
  syncSystemColorsEditor();
});
document.getElementById('content')?.addEventListener('click', async event => {
  const target = event.target.closest('[data-action], [data-system-palette-theme]');
  if (!target) return;
  if (target.dataset.action === 'system-internal-color-save') {
    target.disabled = true;
    try {
      const endpoint = paletteEndpoint();
      const saved = await request(endpoint, { method: 'PUT', body: JSON.stringify({ palette: systemPaletteDraft }) });
      activeSystemPalette = normalizedSystemPalette(saved.palette);
      systemPaletteDraft = structuredClone(activeSystemPalette);
      applySystemPaletteForTheme();
      document.querySelectorAll('[data-system-internal-color-state]').forEach(line => { line.textContent = 'Cor interna salva.'; });
      syncSystemInternalColorControl();
      toast('Cor interna do sistema salva.');
    } catch (error) { toast(error.message || 'Não foi possível salvar a cor interna.', true); }
    finally { target.disabled = false; }
    return;
  }
  if (target.dataset.action === 'system-internal-color-reset') {
    systemPaletteDraft.sharedBackground = null;
    activeSystemPalette = normalizedSystemPalette(systemPaletteDraft);
    applySystemPaletteForTheme();
    syncSystemInternalColorControl();
    document.querySelectorAll('[data-system-internal-color-state]').forEach(line => { line.textContent = 'Fundos padrão pré-visualizados. Salve para confirmar.'; });
    return;
  }
  if (target.dataset.action === 'system-menu-color-reset') {
    systemPaletteDraft.sharedMenu = null;
    activeSystemPalette = normalizedSystemPalette(systemPaletteDraft);
    applySystemPaletteForTheme();
    syncSystemColorsEditor();
    document.querySelectorAll('[data-system-internal-color-state], [data-system-colors-save-state]').forEach(line => { line.textContent = 'Cor padrão do menu pré-visualizada. Salve para confirmar.'; });
    return;
  }
  if (state.view !== 'system-colors') return;
  if (target.dataset.systemPaletteTheme) {
    systemPaletteEditingTheme = target.dataset.systemPaletteTheme === 'light' ? 'light' : 'dark';
    syncSystemColorsEditor();
    return;
  }
  if (target.dataset.action === 'system-colors-back') {
    state.view = state.user?.role === 'TENANT_ADMIN' ? 'tenant-personalization' : 'personalization';
    await renderViewQueued();
    return;
  }
  if (target.dataset.action === 'system-colors-reset') {
    systemPaletteDraft = normalizedSystemPalette(DEFAULT_SYSTEM_PALETTE);
    activeSystemPalette = normalizedSystemPalette(systemPaletteDraft);
    applySystemPaletteForTheme();
    const saveState = document.querySelector('[data-system-colors-save-state]');
    if (saveState) saveState.textContent = 'Prévia padrão aplicada. Salve para confirmar.';
    syncSystemColorsEditor();
    syncSystemMenuColorControl();
    return;
  }
  if (target.dataset.action === 'system-colors-save') {
    target.disabled = true;
    try {
      const endpoint = paletteEndpoint();
      const saved = await request(endpoint, { method: 'PUT', body: JSON.stringify({ palette: systemPaletteDraft }) });
      activeSystemPalette = normalizedSystemPalette(saved.palette);
      systemPaletteDraft = structuredClone(activeSystemPalette);
      applySystemPaletteForTheme();
      const saveState = document.querySelector('[data-system-colors-save-state]');
      if (saveState) saveState.textContent = 'Cores salvas para esta configuração.';
      toast('Cores internas salvas.');
    } catch (error) { toast(error.message || 'Não foi possível salvar as cores.', true); }
    finally { target.disabled = false; }
  }
});
let googleSignupCsrf = '';
function clearGoogleSignupUrl() { const url = new URL(location.href); url.searchParams.delete('google_login'); history.replaceState(null, '', url.pathname + url.search + url.hash); }
document.querySelectorAll('[data-auth-mode]').forEach(button => button.addEventListener('click', () => {
  if (document.getElementById("loginForm").dataset.authMode === "google") clearGoogleSignupUrl();
  setAuthMode(button.dataset.authMode);
  const focusTarget = button.dataset.authMode === 'register' ? 'registerName' : button.dataset.authMode === 'reset' ? 'resetPassword' : 'loginEmail';
  document.getElementById(focusTarget)?.focus();
}));
document.addEventListener('submit', async (event) => {
  const form = event.target.closest?.('#loginForm');
  if (!form || !['register','google','forgot','reset'].includes(form.dataset.authMode)) return;
  const google = form.dataset.authMode === 'google';
  const forgot = form.dataset.authMode === 'forgot';
  const reset = form.dataset.authMode === 'reset';
  event.preventDefault();
  event.stopImmediatePropagation();
  const submit = form.querySelector('[type="submit"]');
  const error = document.getElementById('loginError');
  const success = document.getElementById('loginSuccess');
  error.textContent = '';
  success?.classList.add('hidden');
  if (submit) submit.disabled = true;
  try {
    if (forgot) {
      await request('/api/auth/password-reset/request', { method: 'POST', body: JSON.stringify({ email: document.getElementById('loginEmail').value }) });
      if (success) { success.textContent = 'Se o e-mail estiver cadastrado, enviaremos um link de recuperação.'; success.classList.remove('hidden'); }
      return;
    }
    if (reset) {
      const password = document.getElementById('resetPassword').value;
      const passwordConfirm = document.getElementById('resetPasswordConfirm').value;
      if (password !== passwordConfirm) throw new Error('As senhas não coincidem.');
      const token = sessionStorage.getItem('tecplay-password-reset-token') || '';
      await request('/api/auth/password-reset/complete', { method: 'POST', body: JSON.stringify({ token, password, passwordConfirm }) });
      sessionStorage.removeItem('tecplay-password-reset-token');
      const emailValue = document.getElementById('loginEmail').value;
      const url = new URL(location.href);
      url.searchParams.delete('reset_password');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
      setAuthMode('login');
      document.getElementById('loginPassword').value = '';
      if (success) { success.textContent = 'Senha redefinida. Entre na plataforma com sua nova senha.'; success.classList.remove('hidden'); }
      document.getElementById('loginEmail').value = emailValue;
      document.getElementById('loginPassword')?.focus();
      return;
    }
    const data = google ? await request('/api/auth/google/signup', {method:'POST',body:JSON.stringify({name:document.getElementById('registerName').value,companyName:document.getElementById('registerCompanyName').value,csrf:googleSignupCsrf})}) : await request('/api/auth/register', { method: 'POST', body: JSON.stringify({
      name: document.getElementById('registerName').value,
      companyName: document.getElementById('registerCompanyName').value,
      email: document.getElementById('loginEmail').value,
      password: document.getElementById('loginPassword').value,
      passwordConfirm: document.getElementById('registerPasswordConfirm').value
    }) });
    if (google) { clearGoogleSignupUrl(); googleSignupCsrf = ''; }
    resetDashboardMapState();
    state.user = data.user;
    state.view = 'overview';
    state.organizationId = null;
    state.organizationName = '';
    state.organizationTab = 'summary';
    state.playlistId = null;
    try { localStorage.removeItem(VIEW_STATE_STORAGE_KEY); } catch (_) {}
    window.scrollTo({ top: 0, behavior: 'instant' });
    await showApp();
    window.scrollTo({ top: 0, behavior: 'instant' });
    toast('Cadastro concluído. Bem-vindo ao TecPlay.');
  } catch (err) {
    if (google && (err.status === 401 || err.status === 409 || err.status === 500)) { clearGoogleSignupUrl(); setAuthMode('login'); }
    error.textContent = translateText(err.message || err.detail || CLIENT_ERROR_MESSAGE);
  } finally {
    if (submit) submit.disabled = false;
  }
}, true);
function startGoogleLoginFeedback(button) {
  if (!button || button.disabled || button.getAttribute('aria-busy') === 'true') return;
  button.setAttribute('aria-busy', 'true');
  button.disabled = true;
  document.getElementById('loginError').textContent = '';
  // Give the pressed/loading state a frame to paint before leaving the page.
  setTimeout(() => {
    try { location.assign(tabUrl('/api/v1/auth/oauth/google/start')); }
    catch (_) { resetGoogleLoginFeedback(button); }
  }, 90);
}
function resetGoogleLoginFeedback(button) {
  if (!button || button.getAttribute('aria-busy') !== 'true') return;
  button.removeAttribute('aria-busy');
  button.disabled = false;
}
document.getElementById('googleLoginButton')?.addEventListener('click', event => startGoogleLoginFeedback(event.currentTarget));
let googleAvailabilityRequest = null;
function refreshGoogleLoginAvailability() {
  const button = document.getElementById('googleLoginButton');
  if (!button || googleAvailabilityRequest) return;
  googleAvailabilityRequest = request('/api/auth/google/status').then(availability => {
    if (button.getAttribute('aria-busy') === 'true') return;
    button.disabled = !availability.enabled;
    if (availability.enabled) button.removeAttribute('title');
    else button.title = translateText('Acesso com Google ainda não conectado');
  }).catch(() => {
    // Keep the availability rendered by the server when the status request fails.
  }).finally(() => { googleAvailabilityRequest = null; });
}
refreshGoogleLoginAvailability();
window.addEventListener('pageshow', event => { if (event.persisted) resetGoogleLoginFeedback(document.getElementById('googleLoginButton')); });
document.getElementById('loginPassword').addEventListener('focus', preloadLoginMap, { once: true });
document.getElementById('loginPassword').addEventListener('input', preloadLoginMap, { once: true });
document.getElementById('loginForm').addEventListener('submit', async (event) => { if (event.currentTarget.dataset.authMode && event.currentTarget.dataset.authMode !== 'login') return; event.preventDefault(); const form = event.currentTarget; const submit = form.querySelector('[type="submit"]'); const error = document.getElementById('loginError'); error.textContent = ''; if (submit) submit.disabled = true; try { const data = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: document.getElementById('loginEmail').value, password: document.getElementById('loginPassword').value }) }); resetDashboardMapState(); state.user = await restoreTenantOrganizationPreference(data.user); state.view = 'overview'; state.organizationId = null; state.organizationName = ''; state.organizationTab = 'summary'; state.playlistId = null; try { localStorage.removeItem(VIEW_STATE_STORAGE_KEY); } catch (_) {} window.scrollTo({ top: 0, behavior: 'instant' }); try { await showApp(); } catch (_) { location.reload(); return; } window.scrollTo({ top: 0, behavior: 'instant' }); } catch (err) { error.textContent = translateText(err.status === 401 ? 'E-mail ou senha inválidos.' : err.code === 'ORGANIZATION_SUSPENDED' ? err.message : CLIENT_ERROR_MESSAGE); } finally { if (submit) submit.disabled = false; } });
document.getElementById('logoutBtn').addEventListener('click', async () => { saveTenantOrganizationPreference(state.user); const logoutUserId = state.user?.id; clearAccountView(); state.user = null; await request('/api/auth/logout', { method: 'POST' }).catch(() => {}); clearRememberedCompanyAvatars(logoutUserId); clearSystemPaletteOverrides(); activeSystemPalette = structuredClone(DEFAULT_SYSTEM_PALETTE); systemPaletteDraft = structuredClone(DEFAULT_SYSTEM_PALETTE); resetDashboardMapState(); resetWhiteLabelLogoDraft(); whiteLabelBuildToken += 1; state.user=null; state.organizationId=null; state.organizationName=''; state.organizationTab='summary'; state.organizationReturnView=null; state.organizationListScrollY=0; state.playlistId=null; state.lastPlaylistId=null; state.lastPlaylistOrganizationId=null; state.programmingExpanded=false; state.contentsExpanded=false; state.youtubeSubnavExpanded=false; state.youtubeMode='lives'; state.tiktokSubnavExpanded=false; state.tiktokMode='accounts'; state.view='overview'; showLogin(); });
document.getElementById('content').addEventListener('change', (event) => { const licenseFilter = event.target.closest('[data-license-filter]'); if (licenseFilter) { state.licenseCustomerId = licenseFilter.value; renderView(); return; } const filter = event.target.closest('[data-audit-filter]'); if (filter) { state.auditFilters[filter.dataset.auditFilter] = filter.value; if (filter.dataset.auditFilter === 'actionGroup') state.auditFilters.action = ''; renderView(); return; } const reportOrganization = event.target.closest('[data-report-organization]'); if (reportOrganization) { state.reportOrganizationId = reportOrganization.value; state.reportAssetId = ''; renderView(); return; } const reportAsset = event.target.closest('[data-report-asset]'); if (reportAsset) { state.reportAssetId = reportAsset.value; renderView(); return; } const reportFormat = event.target.closest('[data-report-format]'); if (reportFormat) { state.reportExportFormat = reportFormat.value === 'csv' ? 'csv' : 'pdf'; const generateButton = document.querySelector('[data-action="reports-generate"]'); const labelNode = [...(generateButton?.childNodes || [])].find((node) => node.nodeType === Node.TEXT_NODE); if (labelNode) labelNode.nodeValue = 'Gerar'; } });
document.getElementById('content').addEventListener('input', (event) => { const playlistSearch = event.target.closest('[data-playlist-search]'); if (playlistSearch) { state.playlistSearch = playlistSearch.value; applyPlaylistSearch(); return; } const playlistLibrarySearch = event.target.closest('[data-playlist-library-search]'); if (playlistLibrarySearch) { state.playlistLibrarySearch = playlistLibrarySearch.value; applyPlaylistLibrarySearch(); return; } const search = event.target.closest('[data-license-search]'); if (search) { state.licenseSearch = search.value; applyLicenseSearch(); return; } const reportFilter = event.target.closest('[data-report-filter]'); if (reportFilter) state.reportFilters[reportFilter.dataset.reportFilter] = reportFilter.value; });
document.getElementById('content').addEventListener('input', (event) => { const playlistItemSearch = event.target.closest('[data-playlist-item-search]'); if (playlistItemSearch) { state.playlistItemSearch = playlistItemSearch.value; applyPlaylistItemSearch(); return; } const googleDriveSearch = event.target.closest('[data-google-drive-search]'); if (googleDriveSearch) { state.googleDriveSearch = googleDriveSearch.value; applyGoogleDriveSearch(googleDriveSearch.closest('[data-google-drive-view], [data-google-drive-context-body]') || document); } });
function refreshStudioFileSearch(input) {
  if (input.matches('[data-playlist-library-search]')) {
    state.playlistLibrarySearch = input.value;
    applyPlaylistLibrarySearch(input.closest('[data-playlist-editor]') || document);
  } else if (input.matches('[data-media-library-search]')) {
    state.mediaSearch = input.value;
    applyMediaLibraryFilters(input.closest('[data-media-library-panel]') || document);
  } else if (input.matches('[data-playlist-item-search]')) {
    state.playlistItemSearch = input.value;
    applyPlaylistItemSearch(input.closest('[data-playlist-editor]') || document);
  }
}
document.getElementById('content').addEventListener('search', (event) => {
  if (event.target.matches('[data-playlist-library-search], [data-media-library-search], [data-playlist-item-search]')) refreshStudioFileSearch(event.target);
});
document.getElementById('content').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || !event.target.matches('[data-playlist-library-search], [data-media-library-search], [data-playlist-item-search]')) return;
  event.preventDefault();
  refreshStudioFileSearch(event.target);
});
document.getElementById('content').addEventListener('change', (event) => { const sort = event.target.closest('[data-playlist-library-sort]'); if (!sort) return; state.playlistLibrarySort = ['recent', 'oldest', 'largest', 'smallest'].includes(sort.value) ? sort.value : 'recent'; applyPlaylistLibrarySearch(sort.closest('[data-playlist-editor]') || document); });
document.getElementById('content').addEventListener('click', (event) => {
  const row = event.target.closest('.content-report-filter-row');
  if (!row) return;
  const existing = row.nextElementSibling;
  if (existing?.classList.contains('content-report-filter-options')) { existing.remove(); row.classList.remove('is-expanded'); return; }
  const label = row.querySelector('span')?.textContent?.trim() || '';
  const values = label === 'Tela' ? ['Todas as telas', 'Recepção - TV 01', 'Sala de reunião'] : label === 'Conteúdo' ? ['Todos os conteúdos', 'Instagram', 'TikTok', 'Imagem', 'Vídeo', 'RSS'] : label === 'Playlist' ? ['Todas as playlists', 'Playlist principal', 'Playlist Emedia'] : ['Todos os canais', 'RSS', 'Canal institucional'];
  const options = document.createElement('div'); options.className = 'content-report-filter-options'; options.innerHTML = values.map((value, index) => `<button type="button" class="${index === 0 ? 'is-selected' : ''}">${value}</button>`).join(''); row.insertAdjacentElement('afterend', options); row.classList.add('is-expanded');
}, true);
document.getElementById('content').addEventListener('click', async (event) => {
  const target = event.target.closest('[data-view], [data-action]'); if (!target) return;
  if (target.dataset.view) {
    event.preventDefault();
    event.stopPropagation();
    void navigateAppView(target);
    return;
  }
  const action = target.dataset.action; const recordId = target.dataset.id;
  try {
    if (action === 'retry-view') { event.preventDefault(); void renderViewQueued(); return; }
    if (action === 'back-to-clients') { return clearOrganizationContext(); }
    if (action === 'terminal-filter') { applyTerminalFilter(target.dataset.terminalFilter); return; }
    if (action === 'dashboard-new-playlist') {
      state.programmingExpanded = true; state.contentsExpanded = false; state.view = 'playlists'; state.playlistSection = 'playlists'; state.playlistId = null;
      await renderView();
      document.querySelector('[data-action="playlist-new"]')?.click();
      return;
    }
    if (action === 'dashboard-upload-media') {
      state.contentsExpanded = true; state.programmingExpanded = false; state.view = 'contents'; state.contentSection = 'files';
      await renderView();
      document.querySelector('[data-action="media-open-upload"]')?.click();
      return;
    }
    if (action === 'dashboard-filter-terminals') {
      state.view = 'terminals';
      await renderView();
      applyTerminalFilter(target.dataset.terminalFilter || 'ALL');
      return;
    }
    if (action === 'organization-detail') {
      if (state.user?.role === 'TENANT_ADMIN' && state.user?.organizationRootId && recordId) {
        const switched = await request('/api/org/switch', { method: 'POST', body: JSON.stringify({ organizationId: recordId }) });
        state.user = switched.user;
        saveTenantOrganizationPreference(state.user);
        state.organizationId = null;
        state.organizationName = '';
        state.organizationTab = 'summary';
        state.view = 'overview';
        state.playlistId = null;
        state.playlistOrganizationId = null;
        state.programmingExpanded = false;
        state.contentsExpanded = false;
        await loadPublicBranding();
        await renderView();
      } else if (state.user?.role === 'SUPER_ADMIN' && recordId) {
        state.organizationId = recordId;
        state.organizationName = target.dataset.name || '';
        try { localStorage.setItem(`tecplay-scoped-organization-${state.user.id}`, JSON.stringify({ id: state.organizationId, name: state.organizationName })); } catch (_) {}
        state.organizationTab = 'summary';
        state.organizationReturnView = 'organizations';
        state.view = 'overview';
        resetDashboardMapState();
        await loadPublicBranding();
        await renderView();
      } else { rememberOrganizationList(); resetWhiteLabelLogoDraft(); whiteLabelBuildToken += 1; state.view='organizations'; state.organizationId=recordId; state.organizationName=target.dataset.name || ''; state.organizationTab=target.dataset.tab || 'summary'; await renderView(); }
    }
    else if (action === 'organization-tab') { resetWhiteLabelLogoDraft(); whiteLabelBuildToken += 1; state.view='organizations'; state.organizationId=recordId; state.organizationName=target.dataset.name || ''; state.organizationTab=target.dataset.tab || 'summary'; await renderView(); }
    else if (action === 'new-customer') openModal('Nova empresa', customerForm(), 'Criar empresa', async (form) => { await request('/api/admin/customers', { method: 'POST', body: JSON.stringify(Object.fromEntries(form.entries())) }); toast('Empresa criada.'); });
    else if (action === 'directory-delete') {
      openModal('Excluir empresa', `<p><strong>${escapeHtml(target.dataset.name || '')}</strong></p><p>${escapeHtml(translateText('A empresa perderá o acesso e ficará em Excluídos. Seus dados serão preservados para restauração.'))}</p>`, 'Excluir empresa', async () => {
        await request(`/api/admin/organizations/${encodeURIComponent(recordId)}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) });
        const selected = selectedOperationsCompany();
        if (selected?.id === recordId) {
          try { localStorage.removeItem(`tecplay-scoped-organization-${state.user.id}`); } catch (_) {}
          state.organizationId = null;
          state.organizationName = '';
          state.playlistOrganizationId = null;
        }
        clearPreloadedRequestCache();
        toast('Empresa excluída.');
      }, 'btn-danger');
    }
    else if (action === 'edit-customer') await openCustomerEdit(recordId);
    else if (action === 'new-organization') {
      openModal('Nova empresa vinculada', '<div class="field"><label>Nome</label><input name="name" required placeholder="Pepsi"></div><p class="muted-copy">As telas serão adicionadas e contratadas dentro de cada empresa.</p>', 'Criar empresa', async (form) => {
        await request('/api/org/children', { method: 'POST', body: JSON.stringify({ name: form.get('name') }) });
        toast('Empresa criada.');
        await renderView();
      });
    }
    else if (action === 'edit-organization') openOrganizationEdit(recordId, target.dataset.name || '');
    else if (action === 'suspend-organization') { const name = target.dataset.name || 'esta empresa'; if (!confirm(`Suspender "${name}"? Os usuários perderão o acesso até a reativação.`)) return; await request(`/api/org/children/${encodeURIComponent(recordId)}/suspend`, { method: 'POST' }); await renderView(); }
    else if (action === 'reactivate-organization') { await request(`/api/org/children/${encodeURIComponent(recordId)}/reactivate`, { method: 'POST' }); await renderView(); }
    else if (action === 'delete-organization') { const name = target.dataset.name || 'esta empresa'; if (!confirm(`Excluir "${name}"? Essa ação só será concluída se não houver dados vinculados.`)) return; await request(`/api/org/children/${encodeURIComponent(recordId)}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) }); toast('Empresa excluída.'); await renderView(); }
    else if (action === 'add-licenses') await showCustomerDetail(recordId);
    else if (action === 'customer-detail') await showCustomerDetail(recordId); else if (action === 'customer-white-label' && state.user.role === 'SUPER_ADMIN') { rememberOrganizationList(); resetWhiteLabelLogoDraft(); whiteLabelBuildToken += 1; state.view='customers'; state.organizationId=recordId; state.organizationName=target.dataset.name || ''; state.organizationTab='white-label'; await renderView(); }
    else if (action === 'license-detail') await showLicenseDetail(recordId);
    else if (action === 'replace-device') openReplacement(recordId);
    else if (action === 'reactivate-terminal') openReactivation(recordId);
    else if (action === 'suspend-customer') openModal('Suspender empresa', '<p>Os players desta empresa deixarão de ser autorizados no próximo heartbeat.</p><div class="field"><label>Motivo</label><select name="reason"><option value="PAYMENT_OVERDUE">Pagamento em atraso</option><option value="ADMINISTRATIVE">Administrativo</option><option value="CONTRACT_ENDED">Contrato encerrado</option><option value="OTHER">Outro</option></select></div><div class="field"><label>Observação</label><textarea name="note" placeholder="Detalhe opcional"></textarea></div>', 'Suspender', async (form) => { await request(`/api/admin/customers/${recordId}/suspend`, { method: 'POST', body: JSON.stringify(Object.fromEntries(form.entries())) }); await renderView(); }, 'btn-danger');
    else if (action === 'reactivate-customer') { if (!confirm(translateText('Reativar esta empresa?'))) return; await request(`/api/admin/customers/${recordId}/reactivate`, { method: 'POST' }); toast('Empresa reativada.'); await renderView(); }
    else if (action === 'suspend-license') { if (!confirm(translateText('Suspender esta licença?'))) return; await request(`/api/admin/licenses/${recordId}/suspend`, { method: 'POST' }); toast('Licença suspensa.'); await renderView(); }
    else if (action === 'reactivate-license') { await request(`/api/admin/licenses/${recordId}/reactivate`, { method: 'POST' }); toast('Licença reativada.'); await renderView(); }
    else if (action === 'deactivate-terminal') { if (!confirm(translateText('Desativar esta tela? O aparelho deixará de funcionar e a licença poderá ser reutilizada.'))) return; const endpoint = state.user.role === 'SUPER_ADMIN' ? `/api/admin/terminals/${recordId}/deactivate` : `/api/studio/terminals/${recordId}/deactivate`; await request(endpoint, { method: 'POST' }); toast('Tela desativada.'); await renderView(); }
     else if (action === 'activate-request' && state.user?.role === 'SUPER_ADMIN' && state.organizationId) await openScreenActivationWizard(state.organizationId, target.dataset.code);
     else if (action === 'activate-request') await openActivation(target.dataset.code);
     else if (action === 'reports-generate') await renderView();
     else if (action === 'reports-export') downloadPlaybackReport(target.dataset.reportExportFormat);
  } catch (error) { toast(error.message, true); }
});
function restoreStudioBackgroundDraft(draft) {
  if (!draft) return;
  const values = draft.values;
  const set = (selector, value) => { const input = document.querySelector(selector); if (input && value !== undefined && value !== null) input.value = String(value); };
  set('select[data-studio-background-mode]', values.mode);
  set('[data-studio-background-color]', values.color);
  set('[data-studio-background-hex]', values.color);
  set('[data-studio-background-color2]', values.color2);
  set('[data-studio-background-hex2]', values.color2);
  set('[data-studio-background-direction]', values.direction);
  set('[data-studio-background-opacity]', values.overlay_opacity);
  set('[data-studio-primary-color]', values.studio_primary_color);
  set('[data-studio-primary-hex]', values.studio_primary_color);
  set('[data-studio-login-card-color]', values.login_card_color);
  set('[data-studio-login-card-hex]', values.login_card_color);
  const transparent = document.querySelector('[data-studio-login-card-transparent]');
  if (transparent) transparent.checked = values.login_card_mode === 'TRANSPARENT';
  syncStudioBackgroundFields();
  if (draft.pendingImageFile) stageStudioBackgroundFile(draft.pendingImageFile);
  else {
    studioBackgroundDirty = draft.dirty;
    loginCustomizationState.pendingImageFile = null;
    loginCustomizationState.pendingImageUrl = '';
    loginCustomizationState.dirty = draft.dirty;
    if (draft.dirty) markStudioBackgroundDirty();
  }
  syncStudioBackgroundPreview();
}
async function refreshPersonalizationView({ preserveBackgroundDraft = false } = {}) {
  const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
  const draft = preserveBackgroundDraft ? { values: studioBackgroundFormValues(), pendingImageFile: studioBackgroundPendingFile, dirty: studioBackgroundDirty } : null;
  await loadPublicBranding();
  document.getElementById('content').innerHTML = await loadPersonalizationView();
  ensureStudioPrimaryColorControl();
  bindStudioBackgroundMode();
  bindStudioBackgroundUpload();
  restoreStudioBackgroundDraft(draft);
  syncStudioBackgroundFields();
  syncStudioBackgroundPreview();
  window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' }));
}
document.getElementById('content').addEventListener('click', async event => {
  const target = event.target.closest('[data-action^="studio-branding-"]');
  if (!target || state.view !== 'personalization') return;
  event.preventDefault();
  try {
    const kind = target.dataset.kind;
    if (target.dataset.action === 'studio-branding-save') await request(`/api/admin/studio-branding/${kind}/save`, { method: 'POST', body: JSON.stringify({ variant: target.dataset.variant || 'ORIGINAL' }) });
    else if (target.dataset.action === 'studio-branding-remove-background') await request(`/api/admin/studio-branding/${kind}/remove-background`, { method: 'POST' });
    else if (target.dataset.action === 'studio-branding-use-original') await request(`/api/admin/studio-branding/${kind}/use-original`, { method: 'POST' });
    else return;
    await refreshPersonalizationView({ preserveBackgroundDraft: true });
  } catch (error) { toast(error.message, true); }
});
document.getElementById('content').addEventListener('change', async event => {
  const input = event.target.closest('[data-studio-branding-upload]');
  if (!input || !input.files?.[0] || state.view !== 'personalization') return;
  const kind = input.dataset.studioBrandingUpload;
  const card = input.closest('[data-studio-branding-card]');
  const preview = card?.querySelector('[data-studio-branding-preview]');
  const stateLine = card?.querySelector('.studio-branding-state');
  if (preview) { preview.src = URL.createObjectURL(input.files[0]); preview.hidden = false; card.querySelector("[data-studio-branding-preview-fallback]")?.setAttribute("hidden", ""); }
  if (stateLine) stateLine.textContent = 'Preparando imagem...';
  card?.classList.add('studio-branding-processing');
  try {
    const form = new FormData();
    form.append('file', input.files[0]);
    const response = await fetch(`/api/admin/studio-branding/${kind}`, { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.success === false) throw new Error(body.message || 'Falha ao preparar a imagem.');
    await refreshPersonalizationView({ preserveBackgroundDraft: true });
  } catch (error) { if (stateLine) stateLine.textContent = 'Não foi possível preparar esta imagem.'; toast(error.message, true); }
  finally { card?.classList.remove('studio-branding-processing'); }
});
function studioBackgroundFormValues() {
  const values = {
    mode: document.querySelector('select[data-studio-background-mode]')?.value || 'SOLID',
    color: document.querySelector('[data-studio-background-color]')?.value || '#0A111E',
    color2: document.querySelector('[data-studio-background-color2]')?.value || '#101114',
    direction: document.querySelector('[data-studio-background-direction]')?.value || 'to right',
    overlay_opacity: Number(document.querySelector('[data-studio-background-opacity]')?.value || 0.35),
    studio_primary_color: document.querySelector('[data-studio-primary-color]')?.value || studioBrandingData?.studio_primary_color || '#2B6FD6',
    login_card_mode: document.querySelector('[data-studio-login-card-transparent]')?.checked ? 'TRANSPARENT' : 'SOLID',
    login_card_color: document.querySelector('[data-studio-login-card-color]')?.value || studioBrandingData?.login_card_color || '#E7EDF3'
  };
  Object.assign(loginCustomizationState, {
    mode: values.mode,
    systemColor: values.studio_primary_color,
    solidColor: values.color,
    gradientColor: values.color2,
    gradientDirection: values.direction,
    gradientStrength: values.overlay_opacity,
    cardMode: values.login_card_mode,
    cardColor: values.login_card_color,
    pendingImageFile: studioBackgroundPendingFile,
    pendingImageUrl: studioBackgroundPendingPreviewUrl,
    dirty: studioBackgroundDirty
  });
  return values;
}
function syncStudioBackgroundFields() {
  const mode = document.querySelector('select[data-studio-background-mode]')?.value || 'SOLID';
  document.querySelectorAll('[data-studio-background-card]').forEach(card => {
    card.dataset.backgroundMode = mode;
    card.querySelectorAll('[data-studio-background-fields]').forEach((fields) => {
      const modes = String(fields.dataset.studioBackgroundFields || '').split(/\s+/).filter(Boolean);
      const visible = modes.includes(mode);
      fields.hidden = !visible;
      fields.style.display = visible ? 'block' : 'none';
      fields.classList.toggle('is-visible', visible);
      fields.setAttribute('aria-hidden', visible ? 'false' : 'true');
    });

  });
}
function markStudioBackgroundDirty() {
  studioBackgroundDirty = true;
  loginCustomizationState.dirty = true;
  const button = document.querySelector('[data-action="studio-background-save"]');
  if (button) button.disabled = false;
  const stateLine = document.querySelector('[data-studio-background-dirty-state]');
  if (stateLine) { stateLine.textContent = 'Alterações não salvas'; stateLine.classList.add('is-dirty'); }
}
function ensureStudioPrimaryColorControl() {
  const card = document.querySelector('[data-studio-background-card]');
  if (!card || card.querySelector('[data-studio-primary-color]')) return;
  const wrapper = document.createElement('div');
  wrapper.className = 'field studio-primary-color-field';
  const value = studioBrandingData?.studio_primary_color || '#2B6FD6';
  wrapper.innerHTML = `<label for="studio-primary-color">Cor de destaque da marca</label><div class="wl-color-control"><input id="studio-primary-color" type="color" data-studio-primary-color value="${escapeHtml(value)}"><input class="wl-hex-input" type="text" data-studio-primary-hex value="${escapeHtml(value)}" maxlength="7" inputmode="text" aria-label="HEX da cor de destaque da marca"></div><small class="muted-copy">Usada na tela de acesso personalizada e nas prévias da marca. A interface do TecPlay mantém sua paleta própria.</small>`;
  card.querySelector('[data-studio-login-color-grid]')?.prepend(wrapper);
}
function stageStudioBackgroundFile(file) {
  if (!file || studioBackgroundPendingFile === file) return;
  const mode = document.querySelector('[data-studio-background-mode]');
  if (mode?.value === 'SOLID') { mode.value = 'IMAGE'; syncStudioBackgroundFields(); }
  if (studioBackgroundPendingPreviewUrl) URL.revokeObjectURL(studioBackgroundPendingPreviewUrl);
  studioBackgroundPendingFile = file;
  studioBackgroundPendingPreviewUrl = URL.createObjectURL(file);
  loginCustomizationState.pendingImageFile = file;
  loginCustomizationState.pendingImageUrl = studioBackgroundPendingPreviewUrl;
  const preview = document.querySelector('[data-studio-login-preview]');
  if (preview) {
    preview.dataset.previewImageUrl = studioBackgroundPendingPreviewUrl;
    preview.style.backgroundImage = `url("${studioBackgroundPendingPreviewUrl}")`;
  }
  const uploadLabel = document.querySelector('[data-studio-background-upload-label]');
  if (uploadLabel) uploadLabel.textContent = translateText('Trocar imagem');
  const fileName = document.querySelector('[data-studio-background-file-name]');
  if (fileName) fileName.textContent = `Arquivo selecionado: ${file.name}`;
  markStudioBackgroundDirty();
  syncStudioBackgroundPreview();
}
function bindStudioBackgroundUpload() {
  const input = document.querySelector('[data-studio-background-upload]');
  if (!input || input.dataset.bound === 'true') return;
  input.addEventListener('change', () => {
    try { stageStudioBackgroundFile(input.files?.[0]); }
    catch (error) { toast(error.message || 'Falha ao preparar o preview.', true); }
    input.value = '';
  });
  input.dataset.bound = 'true';
}
function syncStudioBackgroundPreview() {
  const previews = [...document.querySelectorAll('[data-studio-login-preview]')];
  if (!previews.length) return;
  const values = studioBackgroundFormValues();
  const contrast = studioContrastColor(values.login_card_color);
  previews.forEach(preview => {
    const imageUrl = loginCustomizationState.pendingImageUrl || preview.dataset.previewImageUrl || preview.dataset.imageUrl || loginCustomizationState.savedImageUrl || '';
    preview.dataset.previewImageUrl = loginCustomizationState.pendingImageUrl || preview.dataset.previewImageUrl || '';
    preview.dataset.loginCardMode = values.login_card_mode;
    preview.style.cssText = `${studioBackgroundStyle({ mode: values.mode, color: values.color, color2: values.color2, direction: values.direction, overlay_opacity: values.overlay_opacity, image_url: imageUrl })}--studio-preview-card-color:${values.login_card_color};--studio-preview-card-text:${contrast};--studio-preview-primary-color:${values.studio_primary_color};`;
  });
  scheduleStudioLoginPreviewFit();
  const output = document.querySelector('[data-studio-background-opacity-value]');
  if (output) output.textContent = `${Math.round(values.overlay_opacity * 100)}%`;
}
let studioLoginPreviewFitFrame = 0;
function scheduleStudioLoginPreviewFit() {
  if (studioLoginPreviewFitFrame) window.cancelAnimationFrame(studioLoginPreviewFitFrame);
  studioLoginPreviewFitFrame = window.requestAnimationFrame(() => {
    studioLoginPreviewFitFrame = 0;
    document.querySelectorAll('[data-studio-login-preview], [data-tenant-login-preview]').forEach(screen => {
      const card = screen.querySelector('[data-studio-preview-card], [data-tenant-preview-card]');
      if (!card || !screen.clientWidth || !screen.clientHeight) return;
      fitLoginPreview(screen);
    });
  });
}
window.addEventListener('resize', scheduleStudioLoginPreviewFit, { passive: true });
function bindStudioBackgroundMode() {
  const mode = document.querySelector('select[data-studio-background-mode]');
  if (!mode || mode.dataset.bound === 'true') return;
  const update = () => { syncStudioBackgroundFields(); syncStudioBackgroundPreview(); };
  mode.addEventListener('change', update);
  mode.addEventListener('input', update);
  mode.addEventListener('click', () => window.setTimeout(update, 0));
  mode.dataset.bound = 'true';
  update();
}
document.getElementById('content').addEventListener('click', async event => {
  const target = event.target.closest('[data-action="studio-background-save"]');
  if (!target || state.view !== 'personalization') return;
  target.disabled = true;
  try {
    const values = studioBackgroundFormValues();
    if (studioBackgroundPendingFile) {
      const form = new FormData();
      form.append('file', studioBackgroundPendingFile);
      form.append('mode', values.mode);
      const uploadResponse = await fetch('/api/admin/studio-branding/login-background', { method: 'POST', body: form, credentials: 'same-origin', headers: tabRequestHeaders() });
      const uploadBody = await uploadResponse.json().catch(() => ({}));
      if (!uploadResponse.ok || uploadBody.success === false) throw new Error(uploadBody.message || 'Falha ao salvar a imagem de fundo.');
    }
    await request('/api/admin/studio-branding/login-background', { method: 'PUT', body: JSON.stringify(values) });
    await refreshPersonalizationView();
  }
  catch (error) { toast(error.message, true); target.disabled = false; }
});
document.getElementById('content').addEventListener('click', async event => {
  const target = event.target.closest('[data-action="studio-background-remove"]');
  if (!target || state.view !== 'personalization') return;
  target.disabled = true;
  try {
    await request('/api/admin/studio-branding/login-background', { method: 'DELETE' });
    resetStudioBackgroundDraft();
    await refreshPersonalizationView();
  } catch (error) { toast(error.message || 'Não foi possível excluir a imagem de fundo.', true); target.disabled = false; }
});
document.getElementById('content').addEventListener('change', async event => {
  const cardTransparent = event.target.closest('[data-studio-login-card-transparent]');
  if (cardTransparent && state.view === 'personalization') { syncStudioBackgroundFields(); markStudioBackgroundDirty(); syncStudioBackgroundPreview(); return; }
  const mode = event.target.closest('[data-studio-background-mode]');
  if (mode) { markStudioBackgroundDirty(); syncStudioBackgroundFields(); syncStudioBackgroundPreview(); return; }
  const input = event.target.closest('[data-studio-background-upload]');
  if (!input || !input.files?.[0] || state.view !== 'personalization') return;
  try {
    stageStudioBackgroundFile(input.files[0]);
  } catch (error) { toast(error.message, true); }
  input.value = '';
});
document.getElementById('content').addEventListener('input', event => {
  if (!event.target.closest('[data-studio-background-card]')) return;
  const primary = event.target.closest('[data-studio-primary-color]');
  const primaryHex = event.target.closest('[data-studio-primary-hex]');
  if (primary || primaryHex) {
    const value = primary ? primary.value.toUpperCase() : primaryHex.value.trim().toUpperCase();
    if (/^#[0-9A-F]{6}$/.test(value)) {
      if (primary) document.querySelector('[data-studio-primary-hex]').value = value;
      else document.querySelector('[data-studio-primary-color]').value = value;
      markStudioBackgroundDirty();
      syncStudioBackgroundPreview();
    }
    return;
  }
  const mode = event.target.closest('[data-studio-background-mode]');
  if (mode) { markStudioBackgroundDirty(); syncStudioBackgroundFields(); syncStudioBackgroundPreview(); return; }
  const hex = event.target.closest('[data-studio-background-hex]');
  const hex2 = event.target.closest('[data-studio-background-hex2]');
  const cardHex = event.target.closest('[data-studio-login-card-hex]');
  if (hex && /^#[0-9A-F]{6}$/i.test(hex.value.trim())) document.querySelector('[data-studio-background-color]').value = hex.value.trim().toUpperCase();
  if (hex2 && /^#[0-9A-F]{6}$/i.test(hex2.value.trim())) document.querySelector('[data-studio-background-color2]').value = hex2.value.trim().toUpperCase();
  if (cardHex && /^#[0-9A-F]{6}$/i.test(cardHex.value.trim())) document.querySelector('[data-studio-login-card-color]').value = cardHex.value.trim().toUpperCase();
  const color = event.target.closest('[data-studio-background-color]');
  const color2 = event.target.closest('[data-studio-background-color2]');
  const cardColor = event.target.closest('[data-studio-login-card-color]');
  if (color) document.querySelector('[data-studio-background-hex]').value = color.value.toUpperCase();
  if (color2) document.querySelector('[data-studio-background-hex2]').value = color2.value.toUpperCase();
  if (cardColor) document.querySelector('[data-studio-login-card-hex]').value = cardColor.value.toUpperCase();
  markStudioBackgroundDirty();
  syncStudioBackgroundPreview();
});
function setAuthMode(mode) {
  const register = mode === 'register', google = mode === 'google', forgot = mode === 'forgot', reset = mode === 'reset';
  const login = !register && !google && !forgot && !reset;
  const form = document.getElementById('loginForm');
  form.dataset.authMode = google ? 'google' : register ? 'register' : forgot ? 'forgot' : reset ? 'reset' : 'login';
  if (!google) googleSignupCsrf = '';
  document.querySelectorAll('[data-google-only]').forEach(element => element.classList.toggle('hidden', !google));
  document.getElementById('loginSocial').classList.toggle('hidden', google || forgot || reset);
  document.querySelectorAll('[data-login-only]').forEach(element => element.classList.toggle('hidden', !login));
  document.querySelectorAll('[data-register-only]').forEach(element => element.classList.toggle('hidden', !register));
  document.querySelectorAll('[data-forgot-only]').forEach(element => element.classList.toggle('hidden', !forgot));
  document.querySelectorAll('[data-reset-only]').forEach(element => element.classList.toggle('hidden', !reset));
  document.querySelectorAll('.auth-register-only').forEach(element => {
    const visible = register || (google && !element.querySelector('#registerPasswordConfirm'));
    element.classList.toggle('hidden', !visible);
    element.querySelectorAll('input').forEach(input => { input.disabled = !visible; input.required = visible; });
  });
  document.querySelectorAll('.auth-reset-only').forEach(element => {
    element.classList.toggle('hidden', !reset);
    element.querySelectorAll('input').forEach(input => { input.disabled = !reset; input.required = reset; });
  });
  const emailField = document.getElementById('loginEmailField');
  const emailInput = document.getElementById('loginEmail');
  if (emailField) emailField.classList.toggle('hidden', reset);
  emailInput.type = register || forgot || google ? 'email' : 'text';
  emailInput.disabled = reset;
  emailInput.required = !reset;
  const password = document.getElementById('loginPassword');
  document.getElementById('loginPasswordField').classList.toggle('hidden', google || forgot || reset);
  password.disabled = google || forgot || reset; password.required = !google && !forgot && !reset;
  document.getElementById('loginEmail').readOnly = google;
  document.getElementById('loginPassword').autocomplete = register ? 'new-password' : 'current-password';
  document.getElementById('loginEmail').autocomplete = register ? 'email' : 'username';
  document.getElementById('loginError').textContent = '';
  document.getElementById('loginSuccess')?.classList.add('hidden');
}

async function showLogin() {
  clearAccountView();
  clearSystemMediaWarmup();
  scheduleIdleMapLibrary();
  state.user = null;
  const appShell = document.getElementById('appShell');
  const loginScreen = document.getElementById('loginScreen');
  appShell.classList.add('hidden');
  loginScreen.classList.remove('hidden');
  if (!hostTabBrandingData) loginScreen.classList.add('branding-pending');
  document.body.classList.add('host-login-active');
  if (hostTabBrandingData) {
    applyFavicon(hostTabBrandingData);
    applyCompanyStudioBranding(hostTabBrandingData, '');
    document.body.style.cssText = studioBackgroundStyle(hostTabBrandingData.login_background);
  }
  setAuthMode('login');
  document.getElementById('loginEmail').value = '';
  document.getElementById('loginPassword').value = '';
  applyLanguage(currentLanguage());
  // The server already supplied the domain identity in the HTML.
  if (!hostTabBrandingData) await loadPublicBranding();
  loginScreen.classList.remove('branding-pending');
  const resetToken = new URLSearchParams(location.search).get('reset_password') || sessionStorage.getItem('tecplay-password-reset-token');
  if (resetToken) {
    try {
      const reset = await request(`/api/auth/password-reset/validate?token=${encodeURIComponent(resetToken)}`);
      if (reset.valid) {
        sessionStorage.setItem('tecplay-password-reset-token', resetToken);
        const url = new URL(location.href); url.searchParams.delete('reset_password'); history.replaceState(null, '', url.pathname + url.search + url.hash);
        if (reset.branding) applyCompanyStudioBranding(reset.branding);
        document.getElementById('loginEmail').value = reset.email || '';
        setAuthMode('reset');
      } else {
        sessionStorage.removeItem('tecplay-password-reset-token');
        const url = new URL(location.href); url.searchParams.delete('reset_password'); history.replaceState(null, '', url.pathname + url.search + url.hash);
        document.getElementById('loginError').textContent = 'Este link de recuperação expirou ou já foi usado. Solicite um novo link.';
      }
    } catch (_) {
      document.getElementById('loginError').textContent = 'Não foi possível validar este link. Solicite um novo link de recuperação.';
    }
  }
  const googleButton = document.getElementById('googleLoginButton');
  if (googleButton) {
    resetGoogleLoginFeedback(googleButton);
    refreshGoogleLoginAvailability();
  }
  const oauthResult = new URLSearchParams(location.search).get('google_login');
  if (oauthResult === 'signup') {
    try {
      const profile = await request('/api/auth/google/signup');
      setAuthMode('google');
      googleSignupCsrf = profile.csrf;
      document.getElementById('registerName').value = profile.name;
      document.getElementById('loginEmail').value = profile.email;
      document.getElementById('registerCompanyName').focus();
    } catch (_) {
      clearGoogleSignupUrl();
      document.getElementById('loginError').textContent = translateText('Sessão de cadastro expirada. Entre com Google novamente.');
    }
  } else if (oauthResult) {
    const messages = { denied: 'Conta Google sem acesso autorizado. Use seu e-mail e senha.', failed: 'Não foi possível entrar com Google. Tente novamente.' };
    document.getElementById('loginError').textContent = translateText(messages[oauthResult] || messages.failed);
    const url = new URL(location.href);
    url.searchParams.delete('google_login');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  loginScreen.classList.remove('branding-pending');
}
async function showApp() {
  const appShell = document.getElementById('appShell');
  const loginScreen = document.getElementById('loginScreen');
  appShell.classList.add('hidden');
  loginScreen.classList.add('hidden', 'branding-pending');
  document.body.classList.remove('host-login-active');
  document.body.removeAttribute('style');
  // Branding and palette must not block navigation or the first view.
  void loadPublicBranding().catch(() => {});
  void loadAndApplySystemPalette().catch(() => {});
  // Populate the hidden switcher and decode its logos as soon as the session
  // is available, before the company menu is opened.
  if (typeof loadSamCompanySwitcherOptions === 'function') void loadSamCompanySwitcherOptions().catch(() => {});
  updateSystemColorsEntry();
  document.getElementById('userName').textContent = state.user.name;
  document.getElementById('userRole').textContent = translateText(state.user.role === 'SUPER_ADMIN' ? 'SUPER ADMIN' : state.user.organizationRole === 'EDITOR' ? 'EDITOR' : 'ADMINISTRADOR DA EMPRESA');
  applyLanguage(currentLanguage());
  appShell.classList.remove('hidden');
  try { await renderView(); } catch (error) { console.warn('[TechPlay] Não foi possível carregar a tela inicial.', error); document.getElementById('content').innerHTML = `<div class="panel"><div class="empty"><strong>Não foi possível carregar a tela.</strong><br>${escapeHtml(error.message || 'Tente atualizar a página.')}</div></div>`; }
  // Maps and playlist media are loaded when their views are opened.
}
function tuckTechnicalAppFields() {
  const fields = [...document.querySelectorAll('#content [data-wl-field="slug"], #content [data-wl-field="application_id"], #content [data-wl-field="version_code"]')]
    .filter((input) => !input.closest('details'));
  if (!fields.length) return;
  const details = document.createElement('details');
  details.className = 'wl-technical-fields';
  details.innerHTML = '<summary>Opções avançadas</summary><p class="muted-copy">Preenchidas automaticamente. Só altere se souber o que está fazendo.</p>';
  (fields[0].closest('.field') || fields[0]).before(details);
  fields.forEach((input) => details.append(input.closest('.field') || input));
}
new MutationObserver(tuckTechnicalAppFields).observe(document.getElementById('content'), { childList: true, subtree: true });
document.getElementById('loginForm')?.addEventListener('input', () => {
  const form = document.getElementById('loginForm');
  const confirm = document.getElementById('registerPasswordConfirm');
  const mismatch = form.dataset.authMode === 'register' && confirm.value && confirm.value !== document.getElementById('loginPassword').value;
  confirm.setCustomValidity(mismatch ? 'As senhas não coincidem.' : '');
});
document.getElementById('loginForm')?.addEventListener('click', (event) => {
  const toggle = event.target.closest('[data-toggle-password]');
  if (!toggle) return;
  const input = document.getElementById(toggle.dataset.togglePassword);
  if (!input) return;
  const visible = input.type === 'text';
  input.type = visible ? 'password' : 'text';
  toggle.setAttribute('aria-pressed', String(!visible));
  const label = translateText(visible ? 'Mostrar senha' : 'Ocultar senha');
  toggle.setAttribute('aria-label', label);
  toggle.title = label;
});
// Agendamento por mídia: datas, dias da semana e horário (avaliados no app de TV).
const SCHEDULE_DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
function scheduleForm(schedule = {}) {
  const value = (key) => escapeHtml(schedule?.[key] || '');
  const days = SCHEDULE_DAYS.map((label, day) => `<label class="schedule-day"><input type="checkbox" name="days" value="${day}" ${schedule?.days?.includes(day) ? 'checked' : ''}><span>${label}</span></label>`).join('');
  return `<p class="muted-copy">Deixe em branco para exibir sempre. A TV usa o relógio dela.</p><div class="schedule-grid"><div class="field"><label>Do dia</label><input type="date" name="startDate" value="${value('startDate')}"></div><div class="field"><label>Até o dia</label><input type="date" name="endDate" value="${value('endDate')}"></div><div class="field"><label>Das</label><input type="time" name="startTime" value="${value('startTime')}"></div><div class="field"><label>Às</label><input type="time" name="endTime" value="${value('endTime')}"></div></div><div class="field"><label>Dias da semana (nenhum marcado = todos)</label><div class="schedule-days">${days}</div></div>`;
}
async function savedItemId(row, editor) {
  if (row.dataset.itemId) return row.dataset.itemId;
  if (row.dataset.playlistItemId) return row.dataset.playlistItemId;
  const playlistId = editor.dataset.playlistId;
  const zone = row.dataset.zoneId || 'main';
  const same = [...editor.querySelectorAll('[data-playlist-item]')].filter((entry) => entry.dataset.mediaId === row.dataset.mediaId && (entry.dataset.zoneId || 'main') === zone);
  const position = same.indexOf(row);
  await savePlaylistEditor({ silent: true });
  const { playlist } = await request(`${playlistBase(editor.dataset.orgId)}/playlists/${encodeURIComponent(playlistId)}`);
  return playlist.items.filter((item) => item.media_asset_id === row.dataset.mediaId && (item.zone_id || 'main') === zone)[position]?.id;
}
document.getElementById('content').addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-action="playlist-schedule-item"]');
  if (!trigger) return;
  event.preventDefault();
  const row = trigger.closest('[data-playlist-item]');
  const editor = document.querySelector('[data-playlist-editor]');
  if (!row || !editor) return;
  let current = null;
  try { current = JSON.parse(row.dataset.schedule || 'null'); } catch (_) { current = null; }
  openModal('Quando exibir', scheduleForm(current || {}), 'Salvar agendamento', async (form) => {
    const body = { startDate: form.get('startDate'), endDate: form.get('endDate'), startTime: form.get('startTime'), endTime: form.get('endTime'), days: form.getAll('days').map(Number) };
    try {
      const itemId = await savedItemId(row, editor);
      const playlistId = editor.dataset.playlistId;
      const { schedule } = await request(`${playlistBase(editor.dataset.orgId)}/playlists/${encodeURIComponent(playlistId)}/items/${encodeURIComponent(itemId)}/schedule`, { method: 'PUT', body: JSON.stringify(body) });
      const target = row.isConnected ? row : document.querySelector(`[data-playlist-item][data-item-id="${itemId}"]`);
      if (target) {
        target.dataset.itemId = itemId;
        target.dataset.schedule = JSON.stringify(schedule);
      }
      toast('Agendamento salvo.');
    } catch (error) { toast(error.message, true); return false; }
  });
});
const playlistItemMarkupBeforeSchedule = playlistItemMarkup;
playlistItemMarkup = function playlistItemMarkupWithSchedule(item, index, total) {
  return playlistItemMarkupBeforeSchedule(item, index, total)
    .replace(/data-playlist-item(="")?(?=[\s>])/, `data-playlist-item data-item-id="${escapeHtml(item.playlist_id ? item.id : '')}" data-schedule="${escapeHtml(JSON.stringify(item.schedule || null))}"`);
};
// A logo é salva assim que a imagem fica pronta; resta um só "Salvar" na personalização.
let pendingLogoSave = null;
function rememberLogoSave(scope, kind) {
  const selector = `[data-action="${scope}-branding-save"][data-kind="${kind}"]`;
  pendingLogoSave = { selector, previous: document.querySelector(selector), until: Date.now() + 15000 };
}
document.addEventListener('change', (event) => {
  const input = event.target.closest?.('[data-studio-branding-upload], [data-tenant-branding-upload]');
  if (!input?.files?.[0]) return;
  if (input.dataset.studioBrandingUpload) rememberLogoSave('studio', input.dataset.studioBrandingUpload);
  else rememberLogoSave('tenant', input.dataset.tenantBrandingUpload);
}, true);
document.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-action$="-branding-remove-background"], [data-action$="-branding-use-original"]');
  if (button) rememberLogoSave(button.dataset.action.split('-')[0], button.dataset.kind);
}, true);
new MutationObserver(() => {
  if (!pendingLogoSave) return;
  if (Date.now() > pendingLogoSave.until) { pendingLogoSave = null; return; }
  const button = document.querySelector(pendingLogoSave.selector);
  if (!button || button === pendingLogoSave.previous) return;
  pendingLogoSave = null;
  button.click();
}).observe(document.getElementById('content'), { childList: true, subtree: true });
// Aviso do período de teste no painel da empresa.
function trialNoticeText(licenses) {
  const trials = licenses.filter((license) => license.license_type === 'TRIAL' && license.expires_at);
  if (!trials.length || trials.length !== licenses.length) return '';
  const end = Math.max(...trials.map((license) => Date.parse(license.expires_at)));
  const days = Math.ceil((end - Date.now()) / 86400000);
  if (days <= 0) return 'Seu período de teste terminou: as telas pararam de exibir. Fale com o suporte para contratar.';
  return `Período de teste: ${trials.length === 1 ? '1 tela' : trials.length + ' telas'} por mais ${days === 1 ? '1 dia' : days + ' dias'}.`;
}
async function showTrialNotice() {
  if (state.view !== 'overview' || state.user?.role !== 'TENANT_ADMIN') return;
  const header = document.querySelector('#content .dashboard-overview-header');
  if (!header || header.parentElement.querySelector('[data-trial-notice]')) return;
  const notice = document.createElement('div');
  notice.className = 'panel trial-notice';
  notice.dataset.trialNotice = '';
  notice.hidden = true;
  header.after(notice);
  try {
    const text = trialNoticeText((await requestCached('/api/studio/licenses')).licenses || []);
    notice.textContent = text;
    notice.hidden = !text;
  } catch (_) { notice.remove(); }
}
new MutationObserver(() => { void showTrialNotice(); }).observe(document.getElementById('content'), { childList: true });
// Link de uso único (convite ou redefinição de senha). Fica fora do modalRoot para sobreviver à navegação.
function showAccessLink(accessPath) {
  if (!accessPath) return;
  const url = new URL(accessPath, location.origin).href;
  const overlay = document.createElement('div');
  overlay.className = 'modal-backdrop';
  overlay.innerHTML = `<div class="modal"><div class="modal-header"><h3>Link para criar a senha</h3></div><div class="modal-body"><p class="muted-copy">Envie este link à pessoa. Vale por 48 horas e só funciona uma vez.</p><div class="field"><input readonly value="${escapeHtml(url)}"></div></div><div class="modal-footer"><button type="button" class="btn btn-ghost" data-close>Fechar</button><button type="button" class="btn btn-primary" data-copy>Copiar link</button></div></div>`;
  overlay.addEventListener('click', async (event) => {
    if (event.target.closest('[data-close]')) overlay.remove();
    if (!event.target.closest('[data-copy]')) return;
    try { await navigator.clipboard.writeText(url); toast('Link copiado.'); }
    catch { overlay.querySelector('input').select(); toast('Selecione e copie o link.', true); }
  });
  document.body.append(overlay);
}
function openSetPasswordDialog(token) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-backdrop';
  overlay.innerHTML = `<form class="modal"><div class="modal-header"><h3>Crie sua senha</h3></div><div class="modal-body"><div class="field"><label>Nova senha</label><input name="password" type="password" autocomplete="new-password" minlength="8" required><small class="muted-copy">Use pelo menos 8 caracteres.</small></div><div class="field"><label>Repita a senha</label><input name="confirm" type="password" autocomplete="new-password" minlength="8" required></div><p class="error-text" role="alert"></p></div><div class="modal-footer"><button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary">Salvar senha</button></div></form>`;
  overlay.querySelector('[data-close]').addEventListener('click', () => overlay.remove());
  overlay.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const error = overlay.querySelector('.error-text');
    if (form.get('password') !== form.get('confirm')) { error.textContent = 'As senhas não coincidem.'; return; }
    try {
      await request('/api/auth/set-password', { method: 'POST', body: JSON.stringify({ token, password: form.get('password') }) });
      overlay.remove();
      toast('Senha criada. Entre com seu e-mail e a nova senha.');
    } catch (failure) { error.textContent = failure.message; }
  });
  document.body.append(overlay);
  overlay.querySelector('input').focus();
}
async function openAccessLinkFromUrl() {
  const token = new URLSearchParams(location.hash.slice(1)).get('access');
  if (!token) return;
  history.replaceState(null, '', location.pathname);
  openSetPasswordDialog(token);
}
window.addEventListener('hashchange', () => { void openAccessLinkFromUrl(); });
async function bootstrap() {
  void openAccessLinkFromUrl();
  if (new URLSearchParams(location.search).has('reset_password')) { await showLogin(); return; }
  try { const data = await request('/api/auth/me'); if (data.user) { state.user = await restoreTenantOrganizationPreference(data.user); await showApp(); } else await showLogin(); } catch (_) { await showLogin(); }
}
queueMicrotask(bootstrap);

// Keep APK generation as one idempotent UI action. This wrapper is installed
// once, outside the rerendered HTML, so polling never adds another listener.
let wlPendingAutosave = null;
localizedText('As alterações são salvas automaticamente.', 'Changes are saved automatically.', 'Los cambios se guardan automáticamente.');
localizedText('Bloquear gerações', 'Block builds', 'Bloquear generaciones');
localizedText('Defina o nome e envie a logo.', 'Set the name and upload the logo.', 'Define el nombre y sube el logo.');
localizedText('Escolha as cores e confira a prévia.', 'Choose colors and review the preview.', 'Elige los colores y revisa la vista previa.');
localizedText('Gere o APK e acompanhe o progresso.', 'Generate the APK and track progress.', 'Genera el APK y sigue el progreso.');
localizedText('Liberar ilimitadas', 'Allow unlimited builds', 'Permitir generaciones ilimitadas');
localizedText('Liberar uma geração', 'Allow one build', 'Permitir una generación');
localizedText('Gerações ilimitadas', 'Unlimited builds', 'Generaciones ilimitadas');
localizedText('Uma geração liberada', 'One build authorized', 'Una generación autorizada');
localizedText('Entre em contato com o administrador para liberar uma geração.', 'Contact the administrator to authorize a build.', 'Contacta al administrador para autorizar una generación.');
localizedText('A numeração Android é preenchida automaticamente.', 'Android version numbering is filled automatically.', 'La numeración de Android se completa automáticamente.');
let wlAutosaveChain = Promise.resolve();
function flushWhiteLabelAutosave() {
  if (!wlPendingAutosave) return wlAutosaveChain;
  const pending = wlPendingAutosave;
  clearTimeout(pending.timer);
  wlPendingAutosave = null;
  wlAutosaveChain = wlAutosaveChain.catch(() => {}).then(() => request(pending.url, {
    method: 'PUT', body: JSON.stringify(pending.body)
  }));
  return wlAutosaveChain;
}
document.addEventListener('input', event => {
  const input = event.target.closest?.('[data-wl-field]');
  if (!input || !whiteLabelOrganizationId() || !input.validity.valid) return;
  const key = input.dataset.wlField;
  if (!['display_name', 'slug', 'application_id', 'primary_color', 'background_color', 'version_name', 'version_code'].includes(key)) return;
  if (!input.value.trim() || (key === 'version_code' && (!Number.isInteger(Number(input.value)) || Number(input.value) < 1))) return;
  const url = whiteLabelApiUrl(`/api/admin/organizations/${whiteLabelOrganizationId()}/white-label`);
  if (wlPendingAutosave && wlPendingAutosave.url !== url) void flushWhiteLabelAutosave().catch(error => toast(error.message, true));
  if (!wlPendingAutosave) wlPendingAutosave = { url, body: {} };
  const pending = wlPendingAutosave;
  pending.body[key] = key === 'version_code' ? Number(input.value) : input.value;
  clearTimeout(pending.timer);
  pending.timer = setTimeout(() => { void flushWhiteLabelAutosave().catch(error => toast(error.message, true)); }, 700);
});
queueMicrotask(() => {
  const baseBuildView = loadWhiteLabelView;
  loadWhiteLabelView = async function buildSafeWhiteLabelView() {
    let html = await baseBuildView();
    const buildsPayload = await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds`);
    const builds = buildsPayload.builds || [];
    wlBuildEtaSamples = builds.filter(job => job.status === 'SUCCESS')
      .map(job => (Date.parse(job.finished_at) - Date.parse(job.started_at)) / 1000)
      .filter(seconds => Number.isFinite(seconds) && seconds > 0).slice(0, 10);
    const readField = key => html.match(new RegExp(`data-wl-field="${key}"[^>]*value="([^"]*)"`))?.[1] || '—';
    const applicationId = readField('application_id');
    const versionCode = Number(readField('version_code'));
    const active = builds.find(job => job.application_id === applicationId && Number(job.version_code) === versionCode && ['QUEUED', 'BUILDING'].includes(job.status));
    const current = builds.find(job => job.is_current);
    const admin = state.user?.role === 'SUPER_ADMIN';
    const permission = admin
      ? (await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds/permission`)).permission
      : buildsPayload.permission;
    const authorized = admin || Boolean(permission?.unlimited || permission?.remaining > 0);
    const disabled = Boolean(active || whiteLabelBuildInFlight || !authorized);
    const label = active || whiteLabelBuildInFlight ? 'Criando versão…' : current?.status === 'SUCCESS' ? 'Gerar nova versão' : 'Gerar APK';
    const displayedJob = active || null;
    const progressPercent = displayedJob?.status === 'SUCCESS' ? 100 : displayedJob ? Math.max(0, Math.min(99, Number(displayedJob.progress_percent) || 0)) : whiteLabelBuildInFlight ? 0 : null;
    const progressPhase = displayedJob?.progress_phase || (active?.status === 'QUEUED' ? 'Aguardando início' : 'Preparando o projeto');
    const progressMarkup = `<div class="wl-build-progress" data-wl-progress ${progressPercent === null ? 'hidden' : ''} aria-live="polite"><div class="wl-build-progress-meta"><span data-wl-progress-phase>${escapeHtml(progressPhase)}</span><strong data-wl-progress-percent>${progressPercent ?? 0}%</strong></div><div class="wl-build-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progressPercent ?? 0}"><span style="width:${progressPercent ?? 0}%"></span></div><small data-wl-progress-eta></small></div>`;
    const field = key => escapeHtml(readField(key));
    if (active) setTimeout(() => {
      if (document.querySelector('.wl-build-card')?.dataset.wlJob === active.id)
        pollWhiteLabelBuild(active.id).catch(() => {});
    }, 0);
    const permissionLabel = permission?.unlimited ? 'Gerações ilimitadas' : permission?.remaining > 0 ? 'Uma geração liberada' : 'Entre em contato com o administrador para liberar uma geração.';
    const controls = admin ? `<div class="actions"><button type="button" class="btn btn-secondary" data-wl-permission="1">Liberar uma geração</button><button type="button" class="btn btn-ghost" data-wl-permission="-1">Liberar ilimitadas</button><button type="button" class="btn btn-ghost" data-wl-permission="0">Bloquear gerações</button></div>` : '';
    const buildCard = `<section class="panel wl-build-card" data-wl-job="${escapeHtml(displayedJob?.id || '')}"><div class="panel-header"><div><h3>Gerar versão do aplicativo</h3><small>As alterações são salvas automaticamente.</small></div></div><ol class="wl-build-guide"><li><button type="button" class="btn btn-ghost" data-wl-guide="name">Defina o nome e envie a logo.</button></li><li><button type="button" class="btn btn-ghost" data-wl-guide="colors">Escolha as cores e confira a prévia.</button></li><li>Gere o APK e acompanhe o progresso.</li></ol><small>A numeração Android é preenchida automaticamente.</small><div class="wl-build-summary"><div><span>Nome</span><strong>${field('display_name')}</strong></div><div><span>Versão</span><strong>${field('version_name')}</strong></div></div>${progressMarkup}<div class="wl-build-download" data-wl-download hidden></div><div class="wl-build-footer"><span class="wl-build-hint" data-wl-build-hint>${active ? 'Uma versão já está sendo criada.' : permissionLabel}</span>${controls}<div class="actions"><button type="button" class="btn btn-primary" data-action="wl-build" data-wl-build data-regenerate="${current?.status === 'SUCCESS' ? 'true' : 'false'}" data-status="${escapeHtml(active?.status || current?.status || '')}" ${disabled ? 'disabled' : ''}>${label}</button></div></div></section>`;
    const historyStart = Math.max(
      html.lastIndexOf('<section class="panel"><div class="panel-header"><div><h3>Histórico de builds</h3>'),
      html.lastIndexOf('<section class="panel wl-build-history-panel"><div class="panel-header"><div><h3>Histórico de builds</h3>')
    );
    if (historyStart >= 0) {
      const historyEnd = html.indexOf('</section>', historyStart);
       const history = `<section class="panel wl-build-history-panel"><div class="panel-header"><div><h3>Versões do aplicativo</h3><small>Cada ação fica registrada no histórico.</small></div></div>${builds.length ? `<div class="table-wrap"><table><thead><tr><th>Versão</th><th>Code</th><th>Application ID</th><th>Status</th><th>Criado em</th><th>Tamanho</th><th>SHA-256</th><th>Ação</th></tr></thead><tbody>${builds.map(job => { const pending = ['QUEUED', 'BUILDING'].includes(job.status); const jobProgress = Math.max(0, Math.min(100, Number(job.progress_percent) || 0)); const progressInfo = pending ? `<span class="wl-history-progress">${jobProgress}% · ${escapeHtml(job.progress_phase || 'Em andamento')}</span>` : ''; const deleteButton = ['SUCCESS', 'FAILED'].includes(job.status) ? `<button type="button" class="btn btn-icon-danger" title="Excluir versão" aria-label="Excluir versão" data-action="wl-delete-build" data-id="${escapeHtml(job.id)}">${icon('trash')}</button>` : ''; return `<tr><td>${escapeHtml(job.version_name || '—')}</td><td>${job.version_code || '—'}</td><td>${escapeHtml(job.application_id || '—')}</td><td>${badge(job.status)}${job.is_current ? '<span class="badge">Atual</span>' : ''}${progressInfo}</td><td>${date(job.created_at)}</td><td>${wlFormatBytes(job.artifact_size)}</td><td>${escapeHtml(job.artifact_sha256 ? `${job.artifact_sha256.slice(0, 8)}…${job.artifact_sha256.slice(-8)}` : '—')}</td><td class="wl-build-actions">${job.status === 'SUCCESS' ? `<a class="btn btn-secondary" href="${tabUrl(`/api/admin/android-builds/${job.id}/download`)}">Download APK</a>${deleteButton}` : job.status === 'FAILED' ? `<span class="build-error">${escapeHtml(job.error_summary || 'Falha ao gerar o APK.')}</span><button type="button" class="btn btn-ghost" data-action="wl-retry-build">Tentar novamente</button>${deleteButton}` : '—'}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty">Nenhuma versão gerada.</div>'}</section>`;
      html = `${html.slice(0, historyStart)}${history}${html.slice(historyEnd + '</section>'.length)}`;
    }
    const headerBuildButton = /<button class="btn btn-primary" data-action="wl-build">Gerar APK<\/button>/;
    html = html.replace(headerBuildButton, '');
    const finalHistoryStart = html.lastIndexOf('<section class="panel wl-build-history-panel"><div class="panel-header"><div><h3>Versões do aplicativo</h3>');
    return finalHistoryStart >= 0 ? `${html.slice(0, finalHistoryStart)}${buildCard}${html.slice(finalHistoryStart)}` : `${html}${buildCard}`;
  };

  const content = document.getElementById('content');
  content.addEventListener('click', async event => {
    const guide = event.target.closest('[data-wl-guide]');
    if (guide) {
      const selector = guide.dataset.wlGuide === 'name' ? '[data-wl-field="display_name"]' : '[data-wl-field="primary_color"]';
      const input = content.querySelector(selector);
      input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input?.focus(); return;
    }
    const permissionButton = event.target.closest('[data-wl-permission]');
    if (permissionButton && state.user?.role === 'SUPER_ADMIN') {
      event.preventDefault(); event.stopImmediatePropagation();
      try {
        await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds/permission`, { method: 'PUT', body: JSON.stringify({ remaining: Number(permissionButton.dataset.wlPermission) }) });
        await refreshWhiteLabelViewPreservingScroll();
      } catch (error) { toast(error.message, true); }
      return;
    }
    const target = event.target.closest('[data-action="wl-build"], [data-action="wl-retry-build"], [data-action="wl-delete-build"]');
    if (!target || !whiteLabelOrganizationId()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (target.dataset.action === 'wl-delete-build') {
       if (!confirm(translateText('Excluir esta versão?\n\nO registro, o APK e os arquivos desta geração serão removidos.'))) return;
      try {
        await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds/${encodeURIComponent(target.dataset.id)}`, { method: 'DELETE' });
        await refreshWhiteLabelViewPreservingScroll();
      } catch (error) { toast(error.message, true); }
      return;
    }
    if (whiteLabelBuildInFlight || target.disabled) return;
    whiteLabelBuildInFlight = true;
    whiteLabelBuildBlocked = false;
    target.disabled = true;
    target.textContent = 'Criando versão…';
    wlPaintBuildProgress({ status: 'QUEUED', progress_percent: 0, progress_phase: 'Aguardando início' });
    try {
      await flushWhiteLabelAutosave();
      const queued = await wlJson(`/api/admin/organizations/${whiteLabelOrganizationId()}/android-builds`, { method: 'POST', body: JSON.stringify({ regenerate: target.dataset.regenerate === 'true' }) });
      await refreshWhiteLabelViewPreservingScroll();
      if (queued.job?.id) {
        const job = await pollWhiteLabelBuild(queued.job.id);
        whiteLabelBuildInFlight = false;
        whiteLabelBuildBlocked = false;
        wlSyncDirtyState();
      } else {
        whiteLabelBuildInFlight = false;
        await refreshWhiteLabelViewPreservingScroll();
      }
    } catch (error) {
      whiteLabelBuildInFlight = false;
      await refreshWhiteLabelViewPreservingScroll().catch(() => {});
      toast(error.message, true);
    }
  }, true);
  content.addEventListener('input', event => {
    if (event.target.closest('[data-wl-field="application_id"], [data-wl-field="version_name"], [data-wl-field="version_code"]')) whiteLabelBuildBlocked = false;
  }, true);
});
