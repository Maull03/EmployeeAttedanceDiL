import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

import { Icon } from '@/components/Icon';
import {
  AdminPalette,
  Radius,
  SemanticPalette,
  Space,
} from '@/constants/theme';
import type { PoseCapture } from './useFaceCapture';

interface PoseGuideProps {
  captures: PoseCapture[];
  activePoseIndex: number;
  onSelectPose: (index: number) => void;
}

const POSE_SHORT: Record<string, string> = {
  Depan: 'Depan',
  'Sedikit ke kiri': 'Kiri',
  'Sedikit ke kanan': 'Kanan',
  'Sedikit ke atas': 'Atas',
  'Sedikit ke bawah': 'Bawah',
};

const POSE_DOT_OFFSET: Record<string, { dx: number; dy: number }> = {
  Depan: { dx: 0, dy: 0 },
  'Sedikit ke kiri': { dx: -6, dy: 0 },
  'Sedikit ke kanan': { dx: 6, dy: 0 },
  'Sedikit ke atas': { dx: 0, dy: -6 },
  'Sedikit ke bawah': { dx: 0, dy: 6 },
};

export function PoseGuide({
  captures,
  activePoseIndex,
  onSelectPose,
}: PoseGuideProps) {
  return (
    <View style={styles.container}>
      {captures.map((cap, index) => {
        const isActive = index === activePoseIndex;
        const isCaptured = cap.uri !== null;
        const isFailed = cap.ok === false;
        const isPassed = cap.ok === true;

        let borderColor: string = AdminPalette.borderStrong;
        let bgColor: string = AdminPalette.surface;
        let dotColor: string = AdminPalette.textMuted;

        if (isActive) {
          borderColor = AdminPalette.primary;
          bgColor = AdminPalette.primaryMuted;
          dotColor = AdminPalette.primary;
        } else if (isFailed) {
          borderColor = SemanticPalette.danger;
          bgColor = SemanticPalette.dangerTint;
          dotColor = SemanticPalette.danger;
        } else if (isPassed) {
          borderColor = SemanticPalette.success;
          bgColor = SemanticPalette.successTint;
          dotColor = SemanticPalette.success;
        } else if (isCaptured) {
          borderColor = AdminPalette.accent;
          bgColor = AdminPalette.accentMuted;
          dotColor = AdminPalette.accent;
        }

        const offset = POSE_DOT_OFFSET[cap.pose] ?? { dx: 0, dy: 0 };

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
                { borderColor, backgroundColor: bgColor },
              ]}
            >
              {/* Directional gaze dot */}
              <View
                style={[
                  styles.gazeDot,
                  {
                    backgroundColor: dotColor,
                    transform: [{ translateX: offset.dx }, { translateY: offset.dy }],
                  },
                ]}
              />

              {isCaptured ? (
                <View
                  style={[
                    styles.statusBadge,
                    isFailed
                      ? styles.badgeFail
                      : isPassed
                        ? styles.badgePass
                        : styles.badgeCaptured,
                  ]}
                >
                  {isFailed ? (
                    <Icon name="x" size={9} color="#FFFFFF" />
                  ) : isPassed ? (
                    <Icon name="check" size={9} color="#FFFFFF" />
                  ) : (
                    <View style={styles.capturedDot} />
                  )}
                </View>
              ) : null}
            </View>

            <Text
              style={[
                styles.poseLabel,
                isActive && styles.poseLabelActive,
                isFailed && styles.poseLabelFail,
              ]}
              numberOfLines={1}
            >
              {POSE_SHORT[cap.pose] ?? cap.pose}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Space.xs,
    paddingTop: Space.sm,
  },
  poseItem: {
    flex: 1,
    alignItems: 'center',
    minHeight: 68,
  },
  poseCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  gazeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusBadge: {
    position: 'absolute',
    bottom: -3,
    right: -3,
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePass: {
    backgroundColor: SemanticPalette.success,
  },
  badgeFail: {
    backgroundColor: SemanticPalette.danger,
  },
  badgeCaptured: {
    backgroundColor: AdminPalette.accent,
  },
  capturedDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  poseLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: AdminPalette.textSecondary,
    textAlign: 'center',
  },
  poseLabelActive: {
    color: AdminPalette.primary,
    fontWeight: '700',
  },
  poseLabelFail: {
    color: SemanticPalette.danger,
  },
  pillHint: {
    borderRadius: Radius.sm,
  },
});
