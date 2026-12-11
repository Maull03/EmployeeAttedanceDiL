import { Platform, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';

export const AdminPalette = {
  background: '#F5F5F7',
  surface: '#FFFFFF',
  surfaceMuted: '#EFEFF4',
  surfaceSubtle: '#E9E9EC',
  primary: '#007AFF',
  primaryMuted: 'rgba(0, 122, 255, 0.12)',
  accent: '#007AFF',
  accentMuted: 'rgba(0, 122, 255, 0.12)',
  text: '#1D1D1F',
  textSecondary: '#86868B',
  textMuted: '#AEAEB2',
  border: '#D2D2D7',
  separator: '#E5E5EA',
  borderStrong: '#C7C7CC',
} as const;

export const KioskPalette = {
  background: '#101114',
  surface: '#1C1C1E',
  surfaceElevated: '#2C2C2E',
  hudGlass: 'rgba(28, 28, 30, 0.86)',
  text: '#FFFFFF',
  textSecondary: '#98989D',
  textMuted: '#636366',
  accent: '#0A84FF',
  accentInk: '#FFFFFF',
  border: '#2C2C2E',
  borderStrong: '#38383A',
  success: '#30D158',
  successTint: 'rgba(48, 209, 88, 0.16)',
  danger: '#FF453A',
  dangerTint: 'rgba(255, 69, 58, 0.16)',
  warning: '#FF9F0A',
  warningTint: 'rgba(255, 159, 10, 0.16)',
} as const;

export const SemanticPalette = {
  success: '#34C759',
  successText: '#1D7A36',
  successTint: 'rgba(52, 199, 89, 0.14)',
  successBorder: 'rgba(52, 199, 89, 0.28)',
  warning: '#FF9F0A',
  warningText: '#9E5C00',
  warningTint: 'rgba(255, 159, 10, 0.14)',
  warningBorder: 'rgba(255, 159, 10, 0.3)',
  danger: '#FF453A',
  dangerText: '#C92A22',
  dangerTint: 'rgba(255, 69, 58, 0.12)',
  dangerBorder: 'rgba(255, 69, 58, 0.28)',
  info: '#007AFF',
  infoText: '#005EC4',
  infoTint: 'rgba(0, 122, 255, 0.12)',
  infoBorder: 'rgba(0, 122, 255, 0.26)',
} as const;

export const Space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Radius = {
  sm: 10,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const Hairline = StyleSheet.hairlineWidth;

export const Fonts = Platform.select({
  ios: {
    sans: 'System',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'sans-serif',
    serif: 'serif',
    rounded: 'sans-serif',
    mono: 'monospace',
  },
  web: {
    sans: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', sans-serif",
    serif: 'Georgia, serif',
    rounded: "-apple-system, BlinkMacSystemFont, 'SF Pro Rounded', sans-serif",
    mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  },
});

export const Typography: Record<string, TextStyle> = {
  largeTitle: {
    fontSize: 30,
    fontWeight: '700',
    lineHeight: 36,
    letterSpacing: -0.5,
    color: AdminPalette.text,
  },
  titleLarge: {
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 30,
    letterSpacing: -0.35,
    color: AdminPalette.text,
  },
  titleMedium: {
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 22,
    letterSpacing: -0.2,
    color: AdminPalette.text,
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    letterSpacing: -0.1,
    color: AdminPalette.text,
  },
  sectionFooter: {
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 18,
    color: AdminPalette.textSecondary,
  },
  body: {
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 21,
    color: AdminPalette.text,
  },
  bodyMedium: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 21,
    color: AdminPalette.text,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    color: AdminPalette.text,
  },
  caption: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    color: AdminPalette.textSecondary,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
};

export const Shadow: Record<'none' | 'subtle' | 'thumb', ViewStyle> = {
  none: {},
  subtle: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  thumb: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
};

// Preserved aliases for existing starter helpers
export const Colors = {
  light: {
    text: AdminPalette.text,
    background: AdminPalette.background,
    backgroundElement: AdminPalette.surface,
    backgroundSelected: AdminPalette.surfaceMuted,
    textSecondary: AdminPalette.textSecondary,
  },
  dark: {
    text: KioskPalette.text,
    background: KioskPalette.background,
    backgroundElement: KioskPalette.surface,
    backgroundSelected: KioskPalette.surfaceElevated,
    textSecondary: KioskPalette.textSecondary,
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
