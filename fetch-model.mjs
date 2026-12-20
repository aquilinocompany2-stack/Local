// Downloads the Whisper model ONCE (at build time) into public/models so the app ships with it.
// After that the app never needs the internet.
// Choose model:  WHISPER_MODEL=Xenova/whisper-small npm run prepare:assets
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MODEL = process.env.WHISPER_MODEL || 'Xenova/whisper-base';
const base = `https://huggingface.co/${MODEL}/resolve/main`;
const dir = `public/models/${MODEL}`;

const required = [
  'config.json', 'generation_config.json', 'preprocessor_config.json',
  'tokenizer.json', 'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'
];
const optional = [
  'added_tokens.json', 'merges.txt', 'vocab.json', 'normalizer.json',
  'special_tokens_map.json', 'quant_config.json'
];

async function exists(p) { try { return (await stat(p)).size > 0; } catch { return false; } }

async function get(file, isRequired) {
  const out = `${dir}/${file}`;
  if (await exists(out)) { console.log('have', file); return; }
  await mkdir(out.substring(0, out.lastIndexOf('/')), { recursive: true });
  const res = await fetch(`${base}/${file}`, { redirect: 'follow' });
  if (!res.ok) {
    if (isRequired) throw new Error(`Failed ${file}: HTTP ${res.status}`);
    console.log('skip (optional)', file); return;
  }
  await pipeline(Readable.fromWeb(res.body), createWriteStream(out));
  console.log('downloaded', file);
}

console.log('Model:', MODEL);
for (const f of required) await get(f, true);
for (const f of optional) await get(f, false);
await writeFile('public/models/manifest.json', JSON.stringify({ model: MODEL }));
console.log('Done. Model stored in', dir);
