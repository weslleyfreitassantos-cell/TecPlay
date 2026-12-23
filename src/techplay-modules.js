// Catálogo neutro dos módulos do TecPlay.
// Este arquivo descreve a experiência e os tipos de recurso; nenhum estado,
// token ou arquivo do TecRedes é lido aqui.
const TECHPLAY_MODULES = Object.freeze([
  {
    key: 'frame',
    label: 'Diagramação',
    icon: 'layout',
    description: 'Modelos de tela reutilizáveis. Associe cada mídia à sua região na playlist.',
    emptyTitle: 'Nenhuma diagramação criada',
    emptyCopy: 'Escolha um modelo pronto e distribua as mídias pelas regiões da tela.',
    actionLabel: 'Nova diagramação',
    resourceTypes: [{ key: 'layout', label: 'Layout de tela' }]
  },
  {
    key: 'footer',
    label: 'Rodapés',
    icon: 'layout',
    description: 'Modelos reutilizáveis de rodapé com avisos, relógio, previsão do tempo, logo e cotações.',
    emptyTitle: 'Nenhum rodapé salvo',
    emptyCopy: 'Escolha um modelo pronto ou crie um rodapé personalizado para reutilizar nas diagramações.',
    actionLabel: 'Novo rodapé',
    resourceTypes: [{ key: 'footer', label: 'Rodapé' }]
  },
  {
    key: 'youtube',
    label: 'YouTube',
    icon: 'youtube',
    description: 'Canais, playlists e vídeos para exibição nos players.',
    emptyTitle: 'Nenhum conteúdo do YouTube configurado',
    emptyCopy: 'Adicione um canal, playlist ou vídeo para começar.',
    actionLabel: 'Adicionar conteúdo',
    resourceTypes: [
      { key: 'live', label: 'Live YouTube' },
      { key: 'channel', label: 'Canal' },
      { key: 'playlist', label: 'Playlist' },
      { key: 'video', label: 'Vídeo' }
    ]
  },
  {
    key: 'instagram',
    label: 'Instagram',
    icon: 'instagram',
    description: 'Fotos, Reels e Stories em um único módulo.',
    emptyTitle: 'Nenhum conteúdo do Instagram configurado',
    emptyCopy: 'Conecte um perfil ou cadastre uma fonte para começar.',
    actionLabel: 'Adicionar fonte',
    resourceTypes: [
      { key: 'profile', label: 'Perfil' },
      { key: 'photos', label: 'Fotos' },
      { key: 'reels', label: 'Reels' },
      { key: 'stories', label: 'Stories' }
    ]
  },
  {
    key: 'tiktok',
    label: 'TikTok',
    icon: 'tiktok',
    description: 'Contas e playlists públicas do TikTok para os players.',
    emptyTitle: 'Nenhum recurso do TikTok configurado',
    emptyCopy: 'Use as áreas de contas ou playlists para começar.',
    actionLabel: 'Adicionar conteúdo',
    resourceTypes: [
      { key: 'account', label: 'Conta TikTok' },
      { key: 'playlist', label: 'Playlist TikTok' },
      { key: 'video', label: 'Vídeo' },
      { key: 'profile', label: 'Perfil' },
      { key: 'collection', label: 'Coleção' }
    ]
  },
  {
    key: 'music',
    label: 'Música / Rádio',
    icon: 'music',
    description: 'Playlists musicais e rádios online para a programação.',
    emptyTitle: 'Nenhuma música ou rádio configurada',
    emptyCopy: 'Cadastre uma playlist ou uma rádio para começar.',
    actionLabel: 'Adicionar fonte',
    resourceTypes: [
      { key: 'playlist', label: 'Playlist musical' },
      { key: 'radio', label: 'Rádio online' }
    ]
  },
  {
    key: 'weather',
    label: 'Previsão do tempo',
    icon: 'weather',
    description: 'Cidades e configurações de previsão do tempo.',
    emptyTitle: 'Nenhuma previsão configurada',
    emptyCopy: 'Adicione uma cidade para começar.',
    actionLabel: 'Adicionar cidade',
    resourceTypes: [{ key: 'city', label: 'Cidade' }]
  },
  {
    key: 'flights',
    label: 'Voos',
    icon: 'flights',
    description: 'Aeroportos para exibir chegadas e partidas.',
    emptyTitle: 'Nenhum aeroporto configurado',
    emptyCopy: 'Adicione um aeroporto para começar.',
    actionLabel: 'Adicionar aeroporto',
    resourceTypes: [{ key: 'airport', label: 'Aeroporto' }]
  },
  {
    key: 'championships',
    label: 'Campeonatos',
    icon: 'trophy',
    description: 'Competições esportivas que serão exibidas nas telas.',
    emptyTitle: 'Nenhum campeonato configurado',
    emptyCopy: 'Adicione um campeonato para começar.',
    actionLabel: 'Adicionar campeonato',
    resourceTypes: [{ key: 'competition', label: 'Campeonato' }]
  },
  {
    key: 'clock',
    label: 'Hora certa',
    icon: 'clock',
    description: 'Relógios e fusos horários para a programação.',
    emptyTitle: 'Nenhuma hora certa configurada',
    emptyCopy: 'Adicione um relógio para começar.',
    actionLabel: 'Adicionar relógio',
    resourceTypes: [{ key: 'timezone', label: 'Fuso horário' }]
  }
]);

const TECHPLAY_MODULE_BY_KEY = new Map(TECHPLAY_MODULES.map((module) => [module.key, module]));

function techPlayModule(moduleKey) {
  return TECHPLAY_MODULE_BY_KEY.get(String(moduleKey || '').trim().toLowerCase()) || null;
}

function techPlayModulePublic(module) {
  if (!module) return null;
  return {
    key: module.key,
    label: module.label,
    icon: module.icon,
    description: module.description,
    emptyTitle: module.emptyTitle,
    emptyCopy: module.emptyCopy,
    actionLabel: module.actionLabel,
    resourceTypes: module.resourceTypes
  };
}

module.exports = { TECHPLAY_MODULES, techPlayModule, techPlayModulePublic };
