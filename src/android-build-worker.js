const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const sharp = require('sharp');
const { renderWhiteLabelArtwork } = require('./shared/white-label-images');
const { get, nowIso, run } = require('./db');

const safe = value => String(value || '').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 100) || 'build';
const officialFingerprint = '5233c9cda476b344dd6795fe188692641a5a54d787bdddee0a7dfe318b70825c';

function signingFingerprint(env = process.env) {
  const value = env.TECPLAY_SIGNING_FINGERPRINT_FILE
    ? fs.readFileSync(env.TECPLAY_SIGNING_FINGERPRINT_FILE, 'utf8')
    : officialFingerprint;
  const normalized = value.trim().replace(/:/g, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) throw new Error('Commercial signing configuration unavailable');
  return normalized;
}

function safeArtifactPart(value, fallback = 'build') {
  const normalized = String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 100);
  return normalized || fallback;
}
const sha = file => new Promise((resolve, reject) => {
  const hash = crypto.createHash('sha256');
  fs.createReadStream(file).on('data', data => hash.update(data)).on('error', reject).on('end', () => resolve(hash.digest('hex').toUpperCase()));
});

const DEFAULT_COMMAND_TIMEOUT_MS = Math.max(60_000, Number(process.env.TECPLAY_ANDROID_BUILD_TIMEOUT_MS || 20 * 60_000));
const activeBuildChildren = new Set();

function command(cmd, args, cwd, env, onLine, timeoutMs = DEFAULT_COMMAND_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const windowsBatch = process.platform === 'win32' && /\.bat$/i.test(cmd);
    const executable = windowsBatch ? 'cmd.exe' : cmd;
    const finalArgs = windowsBatch ? ['/d', '/s', '/c', cmd, ...args] : args;
    const child = spawn(executable, finalArgs, { cwd, env, shell: false });
    activeBuildChildren.add(child);
    const stdout = [], stderr = [];
    let pendingLine = '';
    let settled = false;
    let timedOut = false;
    const timer = timeoutMs > 0 ? setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGTERM'); } catch (_) {}
      setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) {} }, 5000).unref();
    }, timeoutMs) : null;
    if (timer?.unref) timer.unref();
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      activeBuildChildren.delete(child);
    };
    child.stdout.on('data', data => {
      stdout.push(data);
      if (!onLine) return;
      const lines = (pendingLine + data.toString('utf8')).split(/\r?\n/);
      pendingLine = lines.pop() || '';
      for (const line of lines) onLine(line);
    });
    child.stderr.on('data', data => { stderr.push(data); });
    child.on('error', err => {
      cleanup();
      if (!settled) { settled = true; reject(err); }
    });
    child.on('close', code => {
      cleanup();
      if (settled) return;
      settled = true;
      const out = Buffer.concat(stdout).toString('utf8');
      const err = Buffer.concat(stderr).toString('utf8');
      if (timedOut) reject(new Error(`${cmd} excedeu o tempo limite de ${Math.round(timeoutMs / 1000)}s: ${(err || out).slice(-500)}`));
      else if (code === 0) resolve(out + err);
      else reject(new Error(`${cmd} terminou com c�digo ${code}: ${(err || out).slice(-500)}`));
    });
  });
}

function gradleTaskProgress(count) {
  return Math.min(68, 28 + Math.floor(Math.max(0, count) * 0.45));
}

function gradleInvocation(args, env = process.env, platform = process.platform) {
  if (platform !== 'win32') return { executable: './gradlew', args };
  // Invoke the wrapper directly so brand names remain individual arguments.
  return { executable: javaExecutable(env, platform), args: ['-classpath', 'gradle/wrapper/gradle-wrapper.jar', 'org.gradle.wrapper.GradleWrapperMain', ...args] };
}

function javaExecutable(env, platform) {
  const name = platform === 'win32' ? 'java.exe' : 'java';
  return env.JAVA_HOME ? path.join(env.JAVA_HOME, 'bin', name) : name;
}

function resourceFiles(resourceRoot) {
  const files = [];
  const visit = directory => {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(fullPath);
      else files.push(fullPath);
    }
  };
  visit(resourceRoot);
  return files;
}

