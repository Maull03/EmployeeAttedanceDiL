/**
 * Hybrid Apple Glassmorphism Design Tokens — EmployeeAttedanceDiL
 *
 * - Grouped Canvas: iOS System Grouped Background (#F4F6FA)
 * - Elevated Cards: Crisp White (#FFFFFF) with 1px hairline border rgba(15,23,42,0.06)
 * - Glass HUD & Floating Tab Bar: Translucent surfaces with specular borders & ambient shadows
 * - Primary Accent: Apple System Blue / Cobalt (#0A66FF)
 */

// global.css is handled by the bundler (web only), not by TypeScript
import { Platform, type ViewStyle } from 'react-native';

export const Palette = {
  // Brand & Accents
  primary: '#0A66FF',
  primaryDark: '#004FC4',
  primaryLight: '#3B82F6',
  primarySoft: 'rgba(10, 102, 255, 0.09)',
  primaryBorder: 'rgba(10, 102, 255, 0.22)',
  secondary: '#5856D6',
  secondarySoft: 'rgba(88, 86, 214, 0.10)',

  // Surfaces & Backgrounds
  canvas: '#F4F6FA',
  canvasAlt: '#EBF0F8',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  surfaceSubtle: '#F1F5F9',

  // Apple Glassmorphism Surfaces (Android Expo Go safe translucent fallback)
  glassLight: 'rgba(255, 255, 255, 0.88)',
  glassLightStrong: 'rgba(255, 255, 255, 0.94)',
  glassLightBorder: 'rgba(255, 255, 255, 0.72)',
  glassDark: 'rgba(15, 23, 42, 0.68)',
  glassDarkStrong: 'rgba(15, 23, 42, 0.80)',
  glassDarkBorder: 'rgba(255, 255, 255, 0.22)',

  // Borders & Dividers
  border: 'rgba(15, 23, 42, 0.06)',
  borderStrong: 'rgba(15, 23, 42, 0.12)',
  divider: 'rgba(15, 23, 42, 0.06)',

  // Text Hierarchy
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textSubtle: '#94A3B8',
  textInverse: '#FFFFFF',

  // Semantic Status (Pastel Soft + High-Contrast Ink)
  success: '#15803D',
  successBright: '#16A34A',
  successSoft: 'rgba(22, 163, 74, 0.10)',
  successBorder: 'rgba(22, 163, 74, 0.22)',

  warning: '#B45309',
  warningBright: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.11)',
  warningBorder: 'rgba(217, 119, 6, 0.24)',

  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.09)',
  dangerBorder: 'rgba(220, 38, 38, 0.22)',

  info: '#0284C7',
  infoSoft: 'rgba(2, 132, 199, 0.10)',
} as const;

export const Colors = {
  light: {
    text: Palette.textPrimary,
    background: Palette.canvas,
    backgroundElement: Palette.surface,
    backgroundSelected: Palette.primarySoft,
    textSecondary: Palette.textMuted,
  },
  dark: {
    text: '#FFFFFF',
    background: '#0B1220',
    backgroundElement: '#141E33',
    backgroundSelected: '#1E2D4A',
    textSecondary: '#94A3B8',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  xxl: 26,
  sheet: 30,
  pill: 999,
} as const;

export const Shadows: Record<
  'card' | 'elevated' | 'primaryButton' | 'glassTabBar' | 'hud',
  ViewStyle
> = {
  card: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  elevated: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 6,
  },
  primaryButton: {
    shadowColor: '#0A66FF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.26,
    shadowRadius: 14,
    elevation: 5,
  },
  glassTabBar: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 10,
  },
  hud: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 6,
  },
};

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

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
