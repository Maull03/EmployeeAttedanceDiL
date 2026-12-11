import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const AdminPalette = {
  background: '#F5F7F7',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF2F4',
  primary: '#182C4B',
  primaryMuted: '#EBF0F5',
  accent: '#4D8D8C',
  accentMuted: '#EAF3F3',
  text: '#17212B',
  textSecondary: '#677680',
  textMuted: '#8B98A1',
  border: '#E5EAED',
  borderStrong: '#CBD5DA',
} as const;

export const KioskPalette = {
  background: '#0D1721',
  surface: '#16232D',
  surfaceElevated: '#1E2E3B',
  text: '#FFFFFF',
  textSecondary: '#AEBCC5',
  textMuted: '#7E909C',
  accent: '#6AC4B7',
  accentInk: '#0D1721',
  border: '#243644',
  borderStrong: '#344A5B',
  success: '#16845B',
  successTint: '#112E25',
  danger: '#C24848',
  dangerTint: '#2E181C',
  warning: '#B7791F',
  warningTint: '#2C2314',
} as const;

export const SemanticPalette = {
  success: '#16845B',
  successTint: '#EAF5F0',
  successBorder: '#B9DFCF',
  warning: '#B7791F',
  warningTint: '#FDF6E7',
  warningBorder: '#ECD39C',
  danger: '#C24848',
  dangerTint: '#FBEFEF',
  dangerBorder: '#EAC1C1',
  info: '#3B6FC4',
  infoTint: '#EEF3FB',
  infoBorder: '#C6D7F3',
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
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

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
    sans: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    serif: 'Georgia, serif',
    rounded: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  },
});

export const Typography: Record<string, TextStyle> = {
  titleLarge: {
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 28,
    letterSpacing: -0.3,
    color: AdminPalette.text,
  },
  titleMedium: {
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 22,
    letterSpacing: -0.15,
    color: AdminPalette.text,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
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

export const Shadow: Record<'none' | 'subtle', ViewStyle> = {
  none: {},
  subtle: {
    shadowColor: '#0D1721',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
};

// Preserved aliases for template primitives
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
