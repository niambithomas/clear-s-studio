import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, setDoc, getDoc, updateDoc, deleteDoc, collection, onSnapshot, getDocs } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { analyzeSignal, outcomeMessage, frameFeatures, encodeWav, median } from './dsp.js';

const FB_CONFIG = { apiKey: "AIzaSyCcxdepVlT3fxxuSiFV55aaP_aFgAdNcCA", authDomain: "clear-s-studio.firebaseapp.com", projectId: "clear-s-studio", storageBucket: "clear-s-studio.firebasestorage.app", messagingSenderId: "1083621739241", appId: "1:1083621739241:web:0318c0f0a4b3fd8b7cfe78" };
const PARENT_HASH = 'db6623a5289b30f0fc9bd80addfb8275bd2262d4270fc362e93e559bb4288f73';
const PAYTON_HASH = '56e015d5d893b58379033269664585eff02a25e92a8ddd0c33a3c28682a01760';

/* ---------- Content ---------- */
// Footage and audio the lesson still needs. Set src when a reviewed asset exists.
const DEMO = { src: 'media/demo-s.mp4', captions: 'media/demo-s.vtt', sioux: 'media/demo-sioux.mp4', siouxCaptions: 'media/demo-sioux.vtt', reviewedBy: null };
const MODEL = { sioux: 'media/model-sioux.m4a', siouxCity: 'media/model-sioux-city.m4a' };
const MODEL_LABEL = 'Model recording. Not yet reviewed by a speech-language pathologist.';
function modelAudio(src, title) {
  const box = h('div', { class: 'box' }, `<div class="row" style="justify-content:space-between"><b>${esc(title)}</b><span class="tag">sound</span></div>`);
  const a = new Audio(src); a.preload = 'auto'; try { a.preservesPitch = true; a.webkitPreservesPitch = true; } catch (e) { }
  const row = h('div', { class: 'row', style: 'margin-top:8px' }, '<button class="primary" data-a="p">Play</button><button data-a="s">Speed 1x</button><button data-a="l" aria-pressed="false">Loop</button>');
  const q = x => row.querySelector(`[data-a="${x}"]`); const sp = [1, .75, .5]; let i = 0;
  q('p').onclick = () => { a.currentTime = 0; a.play().catch(() => { }); };
  q('s').onclick = () => { i = (i + 1) % 3; a.playbackRate = sp[i]; q('s').textContent = 'Speed ' + sp[i] + 'x'; };
  q('l').onclick = () => { a.loop = !a.loop; q('l').setAttribute('aria-pressed', a.loop); };
  box.append(row, h('div', { class: 'muted small', style: 'margin-top:6px' }, MODEL_LABEL));
  box.audio = a; return box;
}
const DEMO_LABEL = 'AI-generated demonstration (Higgsfield). Shows mouth position only, with no usable sound. Not yet reviewed by a speech-language pathologist.';
const DEMO_NEEDED = [
  'A recording of "see" to go with the "Sioux" and "Sioux City" recordings, and a clinician check of all three.',
  'A matching side-view tongue cutaway for the same four items, showing tongue movement the camera cannot see.',
  'Captions (WebVTT) for every item, and a line naming the speech-language pathologist who recorded or reviewed the footage.',
  'Original footage or material licensed for this use. AI-generated video should not stand in as the demonstration.'
];
const LISTEN = []; // [{id, a:url, b:url, question, answer:'a'|'b', explain}] once reviewed examples exist
const LISTEN_NEEDED = [
  'Eight to ten short paired recordings by the same speaker: a target S vs. a TH-like (tongue-forward) S, in "see", "Sioux" and "Sioux City".',
  'For each pair, which one is the target S, reviewed by a speech-language pathologist.'
];
const CUES = [
  'Tip of the tongue just behind the top front teeth.',
  'Teeth close together, with a tiny gap.',
  'Keep the air thin and steady down the middle.',
  'Before OO, your lips round early. That is expected.',
  'Stretch the S a little longer than feels normal.'
];
const BUILD = [
  { text: 'Sioux', expected: 1 },
  { text: 'Sioux City', expected: 2 },
  { text: 'Here in Sioux City, students are collecting toys.', expected: null }
];
const PROMPTS = [
  'What did you see at the toy drive?',
  'Tell me what is happening downtown in Sioux City today.',
  'Describe the weather you saw on your way to work.',
  'What story are you most excited to cover this week, and why?',
  'Tell me about a person you interviewed recently.',
  'Set up a story about a local school for your viewers.'
];
const CARDS = [
  { id: 'l1', n: 'Long S', d: 'Hold it', group: 'words', items: ['ssssss', 'ssssss', 'ssssss', 'ssssss', 'ssssss'], expected: 5, minDur: .3, hint: 'Hold each S for about 2 seconds.' },
  { id: 'l2', n: 'Syllables', d: 'S + vowel', group: 'words', items: ['sa', 'see', 'so', 'sue', 'sigh'], expected: 5 },
  { id: 'l3', n: 'S first', d: 'Words', group: 'words', items: ['sun', 'sit', 'sea', 'soap', 'sock', 'sell', 'sand', 'sign'], expected: 8 },
  { id: 'l4', n: 'S last', d: 'Words', group: 'words', items: ['bus', 'yes', 'kiss', 'ice', 'race', 'nice', 'moss', 'mess'], expected: 8 },
  { id: 'l5', n: 'S middle', d: 'Words', group: 'words', items: ['lesson', 'messy', 'racing', 'kissing', 'bossy', 'icy', 'tossing', 'dancing'], expected: 8 },
  { id: 'l6', n: 'S blends', d: 'Words', group: 'words', items: ['stop', 'sky', 'snow', 'slow', 'smile', 'spot', 'swim', 'stay'], expected: 8 },
  { id: 'l7', n: 'Phrases', d: 'Two S each', group: 'lines', items: ['sit on a seat', 'a nice sunny day', 'slow and steady', 'sing a song', 'a messy desk'], expected: 10 },
  { id: 'l8', n: 'Anchor lines', d: 'Sentences', group: 'lines', items: ['A school bus got stuck in snow.', 'Police set up a stop near a crosswalk.', 'Sunny sky across a coastal town.', 'Sioux City set a record low.'], expected: 15 },
  { id: 'l9', n: 'Sioux City', d: 'S before OO', group: 'sioux', items: ['sue', 'soon', 'soup', 'suit', 'swoop', 'Sioux', 'Sioux City'], expected: 8, hint: 'Your lips round early before OO. That is expected.' }
];
const SHORTER = { l8: { text: 'a school bus', expected: 2 }, l7: { text: 'sing', expected: 1 }, sioux: { text: 'Sioux', expected: 1 } };
const NEWLINES = ['Students across the city are signing up for the science fair.', 'Six inches of snow fell south of the city.', 'Officials say the bridge is safe to cross.', 'This season, sales are slowing at local stores.', 'The superintendent spoke to parents on Sunday.', 'Sioux City crews are salting the streets.'];
const BASE = [
  { id: 'start', text: 'sun, sock, sit', expected: 3, label: 'S at the start', rec: { type: 'card', id: 'l3' } },
  { id: 'middle', text: 'lesson, messy', expected: 2, label: 'S in the middle', rec: { type: 'card', id: 'l5' } },
  { id: 'end', text: 'bus, nice, yes', expected: 3, label: 'S at the end', rec: { type: 'card', id: 'l4' } },
  { id: 'blend', text: 'stop, sky', expected: 2, label: 'S blends', rec: { type: 'card', id: 'l6' } },
  { id: 'sioux', text: 'Sioux City', expected: 2, label: '"Sioux City"', rec: { type: 'lesson' } },
  { id: 'anchor', text: 'Police set up a stop near a crosswalk.', expected: 4, label: 'the anchor line', rec: { type: 'card', id: 'l8' } },
  { id: 'free', text: 'Tell me, in two or three sentences, what you did this weekend.', expected: null, label: 'speaking in your own words', unscripted: true, rec: { type: 'lesson', step: 4 } }
];
const GROUPS = { sioux: '"Sioux City" (rehearsed)', lines: 'Rehearsed lines', words: 'Rehearsed words', first: 'First takes and your own words', clip: 'Newsroom clips' };
const SELF = { wanted: 'Sounded how I wanted', again: 'Want to try again', unsure: 'Unsure' };

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dayOf = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const today = () => dayOf(Date.now());
const fmtT = s => { const m = Math.floor(s / 60); return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0'); };
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const sha = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map(b => b.toString(16).padStart(2, '0')).join('');
const h = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.innerHTML = html; return e; };

