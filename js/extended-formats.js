// js/extended-formats.js
// Real, spec-compliant client-side encoders & decoders for extended raster, vector,
// document, scientific, container, next-gen WASM, and Camera RAW preview formats.

// ============================================================================
// HELPERS
// ============================================================================

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read blob as Data URL.'));
    reader.readAsDataURL(blob);
  });
}

function bytesToCanvas(width, height, rgba) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function sanitizeIdent(name = 'image') {
  return (name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_]/g, '_') || 'image');
}

function writeAscii(arr, offset, str) {
  for (let i = 0; i < str.length; i++) {
    arr[offset + i] = str.charCodeAt(i) & 0x7f;
  }
}

function writeUintVar(out, val) {
  const bytes = [];
  let v = val >>> 0;
  bytes.push(v & 0x7f);
  v >>>= 7;
  while (v > 0) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  for (let i = bytes.length - 1; i >= 0; i--) out.push(bytes[i]);
}

function readUintVar(bytes, state) {
  let val = 0;
  while (state.pos < bytes.length) {
    const b = bytes[state.pos++];
    val = (val << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) break;
  }
  return val;
}

async function decodeBlobViaImage(blob, label = 'image') {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to render decoded ${label}.`));
      el.src = url;
    });
    const w = img.naturalWidth || img.width || 1024;
    const h = img.naturalHeight || img.height || 1024;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ============================================================================
// REAL ENCODERS
// ============================================================================

export async function encodeCUR(sourceCanvas, encodeCanvasVerified) {
  const maxDim = 256;
  let c = sourceCanvas;
  let owned = false;
  if (sourceCanvas.width > maxDim || sourceCanvas.height > maxDim) {
    const scale = Math.min(maxDim / sourceCanvas.width, maxDim / sourceCanvas.height);
    c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sourceCanvas.width * scale));
    c.height = Math.max(1, Math.round(sourceCanvas.height * scale));
    c.getContext('2d').drawImage(sourceCanvas, 0, 0, c.width, c.height);
    owned = true;
  }
  try {
    const pngBlob = await encodeCanvasVerified(c, 'image/png', 1);
    const hdr = new ArrayBuffer(22);
    const v = new DataView(hdr);
    v.setUint16(0, 0, true);
    v.setUint16(2, 2, true); // 2 = CUR
    v.setUint16(4, 1, true);
    v.setUint8(6, c.width >= 256 ? 0 : c.width);
    v.setUint8(7, c.height >= 256 ? 0 : c.height);
    v.setUint8(8, 0);
    v.setUint8(9, 0);
    v.setUint16(10, 0, true); // hotspot X
    v.setUint16(12, 0, true); // hotspot Y
    v.setUint32(14, pngBlob.size, true);
    v.setUint32(18, 22, true);
    return new Blob([hdr, pngBlob], { type: 'image/x-icon' });
  } finally {
    if (owned) { c.width = 0; c.height = 0; }
  }
}

export function encodePAM(imageData) {
  const { width, height, data } = imageData;
  const header =
    `P7\nWIDTH ${width}\nHEIGHT ${height}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`;
  const hdrBytes = new TextEncoder().encode(header);
  return new Blob([hdrBytes, data], { type: 'image/x-portable-arbitrarymap' });
}

export function encodeWBMP(imageData) {
  const { width, height, data } = imageData;
  const out = [0, 0]; // Type 0, FixHeaderField 0
  writeUintVar(out, width);
  writeUintVar(out, height);
  const rowBytes = Math.ceil(width / 8);
  const pixels = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum >= 128) {
        pixels[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7); // 1 = white
      }
    }
  }
  return new Blob([new Uint8Array(out), pixels], { type: 'image/vnd.wap.wbmp' });
}

export function encodeXBM(imageData, baseName = 'image') {
  const { width, height, data } = imageData;
  const id = sanitizeIdent(baseName);
  const rowBytes = Math.ceil(width / 8);
  const hex = [];
  for (let y = 0; y < height; y++) {
    for (let bx = 0; bx < rowBytes; bx++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = bx * 8 + bit;
        if (x < width) {
          const i = (y * width + x) * 4;
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          if (lum < 128) byte |= 1 << bit; // XBM LSB-first, 1 = foreground/black
        }
      }
      hex.push(`0x${byte.toString(16).padStart(2, '0')}`);
    }
  }
  const lines = [];
  for (let i = 0; i < hex.length; i += 12) lines.push('  ' + hex.slice(i, i + 12).join(', '));
  const text =
    `#define ${id}_width ${width}\n` +
    `#define ${id}_height ${height}\n` +
    `static unsigned char ${id}_bits[] = {\n${lines.join(',\n')}\n};\n`;
  return new Blob([text], { type: 'image/x-xbitmap' });
}

export function encodeXPM(imageData, baseName = 'image') {
  const { width, height, data } = imageData;
  const id = sanitizeIdent(baseName);
  const charset = ' .+@#$%&*=-;>,\')!~{]^/(_:<[}|1234567890abcdefghijklmnopqrstuvwxyz';
  const maxColors = charset.length;
  const paletteMap = new Map();
  const palette = [];
  const indices = new Uint8Array(width * height);

  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    // Quantize to 6-bit/channel to stay compact if > 64 colors
    let r = data[o], g = data[o + 1], b = data[o + 2];
    const qr = r & 0xc0, qg = g & 0xc0, qb = b & 0xc0;
    const key = (qr << 16) | (qg << 8) | qb;
    let idx = paletteMap.get(key);
    if (idx === undefined) {
      if (palette.length < maxColors) {
        idx = palette.length;
        paletteMap.set(key, idx);
        palette.push([r, g, b]);
      } else {
        // Nearest color
        let best = 0, bestDist = Infinity;
        for (let p = 0; p < palette.length; p++) {
          const dr = r - palette[p][0], dg = g - palette[p][1], db = b - palette[p][2];
          const d = dr * dr + dg * dg + db * db;
          if (d < bestDist) { bestDist = d; best = p; }
        }
        idx = best;
      }
    }
    indices[i] = idx;
  }

  const lines = [
    '/* XPM */',
    `static char *${id}[] = {`,
    `"${width} ${height} ${palette.length} 1",`
  ];
  for (let p = 0; p < palette.length; p++) {
    const [r, g, b] = palette[p];
    const hex = '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
    lines.push(`"${charset[p]} c ${hex}",`);
  }
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) row += charset[indices[y * width + x]];
    lines.push(`"${row}"${y < height - 1 ? ',' : ''}`);
  }
  lines.push('};');
  return new Blob([lines.join('\n') + '\n'], { type: 'image/x-xpixmap' });
}

