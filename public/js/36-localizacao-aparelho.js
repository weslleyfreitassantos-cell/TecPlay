// The location shown is the stored device fix, never an inferred IP address.
function terminalLocationCoordinates(terminal) {
  if (terminal.latitude == null || terminal.longitude == null) return null;
  const latitude = Number(terminal.latitude), longitude = Number(terminal.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 &&
    (latitude !== 0 || longitude !== 0) ? [longitude, latitude] : null;
}

async function openTerminalLocationMap(button) {
  const id = button.dataset.id;
  const endpoint = state.user.role === 'SUPER_ADMIN'
    ? `/api/admin/terminals/${encodeURIComponent(id)}`
    : `/api/studio/terminals/${encodeURIComponent(id)}`;
  button.disabled = true;
  try {
    const { terminal } = await request(endpoint);
    const coordinates = terminalLocationCoordinates(terminal);
    const precision = terminal.location_source === 'MANUAL' ? 'Localização manual'
      : terminal.device_location_method === 'GPS' ? 'Localização GPS' : 'Localização de referência';
    const accuracy = Number(terminal.device_location_accuracy_m);
    const label = (key) => escapeHtml(translateText(key));
    const details = coordinates
      ? `<div class="terminal-location-map" data-terminal-location-map></div>
        <div class="terminal-location-tools">
          <button type="button" class="btn btn-secondary" data-location-layer>${label('Mapa')}</button>
          <a class="btn btn-secondary" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(coordinates[1] + ',' + coordinates[0])}">${label('Abrir no Google Maps')}</a>
        </div>
        <p class="muted-copy">${label(precision)}${accuracy > 0 ? ` · ±${Math.round(accuracy)} m` : ''} · ${coordinates[1]}, ${coordinates[0]}</p>`
      : `<p class="muted-copy">${label('Localização ainda não disponível. Verifique a permissão de localização precisa no aparelho.')}</p>`;
    infoModal(terminal.name, `${details}<button type="button" class="btn btn-secondary" data-action="terminal-location" data-id="${escapeHtml(id)}" data-org-id="${escapeHtml(button.dataset.orgId || '')}">${label('Definir localização')}</button>`, 'terminal-location-modal');
    const host = document.querySelector('[data-terminal-location-map]');
    if (!host) return;
    await ensureDashboardMapLibrary();
    if (!host.isConnected) return;
    const satelliteStyle = {
      version: 8,
      sources: { imagery: { type: 'raster', tileSize: 256,
        tiles: ['https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        attribution: 'Imagery © Esri and contributors' } },
      layers: [{ id: 'imagery', type: 'raster', source: 'imagery' }]
    };
    const map = new window.maplibregl.Map({ container: host, style: satelliteStyle,
      center: coordinates, zoom: 17, maxZoom: 20, attributionControl: true });
    map.addControl(new window.maplibregl.NavigationControl(), 'top-right');
    new window.maplibregl.Marker({ color: '#e53935' }).setLngLat(coordinates).addTo(map);
    const layerButton = host.parentElement.querySelector('[data-location-layer]');
    let satellite = true;
    layerButton.addEventListener('click', () => {
      satellite = !satellite;
      layerButton.textContent = translateText(satellite ? 'Mapa' : 'Imagem de satélite');
      map.setStyle(satellite ? satelliteStyle : dashboardMapStyleUrl());
    });
    const observer = new MutationObserver(() => {
      if (!host.isConnected) { observer.disconnect(); map.remove(); }
    });
    observer.observe(document.getElementById('modalRoot'), { childList: true, subtree: true });
    requestAnimationFrame(() => { if (host.isConnected) map.resize(); });
  } catch (error) {
    toast(error.message || translateText('Não foi possível carregar esta tela.'), true);
  } finally { button.disabled = false; }
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action="terminal-location-map"]');
  if (button) openTerminalLocationMap(button);
});
