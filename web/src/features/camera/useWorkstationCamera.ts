import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isLogitechDevice,
  readPreferredCameraId,
  savePreferredCameraId,
  selectCameraDevice,
  stopMediaStream,
} from './cameraManager';

export type CameraStatus =
  | 'idle'
  | 'prompt_needed'
  | 'connecting'
  | 'ready'
  | 'recording'
  | 'disconnected'
  | 'permission_denied'
  | 'busy'
  | 'unavailable';

export interface UseWorkstationCameraResult {
  status: CameraStatus;
  errorMessage: string | null;
  devices: MediaDeviceInfo[];
  selectedDevice: MediaDeviceInfo | null;
  isLogitech: boolean;
  multipleLogitechChoices: MediaDeviceInfo[];
  stream: MediaStream | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  activateCamera: (preferredDeviceId?: string) => Promise<void>;
  selectDevice: (deviceId: string) => Promise<void>;
  stopCamera: () => void;
  setRecordingActive: (recording: boolean) => void;
  captureJpegFrame: (quality?: number) => Promise<{ blob: Blob; hashHex: string } | null>;
}

async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const bytes = new Uint8Array(buf);
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function mapMediaError(err: unknown): { status: CameraStatus; message: string } {
  const name = (err as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      status: 'permission_denied',
      message: 'Izin kamera ditolak oleh browser. Klik ikon kamera di bilah alamat browser untuk mengizinkan, lalu klik Coba Lagi.',
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      status: 'busy',
      message: 'Kamera sedang digunakan oleh aplikasi lain. Tutup aplikasi tersebut lalu coba lagi.',
    };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return {
      status: 'unavailable',
      message: 'Perangkat kamera tidak ditemukan atau terputus. Pastikan webcam USB terpasang.',
    };
  }
  return {
    status: 'unavailable',
    message: 'Tidak dapat mengakses kamera browser.',
  };
}