export function encodePCX(imageData) {
  const { width, height, data } = imageData;
  const bytesPerLine = width + (width & 1);
  const hdr = new Uint8Array(128);
  const v = new DataView(hdr.buffer);
  hdr[0] = 0x0a; // ZSoft manufacturer
  hdr[1] = 5;    // version 3.0
  hdr[2] = 1;    // RLE encoding
  hdr[3] = 8;    // 8 bits per plane
  v.setUint16(4, 0, true);
  v.setUint16(6, 0, true);
  v.setUint16(8, width - 1, true);
  v.setUint16(10, height - 1, true);
  v.setUint16(12, 72, true);
  v.setUint16(14, 72, true);
  hdr[65] = 3; // 3 planes (RGB)
  v.setUint16(66, bytesPerLine, true);
  v.setUint16(68, 1, true);

  const chunks = [hdr];
  const rleLine = new Uint8Array(bytesPerLine * 2 + 4);
  for (let y = 0; y < height; y++) {
    for (let plane = 0; plane < 3; plane++) {
      let sp = 0, dp = 0;
      while (sp < bytesPerLine) {
        const val = sp < width ? data[(y * width + sp) * 4 + plane] : 0;
        let run = 1;
        while (sp + run < bytesPerLine && run < 63) {
          const next = (sp + run) < width ? data[(y * width + sp + run) * 4 + plane] : 0;
          if (next !== val) break;
          run++;
        }
        if (run > 1 || (val & 0xc0) === 0xc0) {
          rleLine[dp++] = 0xc0 | run;
          rleLine[dp++] = val;
        } else {
          rleLine[dp++] = val;
        }
        sp += run;
      }
      chunks.push(rleLine.slice(0, dp));
    }
  }
  return new Blob(chunks, { type: 'image/x-pcx' });
}

export function encodeSGI(imageData) {
  const { width, height, data } = imageData;
  const hdr = new Uint8Array(512);
  const v = new DataView(hdr.buffer);
  v.setUint16(0, 474, false); // magic 0x01DA
  hdr[2] = 0; // verbatim (uncompressed)
  hdr[3] = 1; // 1 byte per channel
  v.setUint16(4, 3, false); // dimension = 3
  v.setUint16(6, width, false);
  v.setUint16(8, height, false);
  v.setUint16(10, 4, false); // RGBA
  v.setUint32(12, 0, false); // pixmin
  v.setUint32(16, 255, false); // pixmax
  v.setUint32(104, 0, false); // colormap normal

  const planeSize = width * height;
  const body = new Uint8Array(planeSize * 4);
  for (let y = 0; y < height; y++) {
    const sy = height - 1 - y; // SGI origin is bottom-left
    for (let x = 0; x < width; x++) {
      const si = (sy * width + x) * 4;
      const di = y * width + x;
      body[di] = data[si];
      body[planeSize + di] = data[si + 1];
      body[planeSize * 2 + di] = data[si + 2];
      body[planeSize * 3 + di] = data[si + 3];
    }
  }
  return new Blob([hdr, body], { type: 'image/sgi' });
}

export function encodeRAS(imageData) {
  const { width, height, data } = imageData;
  const rowBytes = width * 3;
  const paddedRow = rowBytes + (rowBytes & 1);
  const imgLen = paddedRow * height;
  const hdr = new ArrayBuffer(32);
  const v = new DataView(hdr);
  v.setUint32(0, 0x59a66a95, false); // Sun Raster magic
  v.setUint32(4, width, false);
  v.setUint32(8, height, false);
  v.setUint32(12, 24, false); // depth
  v.setUint32(16, imgLen, false);
  v.setUint32(20, 1, false); // RT_STANDARD
  v.setUint32(24, 0, false); // RMT_NONE
  v.setUint32(28, 0, false);

  const body = new Uint8Array(imgLen);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const si = (y * width + x) * 4;
      const di = y * paddedRow + x * 3;
      body[di] = data[si + 2];     // B
      body[di + 1] = data[si + 1]; // G
      body[di + 2] = data[si];     // R
    }
  }
  return new Blob([hdr, body], { type: 'image/x-cmu-raster' });
}

export function encodeHDR(imageData) {
  const { width, height, data } = imageData;
  const header = `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`;
  const hdrBytes = new TextEncoder().encode(header);
  const rgbe = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const si = i * 4;
    // sRGB -> linear approximation
    const r = Math.pow(data[si] / 255, 2.2);
    const g = Math.pow(data[si + 1] / 255, 2.2);
    const b = Math.pow(data[si + 2] / 255, 2.2);
    const maxC = Math.max(r, g, b);
    if (maxC < 1e-32) {
      rgbe[si] = rgbe[si + 1] = rgbe[si + 2] = rgbe[si + 3] = 0;
    } else {
      const exp = Math.floor(Math.log2(maxC)) + 1;
      const scale = Math.pow(2, -exp) * 256 / 1;
      rgbe[si] = Math.min(255, Math.floor(r * scale));
      rgbe[si + 1] = Math.min(255, Math.floor(g * scale));
      rgbe[si + 2] = Math.min(255, Math.floor(b * scale));
      rgbe[si + 3] = Math.max(0, Math.min(255, exp + 128));
    }
  }
  return new Blob([hdrBytes, rgbe], { type: 'image/vnd.radiance' });
}

export function encodeDDS(imageData) {
  const { width, height, data } = imageData;
  const hdr = new ArrayBuffer(128);
  const v = new DataView(hdr);
  v.setUint32(0, 0x20534444, true); // 'DDS '
  v.setUint32(4, 124, true); // dwSize
  v.setUint32(8, 0x1 | 0x2 | 0x4 | 0x1000 | 0x8, true); // CAPS|HEIGHT|WIDTH|PIXELFORMAT|PITCH
  v.setUint32(12, height, true);
  v.setUint32(16, width, true);
  v.setUint32(20, width * 4, true); // pitch
  v.setUint32(76, 32, true); // ddspf.dwSize
  v.setUint32(80, 0x41, true); // DDPF_ALPHAPIXELS | DDPF_RGB
  v.setUint32(88, 32, true); // RGBBitCount
  v.setUint32(92, 0x000000ff, true); // R mask
  v.setUint32(96, 0x0000ff00, true); // G mask
  v.setUint32(100, 0x00ff0000, true); // B mask
  v.setUint32(104, 0xff000000, true); // A mask
  v.setUint32(108, 0x1000, true); // DDSCAPS_TEXTURE
  return new Blob([hdr, data], { type: 'image/vnd.ms-dds' });
}

