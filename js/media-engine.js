// js/media-engine.js
// 100% client-side Video & Audio conversion engine powered by lazy-loaded FFmpeg.wasm (single-threaded).
// Single-threaded @ffmpeg/core works without SharedArrayBuffer / COOP / COEP headers on any HTTP(S) host.

import { downloadBlobSafely } from './converter-engine.js';
import { generateZipBlobStreamed } from './zip-stream.js';

let ffmpegInstance = null;
let ffmpegLoadPromise = null;
let activeProgressCb = null;
let recentLogs = [];
let cancelRequested = false;

export function cancelMediaBatch() {
  cancelRequested = true;
  if (ffmpegInstance) {
    try { ffmpegInstance.terminate(); } catch { /* ignore */ }
    ffmpegInstance = null;
    ffmpegLoadPromise = null;
  }
}

export const VIDEO_OUTPUT_FORMATS = [
  // Common Modern
  { ext: 'mp4', label: 'MP4 — Universal video (H.264/AAC)', group: 'Modern Video (Recommended)', mime: 'video/mp4' },
  { ext: 'mkv', label: 'MKV — Matroska container', group: 'Modern Video (Recommended)', mime: 'video/x-matroska' },
  { ext: 'webm', label: 'WEBM — Web video (VP8/Vorbis)', group: 'Modern Video (Recommended)', mime: 'video/webm' },
  { ext: 'mov', label: 'MOV — Apple QuickTime', group: 'Modern Video (Recommended)', mime: 'video/quicktime' },
  { ext: 'm4v', label: 'M4V — Apple MPEG-4 video', group: 'Modern Video (Recommended)', mime: 'video/x-m4v' },
  { ext: 'qt', label: 'QT — QuickTime movie', group: 'Modern Video (Recommended)', mime: 'video/quicktime' },
  // Classic & Broadcast
  { ext: 'avi', label: 'AVI — Classic Windows video', group: 'Classic & Broadcast', mime: 'video/x-msvideo' },
  { ext: 'wmv', label: 'WMV — Windows Media Video', group: 'Classic & Broadcast', mime: 'video/x-ms-wmv' },
  { ext: 'asf', label: 'ASF — Advanced Systems Format', group: 'Classic & Broadcast', mime: 'video/x-ms-asf' },
  { ext: 'flv', label: 'FLV — Flash Video', group: 'Classic & Broadcast', mime: 'video/x-flv' },
  { ext: 'f4v', label: 'F4V — Flash MP4 Video', group: 'Classic & Broadcast', mime: 'video/x-f4v' },
  { ext: 'swf', label: 'SWF — Shockwave Flash', group: 'Classic & Broadcast', mime: 'application/x-shockwave-flash' },
  { ext: 'ogv', label: 'OGV — Ogg Theora Video', group: 'Classic & Broadcast', mime: 'video/ogg' },
  { ext: 'ogg', label: 'OGG — Ogg Media Video', group: 'Classic & Broadcast', mime: 'video/ogg' },
  // MPEG & Transport
  { ext: 'mpg', label: 'MPG — MPEG-2 Video', group: 'MPEG, DVD & Mobile', mime: 'video/mpeg' },
  { ext: 'mpeg', label: 'MPEG — MPEG-2 Video', group: 'MPEG, DVD & Mobile', mime: 'video/mpeg' },
  { ext: 'mpe', label: 'MPE — MPEG Video', group: 'MPEG, DVD & Mobile', mime: 'video/mpeg' },
  { ext: 'mpv', label: 'MPV — MPEG elementary video', group: 'MPEG, DVD & Mobile', mime: 'video/mpeg' },
  { ext: 'm2v', label: 'M2V — MPEG-2 video only', group: 'MPEG, DVD & Mobile', mime: 'video/mpeg' },
  { ext: 'vob', label: 'VOB — DVD Video Object', group: 'MPEG, DVD & Mobile', mime: 'video/dvd' },
  { ext: 'ts', label: 'TS — MPEG Transport Stream', group: 'MPEG, DVD & Mobile', mime: 'video/mp2t' },
  { ext: 'mts', label: 'MTS — AVCHD Transport Stream', group: 'MPEG, DVD & Mobile', mime: 'video/mp2t' },
  { ext: 'm2ts', label: 'M2TS — Blu-ray Transport Stream', group: 'MPEG, DVD & Mobile', mime: 'video/mp2t' },
  { ext: '3gp', label: '3GP — Mobile 3GPP video', group: 'MPEG, DVD & Mobile', mime: 'video/3gpp' },
  { ext: '3g2', label: '3G2 — Mobile 3GPP2 video', group: 'MPEG, DVD & Mobile', mime: 'video/3gpp2' },
  // Professional & Raw
  { ext: 'mxf', label: 'MXF — Broadcast Material Exchange', group: 'Professional & Specialty', mime: 'application/mxf' },
  { ext: 'roq', label: 'ROQ — id Tech game video', group: 'Professional & Specialty', mime: 'video/roq' },
  { ext: 'yuv', label: 'YUV — Raw YUV420p frames', group: 'Professional & Specialty', mime: 'application/octet-stream' }
];