export function useWorkstationCamera(autoStartWhenGranted = true): UseWorkstationCameraResult {
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<MediaDeviceInfo | null>(null);
  const [multipleLogitechChoices, setMultipleLogitechChoices] = useState<MediaDeviceInfo[]>([]);
  const [stream, setStream] = useState<MediaStream | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const activeRef = useRef(true);
  const sessionSeqRef = useRef(0);
  const wasActiveBeforeHideRef = useRef(false);
  const statusRef = useRef<CameraStatus>('idle');

  statusRef.current = status;

  const stopCameraInternal = useCallback((nextStatus: CameraStatus = 'idle') => {
    sessionSeqRef.current += 1;
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (activeRef.current) {
      setStatus(nextStatus);
    }
  }, []);

  const attachStream = useCallback((nextStream: MediaStream) => {
    streamRef.current = nextStream;
    setStream(nextStream);
    if (videoRef.current) {
      videoRef.current.srcObject = nextStream;
      void videoRef.current.play().catch(() => {
        /* autoplay handled by muted attribute */
      });
    }
  }, []);

  const openStreamForConstraints = useCallback(
    async (deviceId?: string): Promise<MediaStream> => {
      const videoConstraint: MediaTrackConstraints = deviceId
        ? {
            deviceId: { exact: deviceId },
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, min: 15 },
          }
        : {
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, min: 15 },
          };

      return navigator.mediaDevices.getUserMedia({
        video: videoConstraint,
        audio: false,
      });
    },
    [],
  );

  const activateCamera = useCallback(
    async (preferredDeviceId?: string) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('unavailable');
        setErrorMessage('Browser tidak mendukung akses kamera (MediaDevices API). Gunakan Chrome atau Edge.');
        return;
      }

      const seq = sessionSeqRef.current + 1;
      sessionSeqRef.current = seq;
      setErrorMessage(null);
      setStatus('connecting');

      stopMediaStream(streamRef.current);
      streamRef.current = null;
      setStream(null);

      try {
        const savedId = preferredDeviceId ?? readPreferredCameraId();
        let activeStream: MediaStream;

        try {
          activeStream = await openStreamForConstraints(savedId ?? undefined);
        } catch (firstErr) {
          const firstErrName = (firstErr as { name?: string })?.name ?? '';
          // Saved device ID may be stale after USB replug — fall back to generic video-only stream
          if (savedId && (firstErrName === 'OverconstrainedError' || firstErrName === 'NotFoundError')) {
            try {
              activeStream = await openStreamForConstraints(undefined);
            } catch (secondErr) {
              const secondErrName = (secondErr as { name?: string })?.name ?? '';
              if (secondErrName === 'OverconstrainedError') {
                activeStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
              } else {
                throw secondErr;
              }
            }
          } else if (firstErrName === 'OverconstrainedError') {
            activeStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          } else {
            throw firstErr;
          }
        }

        if (!activeRef.current || sessionSeqRef.current !== seq) {
          stopMediaStream(activeStream);
          return;
        }

        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = allDevices.filter((d) => d.kind === 'videoinput');
        setDevices(videoInputs);

        const selection = selectCameraDevice(videoInputs, preferredDeviceId ?? readPreferredCameraId());
        setMultipleLogitechChoices(selection.multipleLogitechChoices);

        const currentTrackDeviceId = activeStream.getVideoTracks()[0]?.getSettings?.().deviceId ?? null;
        if (
          selection.selected &&
          currentTrackDeviceId &&
          selection.selected.deviceId !== currentTrackDeviceId &&
          (selection.isLogitech || selection.usedSavedDevice)
        ) {
          // Switch immediately to preferred Logitech device discovered after permission granted
          stopMediaStream(activeStream);
          activeStream = await openStreamForConstraints(selection.selected.deviceId);
          if (!activeRef.current || sessionSeqRef.current !== seq) {
            stopMediaStream(activeStream);
            return;
          }
        }

        const finalDevice =
          selection.selected ??
          videoInputs.find((d) => d.deviceId === currentTrackDeviceId) ??
          videoInputs[0] ??
          null;

        if (finalDevice && selection.multipleLogitechChoices.length === 0) {
          savePreferredCameraId(finalDevice.deviceId);
        }

        const videoTrack = activeStream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.addEventListener('ended', () => {
            if (!activeRef.current || sessionSeqRef.current !== seq) return;
            setStatus('disconnected');
            setErrorMessage('Kamera terputus. Sambungkan kembali webcam USB untuk melanjutkan.');
            setStream(null);
            streamRef.current = null;
          });
        }

        setSelectedDevice(finalDevice);
        attachStream(activeStream);
        setStatus('ready');
      } catch (err) {
        if (!activeRef.current || sessionSeqRef.current !== seq) return;
        const mapped = mapMediaError(err);
        setStatus(mapped.status);
        setErrorMessage(mapped.message);
      }
    },
    [attachStream, openStreamForConstraints],
  );

  const selectDevice = useCallback(
    async (deviceId: string) => {
      savePreferredCameraId(deviceId);
      setMultipleLogitechChoices([]);
      await activateCamera(deviceId);
    },
    [activateCamera],
  );

  const stopCamera = useCallback(() => {
    stopCameraInternal('idle');
  }, [stopCameraInternal]);

  const setRecordingActive = useCallback((recording: boolean) => {
    setStatus((prev) => {
      if (recording) return 'recording';
      return prev === 'recording' ? 'ready' : prev;
    });
  }, []);

  const captureJpegFrame = useCallback(
    async (quality = 0.92): Promise<{ blob: Blob; hashHex: string } | null> => {
      const video = videoRef.current;
      if (!video || !streamRef.current || video.videoWidth === 0 || video.videoHeight === 0) {
        return null;
      }
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/jpeg', quality);
      });
      if (!blob) return null;
      const hashHex = await sha256Hex(blob);
      return { blob, hashHex };
    },
    [],
  );

  useEffect(() => {
    activeRef.current = true;
    let permStatus: PermissionStatus | null = null;

    async function checkPermissionAndInit() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('unavailable');
        setErrorMessage('Browser tidak mendukung kamera (MediaDevices API).');
        return;
      }

      if (navigator.permissions?.query) {
        try {
          permStatus = await navigator.permissions.query({
            name: 'camera' as PermissionName,
          });
          if (!activeRef.current) return;
          if (permStatus.state === 'granted' && autoStartWhenGranted) {
            await activateCamera();
          } else if (permStatus.state === 'denied') {
            setStatus('permission_denied');
            setErrorMessage('Izin kamera diblokir di browser. Aktifkan izin kamera pada bilah alamat lalu klik Coba Lagi.');
          } else {
            setStatus('prompt_needed');
          }
          permStatus.onchange = () => {
            if (!activeRef.current || !permStatus) return;
            if (permStatus.state === 'denied') {
              stopCameraInternal('permission_denied');
              setErrorMessage('Izin kamera dicabut oleh pengguna.');
            } else if (permStatus.state === 'granted' && autoStartWhenGranted) {
              void activateCamera();
            }
          };
          return;
        } catch {
          /* Permissions API may not support 'camera' in all browsers */
        }
      }

      setStatus('prompt_needed');
    }

    void checkPermissionAndInit();

    const handleDeviceChange = async () => {
      if (!activeRef.current || !navigator.mediaDevices?.enumerateDevices) return;
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all.filter((d) => d.kind === 'videoinput');
      setDevices(videoInputs);

      const cur = statusRef.current;
      if (videoInputs.length === 0 && (cur === 'ready' || cur === 'recording')) {
        stopCameraInternal('disconnected');
        setErrorMessage('Kamera USB terputus.');
      } else if (videoInputs.length > 0 && cur === 'disconnected') {
        await activateCamera();
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (statusRef.current === 'ready' || statusRef.current === 'recording') {
          wasActiveBeforeHideRef.current = true;
          stopCameraInternal('idle');
        }
      } else if (wasActiveBeforeHideRef.current) {
        wasActiveBeforeHideRef.current = false;
        void activateCamera();
      }
    };

    navigator.mediaDevices?.addEventListener?.('devicechange', handleDeviceChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      activeRef.current = false;
      if (permStatus) permStatus.onchange = null;
      navigator.mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, [activateCamera, autoStartWhenGranted, stopCameraInternal]);

  return {
    status,
    errorMessage,
    devices,
    selectedDevice,
    isLogitech: isLogitechDevice(selectedDevice?.label ?? ''),
    multipleLogitechChoices,
    stream,
    videoRef,
    activateCamera,
    selectDevice,
    stopCamera,
    setRecordingActive,
    captureJpegFrame,
  };
}
