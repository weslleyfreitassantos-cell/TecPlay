const clamp = (v, min, max, fallback) => Number.isFinite(Number(v)) ? Math.max(min, Math.min(max, Number(v))) : fallback;
const color = (v, fallback) => /^#[0-9a-f]{6}$/i.test(String(v)) ? String(v) : fallback;
const escape = (s) => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const fonts = { sans: 'Arial', editorial: 'Georgia', mono: 'Courier New', rounded: 'Trebuchet MS' };

function normalizeLayers(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).filter(l => l && ['text','rectangle','ellipse','logo','image'].includes(l.type)).map(l => {
    const x = clamp(l.x ?? 5, 0, 99, 5), y = clamp(l.y ?? 5, 0, 99, 5);
    return { type: l.type, x, y, w: clamp(l.w ?? 30, 1, 100-x, 30), h: clamp(l.h ?? 15, 1, 100-y, 15),
      color: color(l.color, '#ffffff'), text: String(l.text || '').slice(0, 500),
      font: Object.hasOwn(fonts, l.font) ? l.font : 'sans', size: clamp(l.size ?? 5, 1, 30, 5),
      align: ['left','center','right'].includes(l.align) ? l.align : 'left',
      opacity: clamp(l.opacity ?? 100, 0, 100, 100), assetId: String(l.assetId || '').slice(0,100),
      sourceId: String(l.sourceId || '').slice(0,100) };
  });
}

async function renderCanvas({ sharp, layers, width, height, background, resolveImage, logoPath, logoName, onSvg }) {
  const overlays = [];
  for (const l of normalizeLayers(layers)) {
    const x = Math.round(l.x*width/100), y = Math.round(l.y*height/100);
    const w = Math.max(1, Math.min(width-x, Math.round(l.w*width/100)));
    const h = Math.max(1, Math.min(height-y, Math.round(l.h*height/100)));
    const opacity = l.opacity/100;
    if (l.type === 'logo' || l.type === 'image') {
      const input = l.type === 'logo' && !l.assetId && !l.sourceId ? logoPath : await resolveImage(l);
      if (!input && l.type === "logo") {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><text x="'+w/2+'" y="'+h*0.65+'" text-anchor="middle" font-family="Arial" font-size="'+Math.max(1,Math.min(h*0.48,w/Math.max(1,String(logoName || "").length)*1.5))+'" fill="'+l.color+'" opacity="'+opacity+'">'+escape(logoName || "")+'</text></svg>';
        overlays.push({input:Buffer.from(svg),left:x,top:y}); continue;
      }
      if (!input) continue;
      try {
        const image = await sharp(input, { limitInputPixels: 40000000 }).rotate().ensureAlpha()
          .resize(w,h,{fit: l.type === 'logo' ? 'contain' : 'cover', background:{r:0,g:0,b:0,alpha:0}}).png().toBuffer();
        const faded = opacity === 1 ? image : await sharp(image).ensureAlpha().linear([1,1,1,opacity],[0,0,0,0]).png().toBuffer();
        overlays.push({input:faded,left:x,top:y});
      } catch (_) { throw Object.assign(new Error('Não foi possível renderizar uma imagem do template.'), {statusCode:400,code:'TEMPLATE_IMAGE_INVALID'}); }
      continue;
    }
    let shape;
    if (l.type === 'rectangle') shape = `<rect width="${w}" height="${h}" fill="${l.color}"/>`;
    else if (l.type === 'ellipse') shape = `<ellipse cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}" fill="${l.color}"/>`;
    else {
      const size = Math.max(1, Math.round(l.size*width/100));
      const anchor = l.align === 'center' ? 'middle' : l.align === 'right' ? 'end' : 'start';
      const tx = l.align === 'center' ? w/2 : l.align === 'right' ? w : 0;
      const lines = l.text.split(/\r?\n/).slice(0, Math.max(1, Math.floor(h/(size*1.2))));
      shape = lines.map((line,i)=>`<text x="${tx}" y="${size*(1+i*1.2)}" text-anchor="${anchor}" font-family="${fonts[l.font]}" font-size="${size}" fill="${l.color}">${escape(line)}</text>`).join('');
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g opacity="${opacity}">${shape}</g></svg>`;
    overlays.push({input:Buffer.from(svg),left:x,top:y});
  }
  if (onSvg) onSvg('');
  return sharp({create:{width,height,channels:4,background:color(background,'#0b1324')}}).composite(overlays).png().toBuffer();
}
module.exports = { normalizeLayers, renderCanvas };