export const AUDIO_OUTPUT_FORMATS = [
  // Common Modern
  { ext: 'mp3', label: 'MP3 — Universal audio', group: 'Popular Audio (Recommended)', mime: 'audio/mpeg' },
  { ext: 'wav', label: 'WAV — Uncompressed lossless PCM', group: 'Popular Audio (Recommended)', mime: 'audio/wav' },
  { ext: 'm4a', label: 'M4A — AAC in MP4 container', group: 'Popular Audio (Recommended)', mime: 'audio/mp4' },
  { ext: 'aac', label: 'AAC — Advanced Audio Coding', group: 'Popular Audio (Recommended)', mime: 'audio/aac' },
  { ext: 'flac', label: 'FLAC — Free Lossless Audio', group: 'Popular Audio (Recommended)', mime: 'audio/flac' },
  { ext: 'ogg', label: 'OGG — Ogg Vorbis audio', group: 'Popular Audio (Recommended)', mime: 'audio/ogg' },
  { ext: 'oga', label: 'OGA — Ogg Audio container', group: 'Popular Audio (Recommended)', mime: 'audio/ogg' },
  { ext: 'opus', label: 'OPUS — Modern low-bitrate codec', group: 'Popular Audio (Recommended)', mime: 'audio/opus' },
  // Lossless & Studio
  { ext: 'alac', label: 'ALAC — Apple Lossless (.m4a)', group: 'Lossless & Studio', mime: 'audio/mp4', fileExt: 'm4a' },
  { ext: 'aiff', label: 'AIFF — Apple uncompressed audio', group: 'Lossless & Studio', mime: 'audio/aiff' },
  { ext: 'aif', label: 'AIF — Apple uncompressed audio', group: 'Lossless & Studio', mime: 'audio/aiff' },
  { ext: 'aifc', label: 'AIFC — Compressed/PCM AIFF', group: 'Lossless & Studio', mime: 'audio/x-aifc' },
  { ext: 'caf', label: 'CAF — Apple Core Audio Format', group: 'Lossless & Studio', mime: 'audio/x-caf' },
  { ext: 'wv', label: 'WV — WavPack lossless', group: 'Lossless & Studio', mime: 'audio/x-wavpack' },
  { ext: 'mka', label: 'MKA — Matroska Audio (FLAC)', group: 'Lossless & Studio', mime: 'audio/x-matroska' },
  { ext: 'pcm', label: 'PCM — Raw 16-bit LE samples', group: 'Lossless & Studio', mime: 'audio/L16' },
  // Legacy, Surround & Telephony
  { ext: 'wma', label: 'WMA — Windows Media Audio', group: 'Legacy, Surround & Voice', mime: 'audio/x-ms-wma' },
  { ext: 'ac3', label: 'AC3 — Dolby Digital audio', group: 'Legacy, Surround & Voice', mime: 'audio/ac3' },
  { ext: 'dts', label: 'DTS — Digital Theater Systems', group: 'Legacy, Surround & Voice', mime: 'audio/vnd.dts' },
  { ext: 'au', label: 'AU — Sun/Unix audio', group: 'Legacy, Surround & Voice', mime: 'audio/basic' },
  { ext: 'snd', label: 'SND — Raw Unix sound file', group: 'Legacy, Surround & Voice', mime: 'audio/basic' },
  { ext: 'voc', label: 'VOC — Creative Voice file', group: 'Legacy, Surround & Voice', mime: 'audio/x-voc' },
  { ext: 'amr', label: 'AMR — Adaptive Multi-Rate voice', group: 'Legacy, Surround & Voice', mime: 'audio/amr' },
  { ext: 'awb', label: 'AWB — AMR-WB wideband voice', group: 'Legacy, Surround & Voice', mime: 'audio/amr-wb' },
  { ext: 'gsm', label: 'GSM — Telephony speech codec', group: 'Legacy, Surround & Voice', mime: 'audio/x-gsm' },
  { ext: 'mp2', label: 'MP2 — MPEG Layer 2 audio', group: 'Legacy, Surround & Voice', mime: 'audio/mpeg' }
];

