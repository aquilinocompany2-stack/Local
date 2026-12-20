# Local AutoCaption (Capacitor + Codemagic)

Auto-captions your videos **on your own device**. Speech recognition is OpenAI's open-source
Whisper model running in WebAssembly (via transformers.js). There is **no AI API, no account,
and no upload**. The model and the runtime are bundled files, and a Content-Security-Policy in the
built app blocks every request except to the app itself.

Works as a normal website (static hosting) and as an iOS / Android app through Capacitor.

## Features
- Pick a video or audio file from the device (Tagalog, English, auto-detect and more)
- Captions with timestamps, split into short readable lines (adjustable length)
- Live preview with style controls (size, position, color, uppercase)
- Edit any caption text or timing, delete lines
- Export `.srt`, `.vtt`, or a **burned-in** video (recorded locally with canvas + MediaRecorder)
- On phones, files are saved through the native share sheet (Save to Files, etc.)

## Run on your computer
```bash
npm install
npm run prepare:assets      # copies the WASM runtime and downloads the model ONCE (needs internet once)
npm run dev                 # http://localhost:5173
```
After `prepare:assets` the app needs no internet.

## Choose the model
```bash
WHISPER_MODEL=Xenova/whisper-tiny  npm run prepare:assets   # ~40 MB, fastest, weakest Tagalog
WHISPER_MODEL=Xenova/whisper-base  npm run prepare:assets   # ~80 MB, default
WHISPER_MODEL=Xenova/whisper-small npm run prepare:assets   # ~250 MB, best Tagalog, slow on phones
```
On Codemagic change `WHISPER_MODEL` in `codemagic.yaml` (`environment > vars`). Sizes are approximate.

## Build the Android app on Codemagic (free plan)
1. Push this folder to a GitHub / GitLab / Bitbucket repo (make sure `codemagic.yaml` is at the repo root).
2. In Codemagic: **Add application** > pick the repo > choose the **codemagic.yaml** option.
3. Start workflow **android-debug-apk**. It uses the free `linux_x2` instance and Java 21.
4. Download the `.apk` from the build artifacts and install it on your phone.

All steps are inline in `codemagic.yaml`; no extra scripts are needed. The workflow runs
`npx cap add android` automatically when the `android/` folder does not exist.

**iOS:** needs a Mac instance, which only some Codemagic plans include. See
`codemagic.ios.example.yaml` (unsigned simulator build, or signed TestFlight build with an Apple
Developer account). If your plan does not include macOS you will get "instance type is not
available with the current billing plan"; stay with Android.

## Locally with Capacitor
```bash
npm run build:native
npx cap add ios        # once (needs a Mac with Xcode)
npx cap add android    # once
npm run ios:open       # or android:open
```

## Notes and limits
- First transcription loads the model into memory (a few seconds). Speed depends on the phone: base
  model is roughly real-time or slower on mid-range phones because it runs on the CPU (WASM).
- Whole-file audio decoding happens in memory. Very large videos (over ~700 MB) can fail on phones;
  trim them first.
- Burn-in records in real time and needs the screen on. If it is unsupported on a device, use the `.srt`.
- Whisper can make mistakes with mixed Tagalog-English (Taglish). Use the editor to fix them.
- Hosting the website: serve the `dist/` folder from the **root** of a domain (paths are `/models/`, `/ort/`).
- If a build fails because a runtime filename changed in a newer transformers.js, check what
  `scripts/copy-ort.mjs` copied into `public/ort/`.
