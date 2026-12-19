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
ok('storage sync nonce guards BroadcastChannel state', app.includes('bcNonce') && app.includes("via === 'storage'"));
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
  ok('build stamp in HTML and JS agree', html.includes('Build 2026-12-19') && app.includes("const BUILD = 'Build 2026-12-19"));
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
  ok('build stamp moved past media-controls build', !html.includes('media controls'));
  ok('docs mention backdrop replace/delete', readme.includes('⇄') && startHere.includes('replace it'));
}

// ---------- Timer only screen + screen picker ----------
{
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  ok('Timer only in SHOWS (dropdown choice)', app.includes("timer:'Timer only (countdown only)'"));
  ok('stage view choice unchanged', app.includes("stage:'Stage view (clock, timer, now & next)'"));
  ok('timer-only layer in stage DOM', app.includes('class="timeronly"') && app.includes('class="big-tmr"'));
  ok('timer role hides every other layer', css.includes('.stage.timerrole>:not(.timeronly){display:none!important}') && css.includes('.stage.timerrole>.timeronly{display:grid}'));
  ok('timer countdown huge + centred', css.includes('.timeronly .big-tmr') && css.includes('place-items:center') && css.includes('min(46cqh,25cqw)'));
  ok('timer render pauses media/video, nothing behind', app.includes("if (role === 'timer')") && app.includes('this.media.pause(); this.vid.pause();'));
  ok('picker next to timer controls', html.includes('Show timer on') && html.includes('id="timer-screens"') && html.indexOf('id="tb-timer"') < html.indexOf('id="timer-screens"'));
  ok('picker chips per output with names', app.includes('data-timer-screen="${o.id}"') && app.includes('escH(o.name)'));
  ok('picker remembers previous show per output, persisted', app.includes("store.get('timerPrev', {})") && app.includes("store.set('timerPrev', timerPrev)") && app.includes('timerPrev[o.id] = cleanPrevShow(cur, o)'));
  ok('untick restores previous show', app.includes('cleanPrevShow(timerPrev[o.id], o)'));
  ok('dropdown + picker sync both ways', app.includes("if (e.target.matches('[data-lay]')) setOutputShow(o, e.target.value);") && app.includes("c.checked = S.layout[c.dataset.timerScreen] === 'timer'"));
  ok('picker redrawn on build/rename', (app.match(/drawTimerScreens\(\)/g) || []).length >= 3);
  ok('sync state carries layout + timer', app.includes('layout:S.layout') && app.includes('timer:S.timer'));
  ok('timer ticks every second for stage + timer roles', app.includes("st.role === 'stage' || st.role === 'timer'"));
  // colour thresholds + formatting (real functions from app.js)
  const grab = name => { const i = app.indexOf('function ' + name); const j = app.indexOf('\n}', i); return app.slice(i, j + 2); };
  const sb = {}; vm.createContext(sb);
  vm.runInContext(grab('timerClass'), sb);
  eq('timer colour: normal at 30:00', sb.timerClass(1800), '');
  eq('timer colour: normal at 5:00', sb.timerClass(300), '');
  eq('timer colour: amber under 5 minutes', sb.timerClass(299), 'low');
  eq('timer colour: amber at 0:01', sb.timerClass(1), 'low');
  eq('timer colour: red at zero', sb.timerClass(0), 'over');
  eq('timer colour: red in overtime', sb.timerClass(-83), 'over');
  ok('overtime counts up with + (existing fmt)', app.includes("const fmt = s => (s < 0 ? '+' : '')"));
  ok('low/over colours in CSS', css.includes('.timeronly .big-tmr.low') && css.includes('.timeronly .big-tmr.over'));
  ok('build stamp is timer-screen build', html.includes('timer screen') && app.includes("const BUILD = 'Build 2026-12-19 · timer screen'") && app.includes("const ASSET_V = '20261219-timer-screen'"));
  ok('SW cache v18 + versioned assets', sw.includes("church-presenter-v18") && sw.includes("?v=20261219-timer-screen") && html.includes('css/app.css?v=20261219-timer-screen'));
  ok('docs mention Timer only picker', readme.includes('Timer only') && readme.includes('Show timer on') && startHere.includes('Timer only on a screen'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
