import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, setDoc, getDoc, deleteDoc, collection, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { analyzeSignal, outcomeMessage, frameFeatures, encodeWav } from './dsp.js';

const FB_CONFIG = { apiKey: "AIzaSyCcxdepVlT3fxxuSiFV55aaP_aFgAdNcCA", authDomain: "clear-s-studio.firebaseapp.com", projectId: "clear-s-studio", storageBucket: "clear-s-studio.firebasestorage.app", messagingSenderId: "1083621739241", appId: "1:1083621739241:web:0318c0f0a4b3fd8b7cfe78" };
const PARENT_HASH = 'db6623a5289b30f0fc9bd80addfb8275bd2262d4270fc362e93e559bb4288f73';
const PAYTON_HASH = '56e015d5d893b58379033269664585eff02a25e92a8ddd0c33a3c28682a01760';

/* ---------- Teaching materials available today ---------- */
const MODEL = { heldS: 'media/model-held-s.m4a', see: 'media/model-see.m4a', seat: 'media/model-seat.m4a', racing: 'media/model-racing.m4a', bus: 'media/model-bus.m4a', school: 'media/model-school.m4a', story: 'media/model-story.m4a', snow: 'media/model-snow.m4a', sports: 'media/model-sports.m4a', sioux: 'media/model-sioux.m4a', siouxCity: 'media/model-sioux-city.m4a', toyLine: 'media/model-toy-line.m4a' };
const MODEL_LABEL = 'Model recording. Not yet reviewed by a speech-language pathologist.';
const ILLUS = { s: 'media/demo-s.mp4', sCap: 'media/demo-s.vtt', oo: 'media/demo-sioux.mp4', ooCap: 'media/demo-sioux.vtt' };
const ILLUS_LABEL = 'AI-generated mouth-position illustration (Higgsfield). Silent, and not a recording of the words above. Not yet reviewed by a speech-language pathologist.';
const DEMO_NEEDED = [
  'A speech-language pathologist demonstration (original or licensed footage, recorded or reviewed by the SLP): a held S, "see", "Sioux" and "Sioux City", with a clear front view and captions.',
  'Each item at natural reporting pace and at a slower pace.',
  'A matched tongue cutaway for the same items, where available.',
  'A clinician check of the model recordings (held S, "see", "seat", "racing", "bus", "school", "story", "snow", "sports", "Sioux", "Sioux City" and the toy-drive line), and a slower human example of each. The Speed button slows playback but is not a separate slow recording.'
];
// S vs TH pairs recorded by the same speaker. Order is shuffled each time.
const LISTEN = [
  { id: 'sick-thick', s: 'media/pair-sick.m4a', th: 'media/pair-thick.m4a', sWord: 'sick', thWord: 'thick' },
  { id: 'sink-think', s: 'media/pair-sink.m4a', th: 'media/pair-think.m4a', sWord: 'sink', thWord: 'think' },
  { id: 'mass-math', s: 'media/pair-mass.m4a', th: 'media/pair-math.m4a', sWord: 'mass', thWord: 'math' }
];
const LISTEN_LABEL = 'Recorded examples. Not yet reviewed by a speech-language pathologist.';
const LISTEN_NEEDED = 'More S vs. TH pairs from the same speaker (for example sing/thing, sum/thumb, pass/path), and a speech-language pathologist review of every pair.';
const CUES = ['Tip of the tongue just behind the top front teeth.', 'Teeth close together, with a tiny gap.', 'Keep the air thin and steady down the middle.', 'Before OO, your lips round early. That is expected.', 'Stretch the S a little longer than feels normal.'];
// Exact spoken prompts, shared by the baseline, lesson and cards so recordings can be compared like for like.
const PROMPT = { 'sioux-city': 'Sioux City', 'sioux': 'Sioux', 'anchor-police': 'Police set up a stop near a crosswalk.', 'toy-line': 'Here in Sioux City, students are collecting toys.' };
const LEGACY_PROMPT = { 'base:sioux': 'sioux-city', 'lesson:try': 'sioux-city', 'lesson:build1': 'sioux-city', 'lesson:build0': 'sioux', 'base:anchor': 'anchor-police', 'lesson:build2': 'toy-line' };
const BUILD = [{ text: 'Sioux', expected: 1, promptId: 'sioux', model: MODEL.sioux, hear: 'Hear Sioux' }, { text: 'Sioux City', expected: 2, promptId: 'sioux-city', model: MODEL.siouxCity, hear: 'Hear Sioux City' }, { text: PROMPT['toy-line'], expected: null, promptId: 'toy-line', model: MODEL.toyLine, hear: 'Hear the toy-drive line' }];
const PROMPTS = ['What did you see at the toy drive?', 'Tell me what is happening downtown in Sioux City today.', 'Describe the weather you saw on your way to work.', 'What story are you most excited to cover this week, and why?', 'Tell me about a person you interviewed recently.', 'Set up a story about a local school for your viewers.'];
const CARDS = [
  { id: 'l1', n: 'Long S', d: 'Hold it', group: 'words', items: ['ssssss', 'ssssss', 'ssssss', 'ssssss', 'ssssss'], expected: 5, minDur: .3, hint: 'Hold each S for about 2 seconds.' },
  { id: 'l2', n: 'Syllables', d: 'S + vowel', group: 'words', items: ['sa', 'see', 'so', 'sue', 'sigh'], expected: 5 },
  { id: 'l3', n: 'S first', d: 'Words', group: 'words', items: ['sun', 'sit', 'sea', 'soap', 'sock', 'sell', 'sand', 'sign'], expected: 8 },
  { id: 'l4', n: 'S last', d: 'Words', group: 'words', items: ['bus', 'yes', 'kiss', 'ice', 'race', 'nice', 'moss', 'mess'], expected: 8 },
  { id: 'l5', n: 'S middle', d: 'Words', group: 'words', items: ['lesson', 'messy', 'racing', 'kissing', 'bossy', 'icy', 'tossing', 'dancing'], expected: 8 },
  { id: 'l6', n: 'S blends', d: 'Words', group: 'words', items: ['stop', 'sky', 'snow', 'slow', 'smile', 'spot', 'swim', 'stay'], expected: 8 },
  { id: 'l7', n: 'Phrases', d: 'Two S each', group: 'lines', items: ['sit on a seat', 'a nice sunny day', 'slow and steady', 'sing a song', 'a messy desk'], expected: 10 },
  { id: 'l8', n: 'Anchor lines', d: 'Sentences', group: 'lines', items: ['A school bus got stuck in snow.', 'Police set up a stop near a crosswalk.', 'Sunny sky across a coastal town.', 'Sioux City set a record low.'], expected: 15 },
  { id: 'anchor1', n: 'Police line', d: 'Same as first take', group: 'lines', items: [PROMPT['anchor-police']], expected: 4, promptId: 'anchor-police' },
  { id: 'l9', n: 'S before OO', d: 'Sioux words', group: 'sioux', items: ['sue', 'soon', 'soup', 'suit', 'swoop', 'Sioux', 'Sioux City'], expected: 8, hint: 'Your lips round early before OO. That is expected.' }
];
const SHORTER = { l8: { text: 'a school bus', expected: 2 }, l7: { text: 'sing', expected: 1 }, anchor1: { text: 'a stop', expected: 1 }, sioux: { text: 'Sioux', expected: 1, promptId: 'sioux' } };
const NEWLINES = ['Students across the city are signing up for the science fair.', 'Six inches of snow fell south of the city.', 'Officials say the bridge is safe to cross.', 'This season, sales are slowing at local stores.', 'The superintendent spoke to parents on Sunday.', 'Sioux City crews are salting the streets.'];
const BASE = [
  { id: 'start', text: 'sun, sock, sit', expected: 3, label: 'S at the start', rec: { type: 'card', id: 'l3' } },
  { id: 'middle', text: 'lesson, messy', expected: 2, label: 'S in the middle', rec: { type: 'card', id: 'l5' } },
  { id: 'end', text: 'bus, nice, yes', expected: 3, label: 'S at the end', rec: { type: 'card', id: 'l4' } },
  { id: 'blend', text: 'stop, sky', expected: 2, label: 'S blends', rec: { type: 'card', id: 'l6' } },
  { id: 'sioux', text: 'Sioux City', expected: 2, label: '"Sioux City"', promptId: 'sioux-city', rec: { type: 'lesson', step: 2, promptId: 'sioux-city' } },
  { id: 'anchor', text: PROMPT['anchor-police'], expected: 4, label: 'the anchor line', promptId: 'anchor-police', rec: { type: 'card', id: 'anchor1' } },
  { id: 'free', text: 'Tell me, in two or three sentences, what you did this weekend.', expected: null, label: 'speaking in your own words', unscripted: true, rec: { type: 'lesson', step: 4 } }
];
const GROUPS = { sioux: '"Sioux" words (rehearsed)', lines: 'Rehearsed lines', words: 'Rehearsed words', first: 'First takes', clip: 'Newsroom clips' };
const SELF = { wanted: 'Sounded how I wanted', again: 'Want to try again', unsure: 'Unsure' };
const ACCESS_NOTE = 'Kept takes are available to you and Mom. "Point out to Mom" flags one you want her to hear. You can discard a take.';
const TEST_NOTE = 'Test mode: your takes go to a separate test area, are not kept, and never appear in Payton\'s history.';

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dayOf = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const today = () => dayOf(Date.now());
const fmtT = s => { const m = Math.floor(s / 60); return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0'); };
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const sha = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map(b => b.toString(16).padStart(2, '0')).join('');
const h = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.innerHTML = html; return e; };
const promptOf = t => t.promptId || LEGACY_PROMPT[t.key] || null;
const playable = t => t.outcome && t.outcome !== 'unable';
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 7000); }

