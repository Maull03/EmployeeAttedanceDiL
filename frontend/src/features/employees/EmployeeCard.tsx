import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

import type { Employee } from '@/api/types';
import { Icon } from '@/components/Icon';
import {
  AdminPalette,
  SemanticPalette,
  Space,
} from '@/constants/theme';

interface EmployeeCardProps {
  employee: Employee;
  onPress: () => void;
}

export function EmployeeCard({ employee, onPress }: EmployeeCardProps) {
  const hasFace = employee.face_registered;

  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
    >
      <View style={[styles.avatar, !employee.is_active && styles.avatarInactive]}>
        <Text
          style={[styles.avatarText, !employee.is_active && styles.avatarTextInactive]}
        >
          {employee.full_name.charAt(0).toUpperCase()}
        </Text>
      </View>

      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {employee.full_name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {employee.employee_code}
          {employee.position ? ` · ${employee.position}` : ''}
        </Text>
      </View>

      <View style={styles.trailing}>
        <View style={styles.statusGroup}>
          <Text
            style={[
              styles.faceStatus,
              {
                color: !employee.is_active
                  ? SemanticPalette.dangerText
                  : hasFace
                    ? SemanticPalette.successText
                    : SemanticPalette.warningText,
              },
            ]}
          >
            {!employee.is_active
              ? 'Nonaktif'
              : hasFace
                ? `${employee.face_samples} Pose`
                : 'Belum Daftar'}
          </Text>
        </View>
        <Icon name="chevronRight" size={16} color={AdminPalette.textMuted} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 62,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    gap: Space.md,
    backgroundColor: AdminPalette.surface,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: AdminPalette.primaryMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInactive: {
    backgroundColor: AdminPalette.surfaceMuted,
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '600',
    color: AdminPalette.primary,
  },
  avatarTextInactive: {
    color: AdminPalette.textSecondary,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
    color: AdminPalette.text,
  },
  meta: {
    fontSize: 13,
    color: AdminPalette.textSecondary,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  statusGroup: {
    alignItems: 'flex-end',
  },
  faceStatus: {
    fontSize: 13,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