/* ---------- State ---------- */
const fbApp = initializeApp(FB_CONFIG), auth = getAuth(fbApp), fs = getFirestore(fbApp);
let role = null, uid = null, takes = [], paytonTakes = [], legacy = [], custom = [], listening = [], prefs = { line: 5500 };
let unsubs = [];
const COL = () => role === 'parent' ? 'parentTest' : 'practice';
let viewAs = false;
const mine = () => role === 'parent' && !viewAs ? takes : paytonTakes;

/* ---------- Recording ---------- */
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
// Play part of a media element.
function playRange(media, t0, t1) {
  media.currentTime = Math.max(0, t0 - 0.12);
  const stop = () => { if (media.currentTime >= t1 + 0.15) { media.pause(); media.removeEventListener('timeupdate', stop); } };
  media.addEventListener('timeupdate', stop); media.play().catch(() => { });
}

/* ---------- Audio keeping (Firestore chunks, private by default) ---------- */
const CH = 700000;
const toB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
async function keepAudio(id, blob, meta) {
  if (blob.size > 6e6) throw new Error('too big');
  const b64 = await toB64(blob), n = Math.ceil(b64.length / CH);
  for (let i = 0; i < n; i++) await setDoc(doc(fs, 'audio', id, 'c', String(i)), { d: b64.slice(i * CH, (i + 1) * CH) });
  await setDoc(doc(fs, 'audio', id), { owner: uid, shared: false, mime: blob.type || 'audio/mp4', n, bytes: blob.size, t: Date.now(), ...meta });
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
  for (let i = 0; i < n; i++) await deleteDoc(doc(fs, 'audio', id, 'c', String(i)));
  await deleteDoc(doc(fs, 'audio', id));
}

/* ---------- Take widget: record, play, outcome, self-rating, keep/share ---------- */
// task: {key, group, kind, label, expected, minDur, ease (bool: baseline easy/harder question)}
function takeWidget(host, task, hooks = {}) {
  const box = h('div', { class: 'take' });
  box.innerHTML = `<div class="row">
      <button class="primary" data-a="rec">Record my take</button>
      <label class="row small"><input type="checkbox" data-a="cam"> Include camera</label>
      <span class="muted small" data-a="st"></span></div>
    <video data-a="prev" muted playsinline autoplay hidden></video>
    <div data-a="res"></div>`;
  host.append(box);
  const q = s => box.querySelector(`[data-a="${s}"]`);
  let mr = null, stream = null, chunks = [], current = null;
  const stopStream = () => { stream && stream.getTracks().forEach(t => t.stop()); stream = null; q('prev').hidden = true; };
  q('rec').addEventListener('click', async () => {
    if (mr && mr.state === 'recording') { mr.stop(); return; }
    q('res').innerHTML = '';
    try {
      const video = q('cam').checked;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: video ? { facingMode: 'user' } : false });
      if (video) { q('prev').srcObject = stream; q('prev').hidden = false; }
      const mime = pickMime(video); chunks = [];
      mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      mr.ondataavailable = e => e.data.size && chunks.push(e.data);
      mr.onstop = async () => {
        stopStream(); q('rec').textContent = 'Record again'; q('st').textContent = 'Listening to your take...';
        const blob = new Blob(chunks, { type: mr.mimeType || (video ? 'video/mp4' : 'audio/mp4') });
        await handleBlob(blob, video);
      };
      mr.start(); q('rec').textContent = 'Stop'; q('st').innerHTML = '<span class="rec">Recording. Tap Stop when you finish.</span>';
    } catch (e) { stopStream(); q('st').textContent = 'The microphone is blocked. Allow microphone access for this site in your browser settings, then try again.'; }
  });
  async function handleBlob(blob, isVideo) {
    let r;
    try { const { x, sr } = await decodeBlob(blob); r = analyzeSignal(x, sr, { expected: task.expected ?? null, minDur: task.minDur || 0.05 }); }
    catch (e) { r = { outcome: 'unable', reason: 'decode', found: 0, candidates: [], env: [] }; }
    q('st').textContent = '';
    current = { id: String(Date.now()), blob, isVideo, r, saved: false };
    if (r.outcome !== 'unable' && role === 'payton') {
      q('st').textContent = 'Saving your recording...';
      try { await keepAudio(current.id, blob, { label: task.label, key: task.key, group: task.group }); current.audioId = current.id; } catch (e) { current.keepFailed = true; }
      q('st').textContent = '';
    }
    render();
    if (r.outcome !== 'unable') await save();
    hooks.onTake && hooks.onTake(r);
  }
  async function save(patch = {}) {
    const c = current, r = c.r;
    const rec = { t: +c.id, day: dayOf(+c.id), uid, key: task.key, group: task.group, kind: task.kind, label: task.label, method: 'v2', outcome: r.outcome, expected: r.expected ?? null, found: r.found, sharp: r.sharp ?? null, rel: r.rel ?? null, quiet: !!r.quiet, self: c.self || null, ease: c.ease || null, bookmark: !!c.bookmark, audioId: c.audioId || null, shared: !!c.shared, ...patch };
    try { await setDoc(doc(fs, COL(), c.id), rec); c.saved = true; } catch (e) { q('st').textContent = 'This take could not be saved. Check your connection.'; }
  }
  function render() {
    const c = current, r = c.r, msg = outcomeMessage(r);
    const url = URL.createObjectURL(c.blob);
    const res = q('res');
    res.innerHTML = `<div class="outcome ${r.outcome}"><h3>${esc(msg.title)}</h3>${msg.body ? `<div class="muted small">${esc(msg.body)}</div>` : ''}</div>`;
    const media = document.createElement(c.isVideo ? 'video' : 'audio'); media.controls = true; media.playsInline = true; media.src = url; media.preload = 'auto';
    res.append(media);
    if (r.outcome === 'unable') {
      const b = h('button', { class: 'primary' }, 'Try again'); b.onclick = () => q('rec').click();
      res.append(h('div', { class: 'row', style: 'margin-top:8px' }), b);
      return;
    }
    if (r.env && r.env.length && r.dur) {
      res.append(h('div', { class: 'strip', 'aria-hidden': 'true' }, r.env.map((v, i) => `<div class="env" style="left:${(i / r.env.length * 100).toFixed(2)}%;height:${Math.min(100, v * 100).toFixed(1)}%"></div>`).join('') + r.candidates.map(s => `<div class="sg" style="left:${(s.t0 / r.dur * 100).toFixed(2)}%;width:${Math.max(.8, (s.t1 - s.t0) / r.dur * 100).toFixed(2)}%"></div>`).join('')));
    }
    const chips = h('div', { class: 'chips' }); res.append(h('div', { class: 'muted small' }, 'Tap a possible S sound to hear it.'), chips);
    r.candidates.forEach((s, i) => { const b = h('button', {}, `${i + 1} at ${fmtT(s.t0)}`); b.onclick = () => playRange(media, s.t0, s.t1); chips.append(b); });
    res.append(h('div', { class: 'obs' }, `App measurement (not a pronunciation score): middle sharpness of these sounds ${(r.sharp / 1000).toFixed(1)} kHz.`));
    const rate = h('div', { class: 'rate' }, `<div class="muted small" style="margin-top:10px">After you listen back, how was it? <span class="src">(your judgment)</span></div><div class="row"></div>`);
    Object.entries(SELF).forEach(([k, v]) => { const b = h('button', { 'aria-pressed': 'false' }, v); b.onclick = async () => { c.self = k; rate.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); await save(); hooks.onRate && hooks.onRate(k, r); }; rate.lastChild.append(b); });
    res.append(rate);
    if (task.ease) {
      const ez = h('div', { class: 'rate' }, `<div class="muted small" style="margin-top:8px">Compared with the other items, this one felt:</div><div class="row"></div>`);
      [['easy', 'Easier'], ['same', 'About the same'], ['harder', 'Harder']].forEach(([k, v]) => { const b = h('button', { 'aria-pressed': 'false' }, v); b.onclick = async () => { c.ease = k; ez.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); await save(); hooks.onEase && hooks.onEase(k); }; ez.lastChild.append(b); });
      res.append(ez);
    }
    const tools = h('div', { class: 'row', style: 'margin-top:10px' });
    const bm = h('button', { 'aria-pressed': 'false' }, 'Bookmark this take');
    bm.onclick = async () => { c.bookmark = !c.bookmark; bm.setAttribute('aria-pressed', c.bookmark); bm.textContent = c.bookmark ? 'Bookmarked' : 'Bookmark this take'; await save(); };
    tools.append(bm);
    if (role === 'payton') {
      const ks = h('span', { class: 'muted small' }, c.audioId ? 'Recording kept. You and Mom can play it.' : c.keepFailed ? 'This recording was too long to keep automatically.' : '');
      const flag = h('label', { class: 'row small' }, `<input type="checkbox" ${c.audioId ? '' : 'disabled'}> Point out to Mom`);
      const disc = h('button', {}, 'Discard this recording'); disc.disabled = !c.audioId;
      flag.firstChild.onchange = async e => { c.shared = e.target.checked; try { await updateDoc(doc(fs, 'audio', c.id), { shared: c.shared }); await save(); ks.textContent = c.shared ? 'Flagged for Mom.' : 'No longer flagged.'; } catch (err) { ks.textContent = 'That did not update.'; } };
      disc.onclick = async () => { try { await dropAudio(c.id); c.audioId = null; c.shared = false; await save(); flag.firstChild.checked = false; flag.firstChild.disabled = true; disc.disabled = true; ks.textContent = 'Recording discarded. Only the practice summary remains.'; } catch (e) { ks.textContent = 'Could not discard.'; } };
      tools.append(flag, disc, ks);
    } else tools.append(h('span', { class: 'muted small' }, 'Test takes are not kept.'));
    res.append(tools);
  }
  return { box };
}

