import { describe, expect, it } from 'vitest';
import {
  isLogitechDevice,
  selectCameraDevice,
} from '@/features/camera/cameraManager';
import {
  mimeToExtensionAndType,
  negotiateVideoMimeType,
} from '@/features/camera/mediaRecorder';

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
