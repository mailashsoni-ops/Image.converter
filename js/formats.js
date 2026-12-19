// js/formats.js
// Offline pure-JS encoders & decoders for BMP, TGA, ICO, QOI, PPM, PGM, PBM, TIFF, GIF89a, SVG, PDF, Base64

export function encodeBMP(imageData) {
  const { width, height, data } = imageData;
  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const fileSize = 54 + rowSize * height;
  const buf = new ArrayBuffer(fileSize);
  const v = new DataView(buf);
  v.setUint8(0, 0x42);
  v.setUint8(1, 0x4d);
  v.setUint32(2, fileSize, true);
  v.setUint32(10, 54, true);
  v.setUint32(14, 40, true);
  v.setInt32(18, width, true);
  v.setInt32(22, height, true);
  v.setUint16(26, 1, true);
  v.setUint16(28, 24, true);
  v.setUint32(34, rowSize * height, true);

  for (let y = 0; y < height; y++) {
    const sy = height - 1 - y;
    for (let x = 0; x < width; x++) {
      const si = (sy * width + x) * 4;
      const di = 54 + y * rowSize + x * 3;
      v.setUint8(di, data[si + 2]);
      v.setUint8(di + 1, data[si + 1]);
      v.setUint8(di + 2, data[si]);
    }
  }
  return new Blob([buf], { type: 'image/bmp' });
}

export function encodeTGA(imageData) {
  const { width, height, data } = imageData;
  const buf = new ArrayBuffer(18 + width * height * 4);
  const v = new DataView(buf);
  v.setUint8(2, 2); // uncompressed true-color
  v.setUint16(12, width, true);
  v.setUint16(14, height, true);
  v.setUint8(16, 32);
  v.setUint8(17, 0x28); // top-left origin + 8-bit alpha
  let o = 18;
  for (let i = 0; i < width * height; i++) {
    const si = i * 4;
    v.setUint8(o++, data[si + 2]);
    v.setUint8(o++, data[si + 1]);
    v.setUint8(o++, data[si]);
    v.setUint8(o++, data[si + 3]);
  }
  return new Blob([buf], { type: 'image/x-tga' });
}

export async function encodeICO(sourceCanvas, encodeCanvasVerified) {
  // ICO spec caps each icon entry at 256x256
  const maxDim = 256;
  let icoCanvas = sourceCanvas;
  let owned = false;

  if (sourceCanvas.width > maxDim || sourceCanvas.height > maxDim) {
    const scale = Math.min(maxDim / sourceCanvas.width, maxDim / sourceCanvas.height);
    icoCanvas = document.createElement('canvas');
    icoCanvas.width = Math.max(1, Math.round(sourceCanvas.width * scale));
    icoCanvas.height = Math.max(1, Math.round(sourceCanvas.height * scale));
    const ctx = icoCanvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, icoCanvas.width, icoCanvas.height);
    owned = true;
  }

  try {
    const pngBlob = await encodeCanvasVerified(icoCanvas, 'image/png', 1);
    const hdr = new ArrayBuffer(22);
    const v = new DataView(hdr);
    v.setUint16(0, 0, true);
    v.setUint16(2, 1, true);
    v.setUint16(4, 1, true);
    v.setUint8(6, icoCanvas.width >= 256 ? 0 : icoCanvas.width);
    v.setUint8(7, icoCanvas.height >= 256 ? 0 : icoCanvas.height);
    v.setUint8(8, 0);
    v.setUint8(9, 0);
    v.setUint16(10, 1, true);
    v.setUint16(12, 32, true);
    v.setUint32(14, pngBlob.size, true);
    v.setUint32(18, 22, true);
    return new Blob([hdr, pngBlob], { type: 'image/x-icon' });
  } finally {
    if (owned) {
      icoCanvas.width = 0;
      icoCanvas.height = 0;
    }
  }
}