export function encodePSD(imageData, isPsb = false) {
  const { width, height, data } = imageData;
  const lmLenSize = isPsb ? 8 : 4;
  const headerLen = 26 + 4 + 4 + lmLenSize + 2;
  const hdr = new Uint8Array(headerLen);
  const v = new DataView(hdr.buffer);
  writeAscii(hdr, 0, '8BPS');
  v.setUint16(4, isPsb ? 2 : 1, false);
  v.setUint16(12, 4, false); // RGBA channels
  v.setUint32(14, height, false);
  v.setUint32(18, width, false);
  v.setUint16(22, 8, false); // 8-bit
  v.setUint16(24, 3, false); // RGB color mode
  // Color mode len (0), Image resources len (0), Layer/mask len (0), Compression (0 = raw) remain 0

  const planeSize = width * height;
  const planes = new Uint8Array(planeSize * 4);
  for (let i = 0; i < planeSize; i++) {
    const si = i * 4;
    planes[i] = data[si];
    planes[planeSize + i] = data[si + 1];
    planes[planeSize * 2 + i] = data[si + 2];
    planes[planeSize * 3 + i] = data[si + 3];
  }
  return new Blob([hdr, planes], { type: isPsb ? 'image/vnd.adobe.psb' : 'image/vnd.adobe.photoshop' });
}

export async function encodeORA(canvas, encodeCanvasVerified) {
  if (typeof JSZip === 'undefined') {
    throw new Error('JSZip is required to create ORA files.');
  }
  const pngBlob = await encodeCanvasVerified(canvas, 'image/png', 1);
  const zip = new JSZip();
  zip.file('mimetype', 'image/openraster', { compression: 'STORE' });
  const stackXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<image w="${canvas.width}" h="${canvas.height}" version="0.0.3">\n` +
    `  <stack>\n` +
    `    <layer name="Background" src="data/layer.png" x="0" y="0" opacity="1.0" visibility="visible"/>\n` +
    `  </stack>\n` +
    `</image>\n`;
  zip.file('stack.xml', stackXml);
  zip.file('data/layer.png', pngBlob);
  zip.file('mergedimage.png', pngBlob);
  return zip.generateAsync({ type: 'blob', mimeType: 'image/openraster' });
}

export function encodeFITS(imageData) {
  const { width, height, data } = imageData;
  const card = (k, val, comment = '') => {
    const left = `${k.padEnd(8)}= ${String(val).padStart(20)}`;
    return (comment ? `${left} / ${comment}` : left).padEnd(80).slice(0, 80);
  };
  const cards = [
    card('SIMPLE', 'T', 'Standard FITS format'),
    card('BITPIX', 8, '8-bit unsigned integer'),
    card('NAXIS', 3, 'RGB 3D cube'),
    card('NAXIS1', width, 'Width'),
    card('NAXIS2', height, 'Height'),
    card('NAXIS3', 3, 'RGB planes'),
    'END'.padEnd(80)
  ].join('');
  const hdrBlocks = Math.ceil(cards.length / 2880) * 2880;
  const hdr = new Uint8Array(hdrBlocks);
  hdr.fill(32); // space pad
  writeAscii(hdr, 0, cards);

  const planeSize = width * height;
  const body = new Uint8Array(planeSize * 3);
  for (let y = 0; y < height; y++) {
    const sy = height - 1 - y; // FITS origin is bottom-left
    for (let x = 0; x < width; x++) {
      const si = (sy * width + x) * 4;
      const di = y * width + x;
      body[di] = data[si];
      body[planeSize + di] = data[si + 1];
      body[planeSize * 2 + di] = data[si + 2];
    }
  }
  const padLen = (2880 - (body.length % 2880)) % 2880;
  return new Blob([hdr, body, new Uint8Array(padLen)], { type: 'image/fits' });
}

export function encodeNRRD(imageData) {
  const { width, height, data } = imageData;
  const header =
    `NRRD0004\n` +
    `type: uint8\n` +
    `dimension: 3\n` +
    `sizes: 3 ${width} ${height}\n` +
    `encoding: raw\n` +
    `endian: little\n` +
    `kinds: RGB-color domain domain\n\n`;
  const hdrBytes = new TextEncoder().encode(header);
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = data[i * 4];
    rgb[i * 3 + 1] = data[i * 4 + 1];
    rgb[i * 3 + 2] = data[i * 4 + 2];
  }
  return new Blob([hdrBytes, rgb], { type: 'application/octet-stream' });
}

export function encodeASC(imageData) {
  const { width, height, data } = imageData;
  const lines = [
    `ncols         ${width}`,
    `nrows         ${height}`,
    `xllcorner     0`,
    `yllcorner     0`,
    `cellsize      1`,
    `NODATA_value  -9999`
  ];
  for (let y = 0; y < height; y++) {
    const row = new Array(width);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      row[x] = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    }
    lines.push(row.join(' '));
  }
  return new Blob([lines.join('\n') + '\n'], { type: 'text/plain' });
}

export async function encodeSVGZ(canvas, encodeCanvasVerified) {
  if (typeof CompressionStream === 'undefined') {
    throw new Error('SVGZ compression requires a modern browser with CompressionStream support.');
  }
  const pngBlob = await encodeCanvasVerified(canvas, 'image/png', 1);
  const dataUrl = await blobToDataURL(pngBlob);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">` +
    `<image href="${dataUrl}" width="${canvas.width}" height="${canvas.height}"/></svg>`;
  const stream = new Blob([svg]).stream().pipeThrough(new CompressionStream('gzip'));
  const gzBuf = await new Response(stream).arrayBuffer();
  return new Blob([gzBuf], { type: 'image/svg+xml' });
}

export function encodeEPS(imageData, isPs = false) {
  const { width, height, data } = imageData;
  const hexChars = '0123456789ABCDEF';
  const chunks = [];
  chunks.push(
    isPs
      ? `%!PS-Adobe-3.0\n%%BoundingBox: 0 0 ${width} ${height}\n%%Pages: 1\n%%EndComments\n`
      : `%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 ${width} ${height}\n%%HiResBoundingBox: 0 0 ${width}.0 ${height}.0\n%%EndComments\n`
  );
  chunks.push(
    `save\n${width} ${height} scale\n/picstr ${width * 3} string def\n` +
    `${width} ${height} 8 [${width} 0 0 -${height} 0 ${height}]\n` +
    `{ currentfile picstr readhexstring pop } false 3 colorimage\n`
  );
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      row += hexChars[r >> 4] + hexChars[r & 15] + hexChars[g >> 4] + hexChars[g & 15] + hexChars[b >> 4] + hexChars[b & 15];
    }
    chunks.push(row + '\n');
  }
  chunks.push(`restore\n${isPs ? 'showpage\n' : ''}%%EOF\n`);
  return new Blob(chunks, { type: isPs ? 'application/postscript' : 'image/x-eps' });
}

let jxlModulePromise = null;
async function loadJxlWasm() {
  if (!jxlModulePromise) {
    jxlModulePromise = import('https://esm.sh/@jsquash/jxl@1.2.0').catch((err) => {
      jxlModulePromise = null;
      throw new Error(`Failed to load JPEG XL WASM codec: ${err?.message || err}`);
    });
  }
  return jxlModulePromise;
}

