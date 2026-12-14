// Modelos de notícia e medidas da imagem gerada.

const NEWS_TEMPLATES = Object.freeze([
  { key: 'editorial', name: 'Verde editorial · horizontal', description: 'Template horizontal · faixa verde, fonte destacada e chamada principal.', aspectRatio: '16:9', orientation: 'horizontal', defaultAccent: '#70B300' },
  { key: 'editorial-vertical', name: 'Verde editorial · vertical', description: 'Template vertical · o mesmo layout editorial adaptado para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'editorial', defaultAccent: '#70B300' },
  { key: 'breaking', name: 'Alerta urgente · horizontal', description: 'Template horizontal · visual de alto contraste para notícias importantes.', aspectRatio: '16:9', orientation: 'horizontal', defaultAccent: '#E05252' },
  { key: 'breaking-vertical', name: 'Alerta urgente · vertical', description: 'Template vertical · alerta de alto contraste adaptado para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'breaking', defaultAccent: '#E05252' },
  { key: 'clean', name: 'Notícia clean · horizontal', description: 'Template horizontal · composição leve para textos informativos.', aspectRatio: '16:9', orientation: 'horizontal', defaultAccent: '#3C9BDE' },
  { key: 'clean-vertical', name: 'Notícia clean · vertical', description: 'Template vertical · composição clean adaptada para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'clean', defaultAccent: '#3C9BDE' },
  { key: 'amber', name: 'Radar · horizontal', description: 'Template horizontal · destaque dourado para avisos e atualizações.', aspectRatio: '16:9', orientation: 'horizontal', defaultAccent: '#E5A83B' },
  { key: 'amber-vertical', name: 'Radar · vertical', description: 'Template vertical · destaque dourado adaptado para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'amber', defaultAccent: '#E5A83B' },
  { key: 'auto-sport', name: 'Auto Esporte · horizontal', description: 'Template horizontal · faixa inferior escura, selo Auto Esporte e QR Code no topo.', aspectRatio: '16:9', orientation: 'horizontal', family: 'auto-sport', defaultAccent: '#FFE34F' },
  { key: 'auto-sport-vertical', name: 'Auto Esporte · vertical', description: 'Template vertical · Auto Esporte adaptado para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'auto-sport', family: 'auto-sport', defaultAccent: '#FFE34F' },
  { key: 'veja', name: 'Veja · horizontal', description: 'Template horizontal · faixa preta, detalhe rosa, selo Veja e QR Code.', aspectRatio: '16:9', orientation: 'horizontal', family: 'veja', defaultAccent: '#E96FBE' },
  { key: 'veja-vertical', name: 'Veja · vertical', description: 'Template vertical · modelo Veja adaptado para telas 9:16.', aspectRatio: '9:16', orientation: 'vertical', baseKey: 'veja', family: 'veja', defaultAccent: '#E96FBE' }
]);
const NEWS_CREATION_TEMPLATES = Object.freeze(NEWS_TEMPLATES.filter((template) => ['editorial', 'editorial-vertical'].includes(template.key)));
const NEWS_MONTHS = Object.freeze(['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']);

function isVerticalNewsTemplate(templateKey) {
  return /-vertical$/i.test(String(templateKey || ''));
}

function newsTemplateFamily(templateKey) {
  const baseKey = String(templateKey || '').replace(/-vertical$/i, '');
  return ['auto-sport', 'veja'].includes(baseKey) ? baseKey : 'standard';
}

function newsRenderDimensions(templateKey) {
  return isVerticalNewsTemplate(templateKey) ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}

module.exports = { NEWS_TEMPLATES, NEWS_CREATION_TEMPLATES, NEWS_MONTHS, isVerticalNewsTemplate, newsTemplateFamily, newsRenderDimensions };
