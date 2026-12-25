const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { prepareWorkspaceResources } = require('../src/android-build-worker');

test('launch artwork uses the organization logo without changing its proportions', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'player-splash-'));
  const previous = process.env.WHITE_LABEL_DATA_DIR;
  try {
    process.env.WHITE_LABEL_DATA_DIR = root;
    const org = path.join(root, 'org');
    const work = path.join(root, 'work');
    const drawable = path.join(work, 'app/src/main/res/drawable');
    fs.mkdirSync(org, { recursive: true });
    fs.mkdirSync(drawable, { recursive: true });
    fs.writeFileSync(path.join(drawable, 'player_splash_logo.xml'), '<vector/>');
    const logo = path.join(org, 'logo.png');
    await sharp({ create: { width: 1600, height: 400, channels: 4, background: '#ffffff' } }).png().toFile(logo);
    await prepareWorkspaceResources(work, { logo_path: logo }, 'org');
    const meta = await sharp(path.join(work, 'app/src/main/res/drawable-nodpi/player_splash_logo.png')).metadata();
    assert.equal(meta.width, 1200);
    assert.equal(meta.height, 300);
    assert.equal(fs.existsSync(path.join(drawable, 'player_splash_logo.xml')), false);
    assert.deepEqual(fs.readFileSync(path.join(drawable, 'logo.png')), fs.readFileSync(logo));
  } finally {
    if (previous === undefined) delete process.env.WHITE_LABEL_DATA_DIR;
    else process.env.WHITE_LABEL_DATA_DIR = previous;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
