const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/11-grupos-login-e-cores.js', 'utf8');
const start = source.indexOf('function applyLoginTheme(theme)');
const end = source.indexOf("for (const type of ['input', 'change'])", start);
function applyTheme(scope, mode, imageSource, themeTransparent = false) {
  const controls = new Map();
  const modeControl = { value: mode };
  const transparent = { checked: imageSource === 'branding' };
  const card = { querySelector(selector) {
    if (selector.includes(scope + '-background-remove')) return imageSource === 'button' ? {} : null;
    if (!selector.includes('data-' + scope + '-')) return null;
    if (selector.includes('background-mode')) return modeControl;
    if (selector.includes('login-card-transparent')) return transparent;
    if (selector.includes('background-remove')) return imageSource === 'button' ? {} : null;
    if (selector.includes('login-preview')) return { dataset: { imageUrl: imageSource === 'preview' ? '/image.png' : '' } };
    if (!controls.has(selector)) controls.set(selector, { value: '' });
    return controls.get(selector);
  } };
  const context = {
    document: { querySelector: () => card },
    studioBackgroundPendingPreviewUrl: '', tenantBackgroundPendingPreviewUrl: '',
    studioBrandingData: { login_background_has_image: imageSource === 'branding' },
    tenantBrandingData: { login_background_has_image: imageSource === 'branding' },
    markLoginDirty() {}, refreshLoginPreview() {}
  };
  vm.runInNewContext(source.slice(start, end) + ";applyLoginTheme({card:'#FFFFFF', background:'#123456', accent:'#112233', transparent:' + themeTransparent + '});", context);
  assert.equal(transparent.checked, imageSource === 'branding');
  return modeControl.value;
}
for (const scope of ['studio', 'tenant']) {
  test('theme preserves selected background for ' + scope, () => {
    for (const image of ['branding', 'button', 'preview']) {
      assert.equal(applyTheme(scope, 'SOLID', image), 'IMAGE');
      assert.equal(applyTheme(scope, 'IMAGE_GRADIENT', image), 'IMAGE_GRADIENT');
      assert.equal(applyTheme(scope, 'IMAGE', image), 'IMAGE');
    }
    assert.equal(applyTheme(scope, 'SOLID', null, true), 'SOLID');
  });
}