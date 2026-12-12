[# Image Converter Pro (v2.0)

Privacy-first, 100% browser-side image converter supporting 20+ input formats (including iOS 18+ HEIC/HEIF) and 17 output formats with zero uploads.
SS
## Quick Start

Because the app uses native ES Modules (`<script type="module">`), serve the folder with any local static server (rather than double-clicking `index.html` over `file://`):

```bash
# Option 1: Node
npx serve .

# Option 2: Python 3
python3 -m http.server 8080
```

Then open `http://localhost:8080` (or the URL printed by `serve`).

## Production Tailwind CSS Build

A working `dist/styles.css` is pre-included so the site renders immediately. Whenever you edit utility classes in `index.html` or `js/*.js`, rebuild a purged, minified production CSS bundle with:

```bash
npm install
npm run build:css
```

## Architecture & Reliability Upgrades

- `js/converter-engine.js` — Strict `canvas.toBlob()` MIME verification with lazy WebAssembly fallbacks (`@jsquash/avif`, `@jsquash/webp`), binary header pre-decode 50 MP / 100 MB pixel budget checks, explicit `null`-blob memory guards, strictly sequential batch loop, per-row `try...catch` error states, and centralized `URL.revokeObjectURL()` tracking.
- `js/heic-decoder.js` — ISO-BMFF `ftyp` sniffer, native Safari fast path, and lazy-loaded `libheif-js@1.23.5` WASM decoder for iOS 18+ HEIC compatibility.
- `js/zip-stream.js` — Streaming ZIP and Favicon Pack generator using `JSZip.generateInternalStream()`.
- `js/formats.js` — Offline pure-JS encoders/decoders for BMP, TGA, ICO, QOI, PPM, PGM, PBM, TIFF, GIF89a, SVG, PDF, and Base64.
](https://github.com/mailashsoni-ops/Image.converter)
