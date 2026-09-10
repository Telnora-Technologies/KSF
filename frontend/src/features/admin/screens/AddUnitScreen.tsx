import React, { useState , useMemo} from 'react';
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
import { useCreateUnitMutation, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const AddUnitScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const { user } = useSelector((state: RootState) => state.auth);

  const [createUnit, { isLoading }] = useCreateUnitMutation();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const handleAddUnit = async () => {
    if (!name || !description) return Alert.alert('Error', 'Please fill all fields.');
    try {
      await createUnit({ name, description }).unwrap();
      Alert.alert('Success', 'Unit created successfully.');
      router.back();
    } catch (error) {
      Alert.alert('Error', (error as any)?.data?.message || 'Could not create unit.');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Creator" subtitle="New Strategic Unit" icon="people" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Unit Definition" containerStyle={{ marginTop: -20 }}>
        <Text style={styles.label}>Unit Identifier</Text>
        <TextInput 
            style={styles.input} 
            value={name} 
            onChangeText={setName} 
            placeholder="e.g. ALPHA SQUAD" 
            placeholderTextColor={theme.colors.textSecondary}
        />
        
        <Text style={styles.label}>Mission Statement / Description</Text>
        <TextInput 
            style={[styles.input, styles.textArea]} 
            value={description} 
            onChangeText={setDescription} 
            placeholder="Define the primary objective for this unit..."
            placeholderTextColor={theme.colors.textSecondary}
            multiline
        />
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity style={[styles.submitBtn, isLoading && { opacity: 0.6 }]} onPress={handleAddUnit} disabled={isLoading}>
              {isLoading ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="shield-checkmark" size={20} color="#FFFFFF" /><Text style={styles.submitBtnText}>PROVISION UNIT</Text></>}
          </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 24, fontSize: 15, color: theme.colors.text },
  textArea: { height: 120, textAlignVertical: 'top' },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});


export default AddUnitScreen;
