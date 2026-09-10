import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScreenContainer } from '../../src/features/shared/components/ScreenContainer';
import { AppHeader } from '../../src/features/shared/components/AppHeader';
import { useAppTheme } from '../../src/theme/useAppTheme';

const BackupRequestScreen = () => {
  const theme = useAppTheme();
  
  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Request Backup" subtitle="Emergency Support" icon="people" showBackButton />
      <View style={styles.container}>
        <Text style={[styles.text, { color: theme.colors.textSecondary }]}>
          Backup request functionality coming soon.
        </Text>
      </View>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  text: { fontSize: 16, textAlign: 'center' },
});

export default BackupRequestScreen;