/* ---------- State ---------- */
const fbApp = initializeApp(FB_CONFIG), auth = getAuth(fbApp), fs = getFirestore(fbApp);
let role = null, uid = null, takes = [], paytonTakes = [], legacy = [], custom = [], listening = [], prefs = { line: 5500 };
let unsubs = [], viewAs = false;
const COL = () => role === 'parent' ? 'parentTest' : 'practice';
const mine = () => role === 'parent' && !viewAs ? takes : paytonTakes;

/* ---------- One player at a time; stop everything before recording ---------- */
const MEDIA = new Set();
function track(m) {
  MEDIA.add(m);
  m.addEventListener('play', () => MEDIA.forEach(o => { if (o !== m && !o.paused) o.pause(); }));
  return m;
}
function stopAllMedia() {
  MEDIA.forEach(m => { try { m.pause(); m.loop = false; if (m.readyState) m.currentTime = 0; } catch (e) { } });
  document.querySelectorAll('[data-loop]').forEach(b => b.setAttribute('aria-pressed', 'false'));
  document.querySelectorAll('[data-playbtn]').forEach(b => b.textContent = 'Play');
}
let activeRec = null; // the take currently recording, if any
function releaseAll(why) {
  if (activeRec) { activeRec.abort(); activeRec = null; toast(`Recording stopped because you ${why}. That unfinished take was not kept.`); }
  if (L_.on) stopLive();
  stopAllMedia();
}
addEventListener('pagehide', () => releaseAll('left the app'));
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll('left the app'); });

/* Player controls: Play/Pause toggle, Stop, Speed, Loop (optional Captions). */
function controls(m, { captions = false } = {}) {
  const row = h('div', { class: 'row', style: 'margin-top:8px' }, `<button class="primary" data-playbtn data-a="p">Play</button><button data-a="x">Stop</button><button data-a="s">Speed 1x</button><button data-loop data-a="l" aria-pressed="false">Loop</button>${captions ? '<button data-a="c" aria-pressed="true">Captions on</button>' : ''}`);
  const q = x => row.querySelector(`[data-a="${x}"]`), sp = [1, .75, .5]; let i = 0;
  try { m.preservesPitch = true; m.webkitPreservesPitch = true; } catch (e) { }
  q('p').onclick = () => { if (m.paused) m.play().catch(() => { }); else m.pause(); };
  m.addEventListener('play', () => q('p').textContent = 'Pause');
  m.addEventListener('pause', () => q('p').textContent = 'Play');
  m.addEventListener('ended', () => q('p').textContent = 'Play');
  q('x').onclick = () => { m.pause(); try { m.currentTime = 0; } catch (e) { } };
  q('s').onclick = () => { i = (i + 1) % 3; m.playbackRate = sp[i]; q('s').textContent = 'Speed ' + sp[i] + 'x'; };
  q('l').onclick = () => { m.loop = !m.loop; q('l').setAttribute('aria-pressed', m.loop); };
  if (captions) q('c').onclick = () => { const t = m.textTracks[0]; if (!t) return; t.mode = t.mode === 'showing' ? 'hidden' : 'showing'; q('c').textContent = t.mode === 'showing' ? 'Captions on' : 'Captions off'; q('c').setAttribute('aria-pressed', t.mode === 'showing'); };
  return row;
}
function modelAudio(src, title) {
  const box = h('div', { class: 'box model' }, `<div class="row" style="justify-content:space-between"><b>${esc(title)}</b><span class="tag">sound</span></div>`);
  const a = track(new Audio(src)); a.preload = 'auto';
  box.append(controls(a), h('div', { class: 'muted small', style: 'margin-top:6px' }, MODEL_LABEL));
  box.audio = a; return box;
}
function illustration(host, src, captions, title) {
  const p = h('div', { class: 'player' }, `<div style="font-family:'Bodoni Moda',serif;font-size:19px;margin-bottom:8px">${esc(title)}</div>`);
  const v = track(document.createElement('video')); v.playsInline = true; v.muted = true; v.preload = 'auto'; v.src = src; v.setAttribute('aria-label', title);
  if (captions) { const t = document.createElement('track'); t.kind = 'captions'; t.srclang = 'en'; t.label = 'English'; t.src = captions; t.default = true; v.append(t); }
  p.append(v, controls(v, { captions: !!captions }), h('div', { class: 'small', style: 'margin-top:6px;color:#ffc9e0' }, esc(ILLUS_LABEL)));
  setTimeout(() => { const t = v.textTracks[0]; if (t) t.mode = 'showing'; }, 0);
  host.append(p); return v;
}

/* ---------- Recording helpers ---------- */
function pickMime(video) {
  const opts = video ? ['video/mp4', 'video/webm'] : ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
  return opts.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
}
async function decodeBlob(blob) {
  const buf = await blob.arrayBuffer(); const AC = window.AudioContext || window.webkitAudioContext; const ac = new AC();
  try {
    const ab = await new Promise((res, rej) => { const p = ac.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); });
    let x = ab.getChannelData(0);
    if (ab.numberOfChannels > 1) { const y = ab.getChannelData(1), m = new Float32Array(x.length); for (let i = 0; i < x.length; i++) m[i] = (x[i] + y[i]) / 2; x = m; }
    return { x, sr: ab.sampleRate };
  } finally { try { ac.close(); } catch (e) { } }
}
function playRange(media, t0, t1) {
  media.currentTime = Math.max(0, t0 - 0.12);
  const stop = () => { if (media.currentTime >= t1 + 0.15) { media.pause(); media.removeEventListener('timeupdate', stop); } };
  media.addEventListener('timeupdate', stop); media.play().catch(() => { });
}

/* ---------- Audio storage: chunked, idempotent by take id, cleaned up on failure ---------- */
const CH = 700000, MAX_BYTES = 6e6;
const toB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
async function keepAudio(id, blob, meta) {
  if (blob.size > MAX_BYTES) { const e = new Error('size'); e.size = true; throw e; }
  const b64 = await toB64(blob), n = Math.ceil(b64.length / CH); let written = 0;
  try {
    for (let i = 0; i < n; i++) { await setDoc(doc(fs, 'audio', id, 'c', String(i)), { d: b64.slice(i * CH, (i + 1) * CH) }); written++; }
    await setDoc(doc(fs, 'audio', id), { owner: uid, shared: false, mime: blob.type || 'audio/mp4', n, bytes: blob.size, t: Date.now(), ...meta });
  } catch (e) {
    for (let i = 0; i < written; i++) { try { await deleteDoc(doc(fs, 'audio', id, 'c', String(i))); } catch (x) { } }
    throw e;
  }
}
async function loadAudio(id) {
  const m = await getDoc(doc(fs, 'audio', id)); if (!m.exists()) throw new Error('missing');
  const { n, mime } = m.data(); let s = '';
  for (let i = 0; i < n; i++) { const c = await getDoc(doc(fs, 'audio', id, 'c', String(i))); s += c.data().d; }
  const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: mime });
}
async function dropAudio(id) {
  const m = await getDoc(doc(fs, 'audio', id)); const n = m.exists() ? m.data().n : 0;
  await deleteDoc(doc(fs, 'audio', id));
  for (let i = 0; i < n; i++) await deleteDoc(doc(fs, 'audio', id, 'c', String(i)));
}
function confirmButton(label, confirmLabel, fn) {
  const b = h('button', {}, label); let armed = false, t;
  b.onclick = async () => { if (!armed) { armed = true; b.textContent = confirmLabel; t = setTimeout(() => { armed = false; b.textContent = label; }, 5000); return; } clearTimeout(t); armed = false; b.disabled = true; await fn(b); };
  return b;
}