/* ---------- Diagrams ---------- */
const TG = {
  clear: 'M112,124 Q118,118 130,121 Q190,112 250,124 Q300,140 302,200 L298,268 L140,268 Q112,240 110,200 Q106,165 108,140 Q108,128 112,124 Z',
  forward: 'M84,170 Q90,162 104,160 Q170,136 250,132 Q300,145 302,200 L298,268 L140,268 Q112,240 108,205 Q104,182 96,176 Q88,176 84,170 Z'
};
const AS = { clear: ['M290,128 Q200,112 132,116 Q114,119 107,140 L99,169 L56,169'], forward: ['M290,128 Q200,122 124,148 Q100,160 82,168 L52,168', 'M100,162 L58,150', 'M100,174 L58,188'] };
function diagrams(host) {
  host.append($('#tpl-diagrams').content.cloneNode(true));
  const seg = h('div', { class: 'row seg', role: 'group', 'aria-label': 'Diagram' });
  const note = h('div', { class: 'note' });
  const show = m => {
    seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
    host.querySelector('#tg').setAttribute('d', TG[m]);
    host.querySelector('#airS').innerHTML = AS[m].map(d => `<path class="air" d="${d}"/>`).join('');
    host.querySelector('#ftongue').style.display = m === 'forward' ? '' : 'none';
    host.querySelector('#airF').innerHTML = '';
    note.innerHTML = m === 'clear' ? '<b>Target S.</b> Tongue tip just behind the top front teeth, teeth nearly closed, a thin stream of air down the middle. In the mirror, no tongue shows.' : '<b>Tongue too far forward.</b> The tip slips between the teeth and the S starts to sound like TH. This view is here for comparison when you listen.';
  };
  [['clear', 'Target S'], ['forward', 'Tongue forward (TH-like)']].forEach(([m, l]) => { const b = h('button', { 'data-m': m, 'aria-pressed': 'false' }, l); b.onclick = () => show(m); seg.append(b); });
  host.prepend(seg); host.append(note, h('p', { class: 'muted small' }, 'Illustration for orientation. It has not yet been reviewed by a speech-language pathologist.'));
  show('clear');
}

/* ---------- Today ---------- */
function baselineTakes() { return mine().filter(t => t.kind === 'baseline'); }
function recommendation() {
  const bt = baselineTakes();
  const harder = BASE.filter(b => bt.some(t => t.key === 'base:' + b.id && t.ease === 'harder'));
  if (harder.length) {
    const b = harder.find(x => x.id === 'sioux') || harder[0];
    const where = b.rec.type === 'lesson' ? 'the Sioux City lesson' : `the "${CARDS.find(c => c.id === b.rec.id).n}" card`;
    return { text: `You marked ${b.label} as harder than your other items. Start with ${where}.`, go: b.rec };
  }
  const again = mine().filter(t => t.self === 'again' && t.kind !== 'baseline').sort((a, b) => b.t - a.t)[0];
  if (again) {
    const c = CARDS.find(x => 'card:' + x.id === again.key);
    return { text: `Last time you wanted another try at ${again.label}. Pick up there.`, go: c ? { type: 'card', id: c.id } : { type: 'lesson' } };
  }
  return null;
}
function goTo(rec) { if (rec.type === 'card') { curCard = rec.id; location.hash = '#cards'; renderCards(); } else { lessonStep = rec.step ?? 0; location.hash = '#lesson'; renderLesson(); } }
function renderToday() {
  const v = $('#v-today'); v.innerHTML = '';
  v.append(h('h1', {}, role === 'payton' ? 'Hi, Payton' : 'Today'));
  const bt = baselineTakes(), done = new Set(bt.map(t => t.key));
  if (done.size < BASE.length) {
    const box = h('div', { class: 'box' });
    box.innerHTML = `<h2>Your first take</h2><p>Before you watch any model, record ${BASE.length} short items so we have a starting point. Say each one once, at your normal pace. ${done.size ? `<b>${done.size} of ${BASE.length} done.</b>` : ''}</p>`;
    const next = BASE.find(b => !done.has('base:' + b.id));
    box.append(h('div', { class: 'prompter' }, `<div class="lbl">FIRST TAKE &middot; ${esc(next.label.toUpperCase())}</div><div class="lines">${esc(next.text)}</div>${next.unscripted ? '<div class="cue">Answer in your own words. There is no script.</div>' : ''}`));
    takeWidget(box, { key: 'base:' + next.id, group: next.id === 'sioux' ? 'sioux' : 'first', kind: 'baseline', label: next.label, expected: next.expected, ease: true }, { onEase: () => setTimeout(renderToday, 400) });
    box.append(h('p', { class: 'muted small' }, 'After you listen back, answer "compared with the other items" to move to the next one. A take the app could not evaluate does not count, so just record it again.'));
    v.append(box);
  }
  const rec = recommendation();
  const rb = h('div', { class: 'box' });
  if (rec) { rb.innerHTML = `<h2>Where to start</h2><p>${esc(rec.text)}</p>`; const b = h('button', { class: 'primary' }, 'Go there'); b.onclick = () => goTo(rec.go); rb.append(b); }
  else {
    rb.innerHTML = `<h2>Where to start</h2><p>${done.size < BASE.length ? 'Finish your first take and mark which items felt harder, and I will suggest a starting point.' : 'There is not enough evidence yet to suggest a starting point. Choose one:'}</p>`;
    const r = h('div', { class: 'row' });
    [['Sioux City lesson', { type: 'lesson' }], ['S first words', { type: 'card', id: 'l3' }], ['Anchor lines', { type: 'card', id: 'l8' }]].forEach(([l, g]) => { const b = h('button', {}, l); b.onclick = () => goTo(g); r.append(b); });
    rb.append(r);
  }
  v.append(rb);
  const bms = mine().filter(t => t.bookmark).sort((a, b) => b.t - a.t).slice(0, 6);
  if (bms.length) v.append(h('div', { class: 'box' }, `<h2>Bookmarked takes</h2><div class="list">${bms.map(t => `<div><span class="grow">${esc(t.label)} <span class="muted small">${fmtDate(t.t)}</span></span>${t.audioId ? '<span class="tag">kept</span>' : '<span class="muted small">not kept, so it cannot be replayed</span>'}</div>`).join('')}</div><p class="muted small">Play kept takes from the Recordings tab.</p>`));
}

