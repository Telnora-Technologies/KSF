import React from 'react';
import { View, StyleSheet, ScrollView, ViewStyle, ScrollViewProps } from 'react-native';
import { SafeAreaView, Edge } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/useAppTheme';

interface ScreenContainerProps {
  children: React.ReactNode;
  scrollable?: boolean;
  style?: ViewStyle;
  contentContainerStyle?: ViewStyle;
  edges?: Edge[];
  scrollViewProps?: ScrollViewProps;
}

export const ScreenContainer: React.FC<ScreenContainerProps> = ({
  children,
  scrollable = true,
  style,
  contentContainerStyle,
  edges = ['right', 'left', 'top'],
  scrollViewProps,
}) => {
  const theme = useAppTheme();

  const containerStyle = [
    styles.container,
    { backgroundColor: theme.colors.background },
    style,
  ];

  const Body = scrollable ? ScrollView : View;
  const bodyProps = scrollable
    ? {
        contentContainerStyle: [styles.scrollContent, contentContainerStyle],
        showsVerticalScrollIndicator: false,
        // Without this, a tap on a button while the keyboard is open is used
        // up just closing the keyboard - the button itself needs a second
        // tap to actually respond. A screen that genuinely wants the old
        // behavior can still override it via scrollViewProps.
        keyboardShouldPersistTaps: 'handled' as const,
        ...scrollViewProps,
      }
    : { style: [styles.content, contentContainerStyle] };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.primaryDark }]} edges={edges}>
      <View style={containerStyle}>
        <Body {...(bodyProps as any)}>{children}</Body>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 40,
  },
});
