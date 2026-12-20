// Runs Whisper fully in the browser/WebView (WASM). Model + runtime are local files. No network.
import { pipeline, env } from '@huggingface/transformers';

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = '/models/';
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = '/ort/';
env.backends.onnx.wasm.numThreads = 1; // WebViews are not cross-origin isolated

const SR = 16000;
const MAX = 30 * SR;
const SNAP = 3 * SR;

let asr = null;
let loaded = null;

async function load(model) {
  if (asr && loaded === model) return;
  postMessage({ type: 'status', text: 'Loading model…' });
  asr = await pipeline('automatic-speech-recognition', model, { dtype: 'q8', device: 'wasm' });
  loaded = model;
}

// Cut into <=30s windows, snapping each cut to the quietest spot so words are not split.
function windows(a) {
  const out = [];
  let s = 0;
  while (s < a.length) {
    let e = Math.min(s + MAX, a.length);
    if (e < a.length) {
      let best = e, bestE = Infinity;
      for (let p = e - SNAP; p <= e - 1600; p += 800) {
        let sum = 0;
        for (let i = p; i < p + 1600; i += 4) sum += a[i] * a[i];
        if (sum < bestE) { bestE = sum; best = p + 800; }
      }
      e = best;
    }
    out.push([s, e]);
    s = e;
  }
  return out;
}

const rms = (a) => {
  let s = 0;
  for (let i = 0; i < a.length; i += 8) s += a[i] * a[i];
  return Math.sqrt(s / (a.length / 8 || 1));
};

async function run({ model, audio, language }) {
  await load(model);
  const wins = windows(audio);
  const segments = [];
  for (let i = 0; i < wins.length; i++) {
    const [s, e] = wins[i];
    const chunk = audio.subarray(s, e);
    postMessage({ type: 'progress', done: i, total: wins.length, text: `Transcribing ${i + 1} / ${wins.length}…` });
    if (rms(chunk) < 0.003) continue; // silence: skip, avoids hallucinated text
    const opts = { task: 'transcribe', return_timestamps: true };
    if (language) opts.language = language;
    const out = await asr(chunk, opts);
    const base = s / SR;
    const winEnd = e / SR;
    for (const c of out.chunks || []) {
      const text = (c.text || '').trim();
      if (!text) continue;
      const st = base + (c.timestamp?.[0] ?? 0);
      const en = c.timestamp?.[1] != null ? base + c.timestamp[1] : winEnd;
      segments.push({ start: st, end: Math.min(Math.max(en, st + 0.3), winEnd + 0.5), text });
    }
  }
  // drop runaway repeats (a known Whisper artefact)
  const clean = [];
  let rep = 0;
  for (const s of segments) {
    const prev = clean[clean.length - 1];
    if (prev && prev.text.toLowerCase() === s.text.toLowerCase()) { if (++rep >= 2) continue; } else rep = 0;
    clean.push(s);
  }
  postMessage({ type: 'progress', done: wins.length, total: wins.length, text: 'Done' });
  postMessage({ type: 'result', segments: clean });
}

self.onmessage = async (e) => {
  try {
    if (e.data.type === 'run') await run(e.data);
  } catch (err) {
    postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
