import { View, StyleSheet } from 'react-native';
import { CameraView } from 'expo-camera';
import type { RefObject } from 'react';
import type { CameraView as CameraViewType } from 'expo-camera';

import { KioskPalette, Radius } from '@/constants/theme';

interface CameraFrameProps {
  cameraRef: RefObject<CameraViewType | null>;
}

export function CameraFrame({ cameraRef }: CameraFrameProps) {
  return (
    <View style={styles.container}>
      <CameraView
        ref={cameraRef}
        style={styles.camera}
        facing="front"
        mode="video"
        videoQuality="480p"
        mute
      />
      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.cornerTL} />
        <View style={styles.cornerTR} />
        <View style={styles.cornerBL} />
        <View style={styles.cornerBR} />
        <View style={styles.ovalBorder} />
      </View>
    </View>
  );
}

const CORNER_LEN = 22;

const styles = StyleSheet.create({
  container: {
    width: '100%',
    aspectRatio: 3 / 4,
    backgroundColor: '#000',
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: KioskPalette.border,
    overflow: 'hidden',
    position: 'relative',
  },
  camera: { flex: 1 },
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ovalBorder: {
    width: '66%',
    height: '72%',
    borderRadius: 200,
    borderWidth: 2,
    borderColor: 'rgba(106, 196, 183, 0.7)',
    borderStyle: 'dashed',
  },
  cornerTL: {
    position: 'absolute',
    top: 16,
    left: 16,
    width: CORNER_LEN,
    height: CORNER_LEN,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderColor: KioskPalette.accent,
  },
  cornerTR: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: CORNER_LEN,
    height: CORNER_LEN,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderColor: KioskPalette.accent,
  },
  cornerBL: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    width: CORNER_LEN,
    height: CORNER_LEN,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderColor: KioskPalette.accent,
  },
  cornerBR: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    width: CORNER_LEN,
    height: CORNER_LEN,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderColor: KioskPalette.accent,
  },
});
