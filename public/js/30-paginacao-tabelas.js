/* Paginação de tabelas no navegador: todas as linhas chegam na página, mas só uma "página" fica visível.
   Uso: pagedTableHtml({ id, head: '<th>…</th>', rows: ['<tr>…</tr>'], pageSize: 10, label: 'registros' })
   Os botões são tratados por um único ouvinte de clique/seleção (sem observadores de DOM). */
localizedText("Próxima", "Next", "Siguiente");
localizedText("Itens por página", "Items per page", "Elementos por página");
localizedText("Mostrando", "Showing", "Mostrando");

const PAGER_SIZES = [10, 25, 50];
const pagerStates = new Map();

function pagedTableHtml({ id, head, rows, pageSize = 10, tableClass = '' }) {
  const size = PAGER_SIZES.includes(Number(pageSize)) ? Number(pageSize) : 10;
  const saved = pagerStates.get(id);
  const state0 = { page: 1, size: saved?.size || size };
  pagerStates.set(id, state0);
  const body = rows.map((row, index) => row.replace(/^<tr/, `<tr data-pager-row="${index}"${index >= state0.size ? ' hidden' : ''}`)).join('');
  const pager = rows.length > PAGER_SIZES[0]
    ? `<div class="table-pager" data-pager-controls="${escapeHtml(id)}">${pagerControlsHtml(id, rows.length, state0)}</div>`
    : '';
  return `<div class="paged-table" data-pager="${escapeHtml(id)}" data-pager-total="${rows.length}">`
    + `<div class="table-wrap"><table class="${escapeHtml(tableClass)}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${pager}</div>`;
}

function pagerControlsHtml(id, total, st) {
  const pages = Math.max(1, Math.ceil(total / st.size));
  const from = (st.page - 1) * st.size;
  const to = Math.min(total, from + st.size);
  const label = (text) => escapeHtml(translateText(text));
  return `<small class="muted">${label('Mostrando')} ${total ? from + 1 : 0}–${to} / ${total}</small>`
    + `<label class="table-pager-size"><span>${label('Itens por página')}</span><select data-pager-size="${escapeHtml(id)}" aria-label="${label('Itens por página')}">${PAGER_SIZES.map((n) => `<option value="${n}" ${n === st.size ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`
    + `<div class="table-pager-nav"><button type="button" class="btn btn-ghost" data-pager-go="prev" data-pager-id="${escapeHtml(id)}" ${st.page <= 1 ? 'disabled' : ''}>‹ ${label('Anterior')}</button>`
    + `<span>${label('Página')} ${st.page} / ${pages}</span>`
    + `<button type="button" class="btn btn-ghost" data-pager-go="next" data-pager-id="${escapeHtml(id)}" ${st.page >= pages ? 'disabled' : ''}>${label('Próxima')} ›</button></div>`;
}

function pagerRender(container) {
  const id = container.dataset.pager;
  const total = Number(container.dataset.pagerTotal || 0);
  const st = pagerStates.get(id) || { page: 1, size: 10 };
  const pages = Math.max(1, Math.ceil(total / st.size));
  st.page = Math.min(Math.max(1, st.page), pages);
  pagerStates.set(id, st);
  const from = (st.page - 1) * st.size;
  const to = Math.min(total, from + st.size);
  container.querySelectorAll('tr[data-pager-row]').forEach((row) => {
    const index = Number(row.dataset.pagerRow);
    row.hidden = index < from || index >= to;
  });
  const controls = container.querySelector('[data-pager-controls]');
  if (controls) controls.innerHTML = pagerControlsHtml(id, total, st);
}

document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('[data-pager-go]');
  if (!button) return;
  const container = document.querySelector(`[data-pager="${CSS.escape(button.dataset.pagerId)}"]`);
  const st = pagerStates.get(button.dataset.pagerId);
  if (!container || !st) return;
  st.page += button.dataset.pagerGo === 'next' ? 1 : -1;
  pagerRender(container);
  container.scrollIntoView({ block: 'nearest' });
});
document.addEventListener('change', (event) => {
  if (!(event.target instanceof Element)) return;
  const select = event.target.closest('[data-pager-size]');
  if (!select) return;
  const container = document.querySelector(`[data-pager="${CSS.escape(select.dataset.pagerSize)}"]`);
  const st = pagerStates.get(select.dataset.pagerSize);
  if (!container || !st) return;
  st.size = Number(select.value) || 10;
  st.page = 1;
  pagerRender(container);
});

/* Textos da tela de Reproduções (relatório de exibições). */
localizedText("até", "to", "hasta");
localizedText("Período exibido", "Display period", "Período exhibido");
localizedText("Filtros e totais", "Filters and totals", "Filtros y totales");
localizedText("Quantas vezes cada conteúdo foi exibido nos players", "How many times each content was played on the players", "Cuántas veces se reprodujo cada contenido en los players");
localizedText("Escolha empresa, arquivo e período; os totais e as tabelas abaixo seguem esses filtros", "Choose company, file and period; the totals and tables below follow these filters", "Elija empresa, archivo y período; los totales y las tablas siguientes siguen estos filtros");
localizedText("Do mais recente para o mais antigo", "Newest first", "Del más reciente al más antiguo");
localizedText("Aplicar filtros", "Apply filters", "Aplicar filtros");
localizedText("Últimos 200 registros do período", "Latest 200 records in the period", "Últimos 200 registros del período");

/* Atalho para listas que já montam as linhas como um único texto HTML (sem tabelas aninhadas). */
function pagedTableFromRows(id, headCells, rowsHtml, options = {}) {
  const rows = String(rowsHtml || '').split('</tr>').map((part) => part.trim()).filter(Boolean).map((part) => `${part}</tr>`);
  return pagedTableHtml({ id, head: headCells, rows, ...options });
}

/* Datas de dia (AAAA-MM-DD) no formato do idioma do painel; sem fuso, para não "andar" um dia. */
function formatDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return '—';
  const lang = typeof currentLanguage === 'function' ? currentLanguage() : 'pt';
  if (lang === 'en') return `${m[2]}/${m[3]}/${m[1]}`;
  return `${m[3]}/${m[2]}/${m[1]}`;
}
function formatPeriod(start, end) {
  return `${formatDay(start)} → ${formatDay(end)}`;
}
