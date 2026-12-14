// Church presenter: one control window drives three screens (presentation, livestream, middle backdrop).
const $ = id => document.getElementById(id);
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('cp.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('cp.' + k, JSON.stringify(v)); } catch (e) {} }
};
// Outputs: each one is a window (projector, TV, OBS) with its own name and its own content.
// #out-o1 opens output o1. Older links (#left, #main, #right, #twin) still work.
const DEFAULT_OUTPUTS = [{id:'o1', name:'Center wall', show:'center'}, {id:'o2', name:'Livestream', show:'stream'}, {id:'o3', name:'Screen 3 (left side)', show:'presentation'}, {id:'o4', name:'Screen 4 (right side)', show:'presentation'}];
const OLD_HASH = {left:'o3', twin:'o3', main:'o1', right:'o4'};
const HASH = (location.hash.match(/^#(out-\w+|twin|left|main|right|presentation|stream|center)(?:-\d)?$/) || [])[1] || null;
const ROLE = !HASH ? null : HASH.startsWith('out-') ? HASH.slice(4) : OLD_HASH[HASH] || HASH;
const FIXED = ['presentation', 'stream', 'center'];
const SHOWS = {presentation:'Presentation (backdrop + verses)', stream:'Livestream (camera + verses)', overlay:'Lower thirds only, see-through (OBS browser source)', center:'Backdrop + verse strip on top', stage:'Stage view (clock, timer, now & next)', off:'Black (off)'};
// status line: flashes so a message after a button press is easy to notice
const status = s => { const el = $('status'); if (!el) return; el.textContent = s; el.classList.remove('flash'); void el.offsetWidth; if (s) el.classList.add('flash'); };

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
  streamVerse:store.get('streamVerse','side'), ver:store.get('ver','KJV'), ver2:store.get('ver2',''),
  look:store.get('look', {}), textSize:store.get('textSize', 100), outSize:store.get('outSize', {}), outputs:store.get('outputs', DEFAULT_OUTPUTS.map(({id, name}) => ({id, name}))), layout:store.get('layout3', Object.fromEntries(DEFAULT_OUTPUTS.map(o => [o.id, o.show]))), topStrip:store.get('topStrip',true),
  slide:null, slideShow:false, black:false, logoShow:false, logo:null, ticker:'', tickerOn:false, alert:'', timer:{end:0, left:30 * 60, running:false}, next:'', captionTr:''
};
const chan = 'BroadcastChannel' in window ? new BroadcastChannel('church-presenter') : null;
const shared = () => ({verse:S.verse,show:S.show,pos:S.pos,ann:S.ann,annShow:S.annShow,bg:S.bg,streamBg:S.streamBg,media:S.media,mediaOn:S.mediaOn,mverse:S.mverse,caps:S.caps,capsOn:S.capsOn,caption:S.caption,layout:S.layout,outputs:S.outputs,look:S.look,textSize:S.textSize,outSize:S.outSize,topStrip:S.topStrip,streamVerse:S.streamVerse,slide:S.slide,slideShow:S.slideShow,black:S.black,logoShow:S.logoShow,logo:S.logo,ticker:S.ticker,tickerOn:S.tickerOn,alert:S.alert,timer:S.timer,next:S.next,captionTr:S.captionTr});
let frozen = false;
function send(force) { if (frozen && !force) return; if (chan && !ROLE) try { chan.postMessage({type:'state', S:shared()}); } catch (e) {} }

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
      <div class="cap"><span></span></div>
      <div class="slide"><img class="simg" alt="" hidden><div class="stitle"></div><div class="sbody"></div></div>
      <div class="logo"><img alt=""></div><div class="ticker"><span></span></div><div class="blackout"></div><div class="alertbar"></div>
      <div class="stageview"><div class="clock"><span class="now"></span><span class="tmr"></span></div><div class="cur"></div><div class="nxt"></div></div>`;
    const q = s => root.querySelector(s);
    Object.assign(this, {bgEl:q('.bg'), img:q('.bgimg'), vid:q('.bgvid'), cam:q('.cam'), camlabel:q('.camlabel'), media:q('.media'), mlabel:q('.mlabel'), V:q('.verse'), vref:q('.vref'), vtxt:q('.vtxt'), A:q('.ann'), atitle:q('.atitle'), ameta:q('.ameta'), adet:q('.adet'), cap:q('.cap'), capText:q('.cap span')});
    this.bgKey = ''; this.mediaKey = ''; this.verseKey = ''; this.annKey = ''; this.slideKey = ''; this.logoKey = '';
    Object.assign(this, {SL:q('.slide'), simg:q('.simg'), stitle:q('.stitle'), sbody:q('.sbody'), LG:q('.logo'), lgimg:q('.logo img'), TK:q('.ticker'), tktext:q('.ticker span'), BO:q('.blackout'), AL:q('.alertbar'), SV:q('.stageview')});
    this.media.muted = true;
    new ResizeObserver(() => this.fit()).observe(root);
  }
  render() {
    let role = this.pos ? (S.layout[this.pos] || 'presentation') : this.fixedRole;
    // see-through lower thirds: like the livestream, but with nothing behind the text
    const alpha = role === 'overlay'; if (alpha) role = 'stream';
    this.root.classList.toggle('alpha', alpha); if (!this.preview && ROLE) document.body.classList.toggle('alpha', alpha);
    if (role !== this.role) { this.role = role; this.bgKey = this.mediaKey = this.verseKey = this.annKey = ''; if (role !== 'stream' && camStream && !this.preview) { camStream.getTracks().forEach(t => t.stop()); camStream = null; this.cam.srcObject = null; } }
    this.root.classList.toggle('off', role === 'off');
    // text size: the size for every output times this output's own size
    const ts = ((S.textSize || 100) / 100) * (((this.pos && S.outSize && S.outSize[this.pos]) || 100) / 100);
    // look chosen in Settings: fonts, colors, verse box
    const L = S.look || {}, lk = JSON.stringify(L);
    if (lk !== this.lookKey) { this.lookKey = lk; const st = this.root.style, set = (k, v) => v ? st.setProperty(k, v) : st.removeProperty(k);
      const q = f => f ? `"${f}", ${/Outfit|Montserrat|Poppins|Open Sans|Oswald|Arial|Verdana/.test(f) ? 'sans-serif' : 'serif'}` : '';
      set('--tfont', q(L.font)); set('--hfont', q(L.hfont)); set('--tweight', L.bold ? '700' : ''); set('--tstyle', L.italic ? 'italic' : ''); set('--ttrans', L.upper ? 'uppercase' : '');
      set('--tcolor', L.color && L.color !== '#ffffff' ? L.color : '');
      set('--tshadow', {strong:'0 .4cqh 1.4cqh rgba(0,0,0,.9), 0 0 .4cqh rgba(0,0,0,.8)', outline:'-.15cqh -.15cqh 0 #000, .15cqh -.15cqh 0 #000, -.15cqh .15cqh 0 #000, .15cqh .15cqh 0 #000, 0 .3cqh .8cqh rgba(0,0,0,.6)', none:'none'}[L.effect] || '');
      const hex = L.box || '#0a0a14', op = L.boxOp == null ? 58 : +L.boxOp;
      set('--boxbg', (L.box || L.boxOp != null) ? `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${op / 100})` : '');
      set('--boxr', {square:'0', pill:'5cqh'}[L.corners] || ''); set('--talign', L.align || ''); set('--tlh', L.lh || ''); set('--boxblur', L.blur === 'off' ? 'none' : ''); this.root.classList.toggle('lk-center', L.align === 'center');
      this.verseKey = ''; requestAnimationFrame(() => this.fit()); }
    if (L.accentMode === 'pick' && L.accent) this.root.style.setProperty('--vacc', L.accent);
    else if (this.accentSet) this.bgKey = '';
    this.accentSet = L.accentMode === 'pick';
    if (ts !== this.ts) { this.ts = ts; this.root.style.setProperty('--ts', ts); this.verseKey = ''; requestAnimationFrame(() => this.fit()); }
    this.root.classList.toggle('stagerole', role === 'stage');
    if (role === 'off') { this.media.pause(); return; }
    // background
    let bg = S.bg;
    if (role === 'stream') bg = S.streamBg === 'backdrop' ? S.bg : S.streamBg === 'green' ? {kind:'preset', i:9} : {kind:'camera'};
    if (alpha) bg = {kind:'none'};
    const k = bg.kind === 'none' ? 'none' : bg.kind === 'preset' ? 'p' + bg.i : bg.kind === 'camera' ? 'cam' : 'f' + fileKey(bg.file);
    if (k !== this.bgKey) {
      this.bgKey = k;
      this.img.hidden = true; this.vid.hidden = true; this.vid.pause(); this.bgEl.hidden = false;
      const live = bg.kind === 'camera' && !this.preview;
      this.cam.hidden = !live; this.camlabel.classList.toggle('show', bg.kind === 'camera' && this.preview);
      if (bg.kind === 'none') this.bgEl.hidden = true;
      else if (bg.kind === 'camera') { this.bgEl.hidden = true; if (live) startCamera(this.cam); }
      else if (bg.kind === 'preset') { const p = BGS[bg.i] || BGS[0]; this.bgEl.style.background = p.c; this.bgEl.style.backgroundSize = p.flat ? '' : '400% 400%'; this.bgEl.className = 'bg' + (p.flat ? ' flat' : ''); this.root.style.setProperty('--vacc', p.a); }
      else if (bg.file.type.startsWith('video')) { this.vid.src = urlFor(bg.file); this.vid.hidden = false; this.vid.play().catch(() => {}); this.root.style.setProperty('--vacc', '#ffd23f'); }
      else { this.img.src = urlFor(bg.file); this.img.hidden = false; this.root.style.setProperty('--vacc', '#ffd23f'); }
    }
    // media
    const mf = S.media.file, here = !!mf && !!S.mediaOn[role];
    const realVideo = here; // previews play the video too (muted), so the operator sees what is on screen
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
    const verseOn = !!(S.show && S.verse && !S.annShow && !hideForMedia);
    // livestream: the camera slides to one side so the verse never covers the preacher's face
    const squeeze = !alpha && role === 'stream' && verseOn && S.streamVerse === 'side' && S.streamBg === 'camera';
    this.root.classList.toggle('squeeze', squeeze);
    const pos = role === 'stream' ? (squeeze ? 'sidebox' : 'lower') : role === 'center' ? 'top' : S.pos;
    const dual = !!(S.verse && S.verse.parts2 && pos !== 'top' && pos !== 'lower');
    this.V.className = 'verse' + (pos === 'left' ? '' : ' ' + pos) + (dual ? ' dual' : '');
    const vk = S.verse ? S.verse.key + '|' + S.verse.ver + '|' + (S.verse.ver2 || '') : '';
    if (S.verse && vk !== this.verseKey) {
      this.verseKey = vk;
      this.vref.textContent = S.verse.ref;
      const txt = parts => parts.map(([n, t]) => (parts.length > 1 ? `<sup>${n}</sup>` : '') + escH(t)).join(' ');
      this.vtxt.innerHTML = S.verse.parts2 ? `<div class="vcol"><div class="vlab">${escH(S.verse.ver)}</div>${txt(S.verse.parts)}</div><div class="vcol"><div class="vlab">${escH(S.verse.ver2)}</div>${txt(S.verse.parts2)}</div>` : txt(S.verse.parts);
      this.root.querySelector('.vver').textContent = S.verse.ver || 'KJV';
    }
    this.V.classList.toggle('show', (role !== 'center' || S.topStrip) && verseOn);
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
    this.extras(role, hideForMedia);
    if (L.accentMode === 'pick' && L.accent) this.root.style.setProperty('--vacc', L.accent);
    this.fit();
  }
  extras(role, hideForMedia) {
    // slides (text, song, notes, pictures)
    const sl = S.slide, sk = sl ? JSON.stringify([sl.title, sl.lines, sl.kicker, fileKey(sl.img)]) : '';
    if (sk !== this.slideKey) {
      this.slideKey = sk;
      this.stitle.textContent = sl ? sl.title || '' : '';
      this.sbody.textContent = sl ? (sl.lines || []).join('\n') : '';
      this.SL.dataset.kicker = sl && sl.kicker ? sl.kicker : '';
      if (sl && sl.img) { this.simg.src = urlFor(sl.img); this.simg.hidden = false; } else { this.simg.hidden = true; this.simg.removeAttribute('src'); }
    }
    this.SL.className = 'slide' + (role === 'stream' ? ' lower' : '') + (sl && sl.kind ? ' ' + sl.kind : '');
    this.SL.classList.toggle('show', role !== 'center' && role !== 'stage' && !!(S.slideShow && sl && !hideForMedia));
    // captions with an optional translation underneath
    this.cap.innerHTML = S.captionTr ? `<span><small>${escH(S.caption)}</small>${escH(S.captionTr)}</span>` : `<span>${escH(S.caption)}</span>`;
    // logo, ticker, alert, black
    if ((S.logo ? fileKey(S.logo) : '') !== this.logoKey) { this.logoKey = S.logo ? fileKey(S.logo) : ''; if (S.logo) this.lgimg.src = urlFor(S.logo); }
    this.LG.classList.toggle('show', !!(S.logoShow && role !== 'stage'));
    if (this.tktext.textContent !== S.ticker) { this.tktext.textContent = S.ticker; this.TK.style.setProperty('--tdur', Math.max(12, S.ticker.length / 6) + 's'); }
    this.TK.classList.toggle('show', !!(S.tickerOn && S.ticker && role !== 'stage'));
    this.AL.textContent = S.alert || ''; this.AL.classList.toggle('show', !!S.alert);
    this.BO.classList.toggle('show', !!S.black && role !== 'stage');
    // stage view for the preacher and singers
    if (role === 'stage') {
      const cur = S.slideShow && sl ? `<b>${escH(sl.title || 'Slide')}</b>${escH((sl.lines || []).join(' / '))}` : S.annShow && S.ann ? `<b>Announcement</b>${escH(S.ann.title)}` : S.show && S.verse ? `<b>${escH(S.verse.ref)}</b>${escH(S.verse.parts.map(p => p[1]).join(' '))}` : '<b>On screen</b>Backdrop';
      this.SV.querySelector('.cur').innerHTML = cur;
      this.SV.querySelector('.nxt').textContent = S.next ? 'Next: ' + S.next : '';
      tickStage(this);
    }
  }
  fit() {
    const H = this.root.clientHeight; if (!H) return;
    if (S.verse) {
      const t = this.vtxt, V = this.V; const strip = V.classList.contains('lower') || V.classList.contains('top'); const ts = this.ts || 1; let hi = H * (strip ? .055 : .085) * ts, lo = H * .022 * ts;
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
// the stage view's clock and countdown keep running between updates
const stageViews = new Set();
function tickStage(st) { stageViews.add(st); drawClock(st); }
function timerLeft() { const t = S.timer; return t.running ? Math.round((t.end - Date.now()) / 1000) : t.left; }
const fmt = s => (s < 0 ? '+' : '') + Math.floor(Math.abs(s) / 60) + ':' + String(Math.abs(s) % 60).padStart(2, '0');
function drawClock(st) {
  const now = st.SV.querySelector('.now'), tm = st.SV.querySelector('.tmr'), left = timerLeft();
  now.textContent = new Date().toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
  tm.textContent = fmt(left); tm.classList.toggle('over', left < 0);
}
setInterval(() => { for (const st of stageViews) if (st.role === 'stage') drawClock(st); }, 1000);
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
  const isPos = !FIXED.includes(ROLE);
  const stage = new Stage(root, isPos ? null : ROLE, {pos:isPos ? ROLE : null});
  const setTitle = () => { const o = S.outputs.find(x => x.id === ROLE); document.title = (o ? o.name : {presentation:'Presentation screen', stream:'Livestream for OBS', center:'Backdrop screen'}[ROLE] || 'Screen') + ' · Church presenter'; };
  setTitle(); chan && chan.addEventListener('message', e => { if (e.data.type === 'state') setTimeout(setTitle); });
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
  // ---------- outputs: previews and the outputs list ----------
  const stages = {}, seen = {};
  let big = store.get('big3', S.outputs[0] && S.outputs[0].id), screenInfo = null;
  const saveOutputs = () => { store.set('outputs', S.outputs); store.set('layout3', S.layout); };
  const showOpts = Object.entries(SHOWS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  function buildOutputs() {
    if (!S.outputs.some(o => o.id === big)) big = S.outputs[0] && S.outputs[0].id;
    for (const k of Object.keys(stages)) if (k !== '_look') delete stages[k];
    $('screens').innerHTML = S.outputs.map(o => `<figure data-fig="${o.id}" class="${o.id === big ? 'big' : ''}"><div class="stage" id="pv-${o.id}"></div><figcaption><span>${escH(o.name)}</span><span id="st-${o.id}"></span></figcaption></figure>`).join('');
    $('screens').style.setProperty('--n', Math.max(1, S.outputs.length - 1));
    for (const o of S.outputs) stages[o.id] = new Stage($('pv-' + o.id), null, {preview:true, pos:o.id});
    $('bigseg').innerHTML = S.outputs.map(o => `<button data-big="${o.id}" class="${o.id === big ? 'on' : ''}">${escH(o.name)}</button>`).join('');
    $('outlist').innerHTML = S.outputs.map((o, i) => `<div class="orow" data-o="${o.id}">
      <span class="onum">${i + 1}</span>
      <input type="text" value="${escH(o.name)}" data-name aria-label="Output name">
      <select data-lay="${o.id}" aria-label="What ${escH(o.name)} shows">${showOpts}</select>
      <select data-disp aria-label="Display for ${escH(o.name)}"><option value="">${screenInfo ? 'This display' : 'Any display'}</option>${screenInfo ? screenInfo.screens.map((s, j) => `<option value="${j}">${escH(s.label || 'Display ' + (j + 1))}${s.isPrimary ? ' (main)' : ''}</option>`).join('') : ''}</select>
      <select data-ts aria-label="Text size on ${escH(o.name)}">${[60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 175, 200].map(v => `<option value="${v}"${((S.outSize || {})[o.id] || 100) === v ? ' selected' : ''}>Aa ${v}%</option>`).join('')}</select>
      <button data-open="${o.id}" class="go" title="Open this output in its own window">Open</button>
      <button data-full="${o.id}" title="Show this preview full screen">⛶</button>
      <button data-del title="Remove this output">✕</button>
      <span class="ost" id="ost-${o.id}"></span></div>`).join('');
    S.outputs.forEach(o => { const r = $('outlist').querySelector(`[data-o="${o.id}"] [data-disp]`); if (o.disp != null && screenInfo && screenInfo.screens[o.disp]) r.value = String(o.disp); });
    render(); drawLinks();
  }
  const setBig = k => { big = k; store.set('big3', k); $('screens').querySelectorAll('figure').forEach(f => f.classList.toggle('big', f.dataset.fig === k)); $('bigseg').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.big === k)); };
  $('bigseg').onclick = e => { const b = e.target.closest('[data-big]'); if (b) setBig(b.dataset.big); };
  $('screens').onclick = e => { const f = e.target.closest('figure'); if (f && !f.classList.contains('big')) setBig(f.dataset.fig); };
  const outOf = el => S.outputs.find(o => o.id === el.closest('[data-o]').dataset.o);
  $('outlist').onchange = e => {
    const o = outOf(e.target);
    if (e.target.matches('[data-lay]')) { S.layout = {...S.layout, [o.id]:e.target.value}; saveOutputs(); changed(); }
    if (e.target.matches('[data-ts]')) { S.outSize = {...S.outSize, [o.id]:+e.target.value}; store.set('outSize', S.outSize); changed(); status('Text on ' + o.name + ' set to ' + e.target.value + '%.'); }
    if (e.target.matches('[data-disp]')) { o.disp = e.target.value === '' ? null : +e.target.value; saveOutputs(); }
  };
  $('outlist').oninput = e => { if (!e.target.matches('[data-name]')) return; const o = outOf(e.target); o.name = e.target.value || 'Output'; saveOutputs();
    const f = $('screens').querySelector(`[data-fig="${o.id}"] figcaption span`); if (f) f.textContent = o.name; const b = $('bigseg').querySelector(`[data-big="${o.id}"]`); if (b) b.textContent = o.name; send(); };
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
    S.outputs = [...S.outputs, {id, name:'Screen ' + n}]; S.layout = {...S.layout, [id]:'presentation'}; saveOutputs(); buildOutputs(); };
  document.addEventListener('fullscreenchange', () => { for (const st of Object.values(stages)) { const full = document.fullscreenElement === st.root; if (st.preview === full) { st.preview = !full; st.bgKey = st.mediaKey = ''; st.render(); } } });
  $('topstrip').checked = S.topStrip;
  $('topstrip').onchange = e => { S.topStrip = e.target.checked; store.set('topStrip', S.topStrip); changed(); };
  const hist = [], playlist = [], userBgs = [];
  let saved = store.get('announcements', []);
  const render = () => { for (const s of Object.values(stages)) s.render(); drawConsole(); };
  let changed = () => { render(); send(); };
  buildOutputs();
  try { await loadBible(); } catch (e) { status('Could not load the Bible text. Check the internet connection and reload.'); return; }

  // ---------- which screens are open ----------
  chan && chan.addEventListener('message', e => {
    const d = e.data;
    if (d.type === 'hello') { const isNew = !seen[d.id]; seen[d.id] = {role:d.role, at:Date.now()}; if (isNew) send(); drawLinks(); }
    if (d.type === 'bye') { delete seen[d.id]; drawLinks(); }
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
  const loaded = {KJV:BIBLE}, loading = {};
  function loadVersion(id) {
    if (loaded[id] || !VERSIONS[id]) return Promise.resolve(loaded[id] || null);
    return loading[id] || (loading[id] = fetch('data/' + id.toLowerCase() + '.json').then(r => r.json()).then(d => (loaded[id] = d)).catch(() => { delete loading[id]; status('Could not load the ' + id + '. Check the internet connection.'); return null; }));
  }
  const textIn = (id, b, ch, v) => { const B = loaded[id]; const t = B && B[b] && B[b][1][ch - 1] && B[b][1][ch - 1][v - 1]; return t || null; };
  function makeVerse(r) {
    const last = r.v2 || r.v1, parts = [], ver = loaded[S.ver] ? S.ver : 'KJV', ver2 = S.ver2 && S.ver2 !== ver && loaded[S.ver2] ? S.ver2 : '';
    for (let v = r.v1; v <= last; v++) parts.push([v, textIn(ver, r.b, r.ch, v) || textIn('KJV', r.b, r.ch, v)]);
    const parts2 = ver2 ? parts.map(([v]) => [v, textIn(ver2, r.b, r.ch, v) || '']) : null;
    return {b:r.b, ch:r.ch, v1:r.v1, v2:r.v2, ref:P.label(r), parts, parts2, ver, ver2, key:r.key};
  }
  async function setVersion(id, which = 'ver') {
    if (id && !(await loadVersion(id))) return;
    S[which] = id; store.set(which, id);
    $(which === 'ver' ? 'ver' : 'ver2').value = id;
    if (S.verse) { const v = S.verse; S.verse = makeVerse({b:v.b, ch:v.ch, v1:v.v1, v2:v.v2, key:v.key}); }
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
  window.__cpVer = versionRequest;
  $('ver').innerHTML = Object.entries(VERSIONS).map(([k, v]) => `<option value="${k}">${k}: ${escH(v)}</option>`).join('');
  $('ver2').innerHTML = '<option value="">No second version</option>' + Object.keys(VERSIONS).map(k => `<option value="${k}">Side by side with ${k}</option>`).join('');
  $('ver').value = S.ver; $('ver2').value = S.ver2;
  $('ver').onchange = () => setVersion($('ver').value);
  $('ver2').onchange = () => setVersion($('ver2').value, 'ver2');
  if (S.ver !== 'KJV') setVersion(S.ver); if (S.ver2) setVersion(S.ver2, 'ver2');
  $('streamverse').value = S.streamVerse;
  $('streamverse').onchange = () => { S.streamVerse = $('streamverse').value; store.set('streamVerse', S.streamVerse); changed(); };
  function showRef(r, src) { S.verse = makeVerse(r); S.show = true; S.annShow = false; S.slideShow = false; addHistory(S.verse, src); startReading(); changed(); }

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
  $('toggle').onclick = () => { if (!S.verse) { status('No verse yet. Find one, or start listening.'); return; } if (S.annShow || S.slideShow) { S.annShow = false; S.slideShow = false; S.show = true; } else S.show = !S.show; if (S.show) startReading(); changed(); };
  $('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
  $('pos').onchange = e => { S.pos = e.target.value; store.set('pos', S.pos); changed(); };
  $('clear').onclick = () => { S.show = false; S.annShow = false; S.slideShow = false; S.caption = ''; changed(); };
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,select,textarea')) return;
    if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
    else if (e.key === 'Escape') { S.show = false; S.annShow = false; S.slideShow = false; changed(); }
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
  function drawPlaylist() {
    $('playlist').innerHTML = playlist.map((f, i) => `<li><button data-i="${i}"><span>${f.type.startsWith('audio') ? '♪' : '▶'} ${escH(f.name)}</span><small>${f.type.startsWith('audio') ? 'audio' : 'video'}</small></button><button class="mdel" data-del="${i}" title="Remove from the list" aria-label="Remove ${escH(f.name)}">✕</button></li>`).join('');
    $('mcount').textContent = playlist.length ? playlist.length + (playlist.length === 1 ? ' item' : ' items') + ', kept on this computer' : 'No videos or audio yet.';
    $('mclear').hidden = !playlist.length; drawConsole();
  }
  // the list is kept on this computer (in the browser's storage) so it is still there next time
  const saveMedia = () => store.set('media', playlist.map(f => ({id:f._id, name:f.name, type:f.type})));
  $('mfile').onchange = async e => {
    const fs = [...e.target.files]; if (!fs.length) return; e.target.value = '';
    for (const f of fs) { f._id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); playlist.push(f); }
    drawPlaylist(); status('Added ' + fs.length + (fs.length === 1 ? ' file' : ' files') + '. Tap one in the list to play it.');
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
  m.addEventListener('ended', () => { const i = playlist.indexOf(S.media.file); S.media = i >= 0 && i < playlist.length - 1 ? {file:playlist[i + 1], playing:true, t:0} : {file:null, playing:false, t:0}; changed(); });

  // ---------- livestream & captions settings ----------
  $('streambg').onchange = e => { S.streamBg = e.target.value; store.set('streamBg', S.streamBg); changed(); };
  $('caps').onchange = e => { S.caps = e.target.checked; store.set('caps', S.caps); changed(); };
  document.querySelectorAll('[data-ct]').forEach(c => c.onchange = () => { S.capsOn = {...S.capsOn, [c.dataset.ct]:c.checked}; store.set('capsOn', S.capsOn); changed(); });

  // ---------- find a verse ----------
  let found = [];
  $('find').onsubmit = e => {
    e.preventDefault(); const q = $('q').value.trim(); if (!q) return;
    versionRequest(q);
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
  $('annform').onsubmit = e => { e.preventDefault(); const a = form(); if (!a.title) { status('Give the announcement a title first.'); return; } S.ann = a; S.annShow = true; S.slideShow = false; changed(); };
  $('a-hide').onclick = () => { S.annShow = false; changed(); };
  $('a-save').onclick = () => { const a = form(); if (!a.title) return; const i = saved.findIndex(x => x.title === a.title); if (i >= 0) saved[i] = a; else saved.unshift(a); store.set('announcements', saved); drawAnnList(); status('Saved “' + a.title + '”.'); };
  $('a-new').onclick = () => { fill({}); annBuf = ''; aiDraft = null; $('aistatus').textContent = ''; };
  $('annlist').onclick = e => {
    const d = e.target.closest('[data-del]'); if (d) { saved.splice(+d.dataset.del, 1); store.set('announcements', saved); drawAnnList(); return; }
    const b = e.target.closest('button[data-i]'); if (!b) return; const a = saved[+b.dataset.i]; fill(a); S.ann = a; S.annShow = true; S.slideShow = false; changed();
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
      if ($('annauto').checked) { S.ann = aiDraft; S.annShow = true; S.slideShow = false; changed(); }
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
    const onPlan = S.slideShow && typeof cur !== 'undefined' && cur;
    if ((!S.verse && !onPlan) || cmdFired || Date.now() - cmdAt < 2500) return false;
    const s = ' ' + t.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ') + ' ';
    const bare = s.trim();
    let d = 0;
    if (NEXT.test(s) || (final && /^(next|next next|and next|okay next|ok next)$/.test(bare))) d = 1;
    else if (PREV.test(s) || (final && /^(previous|go back|back)$/.test(bare))) d = -1;
    if (!d) return false;
    cmdFired = true; cmdAt = Date.now();
    if (onPlan) { planStep(d); status(d > 0 ? 'Heard “next”. Moved to the next slide.' : 'Heard “go back”. Moved to the previous slide.'); }
    else { step(d); status(d > 0 ? 'Heard “next”. Moved to ' + S.verse.ref + '.' : 'Heard “go back”. Moved to ' + S.verse.ref + '.'); }
    return true;
  }
  function onPartial(t) { partial = t; drawTranscript(); setCaption(t); if (mode() === 'sermon') { window.__cpHooks && __cpHooks.follow(t); if (!command(t, false)) consider(lastTail + ' ' + t, false); trackReading(t); } }
  function onFinal(t) {
    partial = ''; clearTimeout(pendTimer); finals += (finals ? ' ' : '') + t.trim(); drawTranscript(); setCaption(t);
    if (mode() === 'sermon' && window.__cpVer) __cpVer(t);
    if (window.__cpHooks) { __cpHooks.translateCaption(t); if (mode() === 'sermon') __cpHooks.follow(t); }
    if (mode() === 'sermon') { const was = cmdFired; const pt = sermonPoints(t); if (!command(t, true) && !was) consider(lastTail + ' ' + t, true); trackReading(t); void pt; } else annHeard(t);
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

  // ================= service plan, songs, notes, quick controls =================
  const idb = {
    db: null,
    open() { return this.db || (this.db = new Promise((ok, no) => { const r = indexedDB.open('church-presenter', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
    async put(k, v) { try { const d = await this.open(); await new Promise((ok, no) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); return true; } catch (e) { return false; } },
    async del(k) { try { const d = await this.open(); d.transaction('files', 'readwrite').objectStore('files').delete(k); } catch (e) {} },
    async get(k) { try { const d = await this.open(); return await new Promise(ok => { const r = d.transaction('files').objectStore('files').get(k); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch (e) { return null; } }
  };
  const asFile = (blob, id) => blob ? (blob instanceof File ? blob : new File([blob], id, {type:blob.type, lastModified:0})) : null;
  const SECTIONS = ['Opening', 'Worship', 'Announcements', 'Scripture', 'Sermon', 'Closing'];
  const TYPES = {text:'Text', song:'Song', notes:'Notes', image:'Picture', verse:'Verse', ann:'Announcement'};
  const sample = {sections:[
    {name:'Opening', items:[{id:'w1', type:'text', title:'Welcome to our service', text:'We are glad you are here'}]},
    {name:'Worship', items:[{id:'s1', type:'song', title:'Amazing Grace', text:'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.\n\n’Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed.'}]},
    {name:'Announcements', items:[]},
    {name:'Scripture', items:[{id:'v1', type:'verse', title:'Psalm 23:1-3', text:'Psalm 23:1-3'}]},
    {name:'Sermon', items:[{id:'n1', type:'notes', title:'Sermon notes', text:'The Lord is my shepherd\nHe leads me beside still waters\nHe restores my soul'}]},
    {name:'Closing', items:[]}
  ]};
  let plan = store.get('plan', null) || sample, cur = null;
  const savePlan = () => store.set('plan', plan);
  const lines = t => String(t || '').split('\n').map(s => s.trim()).filter(Boolean);
  function slidesOf(it) {
    if (it.type === 'song') return String(it.text || '').split(/\n\s*\n/).map(lines).filter(l => l.length).map(l => ({title:it.title, lines:l}));
    if (it.type === 'notes') { const blocks = String(it.text || '').split(/\n\s*\n/); const parts = blocks.length > 1 ? blocks.map(lines) : lines(it.text).map(l => [l]); return parts.filter(p => p.length).map(p => ({title:it.title, lines:p})); }
    if (it.type === 'text') return [{title:it.title, lines:lines(it.text)}];
    return [{title:it.title, lines:[]}];
  }
  const flat = () => { const out = []; plan.sections.forEach((s, si) => s.items.forEach((it, ii) => slidesOf(it).forEach((sl, k) => out.push({si, ii, k, it, sl})))); return out; };
  const posOf = c => c ? flat().findIndex(x => x.si === c.si && x.ii === c.ii && x.k === c.k) : -1;
  async function showPlan(si, ii, k = 0) {
    const it = plan.sections[si] && plan.sections[si].items[ii]; if (!it) return;
    cur = {si, ii, k};
    if (it.type === 'verse') { const r = P.detect(it.text || it.title, 'typed', true).refs; if (r.length) showRef(r[r.length - 1], 'typed'); else status('Could not read the reference “' + (it.text || it.title) + '”.'); }
    else if (it.type === 'ann') { const l = lines(it.text); S.ann = {title:it.title, when:l[0] || '', where:l[1] || '', details:l.slice(2)}; S.annShow = true; S.slideShow = false; S.show = false; }
    else if (it.type === 'image') { const f = asFile(await idb.get(it.imgId), it.imgId); S.slide = {title:'', lines:[], img:f}; S.slideShow = true; S.show = false; S.annShow = false; if (!f) status('That picture is not saved on this computer. Edit the slide and choose it again.'); }
    else { S.slide = slidesOf(it)[k]; S.slideShow = true; S.show = false; S.annShow = false; }
    const f = flat(), n = f[posOf(cur) + 1];
    S.next = n ? (n.it.title || TYPES[n.it.type]) + (n.sl.lines[0] ? ' · ' + n.sl.lines[0] : '') : '';
    followArm(); changed(); drawPlan();
  }
  function planStep(d) {
    const f = flat(); if (!f.length) return;
    let p = posOf(cur); p = p < 0 ? (d > 0 ? 0 : f.length - 1) : p + d;
    if (p < 0 || p >= f.length) return;
    showPlan(f[p].si, f[p].ii, f[p].k);
  }
  function drawPlan() {
    $('plan').innerHTML = plan.sections.map((s, si) => `<div class="sec"><div><span>${escH(s.name)}</span><small>${s.items.length || ''}</small></div>` +
      s.items.map((it, ii) => {
        const on = cur && cur.si === si && cur.ii === ii && (S.slideShow || S.show || S.annShow);
        const subs = on && (it.type === 'song' || it.type === 'notes') ? `<div class="subs">${slidesOf(it).map((sl, k) => `<button data-go="${si},${ii},${k}" class="${cur.k === k ? 'cur' : ''}">${k + 1}. ${escH(sl.lines[0] || '')}</button>`).join('')}</div>` : '';
        return `<div class="item ${on ? 'cur' : ''}"><button data-go="${si},${ii},0"><span>${escH(it.title || 'Untitled')}</span><small>${TYPES[it.type]}</small></button><button class="mini" data-edit="${si},${ii}" aria-label="Edit">✎</button></div>${subs}`;
      }).join('') + '</div>').join('');
  }
  $('plan').onclick = e => {
    const g = e.target.closest('[data-go]'); if (g) { const [si, ii, k] = g.dataset.go.split(',').map(Number); showPlan(si, ii, k); return; }
    const ed = e.target.closest('[data-edit]'); if (ed) { const [si, ii] = ed.dataset.edit.split(',').map(Number); openEditor(si, ii); }
  };
  $('pl-next').onclick = () => planStep(1); $('pl-prev').onclick = () => planStep(-1);
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,select,textarea,button')) return;
    if (e.key === 'PageDown' || e.key === ' ') { planStep(1); e.preventDefault(); }
    else if (e.key === 'PageUp') { planStep(-1); e.preventDefault(); }
    else if (e.key === 'b' || e.key === 'B') $('tb-black').click();
  });
  // editor
  let editing = null;
  $('ed-sec').innerHTML = SECTIONS.map(s => `<option>${s}</option>`).join('');
  const edType = () => { $('ed-imgwrap').hidden = $('ed-type').value !== 'image'; $('ed-text').hidden = $('ed-type').value === 'image'; };
  $('ed-type').onchange = () => { edType(); if ($('ed-type').value === 'verse' && !$('ed-text').value && S.verse) { $('ed-text').value = S.verse.ref; $('ed-title').value = S.verse.ref; } };
  function openEditor(si, ii) {
    editing = si == null ? null : {si, ii};
    const it = editing ? plan.sections[si].items[ii] : {type:'text', title:'', text:''};
    $('ed-type').value = it.type; $('ed-title').value = it.title || ''; $('ed-text').value = it.text || '';
    $('ed-sec').value = editing ? plan.sections[si].name : (cur ? plan.sections[cur.si].name : 'Opening');
    $('ed-del').hidden = !editing; $('ed-img').value = ''; edType();
    $('editor').hidden = false; $('ed-title').focus();
  }
  $('pl-add').onclick = () => openEditor();
  $('ed-cancel').onclick = () => { $('editor').hidden = true; };
  $('ed-del').onclick = () => { if (!editing) return; plan.sections[editing.si].items.splice(editing.ii, 1); cur = null; savePlan(); $('editor').hidden = true; drawPlan(); };
  $('editor').onsubmit = async e => {
    e.preventDefault();
    const old = editing ? plan.sections[editing.si].items[editing.ii] : null;
    const it = {id:old ? old.id : 'i' + Date.now(), type:$('ed-type').value, title:$('ed-title').value.trim(), text:$('ed-text').value, imgId:old && old.imgId};
    const f = $('ed-img').files[0];
    if (it.type === 'image' && f) { it.imgId = 'img' + Date.now(); await idb.put(it.imgId, f); if (!it.title) it.title = f.name.replace(/\.[^.]+$/, ''); }
    if (it.type === 'image' && !it.imgId) { status('Choose a picture for this slide.'); return; }
    if (!it.title) it.title = lines(it.text)[0] || TYPES[it.type];
    const sec = plan.sections.find(s => s.name === $('ed-sec').value) || plan.sections[0];
    if (old && plan.sections[editing.si] === sec) sec.items[editing.ii] = it;
    else { if (old) plan.sections[editing.si].items.splice(editing.ii, 1); sec.items.push(it); }
    savePlan(); $('editor').hidden = true; drawPlan(); status('Saved “' + it.title + '” to the service plan.');
  };
  drawPlan();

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
  const fbtn = () => { $('tb-follow').classList.toggle('on', following); };
  $('tb-follow').onclick = () => { following = !following; store.set('following', following); fbtn(); status(following ? 'Following on: songs and notes move on as they are sung or preached.' : 'Following off.'); };
  fbtn();

  // quick controls
  const tog = (id, on) => $(id).classList.toggle('live', !!on);
  $('tb-black').onclick = () => { S.black = !S.black; tog('tb-black', S.black); changed(); };
  $('tb-logo').onclick = () => { if (!S.logo) { status('Choose your church logo first (Settings, “Choose logo picture”), then press Logo again.'); const t = document.querySelector('[data-tab="settings"]'); if (t) t.click(); const f = $('logofile'); if (f) f.closest('label').scrollIntoView({block:'center'}); return; } S.logoShow = !S.logoShow; tog('tb-logo', S.logoShow); changed(); };
  $('tb-freeze').onclick = () => { frozen = !frozen; tog('tb-freeze', frozen); status(frozen ? 'Frozen: the screens hold what they show while you prepare. Press Freeze again to send your changes.' : 'Unfrozen.'); if (!frozen) send(true); };
  $('tb-ticktext').value = store.get('ticker', '');
  $('tb-ticker').onclick = () => { S.ticker = $('tb-ticktext').value.trim(); store.set('ticker', S.ticker); S.tickerOn = !S.tickerOn && !!S.ticker; tog('tb-ticker', S.tickerOn); changed(); };
  $('tb-ticktext').oninput = () => { if (S.tickerOn) { S.ticker = $('tb-ticktext').value.trim(); changed(); } };
  $('tb-alert').onclick = () => { if (S.alert) S.alert = ''; else S.alert = $('tb-alerttext').value.trim(); if (!S.alert && !$('tb-alerttext').value.trim()) status('Type the alert first.'); tog('tb-alert', S.alert); $('tb-alert').textContent = S.alert ? 'Clear alert' : 'Alert'; send(true); render(); };
  $('logofile').onchange = e => { const f = e.target.files[0]; if (!f) return; S.logo = f; idb.put('logo', f); status('Logo saved. Press Logo to show it.'); changed(); };
  idb.get('logo').then(b => { if (b) { S.logo = asFile(b, 'logo'); changed(); } });
  // bring back the videos and audio added last time
  Promise.all(store.get('media', []).map(async x => { const b = await idb.get('m:' + x.id); if (!b) return null; const f = b instanceof File ? b : new File([b], x.name, {type:x.type || b.type}); f._id = x.id; return f; }))
    .then(fs => { const ok = fs.filter(Boolean); if (ok.length) { playlist.unshift(...ok); drawPlaylist(); } saveMedia(); });

  // ================= sermon topic and points =================
  // Works without AI: listens for "my topic today is …", "my first point is …", "secondly …", "point number three …".
  let PT = store.get('points', {topic:'', items:[]}); let ptWait = null;
  const savePT = () => store.set('points', PT);
  const ORD = {first:1, firstly:1, one:1, second:2, secondly:2, two:2, third:3, thirdly:3, three:3, fourth:4, fourthly:4, four:4, fifth:5, fifthly:5, five:5, sixth:6, sixthly:6, six:6, seventh:7, seven:7, eighth:8, eight:8, ninth:9, nine:9, tenth:10, ten:10};
  const ORDW = Object.keys(ORD).join('|');
  const tidy = t => { let w = t.replace(/[^\w' -]/g, ' ').trim().split(/\s+/).filter(Boolean);
    while (w.length && /^(is|that|was|will|be|this|morning|today|we|and|so|um|uh|of|the)$/i.test(w[0]) && w.length > 1 && /^(is|that|was|will|be|um|uh)$/i.test(w[0])) w.shift();
    w = w.slice(0, 14); while (w.length && /^(and|so|the|a|of|to|um|uh|that)$/i.test(w[w.length - 1])) w.pop();
    const s = w.join(' '); return s ? s[0].toUpperCase() + s.slice(1) : ''; };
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
    const s = t.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
    if (ptWait) { const w = ptWait; ptWait = null; const txt = tidy(t);
      if (txt) { if (w.kind === 'topic') { PT.topic = txt; savePT(); drawPoints(); status('Sermon topic: ' + txt); } else setPoint(w.n, txt); return true; } }
    if (/\b(in summary|to sum up|to summari[sz]e|let me recap|let's recap|let us recap|to recap|in conclusion|so the points are|all the points)\b/.test(s) && PT.items.length) { allSlide(); return true; }
    let m = s.match(/\b(?:my|the|our|today's|todays)\s+(?:topic|theme|title|message|sermon)(?:\s+(?:for\s+)?(?:today|this morning|this afternoon|this evening|tonight))?\s+(?:is|will be)\s+(?:titled\s+|called\s+|on\s+)?(.*)$/)
      || s.match(/\b(?:i am|i'm|we are|we're)\s+(?:preaching|speaking|teaching)\s+(?:on|about)\s+(.*)$/);
    if (m) { const txt = tidy(m[1]); if (txt) { PT.topic = txt; savePT(); drawPoints(); status('Sermon topic: ' + txt); } else ptWait = {kind:'topic'}; return true; }
    let n = 0, rest = '';
    if ((m = s.match(new RegExp('\\b(?:my|the|our)\\s+(' + ORDW + '|next|last|final)\\s+point\\b(?:\\s+(?:is|will be|for (?:today|you) is|this morning is))?\\s*(.*)$')))) { n = ORD[m[1]] || PT.items.length + 1; rest = m[2]; }
    else if ((m = s.match(new RegExp('\\bpoint\\s+(?:number\\s+)?(' + ORDW + '|\\d+)\\b(?:\\s+is)?\\s*(.*)$')))) { n = ORD[m[1]] || +m[1]; rest = m[2]; }
    else if ((m = s.match(/^(?:and |so |now )?(firstly|secondly|thirdly|fourthly|fifthly|sixthly)\b\s*(.*)$/))) { n = ORD[m[1]]; rest = m[2]; }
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
  const sha = async t => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
  function obsConnect() {
    if (OBS.ready) return OBS.ready;
    OBS.ready = new Promise((ok, no) => {
      let ws; try { ws = new WebSocket(store.get('obsurl', 'ws://localhost:4455')); } catch (e) { no(new Error('bad address')); return; }
      OBS.ws = ws; const t = setTimeout(() => { no(new Error('OBS did not answer')); obsClose(); }, 5000);
      ws.onerror = () => { clearTimeout(t); no(new Error('could not reach OBS')); obsClose(); };
      ws.onclose = e => { clearTimeout(t); if (e.code === 4009) no(new Error('wrong OBS password')); else no(new Error('OBS closed the connection')); OBS.ws = null; OBS.ready = null; };
      ws.onmessage = async e => {
        const m = JSON.parse(e.data);
        if (m.op === 0) { const d = {rpcVersion:1}; const a = m.d.authentication; if (a) d.authentication = await sha(await sha($('obspass').value + a.salt) + a.challenge); ws.send(JSON.stringify({op:1, d})); }
        else if (m.op === 2) { clearTimeout(t); ok(ws); }
        else if (m.op === 7 && OBS.wait[m.d.requestId]) { OBS.wait[m.d.requestId](m.d); delete OBS.wait[m.d.requestId]; }
      };
    });
    OBS.ready.catch(() => {});
    return OBS.ready;
  }
  async function obsCall(type) { const ws = await obsConnect(); const id = 'r' + (++OBS.n);
    return new Promise((ok, no) => { OBS.wait[id] = d => d.requestStatus && d.requestStatus.result ? ok(d.responseData || {}) : no(new Error((d.requestStatus && d.requestStatus.comment) || 'OBS said no')); ws.send(JSON.stringify({op:6, d:{requestType:type, requestId:id}})); setTimeout(() => no(new Error('OBS did not answer')), 6000); }); }
  $('obstest').onclick = async () => { status('Connecting to OBS…'); try { const r = await obsCall('GetStreamStatus'); status('Connected to OBS. The stream is ' + (r.outputActive ? 'ON.' : 'off.')); } catch (e) { status('Could not connect to OBS: ' + e.message + '. Is OBS open with the WebSocket server turned on?'); } };
  let live = false, liveAt = 0, liveTimer = null;
  const fmtT = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  function drawLive() { $('livepill').classList.toggle('on', live); $('livetxt').textContent = live ? 'LIVE ' + fmtT(Math.floor((Date.now() - liveAt) / 1000)) : 'GO LIVE'; }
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

  // ---------- look of the screens (Settings) ----------
  const lookStage = new Stage($('lookpv'), 'presentation', {preview:true});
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
  $('lk-reset').onclick = () => { S.look = {}; store.set('look', S.look); drawLook(); changed(); status('Back to the original look.'); };
  $('lk-sample').onclick = () => { const r = P.detect('John 3:16', 'typed', true).refs[0]; if (r) showRef(r, 'typed'); };
  drawLook(); lookStage.render();
  // sermon timer
  S.timer = {end:0, left:(+$('tb-min').value || 30) * 60, running:false};
  $('tb-min').onchange = () => { if (!S.timer.running) { S.timer = {end:0, left:(+$('tb-min').value || 30) * 60, running:false}; changed(); } };
  $('tb-timer').onclick = () => {
    if (S.timer.running) S.timer = {end:0, left:timerLeft(), running:false};
    else { const left = S.timer.left > 0 ? S.timer.left : (+$('tb-min').value || 30) * 60; S.timer = {end:Date.now() + left * 1000, left, running:true}; }
    $('tb-timer').textContent = S.timer.running ? 'Pause timer' : 'Start timer'; tog('tb-timer', S.timer.running); changed();
  };
  setInterval(() => { const l = timerLeft(); $('tmrshow').textContent = fmt(l); $('tmrshow').style.color = l < 0 ? 'var(--live)' : ''; }, 500);

  // captions translated by AI
  $('caplang').value = store.get('caplang', '');
  $('caplang').onchange = () => { store.set('caplang', $('caplang').value); S.captionTr = ''; changed(); };
  let trBusy = false, trNext = null;
  async function translateCaption(text) {
    const lang = $('caplang').value; if (!lang || !S.caps) return;
    if (trBusy) { trNext = text; return; }
    const c = await getClient(); if (!c) { status('Add a Claude API key under “AI and settings” to translate captions.'); return; }
    trBusy = true;
    try {
      const res = await c.beta.messages.create({model:'claude-opus-5-5', max_tokens:2000, betas:['server-side-fallback-2026-07-01'], fallbacks:'default', output_config:{effort:'low'},
        system:'You translate live church service captions from speech recognition into ' + lang + '. Fix obvious recognition mistakes. Reply with the translation only, no notes.',
        messages:[{role:'user', content:text}]});
      if (res.stop_reason !== 'refusal') { S.captionTr = res.content.filter(b => b.type === 'text').map(b => b.text).join('').trim(); changed(); }
    } catch (e) { status('Caption translation failed: ' + (e.message || e)); }
    finally { trBusy = false; if (trNext) { const t = trNext; trNext = null; translateCaption(t); } }
  }
  window.__cpHooks = {follow, translateCaption};

  // start with a verse ready (hidden)
  S.verse = makeVerse({b:NAMES.indexOf('Psalms'), ch:1, v1:6, v2:null, key:'18.1.6'});
  changed();
}

// keep the app working without internet once it has been opened (website only)
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.claude) navigator.serviceWorker.register('sw.js').catch(() => {});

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
