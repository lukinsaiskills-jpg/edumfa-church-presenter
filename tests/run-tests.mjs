// Dependency-free checks: node tests/run-tests.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; } else { fail++; console.log('FAIL:', name, extra); } };
const eq = (name, got, want) => ok(name, got === want, `(got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`);

// ---------- Bible data integrity ----------
const versions = {};
for (const id of ['kjv', 'nheb', 'asv', 'bbe', 'ylt']) {
  // Bible data ships as data/<id>.js (script-tag loadable, so file:// works);
  // there must be no duplicate .json copy doubling the download size.
  ok(id + ' has no duplicate .json', !fs.existsSync(path.join(root, 'data', id + '.json')));
  const sandbox = {window: {}};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'data', id + '.js'), 'utf8'), sandbox);
  versions[id] = sandbox.window.CP_BIBLE_DATA[id.toUpperCase()];
  ok(id + '.js sets CP_BIBLE_DATA.' + id.toUpperCase(), Array.isArray(versions[id]));
}
const kjv = versions.kjv, NAMES = kjv.map(b => b[0]);
for (const [id, B] of Object.entries(versions)) {
  eq(id + ' books', B.length, 66);
  eq(id + ' chapters', B.reduce((a, b) => a + b[1].length, 0), 1189);
  eq(id + ' book names match KJV', B.map(b => b[0]).join('|'), NAMES.join('|'));
}
const empties = id => versions[id].reduce((a, b) => a + b[1].flat().filter(t => !t || !String(t).trim()).length, 0);
eq('KJV empty verses', empties('kjv'), 0);
eq('ASV empty verses (known omissions)', empties('asv'), 16);
eq('BBE empty verses (known omissions)', empties('bbe'), 16);
eq('NHEB empty verses (known omissions)', empties('nheb'), 7);
eq('YLT empty verses', empties('ylt'), 0);
const verse = (B, book, ch, v) => B[NAMES.indexOf(book)][1][ch - 1][v - 1];
ok('John 3:16 KJV', /For God so loved the world/.test(verse(kjv, 'John', 3, 16)));
ok('Psalm 1:6 KJV', /the LORD knoweth the way of the righteous/.test(verse(kjv, 'Psalms', 1, 6)));
eq('Psalm 119 verses', kjv[NAMES.indexOf('Psalms')][1][118].length, 176);
eq('Matthew 17:21 empty in ASV', verse(versions.asv, 'Matthew', 17, 21), '');
ok('Matthew 17:21 present in KJV', verse(kjv, 'Matthew', 17, 21).length > 0);

// ---------- parser ----------
const makeParser = require(path.join(root, 'js/parser.js'));
const P = makeParser(NAMES, kjv);
const label = (text, mode) => { const r = P.detect(text, mode, true).refs; return r.length ? P.label(r[r.length - 1]) : null; };
const cases = [
  // ordinal numbered books — the M2 bug
  ['2nd Timothy chapter 3 verse 16', 'spoken', '2 Timothy 3:16'],
  ['2nd Timothy 3:16', 'typed', '2 Timothy 3:16'],
  ['3rd John verse 2', 'spoken', '3 John 2'],
  ['3rd John verse 2', 'typed', '3 John 2'],
  ['1st Corinthians 13:4', 'typed', '1 Corinthians 13:4'],
  ['1st John 1:9', 'typed', '1 John 1:9'],
  ['2nd Kings 2:11', 'typed', '2 Kings 2:11'],
  ['1st Samuel 17:47', 'typed', '1 Samuel 17:47'],
  ['2nd Peter 3:9', 'spoken', '2 Peter 3:9'],
  ['second Timothy 3:16', 'typed', '2 Timothy 3:16'],
  ['third John verse 2', 'spoken', '3 John 2'],
  ['first Corinthians chapter 13 verse 4', 'spoken', '1 Corinthians 13:4'],
  ['2nd Tim 3:16', 'typed', '2 Timothy 3:16'],
  ['3rd Jn 2', 'typed', '3 John 2'],
  ['2Tim 3:16', 'typed', '2 Timothy 3:16'],
  ['2 Timothy 3:16', 'typed', '2 Timothy 3:16'],
  // never silently show the wrong book
  ['3rd Timothy 1:1', 'typed', null],
  ['2nd Genesis 1:1', 'typed', null],
  // ordinary references still work
  ['John 3:16', 'typed', 'John 3:16'],
  ['John chapter three sixteen', 'spoken', 'John 3:16'],
  ['Psalm 1 verse 6', 'spoken', 'Psalm 1:6'],
  ['Rom 8:28', 'typed', 'Romans 8:28'],
  ['Ps 23:1-3', 'typed', 'Psalm 23:1–3'],
  ['Jude 25', 'typed', 'Jude 25'],
  ['Genesis 1:1', 'typed', 'Genesis 1:1'],
  ['Revelation 22:21', 'typed', 'Revelation 22:21'],
  // everyday speech must not fire
  ['mark my words', 'spoken', null],
  ['John said hello to everyone', 'spoken', null],
  ['we had a job to do today', 'spoken', null],
];
for (const [text, mode, want] of cases) eq(`parse ${mode} "${text}"`, label(text, mode), want);

// ---------- service worker ----------
{
  const listeners = {};
  const store = new Map();
  const cache = {
    add: async f => { const k = typeof f === 'string' ? f : new URL(f.url, 'https://example.test').pathname.replace(/^\//,'') + new URL(f.url, 'https://example.test').search; store.set(k, new Response('cached:' + k)); },
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res); },
    match: async req => store.get(typeof req === 'string' ? req : req.url),
  };
  let online = true;
  const sandbox = {
    console, URL, Response, Promise,
    // In a real service worker, relative Request URLs resolve against the
    // worker scope; Node's Request needs an absolute URL, so shim it.
    Request: class extends Request { constructor(input, init) { super(new URL(input, 'https://example.test/').href, init); } },
    location: {origin: 'https://example.test'},
    caches: {
      open: async () => cache,
      keys: async () => [...store.keys()],
      delete: async k => store.delete(k),
      match: async (req, opts) => {
        const key = typeof req === 'string' ? req : new URL(req.url).pathname.replace(/^\//, '');
        if (store.get(key) || store.get(req.url)) return store.get(key) || store.get(req.url);
        if (opts && opts.ignoreSearch) for (const k of store.keys()) if (k.split('?')[0] === key) return store.get(k);
        return undefined;
      },
    },
    fetch: async req => { if (!online) throw new Error('offline'); return new Response('net:' + (typeof req === 'string' ? req : req.url), {status: 200}); },
    self: null,
  };
  sandbox.self = {
    addEventListener: (t, fn) => { listeners[t] = fn; },
    skipWaiting: async () => {}, clients: {claim: async () => {}},
    location: sandbox.location,
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), sandbox);
  const evt = () => { let p; return {waitUntil: x => { p = x; }, done: () => p}; };
  const i = evt(); listeners.install(i); await i.done();
  ok('SW precaches KJV (versioned)', [...store.keys()].some(k => k.startsWith('data/kjv.js?v=')));
  ok('SW does not precache ASV (21MB)', ![...store.keys()].some(k => k.startsWith('data/asv.js')));
  const fire = async (url, mode = 'cors') => {
    let p; const req = {method: 'GET', url, mode};
    listeners.fetch({request: req, respondWith: x => { p = x; }});
    return p;
  };
  // online: version JSON is fetched and runtime-cached
  let res = await fire('https://example.test/data/asv.js');
  eq('SW online ASV status', res.status, 200);
  ok('SW runtime-caches ASV after online use', store.has('https://example.test/data/asv.js'));
  // offline: uncached version must NOT return index.html
  online = false;
  res = await fire('https://example.test/data/bbe.js');
  eq('SW offline uncached version status', res.status, 503);
  ok('SW offline uncached version is not HTML shell', !(await res.text()).includes('cached:index.html'));
  // offline: navigation falls back to shell; cached KJV still served
  res = await fire('https://example.test/', 'navigate');
  eq('SW offline navigation status', res.status, 200);
  res = await fire('https://example.test/data/kjv.js');
  eq('SW offline KJV status', res.status, 200);
}

