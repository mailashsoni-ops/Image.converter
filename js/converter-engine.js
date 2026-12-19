// js/converter-engine.js
// Reliable sequential browser media engine:
// 1. Strict toBlob MIME verification + lazy WASM fallback (@jsquash/avif, @jsquash/webp)
// 2. Upgraded iOS 18+ HEIC decoder (libheif-js@1.23.5 WASM)
// 3. Unrestricted upload size/format support with smart resize-on-decode & sequential loop
// 4. Per-row try/catch error reporting, Object URL lifecycle tracking, streaming ZIP

import { isHeicFile, decodeHeicToCanvas } from './heic-decoder.js';
import { generateZipBlobStreamed, buildFaviconPackStreamed } from './zip-stream.js';
import {
  encodeBMP,
  encodeTGA,
  encodeICO,
  encodeQOI,
  encodePNM,
  encodeTIFF,
  encodeGIF89a,
  encodeSVG,
  encodeBase64Text,
  encodePDFSingle,
  decodeSpecialtyFileToCanvas
} from './formats.js';

// Browser canvas safety ceiling (used only to auto-scale if a canvas would exceed browser limits)
const SAFE_CANVAS_SIDE = 16384;
const SAFE_CANVAS_PIXELS = 200_000_000;

const FORMAT_LABELS = {
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/avif': 'AVIF',
  'image/gif': 'GIF',
  'image/tiff': 'TIFF',
  'image/bmp': 'BMP',
  'image/x-tga': 'TGA',
  'image/x-icon': 'ICO',
  'image/qoi': 'QOI',
  'image/x-portable-pixmap': 'PPM',
  'image/x-portable-graymap': 'PGM',
  'image/x-portable-bitmap': 'PBM',
  'image/svg+xml': 'SVG',
  'application/pdf': 'PDF',
  'favicon-pack': 'Favicon Pack',
  'text/base64': 'Base64'
};

// Lazy-loaded WASM encoder cache (only fetched if native canvas.toBlob silently falls back)
const wasmEncoders = {
  'image/avif': null,
  'image/webp': null
};

// Centralized Object URL tracker to eliminate blob URL memory leaks
const trackedUrls = new Map();

export function createTrackedUrl(id, blobOrFile) {
  revokeTrackedUrl(id);
  const url = URL.createObjectURL(blobOrFile);
  trackedUrls.set(id, url);
  return url;
}

export function revokeTrackedUrl(id) {
  const url = trackedUrls.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    trackedUrls.delete(id);
  }
}

export function revokeAllTrackedUrls() {
  for (const url of trackedUrls.values()) {
    URL.revokeObjectURL(url);
  }
  trackedUrls.clear();
}

// ============================================================================
// PRE-DECODE PIXEL BUDGET CHECK (Binary Header Parser)
// ============================================================================

