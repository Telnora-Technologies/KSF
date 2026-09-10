import { useColorScheme } from 'react-native';
import { theme, lightColors, darkColors, AppTheme as BaseTheme } from './theme';

export type AppTheme = BaseTheme & {
  isDark: boolean;
};

export const useAppTheme = (): AppTheme => {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  return {
    ...theme,
    colors: isDark ? darkColors : lightColors,
    isDark,
  };
};
