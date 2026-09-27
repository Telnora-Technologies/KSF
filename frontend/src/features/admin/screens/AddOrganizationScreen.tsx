import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { useCreateOrganizationMutation, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const AddOrganizationScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const { user } = useSelector((state: RootState) => state.auth);

  const [createOrganization, { isLoading }] = useCreateOrganizationMutation();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const handleAddOrganization = async () => {
    if (!name || !code) return Alert.alert('Error', 'Please fill all fields.');
    try {
      await createOrganization({ name, code: code.toUpperCase() }).unwrap();
      Alert.alert('Success', 'Organization created successfully.');
      router.back();
    } catch (error: any) { Alert.alert('Error', error?.data?.message || 'Creation failed'); }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Add Organization" subtitle="New Organization" icon="globe" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Organization Definition" containerStyle={{ marginTop: -20 }}>
        <Text style={styles.label}>Organization Name</Text>
        <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="e.g. Koinonia Media"
            placeholderTextColor={theme.colors.textSecondary}
        />

        <Text style={styles.label}>Organization Code</Text>
        <TextInput
            style={styles.input}
            value={code}
            onChangeText={setCode}
            placeholder="e.g. KMEDIA — used as the first part of every ID"
            placeholderTextColor={theme.colors.textSecondary}
            autoCapitalize="characters"
        />
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity
            style={[styles.submitBtn, isLoading && { opacity: 0.6 }]}
            onPress={handleAddOrganization}
            disabled={isLoading}
            accessibilityLabel={isLoading ? 'Provisioning organization' : 'Provision organization'}
            accessibilityRole="button"
          >
              {isLoading ? <ActivityIndicator color={theme.colors.white} /> : <><Ionicons name="business" size={20} color={theme.colors.white} /><Text style={styles.submitBtnText}>PROVISION ORGANIZATION</Text></>}
          </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 24, fontSize: 15, color: theme.colors.text },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});

export default AddOrganizationScreen;