export async function encodeJXL(canvas, quality = 0.9) {
  const mod = await loadJxlWasm();
  const imageData = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const q100 = Math.max(1, Math.min(100, Math.round(quality * 100)));
  const buf = await mod.encode(imageData, { quality: q100 });
  return new Blob([buf], { type: 'image/jxl' });
}

// ============================================================================
// REAL DECODERS
// ============================================================================

function decodePAM(bytes) {
  let pos = 0;
  let width = 0, height = 0, depth = 0, maxval = 255;
  const dec = new TextDecoder();
  while (pos < bytes.length) {
    let end = pos;
    while (end < bytes.length && bytes[end] !== 10) end++;
    const line = dec.decode(bytes.subarray(pos, end)).trim();
    pos = end + 1;
    if (line === 'ENDHDR') break;
    if (!line || line.startsWith('#')) continue;
    const [key, val] = line.split(/\s+/);
    if (key === 'WIDTH') width = parseInt(val, 10);
    else if (key === 'HEIGHT') height = parseInt(val, 10);
    else if (key === 'DEPTH') depth = parseInt(val, 10);
    else if (key === 'MAXVAL') maxval = parseInt(val, 10);
  }
  if (!(width > 0 && height > 0 && depth > 0)) return null;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const scale = 255 / maxval;
  const twoByte = maxval > 255;
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    const read = (c) => {
      const idx = pos + (i * depth + c) * (twoByte ? 2 : 1);
      return Math.round((twoByte ? ((bytes[idx] << 8) | bytes[idx + 1]) : bytes[idx]) * scale);
    };
    if (depth === 1) { const v = read(0); rgba[o] = rgba[o + 1] = rgba[o + 2] = v; rgba[o + 3] = 255; }
    else if (depth === 2) { const v = read(0); rgba[o] = rgba[o + 1] = rgba[o + 2] = v; rgba[o + 3] = read(1); }
    else if (depth === 3) { rgba[o] = read(0); rgba[o + 1] = read(1); rgba[o + 2] = read(2); rgba[o + 3] = 255; }
    else { rgba[o] = read(0); rgba[o + 1] = read(1); rgba[o + 2] = read(2); rgba[o + 3] = read(3); }
  }
  return bytesToCanvas(width, height, rgba);
}

function decodeWBMP(bytes) {
  const state = { pos: 0 };
  const type = readUintVar(bytes, state);
  const fix = readUintVar(bytes, state);
  if (type !== 0 || fix !== 0) return null;
  const w = readUintVar(bytes, state);
  const h = readUintVar(bytes, state);
  if (!(w > 0 && h > 0 && w < 32768 && h < 32768)) return null;
  const rowBytes = Math.ceil(w / 8);
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const bit = ((bytes[state.pos + y * rowBytes + (x >> 3)] || 0) >> (7 - (x & 7))) & 1;
      const v = bit ? 255 : 0;
      const o = (y * w + x) * 4;
      rgba[o] = rgba[o + 1] = rgba[o + 2] = v;
      rgba[o + 3] = 255;
    }
  }
  return bytesToCanvas(w, h, rgba);
}

function decodeXBM(text) {
  const wm = text.match(/_width\s+(\d+)/);
  const hm = text.match(/_height\s+(\d+)/);
  if (!wm || !hm) return null;
  const w = parseInt(wm[1], 10);
  const h = parseInt(hm[1], 10);
  const nums = text.match(/0x[0-9a-fA-F]+/g);
  if (!nums || !(w > 0 && h > 0)) return null;
  const rowBytes = Math.ceil(w / 8);
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const byte = parseInt(nums[y * rowBytes + (x >> 3)] || '0', 16);
      const bit = (byte >> (x & 7)) & 1;
      const v = bit ? 0 : 255;
      const o = (y * w + x) * 4;
      rgba[o] = rgba[o + 1] = rgba[o + 2] = v;
      rgba[o + 3] = 255;
    }
  }
  return bytesToCanvas(w, h, rgba);
}

function decodeXPM(text) {
  const strings = [...text.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  if (strings.length < 3) return null;
  const [w, h, nColors, cpp] = strings[0].trim().split(/\s+/).map(Number);
  if (!(w > 0 && h > 0 && nColors > 0 && cpp > 0)) return null;
  const cmap = new Map();
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = 1; tmpCanvas.height = 1;
  const tmpCtx = tmpCanvas.getContext('2d');
  for (let i = 0; i < nColors; i++) {
    const line = strings[1 + i];
    const key = line.slice(0, cpp);
    const cm = line.slice(cpp).match(/\sc\s+([^\s]+)/);
    const col = cm ? cm[1] : '#000000';
    if (col.toLowerCase() === 'none') {
      cmap.set(key, [0, 0, 0, 0]);
    } else if (/^#[0-9a-fA-F]{6}$/.test(col)) {
      cmap.set(key, [parseInt(col.slice(1, 3), 16), parseInt(col.slice(3, 5), 16), parseInt(col.slice(5, 7), 16), 255]);
    } else {
      tmpCtx.clearRect(0, 0, 1, 1);
      tmpCtx.fillStyle = col;
      tmpCtx.fillRect(0, 0, 1, 1);
      const px = tmpCtx.getImageData(0, 0, 1, 1).data;
      cmap.set(key, [px[0], px[1], px[2], px[3]]);
    }
  }
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const row = strings[1 + nColors + y] || '';
    for (let x = 0; x < w; x++) {
      const key = row.slice(x * cpp, (x + 1) * cpp);
      const c = cmap.get(key) || [0, 0, 0, 255];
      const o = (y * w + x) * 4;
      rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = c[3];
    }
  }
  return bytesToCanvas(w, h, rgba);
}

