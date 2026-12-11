import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Palette, Radii, Shadows } from '@/constants/theme';

type IoniconName = keyof typeof Ionicons.glyphMap;
type TabBarRenderProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];

const TAB_ICONS: Record<string, { active: IoniconName; inactive: IoniconName; label: string }> = {
  employees: { active: 'people', inactive: 'people-outline', label: 'Karyawan' },
  reports: { active: 'document-text', inactive: 'document-text-outline', label: 'Rekap' },
  evaluation: { active: 'flask', inactive: 'flask-outline', label: 'Evaluasi' },
  settings: { active: 'settings', inactive: 'settings-outline', label: 'Pengaturan' },
};

function FloatingGlassTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: TabBarRenderProps) {
  const bottomOffset = Math.max(insets.bottom, 10) + (Platform.OS === 'ios' ? 4 : 8);

  return (
    <View style={[styles.floatingWrapper, { bottom: bottomOffset }]} pointerEvents="box-none">
      <View style={styles.glassBar}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const descriptor = descriptors[route.key];
          const options = descriptor?.options;
          if (options?.hidden) {
            return null;
          }

          const meta = TAB_ICONS[route.name] ?? {
            active: 'ellipse',
            inactive: 'ellipse-outline',
            label: options?.title ?? route.name,
          };
          const label =
            typeof options?.tabBarLabel === 'string'
              ? options.tabBarLabel
              : options?.title ?? meta.label;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const onLongPress = () => {
            emitter.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={focused ? { selected: true } : {}}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
              testID={options?.tabBarButtonTestID}
              onPress={onPress}
              onLongPress={onLongPress}
              style={({ pressed }) => [
                styles.tabItem,
                focused && styles.tabItemActive,
                pressed && styles.tabItemPressed,
              ]}
            >
              <Ionicons
                name={focused ? meta.active : meta.inactive}
                size={21}
                color={focused ? Palette.primary : Palette.textMuted}
              />
              <Text
                style={[styles.tabLabel, focused ? styles.tabLabelActive : styles.tabLabelInactive]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function AdminTabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingGlassTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="employees" options={{ title: 'Karyawan' }} />
      <Tabs.Screen name="reports" options={{ title: 'Rekap' }} />
      <Tabs.Screen name="evaluation" options={{ title: 'Evaluasi' }} />
      <Tabs.Screen name="settings" options={{ title: 'Pengaturan' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  floatingWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  glassBar: {
    width: '100%',
    maxWidth: 540,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 68,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: Radii.xxl,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    gap: 4,
    ...Shadows.glassTabBar,
  },
  tabItem: {
    flex: 1,
    height: '100%',
    borderRadius: Radii.xl - 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabItemActive: {
    backgroundColor: Palette.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(10, 102, 255, 0.16)',
  },
  tabItemPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.97 }],
  },
  tabLabel: {
    fontSize: 11,
    letterSpacing: 0.1,
  },
  tabLabelActive: {
    color: Palette.primary,
    fontWeight: '700',
  },
  tabLabelInactive: {
    color: Palette.textMuted,
    fontWeight: '600',
  },
});
