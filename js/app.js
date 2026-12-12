// Church presenter: one control window drives three screens (presentation, livestream, middle backdrop).
const $ = id => document.getElementById(id);
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('cp.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('cp.' + k, JSON.stringify(v)); } catch (e) {} }
};
const ROLE = (location.hash.match(/^#(left|main|right|presentation|stream|center)$/) || [])[1] || null;
const POSITIONS = ['left', 'main', 'right'];
const SHOWS = {presentation:'Presentation (backdrop + verses)', stream:'Livestream (camera + verses)', center:'Backdrop only', off:'Black (off)'};
const status = s => { const el = $('status'); if (el) el.textContent = s; };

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
  {n:'Black',c:'#000',a:'#ffd23f',flat:1}
];

// ---------- shared state: the control window owns it, screens mirror it ----------
const S = {
  verse:null, show:false, pos:store.get('pos','left'),
  ann:null, annShow:false,
  bg:{kind:'preset',i:store.get('bg',0)}, streamBg:store.get('streamBg','camera'),
  media:{file:null,playing:false,t:0}, mediaOn:store.get('mediaOn',{presentation:true,center:true,stream:true}), mverse:false,
  caps:store.get('caps',false), capsOn:store.get('capsOn',{presentation:false,stream:true}), caption:'',
  layout:store.get('layout2',{left:'presentation',main:'center',right:'presentation'}), topStrip:store.get('topStrip',true)
};
const chan = 'BroadcastChannel' in window ? new BroadcastChannel('church-presenter') : null;
const shared = () => ({verse:S.verse,show:S.show,pos:S.pos,ann:S.ann,annShow:S.annShow,bg:S.bg,streamBg:S.streamBg,media:S.media,mediaOn:S.mediaOn,mverse:S.mverse,caps:S.caps,capsOn:S.capsOn,caption:S.caption,layout:S.layout,topStrip:S.topStrip});
function send() { if (chan && !ROLE) try { chan.postMessage({type:'state', S:shared()}); } catch (e) {} }

// ---------- a screen ----------
const fileKey = f => f ? f.name + '|' + f.size + '|' + f.lastModified : '';
const urls = {};
const urlFor = f => urls[fileKey(f)] || (urls[fileKey(f)] = URL.createObjectURL(f));

class Stage {
  constructor(root, role, opts = {}) {
    this.root = root; this.fixedRole = role; this.pos = opts.pos || null; this.preview = !!opts.preview; this.master = false;
    root.innerHTML = `<div class="bg"></div><img class="bgimg" alt="" hidden><video class="bgvid" muted loop playsinline hidden></video>
      <video class="cam" muted playsinline autoplay hidden></video><div class="camlabel">Church camera</div>
      <video class="media" playsinline></video><div class="mlabel"></div>
      <div class="verse"><div class="vref"></div><div class="vtxt"></div><div class="vver">KJV</div></div>
      <div class="ann"><div class="akick">Announcement</div><div class="atitle"></div><div class="ameta"></div><ul class="adet"></ul></div>
      <div class="cap"><span></span></div>`;
    const q = s => root.querySelector(s);
    Object.assign(this, {bgEl:q('.bg'), img:q('.bgimg'), vid:q('.bgvid'), cam:q('.cam'), camlabel:q('.camlabel'), media:q('.media'), mlabel:q('.mlabel'), V:q('.verse'), vref:q('.vref'), vtxt:q('.vtxt'), A:q('.ann'), atitle:q('.atitle'), ameta:q('.ameta'), adet:q('.adet'), cap:q('.cap'), capText:q('.cap span')});
    this.bgKey = ''; this.mediaKey = ''; this.verseKey = ''; this.annKey = '';
    this.media.muted = true;
    new ResizeObserver(() => this.fit()).observe(root);
  }
  render() {
    const role = this.pos ? (S.layout[this.pos] || 'presentation') : this.fixedRole;
    if (role !== this.role) { this.role = role; this.bgKey = this.mediaKey = this.verseKey = this.annKey = ''; if (role !== 'stream' && camStream && !this.preview) { camStream.getTracks().forEach(t => t.stop()); camStream = null; this.cam.srcObject = null; } }
    this.root.classList.toggle('off', role === 'off');
    if (role === 'off') { this.media.pause(); return; }
    // background
    let bg = S.bg;
    if (role === 'stream') bg = S.streamBg === 'backdrop' ? S.bg : S.streamBg === 'green' ? {kind:'preset', i:9} : {kind:'camera'};
    const k = bg.kind === 'preset' ? 'p' + bg.i : bg.kind === 'camera' ? 'cam' : 'f' + fileKey(bg.file);
    if (k !== this.bgKey) {
      this.bgKey = k;
      this.img.hidden = true; this.vid.hidden = true; this.vid.pause(); this.bgEl.hidden = false;
      const live = bg.kind === 'camera' && !this.preview;
      this.cam.hidden = !live; this.camlabel.classList.toggle('show', bg.kind === 'camera' && this.preview);
      if (bg.kind === 'camera') { this.bgEl.hidden = true; if (live) startCamera(this.cam); }
      else if (bg.kind === 'preset') { const p = BGS[bg.i] || BGS[0]; this.bgEl.style.background = p.c; this.bgEl.style.backgroundSize = p.flat ? '' : '400% 400%'; this.bgEl.className = 'bg' + (p.flat ? ' flat' : ''); this.root.style.setProperty('--vacc', p.a); }
      else if (bg.file.type.startsWith('video')) { this.vid.src = urlFor(bg.file); this.vid.hidden = false; this.vid.play().catch(() => {}); this.root.style.setProperty('--vacc', '#ffd23f'); }
      else { this.img.src = urlFor(bg.file); this.img.hidden = false; this.root.style.setProperty('--vacc', '#ffd23f'); }
    }
    // media
    const mf = S.media.file, here = !!mf && !!S.mediaOn[role];
    const realVideo = here && !this.preview;
    if (fileKey(realVideo ? mf : null) !== this.mediaKey) {
      this.mediaKey = fileKey(realVideo ? mf : null);
      if (realVideo) this.media.src = urlFor(mf); else { this.media.removeAttribute('src'); this.media.load(); }
    }
    this.media.classList.toggle('show', realVideo);
    this.mlabel.classList.toggle('show', here && !realVideo);
    this.mlabel.textContent = mf ? '▶ ' + mf.name : '';
    if (realVideo) {
      if (Math.abs(this.media.currentTime - S.media.t) > 1.5) try { this.media.currentTime = S.media.t; } catch (e) {}
      if (S.media.playing && this.media.paused) this.media.play().catch(() => {});
      if (!S.media.playing && !this.media.paused) this.media.pause();
    }
    // verse (the livestream and the middle screen have their own rules)
    const hideForMedia = here && !S.mverse;
    const pos = role === 'stream' ? 'lower' : role === 'center' ? 'top' : S.pos;
    this.V.className = 'verse' + (pos === 'left' ? '' : ' ' + pos);
    if (S.verse && S.verse.key !== this.verseKey) {
      this.verseKey = S.verse.key;
      this.vref.textContent = S.verse.ref;
      this.vtxt.innerHTML = S.verse.parts.map(([n, t]) => (S.verse.parts.length > 1 ? `<sup>${n}</sup>` : '') + escH(t)).join(' ');
    }
    this.V.classList.toggle('show', (role !== 'center' || S.topStrip) && !!(S.show && S.verse && !S.annShow && !hideForMedia));
    // announcement
    this.A.className = 'ann' + (role === 'stream' ? ' lower' : '');
    const ak = JSON.stringify(S.ann);
    if (S.ann && ak !== this.annKey) {
      this.annKey = ak;
      this.atitle.textContent = S.ann.title || '';
      this.ameta.innerHTML = [S.ann.when, S.ann.where].filter(Boolean).map(x => `<span>${escH(x)}</span>`).join('');
      this.adet.innerHTML = (S.ann.details || []).filter(Boolean).slice(0, 5).map(x => `<li>${escH(x)}</li>`).join('');
    }
    this.A.classList.toggle('show', role !== 'center' && !!(S.annShow && S.ann && !hideForMedia));
    // captions
    const capOn = S.caps && S.capsOn[role] && S.caption && role !== 'center' && !(S.annShow && role === 'stream');
    this.cap.classList.toggle('show', !!capOn);
    this.capText.textContent = S.caption || '';
    this.cap.style.bottom = role === 'stream' && this.V.classList.contains('show') ? '38cqh' : '';
    this.fit();
  }
  fit() {
    const H = this.root.clientHeight; if (!H) return;
    if (S.verse) {
      const t = this.vtxt, V = this.V; const strip = V.classList.contains('lower') || V.classList.contains('top'); let hi = H * (strip ? .055 : .085), lo = H * .022;
      t.style.fontSize = hi + 'px';
      if (V.scrollHeight > V.clientHeight + 1) {
        for (let i = 0; i < 12; i++) { const m = (hi + lo) / 2; t.style.fontSize = m + 'px'; if (V.scrollHeight > V.clientHeight + 1) hi = m; else lo = m; }
        t.style.fontSize = lo + 'px';
      }
    }
    if (S.ann) {
      const A = this.A; let s = 1; this.A.style.fontSize = '';
      for (const el of [this.atitle, this.adet]) el.style.zoom = '';
      for (let i = 0; i < 8 && A.scrollHeight > A.clientHeight + 1; i++) { s *= .88; this.atitle.style.zoom = s; this.adet.style.zoom = s; }
    }
  }
}
let camStream = null;
async function startCamera(video) {
  try {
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
    tip('Could not open the camera (' + (e.name || e) + '). Allow camera access, or choose “Green screen” in the control window.', 0);
  }
}
function tip(s, ms = 9000) { const t = $('outtip'); t.textContent = s; t.style.display = 'block'; if (ms) setTimeout(() => t.style.display = 'none', ms); }

// ---------- load the Bible ----------
let BIBLE = null, NAMES = null, P = null;
async function loadBible() {
  status('Loading the Bible…');
  const r = await fetch('data/kjv.json');
  const total = 4209158; const reader = r.body.getReader(); const chunks = []; let got = 0;
  for (;;) { const {done, value} = await reader.read(); if (done) break; chunks.push(value); got += value.length; status('Loading the Bible… ' + Math.min(99, Math.round(got / total * 100)) + '%'); }
  const text = new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
  BIBLE = JSON.parse(text); NAMES = BIBLE.map(b => b[0]); P = makeParser(NAMES, BIBLE);
  status('');
}

// =====================================================================
// Screen windows (#presentation, #stream, #center)
// =====================================================================
if (ROLE) {
  document.body.classList.add('out');
  const root = document.createElement('div'); root.className = 'stage full'; document.body.prepend(root);
  const isPos = POSITIONS.includes(ROLE);
  const stage = new Stage(root, isPos ? null : ROLE, {pos:isPos ? ROLE : null});
  document.title = {left:'Left screen', main:'Main screen', right:'Right screen', presentation:'Presentation screen', stream:'Livestream for OBS', center:'Backdrop screen'}[ROLE] + ' · Church presenter';
  const id = Math.random().toString(36).slice(2);
  chan && chan.addEventListener('message', e => { if (e.data.type === 'state') { Object.assign(S, e.data.S); stage.render(); } });
  const hello = () => chan && chan.postMessage({type:'hello', role:ROLE, id});
  hello(); setInterval(hello, 3000);
  addEventListener('pagehide', () => chan && chan.postMessage({type:'bye', role:ROLE, id}));
  stage.render();
  tip(ROLE === 'stream' || stage.role === 'stream' ? 'Livestream screen. In OBS add it as a Window Capture. Move the mouse to choose a camera (bottom-right).' : 'Click once for full screen, then drag this window to the right display.');
  document.addEventListener('click', () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); });
  { let t; document.addEventListener('mousemove', () => { $('camsel').style.display = stage.role === 'stream' && S.streamBg === 'camera' ? 'block' : 'none'; document.body.style.cursor = ''; clearTimeout(t); t = setTimeout(() => { $('camsel').style.display = 'none'; }, 4000); }); }
} else {
  initConsole();
}