// ---------- static regression checks ----------
const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
ok('no production window.__cp* hooks', !/__cp/.test(app));
ok('model name centralised in one constant', (app.match(/claude-opus/g) || []).length === 1 && app.includes('CLAUDE_MODEL'));
ok('empty verses labelled honestly', app.includes("'(not in the ' + ver + ')'") && app.includes("'(not in the ' + ver2 + ')'"));
ok('no silent KJV substitution', !app.includes("textIn(ver, r.b, r.ch, v) || textIn('KJV'"));
ok('AI busy reschedules', app.includes('aiPending'));
ok('OBS JSON.parse guarded', /try \{ m = JSON\.parse\(e\.data\); \} catch/.test(app));
ok('search box labelled', html.includes('id="q" aria-label='));
ok('tabs have ARIA wiring', html.includes('role="tab"') && html.includes('aria-selected') && html.includes('role="tabpanel"'));
ok('prev/next labelled', html.includes('id="prev"') && html.includes('aria-label="Previous verse"'));
ok('README has no stale OBS button step', !readme.includes('**Open livestream for OBS**'));
ok('README documents secret storage', /not encrypted/.test(readme));
ok('offline hint is honest', html.includes('saved for offline use after you open it once'));
// file:// (double-clicked index.html) support
ok('app.js is a classic script, not a module', !html.includes('type="module"') && /<script defer src="js\/app\.js\?v=[^"]+"><\/script>/.test(html));
ok('parser.js is a classic deferred script', /<script defer src="js\/parser\.js\?v=[^"]+"><\/script>/.test(html));
ok('Bible data loads via script tag, not fetch', app.includes('loadBibleData') && app.includes("document.createElement('script')") && !/fetch\('data\//.test(app));
ok('no early return when Bible load fails', app.includes('bibleError') && !app.includes("catch (e) { status(navigator.onLine"));
ok('file:// status explains limits', app.includes('Opened from a local file'));
ok('AI explains itself on file://', app.includes('AI features do not work from a double-clicked file'));
const startHere = fs.readFileSync(path.join(root, 'START-HERE.txt'), 'utf8');
ok('START-HERE says unzip first', /[Uu]nzip the whole folder first/.test(startHere) && startHere.includes('index.html'));
ok('START-HERE covers launcher + microphone', startHere.includes('Microphone') && startHere.includes('localhost:8765') && startHere.includes('START-WINDOWS.bat') && startHere.includes('START-MAC.command'));
ok('START-HERE warns settings are per address', /per address/.test(startHere));
// local microphone + output sync update
ok('storage sync fallback present', app.includes('SYNC_STATE_KEY') && app.includes("addEventListener('storage'") && app.includes('sharedForStorage'));
ok('storage sync drops File/Blob objects', app.includes('instanceof Blob') && app.includes("s.media = {file:null"));
ok('storage sync sequence guards BroadcastChannel state', app.includes('function syncAccept') && app.includes('seq:++syncSeq'));
ok('stale stored state ignored on load', app.includes('120000'));
ok('mic on file:// points to launcher', app.includes('Microphone listening does not work from a double-clicked file') && app.includes('START-WINDOWS.bat'));
ok('mic network error is clear', app.includes('could not reach its online service'));
for (const f of ['START-WINDOWS.bat','START-MAC.command','START-LINUX.sh','server.ps1'])
  ok('launcher present: ' + f, fs.existsSync(path.join(root, f)));
const bat = fs.readFileSync(path.join(root, 'START-WINDOWS.bat'), 'utf8');
ok('Windows launcher: python preferred, PS fallback, localhost bind', bat.includes('http.server') && bat.includes('--bind 127.0.0.1') && bat.includes('ExecutionPolicy Bypass') && bat.includes('server.ps1') && bat.includes('8765'));
const ps1 = fs.readFileSync(path.join(root, 'server.ps1'), 'utf8');
ok('PS server: HttpListener localhost only', ps1.includes('HttpListener') && ps1.includes('http://localhost:$Port/') && !ps1.includes('http://+:'));
ok('PS server: MIME types + traversal guard', ps1.includes("'.js'") && ps1.includes('StartsWith($rootFull') && ps1.includes('index.html'));
for (const f of ['START-MAC.command','START-LINUX.sh']) {
  const sh = fs.readFileSync(path.join(root, f), 'utf8');
  ok(f + ': python3 localhost server on 8765', sh.includes('python3 -m http.server') && sh.includes('--bind 127.0.0.1') && sh.includes('8765'));
  ok(f + ' is executable', (fs.statSync(path.join(root, f)).mode & 0o111) !== 0);
}

// ---------- scripture paging / size / position ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  // Exercise the real paging + settings-sanitising functions from app.js.
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext('const SCR_DEFAULT = {size:100, h:"center", v:"middle", x:0, y:0};\n' + grab('cleanScr') + '\n' + grab('versePageOf'), sandbox);
  const mk = (n, page=0) => ({ref:'Romans 2:3–' + (2+n), pageRefs:Array.from({length:Math.ceil(n/2)},(_,i)=>'p'+(i+1)), page,
    parts:Array.from({length:n},(_,i)=>[3+i,'v'+(3+i)]), parts2:Array.from({length:n},(_,i)=>[3+i,'w'+(3+i)])});
  eq('Romans 2:3-6 = 2 pages', sandbox.versePageOf(mk(4)).pages, 2);
  eq('page 1 has 2 verses', sandbox.versePageOf(mk(4)).parts.length, 2);
  eq('page 2 verses', sandbox.versePageOf(mk(4,1)).parts.map(x=>x[0]).join(','), '5,6');
  eq('dual versions page together', sandbox.versePageOf(mk(4,1)).parts2.map(x=>x[0]).join(','), '5,6');
  eq('5 verses = 3 pages', sandbox.versePageOf(mk(5)).pages, 3);
  eq('5 verses last page single', sandbox.versePageOf(mk(5,2)).parts.length, 1);
  eq('single verse = 1 page', sandbox.versePageOf(mk(1)).pages, 1);
  eq('page clamped', sandbox.versePageOf(mk(4,99)).page, 1);
  eq('scr defaults', JSON.stringify(sandbox.cleanScr(null)), JSON.stringify({size:100,h:'center',v:'middle',x:0,y:0}));
  eq('scr size clamped 60-200', sandbox.cleanScr({size:999}).size + '/' + sandbox.cleanScr({size:1}).size, '200/60');
  eq('scr bad position repaired', sandbox.cleanScr({h:'x',v:'y'}).h + sandbox.cleanScr({h:'x',v:'y'}).v, 'centermiddle');
  ok('page refs precomputed in makeVerse', app.includes('pageRefs.push(P.label'));
  ok('auto-advance to next page, backdrop only after final', app.includes("versePage(1, 'Read aloud") && app.includes('reading.page < reading.pages - 1'));
  ok('manual verse page buttons', html.includes('id="vpage-next"') && html.includes('id="vpage-prev"') && html.includes('id="vpage-label"'));
  ok('PageUp/PageDown verse paging', app.includes("e.key === 'PageDown'") && app.includes('versePageOf(S.verse).pages > 1'));
  ok('scripture controls in Settings', html.includes('id="scr-size"') && html.includes('id="scr-h"') && html.includes('id="scr-v"') && html.includes('id="scr-x"') && html.includes('id="scr-y"') && html.includes('id="scr-reset"'));
  ok('scripture size 60-200 slider', html.includes('id="scr-size" min="60" max="200"'));
  ok('scr persisted + synced', app.includes("store.set('scripture', S.scr)") && app.includes('scr:S.scr'));
  ok('livestream excluded from scripture size', app.includes("role === 'stream' ? 1 : scr.size / 100"));
  ok('bigger non-livestream base size', app.includes("this.role === 'stream' ? (strip ? .055 : .085) : .115"));
  ok('wide scr panel CSS', css.includes('.verse.scr-h-center') && css.includes('86cqw') && css.includes('.verse.scr-v-middle') && css.includes('--scr-ox'));
  ok('page indicator element', app.includes('class="vpage"') && css.includes('.verse .vpage'));
}

// ---------- reliable updates + themes ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  // one asset version everywhere: index.html, app.js, sw.js precache
  const vHtml = (html.match(/css\/app\.css\?v=([^"]+)/) || [])[1];
  ok('asset version in index.html', !!vHtml);
  ok('app.js ASSET_V matches index.html', app.includes("const ASSET_V = '" + vHtml + "'"));
  ok('sw.js precache version matches', sw.includes("const V = '?v=" + vHtml + "'"));
  for (const f of ['css/app.css','js/app.js','js/parser.js'])
    ok('index.html cache-busts ' + f, html.includes(f + '?v=' + vHtml));
  for (const f of ['css/app.css','js/app.js','js/parser.js','data/kjv.js'])
    ok('sw precaches versioned ' + f, sw.includes("'" + f + "' + V"));
  ok('Bible data load cache-busted off file://', app.includes("IS_FILE ? '' : '?v=' + ASSET_V"));
  ok('SW cache bumped past v16', /church-presenter-v(1[7-9]|[2-9]\d)/.test(sw));
  ok('SW precache bypasses HTTP cache', sw.includes("cache:'reload'"));
  ok('SW revalidates app files', sw.includes("cache:'no-cache'"));
  ok('SW skipWaiting + clients.claim', sw.includes('skipWaiting') && sw.includes('clients.claim'));
  ok('SW registered updateViaCache none + update check', app.includes("updateViaCache:'none'") && app.includes('reg.update()'));
  ok('update notice, no forced reload', app.includes('updatenotice') && app.includes('Refresh now') && !app.includes('controllerchange\', () => location.reload'));
  ok('build stamp in HTML and JS agree', html.includes('Build 2026-12-25') && app.includes("const BUILD = 'Build 2026-12-25"));
  ok('build stamp elements present', (html.match(/class="build-stamp"/g) || []).length >= 2);
  // update-notice guard logic (real function from app.js)
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const sb = {}; vm.createContext(sb);
  vm.runInContext(grab('updateNoticeDecision'), sb);
  eq('first install: no notice', sb.updateNoticeDecision({hadController:false, shown:false}), 'none');
  eq('update takeover: show notice', sb.updateNoticeDecision({hadController:true, shown:false}), 'show');
  eq('already shown: no repeat (no reload loop)', sb.updateNoticeDecision({hadController:true, shown:true}), 'none');
  // themes: presets, default, persistence, sync, custom colours win
  for (const t of ['default','light','midnight','purple','gold']) {
    ok('theme preset in app.js: ' + t, app.includes(t + ':{name:'));
    ok('theme swatch button: ' + t, html.includes('data-theme-pick="' + t + '"'));
    if (t !== 'default') ok('theme CSS vars: ' + t, css.includes(':root[data-theme="' + t + '"]'));
  }
  ok('theme swatches keyboard accessible (buttons + aria-pressed)', html.includes('aria-pressed') && html.includes('role="group" aria-label="Theme"'));
  ok('theme default is original look', app.includes("cleanTheme(store.get('theme', 'default'))") && app.includes("default:{name:'Original dark', bg:null, accent:null"));
  ok('theme persisted + synced', app.includes("store.set('theme', S.theme)") && app.includes('theme:cleanTheme(S.theme)'));
  ok('theme applied via data-theme', app.includes('document.documentElement.dataset.theme = cleanTheme(S.theme)'));
  ok('custom verse/box/title colours win over theme', app.includes('L.box || th.box') && app.includes("L.accentMode === 'pick' && L.accent") && app.includes('th.verse'));
  ok('theme pairs matching backdrop, changeable in Looks', app.includes('th.bg != null') && html.includes('change the backdrop any time in Looks'));
  ok('light theme stage ink is dark (contrast)', css.includes('--stage-ink:#1d2433') && app.includes("verse:'#1d2433'"));
  // contrast: verse text vs verse box for every theme (WCAG ratio > 7)
  const lum = hex => { const c = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(v => v <= .03928 ? v/12.92 : Math.pow((v+.055)/1.055,2.4)); return .2126*c[0]+.7152*c[1]+.0722*c[2]; };
  const ratio = (a,b) => { const [x,y] = [lum(a),lum(b)].sort((m,n)=>n-m); return (x+.05)/(y+.05); };
  for (const [name, verse, box] of [['default','#ffffff','#0a0a14'],['light','#1d2433','#ffffff'],['midnight','#ffffff','#081226'],['purple','#ffffff','#1c0b33'],['gold','#fff7e0','#241703']])
    ok('verse contrast > 7:1 (' + name + ')', ratio(verse, box) > 7, ratio(verse,box).toFixed(1));
  ok('docs mention theme + hard refresh', readme.includes('Themes (Settings)') && readme.includes('Ctrl+Shift+R') && startHere.includes('"Theme"'));
}

// ---------- backdrop media delete/replace ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  ok('replace picker in HTML, same accept as Add', html.includes('id="bgreplace" accept="image/*,video/*"') && html.includes('id="bgfile" accept="image/*,video/*"'));
  ok('user tiles get replace + delete controls', app.includes('data-bgreplace') && app.includes('data-bgdel') && app.includes('class="thumbtools"'));
  ok('controls labelled with file name', app.includes('aria-label="Replace ${escH(f.name)}"') && app.includes('aria-label="Delete ${escH(f.name)}"'));
  ok('preset tiles have no delete/replace (only userBgs map emits them)', (app.match(/data-bgdel/g) || []).length >= 2 && app.includes("userBgs.map((f, i) => `<div class=\"thumb\">"));
  ok('controls always visible, touch-sized', css.includes('.thumbs .thumbtools') && css.includes('.thumbs .bgt{width:30px;height:30px'));
  ok('delete cleans IndexedDB + list + object URL', app.includes("idb.del('bg:' + f._id)") && app.includes('saveUserBgs()') && app.includes('revokeUrl(f)'));
  ok('delete active confirms + falls back to preset', app.includes('It is on the screens now') && app.includes('setBgPreset(BGS[i0] ? i0 : 0)'));
  ok('replace keeps slot/id, bumps revision', app.includes('userBgs[i] = f') && app.includes('f._id = old._id') && app.includes('f._rev = (old._rev || 0) + 1'));
  ok('replace cancel is a no-op', app.includes('picker cancelled: nothing changes'));
  ok('invalid backdrop files rejected on add + replace', app.includes('isBgFile') && app.includes('was not replaced'));
  ok('user backdrops persisted + restored', app.includes("store.set('userBgs'") && app.includes("store.get('userBgs', [])") && app.includes("idb.put('bg:' + f._id, f)") && app.includes("store.set('bgFile'"));
  ok('media playlist remove persists', app.includes('const removeMedia') && app.includes("idb.del('m:' + f._id)") && app.includes('saveMedia()'));
  ok('build stamp present', html.includes('Build 2026-12-25'));
  ok('docs mention backdrop replace/delete', readme.includes('⇄') && startHere.includes('replace it'));
}

// ---------- Timer only screen removed (user request) ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  ok('Timer only gone from SHOWS', !app.includes("timer:'Timer only") && !app.includes('Timer only (countdown only)'));
  ok('stage view choice unchanged', app.includes("stage:'Stage view (clock, timer, now & next)'"));
  ok('no timer-only layer or role', !app.includes('timeronly') && !app.includes('timerrole') && !css.includes('.timeronly'));
  ok('no Show-timer-on picker', !html.includes('Show timer on') && !html.includes('timer-screens') && !app.includes('data-timer-screen') && !css.includes('.timer-chip'));
  ok('no setOutputShow / picker code', !app.includes('setOutputShow') && !app.includes('drawTimerScreens'));
  ok('saved timer layout migrates to remembered previous show', app.includes("store.get('timerPrev', {})") && app.includes('SHOWS[back] ? back : defaultShowFor(o.id)') && app.includes("store.set('layout3', S.layout)"));
  ok('migration cleans up timerPrev key', app.includes("localStorage.removeItem('cp.timerPrev')"));
  ok('unknown show types fall back safely in render', app.includes('const cleanShow = (v, id) => SHOWS[v] ? v : defaultShowFor(id);') && app.includes('let role = cleanShow('));
  ok('sermon timer itself kept (stage view + top bar)', app.includes("timer:S.timer") && html.includes('id="tb-timer"') && app.includes("st.role === 'stage') drawClock(st)"));
  ok('overtime counts up with + (existing fmt)', app.includes("const fmt = s => (s < 0 ? '+' : '')"));
  ok('build stamp moved on from media-controls (2)', !html.includes('media controls (2)'));
  ok('SW cache bumped, no timer-screen assets', /church-presenter-v(2\d|[3-9]\d)/.test(sw) && !sw.includes('timer-screen') && !html.includes('timer-screen'));
  ok('docs no longer mention Timer only feature', !readme.includes('Timer only') && !readme.includes('Show timer on') && !startHere.includes('Timer only'));
  // migration logic, exercised for real with the functions from app.js
  const sb = {}; vm.createContext(sb);
  vm.runInContext("const SHOWS = {presentation:1, stream:1, overlay:1, center:1, stage:1, off:1}; const DEFAULT_OUTPUTS = [{id:'o1',show:'center'},{id:'o2',show:'stream'},{id:'o3',show:'presentation'}];", sb);
  const i0 = app.indexOf('const defaultShowFor'), i1 = app.indexOf('const cleanShow');
  vm.runInContext(app.slice(i0, app.indexOf('\n', i1)) + ';globalThis.cleanShow = cleanShow;', sb);
  eq('cleanShow keeps valid show', sb.cleanShow('stage', 'o1'), 'stage');
  eq('cleanShow migrates removed timer to default (center wall)', sb.cleanShow('timer', 'o1'), 'center');
  eq('cleanShow migrates removed timer to default (livestream)', sb.cleanShow('timer', 'o2'), 'stream');
  eq('cleanShow migrates unknown show to presentation', sb.cleanShow('bogus', 'o9'), 'presentation');
}


// ---------- presentation bundle: slide grid, song library, shows ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  ok('build stamp moved on from presentation bundle', !html.includes('· presentation bundle') && html.includes('Build 2026-12-25'));
  ok('SW cache + assets versioned (see overlays section)', /church-presenter-v\d+/.test(sw));
  // song lyric splitting, exercised for real
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const sb = {}; vm.createContext(sb);
  const grabConst = name => { const i = app.indexOf('const ' + name); const j = app.indexOf('\n];', i); return app.slice(i, j + 3); };
  vm.runInContext(grabConst('SLIDE_DESIGNS') + '\nconst designOf = id => SLIDE_DESIGNS.find(d => d.id === id) || null;\n' +
    grabConst('BG_SRCS') + '\n' + grab('cleanBgSrc') + '\n' +
    grab('parseSongSlides') + '\n' + grab('cleanPlanData') + '\n' + grab('ensurePlanIds'), sb);
  const song = sb.parseSongSlides('[Verse 1]\nAmazing grace how sweet\nThat saved a wretch\n\n[Chorus]\nPraise Him\nPraise Him\n\nBridge:\nHe leads me\n\nLast line alone', 'Amazing Grace');
  eq('song slides split by labels + blank lines', song.length, 4);
  eq('song labels captured', song.map(x => x.label).join('|'), 'Verse 1|Chorus|Bridge|');
  ok('labels not in lyric lines', song.every(x => x.lines.every(l => !/\[|Chorus|Bridge:/.test(l))));
  eq('song slide title kept', song[1].title, 'Amazing Grace');
  eq('unlabelled song still splits on blank lines', sb.parseSongSlides('one\ntwo\n\nthree', 'X').length, 2);
  eq('empty lyrics = no slides', sb.parseSongSlides('  \n\n ', 'X').length, 0);
  eq('label-only block makes no empty slide', sb.parseSongSlides('[Chorus]\n\n[Verse]\nline', 'X').length, 1);
  // plan validation / migration
  const cleaned = sb.cleanPlanData({name:'Sunday', sections:[{name:'Worship', items:[{type:'song', title:'A', text:'la', songId:'song1'}, {type:'bogus', title:'B', text:'x'}, null, {type:'image', title:'P', imgId:'img1'}]}]});
  eq('cleanPlanData keeps sections', cleaned.sections.length, 1);
  eq('cleanPlanData drops junk items', cleaned.sections[0].items.length, 3);
  eq('cleanPlanData repairs unknown type', cleaned.sections[0].items[1].type, 'text');
  eq('cleanPlanData keeps songId/imgId', cleaned.sections[0].items[0].songId + '/' + cleaned.sections[0].items[2].imgId, 'song1/img1');
  eq('cleanPlanData rejects non-plan', sb.cleanPlanData({hello:1}), null);
  eq('cleanPlanData rejects null', sb.cleanPlanData(null), null);
  const ids = sb.ensurePlanIds({sections:[{name:'A', items:[{title:'x'}, {id:'keep', title:'y'}, {id:'keep', title:'z'}]}]});
  ok('ensurePlanIds fills + dedupes ids', ids.sections[0].items.every(i => i.id) && new Set(ids.sections[0].items.map(i => i.id)).size === 3 && ids.sections[0].items[1].id === 'keep');
  // slide grid
  ok('slide grid in Plan tab', html.includes('id="slidegrid"') && html.includes('Tap a slide to put it on the screens'));
  ok('grid renders every slide grouped by item', app.includes('function drawSlideGrid()') && app.includes('gridgroup') && app.includes('data-grid='));
  ok('grid click shows slide', app.includes("$('slidegrid').onclick") && app.includes('showPlan(si, ii, k)'));
  ok('grid current slide highlighted + aria-current', css.includes('.slide-thumb.cur') && app.includes("b.setAttribute('aria-current', 'true')"));
  ok('thumbnails use backdrop/theme + picture slides', app.includes('thumbBg') && app.includes('data-thumb-img'));
  ok('grid updates when plan changes', app.includes('drawSlideGrid(); drawShows();'));
  // song library
  ok('song library UI in Plan tab', html.includes('id="songlist"') && html.includes('id="song-search"') && html.includes('id="songform"') && html.includes('[Chorus]'));
  ok('songs persisted', app.includes("localStorage.setItem('cp.songs'") && app.includes("store.get('songs', [])"));
  ok('song search by title/lyric', app.includes('s.text.toLowerCase().includes(q)'));
  ok('add song to show (first custom section)', app.includes('data-song-add') && app.includes('const sec = plan.sections[0];') && app.includes('songId:s.id'));
  ok('song edit/duplicate/delete', app.includes('data-song-edit') && app.includes('data-song-dup') && app.includes('data-song-del') && app.includes("confirm('Delete “' + s.title + '” from the song library?"));
  ok('library edit updates song in show', app.includes('it.songId === s.id'));
  ok('no bundled copyrighted lyrics / no online lyric fetch', !/fetch\([^)]*lyric/i.test(app) && html.includes('No songs saved yet') === false && app.includes('No songs saved yet'));
  ok('stage view shows song section label', app.includes("sl.label ? ' · ' + escH(sl.label) : ''"));
  // drag-and-drop + fallback
  ok('plan items draggable', app.includes('data-item="${si},${ii}" draggable="true"') && app.includes("addEventListener('dragstart'") && app.includes("addEventListener('drop'"));
  ok('sections draggable', app.includes('data-sec-head="${si}" draggable="true"') && app.includes('function moveSection'));
  ok('up/down fallback for items and sections', app.includes('data-up=') && app.includes('data-down=') && app.includes('data-sec-up=') && app.includes('function moveItemStep'));
  ok('reorder preserves current slide + persists', app.includes('afterReorder(curItem') && app.includes('savePlan(); drawPlan(); changed();'));
  // named shows + export/import
  ok('shows UI in Plan tab', html.includes('id="showlist"') && html.includes('id="show-save"') && html.includes('id="show-new"') && html.includes('id="show-export"') && html.includes('id="show-import"'));
  ok('shows persisted + current tracked', app.includes("store.set('shows', shows)") && app.includes("store.get('currentShowId', '')") && app.includes('planDirty'));
  ok('load/duplicate/rename/delete shows', app.includes('data-show-load') && app.includes('data-show-dup') && app.includes('data-show-rename') && app.includes('data-show-del'));
  ok('unsaved-changes confirm before load/new/import', app.includes('function confirmDiscard') || app.includes('const confirmDiscard'));
  ok('show export/import JSON validated', app.includes("kind:'church-presenter-show'") && app.includes('cleanPlanData(data && data.plan ? data.plan : data)'));
  ok('existing plan data migrated, not discarded; fresh start blank', app.includes("cleanPlanData(store.get('plan', null)) || {sections:[]}"));
  ok('docs mention presentation bundle', readme.includes('Slide grid') && readme.includes('Song library') && startHere.includes('Song library'));
}

// ---------- overlays + announcement templates ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  ok('build stamp moved on from overlays + templates', !html.includes('· overlays + templates') && html.includes('Build 2026-12-25'));
  ok('SW cache + assets versioned (see interface fixes section)', /church-presenter-v\d+/.test(sw));
  // pure helpers exercised for real
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const grabConst = name => { const i = app.indexOf('const ' + name); const j = app.indexOf('\n];', i); return app.slice(i, j + 3); };
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  const sb = {}; vm.createContext(sb);
  const ovlDefault = app.slice(app.indexOf('const OVL_DEFAULT'), app.indexOf('};', app.indexOf('const OVL_DEFAULT')) + 2);
  const annTplFn = app.slice(app.indexOf('const annTemplate'), app.indexOf('function cleanAnn'));
  vm.runInContext(ovlDefault + '\n' + grab('cleanOverlays') + '\n' + grab('overlayApplies') + '\n' + grabConst('SLIDE_DESIGNS') +
    '\nconst designOf = id => SLIDE_DESIGNS.find(d => d.id === id) || null;\n' + grab('cleanDesign') + '\n' + grab('guessDesign') +
    '\n' + grabConst('BG_SRCS') + '\n' + grab('cleanBgSrc') +
    '\n' + grabConst('ANN_TEMPLATES') + '\n' + annTplFn + grab('cleanAnn') +
    '\nglobalThis.cleanOverlays=cleanOverlays;globalThis.overlayApplies=overlayApplies;globalThis.ANN_TEMPLATES=ANN_TEMPLATES;globalThis.cleanAnn=cleanAnn;globalThis.SLIDE_DESIGNS=SLIDE_DESIGNS;globalThis.cleanDesign=cleanDesign;globalThis.guessDesign=guessDesign;', sb);
  const dflt = sb.cleanOverlays(null);
  ok('overlays all off by default', !dflt.vignette.on && !dflt.clock.on && !dflt.scrimBottom.on && !dflt.scrimTop.on && !dflt.glow.on);
  eq('overlay screens default presentation+center', JSON.stringify(dflt.screens), JSON.stringify({presentation:true,center:true,stream:false,stage:false}));
  eq('overlay intensity clamped', sb.cleanOverlays({vignette:{on:true,intensity:999}}).vignette.intensity, 100);
  eq('overlay clock pos repaired', sb.cleanOverlays({clock:{pos:'middle'}}).clock.pos, 'top-right');
  eq('overlay clock size clamped', sb.cleanOverlays({clock:{size:999}}).clock.size, 200);
  ok('overlays apply to presentation/center by default', sb.overlayApplies(null,'presentation',false) && sb.overlayApplies(null,'center',false));
  ok('overlays off livestream/stage by default', !sb.overlayApplies(null,'stream',false) && !sb.overlayApplies(null,'stage',false));
  ok('overlays never on see-through output', !sb.overlayApplies({screens:{stream:true}},'stream',true));
  ok('overlays never on black output', !sb.overlayApplies(null,'off',false));
  ok('livestream opt-in works', sb.overlayApplies({screens:{stream:true}},'stream',false));
  // UI + wiring
  for (const id of ['ov-vignette','ov-vignette-i','ov-clock','ov-clock-date','ov-clock-pos','ov-clock-size','ov-scrimb','ov-scrimb-i','ov-scrimt','ov-scrimt-i','ov-glow','ov-glow-i'])
    ok('overlay control in Looks: ' + id, html.includes('id="' + id + '"'));
  ok('overlay screen picker', html.includes('data-ovscreen="presentation"') && html.includes('data-ovscreen="center"') && html.includes('data-ovscreen="stream"') && html.includes('data-ovscreen="stage"'));
  ok('overlay hint: lower-thirds excluded', html.includes('never appear on the see-through lower-thirds output'));
  ok('overlays persisted + synced', app.includes("store.set('overlays', S.overlays)") && app.includes('overlays:cleanOverlays(S.overlays)'));
  ok('overlay layer below verse text, pointer-events none', css.includes('.ovl{position:absolute;inset:0;z-index:2;pointer-events:none') && css.includes('.ovl>div{z-index:2}') && app.indexOf('class="ovl"') < app.indexOf('class="verse"'));
  ok('blackout above overlays, off hides overlays', css.includes('.blackout{position:absolute;z-index:7') && css.includes('.stage.off .ovl{display:none}'));
  ok('clock overlay positions + date', css.includes('.ovl-clock.pos-top-right') && css.includes('.ovl-clock.pos-bottom-left') && app.includes('drawOverlayClock') && app.includes("role !== 'stage'"));
  ok('vignette/scrims/glow CSS', css.includes('.ovl-vignette') && css.includes('.ovl-scrim-bottom') && css.includes('.ovl-scrim-top') && css.includes('.ovl-glow'));
  // templates
  const ids = sb.ANN_TEMPLATES.map(t => t.id);
  eq('template set', ids.join(','), 'classic,welcome,offering,prayer,biblestudy,youth,thanksgiving,event,firsttime,nextsteps,today,ministering,events,needprayer,giving,saidyes,birthday');
  ok('every template has design + starting words', sb.ANN_TEMPLATES.every(t => t.name && t.kick && /^#[0-9a-f]{6}$/i.test(t.accent) && (t.id === 'classic' || (t.title && t.details.length))));
  eq('cleanAnn keeps known template', sb.cleanAnn({title:'Hi', tpl:'welcome'}).tpl, 'welcome');
  ok('cleanAnn drops classic/unknown template id', !('tpl' in sb.cleanAnn({title:'Hi', tpl:'classic'})) && !('tpl' in sb.cleanAnn({title:'Hi', tpl:'bogus'})) && !('tpl' in sb.cleanAnn({title:'Hi'})));
  eq('old announcement without design gets a full-screen default', sb.cleanAnn({title:'Welcome to church'}).design, 'blue');
  eq('template brings its design', sb.cleanAnn({title:'Offering time', tpl:'offering'}).design, 'gold');
  eq('explicit classic design kept (old panel)', sb.cleanAnn({title:'Hi', design:'classic'}).design, 'classic');
  eq('bogus design repaired', sb.cleanAnn({title:'Hi', design:'bogus'}).design, 'blue');
  eq('cleanAnn keeps background picture id', sb.cleanAnn({title:'Hi', imgId:'annbg:abc'}).imgId, 'annbg:abc');
  eq('cleanAnn keeps custom template', sb.cleanAnn({title:'Hi', tpl:'custom-1'}, [{id:'custom-1', custom:true}]).tpl, 'custom-1');
  ok('template picker in Notices', html.includes('id="anntpl"') && html.includes('Announcement templates') && html.includes('id="a-savetpl"'));
  ok('template click fills form + design', app.includes('data-anntpl') && app.includes('fill({title:t.title') && app.includes('drawAnnTpl()'));
  ok('saved announcements remember design', app.includes('const form = () => cleanAnn(') && app.includes('annTpl = a.tpl'));
  ok('custom templates persisted + deletable', app.includes("localStorage.setItem('cp.annTemplates'") && app.includes('data-anntpl-del'));
  ok('template design renders on outputs', app.includes("' tpl tpl-' + atpl.id") && app.includes("setProperty('--ann-acc'") && css.includes('.ann.design .adeco') && css.includes('.ann.design .akick'));
  ok('template kicker replaces Announcement label', app.includes('this.akick.textContent = cleanKicker(atpl ? atpl.kick'));
  ok('livestream lower-third design variant', css.includes('.ann.lower[class*="design-"]'));
  ok('plan announcements carry template', app.includes('tpl:it.tpl') && app.includes('out.tpl = it.tpl'));
  ok('slide grid thumbnail design look', app.includes('design-thumb') && css.includes('.slide-thumb.design-thumb'));
  ok('AI announcement keeps selected design', app.includes('cleanAnn({...aiDraft, tpl:annTpl, design:annDesign'));
  // template accent contrast vs dark + light announcement panels
  const lum = hex => { const c = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(v => v <= .03928 ? v/12.92 : Math.pow((v+.055)/1.055,2.4)); return .2126*c[0]+.7152*c[1]+.0722*c[2]; };
  const ratio = (a,b) => { const [x,y] = [lum(a),lum(b)].sort((m,n)=>n-m); return (x+.05)/(y+.05); };
  for (const t of sb.ANN_TEMPLATES)
    ok('template accent readable on dark panel: ' + t.id, ratio(t.accent, '#0a0a14') > 3.5, ratio(t.accent,'#0a0a14').toFixed(1));
  ok('docs mention overlays + templates', readme.includes('Overlays (Looks)') && readme.includes('Announcement templates (Notices)') && startHere.includes('announcement designs'));
}

// ---------- interface fixes (visual review, all 24 findings) ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  ok('build stamp moved on from interface fixes', !html.includes('· interface fixes') && html.includes('Build 2026-12-25 · Daystar'));
  ok('SW cache + assets versioned (see timer overlay section)', /church-presenter-v\d+/.test(sw));
  // 1. bottom shade anchors to the bottom with a soft gradient
  ok('bottom shade anchored bottom, soft gradient', css.includes('.ovl>.ovl-scrim-bottom{top:auto;bottom:0') && css.includes('linear-gradient(to top,rgba(0,0,0,.85) 0%,rgba(0,0,0,.45) 45%,transparent 100%)'));
  ok('top shade anchored top, soft gradient', css.includes('.ovl>.ovl-scrim-top{bottom:auto;top:0'));
  // 2. slide panel for readable lyrics on light/photo backdrops
  ok('slide text sits on a panel', app.includes('<div class="spanel"><img class="slogo"') && app.includes('<div class="skick"></div><div class="stitle">') && css.includes('.slide .spanel{') && css.includes('background:var(--boxbg'));
  ok('picture + lower-third slides keep transparent panel', css.includes('.slide.has-img .spanel,.slide.lower .spanel{background:transparent') && app.includes("slImg ? ' has-img' : ''"));
  // 3. outputs two-line rows
  ok('outputs rows are two lines', app.includes('class="oline1"') && app.includes('class="oline2"') && css.includes('.oline2{display:grid'));
  ok('output selects labelled Shows/Display/Text size', app.includes('>Shows<select data-lay=') && app.includes('>Display<select data-disp') && app.includes('>Text size<select data-ts'));
  // 4. list meta cannot overlap titles
  ok('list titles shrink with ellipsis, meta reserved', css.includes('.list button>span{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis') && css.includes('.list button>small{flex:none}'));
  // 5. hidden always wins
  ok('[hidden] guard', css.includes('[hidden]{display:none!important}'));
  // 6. clock pill above text
  ok('clock overlay pill above verse panel', css.includes('.ovl .ovl-clock{z-index:5;') && css.includes('background:rgba(8,8,16,.55)'));
  // 7. plan items
  ok('plan item rows full width, title shrinks, type chip', css.includes('.plan .item>button[data-go]{flex:1 1 auto;min-width:0') && css.includes('.plan .item small.typechip') && app.includes('class="typechip"'));
  ok('empty section placeholder', app.includes('No items yet — tap + Add'));
  // 8. slide grid thumbnails
  ok('thumbnails drop repeated title, clamp lines with fade', !app.includes('thumb-title') && css.includes('-webkit-line-clamp:3') && css.includes('mask-image:linear-gradient'));
  // 9. header + ticker/alert toggle
  ok('accent/mode moved to Transcript column', html.indexOf('id="lang"') > html.indexOf('Transcript') && html.indexOf('id="mode"') > html.indexOf('Transcript') && html.includes('class="grid2 listenopts"'));
  ok('Start listening stays in header', html.indexOf('id="listen"') < html.indexOf('class="msgbar"'));
  ok('ticker/alert one-row toggle', html.includes('data-msgmode="ticker"') && html.includes('data-msgmode="alert"') && app.includes('function setMsgMode'));
  // 10. tab switch scrolls to top
  ok('tab switch scrolls pane to top', app.includes("panes.scrollTop = 0"));
  // 11. collapsible Shows/Songs, export/import in Shows header
  ok('collapsible Shows + Songs', html.includes('id="shows-toggle"') && html.includes('id="songs-toggle"') && app.includes('function setShowsOpen') && app.includes('function setSongsOpen'));
  ok('Shows collapses when a show loads', app.includes('setShowsOpen(false);'));
  ok('export/import in Shows header', html.indexOf('id="show-export"') < html.indexOf('id="shows-body"') && html.indexOf('id="show-import"') < html.indexOf('id="shows-body"'));
  // 12. shows/songs rows
  ok('shows/songs fixed-height rows, 40px icon buttons', css.includes('height:52px') && css.includes('.showlist .mini,.songlist .mini{width:40px;height:40px'));
  // 13. overlay controls state
  ok('overlay sliders disabled when off + value labels', app.includes("$(slider).disabled = !l.on") && html.includes('id="ov-vignette-v"') && html.includes('Clock size <span class="ovlval" id="ov-clock-size-v">'));
  ok('overlay rows grouped/bordered', css.includes('.ovlrow{display:block;border:1px solid var(--line)'));
  // 14. centre column
  ok('short preview tab labels, full names kept', app.includes('function shortOutName') && app.includes("return 'Center'") && app.includes("return 'Stream'"));
  ok('verse controls can pin to centre bottom', html.includes('class="ctlwrap"') && css.includes('.ctlwrap{position:sticky;bottom:0'));
  // 15. naming consistency
  ok('one name per screen: Center wall', !html.includes('Backdrop screen') && !app.includes('Backdrop screen') && html.includes('data-mt="center" checked> Center wall') && app.includes("center:'Center wall (backdrop + verse)'"));
  ok('Save show wording consistent', !app.includes('Save as show') && html.includes('id="show-save" class="go">Save show</button>'));
  ok('short Bible version labels', app.includes('title="${escH(v)}">${k}</option>') && app.includes('No 2nd version'));
  // 16. camera error plain + labelled picker
  ok('camera error plain words, auto-hides', app.includes('No camera found, or camera access was blocked') && !app.includes("Could not open the camera (' + (e.name"));
  ok('camera picker labelled', html.includes('id="camsel-wrap"') && html.includes('>Camera <select id="camsel"'));
  // 17. light theme transcript + dark stage
  ok('transcript follows theme', css.includes('#transcript{background:var(--field);color:var(--ink)}'));
  ok('stage view stays dark', css.includes('.stageview{background:#0b0b0f;color:#fff}'));
  // 18. Bible pane now showing + recent
  ok('Bible pane now-showing + recent verses', html.includes('id="nowshowing"') && html.includes('id="recent"') && app.includes('Now showing <b>') && app.includes('data-recent='));
  // 19. announcement primary action
  ok('Show announcement is primary, secondary grouped', html.includes('id="a-show" class="primary"') && html.includes('ann-actions-sub'));
  // 20. media transport + placeholder
  ok('media Play/Stop disabled until media, dashed placeholder', app.includes("$('mplay').disabled = !S.media.file && !playlist.length") && app.includes("$('mstop').disabled = !S.media.file") && html.includes('id="mempty"') && css.includes('.mempty{border:1px dashed'));
  // 21. settings look controls
  ok('short settings option labels', !html.includes('(book style)') && !html.includes('(easy to read)') && !html.includes('Match the backdrop'));
  ok('swatch-sized colour inputs', css.includes('input[type=color]{width:72px'));
  ok('sample verse in look preview only', app.includes('sample:true') && app.includes('John 3:16') && app.includes("this.verseKey !== 'sample'"));
  // 22. stage timer clean label until started
  ok('stage timer clean label until started', app.includes("started ? fmt(left) : 'Timer not started'") && app.includes('started:true') && app.includes('started:false'));
  // 23. placeholder + pressed states
  ok('show name placeholder fits', html.includes('placeholder="Show name, e.g. Sunday morning"'));
  ok('Black/Logo/Freeze/Following pressed states', app.includes("setAttribute('aria-pressed', String(!!on))") && html.includes('id="tb-black" aria-pressed="false"') && css.includes('.grp button[aria-pressed="true"]'));
  // 24. cleanPoints, exercised for real
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const sb = {}; vm.createContext(sb);
  vm.runInContext(grab('cleanPoints') + ';globalThis.cleanPoints=cleanPoints;', sb);
  eq('cleanPoints drops malformed string items', JSON.stringify(sb.cleanPoints({topic:'T', items:['a','b']})), JSON.stringify({topic:'T', items:[]}));
  eq('cleanPoints keeps valid, sorts, dedupes', JSON.stringify(sb.cleanPoints({topic:'T', items:[{n:2,text:'two'},{n:1,text:'one'},{n:2,text:'TWO'},{n:99,text:'x'},{n:3,text:'  '},{text:'no n'}]}).items), JSON.stringify([{n:1,text:'one'},{n:2,text:'TWO'}]));
  eq('cleanPoints repairs junk', JSON.stringify(sb.cleanPoints(null)), JSON.stringify({topic:'', items:[]}));
  ok('points validated on load', app.includes("let PT = cleanPoints(store.get('points'"));
  // tap targets
  ok('section arrows + preview tabs at least 36px', css.includes('.plan .sec>div:first-child .secbtns button{min-height:36px;width:36px') && css.includes('.seg button{min-height:36px}'));
  ok('docs mention interface fixes', readme.includes('Interface fixes') && startHere.includes('Interface fixes'));
}


// ---------- timer overlay (countdown pill over the backdrop) ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  ok('build stamp moved on from timer overlay', !html.includes('· timer overlay</span>') && html.includes('Build 2026-12-25 · Daystar'));
  ok('SW cache + assets versioned (see slide designs section)', /church-presenter-v\d+/.test(sw));
  // pure helpers exercised for real
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const sb = {}; vm.createContext(sb);
  const ovlDefault = app.slice(app.indexOf('const OVL_DEFAULT'), app.indexOf('};', app.indexOf('const OVL_DEFAULT')) + 2);
  vm.runInContext(ovlDefault + '\n' + grab('cleanOverlays') + '\n' + grab('cleanTimer') + '\n' + grab('timerOverlayApplies') +
    '\nglobalThis.cleanOverlays=cleanOverlays;globalThis.cleanTimer=cleanTimer;globalThis.timerOverlayApplies=timerOverlayApplies;', sb);
  const dflt = sb.cleanOverlays(null);
  ok('timer overlay on by default, both backdrop displays', dflt.timer.on && dflt.timer.screens.presentation && dflt.timer.screens.center);
  eq('timer overlay default corner', dflt.timer.pos, 'top-right');
  eq('timer overlay default size', dflt.timer.size, 100);
  ok('finishing touches still off by default', !dflt.vignette.on && !dflt.clock.on && !dflt.scrimBottom.on && !dflt.scrimTop.on && !dflt.glow.on);
  // saved settings from older builds (no timer key) gain the defaults
  const old = sb.cleanOverlays({vignette:{on:true,intensity:55}, screens:{presentation:true,center:true,stream:false,stage:false}});
  ok('old saved overlays gain timer defaults', old.timer.on && old.timer.screens.presentation && old.timer.screens.center && old.vignette.on);
  ok('timer overlay explicit off respected', !sb.cleanOverlays({timer:{on:false}}).timer.on);
  eq('timer overlay pos repaired', sb.cleanOverlays({timer:{pos:'middle'}}).timer.pos, 'top-right');
  eq('timer overlay size clamped', sb.cleanOverlays({timer:{size:999}}).timer.size, 200);
  eq('timer overlay size floor', sb.cleanOverlays({timer:{size:1}}).timer.size, 60);
  ok('timer overlay one screen off respected', !sb.cleanOverlays({timer:{screens:{center:false}}}).timer.screens.center &&
     sb.cleanOverlays({timer:{screens:{center:false}}}).timer.screens.presentation);
  ok('malformed timer overlay settings repaired', sb.cleanOverlays({timer:'yes'}).timer.on && sb.cleanOverlays({timer:{screens:'all'}}).timer.screens.center);
  // cleanTimer repairs junk so nothing renders as NaN / stuck
  eq('cleanTimer repairs junk', JSON.stringify(sb.cleanTimer('soon')), JSON.stringify({end:0,left:0,running:false,started:false}));
  ok('cleanTimer running without end is not running', !sb.cleanTimer({running:true,end:0,left:600}).running);
  ok('cleanTimer keeps a real running timer', sb.cleanTimer({running:true,end:Date.now()+60000,left:60,started:true}).running);
  // where the countdown may appear
  const running = {end:Date.now() + 29 * 60000, left:29 * 60, running:true, started:true};
  ok('countdown on presentation + center while running',
     sb.timerOverlayApplies(null,'presentation',false,running) && sb.timerOverlayApplies(null,'center',false,running));
  ok('countdown never on livestream/stage/black', !sb.timerOverlayApplies(null,'stream',false,running) &&
     !sb.timerOverlayApplies(null,'stage',false,running) && !sb.timerOverlayApplies(null,'off',false,running));
  ok('countdown never on see-through lower thirds', !sb.timerOverlayApplies(null,'presentation',true,running));
  ok('countdown hidden when paused', !sb.timerOverlayApplies(null,'center',false,{end:0,left:900,running:false,started:true}));
  ok('countdown hidden before start / after reset', !sb.timerOverlayApplies(null,'center',false,{end:0,left:1800,running:false,started:false}));
  ok('countdown hidden when toggle off', !sb.timerOverlayApplies({timer:{on:false}},'center',false,running));
  ok('countdown hidden on unchecked display', !sb.timerOverlayApplies({timer:{screens:{presentation:false}}},'presentation',false,running) &&
     sb.timerOverlayApplies({timer:{screens:{presentation:false}}},'center',false,running));
  ok('countdown hidden for malformed timer', !sb.timerOverlayApplies(null,'center',false,{running:true,end:'soon'}));
  ok('general overlay screens do not gate the countdown',
     sb.timerOverlayApplies({screens:{presentation:false,center:false}},'center',false,running));
  // UI + wiring
  for (const id of ['ov-timer','ov-timer-pos','ov-timer-size','ov-timer-size-v'])
    ok('timer overlay control in Looks: ' + id, html.includes('id="' + id + '"'));
  ok('timer overlay toggle + displays on by default in HTML',
     html.includes('id="ov-timer" checked') && html.includes('data-tovscreen="presentation" checked') && html.includes('data-tovscreen="center" checked'));
  ok('timer overlay hint: countdown by itself, pause hides',
     html.includes('no clock time, no “On screen” text') && html.includes('Pausing or resetting the timer hides it'));
  ok('timer overlay controls wired + persisted with overlays',
     app.includes("setOverlays({timer:{on:e.target.checked}})") && app.includes("setOverlays({timer:{pos:e.target.value}})") &&
     app.includes("setOverlays({timer:{size:+e.target.value}})") && app.includes('data-tovscreen') &&
     app.includes("store.set('overlays', S.overlays)"));
  ok('timer overlay synced to outputs', app.includes('overlays:cleanOverlays(S.overlays)') && app.includes('timer:S.timer'));
  ok('synced timer + overlays validated on output windows',
     app.includes('S.timer = cleanTimer(S.timer); S.overlays = cleanOverlays(S.overlays);'));
  ok('countdown pill element in stage template, no clock/on-screen text in it',
     app.includes('<div class="ovl-timer"></div>') && app.includes("ovlTimer:q('.ovl-timer')"));
  ok('countdown ticks + overtime colour like stage view',
     app.includes('function drawTimerOverlay') && app.includes("st.ovlTimer.classList.toggle('over', left < 0)") &&
     app.includes('for (const st of timerViews) drawTimerOverlay(st)') && css.includes('.ovl .ovl-timer.over{color:#ff4d5e}'));
  ok('countdown pill styling: dark pill, teal, corners, below blackout',
     css.includes('.ovl .ovl-timer{inset:auto;display:none;z-index:6') && css.includes('color:#2ee6c5') &&
     css.includes('.ovl .ovl-timer.show{display:block}') && css.includes('.ovl-timer.pos-top-right') &&
     css.includes('.ovl-timer.pos-bottom-left') && css.includes('.blackout{position:absolute;z-index:7'));
  ok('stage view unchanged (clock + timer + now/next)',
     app.includes("stage:'Stage view (clock, timer, now & next)'") && app.includes('class="stageview"') &&
     app.includes("started ? fmt(left) : 'Timer not started'"));
  ok('docs mention timer overlay', readme.includes('Timer overlay (Looks)') && startHere.includes('Timer overlay') &&
     changes.includes('Update — timer overlay (Build 2026-12-23 · timer overlay)'));
}

// ---------- slide designs (full-screen flyer-style slides) ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  ok('build stamp moved on from screen sync fix', !html.includes('· screen sync fix</span>') &&
     html.includes('Build 2026-12-25 · Daystar'));
  ok('SW v35 + daystar assets', sw.includes('church-presenter-v35') &&
     sw.includes('?v=20261225-daystar') && html.includes('css/app.css?v=20261225-daystar') &&
     html.includes('js/app.js?v=20261225-daystar'));
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const grabConst = name => { const i = app.indexOf('const ' + name); const j = app.indexOf('\n];', i); return app.slice(i, j + 3); };
  const sb = {escH: x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;')}; vm.createContext(sb);
  const annTplFn = app.slice(app.indexOf('const annTemplate'), app.indexOf('function cleanAnn'));
  vm.runInContext(grabConst('SLIDE_DESIGNS') +
    '\nconst designOf = id => SLIDE_DESIGNS.find(d => d.id === id) || null;\n' +
    grab('cleanDesign') + '\n' + grab('guessDesign') + '\n' + grabConst('BG_SRCS') + '\n' + grab('cleanBgSrc') + '\n' + grab('accentTitle') + '\n' +
    grabConst('ANN_TEMPLATES') + '\n' + annTplFn + grab('cleanAnn') + '\n' + grab('cleanPlanData') +
    '\nglobalThis.SLIDE_DESIGNS=SLIDE_DESIGNS;globalThis.cleanDesign=cleanDesign;globalThis.guessDesign=guessDesign;' +
    'globalThis.accentTitle=accentTitle;globalThis.ANN_TEMPLATES=ANN_TEMPLATES;globalThis.cleanAnn=cleanAnn;globalThis.cleanPlanData=cleanPlanData;', sb);
  const ids = sb.SLIDE_DESIGNS.map(d => d.id);
  eq('designs incl blue & white family + classic', ids.join(','), 'blue,fire,gold,midnight,teal,purple,bw,bwlight,speaker,sermon,classic');
  ok('every design has name, accents and artwork', sb.SLIDE_DESIGNS.every(d =>
    d.name && /^#[0-9a-f]{6}$/i.test(d.accent) && /^#[0-9a-f]{6}$/i.test(d.accent2) && /gradient/.test(d.bg)));
  ok('design names are plain language', ['Blue worship','Fire & glory','Royal gold','Midnight','Fresh teal','Celebration purple','Classic panel']
    .every(n => sb.SLIDE_DESIGNS.some(d => d.name === n)));
  // template -> design mapping
  const map = Object.fromEntries(sb.ANN_TEMPLATES.map(t => [t.id, t.design]));
  eq('template design mapping', JSON.stringify(map), JSON.stringify({
    classic:'classic', welcome:'bw', offering:'gold', prayer:'purple', biblestudy:'bw',
    youth:'teal', thanksgiving:'fire', event:'purple', firsttime:'bwlight', nextsteps:'bwlight',
    today:'sermon', ministering:'speaker', events:'bw', needprayer:'bw', giving:'bw',
    saidyes:'bwlight', birthday:'purple'}));
  // defaults for old data
  eq('guessDesign welcome', sb.guessDesign('Welcome to our service'), 'blue');
  eq('guessDesign offering', sb.guessDesign('Offering time'), 'gold');
  eq('guessDesign prayer', sb.guessDesign('Prayer meeting'), 'purple');
  eq('guessDesign youth', sb.guessDesign('Youth service'), 'teal');
  eq('guessDesign revival', sb.guessDesign('Revival night'), 'fire');
  eq('cleanDesign keeps classic', sb.cleanDesign('classic'), 'classic');
  eq('cleanDesign repairs junk to blue', sb.cleanDesign('neon'), 'blue');
  eq('cleanDesign fallback respected', sb.cleanDesign(null, 'gold'), 'gold');
  // accent headline treatment, escaped
  eq('accentTitle picks out last word', sb.accentTitle('Welcome to our service'),
     'Welcome to our <span class="accword">service</span>');
  eq('accentTitle single word plain', sb.accentTitle('Welcome'), 'Welcome');
  ok('accentTitle escapes HTML', !sb.accentTitle('<b>Hi</b> there').includes('<b>'));
  // plan items keep design + picture; junk design dropped
  const plan = sb.cleanPlanData({sections:[{name:'Opening', items:[
    {type:'text', title:'Welcome', text:'hi', design:'fire', imgId:'img1'},
    {type:'ann', title:'Offering', text:'x', design:'bogus'},
    {type:'song', title:'S', text:'la'}]}]});
  eq('plan text item keeps design + picture', plan.sections[0].items[0].design + '/' + plan.sections[0].items[0].imgId, 'fire/img1');
  ok('plan junk design dropped (default applies at render)', !('design' in plan.sections[0].items[1]));
  // rendering wiring
  ok('announcement full-screen design class, stream excluded',
     app.includes("const aFull = !!(adesign && adesign.id !== 'classic' && role !== 'stream')") &&
     app.includes("(aFull ? ' design' : '')"));
  ok('announcement shows on center wall too', app.includes("this.A.classList.toggle('show', role !== 'stage'"));
  ok('plan text slide design class, stream excluded',
     app.includes("const sFull = !!(sdesign && sdesign.id !== 'classic' && role !== 'stream')") &&
     app.includes("kind:'text'"));
  ok('text/song/notes show on center',
     app.includes("(role !== 'center' || (sl && sl.kind !== 'image'))"));
  ok('song/notes slides get designs too', app.includes("['text','song','notes','point','points'].includes(sl.kind)"));
  ok('own picture behind announcement + slides via design layer',
     app.includes('class="designbg"') && app.includes('currentDesignLayer') &&
     app.includes("dl.bgSrc === 'upload' ? slidePic(dl.imgId, dl.file, this)"));
  ok('picture loads from IndexedDB on output windows', app.includes('idbFiles.get(key)'));
  ok('auto-fit shrinks long titles, every slide kind', app.includes("['text','song','notes','point','points'].includes(S.slide.kind) && this.SL.classList.contains('show')") &&
     app.includes('A.scrollWidth > A.clientWidth'));
  // controls
  for (const id of ['anndesign','a-bgfile','a-bgremove','ed-design','ed-designwrap','ed-imglabel','ed-imgremove'])
    ok('design control present: ' + id, html.includes('id="' + id + '"'));
  ok('design pickers use visual swatches', app.includes('designSwatches') && css.includes('.design-swatch') &&
     app.includes('data-anndesign') && app.includes('data-eddesign'));
  ok('editor design picker for every type except picture',
     app.includes("$('ed-designwrap').hidden = t === 'image'"));
  ok('editor picture chooser for image + upload background',
     app.includes("$('ed-imgwrap').hidden = !(t === 'image' || edBgSrc === 'upload')"));
  ok('saved announcement keeps design + picture', app.includes('design:annDesign, imgId:annImgId, photoId:annPhotoId, qrId:annQrId, bgSrc:annBgSrc'));
  ok('plan editor saves design + background', app.includes("if (it.type !== 'image') { it.design = edDesign; it.bgSrc = edBgSrc; }"));
  ok('custom template keeps design', app.includes('design:d.id') && app.includes('design:cleanDesign(t.design'));
  // CSS: full-bleed, huge type, no centred box
  ok('designed announcement fills the screen', css.includes('.ann.design{inset:0;border-radius:0;border:0'));
  ok('designed text slide fills the screen', css.includes('.slide.design{padding:0') &&
     css.includes('.slide.design .spanel{position:relative;z-index:2;width:100%'));
  ok('huge headline type', css.includes('font-size:calc(13.5cqh * var(--ts,1))') &&
     css.includes('text-transform:uppercase'));
  for (const d of ['blue','fire','gold','midnight','teal','purple'])
    ok('design background CSS: ' + d, css.includes('.ann.design-' + d + ',.slide.design-' + d + '{background:'));
  ok('accent word treatment', css.includes('.ann.design .accword,.slide.design .accword'));
  ok('own-picture shade for readability', css.includes('.designbg.bg-service::after,.designbg.bg-upload::after'));
  ok('classic panel CSS untouched', css.includes('.ann{position:absolute;z-index:4;left:8cqw'));
  ok('verse + song panel CSS untouched', css.includes('.slide .spanel{position:relative;max-width:88cqw'));
  ok('docs mention slide designs', readme.includes('Slide designs') && startHere.includes('Slide designs') &&
     changes.includes('Update — slide designs (Build 2026-12-23 · slide designs)'));
}

// ---------- designs for all slides + background source ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const grabConst = name => { const i = app.indexOf('const ' + name); const j = app.indexOf('\n];', i); return app.slice(i, j + 3); };
  const sb = {escH: x => String(x)}; vm.createContext(sb);
  const annTplFn = app.slice(app.indexOf('const annTemplate'), app.indexOf('function cleanAnn'));
  vm.runInContext(grabConst('SLIDE_DESIGNS') +
    '\nconst designOf = id => SLIDE_DESIGNS.find(d => d.id === id) || null;\n' +
    grab('cleanDesign') + '\n' + grab('guessDesign') + '\n' + grabConst('BG_SRCS') + '\n' + grab('cleanBgSrc') + '\n' +
    grabConst('ANN_TEMPLATES') + '\n' + annTplFn + grab('cleanAnn') + '\n' + grab('cleanPlanData') +
    '\nglobalThis.cleanBgSrc=cleanBgSrc;globalThis.cleanAnn=cleanAnn;globalThis.cleanPlanData=cleanPlanData;', sb);
  // background source validation + old-save migration
  eq('bgSrc design kept', sb.cleanBgSrc('design'), 'design');
  eq('bgSrc service kept', sb.cleanBgSrc('service'), 'service');
  eq('bgSrc upload kept', sb.cleanBgSrc('upload'), 'upload');
  eq('bgSrc junk repaired to design', sb.cleanBgSrc('neon'), 'design');
  eq('old save with picture keeps showing it', sb.cleanBgSrc(undefined, 'img1'), 'upload');
  eq('old save without picture uses design', sb.cleanBgSrc(undefined, ''), 'design');
  eq('cleanAnn keeps service backdrop', sb.cleanAnn({title:'Hi', design:'fire', bgSrc:'service'}).bgSrc, 'service');
  eq('cleanAnn old picture migrates to upload', sb.cleanAnn({title:'Hi', imgId:'annbg:x'}).bgSrc, 'upload');
  const plan = sb.cleanPlanData({sections:[{name:'Sermon', items:[
    {type:'notes', title:'Notes', text:'point', design:'midnight', bgSrc:'service'},
    {type:'song', title:'Song', text:'la', design:'teal', bgSrc:'upload', imgId:'img9'},
    {type:'verse', title:'Psalm 23:1-3', text:'Psalm 23:1-3', design:'gold', bgSrc:'bogus'},
    {type:'image', title:'Pic', imgId:'img2'}]}]});
  eq('notes item keeps design + service backdrop', plan.sections[0].items[0].design + '/' + plan.sections[0].items[0].bgSrc, 'midnight/service');
  eq('song item keeps design + upload', plan.sections[0].items[1].design + '/' + plan.sections[0].items[1].bgSrc, 'teal/upload');
  ok('verse item junk bgSrc dropped', plan.sections[0].items[2].design === 'gold' && !('bgSrc' in plan.sections[0].items[2]));
  // all slide kinds designed; verse design behind panel; picture unchanged
  ok('slidesOf gives song/notes kind + look', app.includes("kind:'song', kicker:'', ...look") &&
     app.includes("kind:'notes', kicker:'Sermon notes', ...look"));
  ok('verse item design attached after showRef', app.includes('S.verse.design = cleanDesign(it.design') &&
     app.includes('S.verse.bgSrc = cleanBgSrc(it.bgSrc, it.imgId)'));
  ok('verse paging untouched (2 per page)', app.includes('parts.slice(page * 2, page * 2 + 2)'));
  ok('design layer excludes stream/stage/alpha', app.includes("if (alpha || role === 'stream' || role === 'stage' || hideForMedia) return null;"));
  ok('song/notes design layer reaches center', !app.includes("if (role === 'center' && S.slide.kind !== 'text')"));
  ok('classic + design background = old panel, no layer', app.includes("if (d.design === 'classic' && d.bgSrc === 'design') return null;"));
  ok('service backdrop is transparent layer + scrim', css.includes('.designbg.bg-service{background:transparent}') &&
     css.includes('.designbg{position:absolute;inset:0;z-index:2'));
  ok('lyrics/points readable panel over design', css.includes('.stage .slide.design.song .sbody,.stage .slide.design.notes .sbody') &&
     css.includes('background:rgba(5,8,18,.48)'));
  ok('song/notes title smaller than flyer headline', css.includes('.stage .slide.design.song .stitle,.stage .slide.design.notes .stitle'));
  // controls: pickers in Notices + editor, apply to all
  for (const id of ['annbgsrc','a-bgrow','ed-bgsrc','ed-applyall'])
    ok('background control present: ' + id, html.includes('id="' + id + '"'));
  ok('plain-language background choices', app.includes("['design','Design background'],['service','Service backdrop'],['upload','Upload picture']"));
  ok('apply to all label + confirm + skips pictures',
     html.includes('Apply this design + background to all slides in this show') &&
     app.includes("filter(it => it.type !== 'image')") && app.includes('slides in this show? Slides with their own design will change.'));
  ok('apply to all refreshes on-screen slide', app.includes('S.slide = {...S.slide, design:edDesign, bgSrc:edBgSrc'));
  ok('thumbnails reflect design + background', app.includes("cleanBgSrc(x.it.bgSrc, x.it.imgId) === 'upload'") &&
     app.includes("x.it.type !== 'image' &&"));
  ok('docs mention designs for all slides', readme.includes('Apply this design + background to all slides') &&
     startHere.includes('Service backdrop') &&
     changes.includes('Update — designs for all slides (Build 2026-12-23 · designs for all slides)'));
}

// ---------- full-check fixes ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const sb = {}; vm.createContext(sb);
  vm.runInContext(grab('parseTimerMinutes') + '\nglobalThis.parseTimerMinutes=parseTimerMinutes;', sb);
  // timer validation
  eq('timer 30 ok', sb.parseTimerMinutes('30'), 30);
  eq('timer 45.5 ok', sb.parseTimerMinutes('45.5'), 45.5);
  eq('timer abc rejected', sb.parseTimerMinutes('abc'), null);
  eq('timer 0 rejected', sb.parseTimerMinutes('0'), null);
  eq('timer -5 rejected', sb.parseTimerMinutes('-5'), null);
  eq('timer 601 rejected', sb.parseTimerMinutes('601'), null);
  eq('timer empty rejected', sb.parseTimerMinutes(''), null);
  ok('timer reset button + paused label', html.includes('id="tb-timer-reset"') &&
     app.includes("'Resume timer'") && app.includes("classList.toggle('paused'"));
  // honest saves: store reports failure, key paths check it
  ok('store.set returns success', app.includes('localStorage.setItem(\'cp.\' + k, JSON.stringify(v)); return true;'));
  ok('savePlan/saveShows return success', app.includes('const savePlan = () => store.set') &&
     app.includes('const saveShows = () => store.set'));
  ok('import warns when too big to keep', app.includes('too big for this browser to keep') &&
     app.includes('Export it as a file to keep it safe'));
  ok('show save never claims success on failure', app.includes('could NOT be saved — browser storage is full'));
  ok('announcement save checked', app.includes("const kept = store.set('announcements', saved)"));
  // plan Next pages within verse item first
  ok('planStep pages verse item first', app.includes("curItem.type === 'verse' && S.show && S.verse && versePageOf(S.verse).pages > 1 && versePage(d)"));
  // keyboard survives button focus; Esc from verse search
  ok('shortcuts allow button focus, space stays button', app.includes("const onButton = e.target.matches('button')") &&
     app.includes("(e.key === ' ' && !onButton)"));
  ok('Esc clears from verse search', app.includes("e.key === 'Escape' && e.target.id === 'q'"));
  // live edit/delete refresh
  ok('editing live slide refreshes screens', app.includes('wasLive') &&
     app.includes('The screens now show the updated slide.'));
  ok('deleting live slide clears screens', app.includes('never leave a deleted slide on the screens') &&
     app.includes('cleared it from the screens'));
  // editor lists actual sections by index
  ok('editor sections from plan, by index', app.includes('const drawEdSections') &&
     app.includes('plan.sections.map((s, i)') && app.includes("const secIdx = Math.max(0"));
  // details: all shown (12), lower third too
  ok('announcement details not sliced to five', app.includes('slice(0, 12).map(x => `<li>') &&
     !app.includes('slice(0, 5).map(x => `<li>'));
  ok('lower-third shows details', css.includes('.ann.lower .adet{display:block'));
  // pill safe area + alert
  ok('safe area variable set from pills', app.includes("setProperty('--safe-top'") &&
     css.includes('padding-top:calc(8cqh + var(--safe-top))'));
  ok('pills drop below alert, stack in one corner', css.includes('.stage.alert-on .ovl-timer.pos-top-left') &&
     css.includes('.stage.pill-stack-top .ovl-timer'));
  ok('alert never on stage', app.includes("this.AL.classList.toggle('show', !!S.alert && role !== 'stage')"));
  ok('freeze behaviour labelled', html.includes('even while Freeze is on') &&
     html.includes('waits until you unfreeze'));
  // service backdrop recognisable
  ok('service backdrop light scrim, no rays', css.includes('.designbg.bg-service::after{background:linear-gradient(rgba(2,4,14,.16)') &&
     css.includes('.slide.design.bg-service::after,.slide.design.bg-upload::after{display:none}'));
  // thumbnails, badges, ready label, dual footer
  ok('song thumbs drop repeated title', app.includes('const repeatTitle') && css.includes('.thumb-dlines'));
  ok('no ON AIR badge on previews', css.includes('.screens figure.onair figcaption>span:first-child::after{content:none}'));
  ok('ready verse labelled', app.includes("'Ready: ' + pg.ref"));
  ok('dual footer names both versions', app.includes("S.verse.ver2 ? (S.verse.ver || 'KJV') + ' · ' + S.verse.ver2") &&
     css.includes('.verse.dual .vver{display:block}'));
  // logo, apply-all scope, media, tip
  ok('logo stays on tab with action', app.includes("{label:'Choose logo'") &&
     app.includes('Stay on the current tab mid-service'));
  ok('apply-all only refreshes live plan slide', app.includes('must not be restyled behind the operator') &&
     app.includes("liveItem.type === 'ann'"));
  ok('media type validated + playback error plain', app.includes('const isMediaFile') &&
     app.includes('could not be played here'));
  ok('output tip short + dismisses', app.includes('function tip(s, ms = 4000)') &&
     app.includes('if (document.fullscreenElement) hideTip()'));
  // polish sizes
  ok('backdrop labels wrap, small buttons raised', css.includes('grid-template-columns:repeat(auto-fill,minmax(108px,1fr))') &&
     css.includes('#mclear{min-height:38px}'));
  ok('docs mention full-check fixes', readme.includes('full-check fixes') &&
     changes.includes('Update — full-check fixes (Build 2026-12-23 · full-check fixes)'));
}