/* ---------- Lesson ---------- */
let lessonStep = 0, buildLevel = 0, cueIdx = 0;
const LSTEPS = ['Watch and listen', 'Hear the difference', 'Try it', 'Build up', 'Without a script'];
function promptForToday() { const n = Math.floor(Date.parse(today()) / 864e5); return PROMPTS[n % PROMPTS.length]; }
async function markLessonDay() { if (role !== 'payton' && role !== 'parent') return; if (prefs.lessonDay === today()) return; prefs.lessonDay = today(); try { await setDoc(doc(fs, 'prefs', uid), prefs, { merge: true }); } catch (e) { } }
function renderLesson() {
  const cold = $('#cold'); cold.innerHTML = '';
  const lessonTakes = mine().filter(t => t.kind === 'lesson');
  const earlierDay = lessonTakes.some(t => t.day < today());
  const coldDone = lessonTakes.some(t => t.key === 'lesson:cold' && t.day === today());
  if (earlierDay && !coldDone) {
    const box = h('div', { class: 'box' }, `<h2>Before you watch today</h2><p>Answer this new prompt first, at your usual reporting pace. Then go through the lesson.</p><div class="prompter"><div class="lbl">COLD START</div><div class="lines">${esc(promptForToday())}</div></div>`);
    takeWidget(box, { key: 'lesson:cold', group: 'first', kind: 'lesson', label: 'Cold start: ' + promptForToday(), expected: null }, { onRate: () => setTimeout(renderLesson, 400) });
    cold.append(box);
  }
  const st = $('#lsteps'); st.innerHTML = '';
  LSTEPS.forEach((l, i) => { const b = h('button', { role: 'tab', 'aria-selected': i === lessonStep, 'aria-pressed': i === lessonStep }, `${i + 1}. ${l}`); b.onclick = () => { lessonStep = i; renderLesson(); }; st.append(b); });
  st.classList.add('seg');
  const body = $('#lbody'); body.innerHTML = '';
  [stepWatch, stepListen, stepTry, stepBuild, stepFree][lessonStep](body);
}
function demoPlayer(host, src = DEMO.src, captions = DEMO.captions, title = '') {
  const p = h('div', { class: 'player' });
  if (title) p.append(h('div', { style: "font-family:'Bodoni Moda',serif;font-size:19px;margin-bottom:8px" }, esc(title)));
  if (!src) {
    p.innerHTML += `<div class="screen"><div><b style="font-family:'Bodoni Moda',serif;font-size:22px">Awaiting demonstration</b></div></div>`;
    host.append(p); return;
  }
  const v = document.createElement('video'); v.playsInline = true; v.muted = true; v.preload = 'auto'; v.src = src; v.setAttribute('aria-label', title || 'Demonstration video');
  if (captions) { const t = document.createElement('track'); t.kind = 'captions'; t.srclang = 'en'; t.label = 'English'; t.src = captions; t.default = true; v.append(t); }
  const ctl = h('div', { class: 'row', style: 'margin-top:10px' }, '<button data-a="play">Play</button><button data-a="slow">Speed 1x</button><button data-a="loop" aria-pressed="false">Loop</button><button data-a="cc" aria-pressed="true">Captions on</button>');
  p.append(v, ctl, h('div', { class: 'small', style: 'margin-top:6px;color:#ffc9e0' }, esc(DEMO.reviewedBy ? 'Reviewed by ' + DEMO.reviewedBy : DEMO_LABEL)));
  const q = s => ctl.querySelector(`[data-a="${s}"]`); const speeds = [1, .75, .5]; let si = 0;
  q('play').onclick = () => { v.paused ? v.play().catch(() => { }) : v.pause(); };
  v.onplay = () => q('play').textContent = 'Pause'; v.onpause = () => q('play').textContent = 'Play';
  q('slow').onclick = () => { si = (si + 1) % 3; v.playbackRate = speeds[si]; q('slow').textContent = 'Speed ' + speeds[si] + 'x'; };
  q('loop').onclick = () => { v.loop = !v.loop; q('loop').setAttribute('aria-pressed', v.loop); };
  q('cc').onclick = () => { const t = v.textTracks[0]; if (!t) return; t.mode = t.mode === 'showing' ? 'hidden' : 'showing'; q('cc').textContent = t.mode === 'showing' ? 'Captions on' : 'Captions off'; q('cc').setAttribute('aria-pressed', t.mode === 'showing'); };
  setTimeout(() => { const t = v.textTracks[0]; if (t) t.mode = 'showing'; }, 0);
  host.append(p);
  return v;
}
function stepWatch(b) {
  if (!baselineTakes().length) b.append(h('div', { class: 'note' }, 'Tip: record your first take on the Today tab before watching the model, so your starting point is your own.'));
  b.append(h('h2', {}, 'Watch and listen'), h('p', {}, 'A close-up of S, then "see", "Sioux" and "Sioux City", paired with a cutaway of the tongue movement the camera cannot show.'));
  b.append(h('h3', {}, 'Hear it'));
  b.append(modelAudio(MODEL.sioux, 'Sioux'), modelAudio(MODEL.siouxCity, 'Sioux City'));
  b.append(h('h3', { style: 'margin-top:14px' }, 'See it'));
  demoPlayer(b, DEMO.src, DEMO.captions, 'A plain S: lips spread');
  b.append(h('div', { style: 'height:12px' }));
  demoPlayer(b, DEMO.sioux, DEMO.siouxCaptions, 'Before OO, as in "Sioux": lips round early');
  b.append(h('div', { class: 'await' }, `<b>Still needed for this lesson</b><ul>${DEMO_NEEDED.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`));
  const d = h('div', { class: 'box' }); diagrams(d); b.append(d);
  markLessonDay();
}
function stepListen(b) {
  b.append(h('h2', {}, 'Hear the difference'), h('p', {}, 'Listen to pairs, pick which one is the target S, then reveal the answer. These results are tracked separately from your own speech.'));
  if (!LISTEN.length) { b.append(h('div', { class: 'await' }, `<b>Awaiting reviewed audio examples.</b> This exercise is built but has no examples yet.<ul>${LISTEN_NEEDED.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`)); return; }
  LISTEN.forEach(it => {
    const box = h('div', { class: 'box' }, `<p>${esc(it.question)}</p><div class="row"><audio controls src="${esc(it.a)}"></audio><audio controls src="${esc(it.b)}"></audio></div><div class="row"><button data-c="a">A</button><button data-c="b">B</button><button data-c="r">Reveal</button></div><div class="muted small" data-o></div>`);
    let pick = null; box.querySelectorAll('[data-c]').forEach(x => x.onclick = async () => {
      if (x.dataset.c === 'r') { box.querySelector('[data-o]').textContent = `Answer: ${it.answer.toUpperCase()}. ${it.explain || ''}`; if (pick && role === 'payton') { try { await setDoc(doc(fs, 'listening', String(Date.now())), { t: Date.now(), day: today(), item: it.id, pick, correct: pick === it.answer }); } catch (e) { } } }
      else pick = x.dataset.c;
    });
    b.append(box);
  });
}
function stepTry(b) {
  b.append(h('h2', {}, 'Try it'), h('div', { class: 'prompter' }, '<div class="lbl">SAY</div><div class="lines">Sioux City</div>'));
  const pm = h('button', {}, 'Play model'); pm.disabled = !DEMO.sioux;
  const mv = document.createElement('video'); mv.playsInline = true; mv.muted = true; mv.hidden = true; if (DEMO.sioux) mv.src = DEMO.sioux;
  const ma = new Audio(MODEL.siouxCity); ma.preload = 'auto';
  pm.onclick = () => { b.querySelectorAll('.take audio,.take video').forEach(m => m.pause()); mv.hidden = false; mv.currentTime = 0; mv.play().catch(() => { }); ma.currentTime = 0; ma.play().catch(() => { }); };
  b.append(h('div', { class: 'row' }), mv, h('p', { class: 'muted small' }, DEMO.sioux ? 'Switch any time: Play model plays the "Sioux City" recording with the mouth-position video, then play your take below. ' + MODEL_LABEL : 'Play model is waiting for a demonstration. Your own takes work now.'));
  b.querySelector('.row:last-of-type') ; b.children[b.children.length - 3].append(pm);
  takeWidget(b, { key: 'lesson:try', group: 'sioux', kind: 'lesson', label: 'Sioux City (lesson)', expected: 2 }, { onTake: () => { mv.pause(); } });
}
function stepBuild(b) {
  const L = BUILD[buildLevel];
  b.append(h('h2', {}, 'Build up'), h('div', { class: 'prompter' }, `<div class="lbl">STEP ${buildLevel + 1} OF ${BUILD.length}</div><div class="lines">${esc(L.text)}</div><div class="cue">Cue: ${esc(CUES[cueIdx % CUES.length])}</div>`));
  const nav = h('div', { class: 'row' });
  const mk = (t, f, dis) => { const x = h('button', {}, t); x.disabled = !!dis; x.onclick = f; nav.append(x); };
  mk('Try again', () => { cueIdx++; renderLesson(); });
  mk('Make it easier', () => { buildLevel = Math.max(0, buildLevel - 1); renderLesson(); }, buildLevel === 0);
  mk('Move on', () => { if (buildLevel < BUILD.length - 1) { buildLevel++; renderLesson(); } else { lessonStep = 4; renderLesson(); } });
  if (buildLevel < 2) b.append(modelAudio(buildLevel === 0 ? MODEL.sioux : MODEL.siouxCity, 'Hear the model first'));
  takeWidget(b, { key: 'lesson:build' + buildLevel, group: buildLevel === 2 ? 'lines' : 'sioux', kind: 'lesson', label: L.text, expected: L.expected });
  b.append(nav);
}
function stepFree(b) {
  const p = 'What did you see at the toy drive?';
  b.append(h('h2', {}, 'Without a script'), h('p', {}, 'Answer in your own words at your usual reporting pace. Nothing is counted against a card here.'), h('div', { class: 'prompter' }, `<div class="lbl">YOUR OWN WORDS</div><div class="lines">${esc(p)}</div>`));
  takeWidget(b, { key: 'lesson:free', group: 'first', kind: 'lesson', label: 'Own words: ' + p, expected: null });
}

