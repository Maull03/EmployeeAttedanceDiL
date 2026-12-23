import { Ionicons } from '@expo/vector-icons';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Palette } from '@/constants/theme';
import type { PoseCapture } from './useFaceCapture';

interface PoseGuideProps {
  captures: PoseCapture[];
  activePoseIndex: number;
  onSelectPose: (index: number) => void;
}

type IoniconName = keyof typeof Ionicons.glyphMap;

const POSE_ICONS: Record<string, IoniconName> = {
  'Depan': 'happy-outline',
  'Sedikit ke kiri': 'arrow-back-circle-outline',
  'Sedikit ke kanan': 'arrow-forward-circle-outline',
  'Sedikit ke atas': 'arrow-up-circle-outline',
  'Sedikit ke bawah': 'arrow-down-circle-outline',
};

export function PoseGuide({ captures, activePoseIndex, onSelectPose }: PoseGuideProps) {
  return (
    <View style={styles.container}>
      {captures.map((cap, index) => {
        const isActive = index === activePoseIndex;
        const isCaptured = cap.uri !== null;
        const isFailed = cap.ok === false;

        let borderColor: string = Palette.borderStrong;
        let iconColor: string = Palette.textMuted;
        if (isActive) {
          borderColor = Palette.primary;
          iconColor = Palette.primary;
        } else if (isFailed) {
          borderColor = Palette.danger;
          iconColor = Palette.danger;
        } else if (cap.ok === true) {
          borderColor = Palette.successBright;
          iconColor = Palette.successBright;
        } else if (isCaptured) {
          borderColor = Palette.warningBright;
          iconColor = Palette.warningBright;
        }

        return (
          <TouchableOpacity
            key={cap.pose}
            style={styles.poseItem}
            onPress={() => onSelectPose(index)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`Pilih pose ${cap.pose}`}
          >
            <View
              style={[
                styles.poseCircle,
                { borderColor },
                isActive && styles.poseCircleActive,
              ]}
            >
              <Ionicons
                name={POSE_ICONS[cap.pose] ?? 'happy-outline'}
                size={22}
                color={iconColor}
              />
              {isCaptured && (
                <View
                  style={[
                    styles.statusDot,
                    isFailed
                      ? styles.dotFail
                      : cap.ok === true
                        ? styles.dotOk
                        : styles.dotPending,
                  ]}
                >
                  <Ionicons
                    name={isFailed ? 'close' : cap.ok === true ? 'checkmark' : 'ellipsis-horizontal'}
                    size={10}
                    color="#FFFFFF"
                  />
                </View>
              )}
            </View>
            <Text
              style={[styles.poseLabel, isActive && styles.poseLabelActive]}
              numberOfLines={2}
            >
              {cap.pose}
            </Text>
            {isFailed && cap.reason && (
              <Text style={styles.poseError} numberOfLines={2}>
                {friendlyReason(cap.reason)}
              </Text>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function friendlyReason(reason: string): string {
  const map: Record<string, string> = {
    NO_FACE: 'Wajah tidak terdeteksi',
    MULTIPLE_FACES: 'Lebih dari 1 wajah',
    FACE_TOO_SMALL: 'Wajah terlalu kecil',
    IMAGE_BLURRY: 'Gambar buram',
  };
  return map[reason] ?? reason;
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 4,
    paddingVertical: 10,
  },
  poseItem: {
    alignItems: 'center',
    width: 62,
  },
  poseCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    backgroundColor: Palette.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  poseCircleActive: {
    backgroundColor: Palette.primarySoft,
  },
  statusDot: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Palette.surface,
  },
  dotOk: { backgroundColor: Palette.successBright },
  dotFail: { backgroundColor: Palette.danger },
  dotPending: { backgroundColor: Palette.warningBright },
  poseLabel: { fontSize: 10, color: Palette.textMuted, textAlign: 'center', fontWeight: '500' },
  poseLabelActive: { color: Palette.primary, fontWeight: '700' },
  poseError: { fontSize: 9, color: Palette.danger, textAlign: 'center', marginTop: 2, fontWeight: '600' },
});
