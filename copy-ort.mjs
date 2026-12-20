// Copies the ONNX Runtime WASM files next to the app so NOTHING is loaded from a CDN.
import { mkdir, copyFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const candidates = [
  'node_modules/onnxruntime-web/dist',
  'node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist',
  'node_modules/@huggingface/transformers/dist'
];
await mkdir('public/ort', { recursive: true });
let copied = 0;
for (const dir of candidates) {
  if (!existsSync(dir)) continue;
  for (const f of await readdir(dir)) {
    if (/^ort-wasm.*\.(wasm|mjs)$/.test(f)) {
      await copyFile(`${dir}/${f}`, `public/ort/${f}`);
      copied++;
    }
  }
}
if (!copied) {
  console.error('No ort-wasm files found. Run "npm install" first.');
  process.exit(1);
}
console.log(`Copied ${copied} ONNX runtime files to public/ort`);
