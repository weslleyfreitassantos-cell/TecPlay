const sharp = require('sharp');

const transparent = { r: 0, g: 0, b: 0, alpha: 0 };

// Sharp's default contain padding is opaque black. Keep padding transparent
// so the configured brand background remains visible around the logo.
async function renderWhiteLabelArtwork(source, kind, backgroundColor) {
  const dimensions = kind === 'splash'
    ? { width: 1080, height: 1920, logoWidth: 700, logoHeight: 700 }
    : { width: 1280, height: 720, logoWidth: 1040, logoHeight: 560 };
  const { width, height, logoWidth, logoHeight } = dimensions;
  const logo = await sharp(source).rotate().ensureAlpha()
    .resize(logoWidth, logoHeight, { fit: 'contain', background: transparent })
    .png().toBuffer();
  return sharp({ create: { width, height, channels: 4, background: backgroundColor || '#101114' } })
    .composite([{ input: logo, gravity: 'center' }]).png().toBuffer();
}

module.exports = { renderWhiteLabelArtwork };
