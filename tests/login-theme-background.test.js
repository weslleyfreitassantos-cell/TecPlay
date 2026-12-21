const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('public/js/11-grupos-login-e-cores.js', 'utf8');
const start = source.indexOf('function applyLoginTheme(theme)');
const end = source.indexOf("for (const type of ['input', 'change'])", start);
function applyTheme(scope, mode, hasImage) {
  const fields = new Map();
  const field = (selector) => {
    if (!fields.has(selector)) fields.set(selector, { value: selector.includes('background-mode') ? mode : '', dataset: {} });
    return fields.get(selector);
  };
  const card = { querySelector: field };
  const document = { querySelector: (selector) => selector === '.studio-background-card' ? card : scope === 'studio' ? {} : null };
  const context = { document, studioBackgroundPendingPreviewUrl: '', tenantBackgroundPendingPreviewUrl: '',
    studioBrandingData: { login_background_has_image: hasImage }, tenantBrandingData: { login_background_has_image: hasImage },
    markLoginDirty() {}, refreshLoginPreview() {} };
  vm.runInNewContext(source.slice(start, end) + ";applyLoginTheme({card:'#FFFFFF', background:'#123456', accent:'#112233'});", context);
  return field(`[data-${scope}-background-mode]`).value;
}
for (const scope of ['studio', 'tenant']) {
  test(`theme preserves selected background for ${scope}`, () => {
    assert.equal(applyTheme(scope, 'IMAGE', true), 'IMAGE');
    assert.equal(applyTheme(scope, 'IMAGE_GRADIENT', true), 'IMAGE_GRADIENT');
    assert.equal(applyTheme(scope, 'SOLID', true), 'IMAGE');
    assert.equal(applyTheme(scope, 'SOLID', false), 'SOLID');
  });
}