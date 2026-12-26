// Kit oficial de primitivos UI do TecPlay Studio (Onda 2 do Mapeamento UI/UX)
// Toda nova tela, barra lateral ou modal deve compor estes primitivos em vez de criar classes paralelas.
(function initTecPlayUiKit() {
  function esc(v) {
    return typeof escapeHtml === 'function'
      ? escapeHtml(v)
      : String(v ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function uiBadge(label, tone = 'default') {
    const safeTone = ['default', 'info', 'success', 'warning', 'danger'].includes(tone) ? tone : 'default';
    return `<span class="ui-badge is-${safeTone}">${esc(label)}</span>`;
  }

  function uiPills(items = [], activeKey = '', attrName = 'data-ui-pill') {
    return `<div class="ui-pills" role="tablist">${items.map((item) => {
      const active = String(item.key) === String(activeKey);
      return `<button type="button" class="ui-pill${active ? ' is-active' : ''}" ${attrName}="${esc(item.key)}" aria-pressed="${active ? 'true' : 'false'}">${esc(item.label)}</button>`;
    }).join('')}</div>`;
  }

  function uiToolbar({ searchPlaceholder = '', searchAttr = 'data-ui-search', searchValue = '', pillsHtml = '', actionsHtml = '' } = {}) {
    const searchHtml = searchPlaceholder
      ? `<input type="search" class="ui-toolbar-search" ${searchAttr} placeholder="${esc(searchPlaceholder)}" aria-label="${esc(searchPlaceholder)}" value="${esc(searchValue)}">`
      : '';
    return `<div class="ui-toolbar">${searchHtml}${pillsHtml}<div class="ui-toolbar-actions">${actionsHtml}</div></div>`;
  }

  function uiSideCard({ thumbHtml = '', title = '', subtitle = '', actionsHtml = '', extraClass = '', attrs = '' } = {}) {
    return `<article class="ui-side-card${extraClass ? ` ${extraClass}` : ''}" ${attrs}>
      <div class="ui-side-card-thumb">${thumbHtml}</div>
      <div class="ui-side-card-copy">
        <strong title="${esc(title)}">${esc(title)}</strong>
        ${subtitle ? `<small>${esc(subtitle)}</small>` : ''}
      </div>
      ${actionsHtml ? `<div class="ui-side-card-actions">${actionsHtml}</div>` : ''}
    </article>`;
  }

  function uiToggleRow({ name = '', checked = false, label = '', description = '' } = {}) {
    return `<label class="ui-toggle-row">
      <input type="checkbox"${name ? ` name="${esc(name)}"` : ''}${checked ? ' checked' : ''}>
      <span class="ui-toggle-copy">
        <strong>${esc(label)}</strong>
        ${description ? `<small>${esc(description)}</small>` : ''}
      </span>
    </label>`;
  }

  function uiEmptyState(message = '', iconHtml = '') {
    return `<div class="ui-empty">${iconHtml ? `<span class="ui-empty-icon">${iconHtml}</span>` : ''}<span>${esc(message)}</span></div>`;
  }

  function uiPageHeader({ title = '', subtitle = '', actionsHtml = '' } = {}) {
    return `<div class="view-header ui-page-header">
      <div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
      ${actionsHtml ? `<div class="ui-page-header-actions">${actionsHtml}</div>` : ''}
    </div>`;
  }

  // Dispatcher central de DOM para #content e #modalRoot (Onda 4 — substitui dezenas de MutationObservers concorrentes)
  const contentListeners = [];
  const modalListeners = [];
  let contentObserverInstalled = false;
  let modalObserverInstalled = false;
  let contentRaf = 0;
  let modalRaf = 0;

  function flushContentListeners() {
    contentRaf = 0;
    const root = document.getElementById('content');
    if (!root) return;
    for (let i = 0; i < contentListeners.length; i += 1) {
      try { contentListeners[i](root); } catch (_) {}
    }
  }

  function flushModalListeners() {
    modalRaf = 0;
    const root = document.getElementById('modalRoot');
    if (!root) return;
    for (let i = 0; i < modalListeners.length; i += 1) {
      try { modalListeners[i](root); } catch (_) {}
    }
  }

  function uiOnContentRender(fn, { immediate = false } = {}) {
    if (typeof fn !== 'function') return;
    contentListeners.push(fn);
    if (!contentObserverInstalled) {
      const root = document.getElementById('content');
      if (root && typeof MutationObserver === 'function') {
        contentObserverInstalled = true;
        new MutationObserver(() => {
          if (!contentRaf) contentRaf = requestAnimationFrame(flushContentListeners);
        }).observe(root, { childList: true, subtree: true });
      }
    }
    if (immediate) {
      const root = document.getElementById('content');
      if (root) { try { fn(root); } catch (_) {} }
    }
  }

  function uiOnModalRender(fn) {
    if (typeof fn !== 'function') return;
    modalListeners.push(fn);
    if (!modalObserverInstalled) {
      const root = document.getElementById('modalRoot');
      if (root && typeof MutationObserver === 'function') {
        modalObserverInstalled = true;
        new MutationObserver(() => {
          if (!modalRaf) modalRaf = requestAnimationFrame(flushModalListeners);
        }).observe(root, { childList: true, subtree: true });
      }
    }
  }

  window.uiBadge = uiBadge;
  window.uiPills = uiPills;
  window.uiToolbar = uiToolbar;
  window.uiSideCard = uiSideCard;
  window.uiToggleRow = uiToggleRow;
  window.uiEmptyState = uiEmptyState;
  window.uiPageHeader = uiPageHeader;
  window.uiOnContentRender = uiOnContentRender;
  window.uiOnModalRender = uiOnModalRender;
})();
