# 🖼️ Image Converter Pro

**Convert any image, instantly — 20+ inputs, 17 outputs, zero uploads. All in your browser.**

No installs. No sign-ups. No files ever leave your device.

---

## 🚀 Try It Now (No Install)

**👉 [Click here to open the live Image Converter »](https://mailashsoni-ops.github.io/Image.converter/)**

Works in any modern browser — Chrome, Safari, Edge, Firefox.  
Drag & drop, paste from clipboard (Ctrl+V), or browse files.

[![Live Demo](https://img.shields.io/badge/▶_Open_Live_Converter-Try_it_Now-success?style=for-the-badge&logo=google-chrome&logoColor=white)](https://mailashsoni-ops.github.io/Image.converter/)
[![GitHub Pages](https://img.shields.io/badge/Hosted_on-GitHub_Pages-2563eb?style=for-the-badge&logo=github)](https://mailashsoni-ops.github.io/Image.converter/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](https://opensource.org/licenses/MIT)

---

## 📖 What Is This?

**Image Converter Pro** is a privacy-first, 100% client-side image conversion tool. Unlike most online converters that upload your files to a server, this app processes everything **locally in your browser** using the Canvas API and modern JavaScript. Your images never leave your device — no network requests, no server logs, no privacy concerns.

It is built for **batch work**: convert entire folders, apply filters, resize, watermark, and export as a ZIP — all without waiting for uploads or downloads.

**Perfect for:**
- Converting iPhone HEIC/HEIF photos to JPG/PNG for compatibility
- Batch-optimizing images for the web (WebP, AVIF)
- Creating favicons, PDFs, or Base64 data URIs
- Stripping EXIF/GPS metadata for privacy
- Resizing, watermarking, and filtering images in one pass

---

## ✨ Key Features

| Feature | Why It Matters |
|---|---|
| 🔒 **100% Client-Side** | Images are never uploaded. Processing happens in your browser. |
| 📥 **20+ Input Formats** | JPG, PNG, WebP, AVIF, HEIC/HEIF (iOS 18+), TIFF, SVG, GIF, TGA, QOI, BMP, and more. |
| 📤 **17 Output Formats** | WebP, AVIF, JPG, PNG, PDF, ICO, SVG, Base64, GIF, TIFF, BMP, TGA, QOI, PPM, PGM, PBM, and Favicon Pack (.zip). |
| ⚡ **Batch Processing** | Convert multiple files at once; download as individual files or a single ZIP. |
| 🎛️ **Advanced Controls** | Quality slider, target file size (KB), resize modes, auto-trim, color tolerance. |
| 🎨 **Filters & Adjustments** | Grayscale, Warm, Sepia, Vivid Boost; brightness and contrast sliders. |
| 💧 **Watermarking** | Add text or logo watermarks with position control (including tiled/diagonal). |
| 🧹 **EXIF/GPS Stripping** | Automatically remove camera and location metadata during re-encoding. |
| 🌙 **Dark Mode** | Automatically adapts to system preferences. |
| 📋 **Paste from Clipboard** | Ctrl+V to paste an image directly into the converter. |

---

## 📦 Supported Formats

### Input (20+)
JPG · PNG · WebP · AVIF · **HEIC/HEIF (iOS 18+)** · TIFF · SVG · GIF · TGA · QOI · BMP · PPM · PGM · PBM · ICO · and more.

### Output (17)
WebP · AVIF · JPG · PNG · **PDF** · ICO · **Favicon Pack (.zip)** · SVG · **Base64 (.txt)** · GIF · TIFF · BMP · TGA · QOI · PPM · PGM · PBM.

> **Tip:** Use **WebP** or **AVIF** for the smallest web-friendly files. Use **PNG** for lossless transparency. Use **JPG** for universal compatibility.

---

## 🛠️ How to Use (For Everyone)

1. **Open the App** → Go to the [Live Demo](https://mailashsoni-ops.github.io/Image.converter/) on any device.
2. **Add Images** → Drag & drop, browse files, or paste from clipboard (Ctrl+V).
3. **Choose Output Format & Settings** → Pick from 17 formats, adjust quality, resize, filters, or watermark.
4. **Convert** → Click **"Convert Images"**. Processing happens locally.
5. **Download** → Save individual files or download the entire batch as a ZIP.

---

## 🔒 Privacy & Security

- **Zero uploads.** All conversion, resizing, and filtering happens in your browser using the Canvas API.
- **No tracking, no analytics, no accounts.**
- **EXIF & GPS metadata** is stripped during re-encoding (optional toggle).
- **Works offline** once the page is loaded.

---

## 🧱 Tech Stack & Architecture

This project is built with **zero backend** and **zero build step**. It is a single-page application served as static files.

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES Modules)
- **Image Processing:** Canvas API, `createImageBitmap`, and browser-native codecs
- **HEIC/HEIF Support:** Client-side decoding (iOS 18+)
- **Batch ZIP Export:** Streaming ZIP generation in the browser
- **Hosting:** GitHub Pages

---

## 💻 Run Locally (For Developers)

Because the app uses native ES Modules (`<script type="module">`), you **must** serve it over HTTP — opening `index.html` directly via `file://` will fail due to CORS restrictions.

```bash
# 1. Clone the repository
git clone https://github.com/mailashsoni-ops/Image.converter.git
cd Image.converter

# 2. Serve locally (pick one)
npx serve .
# OR
python3 -m http.server 8000
# OR
php -S localhost:8000