function decodePCX(bytes, view) {
  if (bytes.length < 128 || bytes[0] !== 0x0a) return null;
  const rle = bytes[2] === 1;
  const bpp = bytes[3];
  const xmin = view.getUint16(4, true), ymin = view.getUint16(6, true);
  const xmax = view.getUint16(8, true), ymax = view.getUint16(10, true);
  const w = xmax - xmin + 1;
  const h = ymax - ymin + 1;
  const nPlanes = bytes[65];
  const bpl = view.getUint16(66, true);
  if (!(w > 0 && h > 0 && bpl > 0)) return null;

  const totalScan = bpl * nPlanes;
  let pos = 128;
  const decodeScanline = () => {
    const line = new Uint8Array(totalScan);
    if (!rle) {
      line.set(bytes.subarray(pos, pos + totalScan));
      pos += totalScan;
    } else {
      let dp = 0;
      while (dp < totalScan && pos < bytes.length) {
        const b = bytes[pos++];
        if ((b & 0xc0) === 0xc0) {
          const count = b & 0x3f;
          const val = bytes[pos++];
          line.fill(val, dp, Math.min(totalScan, dp + count));
          dp += count;
        } else {
          line[dp++] = b;
        }
      }
    }
    return line;
  };

  let palette = null;
  if (nPlanes === 1 && bpp === 8 && bytes.length >= 769 && bytes[bytes.length - 769] === 0x0c) {
    palette = bytes.subarray(bytes.length - 768);
  }
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const line = decodeScanline();
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (nPlanes >= 3 && bpp === 8) {
        rgba[o] = line[x];
        rgba[o + 1] = line[bpl + x];
        rgba[o + 2] = line[bpl * 2 + x];
        rgba[o + 3] = nPlanes >= 4 ? line[bpl * 3 + x] : 255;
      } else if (nPlanes === 1 && bpp === 8 && palette) {
        const idx = line[x] * 3;
        rgba[o] = palette[idx];
        rgba[o + 1] = palette[idx + 1];
        rgba[o + 2] = palette[idx + 2];
        rgba[o + 3] = 255;
      } else if (nPlanes === 1 && bpp === 8) {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = line[x];
        rgba[o + 3] = 255;
      }
    }
  }
  return bytesToCanvas(w, h, rgba);
}

function decodeSGI(bytes, view) {
  if (bytes.length < 512 || view.getUint16(0, false) !== 474) return null;
  const storage = bytes[2];
  const bpc = bytes[3];
  const w = view.getUint16(6, false);
  const h = view.getUint16(8, false);
  const z = view.getUint16(10, false);
  if (bpc !== 1 || !(w > 0 && h > 0 && z > 0)) return null;
  const channels = Math.min(z, 4);
  const planes = [];
  if (storage === 0) {
    for (let c = 0; c < channels; c++) {
      const start = 512 + c * w * h;
      planes.push(bytes.subarray(start, start + w * h));
    }
  } else {
    // RLE
    const tabLen = z * h;
    for (let c = 0; c < channels; c++) {
      const plane = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        let sp = view.getUint32(512 + (c * h + y) * 4, false);
        let dp = y * w;
        const rowEnd = dp + w;
        while (sp < bytes.length && dp < rowEnd) {
          const pixel = bytes[sp++];
          const count = pixel & 0x7f;
          if (!count) break;
          if (pixel & 0x80) {
            for (let k = 0; k < count && dp < rowEnd; k++) plane[dp++] = bytes[sp++];
          } else {
            const val = bytes[sp++];
            plane.fill(val, dp, Math.min(rowEnd, dp + count));
            dp += count;
          }
        }
      }
      planes.push(plane);
    }
    void tabLen;
  }
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const si = sy * w + x;
      const o = (y * w + x) * 4;
      if (channels >= 3) {
        rgba[o] = planes[0][si];
        rgba[o + 1] = planes[1][si];
        rgba[o + 2] = planes[2][si];
        rgba[o + 3] = channels >= 4 ? planes[3][si] : 255;
      } else {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = planes[0][si];
        rgba[o + 3] = channels === 2 ? planes[1][si] : 255;
      }
    }
  }
  return bytesToCanvas(w, h, rgba);
}

function decodeRAS(bytes, view) {
  if (bytes.length < 32 || view.getUint32(0, false) !== 0x59a66a95) return null;
  const w = view.getUint32(4, false);
  const h = view.getUint32(8, false);
  const depth = view.getUint32(12, false);
  const type = view.getUint32(20, false);
  const mapType = view.getUint32(24, false);
  const mapLen = view.getUint32(28, false);
  let pos = 32;
  let palR = null, palG = null, palB = null;
  if (mapType === 1 && mapLen > 0) {
    const n = mapLen / 3;
    palR = bytes.subarray(pos, pos + n);
    palG = bytes.subarray(pos + n, pos + 2 * n);
    palB = bytes.subarray(pos + 2 * n, pos + 3 * n);
  }
  pos += mapLen;
  if (type !== 1 && type !== 0) return null;
  const rgba = new Uint8ClampedArray(w * h * 4);
  if (depth === 8) {
    const padded = w + (w & 1);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = bytes[pos + y * padded + x];
        const o = (y * w + x) * 4;
        if (palR) { rgba[o] = palR[v]; rgba[o + 1] = palG[v]; rgba[o + 2] = palB[v]; }
        else { rgba[o] = rgba[o + 1] = rgba[o + 2] = v; }
        rgba[o + 3] = 255;
      }
    }
  } else if (depth === 24) {
    const padded = w * 3 + ((w * 3) & 1);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const si = pos + y * padded + x * 3;
        const o = (y * w + x) * 4;
        rgba[o] = bytes[si + 2];
        rgba[o + 1] = bytes[si + 1];
        rgba[o + 2] = bytes[si];
        rgba[o + 3] = 255;
      }
    }
  } else if (depth === 32) {
    for (let i = 0; i < w * h; i++) {
      const si = pos + i * 4;
      const o = i * 4;
      rgba[o] = bytes[si + 3];
      rgba[o + 1] = bytes[si + 2];
      rgba[o + 2] = bytes[si + 1];
      rgba[o + 3] = 255;
    }
  } else {
    return null;
  }
  return bytesToCanvas(w, h, rgba);
}

function decodeHDR(bytes) {
  const dec = new TextDecoder();
  let pos = 0;
  let w = 0, h = 0;
  while (pos < bytes.length) {
    let end = pos;
    while (end < bytes.length && bytes[end] !== 10) end++;
    const line = dec.decode(bytes.subarray(pos, end)).trim();
    pos = end + 1;
    const m = line.match(/[-+]Y\s+(\d+)\s+[-+]X\s+(\d+)/);
    if (m) { h = parseInt(m[1], 10); w = parseInt(m[2], 10); break; }
  }
  if (!(w > 0 && h > 0)) return null;
  const rgbe = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const isNewRle = pos + 4 <= bytes.length
      && bytes[pos] === 2
      && bytes[pos + 1] === 2
      && w >= 8
      && w <= 0x7fff
      && ((bytes[pos + 2] << 8) | bytes[pos + 3]) === w;
    if (isNewRle) {
      // New-style RLE
      pos += 4;
      for (let c = 0; c < 4; c++) {
        let x = 0;
        while (x < w && pos < bytes.length) {
          const code = bytes[pos++];
          if (code > 128) {
            const count = code - 128;
            const val = bytes[pos++];
            for (let k = 0; k < count && x < w; k++, x++) rgbe[(y * w + x) * 4 + c] = val;
          } else {
            for (let k = 0; k < code && x < w; k++, x++) rgbe[(y * w + x) * 4 + c] = bytes[pos++];
          }
        }
      }
    } else {
      const rowLen = w * 4;
      rgbe.set(bytes.subarray(pos, pos + rowLen), y * rowLen);
      pos += rowLen;
    }
  }
  // Tone-map RGBE -> sRGB (Reinhard + gamma)
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    const e = rgbe[o + 3];
    if (e === 0) {
      rgba[o] = rgba[o + 1] = rgba[o + 2] = 0;
    } else {
      const f = Math.pow(2, e - 128 - 8);
      const r = rgbe[o] * f, g = rgbe[o + 1] * f, b = rgbe[o + 2] * f;
      rgba[o] = Math.min(255, Math.round(Math.pow(r / (1 + r), 1 / 2.2) * 255));
      rgba[o + 1] = Math.min(255, Math.round(Math.pow(g / (1 + g), 1 / 2.2) * 255));
      rgba[o + 2] = Math.min(255, Math.round(Math.pow(b / (1 + b), 1 / 2.2) * 255));
    }
    rgba[o + 3] = 255;
  }
  return bytesToCanvas(w, h, rgba);
}