/* ---------- Take widget ---------- */
// task: {key, promptId, words, group, kind, label, expected, minDur, ease, unscripted}
function takeWidget(host, task, hooks = {}) {
  const box = h('div', { class: 'take' });
  box.innerHTML = `<div class="note small" data-a="access"></div>
    <div class="row">
      <button class="primary" data-a="rec">Record my take</button>
      <label class="row small"><input type="checkbox" data-a="cam"> Include camera</label>
      <span class="tag" data-a="camst">Camera off</span>
      <span class="muted small" data-a="st"></span></div>
    <video data-a="prev" muted playsinline autoplay hidden></video>
    <div data-a="res"></div>`;
  host.append(box);
  const q = s => box.querySelector(`[data-a="${s}"]`);
  q('access').textContent = role === 'payton' ? ACCESS_NOTE : TEST_NOTE;
  q('cam').onchange = () => { q('camst').textContent = q('cam').checked ? 'Camera will turn on when you record' : 'Camera off'; };
  let mr = null, stream = null, chunks = [], current = null, aborted = false;
  const stopStream = () => { stream && stream.getTracks().forEach(t => t.stop()); stream = null; q('prev').hidden = true; q('camst').textContent = q('cam').checked ? 'Camera will turn on when you record' : 'Camera off'; };
  q('rec').addEventListener('click', async () => {
    if (mr && mr.state === 'recording') { mr.stop(); return; }
    releaseAll('started a new take'); stopAllMedia(); // nothing plays into the microphone
    q('res').innerHTML = ''; aborted = false;
    try {
      const video = q('cam').checked;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: video ? { facingMode: 'user' } : false });
      window.__lastStream = stream;
      if (video) { q('prev').srcObject = stream; q('prev').hidden = false; q('camst').textContent = 'Camera on'; }
      const mime = pickMime(video); chunks = [];
      mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      mr.ondataavailable = e => e.data.size && chunks.push(e.data);
      mr.onstop = async () => {
        activeRec = null; stopStream(); q('rec').textContent = 'Record again';
        if (aborted) { q('st').textContent = 'That unfinished take was not kept.'; return; }
        q('st').textContent = 'Listening to your take...';
        await handleBlob(new Blob(chunks, { type: mr.mimeType || (video ? 'video/mp4' : 'audio/mp4') }), video);
        q('st').textContent = '';
      };
      activeRec = { abort: () => { aborted = true; try { mr.state === 'recording' && mr.stop(); } catch (e) { } stopStream(); } };
      mr.start(); q('rec').textContent = 'Stop'; q('st').innerHTML = '<span class="rec">Recording. Tap Stop when you finish.</span>';
    } catch (e) { activeRec = null; stopStream(); q('st').textContent = 'The microphone is blocked. Allow microphone access for this site in your browser settings, then try again.'; }
  });
  async function handleBlob(blob, isVideo) {
    let r;
    try { const { x, sr } = await decodeBlob(blob); r = analyzeSignal(x, sr, { expected: task.expected ?? null, minDur: task.minDur || 0.05 }); }
    catch (e) { r = { outcome: 'unable', reason: 'decode', found: 0, candidates: [], env: [] }; }
    current = { id: String(Date.now()), blob, isVideo, r };
    render();
    if (r.outcome !== 'unable') await persist();
    else setSave('none-unable');
    hooks.onTake && hooks.onTake(r);
  }
  const summary = () => {
    const c = current, r = c.r;
    return { t: +c.id, day: dayOf(+c.id), uid, key: task.key, promptId: task.promptId || null, words: task.words || null, group: task.group, kind: task.kind, label: task.label, method: 'v3', outcome: 'playable', expected: task.expected ?? null, found: r.found, measured: r.found > 0, sharp: r.sharp ?? null, rel: r.rel ?? null, quiet: !!r.quiet, self: c.self || null, ease: c.ease || null, bookmark: !!c.bookmark, audioId: c.audioId || null, shared: !!c.shared };
  };
  async function writeSummary() { await setDoc(doc(fs, COL(), current.id), summary(), { merge: true }); current.summarySaved = true; }
  const meta = () => ({ label: task.label, key: task.key, promptId: task.promptId || null, group: task.group });
  async function upload() {
    setSave('uploading');
    try { await keepAudio(current.id, current.blob, meta()); current.audioId = current.id; await writeSummary(); setSave('saved'); }
    catch (e) { setSave(e && e.size ? 'too-big' : 'summary-only'); }
    renderTools();
  }
  async function persist() {
    try { await writeSummary(); } catch (e) { setSave('none'); return; }
    if (role !== 'payton') { setSave('test'); return; }
    await upload();
  }
  async function patch(p) { Object.assign(current, p); if (!current.summarySaved) return; try { await setDoc(doc(fs, COL(), current.id), summary(), { merge: true }); } catch (e) { setSave('none'); } }
  function setSave(state) {
    const el = q('res').querySelector('[data-a="save"]'); if (!el) return;
    const msg = { 'none-unable': 'Nothing saved. This take is not counted.', none: 'Nothing saved. Check your connection and try again.', test: 'Test summary saved to your test area. Audio is not kept in test mode.', uploading: 'Saving your recording...', saved: 'Recording saved.', 'summary-only': "Summary saved, but audio didn't upload.", 'too-big': 'Summary saved. This recording is too large to keep (over 6 MB). Try a shorter take.', discarded: 'Recording discarded. The practice summary remains.' }[state];
    el.innerHTML = `<span class="tag" data-state="${state}">${esc(msg)}</span>`;
    if (state === 'none' || state === 'summary-only') { const b = h('button', {}, 'Retry'); b.onclick = () => { b.disabled = true; state === 'none' ? persist() : upload(); }; el.append(b); }
  }
  function render() {
    const c = current, r = c.r, msg = outcomeMessage(r);
    const res = q('res');
    res.innerHTML = `<div class="outcome ${r.outcome}"><h3>${esc(msg.title)}</h3>${msg.markers ? `<div><b>${esc(msg.markers)}</b></div>` : ''}<div class="muted small">${esc(msg.body)}</div></div><div data-a="save" class="row" style="margin:6px 0"></div>`;
    const media = track(document.createElement(c.isVideo ? 'video' : 'audio')); media.playsInline = true; media.src = URL.createObjectURL(c.blob); media.preload = 'auto';
    const pt = h('div', { class: 'box' }, '<b>Play my take</b>'); pt.append(media, controls(media)); res.append(pt);
    if (r.outcome === 'unable') { const b = h('button', { class: 'primary' }, 'Try again'); b.onclick = () => q('rec').click(); res.append(b); return; }
    if (task.unscripted && !r.found) res.append(h('div', { class: 'note small' }, 'No S was measured in this answer. Your answer still counts as finished. If you want an S sample, you can try a different answer.'));
    if (r.env && r.env.length && r.dur) res.append(h('div', { class: 'strip', 'aria-hidden': 'true' }, r.env.map((v, i) => `<div class="env" style="left:${(i / r.env.length * 100).toFixed(2)}%;height:${Math.min(100, v * 100).toFixed(1)}%"></div>`).join('') + r.candidates.map(s => `<div class="sg" style="left:${(s.t0 / r.dur * 100).toFixed(2)}%;width:${Math.max(.8, (s.t1 - s.t0) / r.dur * 100).toFixed(2)}%"></div>`).join('')));
    if (r.found) {
      const chips = h('div', { class: 'chips' }); r.candidates.forEach((s, i) => { const b = h('button', {}, `Marker ${i + 1} at ${fmtT(s.t0)}`); b.onclick = () => playRange(media, s.t0, s.t1); chips.append(b); });
      res.append(h('div', { class: 'muted small' }, 'Optional: tap a marker to replay that moment.'), chips, h('div', { class: 'obs' }, `App measurement, not a pronunciation score: middle sharpness of the markers ${(r.sharp / 1000).toFixed(1)} kHz.`));
    }
    const rate = h('div', { class: 'rate' }, `<div class="muted small" style="margin-top:10px">After you listen back, how was it? <span class="src">(your judgment)</span></div><div class="row"></div>`);
    Object.entries(SELF).forEach(([k, v]) => { const b = h('button', { 'aria-pressed': 'false' }, v); b.onclick = async () => { rate.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); await patch({ self: k }); hooks.onRate && hooks.onRate(k, r); }; rate.lastChild.append(b); });
    res.append(rate);
    if (task.ease) {
      const ez = h('div', { class: 'rate' }, `<div class="muted small" style="margin-top:8px">Compared with the other items, this one felt:</div><div class="row"></div>`);
      [['easy', 'Easier'], ['same', 'About the same'], ['harder', 'Harder']].forEach(([k, v]) => { const b = h('button', { 'aria-pressed': 'false' }, v); b.onclick = async () => { ez.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); await patch({ ease: k }); hooks.onEase && hooks.onEase(k); }; ez.lastChild.append(b); });
      res.append(ez);
    }
    res.append(h('div', { class: 'row', 'data-a': 'tools', style: 'margin-top:10px' }));
    renderTools();
  }
  function renderTools() {
    const tools = q('res').querySelector('[data-a="tools"]'); if (!tools) return; tools.innerHTML = '';
    const c = current;
    const bm = h('button', { 'aria-pressed': String(!!c.bookmark) }, c.bookmark ? 'Bookmarked' : 'Bookmark this take');
    bm.onclick = async () => { await patch({ bookmark: !c.bookmark }); bm.setAttribute('aria-pressed', c.bookmark); bm.textContent = c.bookmark ? 'Bookmarked' : 'Bookmark this take'; };
    tools.append(bm);
    if (role !== 'payton' || !c.audioId) return;
    const flag = h('label', { class: 'row small' }, `<input type="checkbox" ${c.shared ? 'checked' : ''}> Point out to Mom`);
    flag.firstChild.onchange = async e => { try { await setDoc(doc(fs, 'audio', c.id), { shared: e.target.checked }, { merge: true }); await patch({ shared: e.target.checked }); } catch (err) { e.target.checked = !e.target.checked; } };
    const disc = confirmButton('Discard this recording', 'Tap again to discard for good', async () => { try { await dropAudio(c.id); await patch({ audioId: null, shared: false }); setSave('discarded'); renderTools(); } catch (e) { toast('Could not discard. Try again.'); renderTools(); } });
    tools.append(flag, disc);
  }
  return { box };
}

