/**
 * CameraFrame — tampilan kamera dengan overlay oval untuk layar scan.
 *
 * Rasio aspek 3:4 dan posisi CameraView dipertahankan ketat agar
 * koordinat frame video yang direkam tetap sinkron tanpa distorsi.
 */
import { View, StyleSheet } from 'react-native';
import { CameraView } from 'expo-camera';
import type { RefObject } from 'react';
import type { CameraView as CameraViewType } from 'expo-camera';

import { Shadows } from '@/constants/theme';

export type CameraFrameStatus = 'idle' | 'preparing' | 'recording' | 'success' | 'error';

interface CameraFrameProps {
  cameraRef: RefObject<CameraViewType | null>;
  status?: CameraFrameStatus;
}

const FRAME_BORDER_BY_STATUS: Record<CameraFrameStatus, string> = {
  idle: 'rgba(255, 255, 255, 0.45)',
  preparing: 'rgba(255, 255, 255, 0.72)',
  recording: 'rgba(239, 68, 68, 0.92)',
  success: 'rgba(34, 197, 94, 0.92)',
  error: 'rgba(239, 68, 68, 0.92)',
};

export function CameraFrame({ cameraRef, status = 'idle' }: CameraFrameProps) {
  const frameBorderColor = FRAME_BORDER_BY_STATUS[status];

  return (
    <View style={styles.outerFrame}>
      {/* Cincin specular luar (kosmetik pointerEvents="none") */}
      <View
        style={[styles.pulseRingOuter, { borderColor: frameBorderColor }]}
        pointerEvents="none"
      />
      <View style={[styles.container, { borderColor: frameBorderColor }]}>
        <CameraView
          ref={cameraRef}
          style={styles.camera}
          facing="front"
          mode="video"
          videoQuality="480p"
          mute
        />
        {/* Overlay oval bingkai wajah */}
        <View style={styles.overlay} pointerEvents="none">
          <View style={styles.ovalHalo} />
          <View
            style={[
              styles.ovalBorder,
              status === 'recording' && styles.ovalRecording,
            ]}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerFrame: {
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pulseRingOuter: {
    position: 'absolute',
    top: -6,
    left: -6,
    right: -6,
    bottom: -6,
    borderRadius: 34,
    borderWidth: 1,
    opacity: 0.45,
  },
  container: {
    width: '100%',
    aspectRatio: 3 / 4,
    backgroundColor: '#0B1220',
    borderRadius: 28,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 2,
    ...Shadows.hud,
  },
  camera: { flex: 1 },
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ovalHalo: {
    position: 'absolute',
    width: '78%',
    height: '81%',
    borderRadius: 220,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  ovalBorder: {
    width: '70%',
    height: '75%',
    borderRadius: 200,
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    borderStyle: 'dashed',
  },
  ovalRecording: {
    borderColor: 'rgba(248, 113, 113, 0.95)',
  },
});