async function peekImageDimensions(file) {
  try {
    const slice = await file.slice(0, 65536).arrayBuffer();
    const view = new DataView(slice);
    const bytes = new Uint8Array(slice);
    const len = bytes.length;

    // PNG
    if (len >= 24 && view.getUint32(0) === 0x89504e47) {
      return { width: view.getUint32(16), height: view.getUint32(20) };
    }
    // GIF
    if (len >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
      return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
    }
    // BMP
    if (len >= 26 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
      return { width: Math.abs(view.getInt32(18, true)), height: Math.abs(view.getInt32(22, true)) };
    }
    // QOI
    if (len >= 12 && bytes[0] === 0x71 && bytes[1] === 0x6f && bytes[2] === 0x69 && bytes[3] === 0x66) {
      return { width: view.getUint32(4, false), height: view.getUint32(8, false) };
    }
    // WebP
    if (len >= 30 && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
      const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
      if (chunk === 'VP8X') {
        return {
          width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
          height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16))
        };
      }
      if (chunk === 'VP8 ') {
        return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
      }
      if (chunk === 'VP8L') {
        const bits = view.getUint32(21, true);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
      }
    }
    // JPEG SOF markers
    if (len >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < len) {
        if (bytes[offset] !== 0xff) break;
        const marker = bytes[offset + 1];
        offset += 2;
        if (marker === 0xd9 || marker === 0xda) break;
        const segLen = view.getUint16(offset);
        const isSOF =
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf);
        if (isSOF && offset + 7 < len) {
          return { height: view.getUint16(offset + 3), width: view.getUint16(offset + 5) };
        }
        if (segLen < 2) break;
        offset += segLen;
      }
    }
    // ISO-BMFF (AVIF / HEIC) 'ispe' box
    if (len >= 20 && view.getUint32(4) === 0x66747970) {
      for (let i = 12; i < len - 16; i++) {
        if (bytes[i] === 0x69 && bytes[i + 1] === 0x73 && bytes[i + 2] === 0x70 && bytes[i + 3] === 0x65) {
          const w = view.getUint32(i + 8);
          const h = view.getUint32(i + 12);
          if (w > 0 && h > 0 && w < 100000 && h < 100000) return { width: w, height: h };
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

// No hard file size or pixel rejection; dims are used only for resize-on-decode optimization

// ============================================================================
// STRICT FORMAT VERIFICATION + WASM FALLBACK
// ============================================================================

function normalizeMime(mime) {
  const lower = String(mime || '').toLowerCase().trim();
  return lower === 'image/jpg' ? 'image/jpeg' : lower;
}

async function encodeViaWasmFallback(canvas, requestedMime, quality) {
  const ctx = canvas.getContext('2d');
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const q100 = Math.max(1, Math.min(100, Math.round(quality * 100)));

  if (requestedMime === 'image/avif') {
    if (!wasmEncoders['image/avif']) {
      wasmEncoders['image/avif'] = await import('https://esm.sh/@jsquash/avif@1.3.0');
    }
    const buf = await wasmEncoders['image/avif'].encode(imageData, { quality: q100 });
    return new Blob([buf], { type: 'image/avif' });
  }
  if (requestedMime === 'image/webp') {
    if (!wasmEncoders['image/webp']) {
      wasmEncoders['image/webp'] = await import('https://esm.sh/@jsquash/webp@1.4.0');
    }
    const buf = await wasmEncoders['image/webp'].encode(imageData, { quality: q100 });
    return new Blob([buf], { type: 'image/webp' });
  }
  return null;
}

export async function encodeCanvasVerified(canvas, requestedMime, quality = 0.85) {
  const targetMime = normalizeMime(requestedMime);
  const formatLabel = FORMAT_LABELS[targetMime] || targetMime.replace('image/', '').toUpperCase();

  const blob = await new Promise((resolve) => {
    canvas.toBlob((result) => resolve(result), targetMime, quality);
  });

  // Explicit null check for canvas memory limit failure
  if (!blob) {
    throw new Error(
      `Browser memory limit reached while encoding ${formatLabel} (canvas returned null). Please resize the image or close other tabs.`
    );
  }

  // Strict MIME check prevents silent PNG fallback
  const actualMime = normalizeMime(blob.type);
  if (actualMime !== targetMime) {
    if (targetMime === 'image/avif' || targetMime === 'image/webp') {
      try {
        const wasmBlob = await encodeViaWasmFallback(canvas, targetMime, quality);
        if (wasmBlob && normalizeMime(wasmBlob.type) === targetMime) {
          return wasmBlob;
        }
      } catch (wasmErr) {
        console.warn(`WASM encoder fallback failed for ${formatLabel}:`, wasmErr);
      }
    }
    throw new Error(
      `Your browser cannot encode ${formatLabel} natively. The conversion has failed. Please try a different format or use a browser that supports ${formatLabel}.`
    );
  }

  return blob;
}

// ============================================================================
// IMAGE TRANSFORMS (Auto-Trim, Resize, Pad, Filters, Watermark, Target KB)
// ============================================================================

function releaseCanvas(canvas) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

function autoTrim4Corners(canvas, tolerance = 18) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const d = ctx.getImageData(0, 0, w, h).data;
  const corners = [
    0,
    (w - 1) * 4,
    (h - 1) * w * 4,
    ((h - 1) * w + (w - 1)) * 4
  ];
  const bg = corners.map((idx) => [d[idx], d[idx + 1], d[idx + 2], d[idx + 3]]);

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const isBg = bg.some(([r, g, b, a]) =>
        Math.abs(d[i] - r) <= tolerance &&
        Math.abs(d[i + 1] - g) <= tolerance &&
        Math.abs(d[i + 2] - b) <= tolerance &&
        Math.abs(d[i + 3] - a) <= tolerance
      );
      if (!isBg) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX >= minX && maxY >= minY) {
    const cw = maxX - minX + 1, ch = maxY - minY + 1;
    if (cw === w && ch === h) return canvas;
    const out = document.createElement('canvas');
    out.width = cw; out.height = ch;
    out.getContext('2d').drawImage(canvas, minX, minY, cw, ch, 0, 0, cw, ch);
    releaseCanvas(canvas);
    return out;
  }
  return canvas;
}

function applyTransforms(sourceCanvas, options, logoImg) {
  let canvas = sourceCanvas;

  // 1. Auto-Trim
  if (options.resizeMode === 'trim') {
    canvas = autoTrim4Corners(canvas, options.colorTolerance ?? 18);
  }

  // 2. Resize (downscale only) or Square Padding
  const maxSize = Math.max(16, Number(options.maxSize) || 1600);
  if (options.resizeMode === 'resize') {
    const scale = Math.min(1, maxSize / canvas.width, maxSize / canvas.height);
    if (scale < 1) {
      const next = document.createElement('canvas');
      next.width = Math.max(1, Math.round(canvas.width * scale));
      next.height = Math.max(1, Math.round(canvas.height * scale));
      const ctx = next.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, next.width, next.height);
      releaseCanvas(canvas);
      canvas = next;
    }
  } else if (options.resizeMode === 'pad') {
    const side = Math.min(maxSize, Math.max(canvas.width, canvas.height));
    const scale = Math.min(1, side / canvas.width, side / canvas.height);
    const next = document.createElement('canvas');
    next.width = side; next.height = side;
    const ctx = next.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, side, side);
    const dw = Math.round(canvas.width * scale);
    const dh = Math.round(canvas.height * scale);
    ctx.drawImage(canvas, Math.round((side - dw) / 2), Math.round((side - dh) / 2), dw, dh);
    releaseCanvas(canvas);
    canvas = next;
  }

  // 3. Filters & Adjustments
  const filterParts = [];
  if (options.filterPreset === 'grayscale') filterParts.push('grayscale(100%)');
  if (options.filterPreset === 'sepia') filterParts.push('sepia(85%)');
  if (options.filterPreset === 'vivid') filterParts.push('saturate(135%) contrast(108%)');
  if (options.brightness && options.brightness !== 100) filterParts.push(`brightness(${options.brightness}%)`);
  if (options.contrast && options.contrast !== 100) filterParts.push(`contrast(${options.contrast}%)`);

  if (filterParts.length > 0) {
    const filtered = document.createElement('canvas');
    filtered.width = canvas.width;
    filtered.height = canvas.height;
    const ctx = filtered.getContext('2d');
    ctx.filter = filterParts.join(' ');
    ctx.drawImage(canvas, 0, 0);
    releaseCanvas(canvas);
    canvas = filtered;
  }

  // 4. Watermark (Text and/or Logo)
  const hasText = Boolean(options.wmText);
  const hasLogo = Boolean(logoImg);
  if (hasText || hasLogo) {
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.globalAlpha = 0.65;
    const pad = Math.max(14, Math.round(canvas.width * 0.03));

    if (hasLogo) {
      const targetW = Math.max(24, Math.round(canvas.width * (options.logoScale || 0.2)));
      const targetH = Math.round((logoImg.height / logoImg.width) * targetW);
      if (options.wmPosition === 'tile') {
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(-Math.PI / 6);
        const stepX = targetW + pad * 2;
        const stepY = targetH + pad * 2;
        for (let y = -canvas.height; y < canvas.height; y += stepY) {
          for (let x = -canvas.width; x < canvas.width; x += stepX) {
            ctx.drawImage(logoImg, x, y, targetW, targetH);
          }
        }
      } else {
        let x = canvas.width - targetW - pad;
        let y = canvas.height - targetH - pad;
        if (options.wmPosition === 'bl') x = pad;
        if (options.wmPosition === 'center') {
          x = Math.round((canvas.width - targetW) / 2);
          y = Math.round((canvas.height - targetH) / 2);
        }
        ctx.drawImage(logoImg, x, y, targetW, targetH);
      }
    }

    if (hasText) {
      const fontSize = Math.max(16, Math.round(canvas.width * 0.04));
      ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.1));
      const metrics = ctx.measureText(options.wmText);
      const textW = metrics.width;
      if (options.wmPosition === 'tile') {
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(-Math.PI / 6);
        const stepX = textW + pad * 3;
        const stepY = fontSize * 3;
        for (let y = -canvas.height; y < canvas.height; y += stepY) {
          for (let x = -canvas.width; x < canvas.width; x += stepX) {
            ctx.strokeText(options.wmText, x, y);
            ctx.fillText(options.wmText, x, y);
          }
        }
      } else {
        let x = canvas.width - textW - pad;
        let y = canvas.height - pad;
        if (options.wmPosition === 'bl') x = pad;
        if (options.wmPosition === 'center') {
          x = Math.round((canvas.width - textW) / 2);
          y = Math.round((canvas.height + fontSize) / 2);
        }
        ctx.strokeText(options.wmText, x, y);
        ctx.fillText(options.wmText, x, y);
      }
    }
    ctx.restore();
  }

  // 5. White fill for opaque formats (prevents black transparency on JPG/BMP/PDF/PPM)
  const opaqueTargets = new Set([
    'image/jpeg', 'image/bmp', 'application/pdf',
    'image/x-portable-pixmap', 'image/x-portable-graymap', 'image/x-portable-bitmap'
  ]);
  if (opaqueTargets.has(options.format)) {
    const opaque = document.createElement('canvas');
    opaque.width = canvas.width;
    opaque.height = canvas.height;
    const ctx = opaque.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, opaque.width, opaque.height);
    ctx.drawImage(canvas, 0, 0);
    releaseCanvas(canvas);
    canvas = opaque;
  }

  return canvas;
}