/* ---------- Cards ---------- */
let curCard = 'l9';
function cardStatus(key) {
  const ts = mine().filter(t => t.key === key && t.outcome !== 'unable').sort((a, b) => a.t - b.t);
  if (!ts.length) return 'Not started';
  const rated = ts.filter(t => t.self);
  if (rated.length && rated[rated.length - 1].self === 'again') return 'Revisit';
  if (rated.length >= 2 && rated.slice(-2).every(t => t.self === 'wanted')) return 'Ready to try a new line';
  return 'Practiced';
}
function allCards() { return CARDS.concat(custom.map(c => ({ id: 'c' + c.id, n: c.text.length > 18 ? c.text.slice(0, 18) + '...' : c.text, d: 'My line', group: 'lines', items: [c.text], expected: null, mine: true }))); }
function renderCards() {
  const pick = $('#cardpick');
  pick.innerHTML = allCards().map(c => `<button data-c="${esc(c.id)}" aria-pressed="${c.id === curCard}">${esc(c.n)}<small>${esc(cardStatus('card:' + c.id))}</small></button>`).join('');
  pick.querySelectorAll('button').forEach(b => b.onclick = () => { curCard = b.dataset.c; renderCards(); });
  const c = allCards().find(x => x.id === curCard) || CARDS[0];
  const body = $('#cardbody'); body.innerHTML = '';
  body.append(h('div', { class: 'prompter' }, `<div class="lbl">${esc(c.n.toUpperCase())}${c.expected ? ` &middot; ${c.expected} TARGET S SOUNDS` : ''}</div><div class="lines">${c.items.map(i => `<span>${esc(i)}</span>`).join('')}</div>${c.hint ? `<div class="cue">${esc(c.hint)}</div>` : ''}`));
  body.append(h('p', { class: 'muted small' }, 'Practice this card: read the words shown, one at a time, with a short pause between them.'));
  const follow = h('div');
  takeWidget(body, { key: 'card:' + c.id, group: c.group, kind: 'card', label: c.n, expected: c.expected, minDur: c.minDur }, {
    onRate: (k) => {
      follow.innerHTML = '';
      if (k === 'again' && (c.group === 'lines' || c.group === 'sioux')) {
        const s = SHORTER[c.group === 'sioux' ? 'sioux' : c.id] || SHORTER.l8;
        follow.append(h('div', { class: 'box' }, `<h3>Try a shorter piece with the same sound</h3><div class="prompter"><div class="lines">${esc(s.text)}</div></div>`));
        takeWidget(follow.firstChild, { key: 'short:' + c.id, group: c.group, kind: 'card', label: 'Shorter: ' + s.text, expected: s.expected });
      } else if (k === 'wanted') {
        const line = NEWLINES[(Date.now() / 1000 | 0) % NEWLINES.length];
        follow.append(h('div', { class: 'box' }, `<h3>Check that it carries over</h3><p class="muted">A line you have not practiced:</p><div class="prompter"><div class="lines">${esc(line)}</div></div>`));
        takeWidget(follow.firstChild, { key: 'new:' + line, group: 'first', kind: 'card', label: 'New line: ' + line, expected: null });
      }
    }
  });
  body.append(follow);
}