/* ---------- Diagrams ---------- */
const TG = { clear: 'M112,124 Q118,118 130,121 Q190,112 250,124 Q300,140 302,200 L298,268 L140,268 Q112,240 110,200 Q106,165 108,140 Q108,128 112,124 Z', forward: 'M84,170 Q90,162 104,160 Q170,136 250,132 Q300,145 302,200 L298,268 L140,268 Q112,240 108,205 Q104,182 96,176 Q88,176 84,170 Z' };
const AS = { clear: ['M290,128 Q200,112 132,116 Q114,119 107,140 L99,169 L56,169'], forward: ['M290,128 Q200,122 124,148 Q100,160 82,168 L52,168', 'M100,162 L58,150', 'M100,174 L58,188'] };
function diagrams(host) {
  host.append($('#tpl-diagrams').content.cloneNode(true));
  const seg = h('div', { class: 'row seg', role: 'group', 'aria-label': 'Diagram' }), note = h('div', { class: 'note' });
  const show = m => {
    seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
    host.querySelector('#tg').setAttribute('d', TG[m]);
    host.querySelector('#airS').innerHTML = AS[m].map(d => `<path class="air" d="${d}"/>`).join('');
    host.querySelector('#ftongue').style.display = m === 'forward' ? '' : 'none'; host.querySelector('#airF').innerHTML = '';
    note.innerHTML = m === 'clear' ? '<b>Target S.</b> Tongue tip just behind the top front teeth, teeth nearly closed, a thin stream of air down the middle. In the mirror, no tongue shows.' : '<b>Tongue too far forward.</b> The tip slips between the teeth and the S starts to sound like TH. Shown for comparison.';
  };
  [['clear', 'Target S'], ['forward', 'Tongue forward (TH-like)']].forEach(([m, l]) => { const b = h('button', { 'data-m': m, 'aria-pressed': 'false' }, l); b.onclick = () => show(m); seg.append(b); });
  host.prepend(seg); host.append(note, h('p', { class: 'muted small' }, 'Illustration for orientation. Not yet reviewed by a speech-language pathologist.'));
  show('clear');
}

/* ---------- Today: baseline and recommendation ---------- */
function baselineTakes() { return mine().filter(t => t.kind === 'baseline' && playable(t)); }
function targetTakes(rec) {
  return mine().filter(t => playable(t) && t.kind !== 'baseline' && (rec.type === 'card' ? t.key === 'card:' + rec.id : (rec.promptId ? promptOf(t) === rec.promptId : t.kind === 'lesson')));
}
function improvedSince(rec, since) {
  const rated = targetTakes(rec).filter(t => t.self && t.t > since).sort((a, b) => a.t - b.t);
  return rated.length >= 2 && rated.slice(-2).every(t => t.self === 'wanted');
}
function recommendation() {
  const bt = baselineTakes();
  const harder = BASE.filter(b => bt.some(t => t.key === 'base:' + b.id && t.ease === 'harder'))
    .filter(b => { const bTake = bt.filter(t => t.key === 'base:' + b.id).sort((x, y) => y.t - x.t)[0]; return !improvedSince(b.rec, bTake ? bTake.t : 0); });
  const recent = mine().filter(t => t.self && t.kind !== 'baseline' && playable(t)).sort((a, b) => b.t - a.t);
  const lastAgain = recent[0] && recent[0].self === 'again' ? recent[0] : null;
  if (lastAgain) {
    const c = CARDS.find(x => 'card:' + x.id === lastAgain.key);
    return { text: `Your most recent take of ${lastAgain.label} was one you wanted to try again. Pick up there.`, go: c ? { type: 'card', id: c.id } : { type: 'lesson', step: 2 } };
  }
  if (harder.length) {
    const b = harder.find(x => x.id === 'sioux') || harder[0];
    const where = b.rec.type === 'lesson' ? 'the Sioux City lesson' : `the "${CARDS.find(c => c.id === b.rec.id).n}" card`;
    return { text: `You marked ${b.label} as harder than your other first-take items, and your recent takes haven't settled it yet. Start with ${where}.`, go: b.rec };
  }
  return null;
}
function goTo(rec) { if (rec.type === 'card') { curCard = rec.id; location.hash = '#cards'; } else { lessonStep = rec.step ?? 0; location.hash = '#lesson'; } route(); }
function renderToday() {
  const v = $('#v-today'); v.innerHTML = '';
  v.append(h('h1', {}, role === 'payton' || viewAs ? 'Hi, Payton' : 'Today'));
  const done = new Set(baselineTakes().map(t => t.key));
  if (done.size < BASE.length) {
    const box = h('div', { class: 'box' });
    box.innerHTML = `<h2>Your first take</h2><p>Before you hear any model, record ${BASE.length} short items so we have a starting point. Say each one once, at your normal pace. ${done.size ? `<b>${done.size} of ${BASE.length} done.</b>` : ''}</p>`;
    const next = BASE.find(b => !done.has('base:' + b.id));
    box.append(h('div', { class: 'prompter' }, `<div class="lbl">FIRST TAKE &middot; ${esc(next.label.toUpperCase())}</div><div class="lines">${esc(next.text)}</div>${next.unscripted ? '<div class="cue">Answer in your own words. There is no script.</div>' : ''}`));
    takeWidget(box, { key: 'base:' + next.id, promptId: next.promptId, words: next.unscripted ? null : next.text, group: next.promptId === 'sioux-city' ? 'sioux' : 'first', kind: 'baseline', label: next.label, expected: next.expected, ease: true, unscripted: !!next.unscripted }, { onEase: () => setTimeout(renderToday, 400) });
    box.append(h('p', { class: 'muted small' }, 'After you listen back, answer "compared with the other items" to move on. A take the app could not evaluate does not count, so just record it again.'));
    v.append(box);
  }
  const rec = recommendation(), rb = h('div', { class: 'box' });
  if (rec) { rb.innerHTML = `<h2>Where to start</h2><p>${esc(rec.text)}</p>`; const b = h('button', { class: 'primary' }, 'Go there'); b.onclick = () => goTo(rec.go); rb.append(b); }
  else {
    rb.innerHTML = `<h2>Where to start</h2><p>${done.size < BASE.length ? 'Finish your first take and mark which items felt harder, and I will suggest a starting point.' : 'There is not enough evidence to suggest a starting point. Choose one:'}</p>`;
    const r = h('div', { class: 'row' });
    [['Sioux City lesson', { type: 'lesson' }], ['S first words', { type: 'card', id: 'l3' }], ['Police line', { type: 'card', id: 'anchor1' }]].forEach(([l, g]) => { const b = h('button', {}, l); b.onclick = () => goTo(g); r.append(b); });
    rb.append(r);
  }
  v.append(rb);
  const bms = mine().filter(t => t.bookmark).sort((a, b) => b.t - a.t).slice(0, 6);
  if (bms.length) v.append(h('div', { class: 'box' }, `<h2>Bookmarked takes</h2><div class="list">${bms.map(t => `<div><span class="grow">${esc(t.label)} <span class="muted small">${fmtDate(t.t)}</span></span>${t.audioId ? '<span class="tag">kept</span>' : '<span class="muted small">audio not kept</span>'}</div>`).join('')}</div><p class="muted small">Play kept takes from the Recordings tab.</p>`));
}

