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
    add: async f => { store.set(f, new Response('cached:' + f)); },
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res); },
    match: async req => store.get(typeof req === 'string' ? req : req.url),
  };
  let online = true;
  const sandbox = {
    console, URL, Response, Promise,
    location: {origin: 'https://example.test'},
    caches: {
      open: async () => cache,
      keys: async () => [...store.keys()],
      delete: async k => store.delete(k),
      match: async (req) => {
        const key = typeof req === 'string' ? req : new URL(req.url).pathname.replace(/^\//, '');
        return store.get(key) || store.get(req.url);
      },
    },
    fetch: async req => { if (!online) throw new Error('offline'); return new Response('net:' + req.url, {status: 200}); },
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
  ok('SW precaches KJV', store.has('data/kjv.js'));
  ok('SW does not precache ASV (21MB)', !store.has('data/asv.js'));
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
ok('app.js is a classic script, not a module', !html.includes('type="module"') && html.includes('<script defer src="js/app.js"></script>'));
ok('parser.js is a classic deferred script', html.includes('<script defer src="js/parser.js"></script>'));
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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