export function encodeQOI(imageData) {
  const { width, height, data } = imageData;
  const maxBytes = 14 + width * height * 5 + 8;
  const out = new Uint8Array(maxBytes);
  const view = new DataView(out.buffer);
  out[0] = 0x71; out[1] = 0x6f; out[2] = 0x69; out[3] = 0x66; // "qoif"
  view.setUint32(4, width, false);
  view.setUint32(8, height, false);
  out[12] = 4; // RGBA
  out[13] = 0; // sRGB

  const index = new Uint8Array(64 * 4);
  let p = 14;
  let run = 0;
  let pr = 0, pg = 0, pb = 0, pa = 255;
  const total = width * height;

  for (let i = 0; i < total; i++) {
    const si = i * 4;
    const r = data[si], g = data[si + 1], b = data[si + 2], a = data[si + 3];
    if (r === pr && g === pg && b === pb && a === pa) {
      run++;
      if (run === 62 || i === total - 1) {
        out[p++] = 0xc0 | (run - 1);
        run = 0;
      }
    } else {
      if (run > 0) {
        out[p++] = 0xc0 | (run - 1);
        run = 0;
      }
      const hash = (r * 3 + g * 5 + b * 7 + a * 11) & 63;
      const hi = hash * 4;
      if (index[hi] === r && index[hi + 1] === g && index[hi + 2] === b && index[hi + 3] === a) {
        out[p++] = hash;
      } else {
        index[hi] = r; index[hi + 1] = g; index[hi + 2] = b; index[hi + 3] = a;
        if (a === pa) {
          const vr = ((r - pr + 128) & 255) - 128;
          const vg = ((g - pg + 128) & 255) - 128;
          const vb = ((b - pb + 128) & 255) - 128;
          const vgR = vr - vg;
          const vgB = vb - vg;
          if (vr > -3 && vr < 2 && vg > -3 && vg < 2 && vb > -3 && vb < 2) {
            out[p++] = 0x40 | ((vr + 2) << 4) | ((vg + 2) << 2) | (vb + 2);
          } else if (vgR > -9 && vgR < 8 && vg > -33 && vg < 32 && vgB > -9 && vgB < 8) {
            out[p++] = 0x80 | (vg + 32);
            out[p++] = ((vgR + 8) << 4) | (vgB + 8);
          } else {
            out[p++] = 0xfe; out[p++] = r; out[p++] = g; out[p++] = b;
          }
        } else {
          out[p++] = 0xff; out[p++] = r; out[p++] = g; out[p++] = b; out[p++] = a;
        }
      }
      pr = r; pg = g; pb = b; pa = a;
    }
  }
  for (let i = 0; i < 7; i++) out[p++] = 0;
  out[p++] = 1;
  return new Blob([out.subarray(0, p)], { type: 'image/qoi' });
}

