import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isLogitechDevice,
  PREFERRED_CAMERA_STORAGE_KEY,
  selectCameraDevice,
} from '@/features/camera/cameraManager';
import {
  mimeToExtensionAndType,
  negotiateVideoMimeType,
} from '@/features/camera/mediaRecorder';
import { useWorkstationCamera } from '@/features/camera/useWorkstationCamera';

function makeDevice(deviceId: string, label: string, kind: MediaDeviceKind = 'videoinput'): MediaDeviceInfo {
  return {
    deviceId,
    groupId: 'grp',
    kind,
    label,
    toJSON: () => ({ deviceId, groupId: 'grp', kind, label }),
  };
}

describe('Logitech webcam selection priority', () => {
  it('detects Logitech and Logi labels case-insensitively', () => {
    expect(isLogitechDevice('Logitech BRIO 4K')).toBe(true);
    expect(isLogitechDevice('HD Pro Webcam C920 (logi)')).toBe(true);
    expect(isLogitechDevice('Integrated Camera')).toBe(false);
    expect(isLogitechDevice('Sony Camera (Imaging Edge)')).toBe(false);
  });

  it('prefers saved device ID when still connected', () => {
    const devices = [
      makeDevice('cam-1', 'Logitech C920'),
      makeDevice('cam-2', 'Logi Webcam C270'),
    ];
    const result = selectCameraDevice(devices, 'cam-2');
    expect(result.selected?.deviceId).toBe('cam-2');
    expect(result.usedSavedDevice).toBe(true);
    expect(result.isLogitech).toBe(true);
    expect(result.multipleLogitechChoices).toHaveLength(0);
  });

  it('auto-selects single Logitech over integrated camera', () => {
    const devices = [
      makeDevice('cam-0', 'Integrated Laptop Webcam'),
      makeDevice('cam-logi', 'Logitech HD Webcam C920'),
    ];
    const result = selectCameraDevice(devices, 'stale-removed-id');
    expect(result.selected?.deviceId).toBe('cam-logi');
    expect(result.isLogitech).toBe(true);
  });

  it('exposes multi-Logitech selection list when none saved', () => {
    const devices = [
      makeDevice('logi-a', 'Logitech C920'),
      makeDevice('logi-b', 'Logitech C270'),
    ];
    const result = selectCameraDevice(devices, null);
    expect(result.multipleLogitechChoices).toHaveLength(2);
    expect(result.selected?.deviceId).toBe('logi-a');
  });

  it('falls back to default video input when no Logitech present', () => {
    const devices = [
      makeDevice('mic-1', 'USB Mic', 'audioinput'),
      makeDevice('usb-cam', 'USB Camera', 'videoinput'),
    ];
    const result = selectCameraDevice(devices, null);
    expect(result.selected?.deviceId).toBe('usb-cam');
    expect(result.isLogitech).toBe(false);
  });
});

describe('MediaRecorder MIME negotiation & extension mapping', () => {
  it('picks first supported MIME type in preference order', () => {
    expect(negotiateVideoMimeType((m) => m === 'video/webm;codecs=vp8')).toBe('video/webm;codecs=vp8');
    expect(negotiateVideoMimeType((m) => m === 'video/mp4')).toBe('video/mp4');
    expect(negotiateVideoMimeType(() => false)).toBeNull();
  });

  it('maps WebM to .webm and MP4 to .mp4 without mislabeling', () => {
    expect(mimeToExtensionAndType('video/webm;codecs=vp8')).toEqual({
      ext: 'webm',
      contentType: 'video/webm',
      filename: 'scan.webm',
    });
    expect(mimeToExtensionAndType('video/mp4')).toEqual({
      ext: 'mp4',
      contentType: 'video/mp4',
      filename: 'scan.mp4',
    });
  });
});

function makeFakeStream(deviceId = 'fallback-cam'): MediaStream {
  const track = {
    stop: vi.fn(),
    addEventListener: vi.fn(),
    getSettings: () => ({ deviceId }),
  };
  return {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
}

describe('useWorkstationCamera fallback & error mapping', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('falls back from stale savedDeviceId (NotFoundError) to relaxed video-only stream without audio', async () => {
    window.localStorage.setItem(PREFERRED_CAMERA_STORAGE_KEY, 'stale-usb-id');
    const calls: MediaStreamConstraints[] = [];
    const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
      calls.push(constraints);
      if (calls.length === 1) {
        const err = new Error('Requested device not found');
        err.name = 'NotFoundError';
        throw err;
      }
      if (calls.length === 2) {
        const err = new Error('Constraint unsupported');
        err.name = 'OverconstrainedError';
        throw err;
      }
      return makeFakeStream('fallback-cam');
    });

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: vi.fn(async () => [makeDevice('fallback-cam', 'USB Camera')]),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    const { result } = renderHook(() => useWorkstationCamera(false));
    await act(async () => {
      await result.current.activateCamera();
    });

    expect(calls).toHaveLength(3);
    expect(calls.every((c) => c.audio === false)).toBe(true);
    expect(calls[2]).toEqual({ video: true, audio: false });
    expect(result.current.status).toBe('ready');
    expect(result.current.selectedDevice?.deviceId).toBe('fallback-cam');
  });

  it('maps NotReadableError to busy and NotAllowedError to permission_denied', async () => {
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('in use'), { name: 'NotReadableError' }))
      .mockRejectedValueOnce(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: vi.fn(async () => []),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    const { result } = renderHook(() => useWorkstationCamera(false));
    await act(async () => {
      await result.current.activateCamera();
    });
    expect(result.current.status).toBe('busy');

    await act(async () => {
      await result.current.activateCamera();
    });
    expect(result.current.status).toBe('permission_denied');
  });
});
