const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const androidRoot = path.join(__dirname, '..', 'TecPlayer', 'app');
const read = relative => fs.readFileSync(path.join(androidRoot, relative), 'utf8');

test('APK aplica a identidade White Label em runtime, launcher, Android TV e splash', () => {
  const gradle = read('build.gradle.kts');
  const manifest = read('src/main/AndroidManifest.xml');
  const mainActivity = read('src/main/java/dev/show/player/MainActivity.kt');
  const styles = read('src/main/res/values/styles.xml');
  const styles31 = read('src/main/res/values-v31/styles.xml');

  assert.match(gradle, /buildConfigField\("String", "WL_DISPLAY_NAME"/);
  assert.match(gradle, /buildConfigField\("String", "WL_PRIMARY_COLOR"/);
  assert.match(gradle, /buildConfigField\("String", "WL_BACKGROUND_COLOR"/);
  assert.match(manifest, /android:banner="@drawable\/tv_banner"/);
  assert.match(manifest, /android:theme="@style\/AppTheme"/);
  assert.match(mainActivity, /BuildConfig\.WL_DISPLAY_NAME/);
  assert.match(mainActivity, /BuildConfig\.WL_PRIMARY_COLOR/);
  assert.match(mainActivity, /BuildConfig\.WL_BACKGROUND_COLOR/);
  assert.match(mainActivity, /painterResource\(R\.drawable\.logo\)/);
  assert.match(styles, /android:windowBackground.*@drawable\/splash/);
  assert.match(styles31, /android:windowSplashScreenAnimatedIcon.*@drawable\/logo/);
  assert.ok(fs.existsSync(path.join(androidRoot, 'src/main/res/drawable/logo.xml')));
  assert.ok(fs.existsSync(path.join(androidRoot, 'src/main/res/drawable/splash.xml')));
});

test('Studio mantém a personalização disponível para o administrador do cliente', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const serverSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8');
  assert.match(appSource, /data-view="custom-app"/);
  assert.match(appSource, /canAccessTenantCustomApp/);
  assert.match(appSource, /data-wl-upload="logo"/);
  assert.match(appSource, /data-action="wl-build"/);
  assert.match(serverSource, /app\.get\(tenantWhiteLabelPath/);
  assert.match(serverSource, /app\.post\(`\$\{tenantWhiteLabelPath\}\/assets\/\$\{kind\}`/);
});
