export const CANDIDATE_MIME_TYPES = [
  'video/webm;codecs=vp8',
  'video/webm;codecs=vp9',
  'video/webm',
  'video/mp4',
] as const;

export function negotiateVideoMimeType(
  isSupported?: (mime: string) => boolean,
): string | null {
  const check =
    isSupported ??
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : () => false);

  for (const mime of CANDIDATE_MIME_TYPES) {
    try {
      if (check(mime)) return mime;
    } catch {
      /* skip unsupported probe */
    }
  }
  return null;
}

export function mimeToExtensionAndType(actualMime: string): {
  ext: 'webm' | 'mp4';
  contentType: 'video/webm' | 'video/mp4';
  filename: string;
} {
  const base = (actualMime || '').split(';')[0].trim().toLowerCase();
  if (base === 'video/mp4') {
    return { ext: 'mp4', contentType: 'video/mp4', filename: 'scan.mp4' };
  }
  return { ext: 'webm', contentType: 'video/webm', filename: 'scan.webm' };
}

export interface RecordedClip {
  file: File;
  mimeType: string;
  durationMs: number;
  sizeBytes: number;
}

export interface ActiveRecordingHandle {
  promise: Promise<RecordedClip>;
  cancel: () => void;
  stopEarly: () => void;
}

export function startVideoRecording(
  stream: MediaStream,
  options: {
    durationMs?: number;
    minBytes?: number;
    onProgress?: (elapsedMs: number, totalMs: number) => void;
  } = {},
): ActiveRecordingHandle {
  const durationMs = options.durationMs ?? 5000;
  const minBytes = options.minBytes ?? 1024;
  const videoTracks = stream.getVideoTracks();
  if (videoTracks.length === 0) {
    return {
      promise: Promise.reject(new Error('Stream kamera tidak memiliki trek video aktif.')),
      cancel: () => undefined,
      stopEarly: () => undefined,
    };
  }

  // Strictly video-only track stream (never audio)
  const videoOnlyStream = new MediaStream(videoTracks);
  const preferredMime = negotiateVideoMimeType();
  const recorderOptions: MediaRecorderOptions = preferredMime
    ? { mimeType: preferredMime }
    : {};

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(videoOnlyStream, recorderOptions);
  } catch (err) {
    return {
      promise: Promise.reject(err instanceof Error ? err : new Error('Gagal memulai perekaman.')),
      cancel: () => undefined,
      stopEarly: () => undefined,
    };
  }

  const chunks: BlobPart[] = [];
  let cancelled = false;
  let startedAt = 0;
  let stopTimer: number | null = null;
  let progressTimer: number | null = null;

  const cleanupTimers = () => {
    if (stopTimer !== null) {
      window.clearTimeout(stopTimer);
      stopTimer = null;
    }
    if (progressTimer !== null) {
      window.clearInterval(progressTimer);
      progressTimer = null;
    }
  };

  const stopEarly = () => {
    cleanupTimers();
    if (recorder.state === 'recording') {
      try {
        recorder.stop();
      } catch {
        /* ignore */
      }
    }
  };

  const cancel = () => {
    cancelled = true;
    stopEarly();
  };

  const promise = new Promise<RecordedClip>((resolve, reject) => {
    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    recorder.onerror = () => {
      cleanupTimers();
      reject(new Error('Terjadi kesalahan perekaman video di browser.'));
    };

    recorder.onstop = () => {
      cleanupTimers();
      if (cancelled) {
        reject(new Error('RECORDING_CANCELLED'));
        return;
      }
      const actualMime = recorder.mimeType || preferredMime || 'video/webm';
      const meta = mimeToExtensionAndType(actualMime);
      const blob = new Blob(chunks, { type: meta.contentType });
      if (blob.size < minBytes) {
        reject(new Error('Hasil rekaman kosong atau terlalu kecil. Silakan ulangi.'));
        return;
      }
      const file = new File([blob], meta.filename, { type: meta.contentType });
      resolve({
        file,
        mimeType: meta.contentType,
        durationMs: Date.now() - startedAt,
        sizeBytes: blob.size,
      });
    };

    startedAt = Date.now();
    recorder.start(250);

    if (options.onProgress) {
      options.onProgress(0, durationMs);
      progressTimer = window.setInterval(() => {
        const elapsed = Math.min(durationMs, Date.now() - startedAt);
        options.onProgress?.(elapsed, durationMs);
      }, 100);
    }

    stopTimer = window.setTimeout(stopEarly, durationMs);
  });

  return { promise, cancel, stopEarly };
}