/* ---------- Live meter ---------- */
let L_ = {}; const hist = [];
function setLine() { $('#thrv').textContent = (prefs.line / 1000).toFixed(1) + ' kHz'; $('#thr').value = prefs.line; $('#gline').style.left = ((prefs.line - 2000) / 8000 * 100) + '%'; }
async function startLive() {
  try {
    const vid = $('#mir').checked;
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: vid ? { facingMode: 'user' } : false });
    const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), an = ac.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0;
    ac.createMediaStreamSource(st).connect(an);
    L_ = { st, ac, an, td: new Float32Array(2048), fd: new Float32Array(1024), sp: new Float64Array(1024), rb: [], loud: 0, sharp: 0, on: true, quietSince: performance.now() };
    if (vid) { $('#cam').srcObject = st; $('#cam').hidden = false; }
    $('#lstart').disabled = true; $('#lstop').disabled = false; $('#lstat').textContent = 'Listening'; loop();
  } catch (e) { $('#lstat').textContent = 'The microphone is blocked. Allow microphone access for this site in your browser settings, then try again.'; }
}
function loop() {
  if (!L_.on) return; const { an, td, fd, sp, ac } = L_, sr = ac.sampleRate;
  an.getFloatTimeDomainData(td); an.getFloatFrequencyData(fd); for (let k = 0; k < 1024; k++) sp[k] = Math.pow(10, fd[k] / 10);
  const f = frameFeatures(td, sp, sr, sr / 2048);
  L_.rb.push(f.rms); if (L_.rb.length > 300) L_.rb.shift(); L_.loud = Math.max(L_.loud * .9995, f.rms);
  const sorted = [...L_.rb].sort((a, b) => a - b), floor = sorted[Math.floor(sorted.length * .1)] || 0;
  const now = performance.now();
  if (f.rms > 0.003) L_.quietSince = now;
  const lab = $('#llab');
  if (now - L_.quietSince > 2500) { lab.textContent = 'No sound'; lab.style.color = 'var(--soft)'; $('#lstat').textContent = 'No sound is reaching the meter. Check your microphone.'; }
  else $('#lstat').textContent = 'Listening';
  const hiss = f.rms > Math.max(floor * 3, L_.loud * .01, 0.003) && f.zhz > 2500 && f.hf > .45;
  if (hiss) {
    L_.sharp = L_.sharp ? L_.sharp * .6 + f.sharp * .4 : f.sharp;
    $('#needle').style.left = Math.max(0, Math.min(100, (L_.sharp - 2000) / 8000 * 100)) + '%';
    lab.textContent = (L_.sharp / 1000).toFixed(1) + ' kHz'; lab.style.color = 'var(--ink)';
  } else L_.sharp = 0;
  hist.push({ v: L_.loud ? Math.min(1, f.rms / L_.loud) : 0, s: hiss ? L_.sharp : 0 }); if (hist.length > 360) hist.shift();
  drawTrace(); requestAnimationFrame(loop);
}
function drawTrace() {
  const tr = $('#trace'), tc = tr.getContext('2d'), W = tr.clientWidth, H = tr.clientHeight, d = devicePixelRatio || 1;
  if (tr.width !== W * d) { tr.width = W * d; tr.height = H * d; }
  tc.setTransform(d, 0, 0, d, 0, 0); tc.clearRect(0, 0, W, H); const red = getComputedStyle(document.documentElement).getPropertyValue('--red'), w = W / 360;
  hist.forEach((p, i) => { const hh = Math.max(1, p.v * H); tc.fillStyle = p.s ? (p.s >= prefs.line ? red : 'rgba(224,33,138,.45)') : 'rgba(128,128,128,.4)'; tc.fillRect(i * w, H - hh, Math.max(1, w - .3), hh); });
}
function stopLive() { L_.on = false; L_.st && L_.st.getTracks().forEach(t => t.stop()); try { L_.ac.close(); } catch (e) { } $('#cam').hidden = true; $('#lstart').disabled = false; $('#lstop').disabled = true; $('#lstat').textContent = 'Stopped'; $('#llab').textContent = 'Ready'; $('#llab').style.color = ''; }
$('#lstart').onclick = startLive; $('#lstop').onclick = stopLive;
$('#thr').oninput = () => { prefs.line = +$('#thr').value; setLine(); };
$('#thr').onchange = async () => { if (uid) try { await setDoc(doc(fs, 'prefs', uid), { line: prefs.line }, { merge: true }); } catch (e) { } };

