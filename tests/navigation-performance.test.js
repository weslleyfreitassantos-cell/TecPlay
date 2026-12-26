const { readAppSource } = require('./support/app-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const app = readAppSource();
const styles = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');

test('Navegação antecipa os dados e limita o cache de leituras', () => {
  assert.match(app, /entry\.expiresAt = Date\.now\(\) \+ 20_000/);
  assert.match(app, /cached\.staleUntil/);
  assert.match(app, /function navigationCacheScope\(\)/);
  assert.match(app, /preloadedRequestCache\.size > 80/);
  assert.match(app, /function warmPrimaryNavigation\(\)/);
  assert.match(app, /if \(method !== 'GET'\) clearPreloadedRequestCache\(\)/);
  assert.match(app, /function warmNavigationData\(button\)/);
  assert.match(app, /addEventListener\('pointerover', \(event\) => \{[\s\S]*?warmNavigationData\(button\)/);
  assert.match(app, /addEventListener\('focusin', \(event\) => \{\s*warmNavigationData/);
  assert.match(app, /request\(admin \? `\/api\/admin\/summary/);
  assert.match(app, /request\(admin \? `\/api\/admin\/analytics/);
});

test('Trocas de área mantêm a tela visível no mesmo escopo e protegem a troca de empresa', () => {
  assert.match(app, /function activeViewDataScope\(\)/);
  assert.match(app, /const sameScope = content\.dataset\.viewDataScope === activeViewDataScope\(\)/);
  assert.match(app, /if \(!content\.firstElementChild \|\| !sameScope\) \{\s*setLoading\(message\)/);
  assert.match(app, /function renderViewWithGenerationGuard\(requestedGeneration, loadingMessage\)[\s\S]*?beginViewTransition\(currentViewLoadingMessage\)/);
  assert.match(styles, /\.view-transition-progress \{/);
});

test('Lista de playlists restaura cards montados e invalida a cópia após alterações', () => {
  assert.match(app, /const playlistListViewSnapshots = new Map\(\)/);
  assert.match(app, /function clearPreloadedRequestCache\(\) \{ preloadedRequestCache\.clear\(\); playlistListViewSnapshots\.clear\(\); \}/);
  assert.match(app, /function rememberPlaylistListView\(\)/);
  assert.match(app, /function restorePlaylistListView\(\)/);
  assert.match(app, /rememberPlaylistListView\(\);\s*const content = document\.getElementById\('content'\)/);
  assert.match(app, /if \(restorePlaylistListView\(\)\) \{ setHeader\(\); renderNav\(\); return Promise\.resolve\(\); \}/);
  assert.match(app, /data-playlist-list-view data-playlist-list-key=/);
  assert.match(app, /content\.replaceChildren\(\.\.\.snapshot\.nodes\.map\(\(node\) => node\.cloneNode\(true\)\)\)/);
});

test('Biblioteca e editor de playlist exibem suas fontes na barra superior', () => {
  assert.match(app, /function contentsSourceTabsMarkup\(\)/);
  assert.match(app, /: state\.view === 'contents' \? `\$\{contentsSourceTabsMarkup\(\)\}\$\{html\}` : html/);
  assert.match(app, /state\.contentSection === 'files' \? await loadMediaLibrary\(\) : state\.contentSection === 'grouping' \? await loadContentGroupings\(\) : await loadProgrammingPlaceholder\(state\.contentSection\)/);
  assert.match(app, /state\.view === 'playlists' && state\.playlistId[\s\S]*?\? `\$\{programmingSourceTabsMarkup\(\)\}\$\{html\}`/);
});
