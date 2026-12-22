/* Editor visual livre de rodapé (estilo Canva) */
(function initFooterCanvaEditor() {
  const LAYER_TYPES = [
    ['shape', 'Forma'],
    ['text', 'Texto'],
    ['ticker', 'Ticker'],
    ['clock', 'Relógio'],
    ['date', 'Data'],
    ['weather', 'Clima'],
    ['quotes', 'Cotações'],
    ['qrcode', 'QR Code'],
    ['logo', 'Logo']
  ];
  const CLIP_SHAPES = [
    ['rect', 'Retângulo'],
    ['diagonal-left', 'Corte diagonal'],
    ['diagonal-both', 'Paralelogramo'],
    ['rising-wedge', 'Cunha arredondada'],
    ['pill', 'Pílula']
  ];
  const QR_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 3h7v7H3V3zm2 2v3h3V5H5zm9-2h7v7h-7V3zm2 2v3h3V5h-3zM3 14h7v7H3v-7zm2 2v3h3v-3H5zm9-2h2v2h-2v-2zm3 0h4v2h-4v-2zm-3 3h3v4h-3v-4zm4 2h3v2h-3v-2z"/></svg>';

  function wellnessCanvasPreset() {
    return [
      { id: 'bg-top', type: 'shape', x: 0, y: 0, width: 100, height: 52, zIndex: 1, rotation: 0, opacity: 1, borderRadius: 0, clipShape: 'rect', backgroundColor: '#12395B', textColor: '#FFFFFF', fontSize: 1, fontWeight: 'bold', align: 'left' },
      { id: 'bg-bot', type: 'shape', x: 0, y: 52, width: 100, height: 48, zIndex: 2, rotation: 0, opacity: 1, borderRadius: 0, clipShape: 'rect', backgroundColor: '#09223B', textColor: '#FFFFFF', fontSize: 1, fontWeight: 'bold', align: 'left' },
      { id: 'clock-band', type: 'shape', x: 14, y: 52, width: 20, height: 48, zIndex: 3, rotation: 0, opacity: 1, borderRadius: 0, clipShape: 'diagonal-both', backgroundColor: '#163F66', textColor: '#FFFFFF', fontSize: 1, fontWeight: 'bold', align: 'center' },
      { id: 'notice-txt', type: 'text', x: 3, y: 6, width: 71, height: 40, zIndex: 4, rotation: 0, opacity: 1, borderRadius: 0, clipShape: 'rect', backgroundColor: null, textColor: '#FFFFFF', fontSize: 1.05, fontWeight: 'normal', align: 'left', text: 'No nosso app você tem acesso aos treinos e ao agendamento das aulas coletivas em todas as unidades. Baixe agora mesmo!' },
      { id: 'date-col', type: 'date', x: 2, y: 56, width: 13, height: 40, zIndex: 5, rotation: 0, opacity: 1, borderRadius: 0, clipShape: 'rect', backgroundColor: null, textColor: '#FFFFFF', fontSize: 1, fontWeight: 'bold', align: 'center' },
      { id: 'clock-col', type: 'clock', x: 15, y: 56, width: 18, height: 40, zIndex: 6, rotation: 0, opacity: 1, borderRadius: 0, clipShape: 'rect', backgroundColor: null, textColor: '#FFFFFF', fontSize: 1, fontWeight: 'bold', align: 'center' },
      { id: 'weather-col', type: 'weather', x: 35, y: 56, width: 22, height: 40, zIndex: 7, rotation: 0, opacity: 1, borderRadius: 0, clipShape: 'rect', backgroundColor: null, textColor: '#FFFFFF', fontSize: 1, fontWeight: 'bold', align: 'center' },
      { id: 'qr-col', type: 'qrcode', x: 58, y: 56, width: 14, height: 40, zIndex: 8, rotation: 0, opacity: 1, borderRadius: 8, clipShape: 'rect', backgroundColor: '#0E3557', textColor: '#FFFFFF', fontSize: 0.9, fontWeight: 'bold', align: 'center', text: 'App', qrUrl: 'https://tecplayer.grupotec.dev.br' },
      { id: 'logo-wedge', type: 'shape', x: 74, y: 34, width: 26, height: 66, zIndex: 9, rotation: 0, opacity: 1, borderRadius: 12, clipShape: 'rising-wedge', backgroundColor: '#051322', textColor: '#FFFFFF', fontSize: 1, fontWeight: 'bold', align: 'center' },
      { id: 'logo-item', type: 'logo', x: 80, y: 44, width: 17, height: 46, zIndex: 10, rotation: 0, opacity: 1, borderRadius: 0, clipShape: 'rect', backgroundColor: null, textColor: '#FFFFFF', fontSize: 1, fontWeight: 'bold', align: 'center' }
    ];
  }

  function defaultLayer(type, count) {
    const base = {
      id: `layer-${Date.now().toString(36).slice(-4)}-${count + 1}`,
      type,
      x: Math.min(60, 6 + (count % 5) * 6),
      y: type === 'ticker' ? 8 : Math.min(54, 14 + (count % 4) * 8),
      width: type === 'ticker' ? 90 : type === 'text' ? 44 : type === 'shape' ? 30 : 18,
      height: type === 'ticker' ? 34 : type === 'shape' ? 44 : 38,
      zIndex: count + 1,
      rotation: 0,
      opacity: 1,
      borderRadius: type === 'shape' ? 8 : 0,
      clipShape: 'rect',
      backgroundColor: type === 'shape' ? '#17436B' : null,
      textColor: '#FFFFFF',
      fontSize: 1,
      fontWeight: type === 'text' ? 'normal' : 'bold',
      align: type === 'text' || type === 'ticker' ? 'left' : 'center'
    };
    if (type === 'text') base.text = 'Seu texto personalizado aqui';
    if (type === 'ticker') base.text = 'Últimas notícias e avisos passando continuamente...';
    if (type === 'qrcode') { base.text = 'Acesse'; base.qrUrl = 'https://tecplayer.grupotec.dev.br'; base.backgroundColor = '#0E3557'; base.borderRadius = 8; }
    return base;
  }

  function layerInnerMarkup(layer, state = {}) {
    const lang = ['en', 'es'].includes(state.language) ? state.language : 'pt';
    const locale = { pt: 'pt-BR', en: 'en-US', es: 'es-ES' }[lang];
    const now = new Date();
    const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const weekday = now.toLocaleDateString(locale, { weekday: 'long' }).replace('-feira', '').replace(/^./, (c) => c.toUpperCase());
    const month = now.toLocaleDateString(locale, { month: 'long' }).replace(/^./, (c) => c.toUpperCase());
    const tempWord = lang === 'en' ? 'Temperature' : 'Temperatura';
    const fs = Number(layer.fontSize) || 1;
    const fw = layer.fontWeight === 'normal' ? '500' : '800';
    if (layer.type === 'shape') return '';
    if (layer.type === 'text') {
      return `<span class="fc-layer-text" style="font-size:calc(13cqh * ${fs});font-weight:${fw};text-align:${escapeHtml(layer.align || 'left')}">${escapeHtml(layer.text || 'Texto')}</span>`;
    }
    if (layer.type === 'ticker') {
      return `<span class="tvbar-marquee"><span style="font-size:calc(13cqh * ${fs});font-weight:${fw}">${escapeHtml(layer.text || 'Ticker rolando...')}</span></span>`;
    }
    if (layer.type === 'clock') {
      return `<span class="fc-layer-stack"><b style="font-size:calc(19cqh * ${fs})">${time}</b><small style="font-size:calc(8.5cqh * ${fs})">${escapeHtml(weekday)}</small></span>`;
    }
    if (layer.type === 'date') {
      return `<span class="fc-layer-stack"><b style="font-size:calc(19cqh * ${fs})">${String(now.getDate()).padStart(2, '0')}</b><small style="font-size:calc(8.5cqh * ${fs})">${escapeHtml(month)}</small></span>`;
    }
    if (layer.type === 'weather') {
      return `<span class="fc-layer-stack"><b style="font-size:calc(19cqh * ${fs})">23°</b><small style="font-size:calc(8.5cqh * ${fs})">${tempWord}</small></span>`;
    }
    if (layer.type === 'quotes') {
      return `<span class="fc-layer-stack"><b style="font-size:calc(16cqh * ${fs})">R$ 5,74</b><small style="font-size:calc(8.5cqh * ${fs})">USD/BRL</small></span>`;
    }
    if (layer.type === 'qrcode') {
      return `<span class="fc-layer-qr"><span class="fc-layer-qr-box">${QR_SVG}</span>${layer.text ? `<small style="font-size:calc(8cqh * ${fs})">${escapeHtml(layer.text)}</small>` : ''}</span>`;
    }
    if (layer.type === 'logo') {
      return state.logoThumbUrl ? `<img class="fc-layer-logo-img" src="${escapeHtml(state.logoThumbUrl)}" alt="">` : `<b class="fc-layer-logo-txt" style="font-size:calc(13cqh * ${fs})">SUA LOGO</b>`;
    }
    return '';
  }

  function layerBoxStyle(layer) {
    const bg = layer.backgroundColor ? `background:${escapeHtml(layer.backgroundColor)};` : 'background:transparent;';
    const radius = layer.clipShape === 'pill' ? 'border-radius:999px;' : (layer.borderRadius ? `border-radius:${Number(layer.borderRadius)}px;` : '');
    const rot = layer.rotation ? `transform:rotate(${Number(layer.rotation)}deg);` : '';
    const just = layer.align === 'left' ? 'flex-start' : layer.align === 'right' ? 'flex-end' : 'center';
    return `left:${layer.x}%;top:${layer.y}%;width:${layer.width}%;height:${layer.height}%;z-index:${layer.zIndex || 1};opacity:${layer.opacity ?? 1};color:${escapeHtml(layer.textColor || '#FFFFFF')};${bg}${radius}${rot}justify-content:${just};`;
  }

  window.renderFooterCanvasPreview = function renderFooterCanvasPreview(state = {}) {
    const layers = Array.isArray(state.canvasLayers) ? [...state.canvasLayers].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0)) : [];
    const bg = escapeHtml(state.backgroundColor || '#09223B');
    const inner = layers.map((layer) => `<span class="fc-layer fc-shape-${escapeHtml(layer.clipShape || 'rect')}" style="${layerBoxStyle(layer)}">${layerInnerMarkup(layer, state)}</span>`).join('');
    return `<span class="tvbar tvbar--canvas" style="background:${bg}">${inner || '<em style="margin:auto;opacity:.7">Canvas vazio — adicione camadas abaixo</em>'}</span>`;
  };

  window.footerCanvasEditorMarkup = function footerCanvasEditorMarkup(savedLayers = [], isVisible = false) {
    const layers = Array.isArray(savedLayers) && savedLayers.length ? savedLayers : [];
    return `<div class="fc-studio" data-footer-canvas-studio ${isVisible ? '' : 'hidden'}>
      <input type="hidden" name="footerCanvasLayersJson" data-fc-json value="${escapeHtml(JSON.stringify(layers))}">
      <div class="fc-toolbar">
        <div class="fc-toolbar-add">
          ${LAYER_TYPES.map(([type, label]) => `<button type="button" class="btn btn-secondary btn-sm" data-fc-add="${type}">+ ${label}</button>`).join('')}
        </div>
        <div class="fc-toolbar-presets">
          <button type="button" class="btn btn-ghost btn-sm" data-fc-preset="wellness">Carregar Wellness no Canva</button>
          <button type="button" class="btn btn-ghost btn-sm" data-fc-clear>Limpar canvas</button>
        </div>
      </div>
      <div class="fc-stage-shell">
        <div class="fc-stage" data-fc-stage tabindex="0" aria-label="Palco de edição livre do rodapé"></div>
        <small class="fc-stage-hint">Clique em qualquer camada para selecionar, arraste para mover, puxe os cantos para redimensionar ou use as setas do teclado (Shift = 5%, Delete = excluir).</small>
      </div>
      <div class="fc-bottom-grid">
        <div class="fc-layers-panel">
          <strong>Camadas</strong>
          <div class="fc-layers-list" data-fc-layers-list></div>
        </div>
        <div class="fc-inspector" data-fc-inspector></div>
      </div>
    </div>`;
  };

  window.readFooterCanvasLayersFromModal = function readFooterCanvasLayersFromModal(scope) {
    const input = scope?.querySelector('[data-fc-json]');
    if (!input) return [];
    try {
      const parsed = JSON.parse(input.value || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  };

  function getLayers(studio) {
    try { return JSON.parse(studio.querySelector('[data-fc-json]')?.value || '[]'); } catch { return []; }
  }
  function saveLayers(studio, layers, triggerPreview = true) {
    const input = studio.querySelector('[data-fc-json]');
    if (input) input.value = JSON.stringify(layers);
    renderStudio(studio);
    if (triggerPreview) input?.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function renderStudio(studio) {
    const layers = getLayers(studio);
    let selectedId = studio.dataset.selectedLayerId || '';
    if (!layers.some((l) => l.id === selectedId)) {
      selectedId = layers.length ? layers[layers.length - 1].id : '';
      studio.dataset.selectedLayerId = selectedId;
    }
    const modal = studio.closest('.modal, #activeModal') || document;
    const bg = modal.querySelector('[name="footerBackground"]')?.value || '#09223B';
    const lang = modal.querySelector('[name="footerLanguage"]')?.value || 'pt';
    const logoSelect = modal.querySelector('[name="footerLogo"]');
    const logoThumbUrl = logoSelect?.value ? (modal.querySelector('.tvbar-logo img, .tvbar-logo-rising img')?.getAttribute('src') || '') : '';
    const stage = studio.querySelector('[data-fc-stage]');
    if (stage) {
      stage.style.background = bg;
      const sorted = [...layers].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
      stage.innerHTML = sorted.map((layer) => {
        const sel = layer.id === selectedId;
        const handles = sel ? ['nw', 'ne', 'sw', 'se'].map((dir) => `<i class="fc-handle fc-handle--${dir}" data-fc-resize="${dir}"></i>`).join('') : '';
        return `<div class="fc-layer fc-stage-item fc-shape-${escapeHtml(layer.clipShape || 'rect')}${sel ? ' is-selected' : ''}" data-fc-layer="${escapeHtml(layer.id)}" style="${layerBoxStyle(layer)}">${layerInnerMarkup(layer, { language: lang, logoThumbUrl })}${handles}</div>`;
      }).join('') || '<div class="fc-stage-empty">Clique em "+ Forma", "+ Texto", "+ Relógio" ou "Carregar Wellness no Canva" para começar.</div>';
    }
    const list = studio.querySelector('[data-fc-layers-list]');
    if (list) {
      const topFirst = [...layers].sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0));
      const labels = Object.fromEntries(LAYER_TYPES);
      list.innerHTML = topFirst.map((l) => `<button type="button" class="fc-layer-chip${l.id === selectedId ? ' is-active' : ''}" data-fc-select="${escapeHtml(l.id)}"><span>${escapeHtml(labels[l.type] || l.type)}${l.text ? ` · ${escapeHtml(l.text.slice(0, 18))}` : ''}</span><small>z${l.zIndex || 1}</small></button>`).join('') || '<small class="muted">Nenhuma camada.</small>';
    }
    const inspector = studio.querySelector('[data-fc-inspector]');
    if (inspector) {
      const sel = layers.find((l) => l.id === selectedId);
      if (!sel) {
        inspector.innerHTML = '<small class="muted">Selecione uma camada no palco para editar posição, tamanho, forma, cores e texto.</small>';
        return;
      }
      const hasBg = Boolean(sel.backgroundColor);
      inspector.innerHTML = `
        <div class="fc-insp-head">
          <strong>Propriedades da camada</strong>
          <div class="fc-insp-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-fc-z="1" title="Trazer para frente">↑ Frente</button>
            <button type="button" class="btn btn-ghost btn-sm" data-fc-z="-1" title="Enviar para trás">↓ Trás</button>
            <button type="button" class="btn btn-ghost btn-sm" data-fc-dup>Duplicar</button>
            <button type="button" class="btn btn-ghost btn-sm" data-fc-del>Excluir</button>
          </div>
        </div>
        <div class="fc-insp-grid">
          <label>X (%)<input type="number" step="0.5" data-fc-prop="x" value="${sel.x}"></label>
          <label>Y (%)<input type="number" step="0.5" data-fc-prop="y" value="${sel.y}"></label>
          <label>Largura (%)<input type="number" step="0.5" min="4" max="110" data-fc-prop="width" value="${sel.width}"></label>
          <label>Altura (%)<input type="number" step="0.5" min="6" max="110" data-fc-prop="height" value="${sel.height}"></label>
          <label>Forma<select data-fc-prop="clipShape">${CLIP_SHAPES.map(([k, l]) => `<option value="${k}" ${sel.clipShape === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label>Arredond. (px)<input type="number" min="0" max="200" data-fc-prop="borderRadius" value="${sel.borderRadius || 0}"></label>
          <label>Rotação (°)<input type="number" min="-180" max="180" data-fc-prop="rotation" value="${sel.rotation || 0}"></label>
          <label>Opacidade<input type="number" step="0.05" min="0.1" max="1" data-fc-prop="opacity" value="${sel.opacity ?? 1}"></label>
          <label>Fundo<span class="fc-color-row"><input type="color" data-fc-prop="backgroundColor" value="${escapeHtml(sel.backgroundColor || '#12395B')}" ${hasBg ? '' : 'disabled'}><label class="fc-chk"><input type="checkbox" data-fc-bg-transparent ${hasBg ? '' : 'checked'}> Transp.</label></span></label>
          <label>Cor do texto<input type="color" data-fc-prop="textColor" value="${escapeHtml(sel.textColor || '#FFFFFF')}"></label>
          <label>Escala fonte<input type="number" step="0.05" min="0.4" max="3" data-fc-prop="fontSize" value="${sel.fontSize || 1}"></label>
          <label>Peso<select data-fc-prop="fontWeight"><option value="bold" ${sel.fontWeight !== 'normal' ? 'selected' : ''}>Negrito</option><option value="normal" ${sel.fontWeight === 'normal' ? 'selected' : ''}>Normal</option></select></label>
          <label>Alinhamento<select data-fc-prop="align"><option value="left" ${sel.align === 'left' ? 'selected' : ''}>Esquerda</option><option value="center" ${sel.align === 'center' ? 'selected' : ''}>Centro</option><option value="right" ${sel.align === 'right' ? 'selected' : ''}>Direita</option></select></label>
          ${['text', 'ticker', 'qrcode'].includes(sel.type) ? `<label class="fc-insp-wide">Texto / Legenda<input type="text" maxlength="280" data-fc-prop="text" value="${escapeHtml(sel.text || '')}"></label>` : ''}
          ${sel.type === 'qrcode' ? `<label class="fc-insp-wide">URL do QR Code<input type="url" maxlength="500" data-fc-prop="qrUrl" value="${escapeHtml(sel.qrUrl || '')}"></label>` : ''}
        </div>`;
    }
  }

  window.syncFooterCanvasStudio = function syncFooterCanvasStudio(scope) {
    const studio = scope?.querySelector('[data-footer-canvas-studio]');
    if (studio && !studio.hidden) renderStudio(studio);
  };

  let dragState = null;
  document.addEventListener('pointerdown', (event) => {
    const studio = event.target.closest?.('[data-footer-canvas-studio]');
    if (!studio) return;
    const handle = event.target.closest('[data-fc-resize]');
    const layerEl = event.target.closest('[data-fc-layer]');
    if (!layerEl) return;
    event.preventDefault();
    const id = layerEl.dataset.fcLayer;
    studio.dataset.selectedLayerId = id;
    const layers = getLayers(studio);
    const layer = layers.find((l) => l.id === id);
    if (!layer) return;
    const rect = studio.querySelector('[data-fc-stage]').getBoundingClientRect();
    dragState = {
      studio, id, rect,
      mode: handle ? 'resize' : 'move',
      dir: handle?.dataset.fcResize || '',
      startX: event.clientX, startY: event.clientY,
      orig: { x: layer.x, y: layer.y, width: layer.width, height: layer.height }
    };
    renderStudio(studio);
  });

  document.addEventListener('pointermove', (event) => {
    if (!dragState) return;
    const { studio, id, rect, mode, dir, startX, startY, orig } = dragState;
    if (!rect.width || !rect.height) return;
    const dx = ((event.clientX - startX) / rect.width) * 100;
    const dy = ((event.clientY - startY) / rect.height) * 100;
    const snap = (v) => event.altKey ? Number(v.toFixed(1)) : Math.round(v * 2) / 2;
    const layers = getLayers(studio);
    const layer = layers.find((l) => l.id === id);
    if (!layer) return;
    if (mode === 'move') {
      layer.x = Math.min(96, Math.max(-10, snap(orig.x + dx)));
      layer.y = Math.min(96, Math.max(-10, snap(orig.y + dy)));
    } else {
      if (dir.includes('e')) layer.width = Math.min(110, Math.max(4, snap(orig.width + dx)));
      if (dir.includes('s')) layer.height = Math.min(110, Math.max(6, snap(orig.height + dy)));
      if (dir.includes('w')) {
        const nw = Math.min(110, Math.max(4, snap(orig.width - dx)));
        layer.x = snap(orig.x + (orig.width - nw));
        layer.width = nw;
      }
      if (dir.includes('n')) {
        const nh = Math.min(110, Math.max(6, snap(orig.height - dy)));
        layer.y = snap(orig.y + (orig.height - nh));
        layer.height = nh;
      }
    }
    saveLayers(studio, layers, false);
  });

  document.addEventListener('pointerup', () => {
    if (!dragState) return;
    const studio = dragState.studio;
    dragState = null;
    studio.querySelector('[data-fc-json]')?.dispatchEvent(new Event('change', { bubbles: true }));
  });

  document.addEventListener('click', (event) => {
    const studio = event.target.closest?.('[data-footer-canvas-studio]');
    if (!studio) return;
    const addBtn = event.target.closest('[data-fc-add]');
    const presetBtn = event.target.closest('[data-fc-preset]');
    const clearBtn = event.target.closest('[data-fc-clear]');
    const selBtn = event.target.closest('[data-fc-select]');
    const zBtn = event.target.closest('[data-fc-z]');
    const dupBtn = event.target.closest('[data-fc-dup]');
    const delBtn = event.target.closest('[data-fc-del]');
    if (!addBtn && !presetBtn && !clearBtn && !selBtn && !zBtn && !dupBtn && !delBtn) return;
    let layers = getLayers(studio);
    if (addBtn) {
      if (layers.length >= 24) { toast('Limite de 24 camadas no rodapé.', true); return; }
      const nl = defaultLayer(addBtn.dataset.fcAdd, layers.length);
      layers.push(nl);
      studio.dataset.selectedLayerId = nl.id;
      saveLayers(studio, layers);
    } else if (presetBtn) {
      layers = wellnessCanvasPreset();
      studio.dataset.selectedLayerId = layers[3].id;
      saveLayers(studio, layers);
    } else if (clearBtn) {
      studio.dataset.selectedLayerId = '';
      saveLayers(studio, []);
    } else if (selBtn) {
      studio.dataset.selectedLayerId = selBtn.dataset.fcSelect;
      renderStudio(studio);
    } else if (zBtn) {
      const sel = layers.find((l) => l.id === studio.dataset.selectedLayerId);
      if (sel) { sel.zIndex = Math.max(1, Math.min(100, (sel.zIndex || 1) + Number(zBtn.dataset.fcZ))); saveLayers(studio, layers); }
    } else if (dupBtn) {
      const sel = layers.find((l) => l.id === studio.dataset.selectedLayerId);
      if (sel && layers.length < 24) {
        const copy = { ...sel, id: `layer-${Date.now().toString(36).slice(-4)}`, x: Math.min(90, sel.x + 3), y: Math.min(90, sel.y + 4), zIndex: (sel.zIndex || 1) + 1 };
        layers.push(copy);
        studio.dataset.selectedLayerId = copy.id;
        saveLayers(studio, layers);
      }
    } else if (delBtn) {
      layers = layers.filter((l) => l.id !== studio.dataset.selectedLayerId);
      studio.dataset.selectedLayerId = layers.at(-1)?.id || '';
      saveLayers(studio, layers);
    }
  });

  const handleInspectorEdit = (event) => {
    const studio = event.target.closest?.('[data-footer-canvas-studio]');
    if (!studio) return;
    const prop = event.target.dataset?.fcProp;
    const isTransp = event.target.hasAttribute?.('data-fc-bg-transparent');
    if (!prop && !isTransp) return;
    const layers = getLayers(studio);
    const sel = layers.find((l) => l.id === studio.dataset.selectedLayerId);
    if (!sel) return;
    if (isTransp) {
      sel.backgroundColor = event.target.checked ? null : '#12395B';
    } else if (['x', 'y', 'width', 'height', 'borderRadius', 'rotation', 'opacity', 'fontSize'].includes(prop)) {
      const n = Number(event.target.value);
      if (Number.isFinite(n)) sel[prop] = n;
    } else {
      sel[prop] = event.target.value;
    }
    saveLayers(studio, layers);
  };
  document.addEventListener('change', handleInspectorEdit);
  document.addEventListener('input', (event) => {
    if (event.target.matches?.('[data-fc-prop="text"], [data-fc-prop="backgroundColor"], [data-fc-prop="textColor"]')) handleInspectorEdit(event);
  });

  document.addEventListener('keydown', (event) => {
    const stage = document.activeElement?.closest?.('[data-fc-stage]');
    if (!stage) return;
    const studio = stage.closest('[data-footer-canvas-studio]');
    if (!studio) return;
    const layers = getLayers(studio);
    const sel = layers.find((l) => l.id === studio.dataset.selectedLayerId);
    if (!sel) return;
    const step = event.shiftKey ? 5 : 1;
    if (event.key === 'ArrowLeft') { event.preventDefault(); sel.x = Math.max(-10, sel.x - step); saveLayers(studio, layers); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); sel.x = Math.min(96, sel.x + step); saveLayers(studio, layers); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); sel.y = Math.max(-10, sel.y - step); saveLayers(studio, layers); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); sel.y = Math.min(96, sel.y + step); saveLayers(studio, layers); }
    else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      saveLayers(studio, layers.filter((l) => l.id !== sel.id));
    }
  });
})();
