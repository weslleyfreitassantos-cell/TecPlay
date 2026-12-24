const test = require('node:test');
const assert = require('node:assert/strict');
const { commercialBuildConfiguration, publicBuildError, gradleInvocation, signingFingerprint } = require('../src/android-build-worker');

test('assinatura padrão preserva a identidade oficial e rejeita arquivo ausente', () => {
  assert.equal(signingFingerprint({}).length, 64);
  assert.throws(() => signingFingerprint({ TECPLAY_SIGNING_FINGERPRINT_FILE: __filename + '.missing' }));
  assert.match(publicBuildError(new Error('Existing application signing identity mismatch')), /assinatura original/);
});

test('build comercial exige URL HTTPS explícita sem credenciais', () => {
  for (const url of [undefined, 'http://example.invalid', 'https://user@example.invalid', 'https://example.invalid/?token=value']) {
    assert.throws(() => commercialBuildConfiguration({ TECPLAY_PUBLIC_URL: url }), /HTTPS public URL required/);
  }
});

test('wrapper Windows recebe nomes de marca como argumentos sem shell', () => {
  const args = ['assembleRelease', '-PwlDisplayName=Loja & Cia'];
  const invocation = gradleInvocation(args, {}, 'win32');
  assert.equal(invocation.executable, 'java.exe');
  assert.equal(invocation.args[2], 'org.gradle.wrapper.GradleWrapperMain');
  assert.deepEqual(invocation.args.slice(3), args);
});

test('build comercial falha antes da compilação sem configuração de assinatura', () => {
  const env = { TECPLAY_PUBLIC_URL: 'https://example.invalid' };
  assert.throws(() => commercialBuildConfiguration(env), /Commercial signing configuration unavailable/);
  assert.throws(() => commercialBuildConfiguration({ ...env, TECPLAY_SIGNING_PROPERTIES: __filename + '.missing' }), /Commercial signing configuration unavailable/);
  // This checks path presence only. Gradle and apksigner validate the actual key.
  assert.equal(commercialBuildConfiguration({ ...env, TECPLAY_SIGNING_PROPERTIES: __filename }).publicUrl, 'https://example.invalid');
  assert.match(publicBuildError(new Error('Commercial signing configuration unavailable')), /assinatura comercial/);
});
