/* Navegação do Studio: mantém grupos, itens e painéis coerentes nos dois tamanhos. */
const navigationBeforeSidebarPolish = renderNav;
renderNav = function renderNavWithSidebarPolish() {
  sidebarFlyoutOpenKey = '';
  document.getElementById('appShell')?.classList.remove('sidebar-flyout-open');
  navigationBeforeSidebarPolish();
  const nav = document.getElementById('mainNav');
  if (!nav) return;
  const operations = nav.querySelector('[data-nav-group="operations"] > .nav-group-items');
  const queues = nav.querySelector('[data-view="tecplay-filas"]');
  if (operations && queues && !state.user?.commercialProfile) {
    const oldParent = queues.parentElement;
    operations.append(queues);
    if (oldParent !== nav && oldParent !== operations && !oldParent.children.length) oldParent.remove();
  }
  nav.querySelectorAll('.nav-group[data-nav-group]').forEach(group => {
    const summary = group.querySelector(':scope > .nav-group-toggle');
    const items = group.querySelector(':scope > .nav-group-items');
    if (!summary || !items) return;
    const label = summary.querySelector('.nav-group-label')?.textContent.trim() || '';
    summary.setAttribute('aria-label', label);
    summary.title = label;
    if (!items.querySelector(':scope > .nav-flyout-heading')) {
      const heading = document.createElement('div');
      heading.className = 'nav-flyout-heading';
      heading.textContent = label;
      items.prepend(heading);
    }
    if (group.dataset.navGroup === 'commercial-ads') {
      const collapsed = document.getElementById('appShell')?.classList.contains('sidebar-collapsed');
      group.open = collapsed ? false : state.navGroupExpanded['commercial-ads'] !== false;
      group.addEventListener('toggle', () => {
        if (document.getElementById('appShell')?.classList.contains('sidebar-collapsed')) return;
        state.navGroupExpanded['commercial-ads'] = group.open;
        try { localStorage.setItem(NAV_GROUP_STORAGE_KEY, JSON.stringify(state.navGroupExpanded)); } catch (_) {}
      });
    }
  });
  applySidebarMenuSearch();
};

function closeSidebarFlyout() {
  const nav = document.getElementById('mainNav');
  const open = nav?.querySelector('.nav-group[open]');
  setSidebarFlyoutOpenKey();
  if (open) open.open = false;
}

document.addEventListener('click', event => {
  const summary = event.target.closest('#mainNav .nav-group-toggle');
  const shell = document.getElementById('appShell');
  if (!summary || !shell?.classList.contains('sidebar-collapsed') || window.matchMedia('(max-width: 700px)').matches) return;
  const group = summary.parentElement;
  if (!group.matches('.nav-group')) return;
  event.preventDefault();
  event.stopPropagation();
  const wasOpen = group.open && sidebarFlyoutOpenKey === group.dataset.navGroup;
  closeSidebarFlyout();
  if (wasOpen) return;
  group.open = true;
  setSidebarFlyoutOpenKey(group.dataset.navGroup);
  positionCollapsedNavFlyout(group);
  window.requestAnimationFrame(() => { if (group.open) positionCollapsedNavFlyout(group); });
}, true);

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !sidebarFlyoutOpenKey) return;
  const group = [...document.querySelectorAll('#mainNav .nav-group')].find(item => item.dataset.navGroup === sidebarFlyoutOpenKey);
  closeSidebarFlyout();
  group?.querySelector('.nav-group-toggle')?.focus();
  event.preventDefault();
});

window.addEventListener('resize', () => {
  if (!sidebarFlyoutOpenKey) return;
  const group = [...document.querySelectorAll('#mainNav .nav-group')].find(item => item.dataset.navGroup === sidebarFlyoutOpenKey);
  if (window.matchMedia('(max-width: 700px)').matches || !group) closeSidebarFlyout();
  else positionCollapsedNavFlyout(group);
});
document.getElementById('mainNav')?.addEventListener('scroll', () => {
  if (!sidebarFlyoutOpenKey) return;
  const group = [...document.querySelectorAll('#mainNav .nav-group')].find(item => item.dataset.navGroup === sidebarFlyoutOpenKey);
  if (group) positionCollapsedNavFlyout(group);
}, { passive: true });

function syncSidebarToggleAccessibility() {
  const shell = document.getElementById('appShell');
  const toggle = shell?.querySelector('[data-action="toggle-sidebar"]');
  if (!toggle) return;
  const expanded = !shell.classList.contains('sidebar-collapsed');
  toggle.setAttribute('aria-expanded', String(expanded));
  toggle.setAttribute('aria-controls', 'mainNav');
  const label = translateText(expanded ? 'Recolher menu' : 'Expandir menu');
  toggle.setAttribute('aria-label', label);
  toggle.title = label;
}
const sidebarShell = document.getElementById('appShell');
if (sidebarShell) {
  new MutationObserver(syncSidebarToggleAccessibility).observe(sidebarShell, { attributes: true, attributeFilter: ['class'] });
  syncSidebarToggleAccessibility();
}
document.addEventListener('click', event => {
  if (!window.matchMedia('(max-width: 700px)').matches || !sidebarShell || sidebarShell.classList.contains('sidebar-collapsed')) return;
  const backdrop = event.target === sidebarShell;
  const destination = event.target.closest('#mainNav [data-view], #mainNav [data-report-section], .sidebar-home-button');
  if (!backdrop && !destination) return;
  // Preserve o botão durante o evento de navegação.
  sidebarShell.classList.add('sidebar-collapsed');
  setSidebarFlyoutOpenKey();
  syncSidebarToggleAccessibility();
  if (backdrop) sidebarShell.querySelector('[data-action="toggle-sidebar"]')?.focus();
}, true);

if (sidebarShell) {
  const sidebarToggle = sidebarShell.querySelector('[data-action="toggle-sidebar"]');
  if (sidebarToggle) new MutationObserver(() => {
    const expected = translateText(sidebarShell.classList.contains('sidebar-collapsed') ? 'Expandir menu' : 'Recolher menu');
    if (sidebarToggle.getAttribute('aria-label') !== expected) syncSidebarToggleAccessibility();
  }).observe(sidebarToggle, { attributes: true, attributeFilter: ['aria-label'] });
}