/* ---------- Sioux City lesson ---------- */
let lessonStep = 0, buildLevel = 0, cueIdx = 0;
const LSTEPS = ['Watch and listen', 'Hear the difference', 'Try it', 'Build up', 'Without a script'];
function promptForToday() { const n = Math.floor(Date.parse(today()) / 864e5); return PROMPTS[n % PROMPTS.length]; }
function renderLesson() {
  const cold = $('#cold'); cold.innerHTML = '';
  const lt = mine().filter(t => t.kind === 'lesson' && playable(t));
  if (lt.some(t => t.day < today()) && !lt.some(t => t.key === 'lesson:cold' && t.day === today())) {
    const box = h('div', { class: 'box' }, `<h2>Before you hear the model today</h2><p>Answer this new prompt first, at your usual reporting pace. Then go through the lesson.</p><div class="prompter"><div class="lbl">COLD START</div><div class="lines">${esc(promptForToday())}</div></div>`);
    takeWidget(box, { key: 'lesson:cold', group: 'first', kind: 'lesson', label: 'Cold start: ' + promptForToday(), expected: null, unscripted: true }, { onRate: () => setTimeout(renderLesson, 400) });
    cold.append(box);
  }
  const st = $('#lsteps'); st.innerHTML = ''; st.classList.add('seg');
  LSTEPS.forEach((l, i) => { const b = h('button', { role: 'tab', 'aria-selected': String(i === lessonStep), 'aria-pressed': String(i === lessonStep) }, `${i + 1}. ${l}${i === 1 && !LISTEN.length ? ' (coming soon)' : ''}`); b.onclick = () => { releaseAll('changed lesson steps'); lessonStep = i; renderLesson(); }; st.append(b); });
  const body = $('#lbody'); body.innerHTML = '';
  [stepWatch, stepListen, stepTry, stepBuild, stepFree][lessonStep](body);
}
function stepWatch(b) {
  if (!baselineTakes().length) b.append(h('div', { class: 'note' }, 'Tip: record your first take on the Today tab before hearing the model, so your starting point is your own.'));
  b.append(h('h2', {}, 'Watch and listen'), h('h3', {}, 'Hear it'), modelAudio(MODEL.heldS, 'Hear a held S'), modelAudio(MODEL.see, 'Hear See'), modelAudio(MODEL.seat, 'Hear Seat'), modelAudio(MODEL.sioux, 'Hear Sioux'), modelAudio(MODEL.siouxCity, 'Hear Sioux City'), modelAudio(MODEL.toyLine, 'Hear the toy-drive line'));
  b.append(h('h3', { style: 'margin-top:14px' }, 'See the mouth position'), h('p', { class: 'muted small' }, 'These videos are separate from the sound recordings above. They are silent illustrations of mouth shape, so the movements do not match any spoken syllables.'));
  illustration(b, ILLUS.s, ILLUS.sCap, 'Watch a plain S: lips spread');
  b.append(h('div', { style: 'height:12px' }));
  illustration(b, ILLUS.oo, ILLUS.ooCap, 'Watch lip rounding before OO');
  b.append(h('div', { class: 'await' }, `<b>Still missing from this lesson</b><ul>${DEMO_NEEDED.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`));
  const d = h('div', { class: 'box' }); diagrams(d); b.append(d);
}
const answered = new Set();
function stepListen(b) {
  b.append(h('h2', {}, 'Hear the difference'));
  if (!LISTEN.length) {
    b.append(h('div', { class: 'await' }, `<b>Coming soon.</b> This listening exercise is waiting for reviewed audio pairs: ${esc(LISTEN_NEEDED)}`));
    const go = h('button', { class: 'primary' }, 'Continue to Try it'); go.onclick = () => { lessonStep = 2; renderLesson(); }; b.append(go); return;
  }
  b.append(h('p', {}, 'Each pair has one word with an S sound and one with a TH sound, at the start or the end of the word. Play both, pick the S word, then reveal the answer. Your first answer to each pair is saved once, separately from your speaking practice.'));
  b.append(h('p', { class: 'muted small' }, LISTEN_LABEL));
  LISTEN.forEach((it, n) => {
    const sFirst = Math.random() < .5, A = sFirst ? it.s : it.th, B = sFirst ? it.th : it.s, answer = sFirst ? 'a' : 'b';
    const done = listening.find(l => l.item === it.id);
    const box = h('div', { class: 'box' }, `<h3>Pair ${n + 1}</h3><p>Which one has the S sound?</p>`);
    [['A', A], ['B', B]].forEach(([lab, src]) => { const a = track(new Audio(src)); a.preload = 'auto'; box.append(h('div', { class: 'small', style: 'margin-top:6px' }, `<b>${lab}</b>`), controls(a)); });
    const pick = h('div', { class: 'row seg', style: 'margin-top:10px' }, '<button data-c="a" aria-pressed="false">A is S</button><button data-c="b" aria-pressed="false">B is S</button><button data-c="r" class="primary">Reveal</button>');
    const out = h('div', { class: 'muted small', style: 'margin-top:6px' }, done ? `Your saved answer for this pair: ${done.correct ? 'correct' : 'not correct'}. New tries here are for practice and are not saved again.` : '');
    let choice = null;
    pick.querySelectorAll('button').forEach(x => x.onclick = async () => {
      if (x.dataset.c !== 'r') { choice = x.dataset.c; pick.querySelectorAll('[data-c="a"],[data-c="b"]').forEach(y => y.setAttribute('aria-pressed', y === x)); return; }
      const sW = it.sWord, thW = it.thWord;
      out.textContent = `${answer.toUpperCase()} is "${sW}" (S). ${answer === 'a' ? 'B' : 'A'} is "${thW}" (TH).` + (choice ? (choice === answer ? ' You picked the S word.' : ' You picked the TH word this time.') : '');
      if (choice && role === 'payton' && !answered.has(it.id) && !listening.some(l => l.item === it.id)) { answered.add(it.id); try { await setDoc(doc(fs, 'listening', it.id), { t: Date.now(), day: today(), item: it.id, pick: choice === answer ? 's' : 'th', correct: choice === answer }); } catch (e) { } }
    });
    box.append(pick, out); b.append(box);
  });
  b.append(h('div', { class: 'await' }, `<b>Still needed:</b> ${esc(LISTEN_NEEDED)}`));
  const go = h('button', {}, 'Continue to Try it'); go.onclick = () => { releaseAll('changed lesson steps'); lessonStep = 2; renderLesson(); }; b.append(go);
}
function stepTry(b) {
  b.append(h('h2', {}, 'Try it'), h('p', { class: 'muted' }, 'Hear the model, record your take, then play your take. Go back and forth as often as you like.'));
  b.append(modelAudio(MODEL.siouxCity, 'Hear Sioux City'));
  b.append(h('div', { class: 'prompter' }, '<div class="lbl">SAY</div><div class="lines">Sioux City</div>'));
  takeWidget(b, { key: 'lesson:try', promptId: 'sioux-city', words: 'Sioux City', group: 'sioux', kind: 'lesson', label: '"Sioux City" (lesson)', expected: 2 });
}
function stepBuild(b) {
  const L = BUILD[buildLevel];
  b.append(h('h2', {}, 'Build up'));
  if (L.model) b.append(modelAudio(L.model, L.hear));
  b.append(h('div', { class: 'prompter' }, `<div class="lbl">STEP ${buildLevel + 1} OF ${BUILD.length}</div><div class="lines">${esc(L.text)}</div><div class="cue">Cue: ${esc(CUES[cueIdx % CUES.length])}</div>`));
  takeWidget(b, { key: 'lesson:build' + buildLevel, promptId: L.promptId, words: L.text, group: buildLevel === 2 ? 'lines' : 'sioux', kind: 'lesson', label: L.text, expected: L.expected });
  const nav = h('div', { class: 'row', style: 'margin-top:10px' });
  const mk = (t, f, dis) => { const x = h('button', {}, t); x.disabled = !!dis; x.onclick = () => { releaseAll('moved to a different step'); f(); }; nav.append(x); };
  mk('Try again', () => { cueIdx++; renderLesson(); });
  mk('Make it easier', () => { buildLevel = Math.max(0, buildLevel - 1); renderLesson(); }, buildLevel === 0);
  mk('Move on', () => { if (buildLevel < BUILD.length - 1) buildLevel++; else lessonStep = 4; renderLesson(); });
  b.append(nav);
}
function stepFree(b) {
  const p = 'What did you see at the toy drive?';
  b.append(h('h2', {}, 'Without a script'), h('p', {}, 'Answer in your own words at your usual reporting pace. Nothing is counted against a card here, and an answer with no S still counts as finished.'), h('div', { class: 'prompter' }, `<div class="lbl">YOUR OWN WORDS</div><div class="lines">${esc(p)}</div>`));
  takeWidget(b, { key: 'lesson:free', group: 'first', kind: 'lesson', label: 'Own words: ' + p, expected: null, unscripted: true });
}

/* ---------- Cards ---------- */
let curCard = 'l9';
function cardStatus(key) {
  const ts = mine().filter(t => t.key === key && playable(t)).sort((a, b) => a.t - b.t);
  if (!ts.length) return 'Not started';
  const rated = ts.filter(t => t.self);
  if (rated.length && rated[rated.length - 1].self === 'again') return 'Revisit';
  if (rated.length >= 2 && rated.slice(-2).every(t => t.self === 'wanted')) return 'Ready to try a new line';
  return 'Practiced';
}
function allCards() { return CARDS.concat(custom.map(c => ({ id: 'c' + c.id, n: c.text.length > 18 ? c.text.slice(0, 18) + '...' : c.text, d: 'My line', group: 'lines', items: [c.text], expected: null, promptId: 'custom:' + c.id }))); }
function freshLine() {
  const used = new Set(mine().filter(t => t.promptId && t.promptId.startsWith('new:')).map(t => t.promptId.slice(4)));
  const unused = NEWLINES.filter(l => !used.has(l));
  return unused.length ? { line: unused[0], fresh: true } : { line: NEWLINES[(Date.now() / 864e5 | 0) % NEWLINES.length], fresh: false };
}
function renderCards() {
  const pick = $('#cardpick');
  pick.innerHTML = allCards().map(c => `<button data-c="${esc(c.id)}" aria-pressed="${c.id === curCard}">${esc(c.n)}<small>${esc(cardStatus('card:' + c.id))}</small></button>`).join('');
  pick.querySelectorAll('button').forEach(b => b.onclick = () => { releaseAll('changed cards'); curCard = b.dataset.c; renderCards(); });
  const c = allCards().find(x => x.id === curCard) || CARDS[0];
  const body = $('#cardbody'); body.innerHTML = '';
  body.append(h('div', { class: 'prompter' }, `<div class="lbl">${esc(c.n.toUpperCase())}${c.expected ? ` &middot; ${c.expected} TARGET S SOUNDS` : ''}</div><div class="lines">${c.items.map(i => `<span>${esc(i)}</span>`).join('')}</div>${c.hint ? `<div class="cue">${esc(c.hint)}</div>` : ''}`));
  const CARD_MODELS = { l1: [[MODEL.heldS, 'Hear a held S']], l2: [[MODEL.see, 'Hear See']], l4: [[MODEL.bus, 'Hear Bus']], l5: [[MODEL.racing, 'Hear Racing']], l6: [[MODEL.snow, 'Hear Snow'], [MODEL.school, 'Hear School'], [MODEL.story, 'Hear Story'], [MODEL.sports, 'Hear Sports']], l7: [[MODEL.seat, 'Hear Seat']], l9: [[MODEL.sioux, 'Hear Sioux'], [MODEL.siouxCity, 'Hear Sioux City']] };
  (CARD_MODELS[c.id] || []).forEach(([src, t]) => body.append(modelAudio(src, t)));
  body.append(h('p', { class: 'muted small' }, 'Practice this card: read the words shown, one at a time, with a short pause between them.'));
  const follow = h('div');
  takeWidget(body, { key: 'card:' + c.id, promptId: c.promptId || null, words: c.items.length === 1 ? c.items[0] : null, group: c.group, kind: 'card', label: c.n, expected: c.expected, minDur: c.minDur }, {
    onRate: k => {
      follow.innerHTML = '';
      if (k === 'again' && (c.group === 'lines' || c.group === 'sioux')) {
        const s = SHORTER[c.group === 'sioux' ? 'sioux' : c.id] || SHORTER.l8;
        const box = h('div', { class: 'box' }, `<h3>Try a shorter piece with the same sound</h3>`);
        if (s.promptId === 'sioux') box.append(modelAudio(MODEL.sioux, 'Hear Sioux'));
        box.append(h('div', { class: 'prompter' }, `<div class="lines">${esc(s.text)}</div>`)); follow.append(box);
        takeWidget(box, { key: 'short:' + c.id, promptId: s.promptId || null, words: s.text, group: c.group, kind: 'card', label: 'Shorter: ' + s.text, expected: s.expected });
      } else if (k === 'wanted') {
        const { line, fresh } = freshLine();
        const box = h('div', { class: 'box' }, `<h3>${fresh ? 'Check that it carries over' : 'A line to revisit'}</h3><p class="muted">${fresh ? 'A line you have not practiced:' : 'You have practiced every new line. Here is one again:'}</p><div class="prompter"><div class="lines">${esc(line)}</div></div>`); follow.append(box);
        takeWidget(box, { key: 'new:' + line, promptId: 'new:' + line, words: line, group: 'first', kind: 'card', label: (fresh ? 'New line: ' : 'Revisit line: ') + line, expected: null });
      }
    }
  });
  body.append(follow);
}