/* ---------- Recordings: review my own clip + kept recordings ---------- */
let clip = null;
function renderClips() {
  const v = $('#v-clips'); v.innerHTML = '';
  v.append(h('h1', {}, 'Recordings'));
  v.append(h('div', { class: 'note' }, `<b>How your recordings are handled.</b> Every recording is analyzed on this device; nothing leaves your phone while it is analyzed. <b>Every take the app can evaluate is kept automatically</b> in this app's private Firebase database, unless you tap <b>Discard this recording</b>. Takes it couldn't evaluate are not kept. <b>Mom's account has full access:</b> she can see all of your practice (dates, items, your ratings and the app's measurements) and can play or delete any kept recording. <b>Point out to Mom</b> flags a recording you especially want her to hear. A discarded recording is deleted for good, and no one, including Mom, can play it.`));
  const rev = h('div', { class: 'box' });
  rev.innerHTML = `<h2>Review my own clip</h2><p class="muted">Upload a live hit, stand-up, voiceover or rehearsal. It is never graded against a practice card, and the app does not assume how many S sounds it has.</p>
    <input type="file" accept="audio/*,video/*" aria-label="Choose a clip"><div data-a="w" class="muted small"></div><div data-a="clip"></div>`;
  v.append(rev);
  rev.querySelector('input').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const w = rev.querySelector('[data-a="w"]'); w.textContent = 'Opening your clip on this device...';
    try { const { x, sr } = await decodeBlob(f); clip = { f, x, sr, dur: x.length / sr, a: 0, b: Math.min(x.length / sr, 15) }; w.textContent = ''; renderClip(rev.querySelector('[data-a="clip"]')); }
    catch (err) { w.textContent = 'That file could not be opened. Try an MP4, MOV, M4A, MP3 or WAV file.'; }
  };
  if (role === 'payton') v.append(keptList());
  else v.append(keptList());
}
function renderClip(host) {
  const c = clip; host.innerHTML = '';
  const isV = (c.f.type || '').startsWith('video');
  const media = document.createElement(isV ? 'video' : 'audio'); media.controls = true; media.playsInline = true; media.src = URL.createObjectURL(c.f);
  host.append(media);
  const env = []; const step = Math.max(1, Math.floor(c.x.length / 160));
  let mx = 0; for (let i = 0; i < c.x.length; i += step) { let m = 0; for (let j = i; j < Math.min(c.x.length, i + step); j += 8) m = Math.max(m, Math.abs(c.x[j])); env.push(m); mx = Math.max(mx, m); }
  const strip = h('div', { class: 'strip' }); host.append(h('h3', { style: 'margin-top:12px' }, 'Select the part that is your voice'), strip);
  const ctr = h('div', {}, `<label class="small">Start <span data-a="av"></span><input type="range" data-a="a" min="0" max="${c.dur.toFixed(2)}" step="0.05"></label>
    <label class="small">End <span data-a="bv"></span><input type="range" data-a="b" min="0" max="${c.dur.toFixed(2)}" step="0.05"></label>
    <div class="row"><button data-a="play">Play selection</button><button class="primary" data-a="an">This is my voice. Analyze this part</button></div>
    <p class="muted small">If other speakers, music or crowd noise are in the clip, select only the part where you are speaking. The app analyzes only what you select.</p><div data-a="res"></div>`);
  host.append(ctr);
  const q = s => ctr.querySelector(`[data-a="${s}"]`);
  const draw = () => { strip.innerHTML = env.map((m, i) => `<div class="env" style="left:${(i / env.length * 100).toFixed(2)}%;height:${(mx ? m / mx * 100 : 0).toFixed(1)}%"></div>`).join('') + `<div class="sel" style="left:${(c.a / c.dur * 100).toFixed(2)}%;width:${((c.b - c.a) / c.dur * 100).toFixed(2)}%"></div>`; q('av').textContent = fmtT(c.a); q('bv').textContent = fmtT(c.b); };
  q('a').value = c.a; q('b').value = c.b;
  q('a').oninput = () => { c.a = Math.min(+q('a').value, c.b - .3); q('a').value = c.a; draw(); };
  q('b').oninput = () => { c.b = Math.max(+q('b').value, c.a + .3); q('b').value = c.b; draw(); };
  q('play').onclick = () => playRange(media, c.a, c.b);
  draw();
  q('an').onclick = async () => {
    const r = analyzeSignal(c.x, c.sr, { from: c.a, to: c.b, expected: null }); const res = q('res'); const msg = outcomeMessage(r);
    res.innerHTML = `<div class="outcome ${r.outcome}"><h3>${esc(msg.title)}</h3>${msg.body ? `<div class="muted small">${esc(msg.body)}</div>` : ''}</div>`;
    if (r.outcome === 'unable') return;
    const chips = h('div', { class: 'chips' }); r.candidates.forEach((s, i) => { const b = h('button', {}, `${i + 1} at ${fmtT(s.t0)}`); b.onclick = () => playRange(media, s.t0, s.t1); chips.append(b); });
    res.append(h('div', { class: 'muted small' }, 'Tap a possible S sound to hear it in your clip.'), chips, h('div', { class: 'obs' }, `App measurement (not a pronunciation score): middle sharpness ${(r.sharp / 1000).toFixed(1)} kHz.`));
    const id = String(Date.now());
    const recd = { t: +id, day: today(), uid, key: 'clip', group: 'clip', kind: 'clip', label: 'Clip: ' + (c.f.name || 'recording').slice(0, 40), method: 'v2', outcome: r.outcome, expected: null, found: r.found, sharp: r.sharp, rel: r.rel, quiet: !!r.quiet, self: null, bookmark: false, audioId: null, shared: false };
    try { await setDoc(doc(fs, COL(), id), recd); } catch (e) { }
    const mk = h('div', { class: 'box' }, `<h3>Turn a word or phrase into a practice item</h3><p class="muted small">Type the word or phrase from this section you want to practice. It becomes one of your cards.</p><input type="text" maxlength="80" placeholder="For example: Sioux City Council"><div class="row" style="margin-top:8px"><button class="primary">Add to my cards</button><span class="muted small"></span></div>`);
    mk.querySelector('button').onclick = async () => { const t = mk.querySelector('input').value.trim(); if (!t) return; if (role !== 'payton') { mk.querySelector('span').textContent = 'Only Payton can add cards.'; return; } try { await setDoc(doc(fs, 'custom', String(Date.now())), { text: t, t: Date.now(), from: recd.label }); mk.querySelector('span').textContent = 'Added. Find it at the end of the Cards list.'; } catch (e) { mk.querySelector('span').textContent = 'That did not save.'; } };
    res.append(mk);
    if (role === 'payton') {
      const kr = h('div', { class: 'row' }, '<button disabled>Discard this recording</button><span class="muted small">Saving the selection...</span>');
      res.append(kr); const sp = kr.querySelector('span'), db = kr.querySelector('button');
      if (c.b - c.a > 30.5) sp.textContent = 'Selections longer than 30 seconds are not kept. Select a shorter part to keep it.';
      else { try { await keepAudio(id, encodeWav(c.x, c.sr, c.a, c.b), { label: recd.label, key: 'clip', group: 'clip' }); await updateDoc(doc(fs, 'practice', id), { audioId: id }); sp.textContent = 'Selection kept. You and Mom can play it.'; db.disabled = false; } catch (err) { sp.textContent = 'This selection could not be kept.'; } }
      db.onclick = async () => { try { await dropAudio(id); await updateDoc(doc(fs, 'practice', id), { audioId: null, shared: false }); sp.textContent = 'Discarded.'; db.disabled = true; } catch (e) { sp.textContent = 'Could not discard.'; } };
    }
  };
}
function keptList() {
  const box = h('div', { class: 'box' }, `<h2>${role === 'parent' ? "Payton's kept recordings" : 'My kept recordings'}</h2><div class="list" data-a="l"></div>`);
  const l = box.querySelector('[data-a="l"]');
  const kept = paytonTakes.filter(t => t.audioId).sort((a, b) => b.t - a.t);
  if (!kept.length) { l.innerHTML = `<p class="muted">${role === 'parent' ? 'Payton has not kept any recordings yet.' : 'No recordings yet. Every take the app can evaluate is kept here automatically.'}</p>`; return box; }
  kept.forEach(t => {
    const row = h('div', {}, `<span class="grow">${esc(t.label)} <span class="muted small">${fmtDate(t.t)}${t.bookmark ? ' &middot; bookmarked' : ''}${role === 'parent' && t.shared ? ' &middot; <b>Payton pointed this out to you</b>' : ''}</span></span><button data-a="p">Play</button><label ${role === 'parent' ? 'hidden' : ''} class="row small"><input type="checkbox" ${t.shared ? 'checked' : ''}> Pointed out to Mom</label><button data-a="d">Delete</button><span class="muted small" data-a="s"></span>`);
    const s = row.querySelector('[data-a="s"]');
    row.querySelector('[data-a="p"]').onclick = async () => { s.textContent = 'Loading...'; try { const b = await loadAudio(t.audioId); const a = document.createElement(b.type.startsWith('video') ? 'video' : 'audio'); a.controls = true; a.playsInline = true; a.src = URL.createObjectURL(b); row.append(a); a.play().catch(() => { }); s.textContent = ''; } catch (e) { s.textContent = 'Could not load.'; } };
    row.querySelector('input').onchange = async e => { try { await updateDoc(doc(fs, 'audio', t.audioId), { shared: e.target.checked }); await updateDoc(doc(fs, 'practice', String(t.t)), { shared: e.target.checked }); s.textContent = e.target.checked ? 'Flagged for Mom.' : 'No longer flagged.'; } catch (err) { s.textContent = 'Did not update.'; } };
    let armed = false; const del = row.querySelector('[data-a="d"]'); if (role === 'payton') del.textContent = 'Discard';
    del.onclick = async () => { if (!armed) { armed = true; del.textContent = 'Tap again to delete for good'; return; } try { await dropAudio(t.audioId); await updateDoc(doc(fs, 'practice', String(t.t)), { audioId: null, shared: false }); s.textContent = 'Deleted.'; } catch (e) { s.textContent = 'Could not delete.'; } };
    l.append(row);
  });
  return box;
}
async function sharedList(el) {
  const kept = paytonTakes.filter(t => t.audioId && t.shared).sort((a, b) => b.t - a.t);
  if (!kept.length) { el.innerHTML = '<p class="muted">Payton has not shared any recordings yet.</p>'; return; }
  el.innerHTML = '';
  kept.forEach(t => { const row = h('div', {}, `<span class="grow">${esc(t.label)} <span class="muted small">${fmtDate(t.t)}</span></span><button>Play</button>`); row.querySelector('button').onclick = async () => { try { const b = await loadAudio(t.audioId); const a = document.createElement(b.type.startsWith('video') ? 'video' : 'audio'); a.controls = true; a.playsInline = true; a.src = URL.createObjectURL(b); row.append(a); a.play().catch(() => { }); } catch (e) { row.append(h('span', { class: 'muted small' }, 'Not available. It may have been unshared or deleted.')); } }; el.append(row); });
}

