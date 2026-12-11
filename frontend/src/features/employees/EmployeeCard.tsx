import { Ionicons } from '@expo/vector-icons';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import type { Employee } from '@/api/types';
import { Palette, Radii, Shadows } from '@/constants/theme';

interface EmployeeCardProps {
  employee: Employee;
  onPress: () => void;
}

export function EmployeeCard({ employee, onPress }: EmployeeCardProps) {
  const hasFace = employee.face_registered;

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.78}
    >
      {/* Avatar placeholder */}
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>
          {employee.full_name.charAt(0).toUpperCase()}
        </Text>
      </View>

      {/* Info */}
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {employee.full_name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {employee.employee_code}
          {employee.position ? ` · ${employee.position}` : ''}
        </Text>

        {/* Face & status badges */}
        <View style={styles.badgeRow}>
          <View
            style={[
              styles.badge,
              hasFace ? styles.badgeSuccess : styles.badgeMissing,
            ]}
          >
            <Ionicons
              name={hasFace ? 'checkmark-circle' : 'alert-circle'}
              size={13}
              color={hasFace ? Palette.success : Palette.warning}
            />
            <Text
              style={[
                styles.badgeText,
                hasFace ? styles.badgeTextSuccess : styles.badgeTextMissing,
              ]}
            >
              {hasFace
                ? `Wajah terdaftar (${employee.face_samples} sampel)`
                : 'Belum ada wajah'}
            </Text>
          </View>
          {!employee.is_active && (
            <View style={[styles.badge, styles.badgeInactive]}>
              <Text style={[styles.badgeText, styles.badgeTextInactive]}>
                Nonaktif
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Chevron */}
      <View style={styles.chevronWrap}>
        <Ionicons name="chevron-forward" size={16} color={Palette.textMuted} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    padding: 15,
    borderWidth: 1,
    borderColor: Palette.border,
    gap: 12,
    ...Shadows.card,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: Palette.primarySoft,
    borderWidth: 1,
    borderColor: Palette.primaryBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '800',
    color: Palette.primary,
  },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 15, fontWeight: '700', color: Palette.textPrimary },
  meta: { fontSize: 13, color: Palette.textMuted },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 3,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: Radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  badgeSuccess: { backgroundColor: Palette.successSoft },
  badgeMissing: { backgroundColor: Palette.warningSoft },
  badgeInactive: { backgroundColor: Palette.dangerSoft },
  badgeText: { fontSize: 11, fontWeight: '700' },
  badgeTextSuccess: { color: Palette.success },
  badgeTextMissing: { color: Palette.warning },
  badgeTextInactive: { color: Palette.danger },
  chevronWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
