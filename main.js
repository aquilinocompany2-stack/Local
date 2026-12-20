import './style.css';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { buildCaptions, toSRT, toVTT } from './captions.js';

const $ = (s) => document.querySelector(s);
const state = { file: null, url: null, raw: [], caps: [], worker: null, burning: null };

// ---------- helpers ----------
const status = (t) => ($('#status').textContent = t || '');
const setBar = (p) => { $('#progressWrap').hidden = p == null; $('#bar').style.width = `${(p || 0) * 100}%`; };
const baseName = () => (state.file?.name || 'video').replace(/\.[^.]+$/, '');

async function saveBlob(name, blob) {
  if (Capacitor.isNativePlatform()) {
    const data = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result).split(',')[1]);
      r.onerror = rej;
      r.readAsDataURL(blob);
    });
    const f = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
    await Share.share({ title: name, url: f.uri }); // opens the iOS/Android share sheet (Save to Files, etc.)
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
}

// ---------- model info ----------
(async () => {
  try {
    const m = await (await fetch('/models/manifest.json')).json();
    $('#modelinfo').textContent = 'model: ' + m.model.split('/').pop();
    state.model = m.model;
  } catch {
    $('#modelinfo').textContent = 'model missing';
    status('Model not found. Run "npm run prepare:assets" (Codemagic does this automatically).');
  }
})();

// ---------- file pick ----------
$('#file').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (!f) return;
  state.file = f;
  if (state.url) URL.revokeObjectURL(state.url);
  state.url = URL.createObjectURL(f);
  $('#fileLabel').textContent = `${f.name} (${(f.size / 1048576).toFixed(1)} MB)`;
  $('#generate').disabled = false;
  const v = $('#video');
  v.src = state.url;
  $('#previewCard').hidden = false;
  state.caps = []; renderList(); updateExportVisibility();
  if (f.size > 700 * 1048576) status('Large file: decoding the audio may run out of memory on some phones. Trim the clip if it fails.');
});

$('#maxchars').addEventListener('input', (e) => ($('#maxcharsVal').textContent = e.target.value));

// ---------- audio -> 16kHz mono ----------
async function extractAudio(file) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error('This device could not read the audio of this file. Try an MP4 (H.264/AAC) or M4A.');
  } finally {
    ctx.close?.();
  }
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  return new Float32Array(rendered.getChannelData(0));
}

function getWorker() {
  if (!state.worker) state.worker = new Worker(new URL('./whisper.worker.js', import.meta.url), { type: 'module' });
  return state.worker;
}

function transcribe(audio, language) {
  return new Promise((resolve, reject) => {
    const w = getWorker();
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'status') status(m.text);
      else if (m.type === 'progress') { setBar(m.total ? m.done / m.total : 0); status(m.text); }
      else if (m.type === 'result') resolve(m.segments);
      else if (m.type === 'error') reject(new Error(m.message));
    };
    w.onerror = (e) => reject(new Error(e.message || 'Worker failed'));
    w.postMessage({ type: 'run', model: state.model, audio, language: language || null }, [audio.buffer]);
  });
}

$('#generate').addEventListener('click', async () => {
  if (!state.file || !state.model) return;
  const btn = $('#generate');
  btn.disabled = true;
  try {
    setBar(0);
    status('Reading audio from the video…');
    const audio = await extractAudio(state.file);
    state.raw = await transcribe(audio, $('#lang').value);
    state.caps = buildCaptions(state.raw, +$('#maxchars').value);
    status(state.caps.length ? `Done: ${state.caps.length} captions.` : 'No speech was detected.');
    renderList();
    updateExportVisibility();
  } catch (err) {
    status('Error: ' + err.message);
  } finally {
    setBar(null);
    btn.disabled = false;
  }
});

$('#resplit').addEventListener('click', () => {
  state.caps = buildCaptions(state.raw, +$('#maxchars').value);
  renderList();
});

// ---------- caption list ----------
function updateExportVisibility() {
  const has = state.caps.length > 0;
  $('#editCard').hidden = !has;
  $('#exportCard').hidden = !has;
}

function renderList() {
  const list = $('#list');
  list.innerHTML = '';
  state.caps.forEach((c, i) => {
    const row = document.createElement('div');
    row.className = 'cap';
    row.innerHTML = `
      <div class="times">
        <input type="number" step="0.1" min="0" value="${c.start}" data-k="start" />
        <input type="number" step="0.1" min="0" value="${c.end}" data-k="end" />
        <button class="x" title="Delete">✕</button>
      </div>
      <textarea rows="2"></textarea>`;
    const ta = row.querySelector('textarea');
    ta.value = c.text;
    ta.addEventListener('input', () => (c.text = ta.value));
    row.querySelectorAll('input').forEach((inp) =>
      inp.addEventListener('input', () => (c[inp.dataset.k] = parseFloat(inp.value) || 0)));
    row.querySelector('.x').addEventListener('click', () => { state.caps.splice(i, 1); renderList(); updateExportVisibility(); });
    row.addEventListener('click', (e) => {
      if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
      $('#video').currentTime = c.start;
    });
    list.appendChild(row);
  });
}