/* ---------- Progress ---------- */
function spark(vals) {
  const W = 300, H = 70, lo = Math.min(...vals) - 300, hi = Math.max(...vals) + 300;
  const pts = vals.map((v, i) => [10 + i / (vals.length - 1) * (W - 20), H - 10 - (v - lo) / (hi - lo) * (H - 20)]);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="var(--red)" stroke-width="2.5"/>${pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="var(--red)"/>`).join('')}</svg>`;
}
function renderProgress() {
  const v = $('#v-progress'); v.innerHTML = '';
  const T = paytonTakes.filter(t => t.method === 'v2');
  v.append(h('h1', {}, role === 'parent' ? "Is this getting easier for Payton?" : 'Your progress'));
  v.append(h('p', { class: 'muted' }, 'Each measure below says who or what produced it. They are kept separate on purpose: Payton\'s own judgment, the app\'s sound measurements, and listening exercises answer different questions.'));
  // Frequency
  const days = new Set(T.map(t => t.day)); const cells = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); cells.push(days.has(dayOf(d))); }
  const wk = Date.now() - 7 * 864e5;
  v.append(h('div', { class: 'box' }, `<h2>Practice frequency <span class="src">(practice log)</span></h2><div class="stats"><div class="stat"><b>${cells.filter(Boolean).length}</b><span>of the last 14 days practiced</span></div><div class="stat"><b>${T.filter(t => t.t > wk).length}</b><span>takes this week</span></div><div class="stat"><b>${T.filter(t => t.self).length}</b><span>takes Payton rated</span></div><div class="stat"><b>${T.filter(t => t.audioId).length}</b><span>recordings kept</span></div></div><div class="days" aria-label="Last 14 days">${cells.map(c => `<i class="${c ? 'on' : ''}"></i>`).join('')}</div><div class="muted small">Last 14 days, oldest on the left.</div>`));
  // Listening
  v.append(h('div', { class: 'box' }, `<h2>Listening <span class="src">(listening exercises)</span></h2>${listening.length ? `<p>${listening.filter(l => l.correct).length} of ${listening.length} pairs identified correctly.</p>` : '<p class="muted">No listening results yet. The listening exercise is awaiting reviewed audio examples.</p>'}`));
  // Like-task comparisons
  const cmp = h('div', { class: 'box' }, `<h2>Like with like</h2><p class="muted small">Each group compares only similar tasks over time. "Payton's judgment" is her own rating after listening back. "App measurement" is the middle sharpness of possible S sounds in usable takes, in kHz. It describes the sound; it is not a pronunciation score.</p>`);
  Object.entries(GROUPS).forEach(([g, name]) => {
    const ts = T.filter(t => t.group === g && t.outcome !== 'unable').sort((a, b) => a.t - b.t);
    const rated = ts.filter(t => t.self).slice(-6);
    const meas = ts.filter(t => t.sharp).slice(-10);
    const sec = h('div', { style: 'padding:10px 0;border-top:1px solid var(--line)' }, `<h3>${esc(name)}</h3>`);
    if (ts.length < 2) { sec.append(h('p', { class: 'muted small' }, ts.length ? 'Only one usable take so far. Comparisons start after two.' : 'No usable takes yet.')); cmp.append(sec); return; }
    sec.append(h('div', { class: 'small' }, `<b>Payton's judgment</b> <span class="src">(last ${rated.length} rated)</span><div class="chips">${rated.length ? rated.map(t => `<span class="tag">${fmtDate(t.t)}: ${esc(SELF[t.self])}</span>`).join('') : '<span class="muted">No ratings yet.</span>'}</div>`));
    sec.append(h('div', { class: 'small' }, `<b>App measurement</b> <span class="src">(middle sharpness, kHz)</span>${meas.length >= 2 ? spark(meas.map(t => t.sharp)) + `<div class="muted">${fmtDate(meas[0].t)}: ${(meas[0].sharp / 1000).toFixed(1)} kHz &rarr; ${fmtDate(meas[meas.length - 1].t)}: ${(meas[meas.length - 1].sharp / 1000).toFixed(1)} kHz</div>` : '<div class="muted">Not enough comparable measurements yet.</div>'}`));
    cmp.append(sec);
  });
  v.append(cmp);
  // Baseline vs recent playback
  const bp = h('div', { class: 'box' }, '<h2>First take vs. recent <span class="src">(Payton\'s recordings)</span></h2>');
  const base = T.filter(t => t.key === 'base:sioux' && t.audioId).sort((a, b) => a.t - b.t)[0];
  const recent = T.filter(t => t.group === 'sioux' && t.audioId && t.kind !== 'baseline').sort((a, b) => b.t - a.t)[0];
  const ok = base && recent;
  if (!ok) bp.append(h('p', { class: 'muted' }, role === 'parent' ? 'This appears when Payton keeps both her first "Sioux City" take and a recent one.' : 'Keep your first "Sioux City" take and a recent one to compare them here.'));
  else { const r = h('div', { class: 'row' }); [['First take', base], ['Recent', recent]].forEach(([l, t]) => { const b = h('button', {}, `Play ${l} (${fmtDate(t.t)})`); b.onclick = async () => { try { const bl = await loadAudio(t.audioId); const a = new Audio(URL.createObjectURL(bl)); a.play(); } catch (e) { b.textContent = 'Not available'; } }; r.append(b); }); bp.append(r); }
  v.append(bp);
  // Earlier method
  if (legacy.length) v.append(h('div', { class: 'box' }, `<h2>Earlier scoring method</h2><p class="muted small">These records came from the first version of the app, which reported percentages the current app no longer uses. They are kept for reference and left out of every trend above.</p><table><thead><tr><th>Date</th><th>Card</th><th class="n">Earlier %</th></tr></thead><tbody>${legacy.sort((a, b) => b.t - a.t).map(l => `<tr><td>${fmtDate(l.t)}</td><td>${esc((CARDS.find(c => c.id === l.lvl) || { n: l.lvl === 'base' ? 'Baseline' : l.lvl }).n)}</td><td class="n">${Math.round((l.score || 0) * 100)}%</td></tr>`).join('')}</tbody></table>`));
  if (role === 'parent') v.append(h('p', { class: 'muted small' }, `Your own test takes: ${takes.length}. They are stored separately and never counted here.`));
}

/* ---------- Routing ---------- */
const VIEWS = { today: renderToday, lesson: renderLesson, cards: renderCards, clips: renderClips, progress: renderProgress };
function route() {
  let v = (location.hash || '').slice(1); if (!VIEWS[v]) v = role === 'parent' ? 'progress' : 'today';
  Object.keys(VIEWS).forEach(k => $('#v-' + k).hidden = k !== v);
  document.querySelectorAll('.tabs a').forEach(a => a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  VIEWS[v]();
}
addEventListener('hashchange', route);
let refreshTimer = null;
const refresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { const v = (location.hash || '').slice(1); if (v === 'progress' || (!v && role === 'parent')) renderProgress(); else if (v === 'clips' && !clip) renderClips(); else if (v === 'cards') { const p = $('#cardpick'); if (p && !document.querySelector('#cardbody .take [data-a="res"]:not(:empty)')) renderCards(); } else if (v === 'today' || !v) { if (!document.querySelector('#v-today .take [data-a="res"]:not(:empty)')) renderToday(); } }, 300); };

/* ---------- Auth ---------- */
$('#gin').onclick = async () => { $('#gerr').textContent = ''; try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (e) { $('#gerr').textContent = 'Sign-in did not finish. Please try again.'; } };
onAuthStateChanged(auth, async u => {
  unsubs.forEach(f => f()); unsubs = [];
  if (!u) { role = null; $('#gate').hidden = false; $('#app').hidden = true; $('#tabs').hidden = true; $('#testbar').hidden = true; $('#who').textContent = ''; return; }
  const hsh = await sha((u.email || '').toLowerCase());
  role = hsh === PAYTON_HASH ? 'payton' : hsh === PARENT_HASH ? 'parent' : null;
  if (!role) { await signOut(auth); $('#gerr').textContent = 'This app is private. That Google account does not have access.'; return; }
  uid = u.uid;
  $('#gate').hidden = true; $('#app').hidden = false; $('#tabs').hidden = false; $('#testbar').hidden = role !== 'parent';
  $('#who').innerHTML = `<span>${role === 'parent' ? 'Parent view (full access)' : 'Signed in as Payton'}</span>${role === 'parent' ? '<button id="vas" aria-pressed="false">See Payton\'s screens</button>' : ''}<button id="out">Sign out</button>`;
  if (role === 'parent') $('#vas').onclick = () => { viewAs = !viewAs; $('#vas').setAttribute('aria-pressed', viewAs); $('#vas').textContent = viewAs ? "Back to my test view" : "See Payton's screens"; $('#testbar').textContent = viewAs ? "You are seeing Payton's progress, cards and recommendations as she sees them. Anything you record still goes to your separate test area." : "Test mode: you are signed in as the parent account. Anything you record here is saved to a separate test area and never appears in Payton's history."; route(); };
  $('#out').onclick = () => signOut(auth);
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
