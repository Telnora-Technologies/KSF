const palette = {
  primary: '#4A5CFF',
  primaryDark: '#3A4AD8',
  white: '#FFFFFF',
  black: '#101214',
  darkGrey: '#1C1F24',
  mediumGrey: '#2A2D34',
  lightGrey: '#8F9297',
  // Status colors
  blue: '#3B82F6',
  green: '#10B981',
  yellow: '#F59E0B',
  red: '#EF4444',
  purple: '#9333EA',
  plusColor: '#22C55E',

  // Light theme specific palette
  lightBackground: '#F4F6F8',
  lightSurface: '#FFFFFF',
  lightText: '#101214',
  lightTextSecondary: '#6B7280',
  lightBorder: '#E5E7EB',
  lightCard: '#FFFFFF',
};

export const darkColors = {
  background: palette.darkGrey,
  foreground: palette.mediumGrey,
  primary: palette.primary,
  primaryDark: palette.primaryDark,
  text: palette.white,
  textSecondary: palette.lightGrey,
  card: palette.mediumGrey,
  white: palette.white,
  black: palette.black,
  error: palette.red,
  success: palette.green,
  warning: palette.yellow,
  info: palette.blue,
  active: palette.green,
  inactive: palette.lightGrey,
  plusColor: palette.plusColor,
  border: '#3A3D42',
};

export const lightColors = {
  background: palette.lightBackground,
  foreground: palette.lightSurface,
  primary: palette.primary,
  primaryDark: palette.primaryDark,
  text: palette.lightText,
  textSecondary: palette.lightTextSecondary,
  card: palette.lightCard,
  white: palette.white,
  black: palette.lightSurface, // Use light surface for "black" in light mode contexts if used for backgrounds
  error: palette.red,
  success: palette.green,
  warning: palette.yellow,
  info: palette.blue,
  active: palette.primary,
  inactive: palette.lightTextSecondary,
  plusColor: palette.plusColor,
  border: palette.lightBorder,
};

export const theme = {
  colors: darkColors, // Default export retains dark mode for backward compatibility
  spacing: {
    xs: 4,
    s: 8,
    m: 16,
    l: 24,
    xl: 40,
  },
  textVariants: {
    header: {
      fontSize: 24,
      fontWeight: 'bold' as const,
      color: palette.white, // Hardcoded for backward comp, better to use theme hooks
    },
    title: {
      fontSize: 18,
      fontWeight: '600' as const,
      color: palette.white,
    },
    body: {
      fontSize: 14,
      color: palette.white,
    },
    caption: {
      fontSize: 12,
      color: palette.lightGrey,
    },
  },
  borderRadius: {
    s: 8,
    m: 12,
    l: 16,
    xl: 24,
  },
};

export type AppTheme = typeof theme;
export const darkTheme: AppTheme = theme;
export const lightTheme: AppTheme = { ...theme, colors: lightColors };
