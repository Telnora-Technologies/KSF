import React, { useMemo } from 'react';
import { View, Text, StyleSheet, SafeAreaView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../../../theme/useAppTheme';

const PlaceholderScreen = () => {
  const theme = useAppTheme();
  const { title } = useLocalSearchParams<{ title: string }>();

  const placeholderStyles = useMemo(() => StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    container: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: theme.spacing.l,
    },
    title: {
      ...theme.textVariants.header,
      marginTop: theme.spacing.m,
    },
    subtitle: {
      ...theme.textVariants.body,
      color: theme.colors.textSecondary,
      marginTop: theme.spacing.s,
    },
  }), [theme]);

  return (
    <SafeAreaView style={placeholderStyles.safeArea}>
      <View style={placeholderStyles.container}>
        <Ionicons name="construct-outline" size={64} color={theme.colors.primary} />
        <Text style={placeholderStyles.title}>{title || 'Coming Soon'}</Text>
        <Text style={placeholderStyles.subtitle}>This feature is under construction.</Text>
      </View>
    </SafeAreaView>
  );
};

export default PlaceholderScreen;
