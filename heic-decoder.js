// js/heic-decoder.js
// Upgraded HEIC/HEIF decoder for iOS 18+ compatibility using lazy-loaded libheif-js@1.23.5 WASM

const MAX_PIXELS = 50_000_000; // 50 megapixels
const TOO_LARGE_MSG =
  'This image is too large to process in the browser (max ~50 megapixels). Please resize it first.';
const HEIC_BRANDS = new Set([
  'heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heim', 'heis', 'hevm', 'hevs'
]);

let libheifPromise = null;

/**
 * Inspects ISO-BMFF ftyp box bytes (4..12) to detect HEIC/HEIF reliably
 * even if the file extension was renamed.
 */
export async function isHeicFile(file) {
  try {
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (header.length >= 12) {
      const boxType = String.fromCharCode(header[4], header[5], header[6], header[7]);
      const brand = String.fromCharCode(header[8], header[9], header[10], header[11]);
      if (boxType === 'ftyp' && HEIC_BRANDS.has(brand)) {
        return true;
      }
    }
  } catch {
    // Fall back to extension/MIME check
  }
  return /\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf]$/i.test(file.type);
}

/**
 * Dynamically imports libheif-js@1.23.5 WASM ONLY when a HEIC file is encountered.
 * libheif >= 1.18.0 resolves iOS 18+ HEIC parsing incompatibilities.
 */
async function loadLibheifWasm() {
  if (!libheifPromise) {
    libheifPromise = import('https://cdn.jsdelivr.net/npm/libheif-js@1.23.5/libheif-wasm/libheif-bundle.mjs')
      .then(async (mod) => {
        const factory = mod.default || mod;
        const lib = typeof factory === 'function' ? await factory() : factory;
        if (lib && lib.ready) await lib.ready;
        return lib;
      })
      .catch((err) => {
        libheifPromise = null; // Allow retry on transient network errors
        throw new Error(
          `Failed to load HEIC WASM decoder (internet needed on first HEIC decode): ${err?.message || err}`
        );
      });
  }
  return libheifPromise;
}

function isPrimaryImage(lib, img) {
  try {
    if (typeof lib.heif_image_handle_is_primary_image === 'function' && img.handle !== undefined) {
      return Boolean(lib.heif_image_handle_is_primary_image(img.handle));
    }
  } catch {
    // Fall back safely
  }
  return false;
}

/**
 * Decodes HEIC/HEIF into a Canvas with pre-allocation 50 MP pixel budget enforcement
 * and guaranteed WASM handle cleanup.
 */
export async function decodeHeicToCanvas(file, maxPixels = MAX_PIXELS) {
  // Fast path: Safari 17+ / OS-native HEIC decoding requires zero WASM download
  try {
    const nativeBitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    try {
      if (nativeBitmap.width * nativeBitmap.height > maxPixels) {
        throw new Error(TOO_LARGE_MSG);
      }
      const canvas = document.createElement('canvas');
      canvas.width = nativeBitmap.width;
      canvas.height = nativeBitmap.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(nativeBitmap, 0, 0);
      return canvas;
    } finally {
      nativeBitmap.close();
    }
  } catch (err) {
    if (err?.message === TOO_LARGE_MSG) throw err;
  }

  // Fallback: modern libheif WASM decoder
  const lib = await loadLibheifWasm();
  const buffer = new Uint8Array(await file.arrayBuffer());
  const decoder = new lib.HeifDecoder();
  let images = [];

  try {
    images = decoder.decode(buffer);
    if (!images || images.length === 0) {
      throw new Error('Could not decode HEIC image. The file may be corrupted or unsupported.');
    }

    const primary = images.find((im) => isPrimaryImage(lib, im)) || images[0];
    const width = primary.get_width();
    const height = primary.get_height();

    // Enforce 50 MP ceiling BEFORE allocating 4 * W * H bytes
    if (width * height > maxPixels) {
      throw new Error(TOO_LARGE_MSG);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const imageData = ctx.createImageData(width, height);

    await new Promise((resolve, reject) => {
      primary.display(imageData, (displayData) => {
        if (!displayData) {
          reject(new Error('libheif WASM failed to render HEIC pixel data.'));
          return;
        }
        resolve(displayData);
      });
    });

    ctx.putImageData(imageData, 0, 0);
    return canvas;
  } finally {
    for (const im of images) {
      try { im.free?.(); } catch { /* ignore */ }
    }
    try { decoder.free?.(); } catch { /* ignore */ }
  }
}
