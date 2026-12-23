export const PREFERRED_CAMERA_STORAGE_KEY = 'workstation_preferred_camera_id';

export function isLogitechDevice(label: string): boolean {
  return /\b(logitech|logi)\b/i.test(label || '');
}

export interface CameraSelectionResult {
  selected: MediaDeviceInfo | null;
  isLogitech: boolean;
  multipleLogitechChoices: MediaDeviceInfo[];
  usedSavedDevice: boolean;
}

export function selectCameraDevice(
  devices: MediaDeviceInfo[],
  savedDeviceId: string | null,
): CameraSelectionResult {
  const videoDevices = devices.filter((d) => d.kind === 'videoinput');
  if (videoDevices.length === 0) {
    return {
      selected: null,
      isLogitech: false,
      multipleLogitechChoices: [],
      usedSavedDevice: false,
    };
  }

  // Priority 1: saved device ID if still present
  if (savedDeviceId) {
    const saved = videoDevices.find((d) => d.deviceId === savedDeviceId);
    if (saved) {
      return {
        selected: saved,
        isLogitech: isLogitechDevice(saved.label),
        multipleLogitechChoices: [],
        usedSavedDevice: true,
      };
    }
  }

  // Priority 2: detected Logitech / Logi USB webcam(s)
  const logitechDevices = videoDevices.filter((d) => isLogitechDevice(d.label));
  if (logitechDevices.length === 1) {
    return {
      selected: logitechDevices[0],
      isLogitech: true,
      multipleLogitechChoices: [],
      usedSavedDevice: false,
    };
  }
  if (logitechDevices.length > 1) {
    return {
      selected: logitechDevices[0],
      isLogitech: true,
      multipleLogitechChoices: logitechDevices,
      usedSavedDevice: false,
    };
  }

  // Priority 3: default available fallback camera
  return {
    selected: videoDevices[0],
    isLogitech: false,
    multipleLogitechChoices: [],
    usedSavedDevice: false,
  };
}

export function readPreferredCameraId(): string | null {
  try {
    return window.localStorage.getItem(PREFERRED_CAMERA_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function savePreferredCameraId(deviceId: string | null): void {
  try {
    if (!deviceId) {
      window.localStorage.removeItem(PREFERRED_CAMERA_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PREFERRED_CAMERA_STORAGE_KEY, deviceId);
    }
  } catch {
    /* ignore storage failures */
  }
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      /* ignore track stop error */
    }
  }
}
