# ⚡ Media Converter Pro

**Convert Images, Videos, and Audio right in your browser — 100+ output formats, zero server uploads, 100% private.**

No installs. No accounts. No upload queues. Every file is decoded, transformed, and converted **locally on your device**.

[![Live Demo](https://img.shields.io/badge/▶_Open_Live_Converter-Try_it_Now-success?style=for-the-badge&logo=google-chrome&logoColor=white)](https://mailashsoni-ops.github.io/Image.converter/)
[![GitHub Pages](https://img.shields.io/badge/Hosted_on-GitHub_Pages-4f46e5?style=for-the-badge&logo=github)](https://mailashsoni-ops.github.io/Image.converter/)
[![Zero Uploads](https://img.shields.io/badge/Privacy-100%25_Client--Side-047857?style=for-the-badge)](https://mailashsoni-ops.github.io/Image.converter/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](https://opensource.org/licenses/MIT)

---

## ✨ Highlights

| Feature | What It Does |
|---|---|
| 🖼️ **3-in-1 Mode Switcher** | Switch between **Image** (default), **Video**, and **Audio** modes in one click. |
| 📤 **102 Output Formats** | **48** Image · **28** Video · **26** Audio — all real, spec-compliant encoders (no fake renamed files). |
| 🔓 **Unrestricted Uploads** | No file-picker `accept` filter and no artificial 50 MP / 100 MB upload cap. Ultra-large images auto-scale only if needed to fit browser canvas limits. |
| 🎯 **Smart Defaults** | Opens directly in **Image → JPG @ 100% Quality**. |
| 🤖 **Smart Auto-Mode Detection** | Drop a video or audio file into an empty Image queue and it automatically switches to Video or Audio mode (drop a video in Audio mode to extract its audio). |
| ⚡ **Quick Chips & Live Search** | One-click popular format pills (including a **`→ MP3`** audio-extract shortcut in Video mode) plus an instant search filter across all formats. |
| 🎛️ **Quality Presets** | `60%` · `80%` · `90%` · `100%` chips alongside a precision slider with contextual hints (detail / bitrate / approx `kbps`). |
| 📥 **Drop Anywhere + Paste** | Full-window drag-and-drop overlay, `+ Add more` queue button, and `Ctrl+V` / `Cmd+V` clipboard paste. |
| 🛑 **Cancel & Retry Failed** | Stop Image batches or terminate FFmpeg Video/Audio jobs mid-run, and retry only failed items in one click. |
| 📦 **Streaming Batch ZIP** | Converts strictly one file at a time for low memory usage, shows total size savings, and streams 2+ outputs into a single `.zip`. |
| 🛡️ **Strict Format Verification** | Verifies real MIME output from `canvas.toBlob`, falls back to WebAssembly (`@jsquash/avif`, `@jsquash/webp`), and never silently saves a renamed PNG. |
| 🌙 **Polished Accessible UI** | Light & Dark mode, font size scaling (`A-` / `A` / `A+`), keyboard shortcut (`Ctrl/Cmd + Enter`), and mobile sticky action bar. |

---

## 🚀 Quick Start (How to Use)

1. **Open the App** (see [Run Locally](#-run-locally) below or the [Live Demo](https://mailashsoni-ops.github.io/Image.converter/)).
2. **Choose a Mode** at the top: **Image** (default), **Video**, or **Audio**.
3. **Add Files** — drag & drop anywhere on the page, click **Browse Files**, or press **`Ctrl+V`** to paste from clipboard.
4. **Pick an Output Format** — click a popular format chip, type in the search box, or choose from the grouped dropdown.
5. **Adjust Settings (Optional)** — pick a quality preset (`60%`–`100%`), or switch to **Advanced** for resizing, auto-trim, target KB, filters, watermarks, filename prefix, and ZIP export.
6. **Convert** — click **Convert** (or press **`Ctrl+Enter` / `Cmd+Enter`**).
7. **Download** — files save automatically (individually or bundled into a streamed `.zip` archive).

---

## 📦 Supported Formats

### 🖼️ Image Mode — 48 Output Formats (Pure Browser JS / WASM)

| Category | Formats |
|---|---|
| **Web & Photos** | `JPG` *(default)*, `JPEG`, `JFIF`, `PJPEG`, `PNG`, `WEBP`, `AVIF`, `JXL` *(lazy WASM)*, `GIF` *(GIF89a)* |
| **Photoshop & Layered** | `PSD` (v1), `PSB` (v2 Large Document), `ORA` *(OpenRaster ZIP)* |
| **Documents, Vector & Print** | `PDF`, `AI` *(PDF-compatible wrapper)*, `SVG`, `SVGZ` *(gzipped SVG)*, `EPS`, `EPSF`, `PS` *(PostScript Level 2/3)*, `TIFF`, `TIF` |
| **Icons & Web Assets** | `ICO`, `CUR`, **Favicon Pack (`.zip`)**, **Base64 (`.txt`)** |
| **Bitmap, Texture & HDR** | `BMP`, `DIB`, `TGA`, `QOI`, `DDS` *(uncompressed 32-bit)*, `HDR`, `RGBE` *(Radiance)*, `PCX`, `SGI`, `RGB`, `RAS` *(Sun Raster)* |
| **Netpbm, X11 & Mobile** | `PPM`, `PNM`, `PGM`, `PBM`, `PAM`, `WBMP`, `XBM`, `XPM` |
| **Scientific & GIS** | `FITS`, `FIT`, `NRRD` *(raw uint8)*, `ASC` *(ESRI ASCII Elevation Grid)* |

#### Additional Image **Input-Only** Support
- **Adobe Photoshop (`PSD` / `PSB`):** Memory-efficient `file.slice()` parser that skips large Layer & Mask sections without loading them into RAM; supports Raw, RLE/PackBits, and ZIP (including 8-bit & 16-bit predictor) compression across RGB, CMYK, Indexed, Grayscale, and Bitmap modes at 1/8/16/32-bit depth.
- **Camera RAW** (`RAW`, `DNG`, `CR2`, `CR3`, `CRW`, `NEF`, `NRW`, `ARW`, `SRF`, `SR2`, `ORF`, `RW2`, `RAF`, `PEF`, `SRW`, `GPR`, `3FR`, `FFF`, `IIQ`, `RWL`, `X3F`, `ERF`, `MRW`, `DCR`, `KDC`): Extracts the largest readable embedded JPEG preview inside the file.
- **ZIP Editor Containers** (`KRA`, `SKETCH`, `FIG`, `VSDX`, `IDML`): Extracts embedded merged/preview PNG or JPEG via `JSZip`.
- **Documents & Medical:** `PDF` / PDF-compatible `AI` (renders page 1 via lazy-loaded `pdfjs-dist`), `DCM` / `DICOM` (uncompressed 8/16-bit, explicit & implicit VR).
- **Phone & Modern Web:** `HEIC` / `HEIF` (iOS 18+ via native decode or lazy `libheif-js@1.23.5` WASM), `APNG` (first frame).
- **Magic-Byte Detection:** Correctly decodes renamed or extensionless `PSD`/`PSB`, `QOI`, `PNM`, `TIFF`, `PAM`, `DDS`, `SGI`, `RAS`, `HDR`, `FITS`, `NRRD`, `DICOM`, `SVGZ`, `JXL`, `HEIC`, and `PDF` files.

---

### 🎬 Video Mode — 28 Output Formats (FFmpeg.wasm)

> Powered by lazy-loaded single-threaded **`@ffmpeg/ffmpeg@0.12.10` + `@ffmpeg/core@0.12.10`** — runs entirely in the browser with no `SharedArrayBuffer` / COOP / COEP headers required.

| Category | Formats |
|---|---|
| **Modern Video** | `MP4` *(default, H.264/AAC + faststart)*, `MKV`, `WEBM` *(VP8/Vorbis)*, `MOV`, `M4V`, `QT` |
| **Classic & Broadcast** | `AVI`, `WMV`, `ASF`, `FLV`, `F4V`, `SWF`, `OGV`, `OGG` |
| **MPEG, DVD & Mobile** | `MPG`, `MPEG`, `MPE`, `MPV`, `M2V`, `VOB`, `TS`, `MTS`, `M2TS`, `3GP`, `3G2` |
| **Professional & Raw** | `MXF`, `ROQ`, `YUV` *(raw YUV420p)* |

---

### 🎵 Audio Mode — 26 Output Formats (FFmpeg.wasm)

Drop any audio file **or** any video file to extract its audio track directly.

| Category | Formats |
|---|---|
| **Popular Audio** | `MP3` *(default)*, `WAV`, `M4A`, `AAC`, `FLAC`, `OGG`, `OGA`, `OPUS` |
| **Lossless & Studio** | `ALAC` *(`.m4a`)*, `AIFF`, `AIF`, `AIFC`, `CAF`, `WV` *(WavPack)*, `MKA`, `PCM` *(raw s16le)* |
| **Legacy, Surround & Voice** | `WMA`, `AC3`, `DTS`, `AU`, `SND`, `VOC`, `AMR`, `AWB`, `GSM`, `MP2` |

---

### Honest Compatibility Notes (Not Supported Pure Client-Side)

Because this app verifies real output formats and never renames a PNG/MP4 to fake an unsupported extension, the following proprietary, closed, or native-only formats require a backend server (e.g. ImageMagick, LibRaw, GDAL, LibreOffice, or vendor SDKs):

- **Proprietary Vector / CAD / Editor output:** `CDR`, `WMF`, `EMF`, `CGM`, `DXF`, `DWG`, `VSD`, `XCF`, `AFPHOTO`, `AFDESIGN`, `PDN`, `SAI`, `CLIP`, `INDD`, `CPT`, `PXD`, `ASE`, `ASEPRITE` (and *output* for `KRA`, `SKETCH`, `FIG`, `VSDX`, `IDML`)
- **Heavy / Legacy Image codecs:** `JP2`, `J2K`, `JPF`, `JPX`, `JPM`, `JXR`, `HDP`, `WDP`, `BPG`, `EXR` *(OpenEXR)*, `IFF`, `ILBM`, `PICT`, `PCT`, `FLIF`, `MNG`, `ECW`, `SID`, `DEM`, `GRD`, plus *output* for `HEIC`/`HEIF`, `DICOM`, `APNG`, and Camera RAW
- **Non-FFmpeg Audio/Video:** Symbolic score files (`MID`, `MIDI`, `KAR`, `RMI`), proprietary voice recorders (`DSS`, `DVF`, `MSV`), and legacy/rare containers (`RMVB`, `SVI`, `NSV`, `VIV`, `DRC`, `AMV`, `GIFV`, `APE`, `MPC`, `RA`, `RAM`)

---

## 🎛️ Advanced Image Controls

- **Resize Modes:** Keep original · Fit within max size (downscale only) · Square with white padding · Auto-trim solid background (4-corner tolerance slider)
- **Target File Size (KB):** Binary-search compression tuning for `JPG` / `JPEG` / `JFIF` / `PJPEG`, `WebP`, and `AVIF`
- **Filters & Adjustments:** Grayscale, Warm Sepia, Vivid Boost, Brightness (`50–150%`), Contrast (`50–150%`)
- **Watermarking:** Text and/or Logo image overlay (Bottom-right, Bottom-left, Center, or Diagonal Tile) with adjustable scale
- **Output Options:** Batch filename prefix, streaming ZIP toggle, and automatic EXIF/GPS metadata stripping via canvas re-encoding

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+V` / `Cmd+V` | Paste image or file from clipboard into the queue |
| `Ctrl+Enter` / `Cmd+Enter` | Start conversion when files are queued |
| `Enter` / `Space` (on drop zone) | Open file browser |

---

## 💻 Run Locally

Because the app uses native ES Modules (`<script type="module">`) and Web Workers, **serve it over HTTP(S)** — opening `index.html` directly via `file://` will trigger browser CORS restrictions (the app displays a helpful warning banner if opened via `file://`).

```bash
# 1. Clone the repository
git clone https://github.com/mailashsoni-ops/Image.converter.git
cd Image.converter

# 2. Start a local static server (pick one)
python3 -m http.server 8000
# OR
npx serve .
# OR
php -S localhost:8000

# 3. Open in your browser
# http://localhost:8000
```

> **Offline vs. Online:** Core Image conversions (JPG, PNG, WebP, BMP, DIB, TGA, ICO, CUR, QOI, PPM/PGM/PBM/PNM/PAM, TIFF, GIF, SVG, SVGZ, EPS/PS, PSD/PSB, HDR/RGBE, PCX, SGI, RAS, DDS, WBMP, XBM, XPM, FITS, NRRD, ASC, Base64) work offline once the page is loaded. Optional codecs load dynamically from CDN on first use: **HEIC** (`libheif-js`), **JXL** (`@jsquash/jxl`), **AVIF/WebP fallback** (`@jsquash/*`), **PDF input** (`pdfjs-dist`), and **Video/Audio** (`@ffmpeg/ffmpeg` + `@ffmpeg/core`, ~30 MB cached by the browser).

---

## 🗂️ Project Structure

```text
Image.converter-main/
├── index.html               # UI, mode switcher, search/chips, drag-and-drop & batch controller
├── dist/
│   └── styles.css           # Production stylesheet (light/dark design tokens)
├── src/
│   └── input.css            # Source styles
├── js/
│   ├── converter-engine.js  # Sequential image pipeline, EXIF-safe decoding, transforms, URL tracking
│   ├── formats.js           # Core encoders/decoders (BMP, TGA, ICO, QOI, PNM, TIFF, GIF89a, SVG, PDF, PSD/PSB)
│   ├── extended-formats.js  # Extended encoders/decoders (CUR, PAM, WBMP, XBM, XPM, PCX, SGI, RAS, HDR, DDS, ORA, FITS, NRRD, ASC, SVGZ, EPS/PS, JXL, DICOM, ZIP previews, PDF input, RAW previews)
│   ├── heic-decoder.js      # iOS 18+ HEIC/HEIF decoder (native fast path + libheif-js WASM)
│   ├── media-engine.js      # Single-threaded FFmpeg.wasm Video & Audio engine (same-origin Blob worker, cancel, live logs)
│   └── zip-stream.js        # Streaming ZIP & Favicon Pack builder via JSZip
├── tailwind.config.js
└── README.md
```

---

## 🔒 Privacy & Browser Limits

- **Zero uploads, zero tracking, zero analytics.** Files stay in browser memory and are released immediately after each item finishes (`canvas.width = 0`, `URL.revokeObjectURL`, `ffmpeg.deleteFile`).
- **Canvas safety limit:** Extremely large images are automatically downscaled *only* when exceeding browser canvas limits (`16,384 px` per side / `200 MP`) so the tab doesn't crash.
- **WASM memory limit:** Video/Audio processing runs in browser WebAssembly memory (~2 GB ceiling), best suited for standard clips and audio files.

---

## 🧪 Verification

Pure-JS codecs and catalogs are tested with Node syntax checks and end-to-end encode → decode round-trip checks:
- **Syntax verified** across `index.html` (inline ES module) and all 6 modules in `js/`.
- **19/19 pure-JS round-trips passing** (`QOI`, `TGA`, `PPM`, `PSD`, `PSB`, `PAM`, `PCX`, `SGI`, `RAS`, `DDS`, `FITS`, `NRRD` pixel-exact `maxDiff=0`; plus `PGM`, `PBM`, `WBMP`, `XBM`, `XPM`, `HDR`, `ASC`).
- **Binary headers verified** for `BMP`, `TIFF`, and `GIF89a`.
- **102/102 output options mapped** with zero duplicate keys or missing handlers (`48` Image · `28` Video · `26` Audio).

---

## 📄 License

Released under the [MIT License](https://opensource.org/licenses/MIT).