// =====================================================================
// Control window
// =====================================================================
async function initConsole() {
  const stages = {
    left: new Stage($('pv-left'), null, {preview:true, pos:'left'}),
    main: new Stage($('pv-main'), null, {preview:true, pos:'main'}),
    right: new Stage($('pv-right'), null, {preview:true, pos:'right'})
  };
  // which screen shows what
  document.querySelectorAll('[data-lay]').forEach(sel => {
    sel.innerHTML = Object.entries(SHOWS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    sel.onchange = () => { S.layout = {...S.layout, [sel.dataset.lay]:sel.value}; store.set('layout2', S.layout); changed(); };
  });
  document.addEventListener('fullscreenchange', () => { for (const st of Object.values(stages)) { const full = document.fullscreenElement === st.root; if (st.preview === full) { st.preview = !full; st.bgKey = st.mediaKey = ''; st.render(); } } });
  document.querySelectorAll('[data-full]').forEach(b => b.onclick = () => { $('pv-' + b.dataset.full).requestFullscreen().catch(() => status('Full screen is blocked here.')); });
  $('swap').onclick = () => { S.layout = {...S.layout, left:S.layout.right, right:S.layout.left}; store.set('layout2', S.layout); changed(); };
  $('topstrip').checked = S.topStrip;
  $('topstrip').onchange = e => { S.topStrip = e.target.checked; store.set('topStrip', S.topStrip); changed(); };
  const hist = [], playlist = [], userBgs = [];
  let saved = store.get('announcements', []);
  const render = () => { for (const s of Object.values(stages)) s.render(); drawConsole(); };
  let changed = () => { render(); send(); };
  render();
  try { await loadBible(); } catch (e) { status('Could not load the Bible text. Check the internet connection and reload.'); return; }

  // ---------- which screens are open ----------
  const seen = {};
  chan && chan.addEventListener('message', e => {
    const d = e.data;
    if (d.type === 'hello') { const isNew = !seen[d.id]; seen[d.id] = {role:d.role, at:Date.now()}; if (isNew) send(); drawLinks(); }
    if (d.type === 'bye') { delete seen[d.id]; drawLinks(); }
  });
  function drawLinks() {
    const now = Date.now();
    for (const r of ['left', 'main', 'right', 'stream']) {
      const on = Object.values(seen).some(x => x.role === r && now - x.at < 8000);
      $('st-' + r).innerHTML = on ? '<span class="dot">● open</span>' : (r === 'stream' ? '' : 'not open');
      if (r === 'stream' && on) $('st-stream').innerHTML = '<span class="dot">● OBS window open</span>';
    }
  }
  setInterval(drawLinks, 4000); drawLinks();
  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => {
    const r = b.dataset.open;
    const w = window.open(location.href.split('#')[0] + '#' + r, 'cp-' + r, 'popup,width=1280,height=720');
    if (!w) status('This page cannot open new windows here. Use the “Full screen” button under a screen, or open the website in Chrome to run several screens.');
    else status('Screen opened. Drag it to the right display and click it once for full screen.');
  });

  // ---------- verses ----------
  function makeVerse(r) {
    const vs = BIBLE[r.b][1][r.ch - 1], last = r.v2 || r.v1, parts = [];
    for (let v = r.v1; v <= last; v++) parts.push([v, vs[v - 1]]);
    return {b:r.b, ch:r.ch, v1:r.v1, v2:r.v2, ref:P.label(r), parts, key:r.key};
  }
  function showRef(r, src) { S.verse = makeVerse(r); S.show = true; S.annShow = false; addHistory(S.verse, src); startReading(); changed(); }

  // ---------- go back to the backdrop once the verse has been read aloud ----------
  let reading = null, readTimer = null;
  const wordsOf = t => String(t).toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/'/g, '').split(/\s+/).filter(w => w.length > 3);
  function startReading() {
    clearTimeout(readTimer);
    if (!S.verse) { reading = null; return; }
    const words = wordsOf(S.verse.parts.map(p => p[1]).join(' '));
    reading = {key:S.verse.key, uniq:new Set(words), heard:new Set(), end:words.slice(-3), shownAt:Date.now(), lastMatch:0, done:false};
  }
  function backToBackdrop(why) {
    if (!S.show || S.annShow) return;
    S.show = false; changed(); status(why);
  }
  function trackReading(text) {
    if (!reading || !S.show || !S.verse || S.verse.key !== reading.key || reading.done || !reading.uniq.size) return;
    let hit = false;
    for (const w of wordsOf(text)) if (reading.uniq.has(w)) { if (!reading.heard.has(w)) hit = true; reading.heard.add(w); }
    if (hit) reading.lastMatch = Date.now();
    const cov = reading.heard.size / reading.uniq.size;
    const endHeard = reading.end.filter(w => reading.heard.has(w)).length >= Math.min(2, reading.end.length);
    if (cov >= 0.6 && (endHeard || cov >= 0.9)) {
      reading.done = true;
      if ($('afterread').value === 'auto') { const k = reading.key; readTimer = setTimeout(() => { if (S.verse && S.verse.key === k) backToBackdrop('Verse read aloud. Back to the backdrop.'); }, 2500); }
    }
  }
  setInterval(() => {
    const secs = +$('hideafter').value;
    if (!secs || !reading || reading.done || !S.show || S.annShow || !S.verse || S.verse.key !== reading.key) return;
    if (Date.now() - Math.max(reading.shownAt, reading.lastMatch) > secs * 1000) { reading.done = true; backToBackdrop('Verse was on screen for a while, so it went back to the backdrop.'); }
  }, 2000);
  for (const id of ['afterread', 'hideafter']) { $(id).value = store.get(id, id === 'afterread' ? 'auto' : '90'); $(id).onchange = () => store.set(id, $(id).value); }
  function step(d) {
    if (!S.verse) return; let {b, ch} = S.verse; let v = d > 0 ? (S.verse.v2 || S.verse.v1) + 1 : S.verse.v1 - 1;
    const chs = BIBLE[b][1];
    if (v > chs[ch - 1].length) { if (ch < chs.length) { ch++; v = 1; } else return; }
    if (v < 1) { if (ch > 1) { ch--; v = chs[ch - 1].length; } else return; }
    showRef({b, ch, v1:v, v2:null, key:b + '.' + ch + '.' + v}, 'step');
  }
  function addHistory(v, src) {
    const i = hist.findIndex(h => h.key === v.key); if (i >= 0) hist.splice(i, 1);
    hist.unshift({key:v.key, ref:v.ref, v, src, at:new Date()}); if (hist.length > 60) hist.pop();
  }
  const srcLabel = {heard:'heard', queued:'waiting, tap to show', typed:'typed', step:''};
  function drawConsole() {
    $('history').innerHTML = hist.map((h, i) => `<li class="${S.verse && S.verse.key === h.key && S.show ? 'cur' : ''}"><button data-i="${i}"><span>${escH(h.ref)}</span><small>${srcLabel[h.src] || ''} ${h.at.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})}</small></button></li>`).join('');
    $('toggle').textContent = S.show && !S.annShow ? 'Hide verse' : 'Show verse'; $('toggle').classList.toggle('on', S.show && !S.annShow);
    $('a-show').classList.toggle('on', S.annShow);
    $('pos').value = S.pos; $('mverse').checked = S.mverse; $('streambg').value = S.streamBg; $('caps').checked = S.caps;
    document.querySelectorAll('[data-mt]').forEach(c => c.checked = !!S.mediaOn[c.dataset.mt]);
    document.querySelectorAll('[data-ct]').forEach(c => c.checked = !!S.capsOn[c.dataset.ct]);
    document.querySelectorAll('[data-lay]').forEach(s => s.value = S.layout[s.dataset.lay]);
    $('master').classList.toggle('show', !!S.media.file);
    $('mplay').textContent = S.media.playing ? 'Pause' : 'Play';
    const bk = S.bg.kind === 'preset' ? 'p' + S.bg.i : 'f' + fileKey(S.bg.file);
    document.querySelectorAll('#bgs button').forEach(b => b.classList.toggle('on', b.dataset.k === bk));
    document.querySelectorAll('#playlist li').forEach((li, i) => li.classList.toggle('cur', playlist[i] === S.media.file));
    drawAnnList();
  }
  $('history').onclick = e => { const b = e.target.closest('button'); if (!b) return; const h = hist[+b.dataset.i]; if (h.src === 'queued') h.src = 'heard'; S.verse = h.v; S.show = true; S.annShow = false; startReading(); changed(); };
  $('toggle').onclick = () => { if (!S.verse) { status('No verse yet. Find one, or start listening.'); return; } if (S.annShow) { S.annShow = false; S.show = true; } else S.show = !S.show; if (S.show) startReading(); changed(); };
  $('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
  $('pos').onchange = e => { S.pos = e.target.value; store.set('pos', S.pos); changed(); };
  $('clear').onclick = () => { S.show = false; S.annShow = false; S.caption = ''; changed(); };
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,select,textarea')) return;
    if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
    else if (e.key === 'Escape') { S.show = false; S.annShow = false; changed(); }
    else if (e.key === '/') { $('q').focus(); e.preventDefault(); }
  });
  // tabs
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
    document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== b.dataset.tab);
  });

  // ---------- backdrops ----------
  function drawBgs() {
    $('bgs').innerHTML = BGS.map((b, i) => `<button data-k="p${i}" style="background:${b.c}" aria-label="${escH(b.n)}"><span>${escH(b.n)}</span></button>`).join('') +
      userBgs.map((f, i) => `<button data-k="f${escH(fileKey(f))}" data-u="${i}" ${f.type.startsWith('image') ? `style="background-image:url('${urlFor(f)}')"` : ''} aria-label="${escH(f.name)}"><span>${f.type.startsWith('video') ? 'Video: ' : ''}${escH(f.name)}</span></button>`).join('');
    drawConsole();
  }
  $('bgs').onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.u != null) S.bg = {kind:'file', file:userBgs[+b.dataset.u]}; else { S.bg = {kind:'preset', i:+b.dataset.k.slice(1)}; store.set('bg', S.bg.i); }
    changed(); };
  $('bgfile').onchange = e => { const fs = [...e.target.files]; if (!fs.length) return; userBgs.push(...fs); S.bg = {kind:'file', file:fs[0]}; drawBgs(); changed(); e.target.value = ''; };
  drawBgs();

  // ---------- media ----------
  const m = $('master');
  let masterKey = '';
  const syncMaster = () => { const k = fileKey(S.media.file); if (k !== masterKey) { masterKey = k; if (S.media.file) m.src = urlFor(S.media.file); else { m.removeAttribute('src'); m.load(); } } if (S.media.file) { if (S.media.playing && m.paused) m.play().catch(() => {}); if (!S.media.playing && !m.paused) m.pause(); } };
  const baseChanged = changed; changed = () => { baseChanged(); syncMaster(); };
  function drawPlaylist() { $('playlist').innerHTML = playlist.map((f, i) => `<li><button data-i="${i}">▶ ${escH(f.name)}</button></li>`).join(''); drawConsole(); }
  $('mfile').onchange = e => { const fs = [...e.target.files]; if (!fs.length) return; playlist.push(...fs); drawPlaylist(); e.target.value = ''; status('Tap a video in the list to play it.'); };
  $('playlist').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.media = {file:playlist[+b.dataset.i], playing:true, t:0}; changed(); m.currentTime = 0; };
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
  m.addEventListener('ended', () => { const i = playlist.indexOf(S.media.file); S.media = i >= 0 && i < playlist.length - 1 ? {file:playlist[i + 1], playing:true, t:0} : {file:null, playing:false, t:0}; changed(); });

  // ---------- livestream & captions settings ----------
  $('streambg').onchange = e => { S.streamBg = e.target.value; store.set('streamBg', S.streamBg); changed(); };
  $('caps').onchange = e => { S.caps = e.target.checked; store.set('caps', S.caps); changed(); };
  document.querySelectorAll('[data-ct]').forEach(c => c.onchange = () => { S.capsOn = {...S.capsOn, [c.dataset.ct]:c.checked}; store.set('capsOn', S.capsOn); changed(); });

  // ---------- find a verse ----------
  let found = [];
  $('find').onsubmit = e => {
    e.preventDefault(); const q = $('q').value.trim(); if (!q) return;
    const r = P.detect(q, 'typed', true).refs;
    if (r.length) { showRef(r[r.length - 1], 'typed'); $('results').innerHTML = ''; status('Showing ' + P.label(r[r.length - 1]) + '.'); return; }
    const words = q.toLowerCase().split(/\s+/).filter(Boolean); found = [];
    outer: for (let b = 0; b < BIBLE.length; b++) for (let c = 0; c < BIBLE[b][1].length; c++) { const ch = BIBLE[b][1][c]; for (let v = 0; v < ch.length; v++) { const t = ch[v].toLowerCase(); if (words.every(w => t.includes(w))) { found.push({b, ch:c + 1, v1:v + 1, v2:null, key:b + '.' + (c + 1) + '.' + (v + 1)}); if (found.length >= 40) break outer; } } }
    $('results').innerHTML = found.length ? found.map((r, i) => `<li><button data-i="${i}"><span><b>${escH(P.label(r))}</b>${escH(BIBLE[r.b][1][r.ch - 1][r.v1 - 1])}</span></button></li>`).join('') : '<li class="hint">No verse found. Try a reference like “Rom 8:28”.</li>';
  };
  $('results').onclick = e => { const b = e.target.closest('button'); if (b) showRef(found[+b.dataset.i], 'typed'); };

  // ---------- announcements ----------
  const form = () => ({title:$('a-title').value.trim(), when:$('a-when').value.trim(), where:$('a-where').value.trim(), details:$('a-det').value.split('\n').map(s => s.trim()).filter(Boolean)});
  const fill = a => { $('a-title').value = a.title || ''; $('a-when').value = a.when || ''; $('a-where').value = a.where || ''; $('a-det').value = (a.details || []).join('\n'); };
  function drawAnnList() {
    $('annlist').innerHTML = saved.map((a, i) => `<li><button data-i="${i}"><span>${escH(a.title || 'Untitled')}</span><small>${escH(a.when || '')}</small></button><button class="x" data-del="${i}" aria-label="Delete">✕</button></li>`).join('');
  }
  $('annform').onsubmit = e => { e.preventDefault(); const a = form(); if (!a.title) { status('Give the announcement a title first.'); return; } S.ann = a; S.annShow = true; changed(); };
  $('a-hide').onclick = () => { S.annShow = false; changed(); };
  $('a-save').onclick = () => { const a = form(); if (!a.title) return; const i = saved.findIndex(x => x.title === a.title); if (i >= 0) saved[i] = a; else saved.unshift(a); store.set('announcements', saved); drawAnnList(); status('Saved “' + a.title + '”.'); };
  $('a-new').onclick = () => { fill({}); annBuf = ''; aiDraft = null; $('aistatus').textContent = ''; };
  $('annlist').onclick = e => {
    const d = e.target.closest('[data-del]'); if (d) { saved.splice(+d.dataset.del, 1); store.set('announcements', saved); drawAnnList(); return; }
    const b = e.target.closest('button[data-i]'); if (!b) return; const a = saved[+b.dataset.i]; fill(a); S.ann = a; S.annShow = true; changed();
  };
  // live typing updates the slide while it is showing
  for (const id of ['a-title', 'a-when', 'a-where', 'a-det']) $(id).addEventListener('input', () => { if (S.annShow) { S.ann = form(); changed(); } });

  // AI: turn the spoken announcement into a slide
  $('apikey').value = store.get('apikey', '');
  $('apikey').onchange = e => { store.set('apikey', e.target.value.trim()); client = null; };
  $('annauto').checked = store.get('annauto', true);
  $('annauto').onchange = e => store.set('annauto', e.target.checked);
  let client = null, Anthropic = null, annBuf = '', aiBusy = false, aiLast = 0, aiWordsAt = 0, aiDraft = null, aiTimer = null;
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
    if (!Anthropic) Anthropic = (await import('../vendor/anthropic-sdk.mjs')).default;
    if (!client) client = new Anthropic({apiKey:key, dangerouslyAllowBrowser:true, maxRetries:1});
    return client;
  }
  async function aiUpdate() {
    if (aiBusy) return;
    const words = annBuf.split(/\s+/).filter(Boolean).length;
    if (words - aiWordsAt < 5) return;
    const c = await getClient();
    if (!c) { $('aistatus').textContent = 'Add a Claude API key under “AI and settings” to make slides from speech. Until then, type the slide here.'; return; }
    aiBusy = true; aiLast = Date.now(); aiWordsAt = words;
    $('aistatus').textContent = 'AI is writing the slide…';
    try {
      const res = await c.beta.messages.create({
        model:'claude-opus-5-5', max_tokens:4000,
        betas:['server-side-fallback-2026-07-01'], fallbacks:'default',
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
      if ($('annauto').checked) { S.ann = aiDraft; S.annShow = true; changed(); }
    } catch (e) {
      const A = Anthropic;
      if (A && e instanceof A.AuthenticationError) $('aistatus').textContent = 'The API key was not accepted. Check it under “AI and settings”.';
      else if (A && e instanceof A.RateLimitError) $('aistatus').textContent = 'The AI is busy (rate limit). It will try again shortly.';
      else if (A && e instanceof A.APIConnectionError) $('aistatus').textContent = 'Could not reach the AI. Check the internet connection.';
      else if (A && e instanceof A.APIError) $('aistatus').textContent = 'AI error: ' + (e.message || e.status);
      else $('aistatus').textContent = 'AI error: ' + (e.message || e);
    } finally { aiBusy = false; }
  }
  function annHeard(text) {
    annBuf += (annBuf ? ' ' : '') + text.trim();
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
  $('mode').onchange = () => { status(mode() === 'ann' ? 'Now listening for announcements. The AI turns them into a slide.' : 'Now listening for Bible verses.'); if (mode() === 'ann') { annBuf = ''; aiWordsAt = 0; aiDraft = null; } };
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
  function consider(text, final) {
    const {norm, refs} = P.detect(text, 'spoken', final);
    const cands = refs.map(r => ({r, pos:r.start, atEnd:r.atEnd}));
    if ($('follow').checked && S.verse) for (const v of P.detectVerseOnly(norm, refs)) {
      const n = BIBLE[S.verse.b][1][S.verse.ch - 1].length; if (v.v1 < 1 || v.v1 > n) continue;
      const v2 = v.v2 && v.v2 > v.v1 ? Math.min(v.v2, n, v.v1 + 11) : null;
      cands.push({r:{b:S.verse.b, ch:S.verse.ch, v1:v.v1, v2, key:S.verse.b + '.' + S.verse.ch + '.' + v.v1 + (v2 ? '-' + v2 : '')}, pos:v.start, atEnd:v.atEnd});
    }
    if (!cands.length) return;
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
      status('Heard ' + P.label(best.r) + '.');
    };
    clearTimeout(pendTimer);
    if (final || !best.atEnd) go(); else pendTimer = setTimeout(go, 700);
  }
  // spoken commands: "next verse" / "next", "previous verse" / "go back"
  let cmdFired = false, cmdAt = 0;
  const NEXT = /\b(next verse|next one|next please|the next verse|go to the next|move to the next|go next|continue to verse)\b/;
  const PREV = /\b(previous verse|go back a verse|go back one|the verse before|back one verse|last verse again)\b/;
  function command(t, final) {
    if (!S.verse || cmdFired || Date.now() - cmdAt < 2500) return false;
    const s = ' ' + t.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ') + ' ';
    const bare = s.trim();
    let d = 0;
    if (NEXT.test(s) || (final && /^(next|next next|and next|okay next|ok next)$/.test(bare))) d = 1;
    else if (PREV.test(s) || (final && /^(previous|go back|back)$/.test(bare))) d = -1;
    if (!d) return false;
    cmdFired = true; cmdAt = Date.now(); step(d); status(d > 0 ? 'Heard “next”. Moved to ' + S.verse.ref + '.' : 'Heard “go back”. Moved to ' + S.verse.ref + '.');
    return true;
  }
  function onPartial(t) { partial = t; drawTranscript(); setCaption(t); if (mode() === 'sermon') { if (!command(t, false)) consider(lastTail + ' ' + t, false); trackReading(t); } }
  function onFinal(t) {
    partial = ''; clearTimeout(pendTimer); finals += (finals ? ' ' : '') + t.trim(); drawTranscript(); setCaption(t);
    if (mode() === 'sermon') { const was = cmdFired; if (!command(t, true) && !was) consider(lastTail + ' ' + t, true); trackReading(t); } else annHeard(t);
    cmdFired = false;
    lastTail = t.trim().split(/\s+/).slice(-5).join(' ');
  }
  window.__cp = {onPartial, onFinal}; // handy for testing without a microphone
  const ui = () => { $('listen').classList.toggle('on', listening); $('listen').textContent = listening ? 'Listening… tap to stop' : 'Start listening'; };
  // inside a Claude app page the microphone comes through Claude's dictation
  let dict = null;
  if (window.claude && typeof window.claude.use === 'function') window.claude.use('dictation').then(d => { if (!d) return; dict = d;
    d.onPartial(({text}) => onPartial(text)); d.onFinal(({text}) => onFinal(text));
    d.onState(({state, reason}) => { listening = state === 'listening'; ui(); if (!listening && reason && reason !== 'stopped' && reason !== 'viewer_stopped') status('Listening paused (' + reason + '). Tap “Start listening” to carry on.'); });
  }).catch(() => {});
  $('listen').onclick = () => {
    if (listening) { listening = false; ui(); if (dict) dict.stop().catch(() => {}); if (rec) try { rec.stop(); } catch (e) {} return; }
    if (dict && !$('offline').checked) { dict.start().then(() => status('Listening. Say a reference like “Psalm 1 verse 6”.')).catch(e => { const r = String(e && (e.code || e.message) || e); status(r.includes('not_granted') ? 'Microphone permission was declined.' : 'Could not start the microphone (' + r + ').'); }); return; }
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
    if (offline) rec.processLocally = true;
    rec.onresult = e => { let interim = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) onFinal(r[0].transcript); else interim += r[0].transcript; } if (interim) onPartial(interim); };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { listening = false; ui(); status('The microphone is blocked. Click the lock icon by the web address and allow the microphone.'); }
      else if (e.error === 'network') status('Speech recognition needs an internet connection.');
    };
    rec.onend = () => { if (listening) setTimeout(() => { if (listening) try { rec.start(); } catch (e) {} }, 150); };
    listening = true; ui();
    try { rec.start(); status(mode() === 'ann' ? 'Listening for announcements.' : 'Listening. Say a reference like “Psalm 1 verse 6”.'); } catch (e) { listening = false; ui(); status('Could not start the microphone.'); }
  };
  $('lang').value = store.get('lang', 'en-US');
  $('lang').onchange = () => { store.set('lang', $('lang').value); offlineReady = false; if (rec && listening) { rec.lang = $('lang').value; try { rec.stop(); } catch (e) {} } };

  // start with a verse ready (hidden)
  S.verse = makeVerse({b:NAMES.indexOf('Psalms'), ch:1, v1:6, v2:null, key:'18.1.6'});
  changed();
}

// keep the app working without internet once it has been opened (website only)
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.claude) navigator.serviceWorker.register('sw.js').catch(() => {});