/* ---------- Live meter (optional; display only) ---------- */
let L_ = {}; const hist = [];
function setLine() { $('#thrv').textContent = (prefs.line / 1000).toFixed(1) + ' kHz'; $('#thr').value = prefs.line; $('#gline').style.left = ((prefs.line - 2000) / 8000 * 100) + '%'; }
async function startLive() {
  releaseAll('started the live meter'); stopAllMedia();
  try {
    const vid = $('#mir').checked;
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: vid ? { facingMode: 'user' } : false });
    window.__lastStream = st;
    const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), an = ac.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0;
    ac.createMediaStreamSource(st).connect(an);
    L_ = { st, ac, an, td: new Float32Array(2048), fd: new Float32Array(1024), sp: new Float64Array(1024), rb: [], loud: 0, sharp: 0, on: true, quietSince: performance.now() };
    if (vid) { $('#cam').srcObject = st; $('#cam').hidden = false; }
    $('#lstart').disabled = true; $('#lstop').disabled = false; $('#lstat').textContent = vid ? 'Listening. Camera on.' : 'Listening. Camera off.'; loop();
  } catch (e) { $('#lstat').textContent = 'The microphone is blocked. Allow microphone access for this site in your browser settings, then try again.'; }
}
function loop() {
  if (!L_.on) return; const { an, td, fd, sp, ac } = L_, sr = ac.sampleRate;
  an.getFloatTimeDomainData(td); an.getFloatFrequencyData(fd); for (let k = 0; k < 1024; k++) sp[k] = Math.pow(10, fd[k] / 10);
  const f = frameFeatures(td, sp, sr, sr / 2048);
  L_.rb.push(f.rms); if (L_.rb.length > 300) L_.rb.shift(); L_.loud = Math.max(L_.loud * .9995, f.rms);
  const sorted = [...L_.rb].sort((a, b) => a - b), floor = sorted[Math.floor(sorted.length * .1)] || 0, now = performance.now();
  if (f.rms > 0.003) L_.quietSince = now;
  const lab = $('#llab');
  if (now - L_.quietSince > 2500) { lab.textContent = 'No sound'; lab.style.color = 'var(--soft)'; }
  const hiss = f.rms > Math.max(floor * 3, L_.loud * .01, 0.003) && f.zhz > 2500 && f.hf > .45;
  if (hiss) { L_.sharp = L_.sharp ? L_.sharp * .6 + f.sharp * .4 : f.sharp; $('#needle').style.left = Math.max(0, Math.min(100, (L_.sharp - 2000) / 8000 * 100)) + '%'; lab.textContent = (L_.sharp / 1000).toFixed(1) + ' kHz'; lab.style.color = 'var(--ink)'; } else L_.sharp = 0;
  hist.push({ v: L_.loud ? Math.min(1, f.rms / L_.loud) : 0, s: hiss ? L_.sharp : 0 }); if (hist.length > 360) hist.shift();
  drawTrace(); requestAnimationFrame(loop);
}
function drawTrace() {
  const tr = $('#trace'), tc = tr.getContext('2d'), W = tr.clientWidth, H = tr.clientHeight, d = devicePixelRatio || 1;
  if (tr.width !== W * d) { tr.width = W * d; tr.height = H * d; }
  tc.setTransform(d, 0, 0, d, 0, 0); tc.clearRect(0, 0, W, H); const red = getComputedStyle(document.documentElement).getPropertyValue('--red'), w = W / 360;
  hist.forEach((p, i) => { const hh = Math.max(1, p.v * H); tc.fillStyle = p.s ? (p.s >= prefs.line ? red : 'rgba(224,33,138,.45)') : 'rgba(128,128,128,.4)'; tc.fillRect(i * w, H - hh, Math.max(1, w - .3), hh); });
}
function stopLive() { L_.on = false; L_.st && L_.st.getTracks().forEach(t => t.stop()); try { L_.ac.close(); } catch (e) { } $('#cam').hidden = true; $('#lstart').disabled = false; $('#lstop').disabled = true; $('#lstat').textContent = 'Stopped. Microphone and camera off.'; $('#llab').textContent = 'Ready'; $('#llab').style.color = ''; }
$('#lstart').onclick = startLive; $('#lstop').onclick = stopLive;
$('#thr').oninput = () => { prefs.line = +$('#thr').value; setLine(); };
$('#thr').onchange = async () => { if (uid) try { await setDoc(doc(fs, 'prefs', uid), { line: prefs.line }, { merge: true }); } catch (e) { } };