// ---------- upload fix (screen must never go black on an upload) ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  // decode probes exist and gate every upload path before state changes
  ok('image/media probes defined', app.includes('function probeImage(f)') && app.includes('function probeMedia(f)') &&
     app.includes('async function prepareImage(f)') && app.includes('async function prepareBackdrop(f)'));
  ok('backdrop add + replace probe first', app.includes('await prepareBackdrop(picked)') &&
     app.includes('stays as the backdrop') && app.includes('No backdrop was added and the screens did not change'));
  ok('media add probes + records hasVideo', app.includes('const info = isMediaFile(f) ? await probeMedia(f) : null') &&
     app.includes('f._hasVideo = info.hasVideo') && app.includes('hasVideo:f._hasVideo'));
  ok('announcement/plan/apply-all/logo pictures probe first',
     (app.match(/await prepareImage\(picked\)/g) || []).length >= 4 &&
     app.includes('The slide background did not change') &&
     app.includes('The slide was not saved and the screens did not change') &&
     app.includes('Your logo did not change'));
  ok('plain upload failure message', app.includes('could not be shown here — this browser cannot open that kind of file') &&
     app.includes('Use a JPG or PNG picture, or an MP4 video'));
  // audio never covers the screen; label is a pill, not a black overlay
  ok('audio-only media keeps backdrop', app.includes('const audioOnly = !!mf') &&
     app.includes("S.media.hasVideo === false") && app.includes('hasVideo:S.media.file ? S.media.file._hasVideo : S.media.hasVideo'));
  ok('audio label is a pill, not full black', css.includes('.stage .mlabel{position:absolute;z-index:2;left:50%;bottom:4cqh') &&
     !css.includes('.stage .mlabel{position:absolute;z-index:2;inset:0'));
  ok('picture slide letterbox is not black', css.includes('.slide .simg{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:transparent}'));
  // render-layer fallbacks for files saved by older builds
  ok('stage layers hide themselves on decode error', app.includes('this.img.onerror') &&
     app.includes('this.vid.onerror') && app.includes('this.dbimg.onerror') &&
     app.includes('this.simg.onerror') && app.includes('this.lgimg.onerror') && app.includes('this.media.onerror'));
  ok('gradient always under uploaded backdrop', app.includes('this.bgEl.style.background = BGS[1].c'));
  ok('broken logo cannot black the screen', app.includes('!this.badKeys[this.logoKey]'));
  // saved bad files are cleaned up on load, with a plain message
  ok('saved bad backdrops dropped on load', app.includes('removed from your backdrops'));
  ok('saved bad media dropped on load', app.includes('removed from the media list'));
  ok('saved bad logo dropped on load', app.includes('Your saved logo picture could not be shown here'));
  // oversized pictures shrunk at upload
  ok('oversized pictures shrunk', app.includes('async function shrinkImage(f, info)') && app.includes('2560'));
  ok('format guidance in hints', html.includes('phone HEIC photo') && html.includes('MP4 videos and MP3 audio work best'));
  ok('docs mention upload fix', readme.includes('upload fix') &&
     changes.includes('Update — upload fix (Build 2026-12-23 · upload fix)') &&
     startHere.includes('upload fix'));
}

