// Folder names remain unchanged in storage. Common Portuguese names have local
// translations; explicit translations take precedence for company-specific names.
const MEDIA_FOLDER_WORDS = {
  'arquivos gerais de teste': ['General Test Files', 'Archivos generales de prueba'],
  'arquivos gerais': ['General Files', 'Archivos generales'],
  'arquivos de teste': ['Test Files', 'Archivos de prueba'],
  'arquivos de clientes': ['Client Files', 'Archivos de clientes'],
  'arquivos': ['Files', 'Archivos'], 'arquivo': ['File', 'Archivo'],
  'pasta': ['Folder', 'Carpeta'], 'pastas': ['Folders', 'Carpetas'],
  'imagens': ['Images', 'Imágenes'], 'vídeos': ['Videos', 'Videos'], 'videos': ['Videos', 'Videos'],
  'fotos': ['Photos', 'Fotos'], 'músicas': ['Music', 'Música'],
  'campanhas': ['Campaigns', 'Campañas'], 'campanha': ['Campaign', 'Campaña'],
  'clientes': ['Clients', 'Clientes'], 'cliente': ['Client', 'Cliente'],
  'teste': ['Test', 'Prueba'], 'testes': ['Tests', 'Pruebas'],
  'geral': ['General', 'General'], 'gerais': ['General', 'Generales'],
  'publicidade': ['Advertising', 'Publicidad'], 'promoções': ['Promotions', 'Promociones'],
  'notícias': ['News', 'Noticias'], 'eventos': ['Events', 'Eventos'],
  'produtos': ['Products', 'Productos'], 'lojas': ['Stores', 'Tiendas'],
  'institucional': ['Corporate', 'Institucional'], 'treinamento': ['Training', 'Capacitación'],
  'apresentações': ['Presentations', 'Presentaciones'], 'verão': ['Summer', 'Verano'],
  'inverno': ['Winter', 'Invierno'], 'ano novo': ['New Year', 'Año Nuevo']
};
function translateMediaFolderName(folder, language = currentLanguage()) {
  const original = String(folder?.name || '');
  if (language !== 'en' && language !== 'es') return original;
  let custom = folder?.name_translations || folder?.nameTranslations;
  if (typeof custom === 'string') {
    try { custom = JSON.parse(custom); } catch (_) { custom = null; }
  }
  if (typeof custom?.[language] === 'string' && custom[language].trim()) return custom[language].trim();
  const index = language === 'en' ? 0 : 1;
  const key = original.trim().toLocaleLowerCase('pt-BR');
  if (MEDIA_FOLDER_WORDS[key]) return MEDIA_FOLDER_WORDS[key][index];
  const parts = key.match(/^(.+) de (.+)$/);
  if (parts && MEDIA_FOLDER_WORDS[parts[1]] && MEDIA_FOLDER_WORDS[parts[2]]) {
    const subject = MEDIA_FOLDER_WORDS[parts[1]][index];
    const qualifier = MEDIA_FOLDER_WORDS[parts[2]][index];
    return language === 'en'
      ? qualifier.replace(/s$/, '') + ' ' + subject.toLowerCase()
      : subject + ' de ' + qualifier.toLowerCase();
  }
  return original;
}
function mediaFolderDisplayAttribute(folder) {
  return `data-folder-display="${escapeHtml(JSON.stringify({ name: folder.name, name_translations: folder.name_translations }))}"`;
}
function refreshLocalizedFolderNames() {
  document.querySelectorAll('[data-folder-display]').forEach(node => {
    try {
      const name = translateMediaFolderName(JSON.parse(node.dataset.folderDisplay));
      if (node.textContent !== name) node.textContent = name;
    } catch (_) {}
  });
}