/* ---------- Recordings: newsroom clip review + kept takes ---------- */
let clip = null;
function renderClips() {
  const v = $('#v-clips'); v.innerHTML = '';
  v.append(h('h1', {}, 'Recordings'));
  if (role === 'payton') v.append(h('div', { class: 'note' }, `<b>How your recordings are handled.</b> Every recording is analyzed on this device. Every take the app can evaluate is kept automatically in this app's private Firebase database. ${esc(ACCESS_NOTE)} A discarded recording is deleted for good, and no one, including Mom, can play it.`));
  else v.append(h('div', { class: 'note' }, `${esc(TEST_NOTE)} Payton's kept recordings are listed below.`));
  const rev = h('div', { class: 'box' });
  rev.innerHTML = `<h2>Review my own clip</h2><p class="muted">Upload a live hit, stand-up, voiceover or rehearsal. It is never graded against a practice card, and the app does not assume how many S sounds it has.</p>
    <input type="file" accept="audio/*,video/*" aria-label="Choose a clip"><div data-a="w" class="muted small"></div><div data-a="clip"></div>`;
  v.append(rev);
  rev.querySelector('input').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const w = rev.querySelector('[data-a="w"]'); w.textContent = 'Opening your clip on this device...';
    try { const { x, sr } = await decodeBlob(f); clip = { f, x, sr, dur: x.length / sr, a: 0, b: Math.min(x.length / sr, 15) }; w.textContent = ''; renderClip(rev.querySelector('[data-a="clip"]')); }
    catch (err) { w.textContent = 'That file could not be read. Try an MP4, MOV, M4A, MP3 or WAV file.'; }
  };
  v.append(keptList());
}
function renderClip(host) {
  const c = clip; host.innerHTML = '';
  const isV = (c.f.type || '').startsWith('video');
  const media = track(document.createElement(isV ? 'video' : 'audio')); media.playsInline = true; media.src = URL.createObjectURL(c.f);
  host.append(media, controls(media));
  const env = []; const step = Math.max(1, Math.floor(c.x.length / 160)); let mx = 0;
  for (let i = 0; i < c.x.length; i += step) { let m = 0; for (let j = i; j < Math.min(c.x.length, i + step); j += 8) m = Math.max(m, Math.abs(c.x[j])); env.push(m); mx = Math.max(mx, m); }
  const strip = h('div', { class: 'strip' }); host.append(h('h3', { style: 'margin-top:12px' }, 'Select the part that is your voice'), strip);
  const ctr = h('div', {}, `<label class="small">Start <span data-a="av"></span><input type="range" data-a="a" min="0" max="${c.dur.toFixed(2)}" step="0.05"></label>
    <label class="small">End <span data-a="bv"></span><input type="range" data-a="b" min="0" max="${c.dur.toFixed(2)}" step="0.05"></label>
    <div class="row"><button data-a="play">Play selection</button><button class="primary" data-a="an">This is my voice. Find markers in this part</button></div>
    <p class="muted small">If other speakers, music or crowd noise are in the clip, select only the part where you are speaking. Only your selection is analyzed or kept.</p><div data-a="res"></div>`);
  host.append(ctr);
  const q = s => ctr.querySelector(`[data-a="${s}"]`);
  const draw = () => { strip.innerHTML = env.map((m, i) => `<div class="env" style="left:${(i / env.length * 100).toFixed(2)}%;height:${(mx ? m / mx * 100 : 0).toFixed(1)}%"></div>`).join('') + `<div class="sel" style="left:${(c.a / c.dur * 100).toFixed(2)}%;width:${((c.b - c.a) / c.dur * 100).toFixed(2)}%"></div>`; q('av').textContent = fmtT(c.a); q('bv').textContent = fmtT(c.b); };
  q('a').value = c.a; q('b').value = c.b;
  q('a').oninput = () => { c.a = Math.min(+q('a').value, c.b - .3); q('a').value = c.a; draw(); };
  q('b').oninput = () => { c.b = Math.max(+q('b').value, c.a + .3); q('b').value = c.b; draw(); };
  q('play').onclick = () => playRange(media, c.a, c.b);
  draw();
  // Manual path: always available, whatever the detector finds.
  const mk = h('div', { class: 'box' }, `<h3>Turn a word or phrase into a practice card</h3><p class="muted small">Replay your selection, then type the word or phrase you want to practice. This works even when no markers are found.</p><input type="text" maxlength="80" placeholder="For example: Sioux City Council"><div class="row" style="margin-top:8px"><button class="primary">Add to my cards</button><span class="muted small"></span></div>`);
  mk.querySelector('button').onclick = async () => { const t = mk.querySelector('input').value.trim(); const sp = mk.querySelector('span'); if (!t) { sp.textContent = 'Type a word or phrase first.'; return; } if (role !== 'payton') { sp.textContent = 'Test mode: cards are added only from Payton\'s account.'; return; } try { await setDoc(doc(fs, 'custom', String(Date.now())), { text: t, t: Date.now(), from: (c.f.name || 'clip').slice(0, 40), at: [+c.a.toFixed(2), +c.b.toFixed(2)] }); sp.textContent = 'Added. Find it at the end of the Cards list.'; } catch (e) { sp.textContent = 'That did not save. Try again.'; } };
  host.append(mk);
  q('an').onclick = async () => {
    const r = analyzeSignal(c.x, c.sr, { from: c.a, to: c.b, expected: null }); const res = q('res'); const msg = outcomeMessage(r);
    res.innerHTML = `<div class="outcome ${r.outcome}"><h3>${esc(r.outcome === 'unable' ? msg.title : 'Your selection is ready to replay.')}</h3>${msg.markers ? `<div><b>${esc(msg.markers)}</b></div>` : ''}<div class="muted small">${esc(msg.body)}</div></div>`;
    if (r.outcome === 'unable') return;
    if (r.found) { const chips = h('div', { class: 'chips' }); r.candidates.forEach((s, i) => { const b = h('button', {}, `Marker ${i + 1} at ${fmtT(s.t0)}`); b.onclick = () => playRange(media, s.t0, s.t1); chips.append(b); }); res.append(chips); }
    const id = 'clip-' + (c.f.name || 'x').replace(/[^a-z0-9]/gi, '').slice(0, 20) + '-' + Math.round(c.a * 100) + '-' + Math.round(c.b * 100) + '-' + c.f.size;
    const recd = { t: Date.now(), day: today(), uid, key: 'clip', promptId: null, group: 'clip', kind: 'clip', label: 'Clip: ' + (c.f.name || 'recording').slice(0, 40), method: 'v3', outcome: 'playable', expected: null, found: r.found, measured: r.found > 0, sharp: r.sharp, rel: r.rel, quiet: !!r.quiet, self: null, bookmark: false, audioId: null, shared: false };
    const sv = h('div', { class: 'row' }); res.append(sv);
    const status = (t, retry) => { sv.innerHTML = `<span class="tag">${esc(t)}</span>`; if (retry) { const b = h('button', {}, 'Retry'); b.onclick = save; sv.append(b); } };
    async function save() {
      try { await setDoc(doc(fs, COL(), id), recd, { merge: true }); } catch (e) { status('Nothing saved. Check your connection.', true); return; }
      if (role !== 'payton') { status('Test summary saved to your test area. Audio is not kept in test mode.'); return; }
      if (c.b - c.a > 30.5) { status('Summary saved. Selections over 30 seconds are not kept; select a shorter part to keep the audio.'); return; }
      status('Saving your selection...');
      try { await keepAudio(id, encodeWav(c.x, c.sr, c.a, c.b), { label: recd.label, key: 'clip', group: 'clip' }); await setDoc(doc(fs, 'practice', id), { audioId: id }, { merge: true }); status('Recording saved.'); }
      catch (e) { status(e && e.size ? 'Summary saved. This selection is too large to keep (over 6 MB).' : "Summary saved, but audio didn't upload.", !(e && e.size)); }
    }
    await save();
  };
}
function keptList() {
  const box = h('div', { class: 'box' }, `<h2>${role === 'parent' ? "Payton's kept recordings" : 'My kept recordings'}</h2><div class="list" data-a="l"></div>`);
  const l = box.querySelector('[data-a="l"]');
  const kept = paytonTakes.filter(t => t.audioId).sort((a, b) => b.t - a.t);
  if (!kept.length) { l.innerHTML = `<p class="muted">${role === 'parent' ? 'Payton has not kept any recordings yet.' : 'No recordings yet. Every take the app can evaluate is kept here automatically.'}</p>`; return box; }
  kept.forEach(t => {
    const row = h('div', {}, `<span class="grow">${esc(t.words ? '"' + t.words + '"' : t.label)} <span class="muted small">${fmtDate(t.t)}${t.bookmark ? ' &middot; bookmarked' : ''}${role === 'parent' && t.shared ? ' &middot; <b>Payton pointed this out to you</b>' : ''}</span></span><button data-a="p">Play</button>${role === 'payton' ? `<label class="row small"><input type="checkbox" ${t.shared ? 'checked' : ''}> Pointed out to Mom</label>` : ''}<span class="muted small" data-a="s"></span>`);
    const s = row.querySelector('[data-a="s"]');
    row.querySelector('[data-a="p"]').onclick = async () => { s.textContent = 'Loading...'; try { const b = await loadAudio(t.audioId); const a = track(document.createElement(b.type.startsWith('video') ? 'video' : 'audio')); a.playsInline = true; a.src = URL.createObjectURL(b); row.append(a, controls(a)); a.play().catch(() => { }); s.textContent = ''; } catch (e) { s.textContent = 'Could not load.'; } };
    const cb = row.querySelector('input'); if (cb) cb.onchange = async e => { try { await setDoc(doc(fs, 'audio', t.audioId), { shared: e.target.checked }, { merge: true }); await setDoc(doc(fs, 'practice', String(t.t)), { shared: e.target.checked }, { merge: true }); } catch (err) { s.textContent = 'Did not update.'; } };
    row.append(confirmButton(role === 'payton' ? 'Discard' : 'Delete', 'Tap again to delete for good', async b => { try { await dropAudio(t.audioId); await setDoc(doc(fs, 'practice', String(t.t)), { audioId: null, shared: false }, { merge: true }); s.textContent = 'Deleted.'; } catch (e) { s.textContent = 'Could not delete.'; b.disabled = false; } }));
    l.append(row);
  });
  return box;
}