// ---------- screen sync fix (presenting screen must match the preview) ----------
{
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  // Pure ordering/resync logic, extracted and exercised for real: an older
  // copy arriving late on either path must never overwrite a newer state
  // (the reported bug: output stuck on verse page 1 + preset gradient
  // while the control preview showed page 2 over the uploaded backdrop).
  const grab = name => {
    const m = app.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n}'));
    if (!m) return null;
    const sb = {}; vm.createContext(sb);
    vm.runInContext(m[0] + ';this.fn = ' + name + ';', sb);
    return sb.fn;
  };
  const syncAccept = grab('syncAccept'), syncNeedsResend = grab('syncNeedsResend');
  ok('sync ordering functions present', !!syncAccept && !!syncNeedsResend);
  const st = (seq, from = 'winA', at = 1000 + seq) => ({type:'state', seq, from, at, S:{}});
  ok('first state applies', syncAccept(st(1), null, 'storage'));
  ok('newer sequence applies', syncAccept(st(3), {from:'winA', seq:2, at:1002, via:'bc'}, 'storage'));
  ok('older stored copy cannot overwrite newer state',
     !syncAccept(st(2), {from:'winA', seq:3, at:1003, via:'bc'}, 'storage'));
  ok('same-sequence stored copy cannot overwrite rich copy',
     !syncAccept(st(3), {from:'winA', seq:3, at:1003, via:'bc'}, 'storage'));
  ok('rich copy upgrades stored copy of same sequence',
     syncAccept(st(3), {from:'winA', seq:3, at:1003, via:'storage'}, 'bc'));
  ok('reloaded control window takes over',
     syncAccept(st(1, 'winB', 5000), {from:'winA', seq:9, at:1009, via:'bc'}, 'bc'));
  ok('stale copy from previous control window rejected',
     !syncAccept(st(9, 'winA', 1009), {from:'winB', seq:1, at:5000, via:'bc'}, 'storage'));
  // hello/resync: behind screens heal, Freeze holds, no two-control fight
  ok('behind screen triggers resend',
     syncNeedsResend({from:'winA', seq:2, via:'bc', appliedAt:1002}, 'winA', 3, 9000, 0, false, 500));
  ok('up-to-date screen does not trigger resend',
     !syncNeedsResend({from:'winA', seq:3, via:'bc', appliedAt:1003}, 'winA', 3, 9000, 0, false, 500));
  ok('frozen screens are not resent to',
     !syncNeedsResend({from:'winA', seq:2, via:'bc', appliedAt:1002}, 'winA', 3, 9000, 0, true, 500));
  ok('screen following previous control window is adopted',
     syncNeedsResend({from:'winOld', seq:9, via:'bc', appliedAt:1009}, 'winNew', 0, 9000, 0, false, 5000));
  ok('two live control windows do not fight',
     !syncNeedsResend({from:'winB', seq:9, via:'bc', appliedAt:9000}, 'winA', 3, 9500, 0, false, 500));
  ok('stored-copy screen gets rich resend, throttled',
     syncNeedsResend({from:'winA', seq:3, via:'storage', appliedAt:1003}, 'winA', 3, 20000, 0, false, 500) &&
     !syncNeedsResend({from:'winA', seq:3, via:'storage', appliedAt:1003}, 'winA', 3, 20000, 15000, false, 500));
  // file identities travel in shared state; storage copy keeps ids so
  // outputs resolve the exact same files from IndexedDB
  ok('backdrop identity shared', app.includes("id:(S.bg.file && S.bg.file._id) || S.bg.id || ''"));
  ok('storage copy keeps backdrop identity, not preset fallback',
     app.includes("s.bg = {kind:'file', file:null, id:s.bg.id || ''") &&
     !app.includes("s.bg = {kind:'preset', i:0}"));
  ok('storage copy keeps media/logo identity',
     app.includes("id:s.media.id || ''") && app.includes('logoId:S.logo'));
  ok('outputs resolve files by IndexedDB id with retry',
     app.includes('function idbFile(key, file, stage)') && app.includes('e.tries < 12') &&
     app.includes("idbFile(bg.id ? 'bg:' + bg.id : ''") &&
     app.includes("idbFile(S.media.id ? 'm:' + S.media.id : ''"));
  ok('picture slide keeps imgId in shared state', app.includes("img:f, imgId:it.imgId || ''"));
  ok('hello reports last applied sequence',
     app.includes('seq:lastSync ? lastSync.seq : 0') && app.includes("addEventListener('visibilitychange'"));
  ok('docs mention screen sync fix', readme.includes('screen sync fix') &&
     changes.includes('Update — screen sync fix (Build 2026-12-23 · screen sync fix)') &&
     startHere.includes('screen sync fix'));
}


