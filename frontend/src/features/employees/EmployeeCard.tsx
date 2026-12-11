import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

import type { Employee } from '@/api/types';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { AdminPalette, Radius, Space } from '@/constants/theme';

interface EmployeeCardProps {
  employee: Employee;
  onPress: () => void;
}

export function EmployeeCard({ employee, onPress }: EmployeeCardProps) {
  const hasFace = employee.face_registered;

  return (
    <TouchableOpacity
      style={[styles.card, !employee.is_active && styles.cardInactive]}
      onPress={onPress}
      activeOpacity={0.75}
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

        <View style={styles.badgeRow}>
          <Badge
            label={
              hasFace
                ? `Wajah terdaftar (${employee.face_samples})`
                : 'Belum ada wajah'
            }
            tone={hasFace ? 'success' : 'warning'}
          />
          {!employee.is_active ? <Badge label="Nonaktif" tone="danger" /> : null}
        </View>
      </View>

      <Icon name="chevronRight" size={18} color={AdminPalette.textMuted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: AdminPalette.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: AdminPalette.border,
    padding: Space.md + 2,
    gap: Space.md,
  },
  cardInactive: {
    backgroundColor: '#FAFAFB',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: AdminPalette.primaryMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInactive: {
    backgroundColor: AdminPalette.surfaceMuted,
  },
  avatarText: {
    fontSize: 17,
    fontWeight: '700',
    color: AdminPalette.primary,
  },
  avatarTextInactive: {
    color: AdminPalette.textSecondary,
  },
  info: {
    flex: 1,
    gap: 4,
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
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
});
