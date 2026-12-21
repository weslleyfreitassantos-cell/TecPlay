/* Aparências por campanha: máscara visual (cores, fonte, modelo, posições) salva pela empresa e reaplicada em campanhas
   do mesmo tipo. Aplicar copia os campos para o formulário da campanha; a renderização continua lendo os mesmos campos. */
localizedText("Aparência da empresa", "Company look", "Apariencia de la empresa");
localizedText("Aplicar aparência salva…", "Apply a saved look…", "Aplicar una apariencia guardada…");
localizedText("Aplicar", "Apply", "Aplicar");
localizedText("Nome para salvar esta aparência", "Name to save this look", "Nombre para guardar esta apariencia");
localizedText("Salvar como aparência", "Save as look", "Guardar como apariencia");
localizedText("Aparência aplicada. Salve a campanha para manter.", "Look applied. Save the campaign to keep it.", "Apariencia aplicada. Guarde la campaña para conservarla.");
localizedText("Aparência salva para a empresa.", "Look saved for the company.", "Apariencia guardada para la empresa.");
localizedText("Aparência removida.", "Look removed.", "Apariencia eliminada.");
localizedText("Remover esta aparência? Campanhas que já a usam não mudam.", "Remove this look? Campaigns already using it do not change.", "¿Eliminar esta apariencia? Las campañas que ya la usan no cambian.");
localizedText("Informe um nome para a aparência.", "Enter a name for the look.", "Indique un nombre para la apariencia.");
localizedText("Não foi possível salvar a aparência.", "Could not save the look.", "No se pudo guardar la apariencia.");
localizedText("Aparências das campanhas da empresa", "Company campaign looks", "Apariencias de las campañas de la empresa");
localizedText("Máscaras visuais salvas por tipo de campanha. Aplique dentro da campanha, em \"Aparência da empresa\".", "Visual looks saved per campaign type. Apply them inside the campaign, under \"Company look\".", "Apariencias visuales guardadas por tipo de campaña. Aplíquelas dentro de la campaña, en \"Apariencia de la empresa\".");
localizedText("Nova aparência de Previsão do tempo", "New Weather look", "Nueva apariencia de Pronóstico del tiempo");
localizedText("Nova aparência de Notícias", "New News look", "Nueva apariencia de Noticias");
localizedText("Nenhuma aparência salva ainda. Abra uma campanha, ajuste o visual e use \"Salvar como aparência\".", "No saved looks yet. Open a campaign, adjust the look and use \"Save as look\".", "Aún no hay apariencias guardadas. Abra una campaña, ajuste el estilo y use \"Guardar como apariencia\".");
localizedText("Previsão do tempo", "Weather", "Pronóstico del tiempo");
localizedText("Notícias", "News", "Noticias");

const APPEARANCE_FIELDS = ['accentColor', 'textColor', 'titleColor', 'sourceColor', 'fontFamily', 'fontSize', 'iconStyle'];
const APPEARANCE_TYPE_LABEL = { weather: 'Previsão do tempo', news: 'Notícias' };
let appearanceCache = [];

async function appearanceLoad(type) {
  const data = await request(`/api/org/campaign-appearances${type ? `?type=${encodeURIComponent(type)}` : ''}`);
  return { items: data.appearances || [], canManage: Boolean(data.can_manage) };
}

function appearanceModalType(modal) {
  if (!modal) return '';
  if (modal.querySelector('.weather-editor')) return 'weather';
  if (modal.querySelector('[data-news-form]')) return 'news';
  return '';
}

function appearanceCollect(modal, type) {
  const look = {};
  const get = (name) => modal.querySelector(`[name="${name}"]`);
  for (const key of APPEARANCE_FIELDS) { const el = get(key); if (el && String(el.value || '').trim()) look[key] = String(el.value).trim(); }
  if (type === 'weather') {
    const tpl = get('templateKey'); if (tpl?.value) look.templateKey = tpl.value;
    try { const layout = JSON.parse(get('layoutJson')?.value || '{}'); if (layout && Object.keys(layout).length) look.layout = layout; } catch (_) { /* layout inválido: ignora */ }
  }
  return look;
}