// ---------- livestream + plan + recognition fixes (2026-12-24) ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  // Livestream hard guard: designed slides can never fill the stream frame
  ok('stage carries its role for the livestream guard', app.includes('this.root.dataset.role = role;'));
  ok('livestream design background layer hidden', css.includes('.stage[data-role="stream"] .designbg'));
  ok('livestream slides forced to lower-third', css.includes('.stage[data-role="stream"] .ann') &&
     css.includes('inset:auto 4cqw 4cqh 4cqw!important'));
  ok('picture slide lower-third thumbnail', css.includes('.stage[data-role="stream"] .slide.lower.pic .simg') &&
     app.includes("kind:'image', img:f") && app.includes("sl.kind === 'image' ? ' pic'"));
  ok('livestream-named output full-screen warning', app.includes('/livestream/i.test(o.name)') &&
     app.includes('not the livestream lower-third'));
  // Plan customize: sections and items removable/customizable, zero sections ok
  const sb2 = {window:{}, localStorage:{getItem:() => null, setItem:() => {}}, location:{protocol:'http:', hash:''}, document:{documentElement:{dataset:{}}}};
  vm.createContext(sb2);
  const grabFn = name => {
    const m = app.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n}'));
    if (!m) return null;
    const s = {}; vm.createContext(s);
    vm.runInContext('const BG_SRCS=[\'design\',\'service\',\'upload\'];const designOf=id=>null;' + m[0] + ';this.fn=' + name + ';', s);
    return s.fn;
  };
  const cleanPlanData2 = grabFn('cleanPlanData');
  ok('zero-section plan is valid', !!cleanPlanData2 && cleanPlanData2({sections:[]}) !== null &&
     cleanPlanData2({sections:[]}).sections.length === 0);
  ok('add section button + handler', html.includes('id="pl-addsec"') && app.includes('function addSection()'));
  ok('rename/delete section controls', app.includes('data-sec-rename=') && app.includes('data-sec-del=') &&
     app.includes('function renameSection(si)') && app.includes('function deleteSection(si)'));
  ok('delete section confirms with item count', app.includes("section and its ' + n + ' item"));
  ok('duplicate/delete item from plan row', app.includes('data-dup=') && app.includes('data-item-del=') &&
     app.includes('function duplicateItem(si, ii)') && app.includes('function deleteItem(si, ii)'));
  ok('destructive plan edits offer undo', app.includes('function planUndo(') && app.includes("{label:'Undo'"));
  ok('empty plan state + guards', app.includes('This plan is blank') &&
     app.includes('Add a section first') && app.includes('Add a section to the plan first'));
  // Recognition: Bible verses only means scripture only
  ok('scripture-only mode label', html.includes('<option value="sermon">Bible verses only</option>') &&
     html.includes('<option value="points">Sermon points</option>'));
  ok('points only in points mode', app.includes("else if (mode() === 'points') { follow(t); sermonPoints(t); }") &&
     !app.includes('const pt = sermonPoints(t)'));
  ok('no song/notes following in scripture-only mode',
     app.includes("if (mode() === 'sermon') { if (!command(t, false) && !consider(lastTail + ' ' + t, false)) considerAlts(alts, false);") &&
     app.includes("else if (mode() === 'points') follow(t);"));
  ok('spoken commands move verses only in scripture-only mode',
     app.includes("const onPlan = mode() !== 'sermon'"));
  // parser corpus: true references fire, ordinary speech does not
  const corpus = [
    ['psalm 23 verse 1', 'Psalm 23:1'],
    ['romans 2:3-6', 'Romans 2:3–6'],
    ['second timothy 3:16', '2 Timothy 3:16'],
    ['open your bibles to psalm 23', 'Psalm 23'],
    ['john chapter three sixteen', 'John 3:16'],
    ['we sang psalm 23 today', null],
    ['hebrews 11 is about faith', null],
    ['genesis 1 in the beginning god created', null],
    ['my first point is faith', null],
    ['secondly god is good', null],
    ['in summary we learned a lot', null],
    ['the topic today is grace', null],
    ['amazing grace how sweet the sound', null],
    ['john said hello to james', null],
    ['we have 3 kings in the story', null],
    ['turn to page 23 verse 1', null],
    ['chapter 3 verse 16', null],
    ['acts 2', null],
    ['numbers 3', null],
    ['job 3', null],
    ['timothy 3 16', null],
    ['psalm 151 verse 1', null],
    ['john 3 verse 99', null],
  ];
  for (const [text, want] of corpus) eq(`scripture-only parse "${text}"`, label(text, 'spoken'), want);
  // version consistency
  ok('build stamp 2026-12-25 everywhere',
     app.includes("const BUILD = 'Build 2026-12-25 · Daystar'") &&
     app.includes("const ASSET_V = '20261225-daystar'") &&
     html.includes('Build 2026-12-25 · Daystar') &&
     html.includes('css/app.css?v=20261225-daystar'));
  ok('docs mention livestream + plan + recognition fixes',
     readme.includes('livestream + plan + recognition fixes') &&
     changes.includes('Update — livestream + plan + recognition fixes (Build 2026-12-24 · livestream + plan + recognition fixes)') &&
     startHere.includes('livestream + plan + recognition fixes'));
}


