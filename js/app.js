// Church presenter: one control window drives three screens (presentation, livestream, middle backdrop).
// Build label shown in the control window so the operator can confirm the latest
// version actually loaded (browsers and the service worker can cache the old one).
// Bump ASSET_V with every release: it cache-busts css/js/data URLs in index.html,
// loadBibleData() and the service worker precache list (keep all three in step).
const BUILD = 'Build 2026-12-25 · review fixes';
const ASSET_V = '20261225-review-fixes';
const $ = id => document.getElementById(id);
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let lastSaveWarnAt = 0;
const store = {
  get(k, d) { try { const v = localStorage.getItem('cp.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  // Returns false when the browser could not keep the value (usually storage
  // full). Callers that promise the operator something was saved MUST check
  // this; a throttled plain-words warning covers the quiet settings saves.
  set(k, v) {
    try { localStorage.setItem('cp.' + k, JSON.stringify(v)); return true; }
    catch (e) {
      const now = Date.now();
      if (!ROLE && now - lastSaveWarnAt > 8000) { lastSaveWarnAt = now;
        status('This browser could not keep that change — its storage is full. Export your show as a file to keep it safe, and delete old shows or songs you no longer need.'); }
      return false;
    }
  }
};
// Outputs: each one is a window (projector, TV, OBS) with its own name and its own content.
// #out-o1 opens output o1. Older links (#left, #main, #right, #twin) still work.
const DEFAULT_OUTPUTS = [{id:'o1', name:'Center wall', show:'center'}, {id:'o2', name:'Livestream', show:'stream'}, {id:'o3', name:'Screen 3 (left side)', show:'presentation'}, {id:'o4', name:'Screen 4 (right side)', show:'presentation'}];
const OLD_HASH = {left:'o3', twin:'o3', main:'o1', right:'o4'};
const HASH = (location.hash.match(/^#(out-\w+|twin|left|main|right|presentation|stream|center)(?:-\d)?$/) || [])[1] || null;
const ROLE = !HASH ? null : HASH.startsWith('out-') ? HASH.slice(4) : OLD_HASH[HASH] || HASH;
const FIXED = ['presentation', 'stream', 'center'];
const SHOWS = {presentation:'Presentation (backdrop + verses)', stream:'Livestream (camera + verses)', overlay:'Lower thirds only, see-through (OBS browser source)', center:'Center wall (backdrop + verse)', stage:'Stage view (clock, timer, now & next)', off:'Black (off)'};
// A saved layout from a build with other show types (e.g. the short-lived
// Timer only screen, removed at the user's request) must never break a
// screen: anything not in SHOWS falls back to a sensible show.
const defaultShowFor = id => { const d = DEFAULT_OUTPUTS.find(x => x.id === id); return d ? d.show : 'presentation'; };
const cleanShow = (v, id) => SHOWS[v] ? v : defaultShowFor(id);
// status line: flashes so a message after a button press is easy to notice
const IS_FILE = location.protocol === 'file:'; // opened by double-clicking index.html
const LAUNCHER_HINT = 'double-click START-WINDOWS.bat in the app folder (START-MAC.command on a Mac, START-LINUX.sh on Linux) and use the http://localhost:8765 page it opens';
// Files kept on this computer (backdrops, media, logo, plan/slide pictures)
// live in IndexedDB. Defined up top so output windows can load a slide's
// background picture themselves when the storage sync path cannot carry it.
const idbFiles = {
  db: null,
  open() { return this.db || (this.db = new Promise((ok, no) => { const r = indexedDB.open('church-presenter', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
  async put(k, v) { try { const d = await this.open(); await new Promise((ok, no) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); return true; } catch (e) { return false; } },
  async del(k) { try { const d = await this.open(); d.transaction('files', 'readwrite').objectStore('files').delete(k); } catch (e) {} },
  async get(k) { try { const d = await this.open(); return await new Promise(ok => { const r = d.transaction('files').objectStore('files').get(k); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch (e) { return null; } }
};
const asFile = (blob, id) => blob ? (blob instanceof File ? blob : new File([blob], id, {type:blob.type, lastModified:0})) : null;

// ---------- upload safety: never put an undecodable file on the screens ----------
// A file the browser cannot decode (an iPhone HEIC photo, an HEVC/.mov video,
// a corrupt download) used to be applied straight away: the picture/video
// layer rendered opaque black over the backdrop, was saved, and came back
// black after every reload. Every upload is now test-opened FIRST; only a
// file that really opens is applied or kept, and a refused file changes
// nothing on the screens.
const uploadFailMsg = (f, kept) => '“' + (f && f.name ? f.name : 'That file') + '” could not be shown here — this browser cannot open that kind of file (phone HEIC photos and some videos do this). ' +
  (kept || 'Nothing changed.') + ' Use a JPG or PNG picture, or an MP4 video.';
// Media is for playable files only. A perfectly good JPG/PNG must not be
// called undecodable just because it was dropped in the wrong place.
function mediaRefusalMsg(files, kept) {
  const list = (files || []).filter(Boolean);
  const names = list.map(f => '“' + (f.name || 'That file') + '”').join(', ');
  const pictures = list.filter(f => /^image\//.test(f.type || '') || /\.(jpe?g|png|gif|webp|bmp|heic|heif)$/i.test(f.name || ''));
  const other = list.filter(f => !pictures.includes(f));
  const parts = [];
  if (pictures.length) parts.push(pictures.map(f => '“' + (f.name || 'That file') + '”').join(', ') +
    (pictures.length === 1 ? ' is a picture, so it was not added to Media. ' : ' are pictures, so they were not added to Media. ') +
    'Media takes videos and audio. For a picture slide, use Plan → + Add → Picture slide, or Looks for a backdrop.');
  if (other.length) parts.push(other.map(f => '“' + (f.name || 'That file') + '”').join(', ') +
    ' could not be played here, so ' + (other.length === 1 ? 'it was' : 'they were') +
    ' not added — use an MP4 video or MP3 audio file.');
  return (parts.join(' ') || ('“' + names + '” was not added.')) + ' ' + (kept || 'Nothing changed.');
}
function probeImage(f) {
  return new Promise(res => {
    if (!f) return res(null);
    let url; try { url = URL.createObjectURL(f); } catch (e) { return res(null); }
    const img = new Image(); let done = false;
    const fin = v => { if (done) return; done = true; clearTimeout(t); try { URL.revokeObjectURL(url); } catch (e) {} res(v); };
    const t = setTimeout(() => fin(null), 20000);
    img.onload = () => fin({w:img.naturalWidth || 0, h:img.naturalHeight || 0});
    img.onerror = () => fin(null);
    img.src = url;
  });
}
function probeMedia(f) {
  return new Promise(res => {
    if (!f) return res(null);
    let url; try { url = URL.createObjectURL(f); } catch (e) { return res(null); }
    const v = document.createElement('video'); let done = false;
    const fin = val => { if (done) return; done = true; clearTimeout(t);
      try { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); } catch (e) {} res(val); };
    const t = setTimeout(() => fin(null), 20000);
    v.preload = 'metadata'; v.muted = true; v.playsInline = true;
    v.onloadedmetadata = () => fin({hasVideo:v.videoWidth > 0 && v.videoHeight > 0, duration:v.duration || 0});
    v.onerror = () => fin(null);
    v.src = url;
  });
}
// Very large phone photos can exhaust a projector PC's memory and decode to
// black. Shrink oversized pictures once, at upload, to a screen-friendly
// size; the shrunk copy is what is shown and kept.
async function shrinkImage(f, info) {
  if (!info || !info.w || /gif|svg/.test(f.type || '')) return f;
  if (Math.max(info.w, info.h) <= 2560 && f.size <= 8 * 1024 * 1024) return f;
  try {
    const bmp = await createImageBitmap(f, {imageOrientation:'from-image'});
    const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    const png = f.type === 'image/png';
    const blob = await new Promise(r => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.87));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], f.name.replace(/\.[^.]+$/, '') + (png ? '.png' : '.jpg'),
      {type:blob.type, lastModified:f.lastModified || Date.now()});
  } catch (e) { return f; }
}
// Returns a displayable picture file (shrunk if oversized), or null.
async function prepareImage(f) {
  if (!f || !/^image\//.test(f.type || '')) return null;
  const info = await probeImage(f);
  if (!info) return null;
  return shrinkImage(f, info);
}
// Backdrop file: a picture, or a video that really has a picture track.
// Returns the file to use, or null (caller keeps the current backdrop).
async function prepareBackdrop(f) {
  if (!f) return null;
  if (/^image\//.test(f.type || '')) return prepareImage(f);
  if (/^video\//.test(f.type || '')) {
    const info = await probeMedia(f);
    return info && info.hasVideo ? f : null;
  }
  return null;
}
const status = (s, action) => { const el = $('status'); if (!el) return; el.textContent = s;
  if (action && s) { const b = document.createElement('button'); b.type = 'button'; b.className = 'status-action';
    b.textContent = action.label; b.onclick = () => action.fn(); el.append(' ', b); }
  el.classList.remove('flash'); void el.offsetWidth; if (s) el.classList.add('flash'); };

const BGS = [
  {n:'Sunrise glory',c:'linear-gradient(125deg,#ff3d6e,#ff8a3d,#ffd23f,#ff5d8f)',a:'#fff3a6'},
  {n:'Ocean of grace',c:'linear-gradient(125deg,#00d2ff,#0066ff,#00b3a6,#3a7bd5)',a:'#9ff7ff'},
  {n:'Royal praise',c:'linear-gradient(125deg,#6a11cb,#d4145a,#fbb03b,#8e2de2)',a:'#ffd23f'},
  {n:'Green pastures',c:'linear-gradient(125deg,#11998e,#38ef7d,#a8e063,#0f9b8e)',a:'#fffb9e'},
  {n:'Golden harvest',c:'linear-gradient(125deg,#f7971e,#ffd200,#ff6f00,#ffb347)',a:'#fff'},
  {n:'Pentecost fire',c:'linear-gradient(125deg,#c31432,#ff512f,#f09819,#dd2476)',a:'#ffe066'},
  {n:'Starry night',c:'linear-gradient(125deg,#0f0c29,#302b63,#24243e,#1a2a80)',a:'#ffd23f'},
  {n:'Rainbow promise',c:'linear-gradient(120deg,#ff5e62,#ff9966,#ffe259,#56ab2f,#36d1dc,#5b86e5,#9d50bb)',a:'#fff'},
  {n:'Living water',c:'linear-gradient(125deg,#43cea2,#185a9d,#00c9ff,#92fe9d)',a:'#fffbd5'},
  {n:'Green screen',c:'#00b140',a:'#ffd23f',flat:1},
  {n:'Black',c:'#000',a:'#ffd23f',flat:1},
  {n:'Midnight blue',c:'linear-gradient(125deg,#070d1f,#123a7a,#0ea5e9,#1e3a8a)',a:'#7dd3fc'},
  {n:'Royal purple',c:'linear-gradient(125deg,#2a0a4a,#6d28d9,#c026d3,#4c1d95)',a:'#e9d5ff'},
  {n:'Warm gold',c:'linear-gradient(125deg,#3a2403,#b45309,#f59e0b,#78350f)',a:'#fde68a'},
  {n:'Light morning',c:'linear-gradient(125deg,#fff8e7,#fde8c8,#f9d976,#fff3d6)',a:'#b7791f'}
];

// Themes (Settings): one choice recolours the control window (CSS variables in
// app.css, keyed by <html data-theme>) and the screens (accent, verse box and
// verse text defaults below, plus a matching backdrop preset). A user's own
// verse text/box/title colours in "Look of the screens" still win over these
// defaults. 'default' is exactly the original look.
const THEMES = {
  default:{name:'Original dark', bg:null, accent:null, box:'#0a0a14', boxOp:58, verse:''},
  light:{name:'Light morning', bg:14, accent:'#b7791f', box:'#ffffff', boxOp:86, verse:'#1d2433'},
  midnight:{name:'Midnight blue', bg:11, accent:'#7dd3fc', box:'#081226', boxOp:66, verse:'#ffffff'},
  purple:{name:'Royal purple', bg:12, accent:'#e9d5ff', box:'#1c0b33', boxOp:66, verse:'#ffffff'},
  gold:{name:'Warm gold', bg:13, accent:'#fde68a', box:'#241703', boxOp:66, verse:'#fff7e0'}
};
function cleanTheme(v) { return Object.prototype.hasOwnProperty.call(THEMES, v) ? v : 'default'; }
const themeOf = v => THEMES[cleanTheme(v)];

// Overlays (Looks): finishing touches drawn above the backdrop/media but
// below verse/slide text (the clock and timer pills sit in a corner above
// the text so they stay readable). The finishing touches are OFF by
// default; the timer overlay is ON by default, as requested, so starting
// the sermon timer puts the countdown over the backdrop straight away.
// The see-through overlay output never gets any of them (it must stay
// transparent for OBS).
const OVL_DEFAULT = {
  vignette:{on:false, intensity:55},
  clock:{on:false, date:true, pos:'top-right', size:100},
  timer:{on:true, pos:'top-right', size:100, screens:{presentation:true, center:true}},
  scrimBottom:{on:false, intensity:55},
  scrimTop:{on:false, intensity:40},
  glow:{on:false, intensity:40},
  screens:{presentation:true, center:true, stream:false, stage:false}
};
function cleanOverlays(v) {
  const src = v && typeof v === 'object' ? v : {};
  const layer = (d, x) => ({on:!!(x && x.on), intensity:Math.max(0, Math.min(100, x && x.intensity != null ? +x.intensity || 0 : d.intensity))});
  const c = src.clock && typeof src.clock === 'object' ? src.clock : {};
  const t = src.timer && typeof src.timer === 'object' ? src.timer : {};
  const ts = t.screens && typeof t.screens === 'object' ? t.screens : {};
  const sc = src.screens && typeof src.screens === 'object' ? src.screens : {};
  const corner = p => ['top-left','top-right','bottom-left','bottom-right'].includes(p) ? p : 'top-right';
  return {
    vignette:layer(OVL_DEFAULT.vignette, src.vignette),
    clock:{on:!!c.on, date:c.date !== false, pos:corner(c.pos),
      size:Math.max(60, Math.min(200, +c.size || 100))},
    // countdown pill over the backdrop displays; on unless switched off,
    // and only ever on Presentation / Center wall (never livestream,
    // lower thirds, stage view or black)
    timer:{on:t.on !== false, pos:corner(t.pos),
      size:Math.max(60, Math.min(200, +t.size || 100)),
      screens:{presentation:ts.presentation !== false, center:ts.center !== false}},
    scrimBottom:layer(OVL_DEFAULT.scrimBottom, src.scrimBottom),
    scrimTop:layer(OVL_DEFAULT.scrimTop, src.scrimTop),
    glow:layer(OVL_DEFAULT.glow, src.glow),
    screens:{presentation:sc.presentation !== false, center:sc.center !== false, stream:!!sc.stream, stage:!!sc.stage}
  };
}
// Which screens an overlay layer may appear on. The see-through overlay
// output (alpha) is always excluded; Stage view has its own clock, so the
// clock overlay is never duplicated there.
function overlayApplies(ovl, role, alpha) {
  if (alpha || role === 'off') return false;
  const o = cleanOverlays(ovl);
  return !!o.screens[role];
}
// Sermon timer state, repaired so a malformed saved/synced value can never
// render as NaN or a stuck countdown. `end` is the wall-clock finish time
// while running; `left` is the frozen remainder while paused.
// Timer minutes from the top-bar box: a plain number of minutes, 1..600.
// Anything else (letters, 0, negative) is rejected so the operator hears
// about it instead of silently getting 30:00 or instant overtime.
function parseTimerMinutes(v) {
  const t = String(v == null ? '' : v).trim();
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = parseFloat(t);
  return n >= 1 && n <= 600 ? n : null;
}
function cleanTimer(v) {
  const t = v && typeof v === 'object' ? v : {};
  const num = x => Number.isFinite(+x) ? +x : 0;
  return {end:num(t.end), left:num(t.left), running:!!t.running && num(t.end) > 0, started:!!t.started || !!t.running};
}
// The countdown overlay: only while the timer is actually running (pause,
// stop or reset hides it), only on the backdrop displays the operator
// picked, and never on the livestream, the see-through lower thirds,
// stage view (which keeps its own clock + timer + now/next) or black.
function timerOverlayApplies(ovl, role, alpha, timer) {
  if (alpha || !timer || !cleanTimer(timer).running) return false;
  const t = cleanOverlays(ovl).timer;
  return t.on && !!t.screens[role];
}

// Slide designs: full-screen, flyer-style looks for announcement slides and
// Plan text slides (original CSS artwork — layered gradients and glows, no
// external pictures). The design fills the whole screen with huge headline
// type; the livestream keeps a lower-third in the design's accent colours,
// and 'classic' keeps the old centred panel for anyone who prefers it.
// An operator's own picture can sit behind any design (darkened for
// readability). Design colours win for the slide; the UI theme is unchanged.
const SLIDE_DESIGNS = [
  {id:'blue', name:'Blue worship', accent:'#38bdf8', accent2:'#2563eb',
   bg:'radial-gradient(circle at 82% 12%,rgba(56,189,248,.55),transparent 46%),radial-gradient(circle at 12% 88%,rgba(37,99,235,.5),transparent 52%),linear-gradient(135deg,#04122e 0%,#0a2a63 48%,#06204d 78%,#020a1e 100%)'},
  {id:'fire', name:'Fire & glory', accent:'#ffb020', accent2:'#ff5a1f',
   bg:'radial-gradient(circle at 18% 82%,rgba(255,190,40,.75),transparent 42%),radial-gradient(circle at 85% 18%,rgba(255,90,31,.55),transparent 48%),linear-gradient(135deg,#2b0600 0%,#7a1500 42%,#c33d00 72%,#3d0a00 100%)'},
  {id:'gold', name:'Royal gold', accent:'#f5c542', accent2:'#b45309',
   bg:'radial-gradient(circle at 50% -10%,rgba(245,197,66,.5),transparent 52%),radial-gradient(circle at 88% 92%,rgba(180,83,9,.55),transparent 50%),linear-gradient(140deg,#170d00 0%,#3a2403 45%,#6b4206 75%,#140a00 100%)'},
  {id:'midnight', name:'Midnight', accent:'#a5b4fc', accent2:'#6366f1',
   bg:'radial-gradient(circle at 78% 16%,rgba(165,180,252,.4),transparent 44%),radial-gradient(circle at 10% 90%,rgba(99,102,241,.45),transparent 52%),linear-gradient(135deg,#030712 0%,#111827 50%,#1e1b4b 82%,#02040a 100%)'},
  {id:'teal', name:'Fresh teal', accent:'#2ee6c5', accent2:'#0d9488',
   bg:'radial-gradient(circle at 84% 14%,rgba(46,230,197,.45),transparent 46%),radial-gradient(circle at 10% 86%,rgba(13,148,136,.55),transparent 52%),linear-gradient(135deg,#01211c 0%,#064e43 48%,#0a6b5c 78%,#01120f 100%)'},
  {id:'purple', name:'Celebration purple', accent:'#f0abfc', accent2:'#a21caf',
   bg:'radial-gradient(circle at 82% 12%,rgba(240,171,252,.45),transparent 46%),radial-gradient(circle at 12% 90%,rgba(162,28,175,.55),transparent 52%),linear-gradient(135deg,#1c0533 0%,#4c1d95 48%,#701a75 80%,#12021f 100%)'},
  {id:'bw', name:'Blue & white', accent:'#7dd3fc', accent2:'#ffffff',
   bg:'radial-gradient(circle at 88% 8%,rgba(125,211,252,.5),transparent 42%),radial-gradient(circle at 6% 96%,rgba(37,99,235,.55),transparent 50%),linear-gradient(120deg,#02163d 0%,#063a8f 52%,#0a56c4 82%,#03245e 100%)'},
  {id:'bwlight', name:'White & blue', accent:'#0a56c4', accent2:'#38bdf8',
   bg:'radial-gradient(circle at 90% 6%,rgba(56,189,248,.35),transparent 44%),radial-gradient(circle at 4% 98%,rgba(10,86,196,.22),transparent 52%),linear-gradient(125deg,#ffffff 0%,#eaf4ff 55%,#cfe6ff 100%)'},
  {id:'speaker', name:'Ministering tonight', accent:'#7dd3fc', accent2:'#ffffff',
   bg:'radial-gradient(circle at 92% 10%,rgba(125,211,252,.45),transparent 40%),linear-gradient(105deg,#02163d 0%,#063a8f 58%,#0a56c4 100%)'},
  {id:'sermon', name:'Sermon title', accent:'#bae6fd', accent2:'#ffffff',
   bg:'radial-gradient(circle at 50% 115%,rgba(56,189,248,.55),transparent 55%),linear-gradient(180deg,#010d29 0%,#063a8f 70%,#0a56c4 100%)'},
  {id:'classic', name:'Classic panel', accent:'#7dd3fc', accent2:'#0a56c4',
   bg:'radial-gradient(circle at 88% 8%,rgba(125,211,252,.45),transparent 42%),linear-gradient(125deg,#02163d 0%,#063a8f 58%,#0a56c4 100%)'}
];
const designOf = id => SLIDE_DESIGNS.find(d => d.id === id) || null;
function cleanDesign(v, fallback) {
  if (designOf(v)) return v;
  return designOf(fallback) ? fallback : 'blue';
}
// Where a designed slide's background comes from: the design's own artwork,
// the service backdrop chosen in Looks (slides follow it live, video and
// all), or the operator's uploaded picture. Old saves with a picture but no
// source keep showing that picture.
const BG_SRCS = [
  'design', 'service', 'upload'
];
function cleanBgSrc(v, imgId) {
  if (BG_SRCS.includes(v)) return v;
  return imgId ? 'upload' : 'design';
}
// Sensible default design from the words on the slide, so old saved
// announcements and plan items (no design saved) open in a fitting look.
function guessDesign(title, tpl) {
  const t = String(title || '').toLowerCase();
  if (/offering|giving|tithe|thanksgiving|harvest/.test(t)) return 'gold';
  if (/prayer|vigil|intercession/.test(t)) return 'purple';
  if (/youth|young|teen/.test(t)) return 'teal';
  if (/birthday|celebrat|anniversary|wedding/.test(t)) return 'purple';
  if (/revival|fire|glory|power|pentecost/.test(t)) return 'fire';
  if (/ministering/.test(t)) return 'speaker';
  if (/bible study|teaching|class/.test(t)) return 'bw';
  return cleanDesign(tpl, 'blue');
}
// Headline with the last word picked out in the accent treatment, flyer-style.
function accentTitle(title) {
  // A long headline can be broken by hand with " / " (or a saved line break),
  // so auto-fit does not have to shrink it as hard to make it readable.
  const lines = String(title || '').split(/\n|\s+\/\s+/).map(x => x.trim()).filter(Boolean);
  if (!lines.length) return '';
  return lines.map((line, i) => {
    const words = line.split(/\s+/).filter(Boolean);
    if (i < lines.length - 1 || words.length < 2) return escH(line);
    return escH(words.slice(0, -1).join(' ')) + ' <span class="accword">' + escH(words[words.length - 1]) + '</span>';
  }).join('<br>');
}
// A kicker must never repeat the headline ("YOU ARE WELCOME" over
// "Welcome to our service" reads doubled). If any meaningful kicker word
// already appears in the title, the kicker is dropped — the operator's
// own saved words are never changed.
function cleanKicker(kick, title) {
  const stop = new Set(['you','are','the','a','an','to','of','us','let','with','and','our','your','we','is','it','in','on','for']);
  const stem = w => w.replace(/'s$/, '').replace(/(ing|ed|es|er|s)$/, '');
  const words = t => String(t || '').toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/)
    .filter(w => w && !stop.has(w)).map(stem).filter(w => w.length > 2);
  const titleWords = new Set(words(title));
  if (!kick || words(kick).some(w => titleWords.has(w))) return '';
  return String(kick);
}

// Announcement templates (Notices): ready-made wording. Picking one fills
// the form with sensible starting words and selects its slide design; the
// operator edits, then shows/saves as usual. Saved announcements remember
// their template in `tpl` and their design in `design`; old ones without a
// design get the template's design (or a guessed one) automatically.
const ANN_TEMPLATES = [
  {id:'classic', name:'Blank / classic', design:'classic', kick:'Announcement', accent:'#7dd3fc', accent2:'#0a56c4', title:'', when:'', where:'', details:[]},
  {id:'welcome', name:'Welcome', design:'bw', kick:'Good to see you', accent:'#7dd3fc', accent2:'#ffffff', title:'Welcome!', when:'', where:'', details:["We're glad you're here"]},
  {id:'offering', name:'Offering', design:'gold', kick:'Giving', accent:'#fbbf24', accent2:'#b45309', title:'Offering time', when:'', where:'', details:['Give as the Lord has blessed you','Thank you for your generosity']},
  {id:'prayer', name:'Prayer', design:'purple', kick:'Seeking God together', accent:'#a78bfa', accent2:'#6d28d9', title:'Prayer meeting', when:'Wednesday, 6:30 pm', where:'Main auditorium', details:['Bring a friend','All are welcome']},
  {id:'biblestudy', name:'Bible study', design:'bw', kick:'Digging deep', accent:'#7dd3fc', accent2:'#ffffff', title:'Bible study', when:'Tuesday, 6:30 pm', where:'', details:['Bring your Bible and a notebook','Questions are welcome']},
  {id:'youth', name:'Youth service', design:'teal', kick:'Young and on fire', accent:'#fb7185', accent2:'#e11d48', title:'Youth service', when:'Friday, 5:00 pm', where:'Youth hall', details:['Music, word and fellowship','Invite a friend']},
  {id:'thanksgiving', name:'Thanksgiving', design:'fire', kick:'With grateful hearts', accent:'#f59e0b', accent2:'#92400e', title:'Thanksgiving service', when:'', where:'', details:['Come with your thanksgiving offering','Testimonies are welcome']},
  {id:'event', name:'Special programme', design:'purple', kick:'Mark your calendar', accent:'#34d399', accent2:'#047857', title:'Special programme', when:'', where:'', details:['Ministering: ','Do not miss it']},
  {id:'firsttime', name:'First time with us?', design:'bwlight', kick:'New here', accent:'#38bdf8', accent2:'#0a56c4', title:'First time with us?', when:'', where:'', details:['We would love to meet you','Please see an usher after the service'], qr:true},
  {id:'nextsteps', name:'Next steps', design:'bwlight', kick:'Grow with us', accent:'#38bdf8', accent2:'#0a56c4', title:'Ready for your next step?', when:'', where:'', details:['Get baptised','Join a group','Become a member','Start serving']},
  {id:'today', name:"Today's message", design:'sermon', kick:"Today's message", accent:'#bae6fd', accent2:'#ffffff', title:'The Good Shepherd', when:'John 10:11', where:'', details:['Ministering: Pastor ']},
  {id:'ministering', name:'Ministering tonight', design:'speaker', kick:'Join us', accent:'#7dd3fc', accent2:'#ffffff', title:'Ministering tonight', when:'Tonight', where:'Main auditorium', details:['Prophet / Pastor — name'], photo:true},
  {id:'events', name:'Upcoming events', design:'bw', kick:'Save the dates', accent:'#7dd3fc', accent2:'#ffffff', title:'Upcoming events', when:'', where:'', details:['21 Nov — Thanksgiving service','04 Dec — Prayer night','20 Dec — Christmas service','24 Dec — Christmas Eve service']},
  {id:'needprayer', name:'Need prayer?', design:'bw', kick:'We are here for you', accent:'#7dd3fc', accent2:'#ffffff', title:'Need prayer?', when:'', where:'', details:['We would love to pray with you','Please see an usher after the service']},
  {id:'giving', name:'Ways to give', design:'bw', kick:'Thank you for giving', accent:'#7dd3fc', accent2:'#ffffff', title:'Ways to give', when:'', where:'', details:['Online — website / transfer','Mobile money — number here','In person — offering basket'], qr:true},
  {id:'saidyes', name:'Said yes to Jesus?', design:'bwlight', kick:'A new beginning', accent:'#38bdf8', accent2:'#0a56c4', title:'Said “yes” to Jesus today?', when:'', where:'', details:['We would love to celebrate with you','Please see an usher — we will help you take your next step'], qr:true},
  {id:'birthday', name:'Birthday / celebration', design:'purple', kick:'Celebration', accent:'#f472b6', accent2:'#be185d', title:'Happy birthday!', when:'', where:'', details:['We celebrate you today','May God bless your new year']}
];
const annTemplate = (id, custom) => ANN_TEMPLATES.find(t => t.id === id) ||
  (Array.isArray(custom) ? custom.find(t => t && t.id === id) : null) || null;
function cleanAnn(a, custom) {
  if (!a || typeof a !== 'object') return null;
  const out = {title:String(a.title || '').slice(0, 200), when:String(a.when || '').slice(0, 120),
    where:String(a.where || '').slice(0, 120),
    details:(Array.isArray(a.details) ? a.details : []).map(x => String(x).slice(0, 200)).filter(Boolean).slice(0, 12)};
  const t = annTemplate(a.tpl, custom);
  if (t && t.id !== 'classic') out.tpl = t.id;
  out.design = cleanDesign(a.design, t ? t.design : guessDesign(out.title));
  if (typeof a.imgId === 'string' && /^[\w:-]+$/.test(a.imgId)) out.imgId = a.imgId;
  if (typeof a.photoId === 'string' && /^[\w:-]+$/.test(a.photoId)) out.photoId = a.photoId;
  if (typeof a.qrId === 'string' && /^[\w:-]+$/.test(a.qrId)) out.qrId = a.qrId;
  out.bgSrc = cleanBgSrc(a.bgSrc, out.imgId);
  return out;
}
// Pure decision for the "update ready" notice, kept separate so it is testable:
// never announce the very first install, and never announce twice in a session
// (which is what would turn an auto-reload into a reload loop).
function updateNoticeDecision(state) {
  if (!state || !state.hadController || state.shown) return 'none';
  return 'show';
}

// Validate/repair saved sermon points. Anything that is not a numbered point
// with real text is dropped, so a damaged save can never put the word
// "undefined" on the screens or in the list.
function cleanPoints(v) {
  const out = {topic:'', items:[]};
  if (!v || typeof v !== 'object') return out;
  out.topic = typeof v.topic === 'string' ? v.topic.slice(0, 200) : '';
  const byN = new Map();
  for (const x of (Array.isArray(v.items) ? v.items : [])) {
    if (!x || typeof x !== 'object') continue;
    const n = Math.round(+x.n), text = typeof x.text === 'string' ? x.text.trim().slice(0, 300) : '';
    if (n >= 1 && n <= 20 && text) byN.set(n, {n, text});
  }
  out.items = [...byN.values()].sort((a, b) => a.n - b.n);
  return out;
}

// Duplicate output names make it easy to open the wrong window. Names are
// compared without case or extra spaces; the operator's words are kept and
// warned about rather than silently renamed.
function duplicateOutputNames(outputs) {
  const seen = new Map(), dup = new Map();
  for (const o of (Array.isArray(outputs) ? outputs : [])) {
    const name = String((o && o.name) || '').trim().replace(/\s+/g, ' ');
    const key = name.toLowerCase();
    if (!key) continue;
    if (seen.has(key)) dup.set(key, seen.get(key));
    else seen.set(key, name);
  }
  return dup;
}
// A recent live announcement/slide/verse is restored after a control-window
// reload, so an accidental refresh mid-service does not blank the screens.
// Only validated, file-free state is accepted, and only for two hours: an
// old slide must never reappear by surprise at the next service. Blackout,
// media playback, ticker, alert and timer are deliberately not restored.
function cleanLiveState(v, now) {
  if (!v || typeof v !== 'object') return null;
  const at = +v.at || 0, t = now == null ? Date.now() : now;
  if (!at || at > t + 60000 || t - at > 2 * 60 * 60 * 1000) return null;
  const out = {at, next:String(v.next || '').slice(0, 300)};
  if (v.cur && Number.isInteger(v.cur.si) && Number.isInteger(v.cur.ii) && Number.isInteger(v.cur.k) &&
      v.cur.si >= 0 && v.cur.ii >= 0 && v.cur.k >= 0) out.cur = {si:v.cur.si, ii:v.cur.ii, k:v.cur.k};
  if (v.annShow && v.ann && typeof v.ann === 'object' && String(v.ann.title || '').trim()) {
    out.annShow = true;
    out.ann = {title:String(v.ann.title).slice(0, 200), when:String(v.ann.when || '').slice(0, 120),
      where:String(v.ann.where || '').slice(0, 120),
      details:(Array.isArray(v.ann.details) ? v.ann.details : []).map(x => String(x).slice(0, 200)).filter(Boolean).slice(0, 12)};
    if (typeof v.ann.tpl === 'string' && /^[\w-]+$/.test(v.ann.tpl)) out.ann.tpl = v.ann.tpl;
    if (designOf(v.ann.design)) out.ann.design = v.ann.design;
    for (const k of ['imgId','photoId','qrId']) if (typeof v.ann[k] === 'string' && /^[\w:-]+$/.test(v.ann[k])) out.ann[k] = v.ann[k];
    out.ann.bgSrc = cleanBgSrc(v.ann.bgSrc, out.ann.imgId);
    return out;
  }
  if (v.slideShow && v.slide && typeof v.slide === 'object' &&
      ['text','song','notes','image','point','points'].includes(v.slide.kind)) {
    out.slideShow = true;
    out.slide = {title:String(v.slide.title || '').slice(0, 200),
      lines:(Array.isArray(v.slide.lines) ? v.slide.lines : []).map(x => String(x).slice(0, 500)).slice(0, 40),
      kind:v.slide.kind, kicker:String(v.slide.kicker || '').slice(0, 120),
      label:String(v.slide.label || '').slice(0, 80)};
    if (designOf(v.slide.design)) out.slide.design = v.slide.design;
    for (const k of ['imgId','photoId','qrId']) if (typeof v.slide[k] === 'string' && /^[\w:-]+$/.test(v.slide[k])) out.slide[k] = v.slide[k];
    if (typeof v.slide.tpl === 'string' && /^[\w-]+$/.test(v.slide.tpl)) out.slide.tpl = v.slide.tpl;
    out.slide.bgSrc = cleanBgSrc(v.slide.bgSrc, out.slide.imgId);
    return out;
  }
  if (v.show && v.verse && typeof v.verse === 'object' && Array.isArray(v.verse.parts) && v.verse.parts.length) {
    const parts = v.verse.parts.slice(0, 176).map(p => Array.isArray(p) && Number.isFinite(+p[0])
      ? [+p[0], String(p[1] || '').slice(0, 2000)] : null).filter(Boolean);
    if (!parts.length || !String(v.verse.ref || '').trim()) return null;
    out.show = true;
    out.verse = {b:+v.verse.b || 0, ch:+v.verse.ch || 1, v1:+v.verse.v1 || parts[0][0],
      v2:v.verse.v2 == null ? null : +v.verse.v2, ref:String(v.verse.ref).slice(0, 120),
      pageRefs:(Array.isArray(v.verse.pageRefs) ? v.verse.pageRefs : []).map(x => String(x).slice(0, 120)).slice(0, 88),
      page:Math.max(0, Math.min(87, +v.verse.page || 0)), parts,
      parts2:Array.isArray(v.verse.parts2) ? v.verse.parts2.slice(0, 176).map(p => Array.isArray(p) ? [+p[0], String(p[1] || '').slice(0, 2000)] : null).filter(Boolean) : null,
      ver:String(v.verse.ver || 'KJV').slice(0, 12), ver2:String(v.verse.ver2 || '').slice(0, 12),
      key:String(v.verse.key || '').slice(0, 80)};
    if (designOf(v.verse.design)) out.verse.design = v.verse.design;
    if (typeof v.verse.imgId === 'string' && /^[\w:-]+$/.test(v.verse.imgId)) out.verse.imgId = v.verse.imgId;
    out.verse.bgSrc = cleanBgSrc(v.verse.bgSrc, out.verse.imgId);
    return out;
  }
  return null;
}
// Plan verse reference resolution. The reference box wins when it contains a
// real reference; a title that is itself a reference is used when the box is
// blank or unreadable. A mismatch is reported instead of silently showing a
// different verse from the one named in the plan.
function planVerseRef(it, parser) {
  if (!it || !parser) return {ref:null, source:'', mismatch:false, textRef:null, titleRef:null};
  const read = value => {
    const text = String(value || '').trim();
    if (!text) return null;
    const refs = parser.detect(text, 'typed', true).refs;
    return refs.length ? refs[refs.length - 1] : null;
  };
  const textRef = read(it.text), titleRef = read(it.title);
  return {ref:textRef || titleRef, source:textRef ? 'text' : titleRef ? 'title' : '',
    mismatch:!!(textRef && titleRef && textRef.key !== titleRef.key), textRef, titleRef};
}

// Scripture size/position for the center + presentation screens (NOT the
// livestream, which keeps its smaller lower-third/side sizing). size is a
// percentage on top of the overall/per-output text sizes; h/v place the verse
// panel, x/y are fine offsets in screen-width/height units (cqw/cqh).
const SCR_DEFAULT = {size:100, h:'center', v:'middle', x:0, y:0};
function cleanScr(v) {
  const d = {...SCR_DEFAULT, ...(v && typeof v === 'object' ? v : {})};
  d.size = Math.max(60, Math.min(200, +d.size || 100));
  if (!['left','center','right'].includes(d.h)) d.h = 'center';
  if (!['top','middle','bottom'].includes(d.v)) d.v = 'middle';
  d.x = Math.max(-25, Math.min(25, +d.x || 0));
  d.y = Math.max(-25, Math.min(25, +d.y || 0));
  return d;
}
// Migrate the old left/right/bottom verse position into the new controls.
const scrSaved = store.get('scripture', null);
const scrStart = scrSaved ? cleanScr(scrSaved)
  : cleanScr({h:store.get('pos','left') === 'right' ? 'right' : 'center',
              v:store.get('pos','left') === 'lower' ? 'bottom' : 'middle'});
// A verse range is shown a page at a time: at most 2 verses per page, so the
// text stays big instead of being squeezed. Works in output windows too
// (they have no Bible data, so page references are precomputed in makeVerse).
function versePageOf(v) {
  const parts = (v && v.parts) || [], pages = Math.max(1, Math.ceil(parts.length / 2));
  const page = Math.max(0, Math.min(pages - 1, (v && v.page) || 0));
  return {page, pages,
    ref:(v && v.pageRefs && v.pageRefs[page]) || (v && v.ref) || '',
    parts:parts.slice(page * 2, page * 2 + 2),
    parts2:v && v.parts2 ? v.parts2.slice(page * 2, page * 2 + 2) : null};
}


// Song lyrics -> slides. A blank line starts a new slide, and so does a
// section label on its own line: [Verse 1], [Chorus], [Bridge], "Chorus:" …
// The label travels with the slide for the operator/stage view; it is never
// part of the lyric lines shown to the congregation.
function parseSongSlides(text, title) {
  const slides = [];
  let label = '', buf = [];
  const flush = () => {
    const ls = buf.map(x => x.trim()).filter(Boolean);
    if (ls.length) slides.push({title:title || '', lines:ls, label});
    buf = [];
  };
  const pretty = raw => raw.trim().replace(/\s+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    const bracket = line.match(/^\[(.+)\]$/);
    const named = line.match(/^(verse|chorus|bridge|pre[- ]?chorus|intro|outro|tag|ending|refrain|interlude)(\s+\d+)?\s*[:.]?$/i);
    if (bracket || named) { flush(); label = pretty(bracket ? bracket[1] : named[1] + (named[2] || '')); continue; }
    if (!line) { flush(); label = ''; continue; }
    buf.push(line);
  }
  flush();
  return slides;
}
// Validate/repair a saved or imported plan so old data and show files can
// never break the console. Returns null when there is no usable plan.
function cleanPlanData(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sections)) return null;
  const TYPES_OK = ['text','song','notes','image','verse','ann'];
  const sections = raw.sections.slice(0, 40).map(sec => ({
    name:String((sec && sec.name) || 'Section').slice(0, 80),
    items:(sec && Array.isArray(sec.items) ? sec.items : []).slice(0, 200).map(it => {
      if (!it || typeof it !== 'object') return null;
      const type = TYPES_OK.includes(it.type) ? it.type : 'text';
      const out = {id:typeof it.id === 'string' && /^[\w-]+$/.test(it.id) ? it.id : '',
        type, title:String(it.title || '').slice(0, 200), text:String(it.text || '').slice(0, 20000)};
      if (typeof it.imgId === 'string' && /^[\w-]+$/.test(it.imgId)) out.imgId = it.imgId;
      if (typeof it.photoId === 'string' && /^[\w:-]+$/.test(it.photoId)) out.photoId = it.photoId;
      if (typeof it.qrId === 'string' && /^[\w:-]+$/.test(it.qrId)) out.qrId = it.qrId;
      if (typeof it.songId === 'string' && /^[\w-]+$/.test(it.songId)) out.songId = it.songId;
      if (typeof it.tpl === 'string' && /^[\w-]+$/.test(it.tpl)) out.tpl = it.tpl;
      if (designOf(it.design)) out.design = it.design;
      if (BG_SRCS.includes(it.bgSrc)) out.bgSrc = it.bgSrc;
      return out;
    }).filter(Boolean)
  }));
  const out = {sections}; // zero sections is a valid, empty plan
  if (typeof raw.name === 'string' && raw.name.trim()) out.name = raw.name.trim().slice(0, 120);
  return out;
}
function ensurePlanIds(plan) {
  const used = new Set();
  for (const sec of plan.sections) for (const it of sec.items) {
    if (!it.id || used.has(it.id)) it.id = 'i' + Math.random().toString(36).slice(2, 9);
    used.add(it.id);
  }
  return plan;
}

// ---------- shared state: the control window owns it, screens mirror it ----------
const S = {
  verse:null, show:false, pos:store.get('pos','left'),
  ann:null, annShow:false, annBg:null, annCustom:store.get('annTemplates', []),
  bg:{kind:'preset',i:store.get('bg',0)}, streamBg:store.get('streamBg','camera'),
  media:{file:null,playing:false,t:0}, mediaOn:store.get('mediaOn',{presentation:true,center:true,stream:true}), mverse:false,
  caps:store.get('caps',false), capsOn:store.get('capsOn',{presentation:false,stream:true}), caption:'',
  streamVerse:store.get('streamVerse','side'), ver:store.get('ver','KJV'), ver2:store.get('ver2',''),
  look:store.get('look', {}), theme:cleanTheme(store.get('theme', 'default')), overlays:cleanOverlays(store.get('overlays', null)), scr:scrStart, textSize:store.get('textSize', 100), outSize:store.get('outSize', {}), outputs:store.get('outputs', DEFAULT_OUTPUTS.map(({id, name}) => ({id, name}))), layout:store.get('layout3', Object.fromEntries(DEFAULT_OUTPUTS.map(o => [o.id, o.show]))), topStrip:store.get('topStrip',true),
  slide:null, slideShow:false, black:false, logoShow:false, logo:null, ticker:'', tickerOn:false, alert:'', timer:{end:0, left:30 * 60, running:false}, next:'', captionTr:''
};
// Stored output ids are interpolated into HTML attributes and element ids, so keep
// only safe ids (app-generated ids already look like this); repair anything else.
if (!Array.isArray(S.outputs) || !S.outputs.length) S.outputs = DEFAULT_OUTPUTS.map(({id, name}) => ({id, name}));
{ const used = new Set();
  S.outputs = S.outputs.map((o, i) => {
    let id = o && typeof o.id === 'string' && /^[\w-]+$/.test(o.id) ? o.id : 'o' + (i + 1);
    while (used.has(id)) id += 'x';
    used.add(id);
    return {...o, id, name:String((o && o.name) || 'Output')};
  }); }
// Migrate saved layouts: a screen left on the removed Timer only type goes
// back to what it showed before that (remembered in cp.timerPrev), or to its
// default show. Unknown show types get the same treatment.
{ const prev = store.get('timerPrev', {});
  let migrated = false;
  if (!S.layout || typeof S.layout !== 'object' || Array.isArray(S.layout)) { S.layout = {}; migrated = true; }
  for (const o of S.outputs) {
    if (!SHOWS[S.layout[o.id]]) {
      const back = prev && typeof prev === 'object' ? prev[o.id] : null;
      S.layout[o.id] = SHOWS[back] ? back : defaultShowFor(o.id);
      migrated = true;
    }
  }
  if (migrated) store.set('layout3', S.layout);
  try { localStorage.removeItem('cp.timerPrev'); } catch (e) {} }
document.documentElement.dataset.theme = cleanTheme(S.theme);
let chan = null; try { chan = 'BroadcastChannel' in window ? new BroadcastChannel('church-presenter') : null; } catch (e) {} // may be unavailable on file://
const shared = () => ({verse:S.verse,show:S.show,pos:S.pos,ann:S.ann,annShow:S.annShow,annBg:S.annBg,annCustom:S.annCustom,
  bg:S.bg && S.bg.kind === 'file' ? {...S.bg, id:(S.bg.file && S.bg.file._id) || S.bg.id || '',
    name:S.bg.file ? S.bg.file.name : S.bg.name || '', type:S.bg.file ? S.bg.file.type : S.bg.type || '',
    rev:(S.bg.file && S.bg.file._rev) || S.bg.rev || 0} : S.bg,
  streamBg:S.streamBg,
  media:{...S.media, id:(S.media.file && S.media.file._id) || S.media.id || '',
    name:S.media.file ? S.media.file.name : S.media.name || '',
    type:S.media.file ? S.media.file.type : S.media.type || '',
    hasVideo:S.media.file ? S.media.file._hasVideo : S.media.hasVideo},
  mediaOn:S.mediaOn,mverse:S.mverse,caps:S.caps,capsOn:S.capsOn,caption:S.caption,layout:S.layout,outputs:S.outputs,look:S.look,theme:cleanTheme(S.theme),overlays:cleanOverlays(S.overlays),scr:S.scr,textSize:S.textSize,outSize:S.outSize,topStrip:S.topStrip,streamVerse:S.streamVerse,slide:S.slide,slideShow:S.slideShow,black:S.black,logoShow:S.logoShow,logo:S.logo,logoId:S.logo ? 'logo' : (S.logoId || ''),ticker:S.ticker,tickerOn:S.tickerOn,alert:S.alert,timer:S.timer,next:S.next,captionTr:S.captionTr});
let frozen = false;
// Output sync has two paths. BroadcastChannel is primary (https/localhost, and
// it can carry File objects for videos/backgrounds/logo). As a fallback — the
// best chance on file://, where BroadcastChannel may not link windows — the
// control window also writes a JSON copy of the state to localStorage, and
// output windows listen for 'storage' events. Files cannot go through JSON,
// so the stored copy drops the File objects but keeps their IndexedDB ids,
// and output windows load the exact same backdrop/media/logo/picture files
// themselves. Every send carries a sequence number: the two paths can
// deliver out of order, and an older copy must never overwrite a newer one
// (that left a presenting screen on verse page 1 with a preset gradient
// while the control preview showed page 2 over the uploaded backdrop).
// Outputs also report the sequence they last applied in their hello, so the
// control window re-sends whenever a screen is behind — divergence cannot
// stick until the next change.
const WIN_ID = Math.random().toString(36).slice(2);
const WIN_START = Date.now();
const SYNC_STATE_KEY = 'cp.sync.state', SYNC_HELLO_KEY = 'cp.sync.hello';
let syncSeq = 0;
const syncStore = {
  get(k) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch (e) { // output windows may stop following through storage
      const now = Date.now();
      if (!ROLE && now - lastSaveWarnAt > 8000) { lastSaveWarnAt = now;
        status('Browser storage is full, so output windows may not follow through storage. Export your show as a file and delete old shows or songs you no longer need.'); }
      return false; } }
};
function sharedForStorage() {
  let s;
  try { s = JSON.parse(JSON.stringify(shared(), (k, v) => (typeof Blob !== 'undefined' && v instanceof Blob) ? null : v)); } catch (e) { return null; }
  // Keep the identity of every file so outputs resolve the same file from
  // IndexedDB instead of silently falling back to a different backdrop.
  if (s.bg && s.bg.kind === 'file') s.bg = {kind:'file', file:null, id:s.bg.id || '', name:s.bg.name || '', type:s.bg.type || '', rev:s.bg.rev || 0};
  if (s.media) s.media = {file:null, id:s.media.id || '', name:s.media.name || '', type:s.media.type || '',
    hasVideo:s.media.hasVideo, playing:!!s.media.playing, t:s.media.t || 0};
  s.logo = null; // logoShow + logoId stay: the output loads the logo itself
  if (s.annBg) s.annBg = {id:s.annBg.id, file:null};
  if (s.slide) s.slide = {...s.slide, img:null, bgImg:null};
  if (s.verse) s.verse = {...s.verse, bgImg:null};
  return s;
}
// Should an output apply this state copy? `last` is what it last applied
// ({from, seq, at, via}). Same sender: only newer sequences, plus the rich
// BroadcastChannel copy upgrading the stored copy of the same sequence.
// A different sender (control window reloaded) wins only if it is not older.
function syncAccept(msg, last, via) {
  if (!msg || !msg.S || typeof msg.S !== 'object') return false;
  if (!last || !last.from) return true;
  const seq = +msg.seq || 0, from = msg.from || '', at = +msg.at || 0;
  if (from === last.from) {
    if (seq > last.seq) return true;
    return seq === last.seq && via === 'bc' && last.via === 'storage';
  }
  return at >= last.at;
}
// Should the control window re-send after an output's hello? Yes when the
// screen is new, behind the current sequence, following a previous control
// window, or stuck on the stored copy while BroadcastChannel should have
// delivered the rich one (throttled). Never while frozen — holding the
// screens is the point of Freeze.
function syncNeedsResend(hello, winId, seq, now, lastResendAt, isFrozen, winStart) {
  if (isFrozen || !hello) return false;
  // Following a previous control window (it reloaded): take over only if
  // its last state predates this window, so two live control windows do
  // not fight over the screens every few seconds.
  if (hello.from && hello.from !== winId) return (+hello.appliedAt || 0) < (winStart || 0);
  if ((+hello.seq || 0) < seq) return true;
  return hello.via !== 'bc' && seq > 0 && now - (lastResendAt || 0) > 10000;
}
function send(force) {
  if ((frozen && !force) || ROLE) return;
  const msg = {type:'state', seq:++syncSeq, from:WIN_ID, at:Date.now()};
  if (chan) try { chan.postMessage({...msg, S:shared()}); }
    catch (e) { const now = Date.now();
      if (now - lastSaveWarnAt > 8000) { lastSaveWarnAt = now;
        status('A screen update could not be sent directly; screens will follow through browser storage instead.'); } }
  const slim = sharedForStorage();
  if (slim) syncStore.set(SYNC_STATE_KEY, {...msg, S:slim});
}

// ---------- a screen ----------
const fileKey = f => f ? (f._id ? f._id + '|' + (f._rev || 0) + '|' : '') + f.name + '|' + f.size + '|' + f.lastModified : '';
const revokeUrl = f => { const k = fileKey(f); if (urls[k]) { try { URL.revokeObjectURL(urls[k]); } catch (e) {} delete urls[k]; } };
const urls = {};
const urlFor = f => urls[fileKey(f)] || (urls[fileKey(f)] = URL.createObjectURL(f));

// Resolve a file kept in IndexedDB by its key ('bg:<id>', 'm:<id>', 'logo',
// or a slide picture id). Output windows use this when the storage sync
// path could not carry the File itself, so they show the exact same
// backdrop/media/logo/picture as the control preview. A miss retries with
// backoff — the control window may still be saving a just-uploaded file —
// instead of giving up and silently showing a different background.
const idbFileCache = {};
function idbFile(key, file, stage) {
  if (!key) return file || null;
  let e = idbFileCache[key];
  if (!e) e = idbFileCache[key] = {file:null, tries:0, lastTry:0, waiting:new Set()};
  if (file) { e.file = file; e.tries = 0; return file; }
  if (e.file) return e.file;
  if (stage) e.waiting.add(stage);
  const now = Date.now();
  if (!e.loading && e.tries < 12 && now - e.lastTry > Math.min(8000, 400 * Math.pow(2, e.tries))) {
    e.loading = true; e.lastTry = now; e.tries++;
    idbFiles.get(key).then(b => { e.loading = false;
      const f = asFile(b, key);
      if (f) { e.file = f; e.tries = 0;
        for (const st of [...e.waiting]) { e.waiting.delete(st); try { st.render(); } catch (err) {} } }
      else if (e.tries < 12) setTimeout(() => { for (const st of [...e.waiting]) idbFile(key, null, st); }, 600);
    }).catch(() => { e.loading = false; });
  }
  return null;
}
const slidePic = (id, file, stage) => idbFile(id, file, stage);
// The full-screen background behind a designed slide/announcement/verse.
// One layer for every kind, so the background source (design artwork,
// service backdrop, uploaded picture) behaves the same everywhere. The
// service backdrop itself is already rendered behind everything, so that
// source is just a readability scrim here — changing the backdrop in Looks
// (preset, picture or moving video) updates these slides live.
function currentDesignLayer(role, alpha, hideForMedia) {
  if (alpha || role === 'stream' || role === 'stage' || hideForMedia) return null;
  let d = null;
  if (S.annShow && S.ann) {
    const t = annTemplate(S.ann.tpl, S.annCustom);
    d = {design:cleanDesign(S.ann.design, t ? t.design : guessDesign(S.ann.title)),
      bgSrc:cleanBgSrc(S.ann.bgSrc, S.ann.imgId), imgId:S.ann.imgId || '',
      file:S.annBg && S.annBg.id === S.ann.imgId ? S.annBg.file : null};
  } else if (S.slideShow && S.slide && S.slide.design &&
      ['text','song','notes','point','points'].includes(S.slide.kind)) {
    d = {design:cleanDesign(S.slide.design), bgSrc:cleanBgSrc(S.slide.bgSrc, S.slide.imgId),
      imgId:S.slide.imgId || '', file:S.slide.bgImg || null};
  } else if (S.show && S.verse && S.verse.design) {
    if (role === 'center' && !S.topStrip) return null;
    d = {design:cleanDesign(S.verse.design), bgSrc:cleanBgSrc(S.verse.bgSrc, S.verse.imgId),
      imgId:S.verse.imgId || '', file:S.verse.bgImg || null};
  }
  if (!d) return null;
  if (d.design === 'classic' && d.bgSrc === 'design') return null; // old panel over the backdrop
  return d;
}
class Stage {
  constructor(root, role, opts = {}) {
    this.root = root; this.fixedRole = role; this.pos = opts.pos || null; this.preview = !!opts.preview; this.sample = !!opts.sample; this.master = false;
    root.innerHTML = `<div class="bg"></div><img class="bgimg" alt="" hidden><video class="bgvid" muted loop playsinline hidden></video>
      <video class="cam" muted playsinline autoplay hidden></video><div class="camlabel">Church camera</div>
      <video class="media" playsinline></video><div class="mlabel"></div>
      <div class="designbg" aria-hidden="true"><img class="dbimg" alt="" hidden></div>
      <div class="ovl" aria-hidden="true"><div class="ovl-glow"></div><div class="ovl-scrim-top"></div><div class="ovl-scrim-bottom"></div><div class="ovl-vignette"></div><div class="ovl-clock"><span class="ovl-time"></span><span class="ovl-date"></span></div><div class="ovl-timer"></div></div>
      <div class="verse"><div class="vref"></div><div class="vtxt"></div><div class="vver">KJV</div><div class="vpage"></div></div>
      <div class="ann"><img class="abgimg" alt="" hidden><img class="aphoto" alt="" hidden><div class="adeco" aria-hidden="true"></div><img class="alogo" alt="" hidden><div class="akick">Announcement</div><div class="atitle"></div><div class="ameta"></div><ul class="adet"></ul><img class="aqr" alt="" hidden></div>
      <div class="cap"><span></span></div>
      <div class="slide"><img class="sbgimg" alt="" hidden><img class="simg" alt="" hidden><img class="sphoto" alt="" hidden><div class="spanel"><img class="slogo" alt="" hidden><div class="skick"></div><div class="stitle"></div><div class="sbody"></div><img class="sqr" alt="" hidden></div></div>
      <div class="logo"><img alt=""></div><div class="ticker"><span></span></div><div class="blackout"></div><div class="alertbar"></div>
      <div class="stageview"><div class="clock"><span class="now"></span><span class="tmr"></span></div><div class="cur"></div><div class="nxt"></div></div>`;
    const q = s => root.querySelector(s);
    Object.assign(this, {bgEl:q('.bg'), img:q('.bgimg'), vid:q('.bgvid'), cam:q('.cam'), camlabel:q('.camlabel'), media:q('.media'), mlabel:q('.mlabel'), V:q('.verse'), vref:q('.vref'), vtxt:q('.vtxt'), vpage:q('.vpage'), A:q('.ann'), atitle:q('.atitle'), ameta:q('.ameta'), adet:q('.adet'), cap:q('.cap'), capText:q('.cap span'), ovl:q('.ovl'), ovlClock:q('.ovl-clock'), ovlTime:q('.ovl-time'), ovlDate:q('.ovl-date'), ovlTimer:q('.ovl-timer')});
    this.bgKey = ''; this.mediaKey = ''; this.verseKey = ''; this.annKey = ''; this.slideKey = ''; this.logoKey = ''; this.designBgKey = '';
    Object.assign(this, {DB:q('.designbg'), dbimg:q('.dbimg')});
    Object.assign(this, {akick:q('.akick'), abgimg:q('.abgimg'), aphoto:q('.aphoto'), aqr:q('.aqr'), alogo:q('.alogo'), SL:q('.slide'), simg:q('.simg'), sbgimg:q('.sbgimg'), sphoto:q('.sphoto'), sqr:q('.sqr'), slogo:q('.slogo'), skick:q('.skick'), stitle:q('.stitle'), sbody:q('.sbody'), LG:q('.logo'), lgimg:q('.logo img'), TK:q('.ticker'), tktext:q('.ticker span'), BO:q('.blackout'), AL:q('.alertbar'), SV:q('.stageview')});
    this.media.muted = true;
    // Last line of defence: a picture/video layer that fails to decode
    // (e.g. saved by an older build) hides itself so the backdrop/design
    // underneath shows — a screen must never sit black because of one file.
    this.badKeys = {};
    const markBad = (el, key) => { if (key) this.badKeys[key] = true; el.hidden = true; el.classList.remove('show'); };
    this.img.onerror = () => markBad(this.img, this.bgKey);
    this.vid.onerror = () => markBad(this.vid, this.bgKey);
    this.dbimg.onerror = () => markBad(this.dbimg, this.designBgKey);
    this.simg.onerror = () => { markBad(this.simg, this.slideKey); this.SL.classList.remove('has-img'); };
    for (const im of [this.aphoto, this.aqr, this.alogo, this.sphoto, this.sqr, this.slogo])
      im.onerror = () => { im.hidden = true; };
    this.lgimg.onerror = () => { markBad(this.lgimg, this.logoKey); this.LG.classList.remove('show'); };
    this.media.onerror = () => { if (this.mediaKey) this.badKeys['m|' + this.mediaKey] = true; this.media.classList.remove('show'); };
    new ResizeObserver(() => this.fit()).observe(root);
  }
  render() {
    let role = cleanShow(this.pos ? S.layout[this.pos] : this.fixedRole, this.pos);
    this.root.dataset.role = role;
    // see-through lower thirds: like the livestream, but with nothing behind the text
    const alpha = role === 'overlay'; if (alpha) role = 'stream';
    this.root.classList.toggle('alpha', alpha); if (!this.preview && ROLE) document.body.classList.toggle('alpha', alpha);
    if (role !== this.role) { this.role = role; this.bgKey = this.mediaKey = this.verseKey = this.annKey = ''; if (role !== 'stream' && camStream && !this.preview) { camStream.getTracks().forEach(t => t.stop()); camStream = null; this.cam.srcObject = null; } }
    this.root.classList.toggle('off', role === 'off');
    // text size: the size for every output times this output's own size
    const ts = ((S.textSize || 100) / 100) * (((this.pos && S.outSize && S.outSize[this.pos]) || 100) / 100);
    // look chosen in Settings: fonts, colors, verse box
    const L = S.look || {}, th = themeOf(S.theme), lk = JSON.stringify([L, cleanTheme(S.theme)]);
    if (document.documentElement.dataset.theme !== cleanTheme(S.theme)) document.documentElement.dataset.theme = cleanTheme(S.theme);
    if (lk !== this.lookKey) { this.lookKey = lk; const st = this.root.style, set = (k, v) => v ? st.setProperty(k, v) : st.removeProperty(k);
      const q = f => f ? `"${f}", ${/Outfit|Montserrat|Poppins|Open Sans|Oswald|Arial|Verdana/.test(f) ? 'sans-serif' : 'serif'}` : '';
      set('--tfont', q(L.font)); set('--hfont', q(L.hfont)); set('--tweight', L.bold ? '700' : ''); set('--tstyle', L.italic ? 'italic' : ''); set('--ttrans', L.upper ? 'uppercase' : '');
      set('--tcolor', L.color && L.color !== '#ffffff' ? L.color : (th.verse || ''));
      set('--tshadow', {strong:'0 .4cqh 1.4cqh rgba(0,0,0,.9), 0 0 .4cqh rgba(0,0,0,.8)', outline:'-.15cqh -.15cqh 0 #000, .15cqh -.15cqh 0 #000, -.15cqh .15cqh 0 #000, .15cqh .15cqh 0 #000, 0 .3cqh .8cqh rgba(0,0,0,.6)', none:'none'}[L.effect] || '');
      const hex = L.box || th.box, op = L.boxOp == null ? th.boxOp : +L.boxOp;
      set('--boxbg', `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${op / 100})`);
      set('--boxr', {square:'0', pill:'5cqh'}[L.corners] || ''); set('--talign', L.align || ''); set('--tlh', L.lh || ''); set('--boxblur', L.blur === 'off' ? 'none' : ''); this.root.classList.toggle('lk-center', L.align === 'center');
      this.verseKey = ''; requestAnimationFrame(() => this.fit()); }
    if (L.accentMode === 'pick' && L.accent) this.root.style.setProperty('--vacc', L.accent);
    else if (th.accent) this.root.style.setProperty('--vacc', th.accent);
    else if (this.accentSet) this.bgKey = '';
    this.accentSet = L.accentMode === 'pick';
    if (ts !== this.ts) { this.ts = ts; this.root.style.setProperty('--ts', ts); this.verseKey = ''; requestAnimationFrame(() => this.fit()); }
    // Scripture size/position: center + presentation screens only. The
    // livestream/overlay keeps its existing smaller sizing (vts === ts there).
    const scr = cleanScr(S.scr);
    const vts = ts * (role === 'stream' ? 1 : scr.size / 100);
    const scrKey = role + '|' + vts + '|' + scr.h + scr.v + scr.x + ',' + scr.y;
    if (scrKey !== this.scrKey) { this.scrKey = scrKey; this.vts = vts;
      this.root.style.setProperty('--vts', vts);
      this.root.style.setProperty('--scr-ox', scr.x + 'cqw');
      this.root.style.setProperty('--scr-oy', scr.y + 'cqh');
      this.verseKey = ''; requestAnimationFrame(() => this.fit()); }
    this.root.classList.toggle('stagerole', role === 'stage');
    if (role === 'off') { this.media.pause(); timerViews.delete(this); overlayViews.delete(this); return; }
    // background
    let bg = S.bg;
    if (role === 'stream') bg = S.streamBg === 'backdrop' ? S.bg : S.streamBg === 'green' ? {kind:'preset', i:9} : {kind:'camera'};
    if (alpha) bg = {kind:'none'};
    const bgFile = bg.kind === 'file' ? idbFile(bg.id ? 'bg:' + bg.id : '', bg.file, this) : null;
    const k = bg.kind === 'none' ? 'none' : bg.kind === 'preset' ? 'p' + bg.i : bg.kind === 'camera' ? 'cam'
      : 'f' + (bg.id || '') + '|' + (bg.rev || 0) + '|' + (bgFile ? fileKey(bgFile) : 'loading');
    if (k !== this.bgKey) {
      this.bgKey = k;
      this.img.hidden = true; this.vid.hidden = true; this.vid.pause(); this.bgEl.hidden = false;
      const live = bg.kind === 'camera' && !this.preview;
      this.cam.hidden = !live; this.camlabel.classList.toggle('show', bg.kind === 'camera' && this.preview);
      if (bg.kind === 'none') this.bgEl.hidden = true;
      else if (bg.kind === 'camera') { this.bgEl.hidden = true; if (live) startCamera(this.cam); }
      else if (bg.kind === 'preset') { const p = BGS[bg.i] || BGS[0]; this.bgEl.style.background = p.c; this.bgEl.style.backgroundSize = p.flat ? '' : '400% 400%'; this.bgEl.className = 'bg' + (p.flat ? ' flat' : ''); this.root.style.setProperty('--vacc', p.a); }
      else {
        // A colourful gradient always sits under an uploaded backdrop, so a
        // picture/video that cannot decode shows the gradient, never black.
        this.bgEl.style.background = BGS[1].c; this.bgEl.style.backgroundSize = '400% 400%'; this.bgEl.className = 'bg';
        this.root.style.setProperty('--vacc', '#ffd23f');
        if (bgFile && !this.badKeys[k]) {
          if ((bgFile.type || bg.type || '').startsWith('video')) { this.vid.src = urlFor(bgFile); this.vid.hidden = false; this.vid.play().catch(() => {}); }
          else { this.img.src = urlFor(bgFile); this.img.hidden = false; }
        }
      }
    }
    // media
    const mf = idbFile(S.media.id ? 'm:' + S.media.id : '', S.media.file, this);
    const here = !!mf && !!S.mediaOn[role];
    // Audio (an MP3, or a video file with no picture track) must never cover
    // the screen with a black video layer: the backdrop stays up and a small
    // label shows what is playing.
    const audioOnly = !!mf && (S.media.hasVideo === false || mf._hasVideo === false || /^audio\//.test(mf.type || S.media.type || ''));
    const realVideo = here && !audioOnly && !this.badKeys['m|' + fileKey(mf)]; // previews play the video too (muted)
    if (fileKey(here ? mf : null) !== this.mediaKey) {
      this.mediaKey = fileKey(here ? mf : null);
      if (here) this.media.src = urlFor(mf); else { this.media.removeAttribute('src'); this.media.load(); }
    }
    this.media.classList.toggle('show', realVideo);
    this.mlabel.classList.toggle('show', here && audioOnly);
    this.mlabel.textContent = mf ? '♪ ' + (mf.name || S.media.name || '') : '';
    if (realVideo) {
      if (Math.abs(this.media.currentTime - S.media.t) > 1.5) try { this.media.currentTime = S.media.t; } catch (e) {}
      if (S.media.playing && this.media.paused) this.media.play().catch(() => {});
      if (!S.media.playing && !this.media.paused) this.media.pause();
    }
    // overlays: above backdrop/media, below verse/slide text; never on the
    // see-through overlay output, and blackout (z-index above) still wins.
    { const ovl = cleanOverlays(S.overlays), on = overlayApplies(ovl, role, alpha);
      this.root.classList.toggle('ovl-on', on);
      const st = this.root.style;
      const setO = (cls, layer) => this.ovl.querySelector(cls).style.opacity = on && layer.on ? layer.intensity / 100 : 0;
      setO('.ovl-vignette', ovl.vignette); setO('.ovl-scrim-bottom', ovl.scrimBottom);
      setO('.ovl-scrim-top', ovl.scrimTop); setO('.ovl-glow', ovl.glow);
      const clockOn = on && ovl.clock.on && role !== 'stage'; // stage has its own clock
      this.ovlClock.className = 'ovl-clock pos-' + ovl.clock.pos + (clockOn ? ' show' : '');
      this.ovlClock.style.fontSize = 'calc(' + (4.6 * ovl.clock.size / 100) + 'cqh * var(--ts,1))';
      this.ovlDate.style.display = ovl.clock.date ? '' : 'none';
      if (clockOn) { overlayViews.add(this); drawOverlayClock(this); } else overlayViews.delete(this);
      // countdown pill over the backdrop: the timer and nothing else — no
      // clock time, no "On screen" text. Independent of the finishing-
      // touch screen picker above; blackout (z-index above) still wins.
      const timerOn = timerOverlayApplies(ovl, role, alpha, S.timer);
      this.ovlTimer.className = 'ovl-timer pos-' + ovl.timer.pos + (timerOn ? ' show' : '');
      this.ovlTimer.style.fontSize = 'calc(' + (6.4 * ovl.timer.size / 100) + 'cqh * var(--ts,1))';
      if (timerOn) { timerViews.add(this); drawTimerOverlay(this); } else timerViews.delete(this);
      // Safe area: top-corner clock/timer pills and the alert bar must never
      // sit on top of slide/verse text. Content containers inset by
      // --safe-top (CSS), pills drop below the alert bar, and two pills in
      // the same corner stack instead of overlapping.
      const alertOn = !!S.alert && role !== 'stage';
      this.root.classList.toggle('alert-on', alertOn);
      const tsNow = this.ts || 1;
      const clockH = clockOn ? (4.6 * ovl.clock.size / 100 * 1.1 + (ovl.clock.date ? 4.6 * ovl.clock.size / 100 * .46 : 0) + 2.4) * tsNow : 0;
      const timerH = timerOn ? (6.4 * ovl.timer.size / 100 * 1.05 + 2.2) * tsNow : 0;
      const topPills = [];
      if (clockOn && ovl.clock.pos.startsWith('top')) topPills.push(clockH);
      if (timerOn && ovl.timer.pos.startsWith('top')) topPills.push(timerH);
      const sameTop = clockOn && timerOn && ovl.clock.pos === ovl.timer.pos && ovl.clock.pos.startsWith('top');
      const sameBottom = clockOn && timerOn && ovl.clock.pos === ovl.timer.pos && ovl.clock.pos.startsWith('bottom');
      this.root.classList.toggle('pill-stack-top', !!sameTop);
      this.root.classList.toggle('pill-stack-bottom', !!sameBottom);
      const pillTop = sameTop ? clockH + timerH + 2 : (topPills.length ? Math.max(...topPills) : 0);
      const safeTop = Math.max(alertOn ? 9.5 : 0, pillTop ? pillTop + 6 : 0);
      this.root.style.setProperty('--safe-top', safeTop.toFixed(1) + 'cqh');
      this.root.style.setProperty('--clock-h', (clockH + 2).toFixed(1) + 'cqh');
    }
    // verse (the livestream and the middle screen have their own rules)
    const hideForMedia = here && !S.mverse;
    const verseOn = !!(S.show && S.verse && !S.annShow && !hideForMedia);
    // livestream: the camera slides to one side so the verse never covers the preacher's face
    const squeeze = !alpha && role === 'stream' && verseOn && S.streamVerse === 'side' && S.streamBg === 'camera';
    this.root.classList.toggle('squeeze', squeeze);
    const pos = role === 'stream' ? (squeeze ? 'sidebox' : 'lower') : 'scr';
    const dual = !!(S.verse && S.verse.parts2 && pos !== 'lower');
    this.V.className = 'verse ' + pos + (pos === 'scr' ? ' scr-h-' + scr.h + ' scr-v-' + scr.v : '') + (dual ? ' dual' : '');
    const pg = versePageOf(S.verse);
    const vk = S.verse ? S.verse.key + '|' + S.verse.ver + '|' + (S.verse.ver2 || '') + '|p' + pg.page : '';
    if (S.verse && vk !== this.verseKey) {
      this.verseKey = vk;
      this.vref.textContent = pg.ref;
      const txt = parts => parts.map(([n, t]) => (S.verse.parts.length > 1 ? `<sup>${n}</sup>` : '') + escH(t)).join(' ');
      this.vtxt.innerHTML = pg.parts2 ? `<div class="vcol"><div class="vlab">${escH(S.verse.ver)}</div>${txt(pg.parts)}</div><div class="vcol"><div class="vlab">${escH(S.verse.ver2)}</div>${txt(pg.parts2)}</div>` : txt(pg.parts);
      this.root.querySelector('.vver').textContent = S.verse.ver2 ? (S.verse.ver || 'KJV') + ' · ' + S.verse.ver2 : (S.verse.ver || 'KJV');
      this.vpage.textContent = pg.pages > 1 ? (pg.page + 1) + ' / ' + pg.pages : '';
    }
    this.V.classList.toggle('show', (role !== 'center' || S.topStrip) && verseOn);
    // Settings look preview only: when nothing real is showing, keep a sample
    // verse in the preview so font/colour changes are visible straight away.
    // This never reaches an output window (sample is set on lookpv alone).
    if (this.sample && !verseOn && !S.annShow && !S.slideShow) {
      if (this.verseKey !== 'sample') {
        this.verseKey = 'sample';
        this.vref.textContent = 'John 3:16';
        this.vtxt.textContent = 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.';
        this.root.querySelector('.vver').textContent = 'KJV · sample';
        this.vpage.textContent = '';
      }
      this.V.className = 'verse scr scr-h-center scr-v-middle show';
    }
    // designed background layer (announcement, any Plan slide, plan verse)
    { const dl = currentDesignLayer(role, alpha, hideForMedia);
      const dlPic = dl && dl.bgSrc === 'upload' ? slidePic(dl.imgId, dl.file, this) : null;
      const dlKey = dl ? dl.design + '|' + dl.bgSrc + '|' + fileKey(dlPic) : '';
      if (dlKey !== this.designBgKey) { this.designBgKey = dlKey;
        this.DB.className = 'designbg' + (dl ? ' show design-' + dl.design + ' bg-' + dl.bgSrc : '');
        if (dlPic && !this.badKeys[dlKey]) { this.dbimg.src = urlFor(dlPic); this.dbimg.hidden = false; }
        else { this.dbimg.hidden = true; this.dbimg.removeAttribute('src'); } } }
    // announcement: a full-screen designed slide on the presentation,
    // center and side screens; a readable lower-third (design accents) on
    // the livestream, so the camera is never covered.
    const atpl = S.ann ? annTemplate(S.ann.tpl, S.annCustom) : null;
    const adesign = S.ann ? designOf(cleanDesign(S.ann.design, atpl ? atpl.design : guessDesign(S.ann.title))) : null;
    const aFull = !!(adesign && adesign.id !== 'classic' && role !== 'stream');
    this.A.className = 'ann' + (role === 'stream' ? ' lower' : '') +
      (atpl && atpl.id !== 'classic' ? ' tpl tpl-' + atpl.id : '') +
      (adesign ? ' design-' + adesign.id : '') + (aFull ? ' design' : '') +
      (S.ann ? ' bg-' + cleanBgSrc(S.ann.bgSrc, S.ann.imgId) : '');
    const aacc = adesign || atpl;
    if (aacc) { this.A.style.setProperty('--ann-acc', aacc.accent); this.A.style.setProperty('--ann-acc2', aacc.accent2 || aacc.accent); }
    else { this.A.style.removeProperty('--ann-acc'); this.A.style.removeProperty('--ann-acc2'); }
    const annPic = null; // the picture itself is the designbg layer now
    // speaker photo / QR picture / church logo on the slide (resolved by id
    // from IndexedDB, so output windows show the same files; a missing or
    // undecodable file simply leaves the clean text layout)
    const aPhotoF = S.ann ? idbFile(S.ann.photoId || '', null, this) : null;
    const aQrF = S.ann ? idbFile(S.ann.qrId || '', null, this) : null;
    const aLogoF = (adesign && (adesign.id === 'speaker' || adesign.id === 'bw' || adesign.id === 'sermon'))
      ? idbFile(S.logoId || (S.logo ? 'logo' : ''), S.logo, this) : null;
    const setImg = (el, f) => { if (f) { if (el.dataset.k !== fileKey(f)) { el.dataset.k = fileKey(f); el.src = urlFor(f); } el.hidden = false; }
      else { el.hidden = true; el.dataset.k = ''; el.removeAttribute('src'); } };
    setImg(this.aphoto, aFull && adesign && adesign.id === 'speaker' ? aPhotoF : null);
    setImg(this.aqr, aFull && (!atpl || atpl.qr || atpl.custom) ? aQrF : null);
    setImg(this.alogo, aFull ? aLogoF : null);
    this.A.classList.toggle('has-photo', !!(aFull && adesign && adesign.id === 'speaker' && aPhotoF));
    this.A.classList.toggle('has-qr', !!(aFull && aQrF && (!atpl || atpl.qr || atpl.custom)));
    this.A.classList.toggle('has-bgimg', !!(S.ann && aFull && cleanBgSrc(S.ann.bgSrc, S.ann.imgId) !== 'design'));
    const ak = JSON.stringify(S.ann) + '|' + aFull + '|' + fileKey(aPhotoF) + '|' + fileKey(aQrF);
    if (S.ann && ak !== this.annKey) {
      this.annKey = ak;
      this.akick.textContent = cleanKicker(atpl ? atpl.kick : 'Announcement', S.ann.title);
      if (aFull) this.atitle.innerHTML = accentTitle(S.ann.title || '');
      else this.atitle.textContent = S.ann.title || '';
      this.ameta.innerHTML = [S.ann.when, S.ann.where].filter(Boolean).map(x => `<span>${escH(x)}</span>`).join('');
      this.adet.innerHTML = (S.ann.details || []).filter(Boolean).slice(0, 12).map(x => `<li>${escH(x)}</li>`).join('');
      if (annPic) { this.abgimg.src = urlFor(annPic); this.abgimg.hidden = false; }
      else { this.abgimg.hidden = true; this.abgimg.removeAttribute('src'); }
    }
    this.A.classList.toggle('show', role !== 'stage' && !!(S.annShow && S.ann && !hideForMedia));
    // captions
    const capOn = S.caps && S.capsOn[role] && S.caption && role !== 'center' && !(S.annShow && role === 'stream');
    this.cap.classList.toggle('show', !!capOn);
    this.capText.textContent = S.caption || '';
    this.cap.style.bottom = role === 'stream' && this.V.classList.contains('show') ? '38cqh' : '';
    this.extras(role, hideForMedia);
    if (L.accentMode === 'pick' && L.accent) this.root.style.setProperty('--vacc', L.accent);
    else if (th.accent) this.root.style.setProperty('--vacc', th.accent);
    this.fit();
  }
  extras(role, hideForMedia) {
    // slides (text, song, notes, pictures)
    const sl = S.slide;
    // Every Plan slide kind gets the full-screen design treatment:
    // text, songs and sermon notes (lyrics/points on a readable panel over
    // the design). Picture slides stay full-picture; sermon points from
    // listening carry no design and are unchanged.
    const sdesign = sl && sl.design && ['text','song','notes','point','points'].includes(sl.kind)
      ? designOf(cleanDesign(sl.design, guessDesign(sl.title))) : null;
    const sFull = !!(sdesign && sdesign.id !== 'classic' && role !== 'stream');
    const slidePicFile = null; // the picture itself is the designbg layer now
    const slImg = sl ? idbFile(sl.imgId || '', sl.img, this) : null;
    const slPhotoF = sl ? idbFile(sl.photoId || '', null, this) : null;
    const slQrF = sl ? idbFile(sl.qrId || '', null, this) : null;
    const slLogoF = (sdesign && (sdesign.id === 'speaker' || sdesign.id === 'bw' || sdesign.id === 'sermon'))
      ? idbFile(S.logoId || (S.logo ? 'logo' : ''), S.logo, this) : null;
    const setSImg = (el, f) => { if (f) { if (el.dataset.k !== fileKey(f)) { el.dataset.k = fileKey(f); el.src = urlFor(f); } el.hidden = false; }
      else { el.hidden = true; el.dataset.k = ''; el.removeAttribute('src'); } };
    setSImg(this.sphoto, sFull && sdesign && sdesign.id === 'speaker' ? slPhotoF : null);
    setSImg(this.sqr, sFull ? slQrF : null);
    setSImg(this.slogo, sFull ? slLogoF : null);
    const sk = sl ? JSON.stringify([sl.title, sl.lines, sl.kicker, sl.kind, sl.design, sl.bgSrc, fileKey(slImg), sFull, sl.photoId, sl.qrId, sl.tpl]) : '';
    if (sk !== this.slideKey) {
      this.slideKey = sk;
      if (sFull && sl.kind === 'text') this.stitle.innerHTML = accentTitle(sl.title || '');
      else this.stitle.textContent = sl ? sl.title || '' : '';
      this.skick.textContent = sFull ? cleanKicker(sl.kicker, sl.title) : '';
      this.sbody.textContent = sl ? (sl.lines || []).join('\n') : '';
      this.SL.dataset.kicker = sl ? cleanKicker(sl.kicker, sl.title) : '';
      if (slImg && !this.badKeys[sk]) { this.simg.src = urlFor(slImg); this.simg.hidden = false; } else { this.simg.hidden = true; this.simg.removeAttribute('src'); }
      if (slidePicFile) { this.sbgimg.src = urlFor(slidePicFile); this.sbgimg.hidden = false; }
      else { this.sbgimg.hidden = true; this.sbgimg.removeAttribute('src'); }
    }
    this.SL.className = 'slide' + (role === 'stream' ? ' lower' : '') + (sl && sl.kind ? ' ' + sl.kind : '') +
      (sl && sl.kind === 'image' ? ' pic' : '') + (slImg ? ' has-img' : '') + (sdesign ? ' design-' + sdesign.id : '') + (sFull ? ' design' : '') +
      (sFull && cleanBgSrc(sl.bgSrc, sl.imgId) !== 'design' ? ' has-bgimg' : '') +
      (sl && sl.design ? ' bg-' + cleanBgSrc(sl.bgSrc, sl.imgId) : '') +
      (sl && sl.tpl ? ' tpl-' + sl.tpl : '') + (sFull && sdesign && sdesign.id === 'speaker' && slPhotoF ? ' has-photo' : '') + (sFull && slQrF ? ' has-qr' : '');
    if (sdesign) { this.SL.style.setProperty('--ann-acc', sdesign.accent); this.SL.style.setProperty('--ann-acc2', sdesign.accent2 || sdesign.accent); }
    // Text, song, sermon-notes and sermon-point slides show on the Center
    // wall too, so the main screen is never blank during a song. Picture
    // slides keep their previous screens; livestream stays a lower-third
    // and Stage view keeps clock/timer/now-next.
    this.SL.classList.toggle('show', role !== 'stage' && (role !== 'center' || (sl && sl.kind !== 'image')) && !!(S.slideShow && sl && !hideForMedia));
    // captions with an optional translation underneath
    this.cap.innerHTML = S.captionTr ? `<span><small>${escH(S.caption)}</small>${escH(S.captionTr)}</span>` : `<span>${escH(S.caption)}</span>`;
    // logo, ticker, alert, black
    const logoFile = idbFile(S.logoId || (S.logo ? 'logo' : ''), S.logo, this);
    if ((logoFile ? fileKey(logoFile) : '') !== this.logoKey) { this.logoKey = logoFile ? fileKey(logoFile) : ''; if (logoFile) this.lgimg.src = urlFor(logoFile); }
    // A logo picture that cannot decode must not black the screen.
    this.LG.classList.toggle('show', !!(S.logoShow && logoFile && !this.badKeys[this.logoKey] && role !== 'stage'));
    if (this.tktext.textContent !== S.ticker) { this.tktext.textContent = S.ticker; this.TK.style.setProperty('--tdur', Math.max(12, S.ticker.length / 6) + 's'); }
    this.TK.classList.toggle('show', !!(S.tickerOn && S.ticker && role !== 'stage'));
    this.AL.textContent = S.alert || ''; this.AL.classList.toggle('show', !!S.alert && role !== 'stage');
    this.BO.classList.toggle('show', !!S.black && role !== 'stage');
    // stage view for the preacher and singers
    if (role === 'stage') {
      const pg = versePageOf(S.verse);
      const cur = S.slideShow && sl ? `<b>Now: ${escH(sl.title || 'Slide')}${sl.label ? ' · ' + escH(sl.label) : ''}</b>${escH((sl.lines || []).join(' / '))}` : S.annShow && S.ann ? `<b>Now: Announcement</b>${escH(S.ann.title)}` : S.show && S.verse ? `<b>Now: ${escH(pg.ref)}${pg.pages > 1 ? ' (' + (pg.page + 1) + '/' + pg.pages + ')' : ''}</b>${escH(pg.parts.map(p => p[1]).join(' '))}` : S.verse ? `<b>Ready: ${escH(pg.ref)}</b>${escH(pg.parts.map(p => p[1]).join(' '))}` : '<b>On screen</b>Backdrop';
      this.SV.querySelector('.cur').innerHTML = cur;
      this.SV.querySelector('.nxt').textContent = S.next ? 'Next: ' + S.next : 'Next: —';
      tickStage(this);
    }
  }
  fit() {
    const H = this.root.clientHeight; if (!H) return;
    if (S.verse) {
      const t = this.vtxt, V = this.V;
      const strip = V.classList.contains('lower') || V.classList.contains('top');
      const ts = this.ts || 1, vts = this.vts || ts;
      // Center/presentation scripture starts much bigger (wide panel, at most
      // 2 verses a page) and only shrinks as far as a long verse needs. The
      // livestream strip/side box keep their previous sizes exactly.
      const base = this.sample && this.verseKey === 'sample' ? .068 : this.role === 'stream' ? (strip ? .055 : .085) : .115;
      let hi = H * base * vts, lo = H * .018 * ts;
      const over = () => V.scrollHeight > V.clientHeight + 1 || V.scrollWidth > V.clientWidth + 1;
      t.style.fontSize = hi + 'px';
      if (over()) {
        for (let i = 0; i < 16; i++) { const m = (hi + lo) / 2; t.style.fontSize = m + 'px'; if (over()) hi = m; else lo = m; }
        t.style.fontSize = lo + 'px';
      }
    }
    if (S.ann) {
      const A = this.A; let titleScale = 1, s = 1; this.A.style.fontSize = '';
      const els = [this.akick, this.atitle, this.ameta, this.adet, this.aqr];
      for (const el of els) el.style.zoom = '';
      const overA = () => A.scrollHeight > A.clientHeight + 1 || A.scrollWidth > A.clientWidth + 1;
      // Shrink the headline gently first (it wraps, and " / " breaks it by
      // hand), then everything together. The preferred floor keeps long
      // titles readable; only truly huge content goes below it, so nothing
      // is ever clipped instead.
      for (let i = 0; i < 24 && overA() && titleScale > .62; i++) { titleScale *= .97; this.atitle.style.zoom = titleScale; }
      for (let i = 0; i < 36 && overA() && s > .55; i++) { s *= .97; for (const el of els) el.style.zoom = el === this.atitle ? titleScale * s : s; }
      for (let i = 0; i < 40 && overA(); i++) { s *= .94; for (const el of els) el.style.zoom = el === this.atitle ? titleScale * s : s; }
    }
    if (S.slide && ['text','song','notes','point','points'].includes(S.slide.kind) && this.SL.classList.contains('show')) {
      // Every slide kind auto-fits — Classic panels and the all-points slide
      // used to clip long lyrics/points off the bottom of the screen.
      const SL = this.SL; let s = 1;
      const els = [this.skick, this.stitle, this.sbody, this.sqr];
      for (const el of els) el.style.zoom = '';
      const panel = SL.querySelector('.spanel');
      const box = SL.classList.contains('lower') ? SL : panel;
      const overS = () => box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1;
      let titleScale = 1;
      for (let i = 0; i < 24 && overS() && titleScale > .62; i++) { titleScale *= .97; this.stitle.style.zoom = titleScale; }
      for (let i = 0; i < 36 && overS() && s > .55; i++) { s *= .97; for (const el of els) el.style.zoom = el === this.stitle ? titleScale * s : s; }
      for (let i = 0; i < 40 && overS(); i++) { s *= .94; for (const el of els) el.style.zoom = el === this.stitle ? titleScale * s : s; }
    }
  }
}
// the stage view's clock and countdown keep running between updates
const stageViews = new Set();
function tickStage(st) { stageViews.add(st); drawClock(st); }
function timerLeft() { const t = cleanTimer(S.timer); return t.running ? Math.round((t.end - Date.now()) / 1000) : t.left; }
const fmt = s => (s < 0 ? '+' : '') + Math.floor(Math.abs(s) / 60) + ':' + String(Math.abs(s) % 60).padStart(2, '0');
function drawClock(st) {
  const left = timerLeft();
  const now = st.SV.querySelector('.now'), tm = st.SV.querySelector('.tmr');
  now.textContent = new Date().toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
  const started = cleanTimer(S.timer).started;
  tm.textContent = started ? fmt(left) : 'Timer not started'; tm.classList.toggle('over', started && left < 0); tm.classList.toggle('idle', !started);
}
setInterval(() => { for (const st of stageViews) if (st.role === 'stage') drawClock(st); }, 1000);
const overlayViews = new Set();
function drawOverlayClock(st) {
  const now = new Date();
  st.ovlTime.textContent = now.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
  st.ovlDate.textContent = now.toLocaleDateString([], {weekday:'short', day:'numeric', month:'short'});
}
setInterval(() => { for (const st of overlayViews) drawOverlayClock(st); }, 1000);
// countdown pill ticking: same numbers and overtime colour as stage view
const timerViews = new Set();
function drawTimerOverlay(st) {
  const left = timerLeft();
  st.ovlTimer.textContent = fmt(left);
  st.ovlTimer.classList.toggle('over', left < 0);
}
setInterval(() => { for (const st of timerViews) drawTimerOverlay(st); }, 500);
let camStream = null;
async function startCamera(video) {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('camera needs the https website or localhost');
    const id = store.get('camId', null);
    if (camStream) camStream.getTracks().forEach(t => t.stop());
    camStream = await navigator.mediaDevices.getUserMedia({video: id ? {deviceId:{exact:id}, width:1920, height:1080} : {width:1920, height:1080}, audio:false});
    video.srcObject = camStream; video.play().catch(() => {});
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    const sel = $('camsel');
    sel.innerHTML = devs.map((d, i) => `<option value="${escH(d.deviceId)}">${escH(d.label || 'Camera ' + (i + 1))}</option>`).join('');
    sel.value = camStream.getVideoTracks()[0].getSettings().deviceId || '';
    sel.onchange = () => { store.set('camId', sel.value); startCamera(video); };
  } catch (e) {
    tip('No camera found, or camera access was blocked. Allow camera access for this site, pick a camera in the control window (Stream tab), or choose “Green screen” there.', 7000);
  }
}
let tipTimer = null;
function hideTip() { const t = $('outtip'); if (t) t.style.display = 'none'; clearTimeout(tipTimer); }
function tip(s, ms = 4000) { const t = $('outtip'); if (!t) return; t.textContent = s; t.style.display = 'block';
  clearTimeout(tipTimer); if (ms) tipTimer = setTimeout(hideTip, ms); }

// ---------- load the Bible ----------
// Bible data ships as data/<version>.js and is loaded with a plain <script> tag,
// NOT fetch(): browsers block fetch() and module scripts on file:// pages, which
// used to leave every button dead when index.html was opened by double-clicking it.
// A classic script tag works the same from a local folder and from https, and the
// service worker runtime-caches these files for offline use on the website.
let BIBLE = null, NAMES = null, P = null;
const bibleData = () => window.CP_BIBLE_DATA || (window.CP_BIBLE_DATA = {});
function loadBibleData(id) {
  const have = bibleData()[id];
  if (Array.isArray(have) && have.length === 66) return Promise.resolve(have);
  return new Promise((ok, no) => {
    const el = document.createElement('script');
    el.src = 'data/' + id.toLowerCase() + '.js' + (IS_FILE ? '' : '?v=' + ASSET_V);
    el.onload = () => { el.remove(); const d = bibleData()[id];
      if (Array.isArray(d) && d.length === 66) ok(d); else no(new Error('unexpected Bible data')); };
    el.onerror = () => { el.remove(); no(new Error('could not load data/' + id.toLowerCase() + '.js')); };
    document.head.appendChild(el);
  });
}
async function loadBible() {
  status('Loading the Bible…');
  BIBLE = await loadBibleData('KJV');
  NAMES = BIBLE.map(b => b[0]); P = makeParser(NAMES, BIBLE);
  status('');
}
const bibleMissingMsg = () => IS_FILE
  ? 'The Bible text could not be loaded. Keep the whole unzipped folder together — index.html needs the data folder next to it — then reopen index.html. The other buttons still work.'
  : 'The Bible text could not be loaded. Check the internet connection and reload. The other buttons still work.';

// =====================================================================
// Screen windows (#presentation, #stream, #center)
// =====================================================================
if (ROLE) {
  document.body.classList.add('out');
  const root = document.createElement('div'); root.className = 'stage full'; document.body.prepend(root);
  const isPos = !FIXED.includes(ROLE);
  const stage = new Stage(root, isPos ? null : ROLE, {pos:isPos ? ROLE : null});
  const setTitle = () => { const o = S.outputs.find(x => x.id === ROLE); document.title = (o ? o.name : {presentation:'Presentation screen', stream:'Livestream for OBS', center:'Center wall'}[ROLE] || 'Screen') + ' · Church presenter'; };
  setTitle();
  const id = Math.random().toString(36).slice(2);
  // What this screen last applied, so an older copy arriving late on the
  // other sync path can never put it back on an earlier verse page or a
  // different backdrop than the control preview.
  let lastSync = null;
  const applyState = (msg, via) => {
    if (!syncAccept(msg, lastSync, via)) return;
    lastSync = {from:msg.from || '', seq:+msg.seq || 0, at:+msg.at || 0, via};
    delete msg.S.__proto__; delete msg.S.constructor; delete msg.S.prototype;
    Object.assign(S, msg.S);
    S.timer = cleanTimer(S.timer); S.overlays = cleanOverlays(S.overlays);
    if (S.show || S.annShow || S.slideShow || S.black || S.logoShow || S.alert) hideTip();
    stage.render(); setTitle();
  };
  chan && chan.addEventListener('message', e => { if (e.data && e.data.type === 'state') applyState(e.data, 'bc'); });
  addEventListener('storage', e => {
    if (e.key !== SYNC_STATE_KEY || !e.newValue) return;
    try { applyState(JSON.parse(e.newValue), 'storage'); } catch (err) {}
  });
  // Pick up the current state straight away if the control window sent it
  // recently; older stored state is stale (e.g. last week's service) and the
  // hello below will fetch a fresh copy if a control window is open.
  const savedSync = syncStore.get(SYNC_STATE_KEY);
  if (savedSync && savedSync.at && Date.now() - savedSync.at < 120000) applyState(savedSync, 'storage');
  // Say hello with the sequence last applied: if this screen is behind
  // (missed a send, opened before a change, control reloaded), the control
  // window re-sends the current state straight away.
  const hello = () => {
    const d = {type:'hello', role:ROLE, id, at:Date.now(),
      seq:lastSync ? lastSync.seq : 0, from:lastSync ? lastSync.from : '',
      via:lastSync ? lastSync.via : '', appliedAt:lastSync ? lastSync.at : 0};
    if (chan) try { chan.postMessage(d); } catch (e) {}
    syncStore.set(SYNC_HELLO_KEY, {...d, nonce:id + '.' + Date.now()});
  };
  hello(); setInterval(hello, 3000);
  addEventListener('visibilitychange', () => { if (!document.hidden) hello(); });
  addEventListener('focus', hello);
  addEventListener('pageshow', hello);
  addEventListener('pagehide', () => {
    if (chan) try { chan.postMessage({type:'bye', role:ROLE, id}); } catch (e) {}
    syncStore.set(SYNC_HELLO_KEY, {type:'bye', role:ROLE, id, at:Date.now(), nonce:id + '.' + Date.now()});
  });
  stage.render();
  tip(IS_FILE ? 'Opened from a local file: this window tries to follow the control window through the browser storage. If it does not follow, close it and use the START-WINDOWS.bat / START-MAC.command launcher in the folder instead — that opens the full app at http://localhost:8765. Click once for full screen.' : ROLE === 'stream' || stage.role === 'stream' ? 'Livestream screen. In OBS add it as a Window Capture. Move the mouse to choose a camera (bottom-right).' : 'Click once for full screen, then drag this window to the right display.');
  document.addEventListener('click', e => { if (e.target.closest('select,input,button,a,label')) return; hideTip(); if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); });
  document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) hideTip(); });
  { let t; document.addEventListener('mousemove', () => { $('camsel-wrap').classList.toggle('show', stage.role === 'stream' && S.streamBg === 'camera'); document.body.style.cursor = ''; clearTimeout(t); t = setTimeout(() => { $('camsel-wrap').classList.remove('show'); }, 4000); }); }
} else {
  initConsole();
}

// =====================================================================
// Control window
// =====================================================================
async function initConsole() {
  // Capture the live slide before anything renders/sends, so the first
  // changed() cannot overwrite the copy we are about to restore.
  const savedLiveRaw = store.get('live', null);
  const savedLive = cleanLiveState(savedLiveRaw);
  let liveRestoreReady = false;
  // ---------- outputs: previews and the outputs list ----------
  const stages = {}, seen = {};
  let big = store.get('big3', S.outputs[0] && S.outputs[0].id), screenInfo = null;
  const saveOutputs = () => { store.set('outputs', S.outputs); store.set('layout3', S.layout); };
  const showOpts = Object.entries(SHOWS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  // An output named "Livestream" set to a full-screen show fills the stream
  // frame with designed slides (the user's screenshot). The warning lives in
  // the output row itself, not just a passing status line, so it cannot be
  // missed or forgotten.
  const livestreamWarn = o => /livestream/i.test(o.name) && !['stream','overlay'].includes(S.layout[o.id])
    ? `<div class="owarn" role="alert">⚠ Careful: “${escH(o.name)}” is set to <b>${escH(SHOWS[S.layout[o.id]] || S.layout[o.id])}</b>, so slides will fill the whole livestream frame. Set <b>Shows</b> to <b>Livestream (camera + verses)</b> for the camera with a lower-third.</div>` : '';
  const duplicateWarn = (o, dups) => dups.has(String(o.name || '').trim().replace(/\s+/g, ' ').toLowerCase())
    ? `<div class="owarn owarn-dup" role="alert">⚠ Two outputs are named “${escH(o.name)}”. Rename one so you open the right window.</div>` : '';
  function refreshOutputWarnings() {
    const dups = duplicateOutputNames(S.outputs);
    for (const o of S.outputs) {
      const row = $('outlist').querySelector(`[data-o="${o.id}"]`);
      if (!row) continue;
      row.querySelectorAll('.owarn').forEach(el => el.remove());
      const w = livestreamWarn(o) + duplicateWarn(o, dups);
      if (w) row.insertAdjacentHTML('beforeend', w);
    }
  }
  function buildOutputs() {
    if (!S.outputs.some(o => o.id === big)) big = S.outputs[0] && S.outputs[0].id;
    for (const k of Object.keys(stages)) if (k !== '_look' && k !== '_mini') delete stages[k];
    $('screens').innerHTML = S.outputs.map(o => `<figure data-fig="${o.id}" class="${o.id === big ? 'big' : ''}"><div class="stage" id="pv-${o.id}"></div><figcaption><span>${escH(o.name)}</span><span id="st-${o.id}"></span></figcaption></figure>`).join('');
    $('screens').style.setProperty('--n', Math.max(1, S.outputs.length - 1));
    for (const o of S.outputs) stages[o.id] = new Stage($('pv-' + o.id), null, {preview:true, pos:o.id});
    $('bigseg').innerHTML = S.outputs.map(o => `<button data-big="${o.id}" role="tab" aria-selected="${o.id === big}" class="${o.id === big ? 'on' : ''}" title="${escH(o.name)}">${escH(shortOutName(o.name))}</button>`).join('');
    $('outlist').innerHTML = S.outputs.map((o, i) => `<div class="orow" data-o="${o.id}">
      <div class="oline1"><span class="onum">${i + 1}</span>
      <input type="text" value="${escH(o.name)}" data-name aria-label="Output name">
      <span class="ost" id="ost-${o.id}"></span>
      <button data-open="${o.id}" class="go" title="Open this output in its own window" aria-label="Open ${escH(o.name)} in its own window">Open</button>
      <button data-full="${o.id}" title="Show this preview full screen" aria-label="Show ${escH(o.name)} full screen">⛶</button>
      <button data-del title="Remove this output" aria-label="Remove ${escH(o.name)}">✕</button></div>
      <div class="oline2">
      <label class="f">Shows<select data-lay="${o.id}" aria-label="What ${escH(o.name)} shows">${showOpts}</select></label>
      <label class="f">Display<select data-disp aria-label="Display for ${escH(o.name)}"><option value="">${screenInfo ? 'This display' : 'Any display'}</option>${screenInfo ? screenInfo.screens.map((s, j) => `<option value="${j}">${escH(s.label || 'Display ' + (j + 1))}${s.isPrimary ? ' (main)' : ''}</option>`).join('') : ''}</select></label>
      <label class="f">Text size<select data-ts aria-label="Text size on ${escH(o.name)}">${[60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 175, 200].map(v => `<option value="${v}"${((S.outSize || {})[o.id] || 100) === v ? ' selected' : ''}>Aa ${v}%</option>`).join('')}</select></label>
      </div>${livestreamWarn(o)}${duplicateWarn(o, duplicateOutputNames(S.outputs))}</div>`).join('');
    S.outputs.forEach(o => { const r = $('outlist').querySelector(`[data-o="${o.id}"] [data-disp]`); if (o.disp != null && screenInfo && screenInfo.screens[o.disp]) r.value = String(o.disp); });
    render(); drawLinks(); syncMini();
  }
  // Short labels for the preview tabs (full names stay in the captions and
  // the outputs list): Center wall -> Center, Livestream -> Stream, side
  // screens -> Left/Right.
  function shortOutName(name) {
    const n = String(name || 'Output');
    if (/^center/i.test(n)) return 'Center';
    if (/^livestream/i.test(n)) return 'Stream';
    if (/\bleft\b/i.test(n)) return 'Left';
    if (/\bright\b/i.test(n)) return 'Right';
    const base = n.split('(')[0].trim();
    return base.length > 14 ? base.slice(0, 13).trim() + '…' : base;
  }
  const syncMini = () => {
    const mini = $('mini-preview'); if (!mini) return;
    if (!stages._mini) stages._mini = new Stage($('mini-stage'), null, {preview:true, pos:big});
    stages._mini.pos = big;
    const o = S.outputs.find(x => x.id === big);
    $('mini-label').textContent = o ? o.name : 'Preview';
    stages._mini.render();
  };
  const setBig = k => { big = k; store.set('big3', k); $('screens').querySelectorAll('figure').forEach(f => f.classList.toggle('big', f.dataset.fig === k)); $('bigseg').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.big === k); b.setAttribute('aria-selected', b.dataset.big === k ? 'true' : 'false'); }); syncMini(); };
  $('bigseg').onclick = e => { const b = e.target.closest('[data-big]'); if (b) setBig(b.dataset.big); };
  $('screens').onclick = e => { const f = e.target.closest('figure'); if (!f) return;
    if (!f.classList.contains('big')) { setBig(f.dataset.fig); return; }
    if (e.target.closest('.verse') && S.show && S.verse && versePageOf(S.verse).pages > 1) versePage(1); };
  const outOf = el => S.outputs.find(o => o.id === el.closest('[data-o]').dataset.o);
  $('outlist').onchange = e => {
    const o = outOf(e.target);
    if (e.target.matches('[data-lay]')) { S.layout = {...S.layout, [o.id]:cleanShow(e.target.value, o.id)}; saveOutputs(); changed();
      // A "Livestream" output set to a full-screen show fills the stream
      // frame with designed slides. That is sometimes intended, but it must
      // never happen by accident without the operator being told.
      refreshOutputWarnings();
      if (/livestream/i.test(o.name) && !['stream','overlay'].includes(S.layout[o.id]))
        status('Careful: the output named “' + o.name + '” now shows ' + SHOWS[S.layout[o.id]] + ' full-screen, not the livestream lower-third. Set Shows back to “Livestream (camera + verses)” for the camera with a lower-third.');
      else status(o.name + ' now shows: ' + SHOWS[S.layout[o.id]] + '.'); }
    if (e.target.matches('[data-ts]')) { S.outSize = {...S.outSize, [o.id]:+e.target.value}; store.set('outSize', S.outSize); changed(); status('Text on ' + o.name + ' set to ' + e.target.value + '%.'); }
    if (e.target.matches('[data-disp]')) { o.disp = e.target.value === '' ? null : +e.target.value; saveOutputs(); }
  };
  $('outlist').oninput = e => { if (!e.target.matches('[data-name]')) return; const o = outOf(e.target); o.name = e.target.value || 'Output'; saveOutputs();
    const f = $('screens').querySelector(`[data-fig="${o.id}"] figcaption span`); if (f) f.textContent = o.name; const b = $('bigseg').querySelector(`[data-big="${o.id}"]`); if (b) { b.textContent = shortOutName(o.name); b.title = o.name; } refreshOutputWarnings(); syncMini(); send(); };
  $('outlist').addEventListener('change', e => { if (!e.target.matches('[data-name]')) return; const o = outOf(e.target);
    if (duplicateOutputNames(S.outputs).has(String(o.name || '').trim().replace(/\s+/g, ' ').toLowerCase()))
      status('Two outputs are named “' + o.name + '”. Rename one so you open the right window.'); });
  $('outlist').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const o = outOf(b);
    if (b.matches('[data-full]')) $('pv-' + o.id).requestFullscreen().catch(() => status('Full screen is blocked here.'));
    if (b.matches('[data-del]')) { if (S.outputs.length < 2) { status('Keep at least one output.'); return; } S.outputs = S.outputs.filter(x => x !== o); saveOutputs(); buildOutputs(); status(o.name + ' removed. Close its window if it is open.'); }
    if (b.matches('[data-open]')) {
      const sc = screenInfo && o.disp != null ? screenInfo.screens[o.disp] : null;
      const feat = sc ? `popup,left=${sc.availLeft},top=${sc.availTop},width=${sc.availWidth},height=${sc.availHeight}` : 'popup,width=1280,height=720';
      const w = window.open(location.href.split('#')[0] + '#out-' + o.id, 'cp-' + o.id, feat);
      if (!w) status('This page cannot open new windows here. Use the ⛶ button to show a screen full screen, or open the website in Chrome to run several outputs.');
      else status(o.name + ' opened. ' + (S.layout[o.id] === 'overlay' ? 'In OBS add the website address ending in #out-' + o.id + ' as a Browser source.' : 'Drag it to its display and click it once for full screen.'));
    }
  };
  $('addout').onclick = () => { let n = S.outputs.length + 1, id; do id = 'o' + Date.now().toString(36) + n; while (S.outputs.some(o => o.id === id));
    while (S.outputs.some(o => String(o.name).trim().toLowerCase() === ('Screen ' + n).toLowerCase())) n++;
    S.outputs = [...S.outputs, {id, name:'Screen ' + n}]; S.layout = {...S.layout, [id]:'presentation'}; saveOutputs(); buildOutputs(); };
  document.addEventListener('fullscreenchange', () => { for (const st of Object.values(stages)) { const full = document.fullscreenElement === st.root; if (st.preview === full) { st.preview = !full; st.bgKey = st.mediaKey = ''; st.render(); } } });
  $('topstrip').checked = S.topStrip;
  $('topstrip').onchange = e => { S.topStrip = e.target.checked; store.set('topStrip', S.topStrip); changed(); };
  // ---------- overlays (Looks) ----------
  const drawOverlays = () => { const o = cleanOverlays(S.overlays);
    const layer = (box, slider, val, l) => { $(box).checked = l.on; $(slider).value = l.intensity; $(slider).disabled = !l.on; $(val).textContent = l.intensity + '%'; };
    layer('ov-vignette', 'ov-vignette-i', 'ov-vignette-v', o.vignette);
    layer('ov-scrimb', 'ov-scrimb-i', 'ov-scrimb-v', o.scrimBottom);
    layer('ov-scrimt', 'ov-scrimt-i', 'ov-scrimt-v', o.scrimTop);
    layer('ov-glow', 'ov-glow-i', 'ov-glow-v', o.glow);
    $('ov-clock').checked = o.clock.on; $('ov-clock-date').checked = o.clock.date;
    $('ov-clock-date').disabled = !o.clock.on;
    $('ov-clock-pos').value = o.clock.pos; $('ov-clock-pos').disabled = !o.clock.on;
    $('ov-clock-size').value = o.clock.size; $('ov-clock-size').disabled = !o.clock.on;
    $('ov-clock-size-v').textContent = o.clock.size + '%';
    $('ov-timer').checked = o.timer.on;
    $('ov-timer-pos').value = o.timer.pos; $('ov-timer-pos').disabled = !o.timer.on;
    $('ov-timer-size').value = o.timer.size; $('ov-timer-size').disabled = !o.timer.on;
    $('ov-timer-size-v').textContent = o.timer.size + '%';
    document.querySelectorAll('[data-tovscreen]').forEach(c => { c.checked = !!o.timer.screens[c.dataset.tovscreen]; c.disabled = !o.timer.on; });
    document.querySelectorAll('[data-ovscreen]').forEach(c => c.checked = !!o.screens[c.dataset.ovscreen]); };
  const setOverlays = patch => { const o = cleanOverlays(S.overlays);
    for (const k of Object.keys(patch)) o[k] = {...o[k], ...patch[k],
      ...(patch[k].screens ? {screens:{...(o[k].screens || {}), ...patch[k].screens}} : {})};
    S.overlays = cleanOverlays(o); store.set('overlays', S.overlays); drawOverlays(); changed(); };
  $('ov-vignette').onchange = e => setOverlays({vignette:{on:e.target.checked}});
  $('ov-vignette-i').oninput = e => setOverlays({vignette:{intensity:+e.target.value}});
  $('ov-clock').onchange = e => setOverlays({clock:{on:e.target.checked}});
  $('ov-clock-date').onchange = e => setOverlays({clock:{date:e.target.checked}});
  $('ov-clock-pos').onchange = e => setOverlays({clock:{pos:e.target.value}});
  $('ov-clock-size').oninput = e => setOverlays({clock:{size:+e.target.value}});
  $('ov-timer').onchange = e => setOverlays({timer:{on:e.target.checked}});
  $('ov-timer-pos').onchange = e => setOverlays({timer:{pos:e.target.value}});
  $('ov-timer-size').oninput = e => setOverlays({timer:{size:+e.target.value}});
  document.querySelectorAll('[data-tovscreen]').forEach(c => c.onchange = () => setOverlays({timer:{screens:{[c.dataset.tovscreen]:c.checked}}}));
  $('ov-scrimb').onchange = e => setOverlays({scrimBottom:{on:e.target.checked}});
  $('ov-scrimb-i').oninput = e => setOverlays({scrimBottom:{intensity:+e.target.value}});
  $('ov-scrimt').onchange = e => setOverlays({scrimTop:{on:e.target.checked}});
  $('ov-scrimt-i').oninput = e => setOverlays({scrimTop:{intensity:+e.target.value}});
  $('ov-glow').onchange = e => setOverlays({glow:{on:e.target.checked}});
  $('ov-glow-i').oninput = e => setOverlays({glow:{intensity:+e.target.value}});
  document.querySelectorAll('[data-ovscreen]').forEach(c => c.onchange = () => setOverlays({screens:{[c.dataset.ovscreen]:c.checked}}));
  drawOverlays();
  const hist = [], playlist = [], userBgs = [];
  let planReady = false;
  S.annCustom = (Array.isArray(S.annCustom) ? S.annCustom : []).filter(t => t && t.custom && typeof t.id === 'string' && /^[\w-]+$/.test(t.id) && t.name)
    .map(t => ({...t, name:String(t.name).slice(0, 40), kick:String(t.kick || 'Announcement').slice(0, 60),
      accent:/^#[0-9a-f]{6}$/i.test(t.accent || '') ? t.accent : '#ffd23f',
      accent2:/^#[0-9a-f]{6}$/i.test(t.accent2 || '') ? t.accent2 : '#f59e0b',
      title:String(t.title || ''), when:String(t.when || ''), where:String(t.where || ''),
      design:cleanDesign(t.design, guessDesign(t.title)),
      details:(Array.isArray(t.details) ? t.details : []).map(String).slice(0, 12)}));
  let saved = (Array.isArray(store.get('announcements', [])) ? store.get('announcements', []) : [])
    .map(a => cleanAnn(a, S.annCustom)).filter(a => a && a.title);
  const render = () => { for (const s of Object.values(stages)) s.render(); drawConsole(); };
  const saveLive = () => {
    if (!liveRestoreReady) return;
    const live = {at:Date.now(), next:S.next || '', cur:cur ? {...cur} : null};
    if (S.annShow && S.ann) { live.annShow = true; live.ann = {...S.ann}; }
    else if (S.slideShow && S.slide) { live.slideShow = true; live.slide = {...S.slide}; delete live.slide.img; delete live.slide.bgImg; }
    else if (S.show && S.verse) { live.show = true; live.verse = {...S.verse}; delete live.verse.bgImg; }
    else { store.set('live', null); return; }
    store.set('live', live);
  };
  let changed = () => { render(); send(); saveLive(); };
  addEventListener('pagehide', saveLive);
  buildOutputs();
  let bibleError = false;
  try { await loadBible(); } catch (e) { bibleError = true; }
  // Even if the Bible text failed, keep going: every button below must still be
  // wired, with the problem explained in the status line (see the end of init).

  // ---------- which screens are open ----------
  const onPresence = d => {
    if (!d || !d.id) return;
    if (d.type === 'hello') {
      const prev = seen[d.id], now = Date.now();
      seen[d.id] = {role:d.role, at:now, resendAt:prev ? prev.resendAt : 0};
      // Re-send whenever a screen reports it is behind — not only when it
      // first appears — so a missed update heals within seconds instead of
      // leaving the presenting screen on an older verse/backdrop.
      if (syncNeedsResend(d, WIN_ID, syncSeq, now, seen[d.id].resendAt, frozen, WIN_START)) {
        seen[d.id].resendAt = now; send();
      }
      drawLinks();
    }
    if (d.type === 'bye') { delete seen[d.id]; drawLinks(); }
  };
  chan && chan.addEventListener('message', e => onPresence(e.data));
  // Output windows also say hello through localStorage (the file:// fallback).
  addEventListener('storage', e => {
    if (e.key !== SYNC_HELLO_KEY || !e.newValue) return;
    let d; try { d = JSON.parse(e.newValue); } catch (err) { return; }
    if (d && d.type === 'hello' && d.at && Date.now() - d.at > 15000) return; // stale
    onPresence(d);
  });
  function drawLinks() {
    const now = Date.now();
    for (const o of S.outputs) {
      const on = Object.values(seen).some(x => x.role === o.id && now - x.at < 8000);
      const html = on ? '<span class="dot">● open</span>' : 'not open';
      if ($('st-' + o.id)) $('st-' + o.id).innerHTML = html; if ($('ost-' + o.id)) $('ost-' + o.id).innerHTML = html;
    }
  }
  setInterval(drawLinks, 4000);
  async function findDisplays() {
    if (!('getScreenDetails' in window)) { status('This browser cannot list displays. Use Google Chrome, or press Windows key + P and choose “Extend”, then drag each screen window onto the projector.'); return; }
    try {
      screenInfo = await window.getScreenDetails();
      const fill = () => {
        const other = screenInfo.screens.findIndex(s => s !== screenInfo.currentScreen);
        if (other >= 0) S.outputs.forEach(o => { if (o.disp == null || !screenInfo.screens[o.disp]) o.disp = other; });
        saveOutputs(); buildOutputs();
        status(screenInfo.screens.length > 1 ? 'Found ' + screenInfo.screens.length + ' displays. Pick one, then open a screen on it and click it once for full screen.' : 'Only one display found. Plug in the projector, press Windows key + P, choose “Extend”, then try again.');
      };
      fill(); screenInfo.onscreenschange = fill;
    } catch (e) { status('Display access was not allowed (' + (e.name || e) + '). Allow “Window management” for this site, or drag the windows onto the projector by hand.'); }
  }
  $('finddisp').onclick = findDisplays;

  // ---------- verses ----------
  // ---------- Bible versions (all public domain, so they can ship with the app) ----------
  const VERSIONS = {KJV:'King James Version', NHEB:'New Heart English Bible (modern English)', ASV:'American Standard Version', BBE:'Bible in Basic English', YLT:"Young's Literal Translation"};
  const VER_ALIASES = [['KJV', /king james|kjv|authori[sz]ed version/], ['NHEB', /new heart|nheb|modern english/], ['ASV', /american standard|asv/], ['BBE', /basic english|bbe/], ['YLT', /young'?s literal|literal translation|ylt/]];
  const NOT_FREE = /\b(niv|new international|nkjv|new king james|esv|english standard|nlt|new living|amplified|the message|nasb|new american standard|csb|christian standard|good news|gnt|tpt|passion translation)\b/;
  const loaded = BIBLE ? {KJV:BIBLE} : {}, loading = {};
  function loadVersion(id) {
    if (loaded[id] || !VERSIONS[id]) return Promise.resolve(loaded[id] || null);
    return loading[id] || (loading[id] = loadBibleData(id)
      .then(d => { loaded[id] = d;
        // If the KJV failed at startup, a version that does load can still drive
        // reference detection, so the app recovers instead of staying broken.
        if (!P) { NAMES = d.map(b => b[0]); P = makeParser(NAMES, d); }
        if (id === 'KJV' && !BIBLE) BIBLE = d;
        return d; })
      .catch(() => { delete loading[id];
        // On the website, versions other than the KJV are saved for offline use
        // only after they have been opened once while online. From a local folder
        // a failure means the data file is missing (e.g. still inside the zip).
        status(IS_FILE
          ? 'The ' + id + ' could not be loaded. Keep the whole unzipped folder together, with the data folder next to index.html. Still showing the ' + S.ver + '.'
          : navigator.onLine === false
            ? 'The ' + id + ' is not saved on this computer yet. Connect to the internet and open it once — after that it will work offline. Still showing the ' + S.ver + '.'
            : 'Could not load the ' + id + '. Check the internet connection and try again. Still showing the ' + S.ver + '.');
        return null; }));
  }
  const textIn = (id, b, ch, v) => { const B = loaded[id]; const t = B && B[b] && B[b][1][ch - 1] && B[b][1][ch - 1][v - 1]; return t || null; };
  function makeVerse(r) {
    const last = r.v2 || r.v1, parts = [], ver = loaded[S.ver] ? S.ver : loaded.KJV ? 'KJV' : Object.keys(loaded)[0] || 'KJV', ver2 = S.ver2 && S.ver2 !== ver && loaded[S.ver2] ? S.ver2 : '';
    // Some verses are genuinely absent from ASV/BBE/NHEB (empty in the data). Never
    // substitute another version's words under this version's label — say so plainly.
    for (let v = r.v1; v <= last; v++) parts.push([v, textIn(ver, r.b, r.ch, v) || '(not in the ' + ver + ')']);
    const parts2 = ver2 ? parts.map(([v]) => [v, textIn(ver2, r.b, r.ch, v) || '(not in the ' + ver2 + ')']) : null;
    // One reference label per page (at most 2 verses), precomputed here because
    // output windows do not load the Bible/parser themselves.
    const pageRefs = [];
    for (let i = 0; i < parts.length; i += 2) {
      const a = r.v1 + i, b = Math.min(last, a + 1);
      pageRefs.push(P.label({b:r.b, ch:r.ch, v1:a, v2:b > a ? b : null}));
    }
    return {b:r.b, ch:r.ch, v1:r.v1, v2:r.v2, ref:P.label(r), pageRefs, page:0, parts, parts2, ver, ver2, key:r.key};
  }
  async function setVersion(id, which = 'ver') {
    if (id && !(await loadVersion(id))) return;
    S[which] = id; store.set(which, id);
    $(which === 'ver' ? 'ver' : 'ver2').value = id;
    if (S.verse && P) { const v = S.verse; S.verse = makeVerse({b:v.b, ch:v.ch, v1:v.v1, v2:v.v2, key:v.key}); S.verse.page = versePageOf(v).page;
      if (v.design) { S.verse.design = v.design; S.verse.bgSrc = v.bgSrc; S.verse.imgId = v.imgId; S.verse.bgImg = v.bgImg; }
      if (S.show) startReading(); }
    changed();
  }
  // a spoken or typed request like "read it in the ASV"
  function versionRequest(t) {
    const s = ' ' + t.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ') + ' ';
    const asked = /\b(in|read|reading|from|switch|change|use|using|give|show|put)\b.*\b(version|translation|bible|kjv|nheb|asv|bbe|ylt|niv|nkjv|esv|nlt|king james|basic english|american standard|new heart|literal)\b/.test(s) || /\b(kjv|nheb|asv|bbe|ylt|niv|nkjv|esv|nlt)\b/.test(s);
    if (!asked) return false;
    for (const [id, rx] of VER_ALIASES) if (rx.test(s)) { if (id !== S.ver) { setVersion(id); status('Switched to the ' + VERSIONS[id] + '.'); } return true; }
    const nf = s.match(NOT_FREE);
    if (nf) { status('The ' + nf[1].toUpperCase() + ' is copyrighted, so it cannot be built into the app. Still showing the ' + S.ver + '.'); return true; }
    return false;
  }
  $('ver').innerHTML = Object.entries(VERSIONS).map(([k, v]) => `<option value="${k}" title="${escH(v)}">${k}</option>`).join('');
  $('ver2').innerHTML = '<option value="">No 2nd version</option>' + Object.entries(VERSIONS).map(([k, v]) => `<option value="${k}" title="Side by side with the ${escH(v)}">2nd: ${k}</option>`).join('');
  $('ver').value = S.ver; $('ver2').value = S.ver2;
  $('ver').onchange = () => setVersion($('ver').value);
  $('ver2').onchange = () => setVersion($('ver2').value, 'ver2');
  if (S.ver !== 'KJV') setVersion(S.ver); if (S.ver2) setVersion(S.ver2, 'ver2');
  $('streamverse').value = S.streamVerse;
  $('streamverse').onchange = () => { S.streamVerse = $('streamverse').value; store.set('streamVerse', S.streamVerse); changed(); };
  function showRef(r, src) { if (!P) { status(bibleMissingMsg()); return; } S.verse = makeVerse(r); S.show = true; S.annShow = false; S.slideShow = false; addHistory(S.verse, src); startReading(); changed(); }

  // ---------- go back to the backdrop once the verse has been read aloud ----------
  // A range is read page by page (max 2 verses): when the transcript reaches
  // the end of the current page, move to the next page; only after the final
  // page does the old return-to-backdrop behaviour happen.
  let reading = null, readTimer = null;
  const SYN = {thee:'you', thou:'you', ye:'you', thy:'your', thine:'your', hath:'has', doth:'does', saith:'says', verily:'truly', unto:'to', lest:'unless'};
  const stem = w => SYN[w] || w.replace(/(ing|edly|ed|es|s)$/, '');
  const wordsOf = t => String(t).toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/'/g, '').split(/\s+/).filter(w => w.length > 3).map(stem);
  const near = (a, b) => { // one-letter speech-recognition slips on longer words
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
    let i = 0, j = 0, diff = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; } else { diff++; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } if (diff > 1) return false; } }
    return diff + (a.length - i) + (b.length - j) <= 1;
  };
  function startReading() {
    clearTimeout(readTimer);
    if (!S.verse) { reading = null; return; }
    const pg = versePageOf(S.verse);
    // Skip "(not in the ASV)" placeholders — nobody reads those aloud.
    const words = wordsOf(pg.parts.filter(p => !String(p[1]).startsWith('(')).map(p => p[1]).join(' '));
    reading = {key:S.verse.key, page:pg.page, pages:pg.pages, seq:words, uniq:new Set(words), heard:new Set(), end:words.slice(-3), shownAt:Date.now(), lastMatch:0, done:false};
  }
  // Move within the current range. Returns true if the page changed.
  function versePage(d, why) {
    if (!S.verse) return false;
    const pg = versePageOf(S.verse), next = pg.page + d;
    if (next < 0 || next >= pg.pages) return false;
    S.verse = {...S.verse, page:next};
    S.show = true; S.annShow = false; S.slideShow = false;
    startReading(); changed();
    const now = versePageOf(S.verse);
    status((why || (d > 0 ? 'Next verses: ' : 'Back to: ')) + now.ref + ' (page ' + (now.page + 1) + ' of ' + now.pages + ').');
    return true;
  }
  function backToBackdrop(why) {
    if (!S.show || S.annShow) return;
    S.show = false; changed(); status(why);
  }
  function trackReading(text) {
    if (!reading || !S.show || !S.verse || S.verse.key !== reading.key || versePageOf(S.verse).page !== reading.page || reading.done || !reading.uniq.size) return;
    let hit = false, furthest = -1;
    for (const w of wordsOf(text)) {
      let m = reading.uniq.has(w) ? w : null;
      if (!m) for (const u of reading.uniq) if (near(w, u)) { m = u; break; }
      if (m) { if (!reading.heard.has(m)) hit = true; reading.heard.add(m);
        const idx = reading.seq.lastIndexOf(m); if (idx > furthest) furthest = idx; }
    }
    if (hit) reading.lastMatch = Date.now();
    const cov = reading.heard.size / reading.uniq.size;
    const endHeard = reading.end.filter(w => reading.heard.has(w)).length >= Math.min(2, reading.end.length);
    const reachedEnd = furthest >= reading.seq.length - 4;
    // Tolerant of recognition errors/paraphrase, but unrelated speech (a few
    // shared words like "lord"/"god", never reaching the page's end) must not
    // advance or clear the verse.
    const read = (cov >= 0.45 && (endHeard || reachedEnd)) || cov >= 0.85;
    if (!read) return;
    if (reading.page < reading.pages - 1) {
      // More verses in the range: show the next page and keep listening.
      // A short pause lets the congregation finish the page they can see.
      reading.done = true;
      const k = reading.key, pg = reading.page;
      readTimer = setTimeout(() => {
        if (S.verse && S.verse.key === k && versePageOf(S.verse).page === pg && S.show)
          versePage(1, 'Read aloud — next verses: ');
      }, 1200);
    } else {
      reading.done = true;
      if ($('afterread').value === 'auto') { const k = reading.key; readTimer = setTimeout(() => { if (S.verse && S.verse.key === k) backToBackdrop('Verse read aloud. Back to the backdrop.'); }, 2500); }
    }
  }
  setInterval(() => {
    const secs = +$('hideafter').value;
    if (!secs || !reading || reading.done || !S.show || S.annShow || !S.verse || S.verse.key !== reading.key) return;
    if (Date.now() - Math.max(reading.shownAt, reading.lastMatch) > secs * 1000) {
      // Never cut away mid-range: an unread page moves on to the next page
      // after the operator's chosen wait; only the final page clears.
      if (reading.page < reading.pages - 1) versePage(1, 'Next verses: ');
      else { reading.done = true; backToBackdrop('Verse was on screen for a while, so it went back to the backdrop.'); }
    }
  }, 2000);
  for (const id of ['afterread', 'hideafter']) { $(id).value = store.get(id, id === 'afterread' ? 'auto' : '90'); $(id).onchange = () => store.set(id, $(id).value); }
  function step(d) {
    if (S.verse && S.show && versePage(d)) return; // finish the range first
    const SB = BIBLE || loaded[S.ver]; if (!S.verse || !SB) return; let {b, ch} = S.verse; let v = d > 0 ? (S.verse.v2 || S.verse.v1) + 1 : S.verse.v1 - 1;
    const chs = SB[b][1];
    if (v > chs[ch - 1].length) { if (ch < chs.length) { ch++; v = 1; } else return; }
    if (v < 1) { if (ch > 1) { ch--; v = chs[ch - 1].length; } else return; }
    showRef({b, ch, v1:v, v2:null, key:b + '.' + ch + '.' + v}, 'step');
  }
  function addHistory(v, src) {
    const i = hist.findIndex(h => h.key === v.key); if (i >= 0) hist.splice(i, 1);
    hist.unshift({key:v.key, ref:v.ref, v:{...v, page:0}, src, at:new Date()}); if (hist.length > 60) hist.pop();
  }
  const srcLabel = {heard:'heard', queued:'waiting, tap to show', typed:'typed', step:''};
  function drawConsole() {
    $('history').innerHTML = hist.map((h, i) => `<li class="${S.verse && S.verse.key === h.key && S.show ? 'cur' : ''}"><button data-i="${i}"><span>${escH(h.ref)}</span><small>${srcLabel[h.src] || ''} ${h.at.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})}</small></button></li>`).join('');
    $('toggle').textContent = S.show && !S.annShow ? 'Hide verse' : 'Show verse'; $('toggle').classList.toggle('on', S.show && !S.annShow);
    $('a-show').classList.toggle('on', S.annShow);
    const pg = versePageOf(S.verse);
    $('vpage-label').textContent = S.verse ? (S.show && !S.annShow && !S.slideShow ? pg.ref : 'Ready: ' + pg.ref) + (pg.pages > 1 ? ' · Page ' + (pg.page + 1) + ' of ' + pg.pages : '') : 'No verse yet';
    $('vpage-prev').disabled = !S.verse || pg.page <= 0;
    $('vpage-next').disabled = !S.verse || pg.page >= pg.pages - 1;
    $('mverse').checked = S.mverse; $('streambg').value = S.streamBg; $('caps').checked = S.caps;
    document.querySelectorAll('[data-mt]').forEach(c => c.checked = !!S.mediaOn[c.dataset.mt]);
    document.querySelectorAll('[data-ct]').forEach(c => c.checked = !!S.capsOn[c.dataset.ct]);
    document.querySelectorAll('[data-lay]').forEach(s => s.value = S.layout[s.dataset.lay]);
    $('master').classList.toggle('show', !!S.media.file);
    $('master').classList.toggle('audio', !!S.media.file && (S.media.file._hasVideo === false || /^audio\//.test(S.media.file.type || '')));
    const masterAudio = !!S.media.file && (S.media.file._hasVideo === false || /^audio\//.test(S.media.file.type || ''));
    $('mempty').hidden = !!S.media.file && !masterAudio;
    $('mempty').textContent = masterAudio ? '♪ ' + S.media.file.name + ' — audio plays over the backdrop, so the screens will not go black.'
      : 'No video yet — add a file above, then tap it in the list to play it.';
    $('mplay').textContent = S.media.playing ? 'Pause' : 'Play';
    $('mplay').disabled = !S.media.file && !playlist.length;
    $('mstop').disabled = !S.media.file;
    const ns = $('nowshowing');
    if (ns) ns.innerHTML = S.annShow && S.ann ? 'Now showing announcement: <b>' + escH(S.ann.title || '') + '</b>'
      : S.slideShow && S.slide ? 'Now showing slide: <b>' + escH(S.slide.title || 'Slide') + '</b>' + (S.slide.label ? ' · ' + escH(S.slide.label) : '')
      : S.show && S.verse ? 'Now showing <b>' + escH(versePageOf(S.verse).ref) + '</b>' + (versePageOf(S.verse).pages > 1 ? ' (page ' + (versePageOf(S.verse).page + 1) + ' of ' + versePageOf(S.verse).pages + ')' : '') + ' · ' + escH(S.verse.ver || '')
      : S.verse ? 'Ready: <b>' + escH(S.verse.ref) + '</b> — press Show verse.' : 'Nothing on screen yet.';
    const rc = $('recent');
    if (rc) rc.innerHTML = hist.length ? hist.slice(0, 8).map((h, i) => `<li class="${S.verse && S.verse.key === h.key && S.show ? 'cur' : ''}"><button data-recent="${i}" title="Show ${escH(h.ref)} again"><span>${escH(h.ref)}</span><small>${srcLabel[h.src] || ''}</small></button></li>`).join('') : '<li class="hint" style="margin:0">Verses you show will appear here.</li>';
    const bk = S.bg.kind === 'preset' ? 'p' + S.bg.i : 'f' + fileKey(S.bg.file);
    document.querySelectorAll('#bgs [data-k]').forEach(b => b.classList.toggle('on', b.dataset.k === bk));
    document.querySelectorAll('#playlist li').forEach((li, i) => li.classList.toggle('cur', playlist[i] === S.media.file));
    drawAnnList();
    if (planReady) document.querySelectorAll('#slidegrid .slide-thumb').forEach(b => {
      const [si, ii, k] = b.dataset.grid.split(',').map(Number);
      const on = !!(cur && cur.si === si && cur.ii === ii && cur.k === k && (S.slideShow || S.show || S.annShow));
      b.classList.toggle('cur', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }
  const showHist = i => { const h = hist[i]; if (!h) return; if (h.src === 'queued') h.src = 'heard'; S.verse = {...h.v, page:0}; S.show = true; S.annShow = false; S.slideShow = false; startReading(); changed(); };
  $('recent').onclick = e => { const b = e.target.closest('[data-recent]'); if (b) showHist(+b.dataset.recent); };
  $('history').onclick = e => { const b = e.target.closest('button'); if (!b) return; const h = hist[+b.dataset.i]; if (h.src === 'queued') h.src = 'heard'; S.verse = {...h.v, page:0}; S.show = true; S.annShow = false; startReading(); changed(); };
  $('toggle').onclick = () => { if (!S.verse) { status('No verse yet. Find one, or start listening.'); return; } if (S.annShow || S.slideShow) { S.annShow = false; S.slideShow = false; S.show = true; } else S.show = !S.show; if (S.show) startReading(); changed(); };
  $('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
  $('vpage-prev').onclick = () => versePage(-1);
  $('vpage-next').onclick = () => versePage(1);
  $('clear').onclick = () => { S.show = false; S.annShow = false; S.slideShow = false; S.caption = ''; changed(); };
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,select,textarea')) {
      // Esc in the verse search box clears the screen and leaves the box,
      // as the shortcut hint promises; typing elsewhere stays safe.
      if (e.key === 'Escape' && e.target.id === 'q') { S.show = false; S.annShow = false; S.slideShow = false; changed(); e.target.blur(); e.preventDefault(); }
      return;
    }
    if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
    else if ((e.key === 'PageDown' || e.key === 'PageUp') && S.show === 'verse' && S.verse && versePageOf(S.verse).pages > 1) {
      // A Plan verse item is paged by planStep below, so Next can move on to
      // the next item after the final page instead of getting stuck.
      const ci = cur && plan.sections[cur.si] && plan.sections[cur.si].items[cur.ii];
      if (!(ci && ci.type === 'verse')) { versePage(e.key === 'PageDown' ? 1 : -1); e.preventDefault(); }
    }
    else if (e.key === 'Escape') { S.show = false; S.annShow = false; S.slideShow = false; changed(); }
    else if (e.key === '/') { const t = document.querySelector('[data-tab="bible"]'); if (t) t.click(); $('q').focus(); e.preventDefault(); }
  });
  // tabs
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
    document.querySelectorAll('[data-tab]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
    document.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== b.dataset.tab);
    const panes = document.querySelector('.panes'); if (panes) panes.scrollTop = 0;
  });

  // Files kept on this computer (backdrops, media list, logo, plan pictures)
  // live in IndexedDB; their names/order live in localStorage via store.
  const idb = idbFiles;

  // ---------- backdrops ----------
  // The operator's own backdrop pictures/videos are kept on this computer
  // (file in IndexedDB under 'bg:<id>', list in localStorage), like the media
  // playlist, so they are still here next time — and delete/replace stick.
  let bgTouched = false; // operator picked a backdrop this session
  const saveUserBgs = () => store.set('userBgs', userBgs.map(f => ({id:f._id, name:f.name, type:f.type, lastModified:f.lastModified || 0})));
  const bgId = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const isBgFile = f => !!f && /^(image|video)\//.test(f.type || '');
  function drawBgs() {
    $('bgs').innerHTML = BGS.map((b, i) => `<button data-k="p${i}" style="background:${b.c}" aria-label="${escH(b.n)}"><span>${escH(b.n)}</span></button>`).join('') +
      userBgs.map((f, i) => `<div class="thumb"><button data-k="f${escH(fileKey(f))}" data-u="${i}" ${f.type.startsWith('image') ? `style="background-image:url('${urlFor(f)}')"` : ''} aria-label="Use backdrop ${escH(f.name)}"><span>${f.type.startsWith('video') ? 'Video: ' : ''}${escH(f.name)}</span></button><span class="thumbtools"><button type="button" class="bgt" data-bgreplace="${i}" title="Replace ${escH(f.name)} with another picture or video" aria-label="Replace ${escH(f.name)}">⇄</button><button type="button" class="bgt bgdel" data-bgdel="${i}" title="Delete ${escH(f.name)}" aria-label="Delete ${escH(f.name)}">✕</button></span></div>`).join('');
    drawConsole();
  }
  const setBgFile = f => { bgTouched = true; S.bg = {kind:'file', file:f}; store.set('bgFile', f._id || ''); };
  const setBgPreset = i => { bgTouched = true; S.bg = {kind:'preset', i}; store.set('bg', i); store.set('bgFile', ''); };
  async function deleteUserBg(i) {
    const f = userBgs[i]; if (!f) return;
    const active = S.bg.kind === 'file' && S.bg.file === f;
    // Deleting what is on the screens right now is the one case worth a
    // confirm; anything else goes straight away with a status message.
    if (active && !confirm('Delete "' + f.name + '"? It is on the screens now, so they will switch to a preset backdrop.')) return;
    userBgs.splice(i, 1);
    if (f._id) idb.del('bg:' + f._id);
    saveUserBgs();
    if (active) { const i0 = store.get('bg', 0); setBgPreset(BGS[i0] ? i0 : 0); }
    drawBgs(); changed(); revokeUrl(f);
    status('Deleted backdrop ' + f.name + (active ? '. The screens now show a preset backdrop.' : '.'));
  }
  let replaceAt = -1;
  $('bgs').onclick = e => {
    const del = e.target.closest('[data-bgdel]');
    if (del) { deleteUserBg(+del.dataset.bgdel); return; }
    const rep = e.target.closest('[data-bgreplace]');
    if (rep) { replaceAt = +rep.dataset.bgreplace; const f = userBgs[replaceAt];
      if (f) { status('Choose a picture or video to replace ' + f.name + '.'); $('bgreplace').click(); } return; }
    const b = e.target.closest('button'); if (!b || b.dataset.k == null) return;
    if (b.dataset.u != null) setBgFile(userBgs[+b.dataset.u]); else setBgPreset(+b.dataset.k.slice(1));
    changed();
  };
  $('bgreplace').onchange = async e => {
    const picked = e.target.files[0]; e.target.value = '';
    const i = replaceAt; replaceAt = -1;
    if (!picked || i < 0 || !userBgs[i]) return; // picker cancelled: nothing changes
    if (!isBgFile(picked)) { status('That file is not a picture or video, so ' + userBgs[i].name + ' was not replaced.'); return; }
    status('Checking ' + picked.name + '…');
    const f = await prepareBackdrop(picked);
    if (!f) { status(uploadFailMsg(picked, userBgs[i].name + ' stays as the backdrop.')); return; }
    const old = userBgs[i], active = S.bg.kind === 'file' && S.bg.file === old;
    f._id = old._id || bgId(); f._rev = (old._rev || 0) + 1; // same slot, fresh identity for the screens
    userBgs[i] = f;
    if (active) setBgFile(f);
    drawBgs(); changed(); revokeUrl(old);
    const kept = await idb.put('bg:' + f._id, f); saveUserBgs();
    status('Replaced ' + old.name + ' with ' + f.name + '.' + (kept ? '' : ' It is too big to keep for next time, so add it again after closing the app.'));
  };
  $('bgfile').onchange = async e => {
    const all = [...e.target.files]; e.target.value = '';
    if (!all.length) return;
    status('Checking ' + all.map(f => f.name).join(', ') + '…');
    const fs = [], refused = [];
    for (const picked of all) {
      const f = isBgFile(picked) ? await prepareBackdrop(picked) : null;
      if (f) fs.push(f); else refused.push(picked);
    }
    if (!fs.length) { status(uploadFailMsg(refused[0], 'No backdrop was added and the screens did not change.')); return; }
    for (const f of fs) { f._id = bgId(); userBgs.push(f); }
    setBgFile(fs[0]); drawBgs(); changed();
    let lost = 0; for (const f of fs) if (!(await idb.put('bg:' + f._id, f))) lost++;
    saveUserBgs();
    status('Added backdrop ' + fs.map(f => f.name).join(', ') + '. Use ⇄ on its tile to replace it or ✕ to delete it.' +
      (refused.length ? ' ' + refused.map(f => '“' + f.name + '”').join(', ') + ' could not be shown here, so ' + (refused.length === 1 ? 'it was' : 'they were') + ' not added — use a JPG or PNG picture, or an MP4 video.' : '') +
      (lost ? ' ' + lost + ' file(s) are too big to keep for next time.' : ''));
  };
  drawBgs();
  // Bring back the backdrops added last time, and the one that was on screen.
  Promise.all((store.get('userBgs', []) || []).map(async x => {
    if (!x || !x.id) return null;
    const b = await idb.get('bg:' + x.id); if (!b) return null;
    const f = b instanceof File ? b : new File([b], x.name || 'backdrop', {type:x.type || b.type, lastModified:x.lastModified || 0});
    f._id = x.id; return f;
  })).then(async fs => {
    // A backdrop saved by an older build may be a file this browser cannot
    // decode (it would have blacked the screens). Drop those on load and
    // fall back to a preset, with a plain explanation.
    const ok = [], dropped = [];
    for (const f of fs.filter(Boolean)) {
      if (await prepareBackdrop(f)) ok.push(f);
      else { dropped.push(f); idb.del('bg:' + f._id); }
    }
    if (!ok.length) { saveUserBgs(); }
    else {
      userBgs.unshift(...ok); // saved order first, anything just added stays after
      const want = store.get('bgFile', '');
      const active = !bgTouched && want && ok.find(f => f._id === want);
      if (active) S.bg = {kind:'file', file:active};
      else if (!bgTouched && want && dropped.some(f => f._id === want)) setBgPreset(1);
      drawBgs(); changed(); saveUserBgs();
    }
    if (dropped.length) status(dropped.map(f => '“' + f.name + '”').join(', ') +
      ' could not be shown here, so ' + (dropped.length === 1 ? 'it was' : 'they were') +
      ' removed from your backdrops and the screens are on a preset backdrop. Use a JPG or PNG picture, or an MP4 video.');
  });

  // ---------- media ----------
  const m = $('master');
  let masterKey = '';
  const syncMaster = () => { const k = fileKey(S.media.file); if (k !== masterKey) { masterKey = k; if (S.media.file) m.src = urlFor(S.media.file); else { m.removeAttribute('src'); m.load(); } } if (S.media.file) { if (S.media.playing && m.paused) m.play().catch(() => {}); if (!S.media.playing && !m.paused) m.pause(); } };
  const baseChanged = changed; changed = () => { baseChanged(); syncMaster(); };
  const isAudioFile = f => !!f && (f._hasVideo === false || /^audio\//.test(f.type || ''));
  function drawPlaylist() {
    $('playlist').innerHTML = playlist.map((f, i) => `<li><button data-i="${i}"><span>${isAudioFile(f) ? '♪' : '▶'} ${escH(f.name)}</span><small>${isAudioFile(f) ? 'audio' : 'video'}</small></button><button class="mdel" data-del="${i}" title="Remove from the list" aria-label="Remove ${escH(f.name)}">✕</button></li>`).join('');
    $('mcount').textContent = playlist.length ? playlist.length + (playlist.length === 1 ? ' item' : ' items') + ', kept on this computer' : 'No videos or audio yet.';
    $('mclear').hidden = !playlist.length; drawConsole();
  }
  // the list is kept on this computer (in the browser's storage) so it is still there next time
  const saveMedia = () => store.set('media', playlist.map(f => ({id:f._id, name:f.name, type:f.type, hasVideo:f._hasVideo})));
  const isMediaFile = f => !!f && (/^(video|audio)\//.test(f.type || '') ||
    /\.(mp4|m4v|mov|webm|mkv|mp3|m4a|wav|ogg|oga)$/i.test(f.name || ''));
  $('mfile').onchange = async e => {
    const all = [...e.target.files]; if (!all.length) return; e.target.value = '';
    status('Checking ' + all.map(f => f.name).join(', ') + '…');
    const fs = [], refused = [];
    for (const f of all) {
      const info = isMediaFile(f) ? await probeMedia(f) : null;
      if (info) { f._hasVideo = info.hasVideo; fs.push(f); } else refused.push(f);
    }
    if (!fs.length) { status(mediaRefusalMsg(refused, 'Nothing was added and the screens did not change.')); return; }
    for (const f of fs) { f._id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); playlist.push(f); }
    drawPlaylist(); status('Added ' + fs.length + (fs.length === 1 ? ' file' : ' files') + '. Tap one in the list to play it.' +
      (fs.some(isAudioFile) ? ' Audio plays over the backdrop, so the screens will not go black.' : '') +
      (refused.length ? ' ' + mediaRefusalMsg(refused, 'The playable files were added.') : ''));
    let lost = 0; for (const f of fs) if (!(await idb.put('m:' + f._id, f))) lost++;
    saveMedia(); if (lost) status(lost + ' file(s) are too big to keep for next time. They will play now, but add them again after closing the app.');
  };
  const removeMedia = i => { const f = playlist[i]; if (!f) return; if (S.media.file === f) S.media = {file:null, playing:false, t:0}; playlist.splice(i, 1); idb.del('m:' + f._id); saveMedia(); drawPlaylist(); changed(); status('Removed ' + f.name + '.'); };
  $('playlist').onclick = e => { const d = e.target.closest('[data-del]'); if (d) { removeMedia(+d.dataset.del); return; } const b = e.target.closest('button'); if (!b) return; S.media = {file:playlist[+b.dataset.i], playing:true, t:0}; changed(); m.currentTime = 0; };
  $('mclear').onclick = () => { for (const f of playlist) idb.del('m:' + f._id); playlist.length = 0; S.media = {file:null, playing:false, t:0}; saveMedia(); drawPlaylist(); changed(); status('All videos and audio removed.'); };
  $('mplay').onclick = () => { if (!S.media.file) { if (playlist[0]) { S.media = {file:playlist[0], playing:true, t:0}; changed(); } else status('Add a video file first.'); return; } S.media.playing = !S.media.playing; S.media.t = m.currentTime; changed(); };
  $('mstop').onclick = () => { S.media = {file:null, playing:false, t:0}; changed(); };
  $('mverse').onchange = e => { S.mverse = e.target.checked; changed(); };
  document.querySelectorAll('[data-mt]').forEach(c => c.onchange = () => { S.mediaOn = {...S.mediaOn, [c.dataset.mt]:c.checked}; store.set('mediaOn', S.mediaOn); changed(); });
  m.muted = false;
  let lastTick = 0;
  m.addEventListener('timeupdate', () => { S.media.t = m.currentTime; const n = Date.now(); if (n - lastTick > 2000) { lastTick = n; send(); } });
  m.addEventListener('seeked', () => { S.media.t = m.currentTime; send(); });
  m.addEventListener('play', () => { if (!S.media.playing) { S.media.playing = true; changed(); } });
  m.addEventListener('pause', () => { if (S.media.playing && !m.ended) { S.media.playing = false; S.media.t = m.currentTime; changed(); } });
  m.addEventListener('error', () => { if (!S.media.file) return;
    status('That file could not be played here (' + S.media.file.name + '). It may be a format this browser cannot play — try an MP4 video or MP3 audio file.');
    S.media = {file:null, playing:false, t:0}; changed(); });
  m.addEventListener('ended', () => { const i = playlist.indexOf(S.media.file); S.media = i >= 0 && i < playlist.length - 1 ? {file:playlist[i + 1], playing:true, t:0} : {file:null, playing:false, t:0}; changed(); });

  // ---------- livestream & captions settings ----------
  $('streambg').onchange = e => { S.streamBg = e.target.value; store.set('streamBg', S.streamBg); changed(); };
  $('caps').onchange = e => { S.caps = e.target.checked; store.set('caps', S.caps); changed(); };
  document.querySelectorAll('[data-ct]').forEach(c => c.onchange = () => { S.capsOn = {...S.capsOn, [c.dataset.ct]:c.checked}; store.set('capsOn', S.capsOn); changed(); });

  // ---------- find a verse ----------
  let found = [];
  $('find').onsubmit = e => {
    e.preventDefault(); const q = $('q').value.trim(); if (!q) return;
    const SB = BIBLE || loaded[S.ver];
    if (!P || !SB) { status(bibleMissingMsg()); return; }
    versionRequest(q);
    const r = P.detect(q, 'typed', true).refs;
    if (r.length) { showRef(r[r.length - 1], 'typed'); $('results').innerHTML = ''; status('Showing ' + P.label(r[r.length - 1]) + '.'); return; }
    const words = q.toLowerCase().split(/\s+/).filter(Boolean); found = [];
    outer: for (let b = 0; b < SB.length; b++) for (let c = 0; c < SB[b][1].length; c++) { const ch = SB[b][1][c]; for (let v = 0; v < ch.length; v++) { const t = ch[v].toLowerCase(); if (words.every(w => t.includes(w))) { found.push({b, ch:c + 1, v1:v + 1, v2:null, key:b + '.' + (c + 1) + '.' + (v + 1)}); if (found.length >= 40) break outer; } } }
    $('results').innerHTML = found.length ? found.map((r, i) => `<li><button data-i="${i}"><span><b>${escH(P.label(r))}</b>${escH(SB[r.b][1][r.ch - 1][r.v1 - 1])}</span></button></li>`).join('') : '<li class="hint">No verse found. Try a reference like “Rom 8:28”.</li>';
  };
  $('results').onclick = e => { const b = e.target.closest('button'); if (b) showRef(found[+b.dataset.i], 'typed'); };

  // ---------- announcements ----------
  let annTpl = ''; // wording template selected in the picker ('' = blank)
  let annDesign = 'bw', annImgId = '', annBgSrc = 'design', annPhotoId = '', annQrId = '';
  const form = () => cleanAnn({title:$('a-title').value.trim(), when:$('a-when').value.trim(), where:$('a-where').value.trim(), details:$('a-det').value.split('\n').map(s => s.trim()).filter(Boolean), tpl:annTpl, design:annDesign, imgId:annImgId, photoId:annPhotoId, qrId:annQrId, bgSrc:annBgSrc}, S.annCustom);
  const fill = a => { $('a-title').value = a.title || ''; $('a-when').value = a.when || ''; $('a-where').value = a.where || ''; $('a-det').value = (a.details || []).join('\n');
    annTpl = a.tpl || ''; const t = annTemplate(annTpl, S.annCustom);
    annDesign = cleanDesign(a.design, t ? t.design : guessDesign(a.title)); annImgId = a.imgId || '';
    annPhotoId = a.photoId || (t && t.photoId) || annPhotoId; annQrId = a.qrId || (t && t.qrId) || annQrId; // keep an uploaded photo/QR when tapping templates
    annBgSrc = cleanBgSrc(a.bgSrc || (t && t.bgSrc), annImgId);
    drawAnnTpl(); drawAnnDesign(); };
  // visual design swatches, shared by Notices and the Plan editor
  const designSwatches = (current, attr) => SLIDE_DESIGNS.map(d =>
    `<button type="button" class="design-swatch" ${attr}="${d.id}" aria-pressed="${current === d.id}" title="Use the ${escH(d.name)} slide design" style="background:${d.bg}"><span class="ds-aa" style="color:${d.accent}">Aa</span><span class="ds-name">${escH(d.name)}</span></button>`).join('');
  // background source picker, shared by Notices and the Plan editor
  const bgSrcPicker = (current, attr) => [['design','Design background'],['service','Service backdrop'],['upload','Upload picture']]
    .map(([v, label]) => `<button type="button" ${attr}="${v}" aria-pressed="${current === v}">${label}</button>`).join('');
  function drawAnnDesign() {
    $('anndesign').innerHTML = designSwatches(annDesign, 'data-anndesign');
    $('annbgsrc').innerHTML = bgSrcPicker(annBgSrc, 'data-annbgsrc');
    $('a-bgrow').hidden = annBgSrc !== 'upload';
    $('a-bgremove').hidden = !annImgId;
    $('a-bgname').textContent = annImgId ? 'Your picture is behind this slide.' :
      annBgSrc === 'upload' ? 'Choose a picture to go behind this slide.' :
      annBgSrc === 'service' ? 'The backdrop from Looks is behind this slide, and follows it if you change it.' : '';
    $('a-photoremove').hidden = !annPhotoId;
    $('a-photoname').textContent = annPhotoId ? 'Speaker photo is on this slide.' : 'For Ministering tonight — the photo sits beside the headline.';
    $('a-qrremove').hidden = !annQrId;
    $('a-qrname').textContent = annQrId ? 'QR picture is on this slide.' : 'For First time / Ways to give / Said yes slides.';
  }
  $('annbgsrc').onclick = e => {
    const b = e.target.closest('[data-annbgsrc]'); if (!b) return;
    annBgSrc = cleanBgSrc(b.dataset.annbgsrc, annImgId); drawAnnDesign();
    if (S.annShow) { S.ann = form(); changed(); }
    status({design:'Design background behind this announcement.', service:'Service backdrop behind this announcement — it follows the backdrop in Looks.', upload:'Upload a picture to go behind this announcement.'}[annBgSrc]);
  };
  $('anndesign').onclick = e => {
    const b = e.target.closest('[data-anndesign]'); if (!b) return;
    annDesign = cleanDesign(b.dataset.anndesign); drawAnnDesign();
    if (S.annShow) { S.ann = form(); changed(); }
    status(designOf(annDesign).name + ' design chosen for this announcement.');
  };
  $('a-bgfile').onchange = async e => {
    const picked = e.target.files[0]; e.target.value = ''; if (!picked) return;
    if (!/^image\//.test(picked.type || '')) { status('That file is not a picture, so it was not used as the slide background.'); return; }
    status('Checking ' + picked.name + '…');
    const f = await prepareImage(picked);
    if (!f) { status(uploadFailMsg(picked, 'The slide background did not change.')); return; }
    annBgSrc = 'upload';
    annImgId = 'annbg:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    f._id = annImgId; S.annBg = {id:annImgId, file:f};
    const kept = await idb.put(annImgId, f);
    drawAnnDesign();
    if (S.annShow) { S.ann = form(); changed(); }
    status(kept ? 'Your picture is now behind this announcement slide.' : 'Picture is showing now, but this browser could not keep it for next time.');
  };
  $('a-bgremove').onclick = () => {
    annImgId = ''; annBgSrc = 'design'; drawAnnDesign();
    if (S.annShow) { S.ann = form(); changed(); }
    status('Background picture removed. The design background is behind the slide again.');
  };
  const annPicUpload = (inputId, kind) => { $(inputId).onchange = async e => {
    const picked = e.target.files[0]; e.target.value = ''; if (!picked) return;
    if (!/^image\//.test(picked.type || '')) { status('That file is not a picture, so it was not used.'); return; }
    status('Checking ' + picked.name + '…');
    const f = await prepareImage(picked);
    if (!f) { status(uploadFailMsg(picked, 'The slide did not change.')); return; }
    const id = kind + ':' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    f._id = id; const kept = await idb.put(id, f);
    if (kind === 'photo') annPhotoId = id; else annQrId = id;
    drawAnnDesign(); if (S.annShow) { S.ann = form(); changed(); }
    status(kept ? (kind === 'photo' ? 'Speaker photo is on this slide.' : 'QR picture is on this slide.')
      : 'Picture is showing now, but this browser could not keep it for next time.');
  }; };
  annPicUpload('a-photofile', 'photo'); annPicUpload('a-qrfile', 'qr');
  $('a-photoremove').onclick = () => { annPhotoId = ''; drawAnnDesign();
    if (S.annShow) { S.ann = form(); changed(); } status('Speaker photo removed.'); };
  $('a-qrremove').onclick = () => { annQrId = ''; drawAnnDesign();
    if (S.annShow) { S.ann = form(); changed(); } status('QR picture removed.'); };
  function drawAnnTpl() {
    const all = [...ANN_TEMPLATES, ...(Array.isArray(S.annCustom) ? S.annCustom : [])];
    $('anntpl').innerHTML = all.map(t => `<span class="tplwrap"><button type="button" data-anntpl="${escH(t.id)}" aria-pressed="${(annTpl || 'classic') === t.id}" style="--ta:${escH(t.accent2 || t.accent)};--tb:${escH(t.accent)};background:${(designOf(t.design) || SLIDE_DESIGNS[0]).bg}${t.design === 'bwlight' ? ';color:#062a63' : ''}" title="Use the ${escH(t.name)} template"><span class="tpl-kick">${escH(t.kick)}</span><span class="tpl-name">${escH(t.name)}</span></button>${t.custom ? `<button type="button" class="tpl-del" data-anntpl-del="${escH(t.id)}" aria-label="Delete my ${escH(t.name)} template" title="Delete this template">✕</button>` : ''}</span>`).join('');
  }
  $('anntpl').onclick = e => {
    const del = e.target.closest('[data-anntpl-del]');
    if (del) { const t = annTemplate(del.dataset.anntplDel, S.annCustom);
      if (t && confirm('Delete your “' + t.name + '” template?')) {
        S.annCustom = S.annCustom.filter(x => x.id !== t.id); store.set('annTemplates', S.annCustom);
        if (annTpl === t.id) annTpl = ''; drawAnnTpl(); changed(); status('Deleted template “' + t.name + '”.'); }
      return; }
    const b = e.target.closest('[data-anntpl]'); if (!b) return;
    const t = annTemplate(b.dataset.anntpl, S.annCustom); if (!t) return;
    fill({title:t.title, when:t.when, where:t.where, details:t.details, tpl:t.id === 'classic' ? '' : t.id, design:t.design, bgSrc:t.bgSrc || 'design'});
    if (S.annShow) { S.ann = form(); changed(); }
    status(t.name + ' template chosen (' + designOf(t.design).name + ' design). Edit the words below, then Show announcement.');
    $('a-title').focus();
  };
  $('a-savetpl').onclick = () => {
    const a = form(); if (!a.title) { status('Give the announcement a title first, then save it as your template.'); return; }
    const base = annTemplate(annTpl, S.annCustom) || ANN_TEMPLATES[0];
    const d = designOf(annDesign) || designOf(base.design) || SLIDE_DESIGNS[0];
    const t = {id:'custom-' + Date.now().toString(36), custom:true, name:a.title.slice(0, 40),
      kick:base.kick, accent:d.accent, accent2:d.accent2 || d.accent, design:d.id,
      bgSrc:annBgSrc === 'upload' ? 'design' : annBgSrc,
      title:a.title, when:a.when, where:a.where, details:a.details, photoId:annPhotoId, qrId:annQrId};
    S.annCustom = [...(Array.isArray(S.annCustom) ? S.annCustom : []), t];
    try { localStorage.setItem('cp.annTemplates', JSON.stringify(S.annCustom)); }
    catch (e) { S.annCustom.pop(); status('That template could not be kept — browser storage is full.'); return; }
    annTpl = t.id; drawAnnTpl(); changed();
    status('Saved “' + t.name + '” as your template. It is in the template grid above.');
  };
  drawAnnTpl(); drawAnnDesign();
  function drawAnnList() {
    $('annlist').innerHTML = saved.map((a, i) => { const t = annTemplate(a.tpl, S.annCustom); const d = designOf(a.design); return `<li><button data-i="${i}" title="Show announcement: ${escH(a.title || 'Untitled')}"><span>${escH(a.title || 'Untitled')}</span><small>${escH([d ? d.name : (t && t.id !== 'classic' ? t.name : ''), a.when].filter(Boolean).join(' · '))}</small></button><button class="x" data-del="${i}" aria-label="Delete">✕</button></li>`; }).join('');
  }
  $('annform').onsubmit = e => { e.preventDefault(); const a = form(); if (!a.title) { status('Give the announcement a title first.'); return; }
    S.ann = a; S.annShow = true; S.slideShow = false; changed();
    const rawDetails = $('a-det').value.split('\n').map(x => x.trim()).filter(Boolean).length;
    if (rawDetails > 12) status('Showing the first 12 detail lines — more than that will not fit on one slide.'); };
  $('a-hide').onclick = () => { S.annShow = false; changed(); };
  $('a-save').onclick = () => { const a = form(); if (!a.title) return;
    const rawDetails = $('a-det').value.split('\n').map(x => x.trim()).filter(Boolean).length;
    const i = saved.findIndex(x => x.title === a.title); if (i >= 0) saved[i] = a; else saved.unshift(a);
    const kept = store.set('announcements', saved); drawAnnList();
    status(kept ? 'Saved “' + a.title + '”.' + (rawDetails > 12 ? ' Only the first 12 detail lines fit on a slide, so the rest were not saved.' : '')
      : 'Announcement “' + a.title + '” could NOT be saved — browser storage is full. It will be gone after a reload.'); };
  $('a-new').onclick = () => { fill({}); annBuf = ''; aiDraft = null; $('aistatus').textContent = ''; };
  $('annlist').onclick = async e => {
    const d = e.target.closest('[data-del]'); if (d) { saved.splice(+d.dataset.del, 1); if (!store.set('announcements', saved)) status(SAVE_FAIL); drawAnnList(); return; }
    const b = e.target.closest('button[data-i]'); if (!b) return; const a = saved[+b.dataset.i]; fill(a);
    if (a.imgId && !(S.annBg && S.annBg.id === a.imgId && S.annBg.file)) { const f = asFile(await idb.get(a.imgId), a.imgId); if (f) S.annBg = {id:a.imgId, file:f}; }
    S.ann = a; S.annShow = true; S.slideShow = false; changed();
  };
  // live typing updates the slide while it is showing
  for (const id of ['a-title', 'a-when', 'a-where', 'a-det']) $(id).addEventListener('input', () => { if (S.annShow) { S.ann = form(); changed(); } });

  // AI: turn the spoken announcement into a slide
  $('apikey').value = store.get('apikey', '');
  $('apikey').onchange = e => { store.set('apikey', e.target.value.trim()); client = null; };
  $('annauto').checked = store.get('annauto', true);
  $('annauto').onchange = e => store.set('annauto', e.target.checked);
  // The one place to update if Anthropic renames/retires the model or beta.
  const CLAUDE_MODEL = 'claude-opus-5-5';
  const CLAUDE_BETAS = ['server-side-fallback-2026-07-01'];
  let client = null, Anthropic = null, annBuf = '', aiBusy = false, aiPending = false, aiLast = 0, aiWordsAt = 0, aiDraft = null, aiTimer = null;
  const SCHEMA = {type:'object', additionalProperties:false, required:['is_announcement', 'title', 'when', 'where', 'details'], properties:{
    is_announcement:{type:'boolean', description:'true once the speech contains a real church announcement worth a slide'},
    title:{type:'string', description:'Short event or notice name, at most 6 words'},
    when:{type:'string', description:'Day, date and time as spoken, short. Empty if not said'},
    where:{type:'string', description:'Place, short. Empty if not said'},
    details:{type:'array', items:{type:'string'}, description:'Up to 4 short key points (who it is for, what to bring, contact, cost). Each under 12 words'}
  }};
  const SYSTEM = `You make one presentation slide from live speech recognition of a church announcement, said by a clerk or preacher during a service.
The transcript comes from speech recognition, so expect missing punctuation and misheard words: fix obvious mistakes using context.
You receive the slide as it is now and the transcript so far. Return the whole updated slide for the announcement currently being made.
If the speaker has moved on to a new announcement, return a slide for the new one only. Keep wording short, warm and clear for a big screen. Never invent dates, times, places, names, phone numbers or amounts that were not said.
If nothing in the transcript is an announcement yet, set is_announcement to false and leave the other fields empty.`;
  async function getClient() {
    const key = store.get('apikey', '');
    if (!key) return null;
    if (!Anthropic) {
      if (IS_FILE) throw new Error('AI features do not work from a double-clicked file. ' + LAUNCHER_HINT[0].toUpperCase() + LAUNCHER_HINT.slice(1) + ', or type the slide by hand here.');
      try { Anthropic = (await import('../vendor/anthropic-sdk.mjs')).default; }
      catch (e) { throw new Error('the AI library could not be loaded. Reload the page, or type the slide by hand.'); }
    }
    if (!client) client = new Anthropic({apiKey:key, dangerouslyAllowBrowser:true, maxRetries:1});
    return client;
  }
  async function aiUpdate(force = false) {
    // If a call is already running, remember to run again afterwards instead of
    // dropping the newest transcript chunk (which used to stall the final update).
    if (aiBusy) { aiPending = true; return; }
    const words = annBuf.split(/\s+/).filter(Boolean).length;
    if (!force && words - aiWordsAt < 5) return;
    if (force && words <= aiWordsAt) return;
    let c;
    try { c = await getClient(); }
    catch (e) { $('aistatus').textContent = 'AI unavailable: ' + (e.message || e); return; }
    if (!c) { $('aistatus').textContent = 'Add a Claude API key under “AI and settings” to make slides from speech. Until then, type the slide here.'; return; }
    aiBusy = true; aiLast = Date.now(); aiWordsAt = words;
    $('aistatus').textContent = 'AI is writing the slide…';
    try {
      const res = await c.beta.messages.create({
        model:CLAUDE_MODEL, max_tokens:4000,
        betas:CLAUDE_BETAS, fallbacks:'default',
        output_config:{effort:'low', format:{type:'json_schema', schema:SCHEMA}},
        system:SYSTEM,
        messages:[{role:'user', content:`Slide now:\n${JSON.stringify(aiDraft || form())}\n\nTranscript so far:\n${annBuf.slice(-4000)}`}]
      });
      if (res.stop_reason === 'refusal') { $('aistatus').textContent = 'The AI declined this text. Type the slide instead.'; return; }
      const txt = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
      const out = JSON.parse(txt);
      if (!out.is_announcement || !out.title) { $('aistatus').textContent = 'Listening for an announcement…'; return; }
      aiDraft = {title:out.title, when:out.when, where:out.where, details:(out.details || []).slice(0, 4)};
      fill(aiDraft);
      $('aistatus').textContent = 'AI updated the slide at ' + new Date().toLocaleTimeString([], {hour:'numeric', minute:'2-digit'}) + '.';
      if ($('annauto').checked) { S.ann = cleanAnn({...aiDraft, tpl:annTpl, design:annDesign, imgId:annImgId, photoId:annPhotoId, qrId:annQrId, bgSrc:annBgSrc}, S.annCustom); S.annShow = true; S.slideShow = false; changed(); }
    } catch (e) {
      const A = Anthropic;
      if (A && e instanceof A.AuthenticationError) $('aistatus').textContent = 'The API key was not accepted. Check it under “AI and settings”.';
      else if (A && e instanceof A.RateLimitError) $('aistatus').textContent = 'The AI is busy (rate limit). It will try again shortly.';
      else if (A && e instanceof A.APIConnectionError) $('aistatus').textContent = 'Could not reach the AI. Check the internet connection.';
      else if (A && e instanceof A.APIError) $('aistatus').textContent = 'AI error: ' + (e.message || e.status);
      else $('aistatus').textContent = 'AI error: ' + (e.message || e);
    } finally {
      aiBusy = false;
      if (aiPending) { aiPending = false; clearTimeout(aiTimer); aiTimer = setTimeout(() => aiUpdate(true), 300); }
    }
  }
  function annHeard(text) {
    annBuf = (annBuf + (annBuf ? ' ' : '') + text.trim()).slice(-8000);
    clearTimeout(aiTimer);
    const wait = Math.max(0, 5000 - (Date.now() - aiLast));
    aiTimer = setTimeout(aiUpdate, wait);
  }

  // ---------- listening ----------
  let offlineReady = false;
  $('offline').checked = store.get('offline', false);
  $('offline').onchange = e => { store.set('offline', e.target.checked); offlineReady = false; status(e.target.checked ? 'Offline listening on. Tap “Start listening” to set it up.' : 'Offline listening off.'); };
  let listening = false, rec = null, finals = '', partial = '', lastTail = '', pendTimer = null; const fired = {};
  const mode = () => $('mode').value;
  const modeLabel = () => ({sermon:'Bible verses only', points:'sermon points', ann:'announcements'})[mode()] || mode();
  $('mode').onchange = () => { status(mode() === 'ann' ? 'Now listening for announcements. The AI turns them into a slide.'
      : mode() === 'points' ? 'Now listening for sermon points. Say “my topic today is…”, then “my first point is…”.'
      : 'Now listening for Bible verses only. Sermon points, topics and ordinary speech will be ignored.');
    if (mode() === 'ann') { annBuf = ''; aiWordsAt = 0; aiDraft = null; } };
  function drawTranscript() {
    const tr = $('transcript');
    tr.innerHTML = (escH(finals.slice(-1200)) + (partial ? ' <i>' + escH(partial) + '</i>' : '')) || '<i>Listening…</i>';
    tr.scrollTop = tr.scrollHeight;
  }
  let capTimer = null, capLast = 0;
  function setCaption(t) {
    if (!S.caps) return;
    S.caption = t.trim().split(/\s+/).slice(-16).join(' ');
    const n = Date.now(); if (n - capLast > 250) { capLast = n; changed(); } else { clearTimeout(capTimer); capTimer = setTimeout(changed, 260); }
  }
  function consider(text, final, viaAlt) {
    if (!P || !(BIBLE || loaded[S.ver])) return false;
    const {norm, refs} = P.detect(text, 'spoken', final);
    const cands = refs.map(r => ({r, pos:r.start, atEnd:r.atEnd}));
    if ($('follow').checked && S.verse) for (const v of P.detectVerseOnly(norm, refs)) {
      const n = (BIBLE || loaded[S.ver])[S.verse.b][1][S.verse.ch - 1].length; if (v.v1 < 1 || v.v1 > n) continue;
      const v2 = v.v2 && v.v2 > v.v1 ? Math.min(v.v2, n, v.v1 + 11) : null;
      cands.push({r:{b:S.verse.b, ch:S.verse.ch, v1:v.v1, v2, key:S.verse.b + '.' + S.verse.ch + '.' + v.v1 + (v2 ? '-' + v2 : '')}, pos:v.start, atEnd:v.atEnd});
    }
    if (!cands.length) return false;
    cands.sort((a, b) => a.pos - b.pos);
    const best = cands[cands.length - 1];
    const go = () => {
      const now = Date.now();
      if (final) for (const c of cands) if (c !== best && !(fired[c.r.key] > now - 20000)) { fired[c.r.key] = now; addHistory(makeVerse(c.r), 'queued'); }
      const k = best.r.key;
      if (S.verse && S.verse.key === k && S.show) return;
      if (fired[k] > now - 20000) return;
      fired[k] = now;
      if ($('auto').checked) showRef(best.r, 'heard'); else { addHistory(makeVerse(best.r), 'queued'); drawConsole(); }
      // Show the corrected reference even when the raw transcript misheard
      // it ("some 23"), so the operator knows it worked.
      status('Heard ' + P.label(best.r) + (best.r.alias && best.r.heardAs ? ' — recognised from “' + best.r.heardAs + '”' : viaAlt ? ' — recognised from another hearing of that phrase' : '') + '.');
    };
    clearTimeout(pendTimer);
    if (final || !best.atEnd) go(); else pendTimer = setTimeout(go, 700);
    return true;
  }
  // If the top transcript has no reference, check the recognizer's other
  // hearings of the same phrase before giving up (Bible-verses mode only).
  function considerAlts(alts, final) {
    for (const a of alts || []) if (a && consider(lastTail + ' ' + a, final, true)) return true;
    return false;
  }
  // spoken commands: "next verse" / "next", "previous verse" / "go back"
  let cmdFired = false, cmdAt = 0;
  const NEXT = /\b(next verse|next one|next please|the next verse|go to the next|move to the next|go next|continue to verse)\b/;
  const PREV = /\b(previous verse|go back a verse|go back one|the verse before|back one verse|last verse again)\b/;
  function command(t, final) {
    const onPlan = mode() !== 'sermon' && S.slideShow && typeof cur !== 'undefined' && cur;
    if ((!S.verse && !onPlan) || cmdFired || Date.now() - cmdAt < 2500) return false;
    const s = ' ' + t.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ') + ' ';
    const bare = s.trim();
    let d = 0;
    if (NEXT.test(s) || (final && /^(next|next next|and next|okay next|ok next)$/.test(bare))) d = 1;
    else if (PREV.test(s) || (final && /^(previous|go back|back)$/.test(bare))) d = -1;
    if (!d) return false;
    cmdFired = true; cmdAt = Date.now();
    if (onPlan) { planStep(d); status(d > 0 ? 'Heard “next”. Moved to the next slide.' : 'Heard “go back”. Moved to the previous slide.'); }
    else { step(d); status(d > 0 ? 'Heard “next”. Moved to ' + versePageOf(S.verse).ref + '.' : 'Heard “go back”. Moved to ' + versePageOf(S.verse).ref + '.'); }
    return true;
  }
  function onPartial(t, alts) { partial = t; drawTranscript(); setCaption(t);
    if (mode() === 'sermon') { if (!command(t, false) && !consider(lastTail + ' ' + t, false)) considerAlts(alts, false); trackReading(t); }
    else if (mode() === 'points') follow(t); }
  function onFinal(t, alts) {
    partial = ''; clearTimeout(pendTimer); finals += (finals ? ' ' : '') + t.trim(); drawTranscript(); setCaption(t);
    if (mode() === 'sermon') versionRequest(t);
    translateCaption(t);
    // "Bible verses only" means exactly that: scripture references (and
    // verse navigation / read-aloud paging) act; sermon topic/points,
    // song/notes following and announcement AI never trigger from it.
    // Those need their own listening mode, chosen on purpose above.
    if (mode() === 'sermon') { const was = cmdFired; if (!command(t, true) && !was && !consider(lastTail + ' ' + t, true)) considerAlts(alts, true); trackReading(t); }
    else if (mode() === 'points') { follow(t); sermonPoints(t); }
    else annHeard(t);
    cmdFired = false;
    lastTail = t.trim().split(/\s+/).slice(-5).join(' ');
  }
  const ui = () => { $('listen').classList.toggle('on', listening); $('listen').textContent = listening ? 'Listening… tap to stop' : 'Start listening'; };
  // inside a Claude app page the microphone comes through Claude's dictation
  let dict = null;
  if (window.claude && typeof window.claude.use === 'function') window.claude.use('dictation').then(d => { if (!d) return; dict = d;
    d.onPartial(({text}) => onPartial(text)); d.onFinal(({text}) => onFinal(text));
    d.onState(({state, reason}) => { listening = state === 'listening'; ui(); if (!listening && reason && reason !== 'stopped' && reason !== 'viewer_stopped') status('Listening paused (' + reason + '). Tap “Start listening” to carry on.'); });
  }).catch(() => {});
  $('listen').onclick = () => {
    if (listening) { listening = false; ui(); if (dict) dict.stop().catch(() => {}); if (rec) try { rec.stop(); } catch (e) {} return; }
    if (dict && !$('offline').checked) { dict.start().then(() => status('Listening for ' + modeLabel() + (mode() === 'sermon' ? '. Say a reference like “Psalm 1 verse 6”.' : '.'))).catch(e => { const r = String(e && (e.code || e.message) || e); status(r.includes('not_granted') ? 'Microphone permission was declined.' : 'Could not start the microphone (' + r + ').'); }); return; }
    if (IS_FILE) { status('Microphone listening does not work from a double-clicked file. Close this tab, ' + LAUNCHER_HINT + ' — listening works there in Chrome or Edge (it needs internet for the speech service, unless offline listening is set up).'); return; }
    const offline = $('offline').checked;
    const SR = offline ? window.SpeechRecognition : (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) { status(offline ? 'This browser cannot listen offline. Update Google Chrome to the newest version, or turn off offline listening.' : 'Live listening needs Google Chrome or Microsoft Edge on a computer.'); return; }
    if (offline && typeof SR.available === 'function' && !offlineReady) {
      const opts = {langs:[$('lang').value], processLocally:true, quality:'dictation'};
      status('Checking offline speech for ' + $('lang').selectedOptions[0].text + '…');
      SR.available(opts).catch(() => 'unavailable').then(r => {
        if (r === 'available') { offlineReady = true; status('Offline listening is ready. Tap “Start listening”.'); }
        else if (r === 'unavailable') status('Offline listening is not available for this accent on this computer. Try English (US), or turn off offline listening.');
        else { status('Downloading the offline speech pack (once, needs internet)…'); SR.install(opts).then(ok => status(ok ? 'Offline speech pack installed. Tap “Start listening”.' : 'The offline speech pack did not download. Try again with internet.')).catch(e => status('Could not download the offline speech pack (' + (e.name || e) + ').')); }
      });
      return;
    }
    rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = $('lang').value;
    try { rec.maxAlternatives = 5; } catch (e) {}
    if (offline) rec.processLocally = true;
    rec.onresult = e => { let interim = '', interimAlts = []; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i];
      const alts = []; for (let j = 1; j < r.length; j++) if (r[j] && r[j].transcript) alts.push(r[j].transcript);
      if (r.isFinal) onFinal(r[0].transcript, alts); else { interim += r[0].transcript; interimAlts = interimAlts.concat(alts); } }
      if (interim) onPartial(interim, interimAlts); };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { listening = false; ui(); status(IS_FILE ? 'The microphone is blocked for local files. Close this tab, ' + LAUNCHER_HINT + ', then press Start listening there.' : 'The microphone is blocked. Click the lock/tune icon by the web address, allow the microphone for this site, then press Start listening again.'); }
      else if (e.error === 'network') { listening = false; ui(); status('Speech recognition could not reach its online service — it needs an internet connection (even on localhost). Check the connection and press Start listening again, or set up offline listening in Chrome.'); }
      else if (e.error === 'audio-capture') { listening = false; ui(); status('No microphone was found. Plug one in, check it is chosen in the computer sound settings, then press Start listening again.'); }
    };
    rec.onend = () => { if (listening) setTimeout(() => { if (listening) try { rec.start(); } catch (e) {} }, 150); };
    listening = true; ui();
    try { rec.start(); status('Listening for ' + modeLabel() + (mode() === 'sermon' ? '. Say a reference like “Psalm 1 verse 6”.' : '.')); } catch (e) { listening = false; ui(); status('Could not start the microphone.'); }
  };
  $('lang').value = store.get('lang', 'en-US');
  $('lang').onchange = () => { store.set('lang', $('lang').value); offlineReady = false; if (rec && listening) { rec.lang = $('lang').value; try { rec.stop(); } catch (e) {} } };

  // ================= service plan, songs, notes, quick controls =================
  const TYPES = {text:'Text', song:'Song', notes:'Notes', image:'Picture', verse:'Verse', ann:'Announcement'};
  // No default service plan: a fresh start is a blank layout the operator
  // builds themselves (+ Section, then + Add). Saved plans/shows from older
  // builds are kept exactly as they are — Clear plan removes them on purpose.
  const clone = o => JSON.parse(JSON.stringify(o));
  const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let plan = cleanPlanData(store.get('plan', null)) || {sections:[]}, cur = null;
  ensurePlanIds(plan);
  let shows = (Array.isArray(store.get('shows', [])) ? store.get('shows', []) : [])
    .map(s => s && s.plan && cleanPlanData(s.plan) ? {id:String(s.id || newId('show')), name:String(s.name || 'Untitled show'), plan:cleanPlanData(s.plan)} : null)
    .filter(Boolean);
  shows.forEach(s => ensurePlanIds(s.plan));
  let currentShowId = store.get('currentShowId', '');
  if (!shows.some(s => s.id === currentShowId)) currentShowId = '';
  let planBase = store.get('planBase', null);
  if (typeof planBase !== 'string') planBase = JSON.stringify(plan);
  const planItems = () => plan.sections.reduce((a, s) => a + s.items.length, 0);
  const planDirty = () => JSON.stringify(plan) !== planBase;
  const savePlan = () => store.set('plan', plan) && store.set('planBase', planBase) && store.set('currentShowId', currentShowId);
  const saveShows = () => store.set('shows', shows);
  const SAVE_FAIL = 'This browser could not keep that — its storage is full. It is on screen now, but it will be gone after a reload. Export the show as a file to keep it safe, and delete old shows or songs you no longer need.';
  const confirmDiscard = action => !planDirty() || !planItems() ||
    confirm('This show has changes that are not saved as a named show yet. ' + action + ' without saving them? Press Cancel, then “Save show”, if you want to keep them.');
  const lines = t => String(t || '').split('\n').map(s => s.trim()).filter(Boolean);
  function slidesOf(it) {
    const look = {design:cleanDesign(it.design, guessDesign(it.title, it.tpl)),
      bgSrc:cleanBgSrc(it.bgSrc, it.imgId), imgId:it.imgId || '',
      photoId:it.photoId || '', qrId:it.qrId || '', tpl:it.tpl || ''};
    if (it.type === 'song') return parseSongSlides(it.text, it.title)
      .map(sl => ({...sl, kind:'song', kicker:'', ...look}));
    if (it.type === 'notes') { const blocks = String(it.text || '').split(/\n\s*\n/); const parts = blocks.length > 1 ? blocks.map(lines) : lines(it.text).map(l => [l]);
      return parts.filter(p => p.length).map(p => ({title:it.title, lines:p, kind:'notes', kicker:'Sermon notes', ...look})); }
    if (it.type === 'text') { const t = annTemplate(it.tpl, S.annCustom);
      return [{title:it.title, lines:lines(it.text), kind:'text', ...look,
      kicker:t && t.id !== 'classic' ? t.kick : (/welcome/i.test(it.title || '') ? 'Good to see you' : '')}]; }
    return [{title:it.title, lines:[]}];
  }
  const flat = () => { const out = []; plan.sections.forEach((s, si) => s.items.forEach((it, ii) => slidesOf(it).forEach((sl, k) => out.push({si, ii, k, it, sl})))); return out; };
  const posOf = c => c ? flat().findIndex(x => x.si === c.si && x.ii === c.ii && x.k === c.k) : -1;
  async function showPlan(si, ii, k = 0) {
    const it = plan.sections[si] && plan.sections[si].items[ii]; if (!it) return;
    cur = {si, ii, k};
    if (it.type === 'verse') { if (!P) { status(bibleMissingMsg()); } const found = P ? planVerseRef(it, P) : {ref:null};
      if (found.ref) { showRef(found.ref, 'typed');
        if (found.mismatch) status('Careful: this plan item is titled “' + it.title + '” but its reference box says “' + it.text + '”, so the screens show ' + S.verse.ref + '. Edit the item if that is not the verse you want.');
        // design background behind the verse panel; paging/size/position untouched
        if (S.verse) { S.verse.design = cleanDesign(it.design, guessDesign(it.title));
          S.verse.bgSrc = cleanBgSrc(it.bgSrc, it.imgId); S.verse.imgId = it.imgId || '';
          if (it.imgId && S.verse.bgSrc === 'upload') { const f = asFile(await idb.get(it.imgId), it.imgId); if (f) S.verse.bgImg = f; }
          changed(); } }
      else { cur = null; status('This verse slide needs a Bible reference. Edit it and type one in the reference box or the title, e.g. Romans 2:3-6 — nothing was shown.'); drawPlan(); return; } }
    else if (it.type === 'ann') { const l = String(it.text || '').split('\n').map(x => x.trim());
      S.ann = cleanAnn({title:it.title, when:l[0] || '', where:l[1] || '', details:l.slice(2), tpl:it.tpl,
        design:cleanDesign(it.design, guessDesign(it.title, it.tpl)), imgId:it.imgId || '', photoId:it.photoId || '', qrId:it.qrId || '',
        bgSrc:cleanBgSrc(it.bgSrc, it.imgId)}, S.annCustom); // details filtered in cleanAnn
      if (it.imgId && !(S.annBg && S.annBg.id === it.imgId && S.annBg.file)) { const f = asFile(await idb.get(it.imgId), it.imgId); if (f) S.annBg = {id:it.imgId, file:f}; }
      S.annShow = true; S.slideShow = false; S.show = false; }
    else if (it.type === 'image') { const f = asFile(await idb.get(it.imgId), it.imgId); S.slide = {title:it.title || '', lines:[], kind:'image', img:f, imgId:it.imgId || ''}; S.slideShow = true; S.show = false; S.annShow = false; if (!f) status('That picture is not saved on this computer. Edit the slide and choose it again.'); }
    else { S.slide = slidesOf(it)[k];
      if (it.imgId && cleanBgSrc(it.bgSrc, it.imgId) === 'upload') { const f = asFile(await idb.get(it.imgId), it.imgId); if (f) S.slide = {...S.slide, bgImg:f}; }
      S.slideShow = true; S.show = false; S.annShow = false; }
    const f = flat(), n = f[posOf(cur) + 1];
    S.next = n ? (n.it.title || TYPES[n.it.type]) + (n.sl.label ? ' · ' + n.sl.label : '') + (n.sl.lines[0] ? ' · ' + n.sl.lines[0] : '') : '';
    followArm(); changed(); drawPlan();
  }
  function planStep(d) {
    // A multi-page verse item pages through its verses first; only then does
    // Next/Prev move to the next plan item.
    const curItem = cur && plan.sections[cur.si] && plan.sections[cur.si].items[cur.ii];
    if (curItem && curItem.type === 'verse' && S.show && S.verse && versePageOf(S.verse).pages > 1 && versePage(d)) return;
    const f = flat(); if (!f.length) { status('The plan is empty. Tap + Section to build your layout, then + Add for slides.'); return; }
    let p = posOf(cur); p = p < 0 ? (d > 0 ? 0 : f.length - 1) : p + d;
    if (p < 0 || p >= f.length) return;
    showPlan(f[p].si, f[p].ii, f[p].k);
  }
  // ---- visual slide grid ----
  const thumbImgs = {};
  function thumbBg(it) {
    if (it.type !== 'image' && cleanBgSrc(it.bgSrc, it.imgId) === 'design') {
      const d = designOf(cleanDesign(it.design, guessDesign(it.title, it.tpl)));
      if (d && d.id !== 'classic') return 'background:' + d.bg;
    }
    if (it.type === 'image') return 'background:#14161c';
    if (S.bg && S.bg.kind === 'preset') { const p = BGS[S.bg.i] || BGS[0]; return 'background:' + p.c; }
    if (S.bg && S.bg.kind === 'file' && S.bg.file && S.bg.file.type.startsWith('image')) return "background-image:url('" + urlFor(S.bg.file) + "')";
    return 'background:linear-gradient(125deg,#1b1c22,#2c2e37)';
  }
  function thumbLines(it, sl) {
    if (it.type === 'verse') {
      try {
        const found = P && planVerseRef(it, P);
        if (found && found.ref) { const v = makeVerse(found.ref); return v.ref + ' — ' + v.parts.slice(0, 2).map(p => p[1]).join(' '); }
      } catch (e) {}
      return 'Reference needed — edit this slide';
    }
    if (it.type === 'ann') return lines(it.text).join('\n');
    if (it.type === 'image') return '';
    return (sl.lines || []).join('\n');
  }
  function drawSlideGrid() {
    const el = $('slidegrid'); if (!el) return;
    const f = flat();
    if (!f.length) { el.innerHTML = '<div class="grid-empty">No slides yet. Tap <b>+ Section</b> to build your own layout, then <b>+ Add</b> for slides — or add a song from the library below.</div>'; return; }
    let html = '', lastKey = '', n = 0;
    for (const x of f) {
      n++;
      const key = x.si + ',' + x.ii;
      if (key !== lastKey) {
        if (lastKey) html += '</div>';
        html += `<div class="gridgroup">${escH(plan.sections[x.si].name)} · ${escH(x.it.title || 'Untitled')} <small>(${escH(TYPES[x.it.type] || x.it.type)})</small></div><div class="gridrow">`;
        lastKey = key;
      }
      const on = cur && cur.si === x.si && cur.ii === x.ii && cur.k === x.k && (S.slideShow || S.show || S.annShow);
      const designed = x.it.type !== 'image' &&
        cleanDesign(x.it.design, guessDesign(x.it.title, x.it.tpl)) !== 'classic';
      const imgAttr = x.it.photoId ? ` data-thumb-img="${escH(x.it.photoId)}"`
        : x.it.imgId && (x.it.type === 'image' || cleanBgSrc(x.it.bgSrc, x.it.imgId) === 'upload')
        ? ` data-thumb-img="${escH(x.it.imgId)}"` : '';
      const tpl = x.it.type === 'ann' ? annTemplate(x.it.tpl, S.annCustom) : null;
      const dsn = designed ? designOf(cleanDesign(x.it.design, guessDesign(x.it.title, x.it.tpl))) : null;
      const firstLine = thumbLines(x.it, x.sl).split('\n')[0] || '';
      // Song/notes thumbnails: the group heading already names the item, so
      // show the part label + first lines instead of repeating the title
      // (which used to clip mid-word). Other kinds keep a smaller title.
      const repeatTitle = x.it.type === 'song' || x.it.type === 'notes';
      const thumbBody = designed
        ? (repeatTitle
          ? `<span class="thumb-body thumb-designed">${x.sl.label ? `<span class="thumb-label">${escH(x.sl.label)}</span>` : ''}<span class="thumb-dlines">${escH(thumbLines(x.it, x.sl))}</span></span>`
          : `<span class="thumb-body thumb-designed"><span class="thumb-dtitle">${escH(x.it.title || 'Untitled')}</span>${firstLine ? `<span class="thumb-dline">${escH(firstLine)}</span>` : ''}</span>`)
        : `<span class="thumb-body">${x.sl.label ? `<span class="thumb-label">${escH(x.sl.label)}</span>` : ''}<span class="thumb-lines">${escH(thumbLines(x.it, x.sl))}</span></span>`;
      html += `<button type="button" class="slide-thumb${on ? ' cur' : ''}${tpl ? ' tpl-thumb' : ''}${designed ? ' design-thumb' : ''}"${dsn ? ` style="--ta:${escH(dsn.accent)}"` : tpl ? ` style="--ta:${escH(tpl.accent)}"` : ''} data-grid="${x.si},${x.ii},${x.k}" aria-label="Show slide ${n}: ${escH(x.it.title || 'Untitled')}${x.sl.label ? ', ' + escH(x.sl.label) : ''}"${on ? ' aria-current="true"' : ''}>` +
        `<span class="thumb-bg" style="${thumbBg(x.it)}"${imgAttr}></span><span class="thumb-shade"></span>` +
        thumbBody +
        `<span class="thumb-num">${n}</span></button>`;
    }
    el.innerHTML = html + '</div>';
    // Picture slides: fill the thumbnail from IndexedDB once, then cache it.
    el.querySelectorAll('[data-thumb-img]').forEach(async bg => {
      const id = bg.dataset.thumbImg;
      if (!thumbImgs[id]) { const b = await idb.get(id); if (b) thumbImgs[id] = urlFor(asFile(b, id)); }
      if (thumbImgs[id] && bg.isConnected) bg.style.backgroundImage = "url('" + thumbImgs[id] + "')";
    });
  }
  $('slidegrid').onclick = e => {
    const b = e.target.closest('[data-grid]'); if (!b) return;
    const [si, ii, k] = b.dataset.grid.split(',').map(Number);
    showPlan(si, ii, k);
  };
  // Stage view "Next" must be sensible before anything is shown, not only
  // after the first slide: next is the slide after the current position, or
  // the first plan slide when nothing has been shown yet.
  function updateNext() {
    const f = flat();
    const p = cur ? posOf(cur) : -1;
    const n = p >= 0 ? f[p + 1] : f[0];
    S.next = n ? (n.it.title || TYPES[n.it.type]) + (n.sl.label ? ' · ' + n.sl.label : '') + (n.sl.lines[0] ? ' · ' + n.sl.lines[0] : '') : '';
  }
  // ---- plan list with drag-and-drop + up/down ----
  function drawPlan() {
    updateNext();
    $('plan').innerHTML = (plan.sections.length ? '' :
      '<div class="plan-empty">This plan is blank — there is no default layout. Tap <b>+ Section</b> above to build it your way (name sections whatever you like), then <b>+ Add</b> for slides. Remove or rename anything at any time.</div>') +
      plan.sections.map((s, si) => `<div class="sec" data-sec="${si}"><div data-sec-head="${si}" draggable="true" title="Drag to move this section"><span><span class="secdrag" aria-hidden="true">⠿</span> ${escH(s.name)}</span><span class="secbtns"><small>${s.items.length || ''}</small><button type="button" data-sec-up="${si}" title="Move section up" aria-label="Move ${escH(s.name)} section up">↑</button><button type="button" data-sec-down="${si}" title="Move section down" aria-label="Move ${escH(s.name)} section down">↓</button><button type="button" data-sec-rename="${si}" title="Rename section" aria-label="Rename ${escH(s.name)} section">✎</button><button type="button" class="secdel" data-sec-del="${si}" title="Delete section" aria-label="Delete ${escH(s.name)} section">✕</button></span></div>` +
      s.items.map((it, ii) => {
        const on = cur && cur.si === si && cur.ii === ii && (S.slideShow || S.show || S.annShow);
        const subs = on && (it.type === 'song' || it.type === 'notes') ? `<div class="subs">${slidesOf(it).map((sl, k) => `<button data-go="${si},${ii},${k}" class="${cur.k === k ? 'cur' : ''}">${k + 1}. ${escH((sl.label ? sl.label + ' · ' : '') + (sl.lines[0] || ''))}</button>`).join('')}</div>` : '';
        return `<div class="item ${on ? 'cur' : ''}" data-item="${si},${ii}" draggable="true"><button type="button" class="drag" title="Drag to move" aria-label="Drag ${escH(it.title || 'Untitled')} to move it">⠿</button><button data-go="${si},${ii},0" title="Show ${escH(it.title || 'Untitled')}"><span>${escH(it.title || 'Untitled')}</span><small class="typechip">${it.type === 'ann' ? 'Notice' : TYPES[it.type]}</small></button><button class="mini" data-up="${si},${ii}" title="Move up" aria-label="Move ${escH(it.title || 'Untitled')} up">↑</button><button class="mini" data-down="${si},${ii}" title="Move down" aria-label="Move ${escH(it.title || 'Untitled')} down">↓</button><button class="mini" data-edit="${si},${ii}" title="Edit" aria-label="Edit ${escH(it.title || 'Untitled')}">✎</button><button class="mini" data-dup="${si},${ii}" title="Duplicate" aria-label="Duplicate ${escH(it.title || 'Untitled')}">⧉</button><button class="mini" data-item-del="${si},${ii}" title="Delete" aria-label="Delete ${escH(it.title || 'Untitled')}">✕</button></div>${subs}`;
      }).join('') + (s.items.length ? '' : '<div class="secempty">No items yet — tap + Add</div>') + '</div>').join('');
    drawSlideGrid(); drawShows();
  }
  function afterReorder(curItem, msg) {
    if (cur && curItem) plan.sections.forEach((s, si) => s.items.forEach((it, ii) => { if (it === curItem) cur = {si, ii, k:cur.k}; }));
    savePlan(); drawPlan(); changed(); if (msg) status(msg);
  }
  function moveItem(fromSi, fromIi, toSi, toIi) {
    const from = plan.sections[fromSi], to = plan.sections[toSi];
    if (!from || !to || !from.items[fromIi]) return false;
    const curItem = cur ? plan.sections[cur.si] && plan.sections[cur.si].items[cur.ii] : null;
    const [it] = from.items.splice(fromIi, 1);
    let at = Math.max(0, Math.min(toIi, to.items.length));
    if (from === to && fromIi < at) at--;
    to.items.splice(at, 0, it);
    afterReorder(curItem, 'Moved “' + (it.title || 'Untitled') + '” to ' + to.name + '.');
    return true;
  }
  function moveItemStep(si, ii, d) {
    const sec = plan.sections[si]; if (!sec || !sec.items[ii]) return;
    if (d < 0 && ii > 0) moveItem(si, ii, si, ii - 1);
    else if (d > 0 && ii < sec.items.length - 1) moveItem(si, ii, si, ii + 2);
    else if (d < 0 && si > 0) moveItem(si, ii, si - 1, plan.sections[si - 1].items.length);
    else if (d > 0 && si < plan.sections.length - 1) moveItem(si, ii, si + 1, 0);
    else status('It is already at the ' + (d < 0 ? 'top' : 'bottom') + '.');
  }
  function moveSection(from, to) {
    if (!plan.sections[from] || to < 0 || to >= plan.sections.length || from === to) return false;
    const curItem = cur ? plan.sections[cur.si] && plan.sections[cur.si].items[cur.ii] : null;
    const [sec] = plan.sections.splice(from, 1);
    plan.sections.splice(to, 0, sec);
    afterReorder(curItem, 'Moved the ' + sec.name + ' section.');
    return true;
  }
  // ---- customize the plan: add / rename / delete sections and items ----
  // Destructive edits offer Undo in the status line (a snapshot of the plan
  // and the live position), so removing what you don't need is never final
  // by accident.
  function planUndo(label, before, beforeCur) {
    status(label, {label:'Undo', fn:() => {
      plan = before; cur = beforeCur;
      const kept = savePlan(); drawPlan(); changed();
      status(kept ? 'Undone — the plan is back as it was.' : SAVE_FAIL);
    }});
  }
  function clearLiveIf(goneItem) {
    const liveItem = cur && plan.sections[cur.si] && plan.sections[cur.si].items[cur.ii];
    if (goneItem && liveItem === goneItem && (S.slideShow || S.show || S.annShow)) {
      S.show = false; S.annShow = false; S.slideShow = false; S.next = ''; cur = null; changed();
      return true;
    }
    return false;
  }
  function addSection() {
    const name = prompt('New section name', 'New section');
    if (name == null) return;
    const clean = name.trim().slice(0, 80) || 'New section';
    plan.sections.push({name:clean, items:[]});
    const kept = savePlan(); drawPlan();
    status(kept ? 'Added the “' + clean + '” section. Tap + Add to put slides in it.' : SAVE_FAIL);
  }
  function renameSection(si) {
    const sec = plan.sections[si]; if (!sec) return;
    const name = prompt('Section name', sec.name);
    if (name == null || !name.trim()) return;
    sec.name = name.trim().slice(0, 80);
    const kept = savePlan(); drawPlan();
    status(kept ? 'Renamed section to “' + sec.name + '”.' : SAVE_FAIL);
  }
  function deleteSection(si) {
    const sec = plan.sections[si]; if (!sec) return;
    const n = sec.items.length;
    if (n && !confirm('Delete the “' + sec.name + '” section and its ' + n + ' item' + (n === 1 ? '' : 's') + '? You can undo straight after.')) return;
    const before = clone(plan), beforeCur = cur ? {...cur} : null;
    const liveItem = cur && plan.sections[cur.si] && plan.sections[cur.si].items[cur.ii];
    const wasLive = !!(liveItem && sec.items.includes(liveItem));
    plan.sections.splice(si, 1);
    if (wasLive) { S.show = false; S.annShow = false; S.slideShow = false; S.next = ''; cur = null; changed(); }
    else if (cur && cur.si > si) cur = {...cur, si:cur.si - 1};
    if (editing && editing.si === si) { $('editor').hidden = true; editing = null; }
    else if (editing && editing.si > si) editing = {...editing, si:editing.si - 1};
    const kept = savePlan(); drawPlan();
    if (kept) planUndo('Deleted the “' + sec.name + '” section' + (n ? ' and its ' + n + ' item' + (n === 1 ? '' : 's') : '') +
      (wasLive ? ' and cleared it from the screens.' : '.'), before, beforeCur);
    else status(SAVE_FAIL);
  }
  function duplicateItem(si, ii) {
    const sec = plan.sections[si]; if (!sec || !sec.items[ii]) return;
    const copy = clone(sec.items[ii]); copy.id = newId('i');
    copy.title = (copy.title || 'Untitled') + ' copy';
    sec.items.splice(ii + 1, 0, copy);
    if (cur && cur.si === si && cur.ii > ii) cur = {...cur, ii:cur.ii + 1};
    const kept = savePlan(); drawPlan();
    status(kept ? 'Duplicated as “' + copy.title + '”. Edit it to make it your own.' : SAVE_FAIL);
  }
  function deleteItem(si, ii) {
    const sec = plan.sections[si]; if (!sec || !sec.items[ii]) return;
    const gone = sec.items[ii];
    if (!confirm('Delete “' + (gone.title || 'Untitled') + '” from ' + sec.name + '? You can undo straight after.')) return;
    const before = clone(plan), beforeCur = cur ? {...cur} : null;
    const wasLive = clearLiveIf(gone);
    sec.items.splice(ii, 1);
    if (!wasLive && cur && cur.si === si && cur.ii > ii) cur = {...cur, ii:cur.ii - 1};
    if (editing && editing.si === si && editing.ii === ii) { $('editor').hidden = true; editing = null; }
    const kept = savePlan(); drawPlan();
    if (kept) planUndo('Deleted “' + (gone.title || 'Untitled') + '”' + (wasLive ? ' and cleared it from the screens.' : '.'), before, beforeCur);
    else status(SAVE_FAIL);
  }
  // One tap removes the whole layout (e.g. the old default sections) without
  // touching saved shows. Confirm first; Undo restores plan + live slide.
  function clearPlan() {
    if (!plan.sections.length) { status('The plan is already blank. Tap + Section to build your layout.'); return; }
    const n = planItems(), secs = plan.sections.length;
    if (!confirm('Clear the whole service plan? This removes ' + secs + ' section' + (secs === 1 ? '' : 's') +
      (n ? ' and ' + n + ' item' + (n === 1 ? '' : 's') : '') +
      ' from the plan on screen. Saved shows are not changed. You can undo straight after.')) return;
    const before = clone(plan), beforeCur = cur ? {...cur} : null;
    const beforeLive = {show:S.show, annShow:S.annShow, slideShow:S.slideShow, next:S.next};
    const beforeShowId = currentShowId, beforeBase = planBase, beforeName = $('show-name').value;
    plan = {sections:[]}; cur = null; S.next = '';
    S.show = false; S.annShow = false; S.slideShow = false;
    if (editing) { $('editor').hidden = true; editing = null; }
    const kept = savePlan(); drawPlan(); changed();
    if (!kept) { status(SAVE_FAIL); return; }
    status('Plan cleared — a blank layout. Tap + Section to build it your way. Saved shows are unchanged.', {label:'Undo', fn:() => {
      plan = before; cur = beforeCur; currentShowId = beforeShowId; planBase = beforeBase;
      $('show-name').value = beforeName;
      S.show = beforeLive.show; S.annShow = beforeLive.annShow; S.slideShow = beforeLive.slideShow; S.next = beforeLive.next;
      const k2 = savePlan(); drawPlan(); changed();
      status(k2 ? 'Undone — the plan is back as it was.' : SAVE_FAIL);
    }});
  }
  let dragData = null;
  $('plan').addEventListener('dragstart', e => {
    const item = e.target.closest('[data-item]'), head = e.target.closest('[data-sec-head]');
    if (item) { const [si, ii] = item.dataset.item.split(',').map(Number); dragData = {kind:'item', si, ii}; item.classList.add('dragging'); }
    else if (head) { dragData = {kind:'section', si:+head.dataset.secHead}; const sec = head.closest('.sec'); if (sec) sec.classList.add('dragging'); }
    else return;
    if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', JSON.stringify(dragData)); } catch (err) {} }
  });
  $('plan').addEventListener('dragover', e => {
    if (!dragData) return;
    const t = e.target.closest('[data-item],[data-sec]');
    if (!t) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    $('plan').querySelectorAll('.dragover').forEach(x => { if (x !== t) x.classList.remove('dragover'); });
    t.classList.add('dragover');
  });
  $('plan').addEventListener('dragleave', e => { const t = e.target.closest('[data-item],[data-sec]'); if (t) t.classList.remove('dragover'); });
  $('plan').addEventListener('drop', e => {
    if (!dragData) return;
    e.preventDefault();
    const item = e.target.closest('[data-item]'), sec = e.target.closest('[data-sec]');
    if (dragData.kind === 'item' && item) { const [si, ii] = item.dataset.item.split(',').map(Number); moveItem(dragData.si, dragData.ii, si, ii); }
    else if (dragData.kind === 'item' && sec) { const si = +sec.dataset.sec; moveItem(dragData.si, dragData.ii, si, plan.sections[si].items.length); }
    else if (dragData.kind === 'section' && sec) moveSection(dragData.si, +sec.dataset.sec);
    dragData = null;
    $('plan').querySelectorAll('.dragover,.dragging').forEach(x => x.classList.remove('dragover', 'dragging'));
  });
  $('plan').addEventListener('dragend', () => { dragData = null; $('plan').querySelectorAll('.dragover,.dragging').forEach(x => x.classList.remove('dragover', 'dragging')); });
  $('plan').onclick = e => {
    const up = e.target.closest('[data-up]'); if (up) { const [si, ii] = up.dataset.up.split(',').map(Number); moveItemStep(si, ii, -1); return; }
    const dn = e.target.closest('[data-down]'); if (dn) { const [si, ii] = dn.dataset.down.split(',').map(Number); moveItemStep(si, ii, 1); return; }
    const su = e.target.closest('[data-sec-up]'); if (su) { moveSection(+su.dataset.secUp, +su.dataset.secUp - 1); return; }
    const sd = e.target.closest('[data-sec-down]'); if (sd) { moveSection(+sd.dataset.secDown, +sd.dataset.secDown + 1); return; }
    const sr = e.target.closest('[data-sec-rename]'); if (sr) { renameSection(+sr.dataset.secRename); return; }
    const sdel = e.target.closest('[data-sec-del]'); if (sdel) { deleteSection(+sdel.dataset.secDel); return; }
    const dup = e.target.closest('[data-dup]'); if (dup) { const [si, ii] = dup.dataset.dup.split(',').map(Number); duplicateItem(si, ii); return; }
    const idel = e.target.closest('[data-item-del]'); if (idel) { const [si, ii] = idel.dataset.itemDel.split(',').map(Number); deleteItem(si, ii); return; }
    const g = e.target.closest('[data-go]'); if (g) { const [si, ii, k] = g.dataset.go.split(',').map(Number); showPlan(si, ii, k); return; }
    const ed = e.target.closest('[data-edit]'); if (ed) { const [si, ii] = ed.dataset.edit.split(',').map(Number); openEditor(si, ii); }
  };
  $('pl-next').onclick = () => planStep(1); $('pl-prev').onclick = () => planStep(-1);
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,select,textarea')) return;
    // After clicking a button it keeps focus; Page Up/Down and B must keep
    // working then (they used to die, which looked like a freeze). Space and
    // Enter still activate the focused button, as buttons should.
    const onButton = e.target.matches('button');
    const ci2 = cur && plan.sections[cur.si] && plan.sections[cur.si].items[cur.ii];
    if ((e.key === 'PageDown' || e.key === 'PageUp') && S.show === 'verse' && S.verse && versePageOf(S.verse).pages > 1 &&
        !(ci2 && ci2.type === 'verse')) return; // loose verse paging handled above
    if (e.key === 'PageDown' || (e.key === ' ' && !onButton)) { planStep(1); e.preventDefault(); }
    else if (e.key === 'PageUp') { planStep(-1); e.preventDefault(); }
    else if (e.key === 'b' || e.key === 'B') $('tb-black').click();
  });
  // ---- named shows ----
  function drawShows() {
    const el = $('showlist'); if (!el) return;
    el.innerHTML = shows.length ? shows.map(s => {
      const count = s.plan.sections.reduce((a, x) => a + x.items.length, 0);
      const on = s.id === currentShowId;
      return `<li class="${on ? 'cur' : ''}"><button data-show-load="${escH(s.id)}" title="Load show: ${escH(s.name)}"><span>${escH(s.name)}${on ? (planDirty() ? ' • unsaved changes' : ' • current') : ''}</span><small>${count} item${count === 1 ? '' : 's'}</small></button>` +
        `<button class="mini" data-show-dup="${escH(s.id)}" title="Duplicate ${escH(s.name)}" aria-label="Duplicate ${escH(s.name)}">⧉</button>` +
        `<button class="mini" data-show-rename="${escH(s.id)}" title="Rename ${escH(s.name)}" aria-label="Rename ${escH(s.name)}">✎</button>` +
        `<button class="mini" data-show-del="${escH(s.id)}" title="Delete ${escH(s.name)}" aria-label="Delete ${escH(s.name)}">✕</button></li>`;
    }).join('') : '<li class="hint" style="margin:0">No saved shows yet. Name this plan above and press “Save show”.</li>';
    const curShow = shows.find(s => s.id === currentShowId);
    if (curShow && document.activeElement !== $('show-name')) $('show-name').value = curShow.name;
    $('shows-current').textContent = curShow ? '— ' + curShow.name + (planDirty() ? ' • unsaved' : '') : '';
    $('shows-toggle').title = curShow ? 'Current show: ' + curShow.name : 'Shows';
  }
  function loadShow(s) {
    if (!confirmDiscard('Load “' + s.name + '”')) return;
    plan = clone(s.plan); ensurePlanIds(plan);
    currentShowId = s.id; planBase = JSON.stringify(plan); cur = null; S.next = '';
    $('show-name').value = s.name;
    const kept = savePlan(); drawPlan(); changed(); setShowsOpen(false);
    status(kept ? 'Loaded show “' + s.name + '”. Tap a slide in the grid, or press Next ▶.' : SAVE_FAIL);
  }
  // Collapsible Plan sections. Shows folds away once a show is loaded (the
  // header still names it); the operator's choice is remembered.
  function setShowsOpen(open) {
    $('shows-body').hidden = !open;
    $('shows-toggle').setAttribute('aria-expanded', String(!!open));
    store.set('showsOpen', !!open);
  }
  function setSongsOpen(open) {
    $('songs-body').hidden = !open;
    $('songs-toggle').setAttribute('aria-expanded', String(!!open));
    store.set('songsOpen', !!open);
  }
  $('shows-toggle').onclick = () => setShowsOpen($('shows-body').hidden);
  $('songs-toggle').onclick = () => setSongsOpen($('songs-body').hidden);
  { const so = store.get('showsOpen', null);
    setShowsOpen(so == null ? !currentShowId : !!so);
    setSongsOpen(store.get('songsOpen', true) !== false); }
  $('show-save').onclick = () => {
    const name = $('show-name').value.trim() || (shows.find(s => s.id === currentShowId) || {}).name || '';
    if (!name) { status('Give the show a name first, for example “Sunday morning”.'); $('show-name').focus(); return; }
    let s = shows.find(x => x.id === currentShowId && x.name === name) || shows.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (s && s.id !== currentShowId && !confirm('There is already a show called “' + s.name + '”. Replace it with this plan?')) return;
    plan.name = name;
    if (s) { s.name = name; s.plan = clone(plan); }
    else { s = {id:newId('show'), name, plan:clone(plan)}; shows.push(s); }
    currentShowId = s.id; planBase = JSON.stringify(plan);
    const kept = saveShows() && savePlan(); drawPlan();
    status(kept ? 'Saved show “' + name + '” on this computer.'
      : 'Show “' + name + '” could NOT be saved — browser storage is full, so it will be gone after a reload. Export it as a file to keep it safe, and delete old shows or songs you no longer need.');
  };
  $('show-new').onclick = () => {
    if (!confirmDiscard('Start a new blank show')) return;
    plan = {sections:[]};
    currentShowId = ''; planBase = JSON.stringify(plan); cur = null; S.next = '';
    S.show = false; S.annShow = false; S.slideShow = false;
    $('show-name').value = '';
    const kept = savePlan(); drawPlan(); changed();
    status(kept ? 'New blank show — no default sections. Tap + Section to build your layout, then + Add for slides.' : SAVE_FAIL);
  };
  $('showlist').onclick = e => {
    const load = e.target.closest('[data-show-load]');
    if (load) { const s = shows.find(x => x.id === load.dataset.showLoad); if (s) loadShow(s); return; }
    const dup = e.target.closest('[data-show-dup]');
    if (dup) { const s = shows.find(x => x.id === dup.dataset.showDup); if (!s) return;
      const copy = {id:newId('show'), name:s.name + ' copy', plan:clone(s.plan)};
      shows.splice(shows.indexOf(s) + 1, 0, copy); const kept = saveShows(); drawShows(); status(kept ? 'Duplicated show as “' + copy.name + '”.' : SAVE_FAIL); return; }
    const ren = e.target.closest('[data-show-rename]');
    if (ren) { const s = shows.find(x => x.id === ren.dataset.showRename); if (!s) return;
      const name = prompt('Show name', s.name);
      if (name && name.trim()) { s.name = name.trim(); let kept = true; if (s.id === currentShowId) { plan.name = s.name; planBase = JSON.stringify(plan); $('show-name').value = s.name; kept = savePlan(); } kept = saveShows() && kept; drawShows(); status(kept ? 'Renamed show to “' + s.name + '”.' : SAVE_FAIL); } return; }
    const del = e.target.closest('[data-show-del]');
    if (del) { const s = shows.find(x => x.id === del.dataset.showDel); if (!s) return;
      if (!confirm('Delete the saved show “' + s.name + '”? The plan on screen stays as it is.')) return;
      shows = shows.filter(x => x !== s);
      if (currentShowId === s.id) currentShowId = '';
      const kept = saveShows() && savePlan(); drawShows(); status(kept ? 'Deleted saved show “' + s.name + '”.' : SAVE_FAIL); }
  };
  $('show-export').onclick = () => {
    const name = $('show-name').value.trim() || plan.name || 'church-show';
    const data = {kind:'church-presenter-show', version:1, name, exportedAt:new Date().toISOString(), sections:plan.sections};
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type:'application/json'}));
    a.download = name.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    status('Exported show “' + name + '” as a file. Picture slides keep their place, but the picture itself must be chosen again on another computer.');
  };
  $('show-import').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    let data;
    try {
      const text = f.text ? await f.text() : await new Promise((res, rej) => {
        const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsText(f);
      });
      data = JSON.parse(text);
    } catch (err) { status('That file is not a show file this app can read.'); return; }
    const imported = cleanPlanData(data && data.plan ? data.plan : data);
    if (!imported) { status('That file does not contain a service plan this app can use.'); return; }
    if (!confirmDiscard('Import this show')) return;
    plan = imported; ensurePlanIds(plan);
    currentShowId = ''; planBase = ''; cur = null; S.next = '';
    $('show-name').value = String(data.name || plan.name || f.name.replace(/\.json$/i, ''));
    const kept = savePlan(); drawPlan(); changed();
    status(kept
      ? 'Imported show “' + $('show-name').value + '”. Press “Save show” to keep it in the list. Picture slides may need their picture chosen again.'
      : 'Imported show “' + $('show-name').value + '” is on screen now, but it is too big for this browser to keep — it will be gone after a reload. Export it as a file to keep it safe, split it into smaller shows, or delete old shows and songs to make room.');
  };
  // ---- song library ----
  let songs = (Array.isArray(store.get('songs', [])) ? store.get('songs', []) : [])
    .map(s => s && s.title && s.text ? {id:String(s.id || newId('song')), title:String(s.title), text:String(s.text)} : null)
    .filter(Boolean);
  let editingSong = null;
  const saveSongs = () => {
    try { localStorage.setItem('cp.songs', JSON.stringify(songs)); return true; }
    catch (e) { status('The song library is too big for this browser to keep. Delete some songs, then save again.'); return false; }
  };
  function drawSongs() {
    const el = $('songlist'); if (!el) return;
    const q = ($('song-search').value || '').trim().toLowerCase();
    const list = songs.filter(s => !q || s.title.toLowerCase().includes(q) || s.text.toLowerCase().includes(q));
    el.innerHTML = list.length ? list.map(s => {
      const n = parseSongSlides(s.text, s.title).length;
      return `<li class="${editingSong === s.id ? 'cur' : ''}"><button data-song-add="${escH(s.id)}" title="Add to this show: ${escH(s.title)}"><span>${escH(s.title)}</span><small>${n} slide${n === 1 ? '' : 's'} · add</small></button>` +
        `<button class="mini" data-song-edit="${escH(s.id)}" title="Edit ${escH(s.title)}" aria-label="Edit ${escH(s.title)}">✎</button>` +
        `<button class="mini" data-song-dup="${escH(s.id)}" title="Duplicate ${escH(s.title)}" aria-label="Duplicate ${escH(s.title)}">⧉</button>` +
        `<button class="mini" data-song-del="${escH(s.id)}" title="Delete ${escH(s.title)}" aria-label="Delete ${escH(s.title)}">✕</button></li>`;
    }).join('') : '<li class="hint" style="margin:0">' + (songs.length ? 'No songs match that search.' : 'No songs saved yet. Add your first song below — paste the lyrics, with a blank line between verses.') + '</li>';
  }
  const resetSongForm = () => { editingSong = null; $('song-title').value = ''; $('song-text').value = ''; $('song-save').textContent = 'Save song'; $('song-cancel').hidden = true; };
  $('song-search').oninput = drawSongs;
  $('song-cancel').onclick = () => { resetSongForm(); drawSongs(); };
  $('songform').onsubmit = e => {
    e.preventDefault();
    const title = $('song-title').value.trim(), text = $('song-text').value.trim();
    if (!title) { status('Give the song a title first.'); $('song-title').focus(); return; }
    if (!parseSongSlides(text, title).length) { status('Paste the lyrics first — a blank line starts a new slide.'); $('song-text').focus(); return; }
    if (editingSong) {
      const s = songs.find(x => x.id === editingSong);
      if (s) {
        s.title = title; s.text = text;
        // Songs already in the show follow the library edit.
        let touched = false;
        plan.sections.forEach(sec => sec.items.forEach(it => { if (it.songId === s.id) { it.title = title; it.text = text; touched = true; } }));
        if (touched) { if (!savePlan()) status(SAVE_FAIL);
          const liveItem = cur && plan.sections[cur.si] && plan.sections[cur.si].items[cur.ii];
          if (liveItem && liveItem.songId === s.id && S.slideShow)
            showPlan(cur.si, cur.ii, Math.min(cur.k, Math.max(0, slidesOf(liveItem).length - 1))); }
      }
      if (saveSongs()) status('Saved song “' + title + '”' + (plan.sections.some(sec => sec.items.some(it => it.songId === editingSong)) ? ' and updated it in this show.' : '.'));
    } else {
      songs.push({id:newId('song'), title, text});
      songs.sort((a, b) => a.title.localeCompare(b.title));
      if (saveSongs()) status('Saved song “' + title + '” to the library. Tap it in the list to add it to this show.');
    }
    resetSongForm(); drawSongs(); drawPlan();
  };
  $('songlist').onclick = e => {
    const add = e.target.closest('[data-song-add]');
    if (add) {
      const s = songs.find(x => x.id === add.dataset.songAdd); if (!s) return;
      const sec = plan.sections[0];
      if (!sec) { status('Add a section to the plan first — tap + Section in the Plan tab.'); return; }
      sec.items.push({id:newId('i'), type:'song', title:s.title, text:s.text, songId:s.id});
      savePlan(); drawPlan();
      status('Added “' + s.title + '” to ' + sec.name + ' in this show. Drag it to move it, or tap its slides in the grid.');
      return;
    }
    const ed = e.target.closest('[data-song-edit]');
    if (ed) { const s = songs.find(x => x.id === ed.dataset.songEdit); if (!s) return;
      editingSong = s.id; $('song-title').value = s.title; $('song-text').value = s.text;
      $('song-save').textContent = 'Save changes'; $('song-cancel').hidden = false; drawSongs(); $('song-title').focus(); return; }
    const dup = e.target.closest('[data-song-dup]');
    if (dup) { const s = songs.find(x => x.id === dup.dataset.songDup); if (!s) return;
      songs.push({id:newId('song'), title:s.title + ' copy', text:s.text});
      songs.sort((a, b) => a.title.localeCompare(b.title));
      if (saveSongs()) status('Duplicated song as “' + s.title + ' copy”.');
      drawSongs(); return; }
    const del = e.target.closest('[data-song-del]');
    if (del) { const s = songs.find(x => x.id === del.dataset.songDel); if (!s) return;
      if (!confirm('Delete “' + s.title + '” from the song library? Copies already in shows stay.')) return;
      songs = songs.filter(x => x !== s);
      if (editingSong === s.id) resetSongForm();
      if (saveSongs()) status('Deleted song “' + s.title + '” from the library.');
      drawSongs(); }
  };
  // editor
  let editing = null, edDesign = 'bw', edBgSrc = 'design', edRemoveImg = false, edTpl = '', edPhotoId = '', edQrId = '', edRemovePhoto = false, edRemoveQr = false;
  // The section picker lists the plan's actual sections (including custom or
  // imported ones) by index, so editing never silently moves an item.
  const drawEdSections = () => { $('ed-sec').innerHTML = plan.sections.map((s, i) =>
    `<option value="${i}">${escH(s.name)}</option>`).join(''); };
  const drawEdDesign = () => { $('ed-design').innerHTML = designSwatches(edDesign, 'data-eddesign');
    $('ed-bgsrc').innerHTML = bgSrcPicker(edBgSrc, 'data-edbgsrc'); edType(); };
  $('ed-design').onclick = e => { const b = e.target.closest('[data-eddesign]'); if (!b) return;
    edDesign = cleanDesign(b.dataset.eddesign); drawEdDesign(); };
  $('ed-bgsrc').onclick = e => { const b = e.target.closest('[data-edbgsrc]'); if (!b) return;
    edBgSrc = cleanBgSrc(b.dataset.edbgsrc); drawEdDesign();
    status({design:'Design background behind this slide.', service:'Service backdrop behind this slide — it follows the backdrop in Looks.', upload:'Upload a picture to go behind this slide.'}[edBgSrc]); };
  // One tap: same design + background on every slide in the current show.
  // Picture slides stay full-picture. Individual slides can be changed after.
  $('ed-applyall').onclick = async () => {
    const items = plan.sections.flatMap(s => s.items).filter(it => it.type !== 'image');
    if (!items.length) { status('There are no slides in this show yet.'); return; }
    const differs = items.some(it => cleanDesign(it.design, guessDesign(it.title, it.tpl)) !== edDesign ||
      cleanBgSrc(it.bgSrc, it.imgId) !== edBgSrc);
    if (differs && !confirm('Apply the ' + designOf(edDesign).name + ' design and ' +
      {design:'design background', service:'service backdrop', upload:'uploaded picture'}[edBgSrc] +
      ' to all ' + items.length + ' slides in this show? Slides with their own design will change. You can still change individual slides afterwards.')) return;
    let imgId = '';
    if (edBgSrc === 'upload') {
      const picked = $('ed-img').files[0];
      const old = editing ? plan.sections[editing.si].items[editing.ii] : null;
      if (picked) { if (!/^image\//.test(picked.type || '')) { status('That file is not a picture, so it was not used.'); return; }
        status('Checking ' + picked.name + '…');
        const f = await prepareImage(picked);
        if (!f) { status(uploadFailMsg(picked, 'No slide was changed.')); return; }
        imgId = 'img' + Date.now(); await idb.put(imgId, f); }
      else if (old && old.imgId && !edRemoveImg) imgId = old.imgId;
      else { status('Choose a picture first, then apply it to all slides.'); return; }
    }
    for (const it of items) { it.design = edDesign; it.bgSrc = edBgSrc; if (edBgSrc === 'upload') it.imgId = imgId; }
    const kept = savePlan(); drawPlan();
    // Refresh the live slide only if it belongs to this show. A Notices
    // announcement or sermon-points slide on screen is not part of the show
    // and must not be restyled behind the operator's back.
    const liveItem = cur && plan.sections[cur.si] && plan.sections[cur.si].items[cur.ii];
    if (liveItem && liveItem.type !== 'image') {
      if (S.annShow && S.ann && liveItem.type === 'ann') { S.ann.design = edDesign; S.ann.bgSrc = edBgSrc; if (imgId) S.ann.imgId = imgId; }
      else if (S.slideShow && S.slide && ['text','song','notes'].includes(liveItem.type)) {
        S.slide = {...S.slide, design:edDesign, bgSrc:edBgSrc, imgId:imgId || S.slide.imgId};
        if (imgId) { const f = asFile(await idb.get(imgId), imgId); if (f) S.slide = {...S.slide, bgImg:f}; } }
      else if (S.show && S.verse && liveItem.type === 'verse') { S.verse.design = edDesign; S.verse.bgSrc = edBgSrc; if (imgId) S.verse.imgId = imgId; }
    }
    changed();
    status(kept ? designOf(edDesign).name + ' design applied to all ' + items.length + ' slides in this show. Picture slides are unchanged.'
      : SAVE_FAIL);
  };
  $('ed-imgremove').onclick = () => { edRemoveImg = true; $('ed-img').value = '';
    $('ed-imgremove').hidden = true; status('Background picture will be removed when you save.'); };
  const drawEdTpl = () => { $('ed-tpl').innerHTML = '<option value="">Pre-service template (optional)…</option>' +
    [...ANN_TEMPLATES.filter(t => t.id !== 'classic'), ...(Array.isArray(S.annCustom) ? S.annCustom : [])]
      .map(t => `<option value="${escH(t.id)}">${escH(t.name)}</option>`).join('');
    $('ed-tpl').value = edTpl || ''; };
  $('ed-tpl').onchange = () => { const t = annTemplate($('ed-tpl').value, S.annCustom); edTpl = t ? t.id : '';
    if (!t) return;
    $('ed-title').value = t.title;
    $('ed-text').value = $('ed-type').value === 'ann'
      ? [t.when, t.where, ...t.details].join('\n') : t.details.join('\n');
    edDesign = cleanDesign(t.design); if (t.photoId) edPhotoId = t.photoId; if (t.qrId) edQrId = t.qrId;
    drawEdDesign(); status(t.name + ' template filled in. Edit the words, then Save.'); };
  $('ed-photoremove').onclick = () => { edRemovePhoto = true; edPhotoId = ''; $('ed-photo').value = '';
    $('ed-photoremove').hidden = true; status('Speaker photo will be removed when you save.'); };
  $('ed-qrremove').onclick = () => { edRemoveQr = true; edQrId = ''; $('ed-qr').value = '';
    $('ed-qrremove').hidden = true; status('QR picture will be removed when you save.'); };
  const edType = () => { const t = $('ed-type').value;
    $('ed-tpl').hidden = !(t === 'text' || t === 'ann');
    $('ed-photorow').hidden = !(t === 'text' || t === 'ann');
    $('ed-qrrow').hidden = !(t === 'text' || t === 'ann');
    $('ed-imgwrap').hidden = !(t === 'image' || edBgSrc === 'upload');
    $('ed-text').hidden = t === 'image';
    $('ed-designwrap').hidden = t === 'image'; // picture slides stay full-picture
    $('ed-imglabel').textContent = t === 'image' ? 'Choose a picture' : 'Upload background picture';
  };
  // Do NOT auto-fill a verse item with the ready verse: editing the title to
  // another reference then silently showed the old verse (2026-12-25 review).
  $('ed-type').onchange = () => { edType();
    $('ed-text').placeholder = $('ed-type').value === 'verse'
      ? 'Bible reference, e.g. Romans 2:3-6 — or put the reference in the title above'
      : 'Words for the slide. Blank line = new slide (songs/notes). Long title? Put / where the line should break.'; };
  function openEditor(si, ii) {
    editing = si == null ? null : {si, ii};
    const it = editing ? plan.sections[si].items[ii] : {type:'text', title:'', text:''};
    $('ed-type').value = it.type; $('ed-title').value = it.title || ''; $('ed-text').value = it.text || '';
    drawEdSections();
    $('ed-sec').value = String(editing ? si : (cur ? cur.si : 0));
    edDesign = cleanDesign(it.design, guessDesign(it.title, it.tpl));
    edBgSrc = cleanBgSrc(it.bgSrc, it.imgId); edRemoveImg = false;
    edTpl = it.tpl || ''; edPhotoId = it.photoId || ''; edQrId = it.qrId || '';
    edRemovePhoto = false; edRemoveQr = false;
    $('ed-photoremove').hidden = !edPhotoId; $('ed-qrremove').hidden = !edQrId;
    $('ed-photo').value = ''; $('ed-qr').value = ''; drawEdTpl();
    $('ed-imgremove').hidden = !(editing && it.imgId && it.type !== 'image');
    drawEdDesign();
    $('ed-del').hidden = !editing; $('ed-img').value = ''; edType();
    $('editor').hidden = false; $('ed-title').focus();
  }
  $('pl-addsec').onclick = addSection;
  $('pl-clear').onclick = clearPlan;
  $('pl-add').onclick = () => { if (!plan.sections.length) { status('Add a section first — tap + Section.'); return; } openEditor(); };
  $('ed-cancel').onclick = () => { $('editor').hidden = true; };
  $('ed-del').onclick = () => { if (!editing) return;
    const {si, ii} = editing;
    const gone = plan.sections[si].items[ii];
    const wasLive = !!(cur && cur.si === si && cur.ii === ii && (S.slideShow || S.show || S.annShow));
    plan.sections[si].items.splice(ii, 1);
    if (wasLive) { // never leave a deleted slide on the screens
      S.show = false; S.annShow = false; S.slideShow = false; S.next = ''; cur = null; changed();
    } else if (cur && cur.si === si && cur.ii > ii) cur = {...cur, ii:cur.ii - 1};
    const kept = savePlan(); $('editor').hidden = true; editing = null; drawPlan();
    status(kept ? 'Deleted “' + ((gone && gone.title) || 'Untitled') + '”' + (wasLive ? ' and cleared it from the screens.' : '.')
      : SAVE_FAIL); };
  $('editor').onsubmit = async e => {
    e.preventDefault();
    const old = editing ? plan.sections[editing.si].items[editing.ii] : null;
    const it = {id:old ? old.id : 'i' + Date.now(), type:$('ed-type').value, title:$('ed-title').value.trim(), text:$('ed-text').value,
      imgId:edRemoveImg ? '' : (old && old.imgId), songId:old && old.songId, tpl:edTpl || (old && old.tpl),
      photoId:edRemovePhoto ? '' : edPhotoId, qrId:edRemoveQr ? '' : edQrId};
    if (it.type !== 'image') { it.design = edDesign; it.bgSrc = edBgSrc; }
    const picked = $('ed-img').files[0];
    if (picked && (it.type === 'image' || edBgSrc === 'upload')) {
      if (!/^image\//.test(picked.type || '')) { status('That file is not a picture, so it was not used.'); return; }
      status('Checking ' + picked.name + '…');
      const f = await prepareImage(picked);
      if (!f) { status(uploadFailMsg(picked, 'The slide was not saved and the screens did not change.')); return; }
      it.imgId = 'img' + Date.now(); await idb.put(it.imgId, f);
      if (it.type === 'image' && !it.title) it.title = f.name.replace(/\.[^.]+$/, '');
    }
    for (const [inputId, kind] of [['ed-photo', 'photo'], ['ed-qr', 'qr']]) {
      const picked2 = $(inputId).files[0]; if (!picked2) continue;
      if (!/^image\//.test(picked2.type || '')) { status('That file is not a picture, so it was not used.'); return; }
      status('Checking ' + picked2.name + '…');
      const f2 = await prepareImage(picked2);
      if (!f2) { status(uploadFailMsg(picked2, 'The slide was not saved and the screens did not change.')); return; }
      const id2 = kind + ':' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      f2._id = id2; await idb.put(id2, f2);
      if (kind === 'photo') it.photoId = id2; else it.qrId = id2;
    }
    if (it.type === 'verse') {
      const found = P ? planVerseRef(it, P) : {ref:null};
      if (!found.ref) { status('Type the Bible reference, e.g. Romans 2:3-6 — in the reference box, or as the title. This verse slide was not saved yet.'); $('ed-text').focus(); return; }
      if (found.mismatch && !confirm('The title says “' + it.title + '” but the reference box says “' + it.text.trim() + '”.\n\nPress OK to use the reference box, or Cancel to fix one of them.')) { $('ed-text').focus(); return; }
      if (found.source === 'title') it.text = it.title;
      if (!it.title) it.title = it.text.trim();
    }
    if (it.type === 'image' && !it.imgId) { status('Choose a picture for this slide.'); return; }
    if (it.type !== 'image' && edBgSrc === 'upload' && !it.imgId) {
      status('Choose a background picture, or pick Design background / Service backdrop.'); return; }
    if (!it.title) it.title = lines(it.text)[0] || TYPES[it.type];
    const secIdx = Math.max(0, Math.min(plan.sections.length - 1, +$('ed-sec').value || 0));
    const sec = plan.sections[secIdx];
    const wasLive = !!(old && cur && cur.si === editing.si && cur.ii === editing.ii && (S.slideShow || S.show || S.annShow));
    const liveK = cur ? cur.k : 0;
    let newIi;
    if (old && editing.si === secIdx) { sec.items[editing.ii] = it; newIi = editing.ii; }
    else { if (old) plan.sections[editing.si].items.splice(editing.ii, 1); sec.items.push(it); newIi = sec.items.length - 1; }
    const kept = savePlan(); $('editor').hidden = true; drawPlan();
    // Editing the slide that is on screen updates the screens straight away.
    if (wasLive) await showPlan(secIdx, newIi, Math.min(liveK, Math.max(0, slidesOf(it).length - 1)));
    const longSlide = it.type === 'song' && parseSongSlides(it.text, it.title).some(sl => sl.lines.length > 8);
    status(kept ? 'Saved “' + it.title + '” to the service plan.' + (wasLive ? ' The screens now show the updated slide.' : '') +
        (longSlide ? ' One verse is very long, so its words will shrink to fit — a blank line splits it into two slides.' : '')
      : SAVE_FAIL);
    editing = null;
  };
  planReady = true;
  drawPlan(); drawSongs();


  // following: songs and sermon notes move on when the next part is sung or preached
  let following = store.get('following', true), heardWords = [];
  const fwords = t => String(t).toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/'/g, '').split(/\s+/).filter(w => w.length > 2);
  function followArm() { heardWords = []; }
  function follow(text) {
    if (!following || !cur || !S.slideShow) return;
    const it = plan.sections[cur.si] && plan.sections[cur.si].items[cur.ii];
    if (!it || (it.type !== 'song' && it.type !== 'notes')) return;
    heardWords = heardWords.concat(fwords(text)).slice(-30);
    const f = flat(), n = f[posOf(cur) + 1];
    if (!n || n.si !== cur.si || n.ii !== cur.ii) return; // stay inside this song or these notes
    const start = [...new Set(fwords(n.sl.lines.join(' ')))].slice(0, 5); if (!start.length) return;
    const got = start.filter(w => heardWords.includes(w)).length;
    if (got >= Math.min(3, start.length)) showPlan(n.si, n.ii, n.k);
  }
  const fbtn = () => { $('tb-follow').classList.toggle('on', following); $('tb-follow').setAttribute('aria-pressed', String(!!following)); };
  $('tb-follow').onclick = () => { following = !following; store.set('following', following); fbtn(); status(following ? 'Following on: songs and notes move on as they are sung or preached.' : 'Following off.'); };
  fbtn();

  // quick controls
  const tog = (id, on) => { $(id).classList.toggle('on', !!on); $(id).setAttribute('aria-pressed', String(!!on)); };
  $('tb-black').onclick = () => { S.black = !S.black; tog('tb-black', S.black); changed(); };
  $('tb-logo').onclick = () => { if (!S.logo) {
      // Stay on the current tab mid-service; offer the trip to Settings.
      status('No logo chosen yet. Choose your church logo picture, then press Logo again.',
        {label:'Choose logo', fn:() => { const t = document.querySelector('[data-tab="settings"]'); if (t) t.click();
          const f = $('logofile'); if (f) f.closest('label').scrollIntoView({block:'center'}); }});
      return; }
    S.logoShow = !S.logoShow; tog('tb-logo', S.logoShow); changed(); };
  $('tb-freeze').onclick = () => { frozen = !frozen; tog('tb-freeze', frozen); status(frozen ? 'Frozen: the screens hold what they show while you prepare. Press Freeze again to send your changes.' : 'Unfrozen.'); if (!frozen) send(true); };
  $('tb-ticktext').value = store.get('ticker', '');
  $('tb-ticker').onclick = () => { S.ticker = $('tb-ticktext').value.trim(); store.set('ticker', S.ticker); S.tickerOn = !S.tickerOn && !!S.ticker; tog('tb-ticker', S.tickerOn); $('tb-ticker').textContent = S.tickerOn ? 'Hide ticker' : 'Show ticker'; if (S.tickerOn) setMsgMode('ticker'); changed(); };
  $('tb-ticktext').oninput = () => { if (S.tickerOn) { S.ticker = $('tb-ticktext').value.trim(); changed(); } };
  $('tb-alert').onclick = () => { if (S.alert) S.alert = ''; else S.alert = $('tb-alerttext').value.trim(); if (!S.alert && !$('tb-alerttext').value.trim()) status('Type the alert first.'); tog('tb-alert', S.alert); $('tb-alert').textContent = S.alert ? 'Clear alert' : 'Show alert'; if (S.alert) setMsgMode('alert'); send(true); render(); };
  // One message row: the toggle picks ticker or alert editing.
  function setMsgMode(mode) {
    document.querySelectorAll('[data-msgmode]').forEach(b => {
      const on = b.dataset.msgmode === mode;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    $('tb-ticktext').hidden = mode !== 'ticker'; $('tb-ticker').hidden = mode !== 'ticker';
    $('tb-alerttext').hidden = mode !== 'alert'; $('tb-alert').hidden = mode !== 'alert';
  }
  document.querySelectorAll('[data-msgmode]').forEach(b => b.onclick = () => setMsgMode(b.dataset.msgmode));
  $('logofile').onchange = async e => { const picked = e.target.files[0]; e.target.value = ''; if (!picked) return;
    if (!/^image\//.test(picked.type || '')) { status('That file is not a picture, so it was not used as the logo.'); return; }
    status('Checking ' + picked.name + '…');
    const f = await prepareImage(picked);
    if (!f) { status(uploadFailMsg(picked, 'Your logo did not change.')); return; }
    S.logo = f; const kept = await idb.put('logo', f);
    status(kept ? 'Logo saved. Press Logo to show it.' : 'Logo is ready now, but this browser could not keep it for next time.'); changed(); };
  idb.get('logo').then(async b => { if (!b) return; const f = asFile(b, 'logo');
    if (await probeImage(f)) { S.logo = f; changed(); }
    else { idb.del('logo'); status('Your saved logo picture could not be shown here, so it was removed. Choose a JPG or PNG logo in Settings.'); } });
  // bring back the videos and audio added last time; drop anything this
  // browser cannot play (saved by an older build) instead of blacking a screen
  Promise.all(store.get('media', []).map(async x => { const b = await idb.get('m:' + x.id); if (!b) return null; const f = b instanceof File ? b : new File([b], x.name, {type:x.type || b.type}); f._id = x.id; f._hasVideo = x.hasVideo; return f; }))
    .then(async fs => { const ok = [], dropped = [];
      for (const f of fs.filter(Boolean)) { const info = await probeMedia(f);
        if (info) { f._hasVideo = info.hasVideo; ok.push(f); } else { dropped.push(f); idb.del('m:' + f._id); } }
      if (ok.length) { playlist.unshift(...ok); drawPlaylist(); } saveMedia();
      if (dropped.length) status(dropped.map(f => '“' + f.name + '”').join(', ') + ' could not be played here, so ' +
        (dropped.length === 1 ? 'it was' : 'they were') + ' removed from the media list. Use an MP4 video or MP3 audio file.'); });

  // ================= sermon topic and points =================
  // Works without AI: listens for "my topic today is …", "my first point is …", "secondly …", "point number three …".
  let PT = cleanPoints(store.get('points', {topic:'', items:[]})); let ptWait = null;
  const savePT = () => store.set('points', PT);
  const ORD = {first:1, firstly:1, one:1, second:2, secondly:2, two:2, third:3, thirdly:3, three:3, fourth:4, fourthly:4, four:4, fifth:5, fifthly:5, five:5, sixth:6, sixthly:6, six:6, seventh:7, seven:7, eighth:8, eight:8, ninth:9, nine:9, tenth:10, ten:10};
  const ORDW = Object.keys(ORD).join('|');
  const tidy = t => { let w = t.replace(/[^\w' -]/g, ' ').trim().split(/\s+/).filter(Boolean);
    while (w.length && /^(is|that|was|will|be|this|morning|today|we|and|so|um|uh|of|the)$/i.test(w[0]) && w.length > 1 && /^(is|that|was|will|be|um|uh)$/i.test(w[0])) w.shift();
    w = w.slice(0, 14); while (w.length && /^(and|so|the|a|of|to|um|uh|that)$/i.test(w[w.length - 1])) w.pop();
    const s = w.join(' ').replace(/\b(god|jesus|christ|bible)\b/gi, x => x[0].toUpperCase() + x.slice(1).toLowerCase());
    return s ? s[0].toUpperCase() + s.slice(1) : ''; };
  function pointSlide(n) { const it = PT.items.find(x => x.n === n); if (!it) return;
    S.slide = {title:'Point ' + n, lines:[it.text], kind:'point', kicker:PT.topic}; S.slideShow = true; S.show = false; S.annShow = false; changed(); drawPoints(); }
  function allSlide() { if (!PT.items.length) { status('No sermon points yet.'); return; }
    S.slide = {title:PT.topic || 'Sermon points', lines:PT.items.slice().sort((a, b) => a.n - b.n).map(x => x.n + '. ' + x.text), kind:'points'}; S.slideShow = true; S.show = false; S.annShow = false; changed(); drawPoints(); status('Showing all ' + PT.items.length + ' points.'); }
  function setPoint(n, text) {
    const old = PT.items.find(x => x.n === n);
    if (old) old.text = text; else PT.items.push({n, text});
    PT.items.sort((a, b) => a.n - b.n); savePT(); pointSlide(n); status('Heard point ' + n + ': ' + text);
  }
  function sermonPoints(t) {
    if (!$('ptauto').checked) return false;
    // Match on a cleaned copy but keep the speaker's capitalisation for the slide text
    // (lowercasing everything used to turn "trust God" into "Trust god").
    const raw = t.replace(/[^a-zA-Z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
    const s = raw.toLowerCase();
    if (ptWait) { const w = ptWait; ptWait = null; const txt = tidy(t);
      if (txt) { if (w.kind === 'topic') { PT.topic = txt; savePT(); drawPoints(); status('Sermon topic: ' + txt); } else setPoint(w.n, txt); return true; } }
    if (/\b(in summary|to sum up|to summari[sz]e|let me recap|let's recap|let us recap|to recap|in conclusion|so the points are|all the points)\b/.test(s) && PT.items.length) { allSlide(); return true; }
    let m = raw.match(/\b(?:my|the|our|today's|todays)\s+(?:topic|theme|title|message|sermon)(?:\s+(?:for\s+)?(?:today|this morning|this afternoon|this evening|tonight))?\s+(?:is|will be)\s+(?:titled\s+|called\s+|on\s+)?(.*)$/i)
      || raw.match(/\b(?:i am|i'm|we are|we're)\s+(?:preaching|speaking|teaching)\s+(?:on|about)\s+(.*)$/i);
    if (m) { const txt = tidy(m[1]); if (txt) { PT.topic = txt; savePT(); drawPoints(); status('Sermon topic: ' + txt); } else ptWait = {kind:'topic'}; return true; }
    let n = 0, rest = '';
    if ((m = raw.match(new RegExp('\\b(?:my|the|our)\\s+(' + ORDW + '|next|last|final)\\s+point\\b(?:\\s+(?:is|will be|for (?:today|you) is|this morning is))?\\s*(.*)$', 'i')))) { n = ORD[m[1].toLowerCase()] || PT.items.length + 1; rest = m[2]; }
    else if ((m = raw.match(new RegExp('\\bpoint\\s+(?:number\\s+)?(' + ORDW + '|\\d+)\\b(?:\\s+is)?\\s*(.*)$', 'i')))) { n = ORD[m[1].toLowerCase()] || +m[1]; rest = m[2]; }
    else if ((m = raw.match(/^(?:and |so |now )?(firstly|secondly|thirdly|fourthly|fifthly|sixthly)\b\s*(.*)$/i))) { n = ORD[m[1].toLowerCase()]; rest = m[2]; }
    if (!n || n > 20) return false;
    const txt = tidy(rest);
    if (txt && txt.split(' ').length >= 1) setPoint(n, txt); else { ptWait = {kind:'point', n}; status('Heard point ' + n + '. Waiting for what it is…'); }
    return true;
  }
  function drawPoints() {
    if (document.activeElement !== $('pttopic')) $('pttopic').value = PT.topic || '';
    const on = S.slideShow && S.slide && S.slide.kind;
    $('ptlist').innerHTML = PT.items.map(x => `<li class="${on === 'point' && S.slide.title === 'Point ' + x.n ? 'cur' : ''}"><button data-n="${x.n}"><span>${x.n}. ${escH(x.text)}</span></button><button class="mdel" data-del="${x.n}" aria-label="Remove point ${x.n}">✕</button></li>`).join('') || '<li class="hint" style="margin:0">No points yet.</li>';
    $('ptall').classList.toggle('on', on === 'points');
  }
  $('ptlist').onclick = e => { const d = e.target.closest('[data-del]'); if (d) { PT.items = PT.items.filter(x => x.n !== +d.dataset.del); savePT(); drawPoints(); return; } const b = e.target.closest('[data-n]'); if (b) pointSlide(+b.dataset.n); };
  $('pttopic').oninput = e => { PT.topic = e.target.value; savePT(); };
  $('ptform').onsubmit = e => { e.preventDefault(); const t = $('ptnew').value.trim(); if (!t) return; const n = (PT.items.reduce((a, x) => Math.max(a, x.n), 0)) + 1; $('ptnew').value = ''; setPoint(n, t); };
  $('ptall').onclick = allSlide;
  $('pthide').onclick = () => { if (S.slide && S.slide.kind) { S.slideShow = false; changed(); drawPoints(); } };
  $('ptclear').onclick = () => { PT = {topic:'', items:[]}; ptWait = null; savePT(); if (S.slide && S.slide.kind) S.slideShow = false; changed(); drawPoints(); status('Sermon points cleared.'); };
  drawPoints();

  // ================= GO LIVE =================
  // One button: opens every output, starts listening and (if set up) tells OBS to start streaming.
  const OBS = {ws:null, ready:null, n:0, wait:{}};
  $('obson').checked = store.get('obson', false); $('obsurl').value = store.get('obsurl', 'ws://localhost:4455'); $('obspass').value = store.get('obspass', '');
  $('obson').onchange = e => store.set('obson', e.target.checked);
  $('obsurl').onchange = e => { store.set('obsurl', e.target.value.trim() || 'ws://localhost:4455'); obsClose(); };
  $('obspass').onchange = e => { store.set('obspass', e.target.value); obsClose(); };
  function obsClose() { try { OBS.ws && OBS.ws.close(); } catch (e) {} OBS.ws = null; OBS.ready = null; }
  const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const sha = async t => { if (!window.crypto || !crypto.subtle) throw new Error('OBS password check needs the https website or localhost'); return b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))); };
  function obsConnect() {
    if (OBS.ready) return OBS.ready;
    OBS.ready = new Promise((ok, no) => {
      let ws; try {
        const u = new URL(store.get('obsurl', 'ws://localhost:4455'));
        if (u.protocol !== 'ws:' && u.protocol !== 'wss:') throw new Error('bad protocol');
        ws = new WebSocket(u.href);
      } catch (e) { no(new Error('bad OBS address — it should look like ws://localhost:4455')); return; }
      OBS.ws = ws; const t = setTimeout(() => { no(new Error('OBS did not answer')); obsClose(); }, 5000);
      ws.onerror = () => { clearTimeout(t); no(new Error('could not reach OBS')); obsClose(); };
      ws.onclose = e => { clearTimeout(t); if (e.code === 4009) no(new Error('wrong OBS password')); else no(new Error('OBS closed the connection')); OBS.ws = null; OBS.ready = null; };
      ws.onmessage = async e => {
        let m; try { m = JSON.parse(e.data); } catch (err) { return; }
        if (!m || typeof m.op !== 'number' || !m.d || typeof m.d !== 'object') return;
        if (m.op === 0) { const d = {rpcVersion:1}; const a = m.d.authentication;
          try { if (a && typeof a.salt === 'string' && typeof a.challenge === 'string') d.authentication = await sha(await sha($('obspass').value + a.salt) + a.challenge); }
          catch (err) { clearTimeout(t); no(err); obsClose(); return; }
          ws.send(JSON.stringify({op:1, d})); }
        else if (m.op === 2) { clearTimeout(t); ok(ws); }
        else if (m.op === 7 && OBS.wait[m.d.requestId]) { const w = OBS.wait[m.d.requestId]; delete OBS.wait[m.d.requestId]; w(m.d); }
      };
    });
    OBS.ready.catch(() => {});
    return OBS.ready;
  }
  async function obsCall(type) { const ws = await obsConnect(); const id = 'r' + (++OBS.n);
    return new Promise((ok, no) => {
      const t = setTimeout(() => { delete OBS.wait[id]; no(new Error('OBS did not answer')); }, 6000);
      OBS.wait[id] = d => { clearTimeout(t); d.requestStatus && d.requestStatus.result ? ok(d.responseData || {}) : no(new Error((d.requestStatus && d.requestStatus.comment) || 'OBS said no')); };
      ws.send(JSON.stringify({op:6, d:{requestType:type, requestId:id}}));
    }); }
  $('obstest').onclick = async () => { status('Connecting to OBS…'); try { const r = await obsCall('GetStreamStatus'); status('Connected to OBS. The stream is ' + (r.outputActive ? 'ON.' : 'off.')); } catch (e) { status('Could not connect to OBS: ' + e.message + '. Is OBS open with the WebSocket server turned on?'); } };
  let live = false, liveAt = 0, liveTimer = null;
  const fmtT = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  function drawLive() { $('livepill').classList.toggle('on', live); $('livepill').setAttribute('aria-pressed', String(!!live)); $('livetxt').textContent = live ? 'LIVE ' + fmtT(Math.floor((Date.now() - liveAt) / 1000)) : 'GO LIVE'; }
  $('livepill').onclick = async () => {
    const notes = [];
    if (!live) {
      live = true; liveAt = Date.now(); drawLive(); liveTimer = setInterval(drawLive, 1000);
      // open every output that is not open yet
      const now = Date.now(); let blocked = 0, opened = 0;
      for (const o of S.outputs) {
        if (Object.values(seen).some(x => x.role === o.id && now - x.at < 8000)) continue;
        const sc = screenInfo && o.disp != null ? screenInfo.screens[o.disp] : null;
        const feat = sc ? `popup,left=${sc.availLeft},top=${sc.availTop},width=${sc.availWidth},height=${sc.availHeight}` : 'popup,width=1280,height=720';
        const w = window.open(location.href.split('#')[0] + '#out-' + o.id, 'cp-' + o.id, feat); if (w) opened++; else blocked++;
      }
      if (opened) notes.push(opened + ' output window' + (opened > 1 ? 's' : '') + ' opened');
      if (IS_FILE) notes.push('opened from a local file: output windows follow through browser storage if the browser allows it, and the microphone needs the launcher (START-WINDOWS.bat / START-MAC.command, http://localhost:8765)');
      if (blocked) notes.push(window.claude ? 'output windows can only open on the website' : blocked + ' blocked by Chrome (click the pop-up icon in the address bar, choose “Always allow”, then press LIVE again)');
      if (!listening) $('listen').click();
      if ($('obson').checked) { try { await obsCall('StartStream'); notes.push('OBS is streaming'); } catch (e) { notes.push(/active/i.test(e.message) ? 'OBS was already streaming' : 'OBS stream NOT started: ' + e.message); } }
      else notes.push('to stream online too, set up OBS in the Stream tab');
      status('You are live. ' + notes.join('; ') + '.');
    } else {
      live = false; clearInterval(liveTimer); drawLive();
      if (listening) $('listen').click();
      if ($('obson').checked) { try { await obsCall('StopStream'); notes.push('OBS stream stopped'); } catch (e) { notes.push('OBS stream not stopped: ' + e.message); } }
      status('Live ended. ' + (notes.join('; ') || 'The screens stay as they are.') + (notes.length ? '. The screens stay as they are.' : ''));
    }
  };
  drawLive();

  // ---------- text size for every output ----------
  const drawTS = () => { $('ts-val').textContent = S.textSize + '%'; };
  const setTS = v => { S.textSize = Math.max(50, Math.min(250, v)); store.set('textSize', S.textSize); drawTS(); changed(); };
  $('ts-dn').onclick = () => setTS(S.textSize - 10); $('ts-up').onclick = () => setTS(S.textSize + 10);
  $('ts-val').ondblclick = () => setTS(100); $('ts-val').title = 'Double-click to reset to 100%';
  drawTS();

  // ---------- scripture size & position (center/presentation screens) ----------
  const drawScr = () => { const c = cleanScr(S.scr);
    $('scr-size').value = c.size; $('scr-size-val').textContent = c.size + '%';
    $('scr-h').value = c.h; $('scr-v').value = c.v;
    $('scr-x').value = c.x; $('scr-x-val').textContent = c.x;
    $('scr-y').value = c.y; $('scr-y-val').textContent = c.y; };
  const setScr = patch => { S.scr = cleanScr({...cleanScr(S.scr), ...patch}); store.set('scripture', S.scr); drawScr(); changed(); };
  $('scr-size').oninput = e => setScr({size:+e.target.value});
  $('scr-h').onchange = e => setScr({h:e.target.value});
  $('scr-v').onchange = e => setScr({v:e.target.value});
  $('scr-x').oninput = e => setScr({x:+e.target.value});
  $('scr-y').oninput = e => setScr({y:+e.target.value});
  $('scr-reset').onclick = () => { setScr({...SCR_DEFAULT}); status('Scripture size and position reset: big, in the middle of the center and presentation screens.'); };
  drawScr();

  // ---------- look of the screens (Settings) ----------
  const lookStage = new Stage($('lookpv'), 'presentation', {preview:true, sample:true});
  stages._look = lookStage;
  const drawLook = () => { const L = S.look || {};
    document.querySelectorAll('[data-lk]').forEach(el => { const k = el.dataset.lk, v = L[k];
      if (el.type === 'checkbox') el.checked = !!v; else if (el.type === 'color') el.value = v || ({color:'#ffffff', accent:'#ffd23f', box:'#0a0a14'})[k]; else if (el.type === 'range') el.value = v == null ? 58 : v; else el.value = v || ''; });
    $('lk-opv').textContent = '(' + (L.boxOp == null ? 58 : L.boxOp) + '% solid)'; };
  const lookChanged = e => { const el = e.target.closest('[data-lk]'); if (!el) return; const k = el.dataset.lk;
    const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
    S.look = {...S.look, [k]:v}; if (k === 'accent') S.look.accentMode = 'pick';
    store.set('look', S.look); drawLook(); changed(); };
  document.querySelector('[data-pane="settings"]').addEventListener('input', lookChanged);
  document.querySelector('[data-pane="settings"]').addEventListener('change', lookChanged);
  $('lk-reset').onclick = () => { S.look = {}; store.set('look', S.look); S.theme = 'default'; store.set('theme', S.theme); drawLook(); drawTheme(); changed(); status('Back to the original look and theme.'); };
  // ---------- theme (Settings) ----------
  const drawTheme = () => { document.documentElement.dataset.theme = cleanTheme(S.theme);
    document.querySelectorAll('[data-theme-pick]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themePick === cleanTheme(S.theme)))); };
  document.querySelectorAll('[data-theme-pick]').forEach(b => { b.onclick = () => {
    S.theme = cleanTheme(b.dataset.themePick); store.set('theme', S.theme);
    const th = themeOf(S.theme);
    // Pair the theme with its matching backdrop; the operator can change the
    // backdrop again straight away in Looks, and their own colours still win.
    if (th.bg != null) { S.bg = {kind:'preset', i:th.bg}; store.set('bg', th.bg); drawBgs(); }
    drawTheme(); changed();
    status(th.name + ' theme on' + (th.bg != null ? ', with its matching backdrop (change it any time in Looks)' : '') + '. Your own verse and title colours still apply.');
  }; });
  drawTheme();
  document.querySelectorAll('.build-stamp').forEach(el => { el.textContent = BUILD; });
  $('lk-sample').onclick = () => { if (!P) { status(bibleMissingMsg()); return; } const r = P.detect('John 3:16', 'typed', true).refs[0]; if (r) showRef(r, 'typed'); };
  drawLook(); lookStage.render();
  // sermon timer
  S.timer = {end:0, left:30 * 60, running:false, started:false};
  const drawTimerUI = () => {
    const t = cleanTimer(S.timer);
    $('tb-timer').textContent = t.running ? 'Pause timer' : t.started ? 'Resume timer' : 'Start timer';
    tog('tb-timer', t.running);
    $('tb-timer').classList.toggle('paused', !t.running && t.started);
    $('tmrshow').classList.toggle('paused', !t.running && t.started);
  };
  const timerMinutesOrWarn = () => {
    const mins = parseTimerMinutes($('tb-min').value);
    if (mins == null) {
      status('Timer minutes must be a number from 1 to 600, for example 30. The timer was not changed.');
      return null; // leave the bad value in the box so Start rejects it too
    }
    return mins;
  };
  $('tb-min').onchange = () => { if (S.timer.running) return;
    const mins = timerMinutesOrWarn(); if (mins == null) return;
    S.timer = {end:0, left:mins * 60, running:false, started:false}; drawTimerUI(); changed(); };
  $('tb-timer').onclick = () => {
    if (S.timer.running) S.timer = {end:0, left:timerLeft(), running:false, started:true};
    else if (cleanTimer(S.timer).started) { const left = timerLeft();
      S.timer = {end:Date.now() + left * 1000, left, running:true, started:true}; }
    else { const mins = timerMinutesOrWarn(); if (mins == null) return;
      S.timer = {end:Date.now() + mins * 60 * 1000, left:mins * 60, running:true, started:true}; }
    drawTimerUI(); changed();
  };
  $('tb-timer-reset').onclick = () => {
    const mins = timerMinutesOrWarn(); if (mins == null) return;
    S.timer = {end:0, left:mins * 60, running:false, started:false};
    drawTimerUI(); changed(); status('Timer reset to ' + fmt(mins * 60) + '.');
  };
  drawTimerUI();
  setInterval(() => { const l = timerLeft(); $('tmrshow').textContent = fmt(l); $('tmrshow').style.color = l < 0 ? 'var(--live)' : ''; }, 500);

  // captions translated by AI
  $('caplang').value = store.get('caplang', '');
  $('caplang').onchange = () => { store.set('caplang', $('caplang').value); S.captionTr = ''; changed(); };
  let trBusy = false, trNext = null;
  async function translateCaption(text) {
    const lang = $('caplang').value; if (!lang || !S.caps) return;
    if (trBusy) { trNext = text; return; }
    let c;
    try { c = await getClient(); }
    catch (e) { status('Caption translation unavailable: ' + (e.message || e)); return; }
    if (!c) { status('Add a Claude API key under “AI and settings” to translate captions.'); return; }
    trBusy = true;
    try {
      const res = await c.beta.messages.create({model:CLAUDE_MODEL, max_tokens:2000, betas:CLAUDE_BETAS, fallbacks:'default', output_config:{effort:'low'},
        system:'You translate live church service captions from speech recognition into ' + lang + '. Fix obvious recognition mistakes. Reply with the translation only, no notes.',
        messages:[{role:'user', content:text}]});
      if (res.stop_reason !== 'refusal') { S.captionTr = res.content.filter(b => b.type === 'text').map(b => b.text).join('').trim(); changed(); }
    } catch (e) { status('Caption translation failed: ' + (e.message || e)); }
    finally { trBusy = false; if (trNext) { const t = trNext; trNext = null; translateCaption(t); } }
  }

  // start with a verse ready (hidden)
  if (P && BIBLE) S.verse = makeVerse({b:NAMES.indexOf('Psalms'), ch:1, v1:6, v2:null, key:'18.1.6'});
  // Restore a recent live slide after an accidental reload. Only the
  // announcement/slide/verse comes back — never blackout, media, ticker,
  // alert or timer — and only within two hours (see cleanLiveState).
  let restoredWhat = '';
  if (savedLive) {
    if (savedLive.annShow) { S.ann = cleanAnn(savedLive.ann, S.annCustom); S.annShow = true; S.slideShow = false; S.show = false; restoredWhat = 'announcement “' + S.ann.title + '”'; }
    else if (savedLive.slideShow) { S.slide = savedLive.slide; S.slideShow = true; S.annShow = false; S.show = false; restoredWhat = 'slide “' + (S.slide.title || 'Slide') + '”'; }
    else if (savedLive.show && P && BIBLE) { S.verse = savedLive.verse; S.show = true; S.annShow = false; S.slideShow = false; restoredWhat = 'verse ' + S.verse.ref; }
    if (restoredWhat) {
      S.next = savedLive.next || S.next;
      if (savedLive.cur && plan.sections[savedLive.cur.si] && plan.sections[savedLive.cur.si].items[savedLive.cur.ii]) {
        cur = savedLive.cur; drawPlan();
      }
    }
  }
  liveRestoreReady = true;
  changed();
  if (restoredWhat) status('Restored the ' + restoredWhat + ' that was on screen before this reload. Press Clear text if you want the backdrop instead.');
  else if (savedLiveRaw) status('Screens reset after reload — the slide from before was too old to bring back safely. Your plan, songs and settings are still here.');
  else if (bibleError && !P) status(bibleMissingMsg());
  else if (IS_FILE) status('Opened from a local file: verses, announcements, plan and previews work here, and output windows try to follow through browser storage. For the microphone, camera, OBS and AI, ' + LAUNCHER_HINT + '.');
}

// Keep the app working without internet once it has been opened (website only),
// and make sure updates actually show: updateViaCache:'none' stops the browser
// serving sw.js itself from its HTTP cache (GitHub Pages sends max-age=600, so
// a plain registration can sit on the old worker), we ask for an update check
// on load and whenever the tab becomes visible again, and when a new worker
// takes over we say so instead of silently running a mix of old and new files.
// We deliberately do NOT force a reload: that could black out the screens
// mid-service. The operator refreshes when convenient.
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.claude) {
  const hadController = !!navigator.serviceWorker.controller;
  let updateShown = false;
  const showUpdateNotice = () => {
    if (updateNoticeDecision({hadController, shown:updateShown}) !== 'show') return;
    updateShown = true;
    if (ROLE) { tip('A newer version of Church presenter is ready. Refresh this screen when convenient (Ctrl+Shift+R) to load it.', 0); return; }
    const bar = document.createElement('div');
    bar.className = 'updatenotice'; bar.setAttribute('role', 'status');
    bar.innerHTML = '<span>A newer version is ready.</span>';
    const go = document.createElement('button'); go.className = 'go'; go.textContent = 'Refresh now';
    go.onclick = () => location.reload();
    const later = document.createElement('button'); later.textContent = 'Later';
    later.onclick = () => bar.remove();
    bar.append(go, later); document.body.appendChild(bar);
  };
  navigator.serviceWorker.addEventListener('controllerchange', showUpdateNotice);
  navigator.serviceWorker.register('sw.js', {updateViaCache:'none'}).then(reg => {
    const check = () => { reg.update().catch(() => {}); };
    check();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    setInterval(check, 60 * 60 * 1000);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing; if (!w) return;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdateNotice(); });
    });
  }).catch(() => {});
}

// ---------- console layout: big screen picker, live light ----------
(function consoleChrome() {
  const scr = document.getElementById('screens'); if (!scr || document.body.classList.contains('out')) return;
  const tick = () => {
    let any = false;
    scr.querySelectorAll('figure').forEach(f => {
      const st = document.getElementById('st-' + f.dataset.fig);
      const on = !!(st && st.querySelector('.dot')); f.classList.toggle('onair', on); any = any || on;
      const row = document.querySelector(`.orow[data-o="${f.dataset.fig}"]`); if (row) row.classList.toggle('onair', on);
    });
    const mic = document.getElementById('listen'); if (mic && mic.classList.contains('on')) any = true;
    void any;
  };
  setInterval(tick, 1000); tick();
})();
