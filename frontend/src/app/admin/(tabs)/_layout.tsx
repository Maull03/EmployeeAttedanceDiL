import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { AdminPalette } from '@/constants/theme';

export default function AdminTabsLayout() {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: AdminPalette.primary,
        tabBarInactiveTintColor: AdminPalette.textSecondary,
        tabBarStyle: {
          backgroundColor: AdminPalette.surface,
          borderTopColor: AdminPalette.border,
          borderTopWidth: 1,
          height: 56 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Ringkasan',
          tabBarIcon: ({ color }) => <Icon name="grid" size={20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="employees"
        options={{
          title: 'Karyawan',
          tabBarIcon: ({ color }) => <Icon name="users" size={20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: 'Rekap',
          tabBarIcon: ({ color }) => <Icon name="calendar" size={20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="evaluation"
        options={{
          title: 'Evaluasi',
          tabBarIcon: ({ color }) => <Icon name="activity" size={20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Pengaturan',
          tabBarIcon: ({ color }) => <Icon name="sliders" size={20} color={color} />,
        }}
      />
    </Tabs>
  );
}
