import { useEffect, useState, type RefObject } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { CameraView, type CameraView as CameraViewType } from 'expo-camera';

import { KioskPalette, Radius } from '@/constants/theme';

interface CameraFrameProps {
  cameraRef: RefObject<CameraViewType | null>;
}

export function CameraFrame({ cameraRef }: CameraFrameProps) {
  const [pulse] = useState(() => new Animated.Value(0.6));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1100,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.55,
          duration: 1100,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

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
      <Animated.View
        style={[styles.overlay, { opacity: pulse }]}
        pointerEvents="none"
      >
        <View style={styles.cornerTL} />
        <View style={styles.cornerTR} />
        <View style={styles.cornerBL} />
        <View style={styles.cornerBR} />
        <View style={styles.ovalBorder} />
      </Animated.View>
    </View>
  );
}

const CORNER_LEN = 24;

const styles = StyleSheet.create({
  container: {
    width: '100%',
    aspectRatio: 3 / 4,
    backgroundColor: '#000',
    borderRadius: Radius.xl,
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
    borderColor: 'rgba(255, 255, 255, 0.72)',
    borderStyle: 'dashed',
  },
  cornerTL: {
    position: 'absolute',
    top: 18,
    left: 18,
    width: CORNER_LEN,
    height: CORNER_LEN,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderTopLeftRadius: 6,
    borderColor: KioskPalette.accent,
  },
  cornerTR: {
    position: 'absolute',
    top: 18,
    right: 18,
    width: CORNER_LEN,
    height: CORNER_LEN,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderTopRightRadius: 6,
    borderColor: KioskPalette.accent,
  },
  cornerBL: {
    position: 'absolute',
    bottom: 18,
    left: 18,
    width: CORNER_LEN,
    height: CORNER_LEN,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderBottomLeftRadius: 6,
    borderColor: KioskPalette.accent,
  },
  cornerBR: {
    position: 'absolute',
    bottom: 18,
    right: 18,
    width: CORNER_LEN,
    height: CORNER_LEN,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderBottomRightRadius: 6,
    borderColor: KioskPalette.accent,
  },
});
