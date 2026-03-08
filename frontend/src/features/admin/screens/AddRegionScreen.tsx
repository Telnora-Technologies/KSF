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
import { useCreateRegionMutation, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const AddRegionScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [name, setName] = useState('');
  const [expression, setExpression] = useState('');
  const { user } = useSelector((state: RootState) => state.auth);

  const [createRegion, { isLoading }] = useCreateRegionMutation();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const handleAddRegion = async () => {
    if (!name || !expression) return Alert.alert('Error', 'Please fill all fields.');
    try {
      await createRegion({ name, expression }).unwrap();
      Alert.alert('Success', 'Region created successfully.');
      router.back();
    } catch (error) { Alert.alert('Error', 'Creation failed'); }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Creator" subtitle="New Regional Sector" icon="globe" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Region Definition" containerStyle={{ marginTop: -20 }}>
        <Text style={styles.label}>Region Name</Text>
        <TextInput 
            style={styles.input} 
            value={name} 
            onChangeText={setName} 
            placeholder="e.g. LAGOS EXPRESSION" 
            placeholderTextColor={theme.colors.textSecondary}
        />
        
        <Text style={styles.label}>Regional Identifier / Expression</Text>
        <TextInput 
            style={[styles.input, styles.textArea]} 
            value={expression} 
            onChangeText={setExpression} 
            placeholder="Enter unique regional identifier..."
            placeholderTextColor={theme.colors.textSecondary}
            multiline
        />
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity style={[styles.submitBtn, isLoading && { opacity: 0.6 }]} onPress={handleAddRegion} disabled={isLoading}>
              {isLoading ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="map" size={20} color="#FFFFFF" /><Text style={styles.submitBtnText}>PROVISION REGION</Text></>}
          </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 24, fontSize: 15, color: theme.colors.text },
  textArea: { height: 100, textAlignVertical: 'top' },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});

export default AddRegionScreen;