function appearanceApply(modal, type, look) {
  const fire = (el) => { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  for (const key of APPEARANCE_FIELDS) {
    if (look[key] === undefined) continue;
    const el = modal.querySelector(`[name="${key}"]`);
    if (!el) continue;
    el.value = String(look[key]);
    fire(el);
  }
  if (type === 'weather' && look.layout) {
    const hidden = modal.querySelector('[name="layoutJson"]');
    if (hidden) hidden.value = JSON.stringify(look.layout);
    for (const [part, pos] of Object.entries(look.layout)) {
      const layer = modal.querySelector(`[data-weather-drag-key="${CSS.escape(part)}"]`);
      if (layer && pos) { layer.style.left = `${pos.x}%`; layer.style.top = `${pos.y}%`; }
    }
  }
}

async function appearanceInjectBar(modal) {
  const type = appearanceModalType(modal);
  const body = modal?.querySelector('.modal-body');
  if (!type || !body || body.querySelector('[data-ap-bar]')) return;
  const t = (text) => escapeHtml(translateText(text));
  let items = [], canManage = false;
  try { ({ items, canManage } = await appearanceLoad(type)); } catch (_) { return; }
  if (!document.body.contains(modal) || body.querySelector('[data-ap-bar]')) return;
  appearanceCache = items;
  const options = items.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('');
  const bar = `<div class="ap-bar" data-ap-bar><strong>${t('Aparência da empresa')}</strong>
    ${items.length ? `<div class="ap-row"><select data-ap-select aria-label="${t('Aplicar aparência salva…')}"><option value="">${t('Aplicar aparência salva…')}</option>${options}</select><button type="button" class="btn btn-secondary" data-ap-apply>${t('Aplicar')}</button></div>` : ''}
    ${canManage ? `<div class="ap-row"><input data-ap-name maxlength="100" placeholder="${t('Nome para salvar esta aparência')}" aria-label="${t('Nome para salvar esta aparência')}"><button type="button" class="btn btn-ghost" data-ap-save>${t('Salvar como aparência')}</button></div>` : ''}</div>`;
  body.insertAdjacentHTML('afterbegin', bar);
  body.querySelector('[data-ap-name]')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') event.preventDefault(); });
}

const appearanceBaseOpenModal = openModal;
openModal = function openModalWithAppearances(...args) {
  const result = appearanceBaseOpenModal(...args);
  const modal = document.getElementById('activeModal');
  if (modal && appearanceModalType(modal)) void appearanceInjectBar(modal);
  return result;
};

document.addEventListener('click', async (event) => {
  if (!(event.target instanceof Element)) return;
  const modal = event.target.closest('#activeModal');
  const apply = event.target.closest('[data-ap-apply]');
  if (apply && modal) {
    event.preventDefault();
    const chosen = appearanceCache.find((item) => item.id === modal.querySelector('[data-ap-select]')?.value);
    if (!chosen) return;
    appearanceApply(modal, appearanceModalType(modal), chosen.look || {});
    toast(translateText('Aparência aplicada. Salve a campanha para manter.'));
    return;
  }
  const save = event.target.closest('[data-ap-save]');
  if (save && modal) {
    event.preventDefault();
    const type = appearanceModalType(modal);
    const name = String(modal.querySelector('[data-ap-name]')?.value || '').trim();
    if (!name) { toast(translateText('Informe um nome para a aparência.'), true); return; }
    try {
      await request('/api/org/campaign-appearances', { method: 'POST', body: JSON.stringify({ campaignType: type, name, look: appearanceCollect(modal, type) }) });
      toast(translateText('Aparência salva para a empresa.'));
      modal.querySelector('[data-ap-bar]')?.remove();
      await appearanceInjectBar(modal);
      document.querySelectorAll('[data-ap-gallery]').forEach((el) => void appearanceGalleryFill(el));
    } catch (_) { toast(translateText('Não foi possível salvar a aparência.'), true); }
    return;
  }
  const del = event.target.closest('[data-ap-delete]');
  if (del) {
    if (!window.confirm(translateText('Remover esta aparência? Campanhas que já a usam não mudam.'))) return;
    try {
      await request(`/api/org/campaign-appearances/${encodeURIComponent(del.dataset.apDelete)}`, { method: 'DELETE' });
      toast(translateText('Aparência removida.'));
      const gallery = del.closest('[data-ap-gallery]');
      if (gallery) await appearanceGalleryFill(gallery);
    } catch (error) { toast(error.message, true); }
    return;
  }
  if (event.target.closest('[data-ap-new-weather]')) { await openWeatherEditor(''); return; }
  if (event.target.closest('[data-ap-new-news]')) { await openNewsEditor(null); }
});

async function appearanceGalleryFill(root) {
  const t = (text) => escapeHtml(translateText(text));
  let data;
  try { data = await appearanceLoad(''); } catch (_) { root.innerHTML = ''; return; }
  const swatches = (look) => ['accentColor', 'textColor', 'titleColor'].filter((k) => look[k]).map((k) => `<i class="ap-swatch" style="background:${escapeHtml(look[k])}" title="${escapeHtml(look[k])}"></i>`).join('');
  const rows = data.items.map((item) => `<li class="ap-item"><span class="ap-item-main"><strong>${escapeHtml(item.name)}</strong><small class="muted">${t(APPEARANCE_TYPE_LABEL[item.campaign_type] || item.campaign_type)}${item.look.fontFamily ? ` · ${escapeHtml(item.look.fontFamily)}` : ''}</small></span><span class="ap-swatches">${swatches(item.look)}</span>${data.canManage ? `<button type="button" class="btn btn-ghost icon-btn" data-ap-delete="${escapeHtml(item.id)}" title="${t('Excluir')}" aria-label="${t('Excluir')}">${icon('trash')}</button>` : ''}</li>`).join('');
  root.innerHTML = `<div class="tpl-section-head"><div><h3>${t('Aparências das campanhas da empresa')}</h3><p class="muted">${t('Máscaras visuais salvas por tipo de campanha. Aplique dentro da campanha, em "Aparência da empresa".')}</p></div>${data.canManage ? `<div class="actions"><button type="button" class="btn btn-secondary" data-ap-new-weather>${icon('plus')}${t('Nova aparência de Previsão do tempo')}</button><button type="button" class="btn btn-secondary" data-ap-new-news>${icon('plus')}${t('Nova aparência de Notícias')}</button></div>` : ''}</div>
    ${rows ? `<ul class="ap-list">${rows}</ul>` : `<p class="muted">${t('Nenhuma aparência salva ainda. Abra uma campanha, ajuste o visual e use "Salvar como aparência".')}</p>`}`;
}

const appearanceBaseRenderBody = renderContentTemplatesBody;
renderContentTemplatesBody = function renderContentTemplatesBodyWithAppearances(root) {
  appearanceBaseRenderBody(root);
  if (root.dataset.templatesContext !== 'library' || state.user?.commercialProfile) return;
  const gallery = root.querySelector('[data-ap-gallery]');
  if (!gallery) return;
  void appearanceGalleryFill(gallery);
};

// O assistente da previsão troca o conteúdo do mesmo modal ao escolher o modelo; a barra entra quando o editor aparece.
(function observeAppearanceModal() {
  const root = document.getElementById('modalRoot');
  if (!root) return;
  new MutationObserver(() => {
    const modal = document.getElementById('activeModal');
    if (modal && appearanceModalType(modal) && !modal.querySelector('[data-ap-bar]')) void appearanceInjectBar(modal);
  }).observe(root, { childList: true, subtree: true });
}());