function decodeDDS(bytes, view) {
  if (bytes.length < 128 || view.getUint32(0, true) !== 0x20534444) return null;
  const h = view.getUint32(12, true);
  const w = view.getUint32(16, true);
  const pfFlags = view.getUint32(80, true);
  const bpp = view.getUint32(88, true);
  const rMask = view.getUint32(92, true);
  const gMask = view.getUint32(96, true);
  const bMask = view.getUint32(100, true);
  const aMask = view.getUint32(104, true);
  if ((pfFlags & 0x4) !== 0) {
    throw new Error('Compressed DDS (DXT/BCn) is not yet supported in pure JS; uncompressed 24/32-bit DDS is supported.');
  }
  if (bpp !== 32 && bpp !== 24) return null;
  const shiftFor = (mask) => {
    if (!mask) return 0;
    let s = 0;
    while (((mask >>> s) & 1) === 0 && s < 32) s++;
    return s;
  };
  const rs = shiftFor(rMask), gs = shiftFor(gMask), bs = shiftFor(bMask), as = shiftFor(aMask);
  const stride = bpp / 8;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const p = 128 + i * stride;
    const val = stride === 4
      ? view.getUint32(p, true)
      : (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16));
    const o = i * 4;
    rgba[o] = rMask ? ((val & rMask) >>> rs) : 0;
    rgba[o + 1] = gMask ? ((val & gMask) >>> gs) : 0;
    rgba[o + 2] = bMask ? ((val & bMask) >>> bs) : 0;
    rgba[o + 3] = aMask ? ((val & aMask) >>> as) : 255;
  }
  return bytesToCanvas(w, h, rgba);
}

function decodeFITS(bytes, view) {
  const dec = new TextDecoder();
  let pos = 0;
  let bitpix = 0, naxis = 0, naxis1 = 0, naxis2 = 0, naxis3 = 1;
  while (pos < bytes.length) {
    let foundEnd = false;
    for (let i = 0; i < 36; i++) {
      const card = dec.decode(bytes.subarray(pos + i * 80, pos + (i + 1) * 80));
      if (card.startsWith('END')) { foundEnd = true; break; }
      const [k, rest] = card.split('=');
      if (!rest) continue;
      const key = k.trim();
      const val = Number(rest.split('/')[0].trim());
      if (key === 'BITPIX') bitpix = val;
      else if (key === 'NAXIS') naxis = val;
      else if (key === 'NAXIS1') naxis1 = val;
      else if (key === 'NAXIS2') naxis2 = val;
      else if (key === 'NAXIS3') naxis3 = val;
    }
    pos += 2880;
    if (foundEnd) break;
  }
  if (!(naxis1 > 0 && naxis2 > 0 && naxis >= 2)) return null;
  const planeLen = naxis1 * naxis2;
  const readSample = (idx) => {
    const off = pos + idx * (Math.abs(bitpix) >> 3);
    if (off >= bytes.length) return 0;
    if (bitpix === 8) return bytes[off];
    if (bitpix === 16 && off + 2 <= bytes.length) return view.getInt16(off, false);
    if (bitpix === 32 && off + 4 <= bytes.length) return view.getInt32(off, false);
    if (bitpix === -32 && off + 4 <= bytes.length) return view.getFloat32(off, false);
    if (bitpix === -64 && off + 8 <= bytes.length) return view.getFloat64(off, false);
    return 0;
  };
  let min = Infinity, max = -Infinity;
  const totalSamples = naxis3 >= 3 ? planeLen * 3 : planeLen;
  for (let i = 0; i < totalSamples; i++) {
    const v = readSample(i);
    if (Number.isFinite(v)) { if (v < min) min = v; if (v > max) max = v; }
  }
  const range = (max - min) || 1;
  const norm = (v) => bitpix === 8 ? v : Math.max(0, Math.min(255, Math.round(((v - min) / range) * 255)));
  const rgba = new Uint8ClampedArray(planeLen * 4);
  for (let y = 0; y < naxis2; y++) {
    const sy = naxis2 - 1 - y;
    for (let x = 0; x < naxis1; x++) {
      const si = sy * naxis1 + x;
      const o = (y * naxis1 + x) * 4;
      if (naxis3 >= 3) {
        rgba[o] = norm(readSample(si));
        rgba[o + 1] = norm(readSample(planeLen + si));
        rgba[o + 2] = norm(readSample(planeLen * 2 + si));
      } else {
        const g = norm(readSample(si));
        rgba[o] = rgba[o + 1] = rgba[o + 2] = g;
      }
      rgba[o + 3] = 255;
    }
  }
  return bytesToCanvas(naxis1, naxis2, rgba);
}

function decodeNRRD(bytes) {
  const dec = new TextDecoder();
  let pos = 0;
  const meta = {};
  while (pos < bytes.length) {
    let end = pos;
    while (end < bytes.length && bytes[end] !== 10) end++;
    const line = dec.decode(bytes.subarray(pos, end)).trim();
    pos = end + 1;
    if (!line) break;
    const ci = line.indexOf(':');
    if (ci > 0) meta[line.slice(0, ci).trim().toLowerCase()] = line.slice(ci + 1).trim();
  }
  if ((meta.encoding || 'raw').toLowerCase() !== 'raw') return null;
  if ((meta.type || '').toLowerCase() !== 'uint8') return null;
  const sizes = (meta.sizes || '').split(/\s+/).map(Number);
  let ch = 1, w = 0, h = 0;
  if (sizes.length === 2) { [w, h] = sizes; }
  else if (sizes.length === 3) { [ch, w, h] = sizes; }
  else return null;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (ch === 1) { const v = bytes[pos + i]; rgba[o] = rgba[o + 1] = rgba[o + 2] = v; rgba[o + 3] = 255; }
    else if (ch === 3) { rgba[o] = bytes[pos + i * 3]; rgba[o + 1] = bytes[pos + i * 3 + 1]; rgba[o + 2] = bytes[pos + i * 3 + 2]; rgba[o + 3] = 255; }
    else if (ch === 4) { rgba[o] = bytes[pos + i * 4]; rgba[o + 1] = bytes[pos + i * 4 + 1]; rgba[o + 2] = bytes[pos + i * 4 + 2]; rgba[o + 3] = bytes[pos + i * 4 + 3]; }
  }
  return bytesToCanvas(w, h, rgba);
}