function validateAndroidResourceNames(work) {
  const resourceRoot = path.join(work, 'app', 'src', 'main', 'res');
  const grouped = new Map();
  const supported = new Set(['.xml', '.png', '.webp', '.jpg', '.jpeg', '.gif']);
  for (const file of resourceFiles(resourceRoot)) {
    const extension = path.extname(file).toLowerCase();
    if (!supported.has(extension)) continue;
    const relativeDirectory = path.relative(resourceRoot, path.dirname(file)).toLowerCase();
    const key = `${relativeDirectory}/${path.basename(file, extension).toLowerCase()}`;
    const matches = grouped.get(key) || [];
    matches.push(file);
    grouped.set(key, matches);
  }
  const collisions = [...grouped.entries()].filter(([, files]) => files.length > 1);
  if (collisions.length) {
    const details = collisions.map(([name, files]) => `${name}: ${files.join(', ')}`).join('; ');
    throw new Error(`Duplicate Android resource names: ${details}`);
  }
  return true;
}

async function renderDerivedTvBanner(source, backgroundColor) {
  return renderWhiteLabelArtwork(source, 'banner', backgroundColor);
}

async function copyAsset(snapshot, key, work, organizationId) {
  const source = snapshot[`${key}_path`];
  if (!source) return;
  const allowed = path.resolve(process.env.WHITE_LABEL_DATA_DIR || path.join(path.dirname(work), '..', '..', '..', 'data', 'white-label'), organizationId);
  const resolved = path.resolve(source);
  if (!resolved.startsWith(`${allowed}${path.sep}`) || !fs.existsSync(resolved)) throw new Error(`Invalid snapshot asset: ${key}`);
  const drawable = path.join(work, 'app', 'src', 'main', 'res', 'drawable');
  fs.mkdirSync(drawable, { recursive: true });
  if (key === 'logo') {
    // Use the original brand artwork on the launch screen, with its aspect
    // ratio intact. nodpi prevents Android from resampling it by density.
    const launchDir = path.join(work, 'app', 'src', 'main', 'res', 'drawable-nodpi');
    fs.mkdirSync(launchDir, { recursive: true });
    fs.rmSync(path.join(drawable, 'player_splash_logo.xml'), { force: true });
    fs.rmSync(path.join(drawable, 'player_launch_art.xml'), { force: true });
    await sharp(resolved).rotate().ensureAlpha()
      .resize({ width: 640, height: 320, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png().toFile(path.join(drawable, 'player_launch_art.png'));
    await sharp(resolved).rotate().ensureAlpha()
      .resize({ width: 1200, height: 720, fit: 'inside', withoutEnlargement: true })
      .png().toFile(path.join(launchDir, 'player_splash_logo.png'));
    fs.copyFileSync(resolved, path.join(drawable, 'logo.png'));
    return;
  }
  if (key === 'icon') {
    // Keep a conventional square fallback and give adaptive launchers a
    // transparent foreground with Android's safe area respected. Reusing the
    // opaque square as the foreground lets vendor masks crop the logo edges.
    fs.rmSync(path.join(drawable, 'ic_launcher.xml'), { force: true });
    const mipmap = path.join(work, 'app', 'src', 'main', 'res', 'mipmap');
    fs.mkdirSync(mipmap, { recursive: true });
    fs.rmSync(path.join(mipmap, 'ic_launcher.xml'), { force: true });
    fs.copyFileSync(resolved, path.join(drawable, 'ic_launcher.png'));
    fs.copyFileSync(resolved, path.join(mipmap, 'ic_launcher.png'));
    const adaptive = path.join(work, 'app', 'src', 'main', 'res', 'mipmap-anydpi-v26');
    const foregroundDir = path.join(work, 'app', 'src', 'main', 'res', 'drawable-nodpi');
    fs.mkdirSync(adaptive, { recursive: true });
    fs.mkdirSync(foregroundDir, { recursive: true });
    // Derived icons contain a flattened square background. Using that square
    // as an adaptive foreground exposes its edges on some TV launchers.
    // Prefer the original transparent logo for the foreground.
    let foregroundSource = resolved;
    if (snapshot.icon_source === 'DERIVED' && snapshot.logo_path) {
      const logo = path.resolve(snapshot.logo_path);
      if (logo.startsWith(`${allowed}${path.sep}`) && fs.existsSync(logo) &&
          (await sharp(logo).metadata()).hasAlpha) foregroundSource = logo;
    }
    const foreground = await sharp(foregroundSource)
      .resize(296, 296, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png().toBuffer();
    await sharp({ create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: foreground, gravity: 'center' }])
      .png().toFile(path.join(foregroundDir, 'ic_launcher_foreground.png'));
    await fs.promises.writeFile(path.join(adaptive, 'ic_launcher.xml'),
      '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/background_color"/><foreground android:drawable="@drawable/ic_launcher_foreground"/></adaptive-icon>\n');
    return;
  }
  // The core contains drawable/tv_banner.xml as the default fallback. A real
  // banner replaces that resource; it must never coexist with tv_banner.png.
  if (key === 'tv_banner') fs.rmSync(path.join(drawable, 'tv_banner.xml'), { force: true });
  // Rebuild derived artwork from the original logo, including profiles whose
  // previously stored derived files contain opaque padding.
  if ((key === 'tv_banner' || key === 'splash') && snapshot[`${key}_source`] === 'DERIVED' && snapshot.logo_path) {
    const logo = path.resolve(snapshot.logo_path);
    if (!logo.startsWith(`${allowed}${path.sep}`) || !fs.existsSync(logo)) throw new Error('Invalid snapshot logo');
    const artwork = await renderWhiteLabelArtwork(logo, key === 'splash' ? 'splash' : 'banner', snapshot.background_color);
    await fs.promises.writeFile(path.join(drawable, `${key}.png`), artwork);
    return;
  }
  fs.copyFileSync(resolved, path.join(drawable, `${key}.png`));
}

async function prepareWorkspaceResources(work, snapshot, organizationId) {
  for (const key of ['logo', 'icon', 'tv_banner', 'splash']) await copyAsset(snapshot, key, work, organizationId);
  validateAndroidResourceNames(work);
}

function publicBuildError(error) {
  const message = String(error?.message || error || '');
  if (/HTTPS public URL required/i.test(message)) return 'Configure a URL pública HTTPS para gerar o APK comercial.';
  if (/Commercial signing configuration unavailable/i.test(message)) return 'Configure a assinatura comercial oficial para gerar o APK.';
  if (/Existing application signing identity mismatch/i.test(message)) return 'Esta aplicação exige a chave de assinatura original para atualizar instalações existentes.';
  if (/duplicate resources?|duplicate android resource/i.test(message)) return 'Falha ao gerar o APK por conflito em um recurso Android.';
  if (/unexpected signing certificate|signing/i.test(message)) return 'Falha ao assinar o APK com a identidade oficial.';
  if (/metadata mismatch/i.test(message)) return 'Falha ao validar os metadados do APK gerado.';
  if (/apk release not found/i.test(message)) return 'O Gradle terminou sem gerar o APK release.';
  if (/gradle|gradlew|c[oó]digo \d+/i.test(message)) return 'Falha ao compilar o APK. Consulte o log técnico.';
  return 'Falha ao gerar o APK. Consulte o log técnico.';
}

function commercialBuildConfiguration(env = process.env) {
  let url;
  try { url = new URL(env.TECPLAY_PUBLIC_URL); } catch { throw new Error('Commercial build configuration: HTTPS public URL required'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error('Commercial build configuration: HTTPS public URL required');
  const properties = env.TECPLAY_SIGNING_PROPERTIES;
  if (properties) {
    if (!fs.existsSync(properties) || !fs.statSync(properties).isFile()) throw new Error('Commercial signing configuration unavailable');
  } else if (!['TECPLAY_STORE_FILE', 'TECPLAY_STORE_PASSWORD', 'TECPLAY_KEY_ALIAS', 'TECPLAY_KEY_PASSWORD'].every(key => Boolean(env[key]))
    || !fs.existsSync(env.TECPLAY_STORE_FILE)) {
    throw new Error('Commercial signing configuration unavailable');
  }
  return { publicUrl: url.toString().replace(/\/$/, ''), properties };
}

function sanitizedLog(value) {
  return String(value || '').replace(/(password|storepass|keypass)=?[^\s\r\n]*/gi, '$1=<redacted>');
}

function createBuildWorker(db) {
  let busy = false;
  const root = path.resolve(process.env.TECPLAY_ROOT || path.join(__dirname, '..'));
  const core = path.join(root, 'TecPlayer');
  const artifacts = path.join(root, 'artifacts', 'android');

  async function updateProgress(jobId, percent, phase) {
    const value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
    await run(db, 'UPDATE android_build_jobs SET progress_percent=?,progress_phase=? WHERE id=?', [value, phase, jobId]);
  }

  async function fail(job, error, logPath) {
    await run(db, "UPDATE android_build_jobs SET status='FAILED',finished_at=?,error_summary=?,build_log_path=?,progress_phase=? WHERE id=?", [nowIso(), publicBuildError(error), logPath, 'Falha ao gerar a versão', job.id]);
  }

  async function processJob(job) {
    busy = true;
    const work = path.join(artifacts, '.work', job.id);
    const logs = path.join(artifacts, 'logs');
    const logPath = path.join(logs, `${job.id}.log`);
    let log = '';
    fs.mkdirSync(work, { recursive: true });
    fs.mkdirSync(logs, { recursive: true });
    try {
      const configuration = commercialBuildConfiguration();
      const snapshot = JSON.parse(job.snapshot_json || '{}');
      if (!snapshot.application_id || !snapshot.display_name) throw new Error('Invalid build snapshot');
      const expectedFingerprint = signingFingerprint();
      const previous = await get(db, "SELECT snapshot_json FROM android_build_jobs WHERE application_id=? AND status='SUCCESS' ORDER BY created_at DESC LIMIT 1", [snapshot.application_id]);
      if (previous) {
        let previousSnapshot = {};
        try { previousSnapshot = JSON.parse(previous.snapshot_json || '{}'); } catch (_) {}
        if ((previousSnapshot.signing_certificate_sha256 || officialFingerprint) !== expectedFingerprint)
          throw new Error('Existing application signing identity mismatch');
      }
      fs.cpSync(core, work, { recursive: true, filter: source => !['build', '.gradle', '.idea', 'artifacts'].includes(path.basename(source)) });
      await run(db, "UPDATE android_build_jobs SET status='BUILDING',started_at=?,progress_percent=?,progress_phase=? WHERE id=?", [nowIso(), 10, 'Preparando o projeto', job.id]);
      await prepareWorkspaceResources(work, snapshot, job.organization_id);
      await updateProgress(job.id, 22, 'Preparando os recursos da marca');
      const env = {
        ...process.env,
        // Java recebe os argumentos no charset nativo do processo.
        // O locale POSIX do cont�iner corrompe nomes acentuados.
        ...(process.platform === 'linux' ? { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } : {}),
        ANDROID_HOME: process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk')),
        ANDROID_SDK_ROOT: process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME || (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'))
      };
      if (!env.ANDROID_HOME) throw new Error('Android SDK configuration unavailable');
      await updateProgress(job.id, 28, 'Compilando o aplicativo');
      const gradle = gradleInvocation(['--console=plain', 'assembleRelease', `-PwlApplicationId=${snapshot.application_id}`, `-PwlDisplayName=${snapshot.display_name}`, `-PwlVersionName=${snapshot.version_name}`, `-PwlVersionCode=${snapshot.version_code}`, `-PwlPrimaryColor=${snapshot.primary_color || '#66CCFF'}`, `-PwlBackgroundColor=${snapshot.background_color || '#080B10'}`, `-PwlApiBaseUrl=${configuration.publicUrl}`], env);
      // Gradle can spend minutes in assembleRelease. Publish completed task
      // observations while it runs; reserve the final range for verification.
      let taskCount = 0, publishedPercent = 28, progressWrites = Promise.resolve();
      const seenTasks = new Set();
      try { log += await command(gradle.executable, gradle.args, work, env, line => {
        const task = line.match(/^> Task (:[\w:]+)/)?.[1];
        if (!task || seenTasks.has(task)) return;
        seenTasks.add(task);
        taskCount++;
        const percent = gradleTaskProgress(taskCount);
        if (percent <= publishedPercent) return;
        publishedPercent = percent;
        progressWrites = progressWrites.then(() => updateProgress(job.id, percent, 'Compilando o aplicativo · ' + taskCount + ' tarefas processadas')).catch(() => {});
      }); } finally { await progressWrites; }
      await updateProgress(job.id, 72, 'Compilação concluída');
      const apk = path.join(work, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
      if (!fs.existsSync(apk) || fs.statSync(apk).size === 0) throw new Error('APK release not found');
      const buildTools = path.join(env.ANDROID_HOME, 'build-tools', '35.0.0');
      const signer = path.join(buildTools, 'lib', 'apksigner.jar');
      const aapt = path.join(buildTools, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
      await updateProgress(job.id, 80, 'Validando a assinatura');
      const verify = await command(javaExecutable(env, process.platform), ['-jar', signer, 'verify', '--verbose', '--print-certs', apk], work, env);
      log += verify;
      const fingerprint = verify.match(/certificate SHA-256 digest:\s*([0-9a-f:]+)/i)?.[1]?.replace(/:/g, '').toLowerCase();
      if (fingerprint !== expectedFingerprint) throw new Error('Unexpected signing certificate');
      await updateProgress(job.id, 88, 'Validando os metadados');
      let metadata = await command(aapt, ['dump', 'badging', apk], work, env);
      // Algumas vers�es do aapt2 imprimem r�tulos Unicode com bytes inv�lidos.
      // O aapt cl�ssico l� o mesmo manifesto e preserva o r�tulo.
      if (!metadata.includes(`application-label:'${snapshot.display_name}'`)) {
        const legacyAapt = path.join(buildTools, process.platform === 'win32' ? 'aapt.exe' : 'aapt');
        metadata = await command(legacyAapt, ['dump', 'badging', apk], work, env);
      }
      log += metadata;
      if (!metadata.includes(`package: name='${snapshot.application_id}'`) || !metadata.includes(`application-label:'${snapshot.display_name}'`) || !metadata.includes(`versionCode='${snapshot.version_code}'`) || !metadata.includes(`versionName='${snapshot.version_name}'`) || !metadata.includes('leanback-launchable-activity')) throw new Error('APK metadata mismatch');
      // Keep every successful generation downloadable, even when the admin
      // regenerates the same app/version after changing its white-label assets.
      const outputDirectory = path.join(artifacts, safe(snapshot.slug), safe(snapshot.version_name), job.id);
      fs.mkdirSync(outputDirectory, { recursive: true });
      const filename = `${safeArtifactPart(snapshot.display_name, 'Tec-Play')}-v${safeArtifactPart(snapshot.version_name, '1.0.0')}.apk`;
      const output = path.join(outputDirectory, filename);
      if (fs.existsSync(output)) throw new Error('Artifact filename collision');
      fs.copyFileSync(apk, output);
      const hash = await sha(output);
      await updateProgress(job.id, 97, 'Finalizando a versão');
      fs.writeFileSync(logPath, sanitizedLog(log));
      await run(db, "UPDATE white_label_profiles SET application_id_locked_at=COALESCE(application_id_locked_at,?),updated_at=? WHERE id=?", [nowIso(), nowIso(), snapshot.white_label_profile_id]);
      snapshot.signing_certificate_sha256 = expectedFingerprint;
      await run(db, "UPDATE android_build_jobs SET status='SUCCESS',finished_at=?,artifact_path=?,artifact_filename=?,artifact_size=?,artifact_sha256=?,build_log_path=?,progress_percent=?,progress_phase=?,snapshot_json=? WHERE id=?", [nowIso(), output, filename, fs.statSync(output).size, hash, logPath, 100, 'Versão criada', JSON.stringify(snapshot), job.id]);
    } catch (error) {
      log += `\n${error?.stack || error?.message || error}`;
      fs.writeFileSync(logPath, sanitizedLog(log));
      try { await fail(job, error, logPath); } catch (_) { /* preserve the original build state */ }
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
      busy = false;
      setImmediate(pump);
    }
  }

  async function pump() {
    if (busy) return;
    try {
      busy = true;
      const job = await get(db, `UPDATE android_build_jobs SET status='BUILDING',started_at=?,progress_percent=5,progress_phase=?
        WHERE id=(SELECT id FROM android_build_jobs WHERE status='QUEUED' ORDER BY created_at LIMIT 1)
        AND status='QUEUED' RETURNING *`, [nowIso(), 'Preparando o projeto']);
      if (job) processJob(job).catch(() => { busy = false; });
      else busy = false;
    } catch (_) { busy = false; }
  }

  async function start() {
    await run(db, "UPDATE android_build_jobs SET status='FAILED',finished_at=?,error_summary=?,progress_phase=? WHERE status='BUILDING'", [nowIso(), 'Build interrompido por reinício do Studio.', 'Build interrompido']);
    try {
      const workRoot = path.join(artifacts, '.work');
      if (fs.existsSync(workRoot)) {
        for (const entry of fs.readdirSync(workRoot)) {
          fs.rmSync(path.join(workRoot, entry), { recursive: true, force: true });
        }
      }
    } catch (_) { /* ignore cleanup error on boot */ }
    pump();
  }

  function stop() {
    for (const child of activeBuildChildren) {
      try { child.kill('SIGTERM'); } catch (_) {}
    }
  }

  return { start, pump, stop };
}

module.exports = { gradleTaskProgress, createBuildWorker, prepareWorkspaceResources, publicBuildError, safeArtifactPart, validateAndroidResourceNames, commercialBuildConfiguration, gradleInvocation, signingFingerprint, renderDerivedTvBanner };
