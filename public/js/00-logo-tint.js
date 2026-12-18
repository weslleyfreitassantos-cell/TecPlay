// Recolor a logo while retaining its alpha and the shading of its source pixels.
function recolorLogoPixels(pixels, color, width = 0, height = 0) {
  if (!/^#[0-9a-f]{6}$/i.test(color || '')) return pixels;
  const target = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  const luminance = i => (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
  // Preserve a uniform, opaque background connected to the image edges.
  let background = null;
  if (width > 1 && height > 1 && width * height * 4 === pixels.length) {
    const corners = [0, width - 1, (height - 1) * width, width * height - 1];
    const first = corners[0] * 4;
    const distance = index => Math.max(...[0, 1, 2].map(c => Math.abs(pixels[index * 4 + c] - pixels[first + c])));
    if (corners.every(index => pixels[index * 4 + 3] > 250 && distance(index) < 16)) {
      background = new Uint8Array(width * height);
      const queue = new Int32Array(width * height);
      let head = 0, tail = 0;
      const visit = index => {
        if (index < 0 || index >= width * height || background[index] || distance(index) > 28 || pixels[index * 4 + 3] < 250) return;
        background[index] = 1;
        queue[tail++] = index;
      };
      for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
      for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
      while (head < tail) {
        const index = queue[head++], x = index % width;
        if (x) visit(index - 1);
        if (x + 1 < width) visit(index + 1);
        visit(index - width);
        visit(index + width);
      }
    }
  }
  let total = 0, weight = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (background?.[i / 4]) continue;
    const alpha = pixels[i + 3] / 255;
    total += luminance(i) * alpha;
    weight += alpha;
  }
  const average = weight ? total / weight : 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3] || background?.[i / 4]) continue;
    const shade = Math.max(-1, Math.min(1, (luminance(i) - average) * 1.5));
    for (let channel = 0; channel < 3; channel++) {
      const base = target[channel];
      pixels[i + channel] = Math.round(shade < 0 ? base * (1 + shade) : base + (255 - base) * shade);
    }
  }
  return pixels;
}
// Limita o recorte às margens totalmente transparentes, preservando detalhes finos.
function logoAlphaBounds(pixels, width, height) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!pixels[(y * width + x) * 4 + 3]) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return right < left ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { recolorLogoPixels, logoAlphaBounds };
