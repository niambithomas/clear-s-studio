// Clear S Studio - on-device acoustic analysis (method v2).
// Measures only what the signal supports: whether a take is usable, where
// possible S-like hiss sounds are, how high-pitched ("sharpness", spectral
// centroid in Hz) and how loud each one is. It does not judge accuracy,
// tongue position, airflow or lisp type.

export const METHOD = 'v2';

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2;
        const vr = re[q] * cr - im[q] * ci, vi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - vr; im[q] = im[p] - vi; re[p] += vr; im[p] += vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

export const pct = (a, p) => {
  if (!a.length) return 0;
  const s = Float64Array.from(a).sort();
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
export const median = a => pct(a, 0.5);
const db = v => 20 * Math.log10(Math.max(v, 1e-9));

// Per-frame features shared by recording analysis and the live meter.
export function frameFeatures(td, spec, sr, bin) {
  let e = 0, z = 0;
  for (let i = 0; i < td.length; i++) { e += td[i] * td[i]; if (i && (td[i] >= 0) !== (td[i - 1] >= 0)) z++; }
  const k0 = Math.round(300 / bin), k1 = Math.round(1000 / bin), k3 = Math.round(3000 / bin);
  const k12 = Math.min(spec.length - 1, Math.round(12000 / bin));
  let tot = 0, hf = 0, num = 0, den = 0;
  for (let k = k0; k < spec.length; k++) {
    const p = spec[k]; tot += p; if (k >= k3) hf += p;
    if (k >= k1 && k <= k12) { num += p * k * bin; den += p; }
  }
  return { rms: Math.sqrt(e / td.length), zhz: z / td.length * sr / 2, hf: tot ? hf / tot : 0, sharp: den ? num / den : 0 };
}

export function analyzeSignal(x, sr, opts = {}) {
  const { expected = null, minDur = 0.05, from = 0, to = null } = opts;
  const a = Math.max(0, Math.floor(from * sr)), b = Math.min(x.length, to == null ? x.length : Math.floor(to * sr));
  const N = 1024, H = 512, bin = sr / N;
  const win = new Float64Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
  const re = new Float64Array(N), im = new Float64Array(N), spec = new Float64Array(N / 2), td = new Float32Array(N);
  const F = [];
  for (let s = a; s + N <= b; s += H) {
    for (let i = 0; i < N; i++) { td[i] = x[s + i]; re[i] = x[s + i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) spec[k] = re[k] * re[k] + im[k] * im[k];
    F.push(frameFeatures(td, spec, sr, bin));
  }
  const dur = (b - a) / sr;
  const base = { method: METHOD, dur, expected, candidates: [], found: 0, env: [] };
  if (F.length < 4) return { ...base, outcome: 'unable', reason: 'short' };

  const rms = F.map(f => f.rms), floor = pct(rms, 0.1), loud = pct(rms, 0.98);
  const env = []; const per = Math.max(1, Math.floor(F.length / 120));
  for (let i = 0; i < F.length; i += per) { let m = 0; for (let j = i; j < Math.min(F.length, i + per); j++) m = Math.max(m, F[j].rms); env.push(loud ? m / loud : 0); }
  base.env = env;
  const levelDb = db(loud), snrDb = db(loud) - db(floor);
  base.levelDb = Math.round(levelDb); base.snrDb = Math.round(snrDb);

  // Quality gates. Any failure means the take cannot be evaluated.
  if (loud < 0.003) return { ...base, outcome: 'unable', reason: 'quiet' };          // below about -50 dBFS
  const speechThr = Math.max(floor * 4, loud * 0.05);
  const speechSec = rms.filter(r => r > speechThr).length * H / sr;
  if (speechSec < 0.25) return { ...base, outcome: 'unable', reason: 'nospeech' };
  if (snrDb < 12) return { ...base, outcome: 'unable', reason: 'noise' };

  // Possible S-like hiss: energetic, noisy, mostly above 3 kHz.
  const isHiss = f => f.rms > Math.max(floor * 3, loud * 0.01) && f.zhz > 2500 && f.hf > 0.45;
  const minF = Math.max(2, Math.ceil(minDur * sr / H));
  const segs = []; let st = -1, gap = 0;
  for (let i = 0; i <= F.length; i++) {
    const on = i < F.length && isHiss(F[i]);
    if (on) { if (st < 0) st = i; gap = 0; }
    else if (st >= 0 && (++gap > 1 || i === F.length)) { const e = i - gap; if (e - st + 1 >= minF) segs.push([st, e]); st = -1; gap = 0; }
  }
  const cands = segs.map(([s, e]) => {
    let w = 0, c = 0, r = 0;
    for (let i = s; i <= e; i++) { const q = F[i].rms ** 2; w += q; c += q * F[i].sharp; r += F[i].rms; }
    r /= (e - s + 1);
    return { t0: from + s * H / sr, t1: from + (e + 1) * H / sr + N / sr, sharp: Math.round(w ? c / w : 0), rel: Math.round(db(r) - db(loud)) };
  });
  const found = cands.length;
  let outcome;
  if (!found) return { ...base, outcome: 'unable', reason: 'notarget' };
  if (expected == null) outcome = 'usable';
  else outcome = found === expected ? 'usable' : 'partial';
  return {
    ...base, outcome, found, candidates: cands,
    quiet: levelDb < -35,
    sharp: Math.round(median(cands.map(c => c.sharp))),
    rel: Math.round(median(cands.map(c => c.rel)))
  };
}

export function outcomeMessage(r) {
  if (r.outcome === 'unable') {
    const why = { quiet: 'The recording was silent or too quiet.', nospeech: 'Very little speech was detected.', noise: 'Background noise was too close to the level of your voice.', notarget: 'No reliable S-like sounds were detected.', short: 'The recording was too short.' }[r.reason] || '';
    return { title: "I couldn't evaluate this take.", body: 'Check your microphone, then try again. ' + why };
  }
  if (r.expected == null) return { title: `We found ${r.found} possible S sound${r.found === 1 ? '' : 's'} you can replay.`, body: r.quiet ? 'This recording was quiet, so some sounds may have been missed.' : '' };
  if (r.outcome === 'usable') return { title: `This card contains ${r.expected} target sounds. We found ${r.found} possible S sounds you can replay.`, body: r.quiet ? 'This recording was quiet, so measurements are less reliable.' : '' };
  if (r.found < r.expected) return { title: `This card contains ${r.expected} target sounds. We found ${r.found} possible S sounds you can replay.`, body: 'The others were not detected clearly enough to measure. That is not the same as a pronunciation error.' };
  return { title: `This card contains ${r.expected} target sounds. We found ${r.found} possible S-like sounds you can replay.`, body: 'Some of these may be other sounds, such as breaths or the hiss in T or K.' };
}

// Encode a mono slice as 16-bit WAV for keeping a selection of a longer clip.
export function encodeWav(x, sr, from = 0, to = null) {
  const a = Math.floor(from * sr), b = Math.min(x.length, to == null ? x.length : Math.floor(to * sr)), n = Math.max(0, b - a);
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, x[a + i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: 'audio/wav' });
}