async function fetchToBlobUrl(url, mimeType) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
  const buf = await res.arrayBuffer();
  return URL.createObjectURL(new Blob([buf], { type: mimeType }));
}

async function buildSameOriginWorkerUrl(esmBase) {
  const res = await fetch(`${esmBase}/worker.js`);
  if (!res.ok) throw new Error(`Failed to fetch FFmpeg worker (${res.status})`);
  let src = await res.text();
  // Rewrite relative imports inside worker.js to absolute CDN URLs so a Blob module worker can resolve them
  src = src.replace(/from\s+(['"])\.\/([^'"]+)\1/g, (_, q, file) => `from ${q}${esmBase}/${file}${q}`);
  src = src.replace(/import\s*\(\s*(['"])\.\/([^'"]+)\1\s*\)/g, (_, q, file) => `import(${q}${esmBase}/${file}${q})`);
  return URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
}

async function ensureFFmpeg(onStatus) {
  if (ffmpegInstance) return ffmpegInstance;
  if (!ffmpegLoadPromise) {
    ffmpegLoadPromise = (async () => {
      onStatus?.('Loading FFmpeg engine (first time only, ~30 MB)...');
      const ffmpegEsmBase = 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm';
      const coreBase = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';

      const { FFmpeg } = await import(`${ffmpegEsmBase}/index.js`);
      const ffmpeg = new FFmpeg();
      ffmpeg.on('log', ({ message }) => {
        if (!message) return;
        recentLogs.push(message);
        if (recentLogs.length > 12) recentLogs.shift();
      });
      ffmpeg.on('progress', ({ progress }) => {
        if (activeProgressCb && Number.isFinite(progress)) {
          activeProgressCb(Math.max(0, Math.min(100, Math.round(progress * 100))));
        }
      });

      const [classWorkerURL, coreURL, wasmURL] = await Promise.all([
        buildSameOriginWorkerUrl(ffmpegEsmBase),
        fetchToBlobUrl(`${coreBase}/ffmpeg-core.js`, 'text/javascript'),
        fetchToBlobUrl(`${coreBase}/ffmpeg-core.wasm`, 'application/wasm')
      ]);

      await ffmpeg.load({ classWorkerURL, coreURL, wasmURL });
      ffmpegInstance = ffmpeg;
      return ffmpeg;
    })().catch((err) => {
      ffmpegLoadPromise = null;
      throw new Error(
        `Could not load FFmpeg WASM engine (internet required on first Video/Audio conversion): ${err?.message || err}`
      );
    });
  }
  return ffmpegLoadPromise;
}

function buildVideoArgs(ext, quality01) {
  const q = Math.max(0.1, Math.min(1, quality01));
  const crf = Math.round(36 - q * 20); // 100% -> 16 (near-lossless), 10% -> 34
  const qscale = Math.max(2, Math.round(16 - q * 14)); // 100% -> 2, 10% -> 15
  const vBitrate = `${Math.round(300 + q * 3700)}k`;
  const aBitrate = `${Math.round(96 + q * 224)}k`;
  const evenScale = ['-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2'];

  switch (ext) {
    case 'mp4':
    case 'm4v':
    case 'mov':
    case 'qt':
      return [...evenScale, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', aBitrate];
    case 'mkv':
      return [...evenScale, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', aBitrate];
    case 'webm':
      return [...evenScale, '-c:v', 'libvpx', '-b:v', vBitrate, '-c:a', 'libvorbis', '-q:a', String(Math.max(2, Math.round(q * 8)))];
    case 'avi':
      return [...evenScale, '-c:v', 'mpeg4', '-q:v', String(qscale), '-c:a', 'libmp3lame', '-b:a', aBitrate];
    case 'wmv':
    case 'asf':
      return [...evenScale, '-c:v', 'wmv2', '-q:v', String(qscale), '-c:a', 'wmav2', '-b:a', aBitrate];
    case 'flv':
    case 'f4v':
      return [...evenScale, '-c:v', 'flv', '-q:v', String(qscale), '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k'];
    case 'swf':
      return [...evenScale, '-c:v', 'flv', '-pix_fmt', 'yuv420p', '-ar', '44100', '-c:a', 'libmp3lame', '-f', 'swf'];
    case 'ogv':
    case 'ogg':
      return [...evenScale, '-c:v', 'libtheora', '-q:v', String(Math.max(2, Math.round(q * 9))), '-c:a', 'libvorbis', '-q:a', String(Math.max(2, Math.round(q * 8)))];
    case 'mpg':
    case 'mpeg':
    case 'mpe':
    case 'vob':
      return [...evenScale, '-c:v', 'mpeg2video', '-pix_fmt', 'yuv420p', '-q:v', String(qscale), '-c:a', 'mp2', '-b:a', '192k'];
    case 'mpv':
    case 'm2v':
      return [...evenScale, '-c:v', 'mpeg2video', '-pix_fmt', 'yuv420p', '-q:v', String(qscale), '-an'];
    case 'ts':
    case 'mts':
    case 'm2ts':
      return [...evenScale, '-c:v', 'mpeg2video', '-pix_fmt', 'yuv420p', '-q:v', String(qscale), '-c:a', 'mp2', '-b:a', '192k', '-f', 'mpegts'];
    case '3gp':
    case '3g2':
      return [...evenScale, '-c:v', 'mpeg4', '-q:v', String(qscale), '-c:a', 'aac', '-ar', '16000', '-ac', '1', '-b:a', '48k'];
    case 'mxf':
      return [...evenScale, '-c:v', 'mpeg2video', '-pix_fmt', 'yuv420p', '-q:v', String(qscale), '-c:a', 'pcm_s16le', '-ar', '48000'];
    case 'roq':
      return ['-vf', 'scale=trunc(iw/16)*16:trunc(ih/16)*16', '-c:v', 'roq', '-c:a', 'roq_dpcm', '-ar', '22050'];
    case 'yuv':
      return [...evenScale, '-pix_fmt', 'yuv420p', '-f', 'rawvideo'];
    default:
      return [];
  }
}

function buildAudioArgs(ext, quality01) {
  const q = Math.max(0.1, Math.min(1, quality01));
  const kbps = Math.round(64 + q * 256); // 64k..320k
  const vq = Math.max(1, Math.round(q * 10));

  switch (ext) {
    case 'mp3':
      return ['-vn', '-c:a', 'libmp3lame', '-b:a', `${kbps}k`];
    case 'mp2':
      return ['-vn', '-c:a', 'mp2', '-b:a', `${Math.min(384, kbps)}k`];
    case 'wav':
      return ['-vn', '-c:a', 'pcm_s16le'];
    case 'm4a':
      return ['-vn', '-c:a', 'aac', '-b:a', `${kbps}k`];
    case 'aac':
      return ['-vn', '-c:a', 'aac', '-b:a', `${kbps}k`, '-f', 'adts'];
    case 'flac':
      return ['-vn', '-c:a', 'flac'];
    case 'ogg':
    case 'oga':
      return ['-vn', '-c:a', 'libvorbis', '-q:a', String(vq)];
    case 'opus':
      return ['-vn', '-c:a', 'libopus', '-b:a', `${Math.max(48, Math.round(kbps * 0.8))}k`];
    case 'alac':
      return ['-vn', '-c:a', 'alac', '-f', 'ipod'];
    case 'aiff':
    case 'aif':
    case 'aifc':
      return ['-vn', '-c:a', 'pcm_s16be', '-f', 'aiff'];
    case 'caf':
      return ['-vn', '-c:a', 'pcm_s16be', '-f', 'caf'];
    case 'wv':
      return ['-vn', '-c:a', 'wavpack'];
    case 'mka':
      return ['-vn', '-c:a', 'flac', '-f', 'matroska'];
    case 'pcm':
      return ['-vn', '-c:a', 'pcm_s16le', '-f', 's16le'];
    case 'wma':
      return ['-vn', '-c:a', 'wmav2', '-b:a', `${kbps}k`];
    case 'ac3':
      return ['-vn', '-c:a', 'ac3', '-b:a', `${Math.max(128, Math.min(448, kbps))}k`];
    case 'dts':
      return ['-vn', '-c:a', 'dca', '-strict', '-2', '-ar', '48000', '-b:a', '768k'];
    case 'au':
    case 'snd':
      return ['-vn', '-c:a', 'pcm_s16be', '-f', 'au'];
    case 'voc':
      return ['-vn', '-c:a', 'pcm_u8', '-f', 'voc'];
    case 'amr':
      return ['-vn', '-c:a', 'libopencore_amrnb', '-ar', '8000', '-ac', '1', '-b:a', '12.2k'];
    case 'awb':
      return ['-vn', '-c:a', 'libvo_amrwbenc', '-ar', '16000', '-ac', '1'];
    case 'gsm':
      return ['-vn', '-c:a', 'gsm', '-ar', '8000', '-ac', '1'];
    default:
      return ['-vn'];
  }
}

export async function runMediaBatch({ queue, mode, formatExt, quality = 1, filePrefix = '', zip = false, onRowStatus, onProgress }) {
  cancelRequested = false;
  const catalog = mode === 'video' ? VIDEO_OUTPUT_FORMATS : AUDIO_OUTPUT_FORMATS;
  const spec = catalog.find((f) => f.ext === formatExt) || { ext: formatExt, mime: 'application/octet-stream' };
  const outExt = spec.fileExt || spec.ext;

  const makeZip = Boolean(zip) && queue.length > 1;
  const batchZip = makeZip && typeof JSZip !== 'undefined' ? new JSZip() : null;
  const usedNames = new Set();
  const failedIds = [];
  let successCount = 0;

  const uniqueFilename = (base, ext) => {
    const prefix = (filePrefix || '').replace(/[\\/:*?"<>|]/g, '');
    const safeBase = base || 'converted';
    let candidate = `${prefix}${safeBase}.${ext}`;
    let n = 1;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${prefix}${safeBase} (${n++}).${ext}`;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  };

  let ffmpeg;
  try {
    ffmpeg = await ensureFFmpeg((msg) => onProgress(0, msg));
  } catch (err) {
    for (const item of queue) {
      failedIds.push(item.id);
      onRowStatus(item.id, { state: 'error', message: err.message });
    }
    onProgress(0, 'FFmpeg failed to load');
    return { successCount: 0, total: queue.length, failedIds, cancelled: false };
  }

  for (let i = 0; i < queue.length; i++) {
    if (cancelRequested) break;
    const { id, file } = queue[i];
    const dot = file.name.lastIndexOf('.');
    const inExt = dot > 0 ? file.name.slice(dot + 1).replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin' : 'bin';
    const inName = `in_${i}.${inExt}`;
    const outNameFs = `out_${i}.${outExt}`;
    recentLogs = [];

    onProgress(Math.round((i / queue.length) * 100), `Converting ${i + 1}/${queue.length}: ${file.name}`);
    onRowStatus(id, { state: 'processing', message: 'Reading file...' });

    try {
      const fileBytes = new Uint8Array(await file.arrayBuffer());
      if (cancelRequested) break;
      await ffmpeg.writeFile(inName, fileBytes);

      const codecArgs = mode === 'video' ? buildVideoArgs(spec.ext, quality) : buildAudioArgs(spec.ext, quality);
      activeProgressCb = (pct) => {
        const overall = Math.round(((i + pct / 100) / queue.length) * 100);
        onProgress(overall, `Converting ${i + 1}/${queue.length} (${pct}%): ${file.name}`);
        onRowStatus(id, { state: 'processing', message: `Encoding ${outExt.toUpperCase()}... ${pct}%` });
      };

      const ret = await ffmpeg.exec(['-i', inName, ...codecArgs, '-y', outNameFs]);

      if (cancelRequested) {
        onRowStatus(id, { state: 'error', message: 'Cancelled by user.' });
        failedIds.push(id);
        break;
      }
      if (ret !== 0) {
        const tail = recentLogs.filter((l) => /error|invalid|unknown|unsupported|not contain|failed/i.test(l)).slice(-1)[0]
          || recentLogs.slice(-1)[0]
          || `exit ${ret}`;
        throw new Error(`FFmpeg failed for ${outExt.toUpperCase()}: ${tail}`);
      }

      const outData = await ffmpeg.readFile(outNameFs);
      // Use outData directly (NOT outData.buffer) so only the exact file bytes are wrapped
      const blob = new Blob([outData], { type: spec.mime });
      const base = (dot > 0 ? file.name.slice(0, dot) : file.name) || 'converted';
      const dlName = uniqueFilename(base, outExt);

      if (batchZip) {
        batchZip.file(dlName, blob);
      } else {
        downloadBlobSafely(blob, dlName);
        if (queue.length > 1) await new Promise((r) => setTimeout(r, 180));
      }

      successCount++;
      const sizeStr = blob.size < 1048576
        ? `${(blob.size / 1024).toFixed(1)} KB`
        : `${(blob.size / 1048576).toFixed(2)} MB`;
      onRowStatus(id, { state: 'done', message: `Converted → ${sizeStr}` });
    } catch (err) {
      if (cancelRequested) {
        onRowStatus(id, { state: 'error', message: 'Cancelled by user.' });
      } else {
        console.error(`[Media Converter] Error converting "${file.name}":`, err);
        onRowStatus(id, {
          state: 'error',
          message: err?.message || `Failed to convert to ${outExt.toUpperCase()}.`
        });
      }
      failedIds.push(id);
    } finally {
      activeProgressCb = null;
      if (ffmpegInstance) {
        try { await ffmpegInstance.deleteFile(inName); } catch { /* ignore */ }
        try { await ffmpegInstance.deleteFile(outNameFs); } catch { /* ignore */ }
      }
    }
  }

  if (batchZip && successCount > 0 && !cancelRequested) {
    onProgress(95, 'Streaming ZIP archive...');
    const zipBlob = await generateZipBlobStreamed(batchZip, (pct) => {
      onProgress(pct, `Creating ZIP (${pct}%)...`);
    });
    downloadBlobSafely(zipBlob, `converted_${mode}.zip`);
  }

  onProgress(
    cancelRequested ? 0 : 100,
    cancelRequested ? 'Conversion cancelled' : `Completed: ${successCount}/${queue.length} converted`
  );
  return { successCount, total: queue.length, failedIds, cancelled: cancelRequested };
}