// ---------- blank customizable plan (2026-12-24) ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  // No default service plan anywhere in the shipped code
  ok('no sample/default plan in app', !app.includes('clone(sample)') &&
     !app.includes("const SECTIONS = ['Opening'") &&
     !app.includes("title:'Welcome to our service'") &&
     !app.includes("title:'Amazing Grace'"));
  ok('fresh start is an empty plan', app.includes("cleanPlanData(store.get('plan', null)) || {sections:[]}"));
  ok('New blank is truly blank (zero sections)', app.includes("plan = {sections:[]};") &&
     app.includes('New blank show — no default sections'));
  ok('empty plan + grid guidance', app.includes('This plan is blank — there is no default layout') &&
     app.includes('Tap <b>+ Section</b> to build your own layout'));
  // Clear plan: confirm, undo, saved shows untouched
  ok('Clear plan button + handler', html.includes('id="pl-clear"') &&
     app.includes('function clearPlan()') && app.includes("$('pl-clear').onclick = clearPlan;"));
  ok('Clear plan confirms with counts', app.includes('Clear the whole service plan?') &&
     app.includes('Saved shows are not changed'));
  ok('Clear plan offers undo restoring plan', app.includes('Plan cleared — a blank layout') &&
     app.includes('plan = before; cur = beforeCur; currentShowId = beforeShowId'));
  ok('Clear plan already-blank message', app.includes('The plan is already blank'));
  // Zero-section flows stay safe
  ok('Next/Prev on empty plan guides, no error', app.includes('The plan is empty. Tap + Section'));
  ok('apply-to-all on empty plan guides', app.includes('There are no slides in this show yet.'));
  ok('song add uses first custom section, no assumed Worship',
     app.includes('const sec = plan.sections[0];') &&
     !app.includes("plan.sections.find(x => x.name === 'Worship')"));
  // Livestream misconfiguration warning is persistent in the row
  ok('persistent livestream warning in output row', app.includes('function refreshOutputWarnings()') &&
     app.includes('class="owarn" role="alert"') && app.includes('${livestreamWarn(o)}') &&
     css.includes('.owarn{'));
  ok('warning updates on name + Shows change',
     (app.match(/refreshOutputWarnings\(\);/g) || []).length >= 2);
  // version + docs
  ok('Daystar version everywhere',
     app.includes("const BUILD = 'Build 2026-12-25 · Daystar'") &&
     sw.includes('church-presenter-v35') && sw.includes('?v=20261225-daystar'));
  ok('docs mention blank customizable plan + clear plan',
     readme.includes('Blank customizable plan') && readme.includes('Clear plan') &&
     changes.includes('Update — blank customizable plan (Build 2026-12-24 · blank customizable plan)') &&
     startHere.includes('blank customizable plan') && startHere.includes('Clear plan'));
}