function decodeASC(text) {
  const lines = text.trim().split(/\r?\n/);
  const hdr = {};
  let dataStart = 0;
  for (let i = 0; i < Math.min(10, lines.length); i++) {
    const m = lines[i].trim().match(/^([a-zA-Z_]+)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)$/);
    if (m) { hdr[m[1].toLowerCase()] = Number(m[2]); dataStart = i + 1; }
    else break;
  }
  const w = hdr.ncols, h = hdr.nrows;
  const nodata = hdr.nodata_value ?? -9999;
  if (!(w > 0 && h > 0)) return null;
  const vals = new Float32Array(w * h);
  let idx = 0, min = Infinity, max = -Infinity;
  for (let l = dataStart; l < lines.length && idx < w * h; l++) {
    const toks = lines[l].trim().split(/\s+/);
    for (const t of toks) {
      if (!t || idx >= w * h) continue;
      const v = Number(t);
      vals[idx++] = v;
      if (v !== nodata && Number.isFinite(v)) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
  }
  const range = (max - min) || 1;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = vals[i];
    const g = v === nodata ? 0 : Math.max(0, Math.min(255, Math.round(((v - min) / range) * 255)));
    const o = i * 4;
    rgba[o] = rgba[o + 1] = rgba[o + 2] = g;
    rgba[o + 3] = v === nodata ? 0 : 255;
  }
  return bytesToCanvas(w, h, rgba);
}

function decodeDICOM(bytes, view) {
  if (bytes.length < 136) return null;
  const isDicm = bytes[128] === 68 && bytes[129] === 73 && bytes[130] === 67 && bytes[131] === 77;
  if (!isDicm) return null;
  let pos = 132;
  let rows = 0, cols = 0, spp = 1, bitsAlloc = 8, pixelStart = -1;
  const explicitVRs = new Set(['OB','OW','OF','SQ','UT','UN','AE','AS','AT','CS','DA','DS','DT','FL','FD','IS','LO','LT','PN','SH','SL','SS','ST','TM','UI','UL','US']);
  while (pos + 8 <= bytes.length) {
    const group = view.getUint16(pos, true);
    const elem = view.getUint16(pos + 2, true);
    const c1 = bytes[pos + 4], c2 = bytes[pos + 5];
    const vr = (c1 >= 65 && c1 <= 90 && c2 >= 65 && c2 <= 90) ? String.fromCharCode(c1, c2) : '';
    let len = 0, valPos = pos + 8;
    if (vr && explicitVRs.has(vr)) {
      if (vr === 'OB' || vr === 'OW' || vr === 'OF' || vr === 'SQ' || vr === 'UT' || vr === 'UN') {
        if (pos + 12 > bytes.length) break;
        len = view.getUint32(pos + 8, true);
        valPos = pos + 12;
      } else {
        len = view.getUint16(pos + 6, true);
      }
    } else {
      len = view.getUint32(pos + 4, true);
    }
    if (group === 0x0028 && elem === 0x0002 && valPos + 2 <= bytes.length) spp = view.getUint16(valPos, true);
    else if (group === 0x0028 && elem === 0x0010 && valPos + 2 <= bytes.length) rows = view.getUint16(valPos, true);
    else if (group === 0x0028 && elem === 0x0011 && valPos + 2 <= bytes.length) cols = view.getUint16(valPos, true);
    else if (group === 0x0028 && elem === 0x0100 && valPos + 2 <= bytes.length) bitsAlloc = view.getUint16(valPos, true);
    else if (group === 0x7fe0 && elem === 0x0010) { pixelStart = valPos; break; }
    if (len === 0xffffffff) break;
    pos = valPos + len;
  }
  if (pixelStart < 0 || !(rows > 0 && cols > 0)) return null;
  const needBytes = cols * rows * spp * (bitsAlloc === 16 ? 2 : 1);
  if (pixelStart + needBytes > bytes.length) return null;
  const rgba = new Uint8ClampedArray(cols * rows * 4);
  if (spp === 3 && bitsAlloc === 8) {
    for (let i = 0; i < cols * rows; i++) {
      const si = pixelStart + i * 3;
      const o = i * 4;
      rgba[o] = bytes[si]; rgba[o + 1] = bytes[si + 1]; rgba[o + 2] = bytes[si + 2]; rgba[o + 3] = 255;
    }
  } else if (bitsAlloc === 16) {
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < cols * rows; i++) {
      const v = view.getUint16(pixelStart + i * 2, true);
      if (v < min) min = v; if (v > max) max = v;
    }
    const range = (max - min) || 1;
    for (let i = 0; i < cols * rows; i++) {
      const g = Math.round(((view.getUint16(pixelStart + i * 2, true) - min) / range) * 255);
      const o = i * 4;
      rgba[o] = rgba[o + 1] = rgba[o + 2] = g; rgba[o + 3] = 255;
    }
  } else {
    for (let i = 0; i < cols * rows; i++) {
      const g = bytes[pixelStart + i];
      const o = i * 4;
      rgba[o] = rgba[o + 1] = rgba[o + 2] = g; rgba[o + 3] = 255;
    }
  }
  return bytesToCanvas(cols, rows, rgba);
}

async function decodeSVGZ(file) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('SVGZ decoding requires DecompressionStream support in your browser.');
  }
  const stream = file.stream().pipeThrough(new DecompressionStream('gzip'));
  const svgText = await new Response(stream).text();
  return decodeBlobViaImage(new Blob([svgText], { type: 'image/svg+xml' }), 'SVGZ');
}

async function decodeZipContainerPreview(file) {
  if (typeof JSZip === 'undefined') return null;
  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    return null;
  }
  const candidates = [
    'mergedimage.png',
    'previews/preview.png',
    'preview.png',
    'thumbnail.png',
    'thumbnail.jpg',
    'docProps/thumbnail.jpeg',
    'docProps/thumbnail.png',
    'QuickLook/Preview.pdf'
  ];
  for (const path of candidates) {
    const entry = zip.file(path) || zip.file(new RegExp(`(^|/)${path.replace('.', '\\.')}$`, 'i'))[0];
    if (entry && !path.endsWith('.pdf')) {
      const blob = await entry.async('blob');
      return decodeBlobViaImage(blob, path);
    }
  }
  return null;
}