export function encodePNM(imageData, kind) {
  const { width, height, data } = imageData;
  const encoder = new TextEncoder();
  if (kind === 'ppm') {
    const header = encoder.encode(`P6\n${width} ${height}\n255\n`);
    const pixels = new Uint8Array(width * height * 3);
    for (let i = 0, j = 0; i < data.length; i += 4) {
      pixels[j++] = data[i];
      pixels[j++] = data[i + 1];
      pixels[j++] = data[i + 2];
    }
    return new Blob([header, pixels], { type: 'image/x-portable-pixmap' });
  }
  if (kind === 'pgm') {
    const header = encoder.encode(`P5\n${width} ${height}\n255\n`);
    const pixels = new Uint8Array(width * height);
    for (let i = 0, j = 0; i < data.length; i += 4) {
      pixels[j++] = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    }
    return new Blob([header, pixels], { type: 'image/x-portable-graymap' });
  }
  // PBM (P4 packed 1-bit monochrome)
  const header = encoder.encode(`P4\n${width} ${height}\n`);
  const rowBytes = Math.ceil(width / 8);
  const pixels = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const si = (y * width + x) * 4;
      const lum = 0.299 * data[si] + 0.587 * data[si + 1] + 0.114 * data[si + 2];
      if (lum < 128) {
        pixels[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  return new Blob([header, pixels], { type: 'image/x-portable-bitmap' });
}

export function encodeTIFF(imageData) {
  // Uncompressed Baseline RGBA TIFF (works 100% offline with zero external libraries)
  const { width, height, data } = imageData;
  const pixelBytes = width * height * 4;
  const numEntries = 12;
  const ifdOffset = 8;
  const ifdSize = 2 + numEntries * 12 + 4;
  const bpsOffset = ifdOffset + ifdSize; // 4 * uint16 = 8 bytes
  const pixelOffset = bpsOffset + 8;
  const buf = new ArrayBuffer(pixelOffset + pixelBytes);
  const v = new DataView(buf);
  const u8 = new Uint8Array(buf);

  // Little-endian TIFF header "II" + 42
  v.setUint8(0, 0x49); v.setUint8(1, 0x49);
  v.setUint16(2, 42, true);
  v.setUint32(4, ifdOffset, true);

  let pos = ifdOffset;
  v.setUint16(pos, numEntries, true); pos += 2;
  const writeTag = (tag, type, count, value) => {
    v.setUint16(pos, tag, true);
    v.setUint16(pos + 2, type, true);
    v.setUint32(pos + 4, count, true);
    if (type === 3 && count === 1) {
      v.setUint16(pos + 8, value, true);
      v.setUint16(pos + 10, 0, true);
    } else {
      v.setUint32(pos + 8, value, true);
    }
    pos += 12;
  };

  writeTag(256, 4, 1, width);          // ImageWidth
  writeTag(257, 4, 1, height);         // ImageLength
  writeTag(258, 3, 4, bpsOffset);      // BitsPerSample [8,8,8,8]
  writeTag(259, 3, 1, 1);              // Compression = None
  writeTag(262, 3, 1, 2);              // PhotometricInterpretation = RGB
  writeTag(273, 4, 1, pixelOffset);    // StripOffsets
  writeTag(277, 3, 1, 4);              // SamplesPerPixel = 4 (RGBA)
  writeTag(278, 4, 1, height);         // RowsPerStrip
  writeTag(279, 4, 1, pixelBytes);     // StripByteCounts
  writeTag(284, 3, 1, 1);              // PlanarConfiguration = Chunky
  writeTag(338, 3, 1, 2);              // ExtraSamples = Unassociated Alpha
  writeTag(296, 3, 1, 2);              // ResolutionUnit = Inch
  v.setUint32(pos, 0, true);           // Next IFD = 0

  for (let i = 0; i < 4; i++) v.setUint16(bpsOffset + i * 2, 8, true);
  u8.set(data, pixelOffset);
  return new Blob([buf], { type: 'image/tiff' });
}

export function encodeGIF89a(imageData) {
  // Pure-JS offline GIF89a encoder using uniform 6x6x6 web-safe RGB cube + LZW
  const { width, height, data } = imageData;
  const palette = new Uint8Array(256 * 3);
  let idx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx++] = Math.round((r * 255) / 5);
        palette[idx++] = Math.round((g * 255) / 5);
        palette[idx++] = Math.round((b * 255) / 5);
      }
    }
  }
  const transparentIdx = 216;
  const indices = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const si = i * 4;
    if (data[si + 3] < 128) {
      indices[i] = transparentIdx;
    } else {
      const r = Math.round((data[si] * 5) / 255);
      const g = Math.round((data[si + 1] * 5) / 255);
      const b = Math.round((data[si + 2] * 5) / 255);
      indices[i] = r * 36 + g * 6 + b;
    }
  }

  // LZW compression (minCodeSize = 8)
  const minCodeSize = 8;
  const clearCode = 256;
  const eoiCode = 257;
  const out = [];
  let bitBuf = 0, bitCount = 0;
  const subBlock = [];
  const flushSub = () => {
    if (subBlock.length) {
      out.push(subBlock.length, ...subBlock);
      subBlock.length = 0;
    }
  };
  const emitCode = (code, size) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      subBlock.push(bitBuf & 0xff);
      if (subBlock.length === 255) flushSub();
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = 258;
  let dict = new Map();
  emitCode(clearCode, codeSize);

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
    } else {
      emitCode(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode === (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emitCode(clearCode, codeSize);
        dict.clear();
        codeSize = minCodeSize + 1;
        nextCode = 258;
      }
      prefix = k;
    }
  }
  emitCode(prefix, codeSize);
  emitCode(eoiCode, codeSize);
  if (bitCount > 0) subBlock.push(bitBuf & 0xff);
  flushSub();
  out.push(0); // block terminator

  const header = [
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
    width & 0xff, (width >> 8) & 0xff,
    height & 0xff, (height >> 8) & 0xff,
    0xf7, 0x00, 0x00 // Global Color Table (256 entries)
  ];
  const gce = [0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, transparentIdx, 0x00];
  const imgDesc = [
    0x2c, 0x00, 0x00, 0x00, 0x00,
    width & 0xff, (width >> 8) & 0xff,
    height & 0xff, (height >> 8) & 0xff,
    0x00, minCodeSize
  ];

  return new Blob(
    [new Uint8Array(header), palette, new Uint8Array(gce), new Uint8Array(imgDesc), new Uint8Array(out), new Uint8Array([0x3b])],
    { type: 'image/gif' }
  );
}