// ---------- wording fix: no doubled kicker (2026-12-24) ----------
{
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const grabConst = name => { const i = app.indexOf('const ' + name); const j = app.indexOf('\n];', i); return app.slice(i, j + 3); };
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  const sb = {}; vm.createContext(sb);
  vm.runInContext(grab('cleanKicker') + '\n' + grabConst('ANN_TEMPLATES') +
    '\nglobalThis.cleanKicker=cleanKicker;globalThis.ANN_TEMPLATES=ANN_TEMPLATES;', sb);
  // every template kicker reads cleanly over its own headline
  ok('no template kicker repeats its headline',
     sb.ANN_TEMPLATES.every(t => sb.cleanKicker(t.kick, t.title) === t.kick));
  eq('welcome kicker is not doubled', sb.ANN_TEMPLATES.find(t => t.id === 'welcome').kick, 'Good to see you');
  eq('event kicker is not doubled', sb.ANN_TEMPLATES.find(t => t.id === 'event').kick, 'Mark your calendar');
  ok('no "You are welcome" kicker left in app', !app.includes('You are welcome'));
  // guard: operator titles that already contain the kicker words
  eq('guard drops doubled welcome kicker', sb.cleanKicker('You are welcome', 'Welcome to our service'), '');
  eq('guard drops exact repeat', sb.cleanKicker('Special programme', 'Special programme'), '');
  eq('guard drops sermon-notes repeat', sb.cleanKicker('Sermon notes', 'Sermon notes'), '');
  eq('guard drops announcement repeat', sb.cleanKicker('Announcement', 'Announcement Sunday'), '');
  eq('guard keeps clean kicker', sb.cleanKicker('Good to see you', 'Welcome to Rebekah Temple'), 'Good to see you');
  eq('guard keeps giving kicker', sb.cleanKicker('Giving', 'Offering time'), 'Giving');
  // guard wired into announcement + slide rendering (covers livestream lower-third)
  ok('announcement kicker guarded', app.includes('cleanKicker(atpl ? atpl.kick'));
  ok('slide kicker guarded', app.includes('cleanKicker(sl.kicker, sl.title)'));
  ok('plan welcome kicker wording', app.includes("/welcome/i.test(it.title || '') ? 'Good to see you'"));
  ok('docs mention wording fix', readme.includes('Wording fix') &&
     changes.includes('Update — wording fix (Build 2026-12-24 · wording fix)') &&
     startHere.includes('wording fix'));
}

// ---------- recognition fix: misheard book names (2026-12-24) ----------
{
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  // true references through speech-to-text mishearings
  const heard = [
    ['some 23', 'Psalm 23'], ['sum 23 verse 1', 'Psalm 23:1'], ['sam 23', 'Psalm 23'],
    ['salm 91 verse 1', 'Psalm 91:1'], ['psalms 23', 'Psalm 23'],
    ['axe 2 verse 38', 'Acts 2:38'], ['romance 8 verse 28', 'Romans 8:28'],
    ['look 15 verse 7', 'Luke 15:7'], ['marc 10 verse 27', 'Mark 10:27'],
    ['jon 3 verse 16', 'John 3:16'], ['first jon 1 verse 9', '1 John 1:9'],
    ['i say a 40 verse 31', 'Isaiah 40:31'], ['jeremia 29 verse 11', 'Jeremiah 29:11'],
    ['ezekial 37 verse 3', 'Ezekiel 37:3'], ['danielle 3 verse 17', 'Daniel 3:17'],
    ['hosiah 6 verse 6', 'Hosea 6:6'], ['mica 6 verse 8', 'Micah 6:8'],
    ['nay hum 1 verse 7', 'Nahum 1:7'], ['haba cook 2 verse 4', 'Habakkuk 2:4'],
    ['zephania 3 verse 17', 'Zephaniah 3:17'], ['hag guy 1 verse 8', 'Haggai 1:8'],
    ['zachariah 4 verse 6', 'Zechariah 4:6'], ['malaki 3 verse 10', 'Malachi 3:10'],
    ['first corinthian 13 verse 4', '1 Corinthians 13:4'],
    ['galations 5 verse 22', 'Galatians 5:22'], ['effesians 6 verse 11', 'Ephesians 6:11'],
    ['philipians 4 verse 13', 'Philippians 4:13'], ['colossian 3 verse 23', 'Colossians 3:23'],
    ['first thessalonian 5 verse 17', '1 Thessalonians 5:17'],
    ['second timothee 3 verse 16', '2 Timothy 3:16'], ['filemon 1 verse 6', 'Philemon 6'],
    ['hebrew 11 verse 1', 'Hebrews 11:1'], ['revelations 21 verse 4', 'Revelation 21:4'],
    ['genisis 1 verse 1', 'Genesis 1:1'], ['exodous 14 verse 14', 'Exodus 14:14'],
    ['leviticas 19 verse 18', 'Leviticus 19:18'], ['dueteronomy 6 verse 5', 'Deuteronomy 6:5'],
    ['joshuah 1 verse 9', 'Joshua 1:9'], ['judge 6 verse 12', 'Judges 6:12'],
    ['root 1 verse 16', 'Ruth 1:16'], ['first samual 17 verse 47', '1 Samuel 17:47'],
    ['first sam 3 verse 10', '1 Samuel 3:10'], ['second king 2 verse 11', '2 Kings 2:11'],
    ['first chronical 16 verse 11', '1 Chronicles 16:11'], ['esra 7 verse 10', 'Ezra 7:10'],
    ['nehemia 8 verse 10', 'Nehemiah 8:10'], ['ester 4 verse 14', 'Esther 4:14'],
    ['proverb 3 verse 5', 'Proverbs 3:5'], ['eclesiastes 3 verse 1', 'Ecclesiastes 3:1'],
    ['lamentation 3 verse 22', 'Lamentations 3:22'], ['obadia 1 verse 4', 'Obadiah 4'],
    ['jona 2 verse 2', 'Jonah 2:2'], ['mathew 5 verse 9', 'Matthew 5:9'],
    ['judah 1 verse 3', 'Jude 3'], ['won corinthians 13 verse 4', '1 Corinthians 13:4'],
    ['too timothy 3 verse 16', '2 Timothy 3:16'], ['psalm 23 first 1', 'Psalm 23:1'],
    ['open your bibles to some 23', 'Psalm 23'],
  ];
  for (const [text, want] of heard) eq(`misheard parse "${text}"`, label(text, 'spoken'), want);
  // alias flag + heard-as phrase for the corrected status line
  const aliasRef = P.detect('some 23', 'spoken', true).refs[0];
  ok('alias ref flagged with heard-as', aliasRef && aliasRef.alias === true && aliasRef.heardAs === 'some 23');
  ok('exact ref not flagged alias', P.detect('psalm 23', 'spoken', true).refs[0].alias === false);
  // typed search stays exact: mishearings are a speech problem, not typing
  eq('typed "some 23" does not guess', label('some 23', 'typed'), null);
  // false positives: ordinary speech must not show verses
  const noise = [
    'some 23 people came today', 'look 3 times before you cross', 'mark my words 2',
    'we had some 23 chairs', 'sam 23 is his jersey number', 'romance 8 times a week',
    'axe 2 grind', 'jon 3 said hello', 'look 15 people are here',
    'danielle 3 children came', 'mica 6 bags of rice', 'root 1 tree fell down',
    'king 2 palaces were built', 'judge 6 cases today', 'hebrew 11 words on the page',
  ];
  for (const text of noise) eq(`noise does not fire "${text}"`, label(text, 'spoken'), null);
  // recognition alternatives wired in Bible-verses-only mode
  ok('maxAlternatives requested', app.includes('rec.maxAlternatives = 5'));
  ok('alternatives checked when top has no reference',
     app.includes('function considerAlts(alts, final)') &&
     app.includes('!consider(lastTail + \' \' + t, true)) considerAlts(alts, true)') &&
     app.includes('!consider(lastTail + \' \' + t, false)) considerAlts(alts, false)'));
  ok('corrected reference in status', app.includes('recognised from “') && app.includes('best.r.heardAs'));
  ok('docs mention recognition fix', readme.includes('Recognition fix') &&
     changes.includes('Update — recognition fix (Build 2026-12-24 · recognition fix)') &&
     startHere.includes('recognition fix'));
}

// ---------- blue & white pre-service pack (2026-12-24) ----------
{
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const grabConst = name => { const i = app.indexOf('const ' + name); const j = app.indexOf('\n];', i); return app.slice(i, j + 3); };
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  const sb = {};
  vm.createContext(sb);
  vm.runInContext(grabConst('SLIDE_DESIGNS') +
    '\nconst designOf = id => SLIDE_DESIGNS.find(d => d.id === id) || null;\n' +
    grab('cleanDesign') + '\n' + grab('guessDesign') + '\n' + grab('cleanKicker') + '\n' +
    grabConst('BG_SRCS') + '\n' + grab('cleanBgSrc') + '\n' +
    grabConst('ANN_TEMPLATES') + '\nconst annTemplate = (id, custom) => ANN_TEMPLATES.find(t => t.id === id) || (Array.isArray(custom) ? custom.find(t => t && t.id === id) : null) || null;\n' +
    grab('cleanAnn') + '\n' + grab('cleanPlanData') +
    '\nglobalThis.SLIDE_DESIGNS=SLIDE_DESIGNS;globalThis.ANN_TEMPLATES=ANN_TEMPLATES;globalThis.cleanAnn=cleanAnn;globalThis.cleanPlanData=cleanPlanData;globalThis.cleanKicker=cleanKicker;', sb);
  const dids = sb.SLIDE_DESIGNS.map(d => d.id);
  ok('blue & white design family present', ['bw','bwlight','speaker','sermon'].every(id => dids.includes(id)));
  ok('existing designs kept', ['blue','fire','gold','midnight','teal','purple','classic'].every(id => dids.includes(id)));
  const tids = sb.ANN_TEMPLATES.map(t => t.id);
  ok('pre-service templates present', ['welcome','firsttime','nextsteps','today','ministering','events','needprayer','giving','saidyes','biblestudy']
    .every(id => tids.includes(id)));
  ok('existing templates kept', ['classic','offering','prayer','youth','thanksgiving','event','birthday'].every(id => tids.includes(id)));
  ok('pack templates default to blue/white designs', sb.ANN_TEMPLATES
    .filter(t => ['welcome','firsttime','nextsteps','today','ministering','events','needprayer','giving','saidyes'].includes(t.id))
    .every(t => ['bw','bwlight','speaker','sermon'].includes(t.design)));
  ok('next steps has 4 editable boxes', sb.ANN_TEMPLATES.find(t => t.id === 'nextsteps').details.length === 4);
  ok('no duplicated kickers in pack', sb.ANN_TEMPLATES.every(t => sb.cleanKicker(t.kick, t.title) === t.kick));
  ok('cleanAnn keeps photo/qr ids', (() => { const a = sb.cleanAnn({title:'Ministering tonight', tpl:'ministering', design:'speaker', photoId:'photo:abc', qrId:'qr:def'}, []);
    return a.photoId === 'photo:abc' && a.qrId === 'qr:def' && a.design === 'speaker'; })());
  ok('cleanPlanData keeps photo/qr ids', (() => { const p = sb.cleanPlanData({sections:[{name:'Pre', items:[{type:'ann', title:'Ministering tonight', text:'', design:'speaker', photoId:'photo:abc', qrId:'qr:def'}]}]});
    return p.sections[0].items[0].photoId === 'photo:abc' && p.sections[0].items[0].qrId === 'qr:def'; })());
  ok('speaker/QR upload rows in Notices + Plan editor',
     html.includes('id="a-photofile"') && html.includes('id="a-qrfile"') &&
     html.includes('id="ed-photo"') && html.includes('id="ed-qr"') && html.includes('id="ed-tpl"'));
  ok('uploads test-opened via prepareImage', app.includes("annPicUpload('a-photofile', 'photo')") &&
     app.includes("['ed-photo', 'photo'], ['ed-qr', 'qr']"));
  ok('photo/QR/logo hidden on livestream lower-third',
     css.includes('.ann.lower .aphoto,.ann.lower .aqr,.ann.lower .alogo'));
  ok('design backgrounds in CSS', ['design-bw','design-bwlight','design-speaker','design-sermon']
    .every(c => css.includes('.designbg.' + c)));
  ok('docs mention blue & white slides', readme.includes('Blue & white slides') &&
     changes.includes('Update — blue & white slides (Build 2026-12-24 · blue & white slides)') &&
     startHere.includes('blue & white slides'));
}

