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
  'inverno': ['Winter', 'Invierno'], 'ano novo': ['New Year', 'Año Nuevo'],
  'documentos': ['Documents', 'Documentos'], 'documento': ['Document', 'Documento'],
  'materiais': ['Materials', 'Materiales'], 'material': ['Material', 'Material'],
  'mídias': ['Media', 'Contenidos'], 'midias': ['Media', 'Contenidos'],
  'vídeo': ['Video', 'Video'], 'video': ['Video', 'Video'], 'imagem': ['Image', 'Imagen'],
  'banners': ['Banners', 'Banners'],
  'logos': ['Logos', 'Logotipos'], 'logo': ['Logo', 'Logotipo'],
  'telas': ['Screens', 'Pantallas'], 'loja': ['Store', 'Tienda'],
  'vendas': ['Sales', 'Ventas'], 'ofertas': ['Offers', 'Ofertas'],
  'oferta': ['Offer', 'Oferta'], 'comunicados': ['Announcements', 'Comunicados'],
  'reuniões': ['Meetings', 'Reuniones'], 'reunioes': ['Meetings', 'Reuniones'],
  'relatórios': ['Reports', 'Informes'], 'relatorios': ['Reports', 'Informes'],
  'aprovados': ['Approved', 'Aprobados'], 'pendentes': ['Pending', 'Pendientes'],
  'antigos': ['Old', 'Antiguos'], 'novos': ['New', 'Nuevos'],
  'regionais': ['Regional', 'Regionales'], 'internos': ['Internal', 'Internos'],
  'marketing': ['Marketing', 'Marketing']
};
const MEDIA_FOLDER_MODIFIERS = new Set(['geral', 'gerais', 'institucional', 'aprovados', 'pendentes', 'antigos', 'novos', 'regionais', 'internos']);
const MEDIA_FOLDER_QUALIFIERS = {
  clientes: 'Client', cliente: 'Client', testes: 'Test', teste: 'Test',
  campanhas: 'Campaign', campanha: 'Campaign', lojas: 'Store', loja: 'Store',
  produtos: 'Product', publicidade: 'Advertising', verão: 'Summer', inverno: 'Winter'
};
function translateFolderQualifier(part, language) {
  const index = language === 'en' ? 0 : 1;
  const key = part.toLocaleLowerCase('pt-BR');
  if (language === 'en' && MEDIA_FOLDER_QUALIFIERS[key]) return MEDIA_FOLDER_QUALIFIERS[key];
  if (MEDIA_FOLDER_WORDS[key]) return MEDIA_FOLDER_WORDS[key][index];
  const match = part.match(/^(\S+)(\s+.+)$/);
  if (!match) return part;
  const first = match[1].toLocaleLowerCase('pt-BR');
  const translated = (language === 'en' && MEDIA_FOLDER_QUALIFIERS[first]) || MEDIA_FOLDER_WORDS[first]?.[index];
  return translated ? translated + match[2] : part;
}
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
  if (parts && !parts[1].includes(' ') && MEDIA_FOLDER_WORDS[parts[1]] && MEDIA_FOLDER_WORDS[parts[2]]) {
    const subject = MEDIA_FOLDER_WORDS[parts[1]][index];
    const qualifier = MEDIA_FOLDER_WORDS[parts[2]][index];
    return language === 'en'
      ? qualifier.replace(/s$/, '') + ' ' + subject.toLowerCase()
      : subject + ' de ' + qualifier.toLowerCase();
  }
  // Translate combinations of known terms while keeping names of companies intact.
  const segments = original.trim().split(/\s+(?:de|do|da|dos|das)\s+/i);
  const words = segments[0].toLocaleLowerCase('pt-BR').split(/\s+/);
  const noun = MEDIA_FOLDER_WORDS[words[0]];
  if (noun && words.length > 1 && words.slice(1).every(word => MEDIA_FOLDER_MODIFIERS.has(word) || MEDIA_FOLDER_WORDS[word])) {
    const modifiers = words.slice(1).map(word => MEDIA_FOLDER_WORDS[word][index]);
    const qualifiers = segments.slice(1).map(part => translateFolderQualifier(part, language));
    if (language === 'en') return [...modifiers, ...qualifiers, noun[0]].join(' ');
    return [noun[1], ...modifiers, ...qualifiers.map(part => 'de ' + part.toLowerCase())].join(' ');
  }
  if (noun && segments.length > 1) {
    const qualifiers = segments.slice(1).map(part => translateFolderQualifier(part, language));
    return language === 'en' ? [...qualifiers, noun[0]].join(' ') : [noun[1], ...qualifiers.map(part => 'de ' + part.toLowerCase())].join(' ');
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