export async function encodeSVG(canvas, encodeCanvasVerified) {
  const pngBlob = await encodeCanvasVerified(canvas, 'image/png', 1);
  const dataUrl = await blobToDataURL(pngBlob);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">` +
    `<image href="${dataUrl}" width="${canvas.width}" height="${canvas.height}"/></svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

export async function encodeBase64Text(canvas, encodeCanvasVerified) {
  const pngBlob = await encodeCanvasVerified(canvas, 'image/png', 1);
  const dataUrl = await blobToDataURL(pngBlob);
  return new Blob([dataUrl], { type: 'text/plain;charset=utf-8' });
}

export async function encodePDFSingle(canvas, encodeCanvasVerified, quality = 0.92) {
  if (window.jspdf?.jsPDF) {
    const { jsPDF } = window.jspdf;
    const jpgBlob = await encodeCanvasVerified(canvas, 'image/jpeg', quality);
    const dataUrl = await blobToDataURL(jpgBlob);
    const pdf = new jsPDF({
      orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
      unit: 'px',
      format: [canvas.width, canvas.height]
    });
    pdf.addImage(dataUrl, 'JPEG', 0, 0, canvas.width, canvas.height);
    return pdf.output('blob');
  }
  throw new Error('PDF generator (jsPDF) is not loaded. Please check your network connection.');
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read encoded blob as Data URL.'));
    reader.readAsDataURL(blob);
  });
}

// ---- Specialty Input Decoders (TGA, QOI, PNM, TIFF via UTIF) ----

function decodePNM(bytes) {
  const magic = String.fromCharCode(bytes[0], bytes[1]);
  const isAscii = magic === 'P1' || magic === 'P2' || magic === 'P3';
  const isBinary = magic === 'P4' || magic === 'P5' || magic === 'P6';
  if (!isAscii && !isBinary) return null;

  let pos = 2;
  const readToken = () => {
    while (pos < bytes.length) {
      const c = bytes[pos];
      if (c === 35) { // '#' comment
        while (pos < bytes.length && bytes[pos] !== 10 && bytes[pos] !== 13) pos++;
      } else if (c === 9 || c === 10 || c === 13 || c === 32) {
        pos++;
      } else {
        break;
      }
    }
    let start = pos;
    while (pos < bytes.length) {
      const c = bytes[pos];
      if (c === 9 || c === 10 || c === 13 || c === 32 || c === 35) break;
      pos++;
    }
    return new TextDecoder().decode(bytes.subarray(start, pos));
  };

  const w = parseInt(readToken(), 10);
  const h = parseInt(readToken(), 10);
  if (!(w > 0 && h > 0)) return null;
  const maxVal = (magic === 'P1' || magic === 'P4') ? 1 : parseInt(readToken(), 10);
  if (!(maxVal > 0)) return null;
  if (isBinary && pos < bytes.length) pos++; // single whitespace byte after header

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(w, h);
  const out = imgData.data;

  if (magic === 'P1') {
    let i = 0;
    while (i < w * h && pos < bytes.length) {
      const c = bytes[pos++];
      if (c === 48 || c === 49) {
        const v = c === 49 ? 0 : 255;
        const o = i * 4;
        out[o] = v; out[o + 1] = v; out[o + 2] = v; out[o + 3] = 255;
        i++;
      }
    }
  } else if (magic === 'P2') {
    for (let i = 0; i < w * h; i++) {
      const v = Math.round((parseInt(readToken(), 10) || 0) * 255 / maxVal);
      const o = i * 4;
      out[o] = v; out[o + 1] = v; out[o + 2] = v; out[o + 3] = 255;
    }
  } else if (magic === 'P3') {
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      out[o] = Math.round((parseInt(readToken(), 10) || 0) * 255 / maxVal);
      out[o + 1] = Math.round((parseInt(readToken(), 10) || 0) * 255 / maxVal);
      out[o + 2] = Math.round((parseInt(readToken(), 10) || 0) * 255 / maxVal);
      out[o + 3] = 255;
    }
  } else if (magic === 'P4') {
    const rowBytes = Math.ceil(w / 8);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const byteVal = bytes[pos + y * rowBytes + (x >> 3)] || 0;
        const bit = (byteVal >> (7 - (x & 7))) & 1;
        const v = bit ? 0 : 255;
        const o = (y * w + x) * 4;
        out[o] = v; out[o + 1] = v; out[o + 2] = v; out[o + 3] = 255;
      }
    }
  } else if (magic === 'P5') {
    const twoByte = maxVal > 255;
    for (let i = 0; i < w * h; i++) {
      const raw = twoByte ? ((bytes[pos++] << 8) | bytes[pos++]) : bytes[pos++];
      const v = Math.round((raw || 0) * 255 / maxVal);
      const o = i * 4;
      out[o] = v; out[o + 1] = v; out[o + 2] = v; out[o + 3] = 255;
    }
  } else if (magic === 'P6') {
    const twoByte = maxVal > 255;
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      const r = twoByte ? ((bytes[pos++] << 8) | bytes[pos++]) : bytes[pos++];
      const g = twoByte ? ((bytes[pos++] << 8) | bytes[pos++]) : bytes[pos++];
      const b = twoByte ? ((bytes[pos++] << 8) | bytes[pos++]) : bytes[pos++];
      out[o] = Math.round((r || 0) * 255 / maxVal);
      out[o + 1] = Math.round((g || 0) * 255 / maxVal);
      out[o + 2] = Math.round((b || 0) * 255 / maxVal);
      out[o + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

// ---- Adobe Photoshop PSD (v1) & PSB Large Document (v2) Decoder ----

async function readSliceView(file, start, length) {
  const buf = await file.slice(start, start + length).arrayBuffer();
  return { buf, bytes: new Uint8Array(buf), view: new DataView(buf) };
}

function decodePackBits(src, srcOffset, srcLen, dstRow) {
  let sp = srcOffset;
  const end = srcOffset + srcLen;
  let dp = 0;
  while (sp < end && dp < dstRow.length) {
    let n = src[sp++];
    if (n > 127) n -= 256; // signed int8
    if (n >= 0) {
      const count = Math.min(n + 1, dstRow.length - dp, end - sp);
      dstRow.set(src.subarray(sp, sp + count), dp);
      sp += n + 1;
      dp += count;
    } else if (n !== -128) {
      const count = Math.min(1 - n, dstRow.length - dp);
      const val = src[sp++];
      dstRow.fill(val, dp, dp + count);
      dp += count;
    }
  }
}

async function decodePsdPsbToCanvas(file) {
  const { view: hdrView } = await readSliceView(file, 0, 26);
  if (hdrView.byteLength < 26 || hdrView.getUint32(0, false) !== 0x38425053) {
    return null; // Not '8BPS'
  }
  const version = hdrView.getUint16(4, false);
  if (version !== 1 && version !== 2) {
    throw new Error(`Unsupported Photoshop version (${version}).`);
  }
  const isPsb = version === 2;
  const channels = hdrView.getUint16(12, false);
  const height = hdrView.getUint32(14, false);
  const width = hdrView.getUint32(18, false);
  const depth = hdrView.getUint16(22, false);
  const colorMode = hdrView.getUint16(24, false);

  if (!(width > 0 && height > 0 && channels > 0)) {
    throw new Error('Invalid PSD/PSB dimensions.');
  }

  let offset = 26;

  // 1. Color Mode Data Section
  if (offset + 4 > file.size) throw new Error('Truncated PSD/PSB file (missing color mode section).');
  const { view: cmLenView } = await readSliceView(file, offset, 4);
  const colorModeLen = cmLenView.getUint32(0, false);
  offset += 4;
  let palette = null;
  if (colorMode === 2 && colorModeLen >= 768) {
    const { bytes } = await readSliceView(file, offset, 768);
    palette = bytes;
  }
  offset += colorModeLen;

  // 2. Image Resources Section
  if (offset + 4 > file.size) throw new Error('Truncated PSD/PSB file (missing image resources section).');
  const { view: irLenView } = await readSliceView(file, offset, 4);
  const imageResourcesLen = irLenView.getUint32(0, false);
  offset += 4 + imageResourcesLen;

  // 3. Layer and Mask Information Section (4-byte len in PSD, 8-byte len in PSB)
  const lmLenSize = isPsb ? 8 : 4;
  if (offset + lmLenSize > file.size) throw new Error('Truncated PSD/PSB file (missing layer/mask section).');
  const { view: lmLenView } = await readSliceView(file, offset, lmLenSize);
  const layerMaskLen = isPsb ? Number(lmLenView.getBigUint64(0, false)) : lmLenView.getUint32(0, false);
  offset += lmLenSize + layerMaskLen;

  if (offset + 2 > file.size) {
    throw new Error('This PSD/PSB file does not contain composite image data. Re-save with "Maximize Compatibility" enabled.');
  }

  // 4. Composite Image Data Section
  const imgDataSlice = await file.slice(offset).arrayBuffer();
  const imgBytes = new Uint8Array(imgDataSlice);
  const imgView = new DataView(imgDataSlice);
  const compression = imgView.getUint16(0, false);

  const rowBytes = depth === 1 ? Math.ceil(width / 8) : width * (depth >> 3);
  const totalChannels = Math.min(channels, colorMode === 4 ? 5 : 4);
  const planeByteLen = rowBytes * height;

  // Decode planar channel buffers (for only the channels we need, up to 5)
  let rawPlanes = null;

  if (compression === 0) {
    // Uncompressed planar
    rawPlanes = [];
    for (let c = 0; c < totalChannels; c++) {
      const start = 2 + c * planeByteLen;
      rawPlanes.push(imgBytes.subarray(start, start + planeByteLen));
    }
  } else if (compression === 1) {
    // RLE PackBits
    const countBytes = isPsb ? 4 : 2;
    const tableSize = channels * height * countBytes;
    let dataPos = 2 + tableSize;
    const rowCounts = new Uint32Array(channels * height);
    for (let i = 0; i < channels * height; i++) {
      rowCounts[i] = isPsb
        ? imgView.getUint32(2 + i * 4, false)
        : imgView.getUint16(2 + i * 2, false);
    }

    // Skip channels beyond totalChannels, decode needed channels
    rawPlanes = [];
    for (let c = 0; c < totalChannels; c++) {
      const plane = new Uint8Array(planeByteLen);
      for (let y = 0; y < height; y++) {
        const len = rowCounts[c * height + y];
        decodePackBits(imgBytes, dataPos, len, plane.subarray(y * rowBytes, (y + 1) * rowBytes));
        dataPos += len;
      }
      rawPlanes.push(plane);
    }
  } else if ((compression === 2 || compression === 3) && typeof DecompressionStream !== 'undefined') {
    // ZIP (deflate)
    const ds = new DecompressionStream('deflate');
    const decompressed = await new Response(new Blob([imgBytes.subarray(2)]).stream().pipeThrough(ds)).arrayBuffer();
    const full = new Uint8Array(decompressed);
    rawPlanes = [];
    for (let c = 0; c < totalChannels; c++) {
      const start = c * planeByteLen;
      const plane = full.slice(start, start + planeByteLen);
      if (compression === 3) {
        // Horizontal differencing predictor (8-bit or 16-bit big-endian)
        if (depth === 8) {
          for (let y = 0; y < height; y++) {
            const rowStart = y * rowBytes;
            for (let x = 1; x < rowBytes; x++) {
              plane[rowStart + x] = (plane[rowStart + x] + plane[rowStart + x - 1]) & 255;
            }
          }
        } else if (depth === 16) {
          for (let y = 0; y < height; y++) {
            const rowStart = y * rowBytes;
            for (let x = 2; x < rowBytes; x += 2) {
              const prev = (plane[rowStart + x - 2] << 8) | plane[rowStart + x - 1];
              const cur = (plane[rowStart + x] << 8) | plane[rowStart + x + 1];
              const sum = (cur + prev) & 0xffff;
              plane[rowStart + x] = sum >> 8;
              plane[rowStart + x + 1] = sum & 255;
            }
          }
        }
      }
      rawPlanes.push(plane);
    }
  } else {
    throw new Error(`Unsupported PSD/PSB compression method (${compression}).`);
  }

  // Fit within safe browser canvas limits if ultra-large
  const SAFE_SIDE = 16384;
  const SAFE_PIXELS = 200_000_000;
  const scale = Math.min(1, SAFE_SIDE / width, SAFE_SIDE / height, Math.sqrt(SAFE_PIXELS / (width * height)));
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  const outImg = ctx.createImageData(outW, outH);
  const out = outImg.data;

  const sampleChannel = (plane, sx, sy) => {
    if (!plane) return 255;
    if (depth === 8) return plane[sy * rowBytes + sx];
    if (depth === 16) return plane[sy * rowBytes + sx * 2]; // high byte of big-endian uint16
    if (depth === 32) {
      const dv = new DataView(plane.buffer, plane.byteOffset + sy * rowBytes + sx * 4, 4);
      return Math.max(0, Math.min(255, Math.round(dv.getFloat32(0, false) * 255)));
    }
    if (depth === 1) {
      const b = plane[sy * rowBytes + (sx >> 3)];
      return ((b >> (7 - (sx & 7))) & 1) ? 0 : 255;
    }
    return 0;
  };

  for (let ty = 0; ty < outH; ty++) {
    const sy = scale < 1 ? Math.min(height - 1, Math.floor(ty / scale)) : ty;
    for (let tx = 0; tx < outW; tx++) {
      const sx = scale < 1 ? Math.min(width - 1, Math.floor(tx / scale)) : tx;
      const o = (ty * outW + tx) * 4;

      if (colorMode === 3) {
        // RGB
        out[o] = sampleChannel(rawPlanes[0], sx, sy);
        out[o + 1] = sampleChannel(rawPlanes[1], sx, sy);
        out[o + 2] = sampleChannel(rawPlanes[2], sx, sy);
        out[o + 3] = totalChannels >= 4 ? sampleChannel(rawPlanes[3], sx, sy) : 255;
      } else if (colorMode === 4) {
        // CMYK (Photoshop stores inverted 0=100% ink, 255=0% ink)
        const c = sampleChannel(rawPlanes[0], sx, sy);
        const m = sampleChannel(rawPlanes[1], sx, sy);
        const y = sampleChannel(rawPlanes[2], sx, sy);
        const k = sampleChannel(rawPlanes[3], sx, sy);
        out[o] = Math.round((c * k) / 255);
        out[o + 1] = Math.round((m * k) / 255);
        out[o + 2] = Math.round((y * k) / 255);
        out[o + 3] = totalChannels >= 5 ? sampleChannel(rawPlanes[4], sx, sy) : 255;
      } else if (colorMode === 2 && palette) {
        // Indexed
        const idx = sampleChannel(rawPlanes[0], sx, sy);
        out[o] = palette[idx];
        out[o + 1] = palette[256 + idx];
        out[o + 2] = palette[512 + idx];
        out[o + 3] = 255;
      } else {
        // Grayscale / Bitmap / Duotone / Multichannel fallback
        const v = sampleChannel(rawPlanes[0], sx, sy);
        out[o] = v;
        out[o + 1] = v;
        out[o + 2] = v;
        out[o + 3] = (colorMode === 1 && totalChannels >= 2) ? sampleChannel(rawPlanes[1], sx, sy) : 255;
      }
    }
  }

  ctx.putImageData(outImg, 0, 0);
  return canvas;
}

export async function decodeSpecialtyFileToCanvas(file) {
  const name = file.name.toLowerCase();

  // Check magic bytes / extension via tiny header slice BEFORE reading full file
  const sig = new Uint8Array(await file.slice(0, Math.min(file.size, 8)).arrayBuffer());
  if (file.size >= 26 && sig[0] === 0x38 && sig[1] === 0x42 && sig[2] === 0x50 && sig[3] === 0x53) {
    return decodePsdPsbToCanvas(file);
  }
  const maybeQoi = sig.length >= 4 && sig[0] === 0x71 && sig[1] === 0x6f && sig[2] === 0x69 && sig[3] === 0x66;
  const maybePnm = sig.length >= 3 && sig[0] === 0x50 && sig[1] >= 0x31 && sig[1] <= 0x36 && (sig[2] <= 32 || sig[2] === 35);
  const maybeTga = name.endsWith('.tga');
  const maybeTiff = (sig.length >= 4 && (
    (sig[0] === 0x49 && sig[1] === 0x49 && sig[2] === 0x2a && sig[3] === 0x00) ||
    (sig[0] === 0x4d && sig[1] === 0x4d && sig[2] === 0x00 && sig[3] === 0x2a)
  )) || name.endsWith('.tif') || name.endsWith('.tiff');

  if (!maybeQoi && !maybePnm && !maybeTga && !maybeTiff) {
    return null;
  }

  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);

  // QOI (magic 'qoif')
  if (bytes.length > 14 && bytes[0] === 0x71 && bytes[1] === 0x6f && bytes[2] === 0x69 && bytes[3] === 0x66) {
    const w = view.getUint32(4, false);
    const h = view.getUint32(8, false);
    if (!(w > 0 && h > 0)) throw new Error('Invalid QOI dimensions.');
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(w, h);
    const out = imgData.data;
    const index = new Uint8Array(64 * 4);
    let r = 0, g = 0, b = 0, a = 255, run = 0, p = 14;
    for (let px = 0; px < w * h; px++) {
      if (run > 0) {
        run--;
      } else if (p < bytes.length - 8) {
        const b1 = bytes[p++];
        if (b1 === 0xfe) { r = bytes[p++]; g = bytes[p++]; b = bytes[p++]; }
        else if (b1 === 0xff) { r = bytes[p++]; g = bytes[p++]; b = bytes[p++]; a = bytes[p++]; }
        else if ((b1 & 0xc0) === 0x00) { const hi = b1 * 4; r = index[hi]; g = index[hi + 1]; b = index[hi + 2]; a = index[hi + 3]; }
        else if ((b1 & 0xc0) === 0x40) { r = (r + ((b1 >> 4) & 3) - 2) & 255; g = (g + ((b1 >> 2) & 3) - 2) & 255; b = (b + (b1 & 3) - 2) & 255; }
        else if ((b1 & 0xc0) === 0x80) { const b2 = bytes[p++]; const vg = (b1 & 0x3f) - 32; r = (r + vg - 8 + ((b2 >> 4) & 0x0f)) & 255; g = (g + vg) & 255; b = (b + vg - 8 + (b2 & 0x0f)) & 255; }
        else if ((b1 & 0xc0) === 0xc0) { run = (b1 & 0x3f); }
        const hi = ((r * 3 + g * 5 + b * 7 + a * 11) & 63) * 4;
        index[hi] = r; index[hi + 1] = g; index[hi + 2] = b; index[hi + 3] = a;
      }
      const o = px * 4;
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas;
  }

  // PNM (P1..P6: PBM, PGM, PPM) by magic header
  if (bytes.length > 7 && bytes[0] === 0x50 && bytes[1] >= 0x31 && bytes[1] <= 0x36 && (bytes[2] <= 32 || bytes[2] === 35)) {
    const pnmCanvas = decodePNM(bytes);
    if (pnmCanvas) return pnmCanvas;
  }

  // TGA (uncompressed & RLE: 8-bit grayscale, 24-bit BGR, 32-bit BGRA)
  if (name.endsWith('.tga') && bytes.length > 18) {
    const idLen = bytes[0];
    const imageType = bytes[2];
    const w = view.getUint16(12, true);
    const h = view.getUint16(14, true);
    if (!(w > 0 && h > 0)) throw new Error('Invalid TGA dimensions.');
    const bpp = bytes[16];
    const desc = bytes[17];
    const isUncompressed = imageType === 2 || imageType === 3;
    const isRle = imageType === 10 || imageType === 11;
    if ((!isUncompressed && !isRle) || (bpp !== 8 && bpp !== 24 && bpp !== 32)) {
      throw new Error(`Unsupported TGA variant (type ${imageType}, ${bpp}-bit).`);
    }
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(w, h);
    const topOrigin = Boolean(desc & 0x20);
    const stride = bpp / 8;
    let src = 18 + idLen;

    const writePixel = (pxIndex, r, g, b, a) => {
      const x = pxIndex % w;
      const y = Math.floor(pxIndex / w);
      const dy = topOrigin ? y : h - 1 - y;
      const di = (dy * w + x) * 4;
      imgData.data[di] = r;
      imgData.data[di + 1] = g;
      imgData.data[di + 2] = b;
      imgData.data[di + 3] = a;
    };

    const readPixel = () => {
      if (stride === 1) {
        const v = bytes[src++];
        return [v, v, v, 255];
      }
      const b = bytes[src++], g = bytes[src++], r = bytes[src++];
      const a = stride === 4 ? bytes[src++] : 255;
      return [r, g, b, a];
    };

    const total = w * h;
    if (isUncompressed) {
      for (let i = 0; i < total; i++) {
        const [r, g, b, a] = readPixel();
        writePixel(i, r, g, b, a);
      }
    } else {
      let i = 0;
      while (i < total && src < bytes.length) {
        const header = bytes[src++];
        const count = (header & 0x7f) + 1;
        if (header & 0x80) {
          const [r, g, b, a] = readPixel();
          for (let k = 0; k < count && i < total; k++, i++) writePixel(i, r, g, b, a);
        } else {
          for (let k = 0; k < count && i < total; k++, i++) {
            const [r, g, b, a] = readPixel();
            writePixel(i, r, g, b, a);
          }
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas;
  }

  // TIFF via UTIF (magic bytes II*\0 or MM\0* or .tif/.tiff extension)
  const isTiffMagic = bytes.length >= 4 && (
    (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
    (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
  );
  if ((isTiffMagic || name.endsWith('.tif') || name.endsWith('.tiff')) && typeof UTIF !== 'undefined') {
    const ifds = UTIF.decode(buf);
    if (!ifds.length) throw new Error('Invalid or empty TIFF file.');
    UTIF.decodeImage(buf, ifds[0]);
    const w = ifds[0].width;
    const h = ifds[0].height;
    const rgba = UTIF.toRGBA8(ifds[0]);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const imgData = new ImageData(new Uint8ClampedArray(rgba), w, h);
    ctx.putImageData(imgData, 0, 0);
    return canvas;
  }

  return null;
}