/* ---------- Progress ---------- */
function spark(vals) {
  const W = 300, H = 70, lo = Math.min(...vals) - 300, hi = Math.max(...vals) + 300;
  const pts = vals.map((v, i) => [10 + i / (vals.length - 1) * (W - 20), H - 10 - (v - lo) / (hi - lo) * (H - 20)]);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="var(--red)" stroke-width="2.5"/>${pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="var(--red)"/>`).join('')}</svg>`;
}
function playBtn(t, label) {
  const w = h('div', { class: 'cmp' }); const b = h('button', {}, `Play ${label}`);
  b.onclick = async () => { try { const bl = await loadAudio(t.audioId); const a = track(new Audio(URL.createObjectURL(bl))); w.append(controls(a)); a.play().catch(() => { }); b.disabled = true; } catch (e) { b.textContent = 'Not available'; } };
  w.append(b, h('div', { class: 'small' }, `"${esc(PROMPT[promptOf(t)] || t.words || t.label)}"<br><span class="muted">${fmtDate(t.t)}${t.kind === 'baseline' ? ' &middot; first take' : ''}</span>`));
  return w;
}
function exactComparison(promptId, title, again) {
  const box = h('div', { class: 'box' }, `<h2>${esc(title)} <span class="src">(Payton's recordings, exact same words)</span></h2>`);
  const T = paytonTakes.filter(t => playable(t) && t.audioId && promptOf(t) === promptId).sort((a, b) => a.t - b.t);
  const first = T.find(t => t.kind === 'baseline') || T[0];
  const later = first ? T.filter(t => t.t > first.t).pop() : null;
  if (!first) box.append(h('p', { class: 'muted' }, `No kept recording of "${PROMPT[promptId]}" yet.`));
  else if (!later) { const r = h('div', { class: 'row' }); r.append(playBtn(first, 'first')); box.append(r, h('p', { class: 'muted' }, `Record "${PROMPT[promptId]}" again to hear your comparison.`)); if (role === 'payton') { const g = h('button', { class: 'primary' }, `Record "${PROMPT[promptId]}" again`); g.onclick = () => goTo(again); box.append(g); } }
  else { const r = h('div', { class: 'row', style: 'align-items:flex-start;gap:18px' }); r.append(playBtn(first, 'first'), playBtn(later, 'recent')); box.append(r); }
  return box;
}
function renderProgress() {
  const v = $('#v-progress'); v.innerHTML = '';
  const T = paytonTakes.filter(t => t.method === 'v2' || t.method === 'v3');
  v.append(h('h1', {}, role === 'parent' ? 'Is this getting easier for Payton?' : 'Your progress'));
  v.append(h('p', { class: 'muted' }, 'Each measure says who or what produced it, and they are kept separate on purpose. Possible-sound markers are replay points, not pronunciation scores.'));
  const days = new Set(T.filter(playable).map(t => t.day)); const cells = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); cells.push(days.has(dayOf(d))); }
  const wk = Date.now() - 7 * 864e5;
  v.append(h('div', { class: 'box' }, `<h2>Practice frequency <span class="src">(practice log)</span></h2><div class="stats"><div class="stat"><b>${cells.filter(Boolean).length}</b><span>of the last 14 days practiced</span></div><div class="stat"><b>${T.filter(t => t.t > wk && playable(t)).length}</b><span>takes this week</span></div><div class="stat"><b>${T.filter(t => t.self).length}</b><span>takes Payton rated</span></div><div class="stat"><b>${T.filter(t => t.audioId).length}</b><span>recordings kept</span></div></div><div class="days" aria-label="Last 14 days">${cells.map(c => `<i class="${c ? 'on' : ''}"></i>`).join('')}</div><div class="muted small">Last 14 days, oldest on the left.</div>`));
  v.append(exactComparison('sioux-city', '"Sioux City": first take vs. recent', { type: 'lesson', step: 2 }));
  v.append(exactComparison('anchor-police', 'Anchor line: first take vs. recent', { type: 'card', id: 'anchor1' }));
  const live = T.filter(t => playable(t) && (t.key === 'base:free' || t.key === 'lesson:cold' || t.key === 'lesson:free')).sort((a, b) => b.t - a.t).slice(0, 8);
  const lb = h('div', { class: 'box' }, `<h2>Live-hit style answers <span class="src">(Payton's own words, no script)</span></h2><p class="muted small">Each answer is different, so these are listed, not compared.</p>`);
  if (!live.length) lb.append(h('p', { class: 'muted' }, 'No unscripted answers yet.'));
  else { const l = h('div', { class: 'list' }); live.forEach(t => { const row = h('div', {}, `<span class="grow">${esc(t.label)} <span class="muted small">${fmtDate(t.t)} &middot; ${t.measured ? 'S measured' : 'no S measured'}${t.self ? ' &middot; ' + esc(SELF[t.self]) : ''}</span></span>`); if (t.audioId) row.append(playBtn(t, 'answer')); l.append(row); }); lb.append(l); }
  v.append(lb);
  v.append(h('div', { class: 'box' }, `<h2>Listening <span class="src">(listening exercises)</span></h2>${listening.length ? `<p>${listening.filter(l => l.correct).length} of ${listening.length} pairs identified correctly. Each pair counts once.</p>` : '<p class="muted">Coming soon. The listening exercise is waiting for reviewed audio pairs.</p>'}`));
  const cmp = h('div', { class: 'box' }, `<h2>Ratings and measurements by kind of task</h2><p class="muted small">"Payton's judgment" is her own rating after listening back. "App measurement" is the middle sharpness of possible-sound markers, in kHz, from takes where markers were found. It describes the sound; it is not a pronunciation score, and the meter display setting never changes it.</p>`);
  Object.entries(GROUPS).forEach(([g, name]) => {
    const ts = T.filter(t => t.group === g && playable(t)).sort((a, b) => a.t - b.t);
    const rated = ts.filter(t => t.self).slice(-6), meas = ts.filter(t => t.sharp).slice(-10);
    const sec = h('div', { style: 'padding:10px 0;border-top:1px solid var(--line)' }, `<h3>${esc(name)}</h3>`);
    if (!ts.length) { sec.append(h('p', { class: 'muted small' }, 'No takes yet.')); cmp.append(sec); return; }
    sec.append(h('div', { class: 'small' }, `<b>Payton's judgment</b> <span class="src">(last ${rated.length} rated)</span><div class="chips">${rated.length ? rated.map(t => `<span class="tag">${fmtDate(t.t)}: ${esc(SELF[t.self])}</span>`).join('') : '<span class="muted">No ratings yet.</span>'}</div>`));
    sec.append(h('div', { class: 'small' }, `<b>App measurement</b> <span class="src">(middle sharpness, kHz)</span>${meas.length >= 2 ? spark(meas.map(t => t.sharp)) : '<div class="muted">Not enough measured takes yet.</div>'}`));
    cmp.append(sec);
  });
  v.append(cmp);
  if (legacy.length) v.append(h('div', { class: 'box' }, `<h2>Earlier scoring method</h2><p class="muted small">From the first version of the app, which reported percentages the current app no longer uses. Kept for reference and left out of every comparison above.</p><table><thead><tr><th>Date</th><th>Card</th><th class="n">Earlier %</th></tr></thead><tbody>${legacy.sort((a, b) => b.t - a.t).map(l => `<tr><td>${fmtDate(l.t)}</td><td>${esc((CARDS.find(c => c.id === l.lvl) || { n: l.lvl === 'base' ? 'Baseline' : l.lvl }).n)}</td><td class="n">${Math.round((l.score || 0) * 100)}%</td></tr>`).join('')}</tbody></table>`));
  if (role === 'parent') v.append(h('p', { class: 'muted small' }, `Your own test takes: ${takes.length}. They are stored separately and never counted here.`));
}

/* ---------- Routing ---------- */
const VIEWS = { today: renderToday, lesson: renderLesson, cards: renderCards, clips: renderClips, progress: renderProgress };
let lastView = null;
function route() {
  let v = (location.hash || '').slice(1); if (!VIEWS[v]) v = role === 'parent' ? 'progress' : 'today';
  if (lastView && lastView !== v) releaseAll('switched sections');
  stopAllMedia(); MEDIA.clear(); lastView = v;
  Object.keys(VIEWS).forEach(k => $('#v-' + k).hidden = k !== v);
  document.querySelectorAll('.tabs a').forEach(a => a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  VIEWS[v]();
}
addEventListener('hashchange', route);
let refreshTimer = null;
const busy = () => activeRec || document.querySelector('.take [data-a="res"]:not(:empty)');
const refresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { const v = lastView; if (v === 'progress') renderProgress(); else if (v === 'clips' && !clip) renderClips(); else if ((v === 'cards' || v === 'today') && !busy()) VIEWS[v](); }, 300); };

/* ---------- Auth ---------- */
$('#gin').onclick = async () => { $('#gerr').textContent = ''; try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (e) { $('#gerr').textContent = 'Sign-in did not finish. Please try again.'; } };
onAuthStateChanged(auth, async u => {
  unsubs.forEach(f => f()); unsubs = [];
  if (!u) { releaseAll('signed out'); role = null; lastView = null; $('#gate').hidden = false; $('#app').hidden = true; $('#tabs').hidden = true; $('#testbar').hidden = true; $('#who').textContent = ''; return; }
  const hsh = await sha((u.email || '').toLowerCase());
  role = hsh === PAYTON_HASH ? 'payton' : hsh === PARENT_HASH ? 'parent' : null;
  if (!role) { await signOut(auth); $('#gerr').textContent = 'This app is private. That Google account does not have access.'; return; }
  uid = u.uid;
  $('#gate').hidden = true; $('#app').hidden = false; $('#tabs').hidden = false; $('#testbar').hidden = role !== 'parent';
  $('#who').innerHTML = `<span>${role === 'parent' ? 'Parent view (full access)' : 'Signed in as Payton'}</span>${role === 'parent' ? '<button id="vas" aria-pressed="false">See Payton\'s screens</button>' : ''}<button id="out">Sign out</button>`;
  $('#out').onclick = () => { releaseAll('signed out'); signOut(auth); };
  if (role === 'parent') $('#vas').onclick = () => { viewAs = !viewAs; $('#vas').setAttribute('aria-pressed', viewAs); $('#vas').textContent = viewAs ? 'Back to my test view' : "See Payton's screens"; $('#testbar').textContent = viewAs ? "You are seeing Payton's progress, cards and recommendations as she sees them. Anything you record still goes to your separate test area." : TEST_NOTE; route(); };
  try { const p = await getDoc(doc(fs, 'prefs', uid)); if (p.exists()) prefs = { ...prefs, ...p.data() }; } catch (e) { }
  setLine();
  const err = () => { $('#who').querySelector('span').textContent = 'Could not load saved data.'; };
  unsubs.push(onSnapshot(collection(fs, 'practice'), s => { paytonTakes = s.docs.map(d => d.data()); refresh(); }, err));
  unsubs.push(onSnapshot(collection(fs, 'log'), s => { legacy = s.docs.map(d => d.data()).filter(l => l && l.t); refresh(); }, () => { }));
  unsubs.push(onSnapshot(collection(fs, 'custom'), s => { custom = s.docs.map(d => ({ id: d.id, ...d.data() })); }, () => { }));
  unsubs.push(onSnapshot(collection(fs, 'listening'), s => { listening = s.docs.map(d => d.data()); }, () => { }));
  if (role === 'parent') unsubs.push(onSnapshot(collection(fs, 'parentTest'), s => { takes = s.docs.map(d => d.data()); refresh(); }, () => { }));
  route();
});