async function encodeWithTargetSize(canvas, format, defaultQuality, targetKb) {
  const lossy = format === 'image/jpeg' || format === 'image/webp' || format === 'image/avif';
  if (!lossy || !targetKb || targetKb <= 0) {
    return encodeCanvasVerified(canvas, format, defaultQuality);
  }

  const limitBytes = targetKb * 1024;
  let low = 0.1, high = 0.96, bestBlob = null;

  for (let iter = 0; iter < 6; iter++) {
    const mid = Number(((low + high) / 2).toFixed(3));
    const candidate = await encodeCanvasVerified(canvas, format, mid);
    if (candidate.size <= limitBytes) {
      bestBlob = candidate;
      low = mid;
    } else {
      if (!bestBlob || candidate.size < bestBlob.size) bestBlob = candidate;
      high = mid;
    }
  }
  return bestBlob;
}

async function decodeViaImageElement(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unsupported or unreadable file format: "${file.name}".`));
      el.src = url;
    });
    const w = img.naturalWidth || img.width || 1024;
    const h = img.naturalHeight || img.height || 1024;
    const scale = Math.min(1, SAFE_CANVAS_SIDE / w, SAFE_CANVAS_SIDE / h, Math.sqrt(SAFE_CANVAS_PIXELS / (w * h)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function decodeFileToCanvas(file, options = {}) {
  if (await isHeicFile(file)) {
    return decodeHeicToCanvas(file);
  }

  // Try specialty decoders (QOI, PNM, TGA, TIFF) first when applicable
  const specialty = await decodeSpecialtyFileToCanvas(file);
  if (specialty) return specialty;

  // Determine if we can resize-on-decode for huge images to keep memory low
  const dims = await peekImageDimensions(file);
  const bitmapOpts = { imageOrientation: 'from-image' };
  if (dims && dims.width > 0 && dims.height > 0) {
    let targetScale = 1;
    if (options.resizeMode === 'resize' && options.maxSize) {
      targetScale = Math.min(targetScale, options.maxSize / dims.width, options.maxSize / dims.height);
    }
    targetScale = Math.min(
      targetScale,
      SAFE_CANVAS_SIDE / dims.width,
      SAFE_CANVAS_SIDE / dims.height,
      Math.sqrt(SAFE_CANVAS_PIXELS / (dims.width * dims.height))
    );
    if (targetScale < 1) {
      bitmapOpts.resizeWidth = Math.max(1, Math.round(dims.width * targetScale));
      bitmapOpts.resizeHeight = Math.max(1, Math.round(dims.height * targetScale));
      bitmapOpts.resizeQuality = 'high';
    }
  }

  // Standard native browser decode, with <img> fallback for SVG / edge formats
  try {
    const bitmap = await createImageBitmap(file, bitmapOpts);
    try {
      const w = bitmap.width;
      const h = bitmap.height;
      const scale = Math.min(1, SAFE_CANVAS_SIDE / w, SAFE_CANVAS_SIDE / h, Math.sqrt(SAFE_CANVAS_PIXELS / (w * h)));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas;
    } finally {
      bitmap.close();
    }
  } catch {
    return decodeViaImageElement(file);
  }
}

async function loadLogoImage(logoFile) {
  if (!logoFile) return null;
  const bitmap = await createImageBitmap(logoFile);
  return bitmap;
}

function getExtensionForFormat(format) {
  const map = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/avif': 'avif',
    'image/gif': 'gif',
    'image/tiff': 'tiff',
    'image/bmp': 'bmp',
    'image/x-tga': 'tga',
    'image/x-icon': 'ico',
    'image/qoi': 'qoi',
    'image/x-portable-pixmap': 'ppm',
    'image/x-portable-graymap': 'pgm',
    'image/x-portable-bitmap': 'pbm',
    'image/svg+xml': 'svg',
    'application/pdf': 'pdf',
    'favicon-pack': 'zip',
    'text/base64': 'txt'
  };
  return map[format] || 'bin';
}

export function downloadBlobSafely(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ============================================================================
// SEQUENTIAL BATCH PIPELINE
// ============================================================================

export async function runSequentialBatch({ queue, options, onRowStatus, onProgress }) {
  const makeZip = Boolean(options.zip) && queue.length > 1 && options.format !== 'favicon-pack';
  const batchZip = makeZip && typeof JSZip !== 'undefined' ? new JSZip() : null;
  const usedNames = new Set();
  let successCount = 0;

  let logoBitmap = null;
  if (options.logoFile) {
    try {
      logoBitmap = await loadLogoImage(options.logoFile);
    } catch {
      logoBitmap = null;
    }
  }

  const uniqueFilename = (base, ext) => {
    const prefix = (options.filePrefix || '').replace(/[\\/:*?"<>|]/g, '');
    let candidate = `${prefix}${base}.${ext}`;
    let n = 1;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${prefix}${base} (${n++}).${ext}`;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  };

  try {
    // STRICTLY SEQUENTIAL: process one file at a time and release memory after each
    for (let i = 0; i < queue.length; i++) {
      const { id, file } = queue[i];
      onProgress(Math.round((i / queue.length) * 100), `Converting ${i + 1}/${queue.length}: ${file.name}`);
      onRowStatus(id, { state: 'processing', message: 'Processing...' });

      let canvas = null;
      try {
        canvas = await decodeFileToCanvas(file, options);
        canvas = applyTransforms(canvas, options, logoBitmap);

        let blob;
        const fmt = options.format;

        if (fmt === 'favicon-pack') {
          blob = await buildFaviconPackStreamed(canvas, encodeCanvasVerified, encodeICO, (pct) => {
            onRowStatus(id, { state: 'processing', message: `Packaging icons (${pct}%)...` });
          });
        } else if (fmt === 'image/bmp') {
          blob = encodeBMP(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
        } else if (fmt === 'image/x-tga') {
          blob = encodeTGA(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
        } else if (fmt === 'image/x-icon') {
          blob = await encodeICO(canvas, encodeCanvasVerified);
        } else if (fmt === 'image/qoi') {
          blob = encodeQOI(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
        } else if (fmt === 'image/x-portable-pixmap') {
          blob = encodePNM(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height), 'ppm');
        } else if (fmt === 'image/x-portable-graymap') {
          blob = encodePNM(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height), 'pgm');
        } else if (fmt === 'image/x-portable-bitmap') {
          blob = encodePNM(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height), 'pbm');
        } else if (fmt === 'image/tiff') {
          blob = encodeTIFF(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
        } else if (fmt === 'image/gif') {
          blob = encodeGIF89a(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
        } else if (fmt === 'image/svg+xml') {
          blob = await encodeSVG(canvas, encodeCanvasVerified);
        } else if (fmt === 'text/base64') {
          blob = await encodeBase64Text(canvas, encodeCanvasVerified);
        } else if (fmt === 'application/pdf') {
          blob = await encodePDFSingle(canvas, encodeCanvasVerified, options.quality);
        } else {
          blob = await encodeWithTargetSize(canvas, fmt, options.quality, options.targetKb);
        }

        const base = file.name.replace(/\.[^.]+$/, '');
        const outName = uniqueFilename(base, getExtensionForFormat(fmt));

        if (batchZip) {
          batchZip.file(outName, blob);
        } else {
          downloadBlobSafely(blob, outName);
          // Brief delay between multi-downloads prevents browser throttling
          if (queue.length > 1) await new Promise((r) => setTimeout(r, 180));
        }

        successCount++;
        const delta = Math.round((1 - blob.size / Math.max(1, file.size)) * 100);
        const deltaTxt = delta > 0 ? ` • Saved ${delta}%` : delta < 0 ? ` • +${Math.abs(delta)}%` : '';
        onRowStatus(id, {
          state: 'done',
          message: `Converted → ${(blob.size / 1024).toFixed(1)} KB${deltaTxt}`
        });

        // Release preview URL after conversion completes
        revokeTrackedUrl(id);
      } catch (err) {
        console.error(`[Image Converter Pro] Error converting "${file.name}":`, err);
        onRowStatus(id, {
          state: 'error',
          message: err?.message || 'Unexpected error during conversion.'
        });
      } finally {
        releaseCanvas(canvas);
        // Yield to UI & GC between images
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    if (batchZip && successCount > 0) {
      onProgress(95, 'Streaming ZIP archive...');
      const zipBlob = await generateZipBlobStreamed(batchZip, (pct) => {
        onProgress(pct, `Creating ZIP (${pct}%)...`);
      });
      downloadBlobSafely(zipBlob, 'converted_images.zip');
    }

    onProgress(100, `Completed: ${successCount}/${queue.length} converted`);
    return { successCount, total: queue.length };
  } finally {
    if (logoBitmap && typeof logoBitmap.close === 'function') {
      logoBitmap.close();
    }
  }
}
