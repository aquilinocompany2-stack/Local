export function splitText(text, max) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (t.length > max && cur) { out.push(cur); cur = w; } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
}

// Turns Whisper segments into short, readable captions; time is shared by character count.
export function buildCaptions(segs, max = 32) {
  const res = [];
  for (const s of segs) {
    const parts = splitText(s.text || '', max);
    if (!parts.length) continue;
    const total = parts.reduce((a, p) => a + p.length, 0);
    const dur = Math.max(0.3, s.end - s.start);
    let t = s.start;
    parts.forEach((p) => {
      const d = (dur * p.length) / total;
      res.push({ start: +t.toFixed(2), end: +(t + d).toFixed(2), text: p });
      t += d;
    });
  }
  return res;
}

const pad = (n, l = 2) => String(n).padStart(l, '0');
export function fmtTime(sec, sep = ',') {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)}${sep}${pad(ms % 1000, 3)}`;
}

export function toSRT(caps) {
  return caps.map((c, i) => `${i + 1}\n${fmtTime(c.start)} --> ${fmtTime(c.end)}\n${c.text}\n`).join('\n');
}

export function toVTT(caps) {
  return 'WEBVTT\n\n' + caps.map((c) => `${fmtTime(c.start, '.')} --> ${fmtTime(c.end, '.')}\n${c.text}\n`).join('\n');
}
