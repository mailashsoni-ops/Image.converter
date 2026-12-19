// js/zip-stream.js
// Streaming ZIP & Favicon Pack builder using JSZip.generateInternalStream()

export function generateZipBlobStreamed(zip, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const stream = zip.generateInternalStream({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
      streamFiles: true
    });

    stream
      .on('data', (chunk, metadata) => {
        chunks.push(chunk);
        if (metadata && typeof metadata.percent === 'number') {
          onProgress(Math.round(metadata.percent), metadata.currentFile || '');
        }
      })
      .on('error', (err) => {
        reject(new Error(`ZIP streaming failed: ${err?.message || err}`));
      })
      .on('end', () => {
        try {
          const blob = new Blob(chunks, { type: 'application/zip' });
          chunks.length = 0; // Release chunk references promptly
          resolve(blob);
        } catch (err) {
          reject(new Error(`Failed to finalize ZIP archive: ${err?.message || err}`));
        }
      })
      .resume();
  });
}

export async function buildFaviconPackStreamed(sourceCanvas, encodeCanvasVerified, encodeICO, onProgress = () => {}) {
  if (typeof JSZip === 'undefined') {
    throw new Error('JSZip is not loaded. Connect to the internet once or bundle JSZip locally.');
  }

  const zip = new JSZip();
  const sizes = [
    { name: 'favicon-16x16.png', size: 16 },
    { name: 'favicon-32x32.png', size: 32 },
    { name: 'apple-touch-icon.png', size: 180 },
    { name: 'android-chrome-192x192.png', size: 192 },
    { name: 'android-chrome-512x512.png', size: 512 }
  ];

  let icon32Canvas = null;

  // Build each icon sequentially and release its canvas right away
  for (const spec of sizes) {
    const iconCanvas = document.createElement('canvas');
    iconCanvas.width = spec.size;
    iconCanvas.height = spec.size;
    try {
      const ctx = iconCanvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sourceCanvas, 0, 0, spec.size, spec.size);

      const pngBlob = await encodeCanvasVerified(iconCanvas, 'image/png', 1);
      zip.file(spec.name, pngBlob);

      if (spec.size === 32) {
        const icoBlob = await encodeICO(iconCanvas, encodeCanvasVerified);
        zip.file('favicon.ico', icoBlob);
      }
    } finally {
      iconCanvas.width = 0;
      iconCanvas.height = 0;
    }
  }

  const htmlSnippet = [
    '<link rel="icon" href="/favicon.ico" sizes="any">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
    '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">'
  ].join('\n');

  const manifest = JSON.stringify(
    {
      name: 'App',
      short_name: 'App',
      icons: [
        { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' }
      ],
      display: 'standalone'
    },
    null,
    2
  );

  zip.file('site.webmanifest', manifest);
  zip.file('install-tags.html', htmlSnippet);

  return generateZipBlobStreamed(zip, onProgress);
}
