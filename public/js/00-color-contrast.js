// WCAG relative luminance and contrast for configurable interface colors.
function colorContrastLuminance(hex) {
  const channels = studioHexToRgb(hex).map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function colorContrastRatio(first, second) {
  const a = colorContrastLuminance(first), b = colorContrastLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function colorContrastForeground(backgrounds, preferred = ['#163247', '#F2F8FC']) {
  const colors = Array.isArray(backgrounds) ? backgrounds : [backgrounds];
  const candidates = [...preferred, '#000000', '#FFFFFF'];
  const scores = candidates.map(color => Math.min(...colors.map(bg => colorContrastRatio(color, bg))));
  const acceptable = scores.findIndex(score => score >= 4.5);
  return candidates[acceptable >= 0 ? acceptable : scores.indexOf(Math.max(...scores))];
}
