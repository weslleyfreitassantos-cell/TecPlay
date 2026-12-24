const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const base = path.join(__dirname, '..', 'TecPlayer', 'app', 'src', 'main');
const manifest = fs.readFileSync(path.join(base, 'AndroidManifest.xml'), 'utf8');

test('o app de TV abre sozinho quando o aparelho liga', () => {
  assert.match(manifest, /android\.permission\.RECEIVE_BOOT_COMPLETED/);
  assert.match(manifest, /<receiver[^>]*android:name="\.BootReceiver"[^>]*android:exported="true"/);
  assert.match(manifest, /android\.intent\.action\.BOOT_COMPLETED/);
  // Android 10+ só permite abrir a tela em segundo plano com "sobrepor outros apps".
  assert.match(manifest, /android\.permission\.SYSTEM_ALERT_WINDOW/);
  const receiver = fs.readFileSync(path.join(base, 'java', 'com', 'techplay', 'tecplayer', 'BootReceiver.kt'), 'utf8');
  assert.match(receiver, /FLAG_ACTIVITY_NEW_TASK/);
});

test('girar a tela não recria o app nem deixa tentativas antigas derrubá-lo', () => {
  assert.match(manifest, /<activity[^>]*android:configChanges="[^"]*orientation[^"]*screenSize/);
  const activity = fs.readFileSync(path.join(base, 'java', 'com', 'techplay', 'tecplayer', 'MainActivity.kt'), 'utf8');
  // Nenhuma tarefa é enviada direto a um executor que pode já ter sido encerrado.
  assert.doesNotMatch(activity, /(http|media|download)Executor\.execute\b/);
  assert.match(activity, /if \(!executor\.isShutdown\) executor\.execute/);
  assert.match(activity, /if \(!isDestroyed\) onSuccess\(response\)/);
  assert.match(activity, /if \(!isDestroyed\) onFailure\(error\)/);
});

test('o player bloqueia a navegação comum e abre o menu apenas com duplo OK', () => {
  const activity = fs.readFileSync(path.join(base, 'java', 'com', 'techplay', 'tecplayer', 'MainActivity.kt'), 'utf8');
  const menu = fs.readFileSync(path.join(base, 'java', 'com', 'techplay', 'tecplayer', 'RemoteMenu.kt'), 'utf8');
  assert.match(manifest, /android:lockTaskMode="if_whitelisted"/);
  assert.match(activity, /startLockTask\(\)/);
  assert.match(activity, /stopLockTask\(\)/);
  assert.match(activity, /event\.keyCode == KeyEvent\.KEYCODE_BACK/);
  assert.match(activity, /now - lastCenterPressAt in 0\.\.550/);
  assert.match(menu, /Settings de Wi-Fi|remote_wifi_settings/);
  assert.match(menu, /remote_exit_app/);
  assert.doesNotMatch(menu, /remote_brightness|remote_orientation|remote_memory|remote_storage/);
});

test('o player restaura a playlist offline antes de registrar e sincronizar novamente', () => {
  const activity = fs.readFileSync(path.join(base, 'java', 'com', 'techplay', 'tecplayer', 'MainActivity.kt'), 'utf8');
  assert.match(activity, /restoreOfflinePlaylist\(\)\s+registerDevice\(\)/);
  assert.match(activity, /offlineStore\.loadManifest\(\)/);
  assert.match(activity, /offlineStore\.file\(cacheKey\(item\)\)/);
});