async function decodePDFToCanvas(file) {
  const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc =
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 2.0 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  doc.destroy?.();
  return canvas;
}

async function decodeJXLToCanvas(file) {
  const mod = await loadJxlWasm();
  const buf = await file.arrayBuffer();
  const imgData = await mod.decode(buf);
  return bytesToCanvas(imgData.width, imgData.height, imgData.data);
}

const RAW_EXT_RE = /\.(raw|dng|cr2|cr3|crw|nef|nrw|arw|srf|sr2|orf|rw2|raf|pef|srw|gpr|3fr|fff|iiq|rwl|x3f|erf|mrw|dcr|kdc)$/i;

async function decodeRawEmbeddedJpeg(file) {
  // Scan file bytes for valid embedded JPEG previews and try largest-first
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const candidates = [];

  let i = 0;
  while (i < bytes.length - 4) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
      const m = bytes[i + 3];
      const validMarker = (m >= 0xe0 && m <= 0xef) || m === 0xdb || (m >= 0xc0 && m <= 0xc4) || m === 0xfe;
      if (!validMarker) { i++; continue; }
      let j = i + 3;
      while (j < bytes.length - 1) {
        if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) {
          const size = (j + 2) - i;
          if (size > 8_000) candidates.push([i, j + 2, size]);
          i = j + 2;
          break;
        }
        j++;
      }
      if (j >= bytes.length - 1) break;
    } else {
      i++;
    }
  }

  candidates.sort((a, b) => b[2] - a[2]);
  for (const [start, end] of candidates.slice(0, 6)) {
    try {
      const blob = new Blob([bytes.subarray(start, end)], { type: 'image/jpeg' });
      return await decodeBlobViaImage(blob, 'RAW preview');
    } catch {
      // Try next candidate
    }
  }
  throw new Error(`No readable embedded JPEG preview found in RAW file "${file.name}".`);
}

export async function decodeExtendedFileToCanvas(file) {
  const name = file.name.toLowerCase();
  const sigBuf = await file.slice(0, Math.min(file.size, 256)).arrayBuffer();
  const sig = new Uint8Array(sigBuf);

  // SVGZ (gzip magic 0x1F 0x8B)
  if (name.endsWith('.svgz') && sig[0] === 0x1f && sig[1] === 0x8b) {
    return decodeSVGZ(file);
  }

  // PDF / PDF-compatible AI
  if (sig[0] === 0x25 && sig[1] === 0x50 && sig[2] === 0x44 && sig[3] === 0x46) {
    return decodePDFToCanvas(file);
  }

  // ZIP-based editor containers (ORA, KRA, SKETCH, FIG, VSDX, IDML)
  if (sig[0] === 0x50 && sig[1] === 0x4b && /\.(ora|kra|sketch|fig|vsdx|idml)$/i.test(name)) {
    const zipCanvas = await decodeZipContainerPreview(file);
    if (zipCanvas) return zipCanvas;
  }

  // JPEG XL (codestream 0xFF 0x0A or ISO-BMFF 'JXL ' box or .jxl extension)
  const isJxlBox = sig.length >= 12 && sig[4] === 0x4a && sig[5] === 0x58 && sig[6] === 0x4c && sig[7] === 0x20;
  const isJxl = (sig[0] === 0xff && sig[1] === 0x0a) || isJxlBox || name.endsWith('.jxl');
  if (isJxl) {
    return decodeJXLToCanvas(file);
  }

  // Camera RAW embedded JPEG preview extraction
  if (RAW_EXT_RE.test(name)) {
    return decodeRawEmbeddedJpeg(file);
  }

  // Check magic bytes & extension BEFORE reading the full file into memory
  const headStr = new TextDecoder().decode(sig);
  const headStart = headStr.slice(0, 32);
  const isPam = sig.length > 4 && sig[0] === 0x50 && sig[1] === 0x37 && sig[2] <= 32;
  const isHdr = headStart.startsWith('#?RADIANCE') || headStart.startsWith('#?RGBE') || /\.(hdr|rgbe)$/i.test(name);
  const isDds = sig.length >= 4 && sig[0] === 0x44 && sig[1] === 0x44 && sig[2] === 0x53 && sig[3] === 0x20;
  const isSgi = sig.length >= 2 && sig[0] === 0x01 && sig[1] === 0xda;
  const isRas = sig.length >= 4 && sig[0] === 0x59 && sig[1] === 0xa6 && sig[2] === 0x6a && sig[3] === 0x95;
  const isPcx = name.endsWith('.pcx') && sig.length >= 1 && sig[0] === 0x0a;
  const isWbmp = name.endsWith('.wbmp');
  const isFits = headStart.startsWith('SIMPLE  =') || /\.(fits|fit)$/i.test(name);
  const isNrrd = headStart.startsWith('NRRD') || name.endsWith('.nrrd');
  const isDicom = (sig.length >= 132 && sig[128] === 68 && sig[129] === 73 && sig[130] === 67 && sig[131] === 77) || /\.(dcm|dicom)$/i.test(name);
  const isXbm = name.endsWith('.xbm') || /#define\s+\S+_width\s+\d+/.test(headStr);
  const isXpm = name.endsWith('.xpm') || headStr.includes('/* XPM */');
  const isAsc = name.endsWith('.asc') || /^ncols\s+\d+/i.test(headStart.trim());

  if (!isPam && !isHdr && !isDds && !isSgi && !isRas && !isPcx && !isWbmp && !isFits && !isNrrd && !isDicom && !isXbm && !isXpm && !isAsc) {
    return null;
  }

  // Now read the full file for the matched extended format
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);

  if (isPam) return decodePAM(bytes);
  if (isHdr) { const c = decodeHDR(bytes); if (c) return c; }
  if (isDds) return decodeDDS(bytes, view);
  if (isSgi) return decodeSGI(bytes, view);
  if (isRas) return decodeRAS(bytes, view);
  if (isPcx) return decodePCX(bytes, view);
  if (isWbmp) { const c = decodeWBMP(bytes); if (c) return c; }
  if (isFits) { const c = decodeFITS(bytes, view); if (c) return c; }
  if (isNrrd) { const c = decodeNRRD(bytes); if (c) return c; }
  if (isDicom) { const c = decodeDICOM(bytes, view); if (c) return c; }
  if (isXbm) { const c = decodeXBM(new TextDecoder().decode(bytes)); if (c) return c; }
  if (isXpm) { const c = decodeXPM(new TextDecoder().decode(bytes)); if (c) return c; }
  if (isAsc) { const c = decodeASC(new TextDecoder().decode(bytes)); if (c) return c; }

  return null;
}