// ---------- review fixes (2026-12-25) ----------
{
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const grabConst = name => { const i = app.indexOf('const ' + name); const j = app.indexOf('\n];', i); return app.slice(i, j + 3); };
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  const sb = {escH: x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')};
  vm.createContext(sb);
  vm.runInContext(grabConst('SLIDE_DESIGNS') +
    '\nconst designOf = id => SLIDE_DESIGNS.find(d => d.id === id) || null;\n' +
    grabConst('BG_SRCS') + '\n' + grab('cleanBgSrc') + '\n' +
    grab('mediaRefusalMsg') + '\n' + grab('accentTitle') + '\n' +
    grab('duplicateOutputNames') + '\n' + grab('cleanLiveState') + '\n' + grab('planVerseRef') +
    '\nglobalThis.SLIDE_DESIGNS=SLIDE_DESIGNS;globalThis.mediaRefusalMsg=mediaRefusalMsg;' +
    'globalThis.accentTitle=accentTitle;globalThis.duplicateOutputNames=duplicateOutputNames;' +
    'globalThis.cleanLiveState=cleanLiveState;globalThis.planVerseRef=planVerseRef;', sb);

  // (1) warning readable in every theme: real contrast ratio >= 4.5
  const lum = hex => { const c = [1,3,5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4));
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  for (const theme of [null, 'light', 'midnight', 'purple', 'gold']) {
    const re = theme ? new RegExp(':root\\[data-theme="' + theme + '"\\]\\{--warn-bg:(#[0-9a-f]{6});--warn-border:#[0-9a-f]{6};--warn-ink:(#[0-9a-f]{6})')
                     : /:root\{--warn-bg:(#[0-9a-f]{6});--warn-border:#[0-9a-f]{6};--warn-ink:(#[0-9a-f]{6})/;
    const m = css.match(re);
    ok('warning contrast ' + (theme || 'original dark'), !!m && ratio(m[1], m[2]) >= 4.5, m ? ratio(m[1], m[2]).toFixed(2) : 'vars missing');
  }
  ok('owarn uses theme-aware warning colours', css.includes('.owarn{background:var(--warn-bg);border:1.5px solid var(--warn-border);color:var(--warn-ink)}'));

  // (2) plan verse title-only / whitespace / invalid / mismatch
  const pv = it => sb.planVerseRef(it, P);
  eq('verse title-only resolves', P.label(pv({title:'Romans 2:3-6', text:''}).ref), 'Romans 2:3–6');
  eq('verse title-only source', pv({title:'Romans 2:3-6', text:''}).source, 'title');
  eq('verse whitespace text falls back to title', P.label(pv({title:'Romans 2:3-6', text:'   '}).ref), 'Romans 2:3–6');
  eq('verse invalid text falls back to title', P.label(pv({title:'Romans 2:3-6', text:'not a verse'}).ref), 'Romans 2:3–6');
  eq('verse reference box wins', P.label(pv({title:'Sermon text', text:'John 3:16'}).ref), 'John 3:16');
  ok('verse mismatch flagged', pv({title:'Romans 2:3-6', text:'Psalm 1:6'}).mismatch);
  ok('verse invalid both = no ref', pv({title:'Welcome', text:'hello'}).ref === null);
  ok('editor no stale ready-verse autofill', !app.includes("$('ed-text').value = S.verse.ref"));
  ok('editor refuses verse with no reference', app.includes('Type the Bible reference, e.g. Romans 2:3-6') &&
     app.includes('This verse slide was not saved yet'));
  ok('editor warns on title/reference mismatch', app.includes('Press OK to use the reference box'));
  ok('thumbnail shows resolved verse label + text', app.includes("return v.ref + ' — ' + v.parts.slice(0, 2)"));
  ok('thumbnail never shows another verse', app.includes("return 'Reference needed — edit this slide'"));
  ok('tapping invalid verse explains, shows nothing', app.includes('This verse slide needs a Bible reference') &&
     app.includes('nothing was shown'));

  // (3) song/notes on Center wall, livestream/stage untouched
  ok('song/notes slide shows on center', app.includes("(role !== 'center' || (sl && sl.kind !== 'image'))"));
  ok('song/notes design layer reaches center', !app.includes("if (role === 'center' && S.slide.kind !== 'text')"));
  ok('livestream lower-third guard kept', css.includes('.stage[data-role="stream"] .ann.show'));
  ok('stage view still clock/timer/now-next', app.includes("stage:'Stage view (clock, timer, now & next)'"));

  // (4) Media JPG message points to Picture slide / Looks
  const jpgMsg = sb.mediaRefusalMsg([{name:'bg.jpg', type:'image/jpeg'}], 'Nothing was added.');
  ok('media JPG message guidance', jpgMsg.includes('Media takes videos and audio') &&
     jpgMsg.includes('Plan → + Add → Picture slide') && jpgMsg.includes('Looks for a backdrop'));
  ok('media JPG message not contradictory', !jpgMsg.includes('Use a JPG or PNG') && !jpgMsg.includes('cannot open'));
  ok('media bad video message', sb.mediaRefusalMsg([{name:'clip.xyz', type:''}], '').includes('MP4 video or MP3 audio'));
  ok('media mixed message keeps both parts', (() => { const m = sb.mediaRefusalMsg(
    [{name:'a.png', type:'image/png'}, {name:'b.xyz', type:''}], 'The playable files were added.');
    return m.includes('Picture slide') && m.includes('MP4 video'); })());
  ok('media handler uses media message', app.includes("mediaRefusalMsg(refused, 'Nothing was added"));

  // (5) duplicate output names
  ok('duplicate names detected', sb.duplicateOutputNames([{name:'Livestream'}, {name:' livestream '}]).has('livestream'));
  ok('unique names not flagged', sb.duplicateOutputNames([{name:'Center wall'}, {name:'Livestream'}]).size === 0);
  ok('duplicate warning in row + status', app.includes('Two outputs are named') &&
     app.includes('Rename one so you open the right window') && app.includes('duplicateWarn(o, duplicateOutputNames(S.outputs))'));
  ok('new output name auto-unique', app.includes("('Screen ' + n).toLowerCase()"));

  // (6) stage timer placeholder + now/next before show
  ok('stage idle timer label + class', app.includes("'Timer not started'") &&
     app.includes("tm.classList.toggle('idle', !started)") && css.includes('.stageview .tmr.idle'));
  ok('stage ready verse + next placeholder', app.includes('Ready: ${escH(pg.ref)}') && app.includes("'Next: —'"));
  ok('next computed before show', app.includes('function updateNext()') && app.includes('const n = p >= 0 ? f[p + 1] : f[0];') &&
     app.includes('function drawPlan() {\n    updateNext();'));

  // (7) sticky mini preview at narrow widths
  ok('mini preview markup', html.includes('id="mini-preview"') && html.includes('id="mini-stage"') && html.includes('id="mini-label"'));
  ok('mini preview sticky <=820px only', css.includes('#mini-preview{display:none}') &&
     css.includes('@media (max-width:820px)') && css.includes('#mini-preview{display:flex') && css.includes('position:sticky'));
  ok('mini preview follows selected output', app.includes('stages._mini.pos = big') && app.includes('syncMini();'));

  // polish: ministering pills bigger
  ok('ministering pills bigger', css.includes('.ann.design-speaker .ameta span{font-size:calc(4.6cqh'));
  ok('designed pills bigger', css.includes('.ann.design .ameta span{font-size:calc(3.9cqh'));
  // polish: long titles — manual break, balanced wrap, gentler fit
  eq('accentTitle manual break', sb.accentTitle('Annual Thanksgiving / Celebration Service'),
     'Annual Thanksgiving<br>Celebration <span class="accword">Service</span>');
  eq('accentTitle normal title unchanged', sb.accentTitle('Welcome home'),
     'Welcome <span class="accword">home</span>');
  ok('title balanced wrap', css.includes('.ann .atitle,.slide .stitle{text-wrap:balance'));
  ok('gentler title-first auto-fit', app.includes('titleScale > .62') && app.includes('titleScale *= .97'));
  // polish: live restore validation
  const now = 1766628000000;
  ok('live announcement restores', (() => { const v = sb.cleanLiveState(
    {at:now - 60000, annShow:true, ann:{title:'Welcome', details:['One']}}, now);
    return v && v.annShow && v.ann.title === 'Welcome'; })());
  ok('live slide restores without files', (() => { const v = sb.cleanLiveState(
    {at:now - 60000, slideShow:true, slide:{kind:'song', title:'Song', lines:['Line'], img:{}, bgImg:{}}}, now);
    return v && v.slideShow && !('img' in v.slide) && !('bgImg' in v.slide); })());
  ok('live verse restores', (() => { const v = sb.cleanLiveState(
    {at:now - 60000, show:true, verse:{ref:'Romans 2:3-6', parts:[[3, 'text']], pageRefs:['Romans 2:3-4']}}, now);
    return v && v.show && v.verse.ref === 'Romans 2:3-6'; })());
  ok('live too old refused', sb.cleanLiveState({at:now - 3 * 3600000, annShow:true, ann:{title:'Old'}}, now) === null);
  ok('live malformed refused', sb.cleanLiveState({at:now, slideShow:true, slide:{kind:'bogus'}}, now) === null &&
     sb.cleanLiveState(null, now) === null && sb.cleanLiveState({annShow:true, ann:{title:'x'}}, now) === null);
  ok('live restore wiring + status', app.includes("const savedLive = cleanLiveState(savedLiveRaw)") &&
     app.includes('Restored the ') && app.includes('Screens reset after reload') &&
     app.includes("store.set('live', live)") && app.includes("store.set('live', null)"));
  ok('blackout/media/ticker not restored', !app.includes('live.black') && !app.includes('live.media') && !app.includes('live.ticker'));
  // polish: ticker placeholder clearly sample
  ok('ticker placeholder is sample', html.includes('your number here (sample)') && !html.includes('024 000 0000'));
  // polish: Classic refreshed blue/white
  const classic = sb.SLIDE_DESIGNS.find(d => d.id === 'classic');
  ok('classic design blue/white', classic.accent === '#7dd3fc' && classic.accent2 === '#0a56c4' && classic.bg.includes('#063a8f'));
  ok('classic panel CSS refreshed', css.includes('.ann.design-classic:not(.lower)') &&
     css.includes('.slide.design-classic:not(.lower) .spanel') && css.includes('.ann.lower.design-classic'));
  // version + docs
  ok('Daystar version everywhere',
     app.includes("const BUILD = 'Build 2026-12-25 · Daystar'") &&
     app.includes("const ASSET_V = '20261225-daystar'") &&
     html.includes('Build 2026-12-25 · Daystar') &&
     html.includes('css/app.css?v=20261225-daystar') &&
     html.includes('js/app.js?v=20261225-daystar') &&
     sw.includes('church-presenter-v35') && sw.includes('?v=20261225-daystar'));
  ok('docs mention review fixes', readme.includes('Review fixes') && readme.includes('Center wall') &&
     changes.includes('Update — review fixes (Build 2026-12-25 · review fixes)') &&
     startHere.includes('review fixes'));
}


// ---------- Daystar rename (2026-12-25) ----------
{
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const bat = fs.readFileSync(path.join(root, 'START-WINDOWS.bat'), 'utf8');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const changes = fs.readFileSync(path.join(root, 'CHANGES.md'), 'utf8');
  const startHere = fs.readFileSync(path.join(root, 'START-HERE.txt'), 'utf8');
  ok('tab title is Daystar', html.includes('<title>Daystar — Church presenter</title>'));
  ok('header brand is Daystar', html.includes('<span>Daystar</span>') && !html.includes('<span>Church presenter</span>'));
  ok('output window title uses Daystar', app.includes("+ ' · Daystar'") && !app.includes('· Church presenter'));
  ok('update notice uses Daystar', app.includes('A newer version of Daystar is ready'));
  ok('launcher uses Daystar', bat.includes('title Daystar') && !bat.includes('Church presenter'));
  ok('docs renamed', readme.startsWith('# Daystar') && startHere.startsWith('Daystar — start here') &&
     changes.includes('Update — Daystar (Build 2026-12-25 · Daystar)'));
  // saved data must survive the rename untouched
  ok('storage keys unchanged', app.includes("indexedDB.open('church-presenter', 1)") &&
     app.includes("new BroadcastChannel('church-presenter')") &&
     app.includes("kind:'church-presenter-show'"));
  ok('Daystar version everywhere',
     app.includes("const BUILD = 'Build 2026-12-25 · Daystar'") &&
     app.includes("const ASSET_V = '20261225-daystar'") &&
     html.includes('Build 2026-12-25 · Daystar') &&
     sw.includes('church-presenter-v35') && sw.includes('?v=20261225-daystar'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
