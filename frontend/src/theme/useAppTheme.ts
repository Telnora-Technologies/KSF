import { useColorScheme } from 'react-native';
import { theme, lightColors, darkColors } from './theme';

export const useAppTheme = () => {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  return {
    ...theme,
    colors: isDark ? darkColors : lightColors,
    isDark,
  };
};