// ---------- overlay ----------
const style = () => ({
  size: +$('#size').value,
  pos: $('#pos').value,
  color: $('#color').value,
  upper: $('#upper').checked
});
const textOf = (c, st) => (st.upper ? c.text.toUpperCase() : c.text);
const activeCaption = (t) => state.caps.find((c) => t >= c.start && t <= c.end);

function paintOverlay() {
  const v = $('#video'), o = $('#overlay'), st = style();
  const c = activeCaption(v.currentTime);
  o.textContent = c ? textOf(c, st) : '';
  o.style.fontSize = `${v.clientHeight * st.size / 100}px`;
  o.style.color = st.color;
  o.dataset.pos = st.pos;
  requestAnimationFrame(paintOverlay);
}
requestAnimationFrame(paintOverlay);
$('#size').addEventListener('input', (e) => ($('#sizeVal').textContent = e.target.value));

// ---------- export text ----------
$('#srt').addEventListener('click', () => saveBlob(baseName() + '.srt', new Blob([toSRT(state.caps)], { type: 'text/plain' })));
$('#vtt').addEventListener('click', () => saveBlob(baseName() + '.vtt', new Blob([toVTT(state.caps)], { type: 'text/vtt' })));

// ---------- burn-in (canvas + MediaRecorder, all local) ----------
function wrap(ctx, text, maxW) {
  const lines = [];
  let cur = '';
  for (const w of text.split(/\s+/)) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawCaption(ctx, text, W, H, st) {
  const fs = H * st.size / 100;
  ctx.font = `800 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  const lines = wrap(ctx, text, W * 0.88);
  const lh = fs * 1.2;
  const total = lines.length * lh;
  let y = st.pos === 'top' ? H * 0.1 : st.pos === 'middle' ? (H - total) / 2 : H * 0.88 - total;
  for (const line of lines) {
    ctx.lineWidth = fs * 0.2;
    ctx.strokeStyle = '#000';
    ctx.strokeText(line, W / 2, y);
    ctx.fillStyle = st.color;
    ctx.fillText(line, W / 2, y);
    y += lh;
  }
}

function pickMime() {
  const c = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return c.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}

$('#burn').addEventListener('click', async () => {
  if (!window.MediaRecorder) { $('#burnStatus').textContent = 'Burn-in is not supported on this device. Use the .SRT file instead.'; return; }
  const st = style();
  const v = document.createElement('video');
  v.src = state.url; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
  await new Promise((r, j) => { v.onloadedmetadata = r; v.onerror = j; });
  const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
  const W = Math.round(v.videoWidth * k / 2) * 2, H = Math.round(v.videoHeight * k / 2) * 2;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');

  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC();
  await ac.resume();
  const dest = ac.createMediaStreamDestination();
  ac.createMediaElementSource(v).connect(dest);
  const stream = cv.captureStream(30);
  dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));

  const mime = pickMime();
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 6_000_000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  let cancelled = false;
  const done = new Promise((r) => (rec.onstop = r));

  $('#burn').disabled = true; $('#cancel').hidden = false; $('#burnWrap').hidden = false;
  state.burning = () => { cancelled = true; v.pause(); rec.state !== 'inactive' && rec.stop(); };

  rec.start(500);
  await v.play();
  const draw = () => {
    if (v.ended || cancelled) return;
    ctx.drawImage(v, 0, 0, W, H);
    const c = activeCaption(v.currentTime);
    if (c) drawCaption(ctx, textOf(c, st), W, H, st);
    $('#burnBar').style.width = `${(v.currentTime / v.duration) * 100}%`;
    $('#burnStatus').textContent = `Recording… ${Math.round((v.currentTime / v.duration) * 100)}%`;
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  await new Promise((r) => (v.onended = r)).catch(() => {});
  if (!cancelled) rec.stop();
  await done;
  ac.close?.();
  $('#burn').disabled = false; $('#cancel').hidden = true; $('#burnWrap').hidden = true;
  if (cancelled) { $('#burnStatus').textContent = 'Cancelled.'; return; }
  const type = rec.mimeType || mime || 'video/webm';
  const ext = type.includes('mp4') ? 'mp4' : 'webm';
  $('#burnStatus').textContent = 'Saving…';
  await saveBlob(`${baseName()}-captioned.${ext}`, new Blob(chunks, { type }));
  $('#burnStatus').textContent = 'Done.';
});
$('#cancel').addEventListener('click', () => state.burning?.());
