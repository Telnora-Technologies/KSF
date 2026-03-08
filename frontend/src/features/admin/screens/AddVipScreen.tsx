import React, { useState , useMemo} from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  TextInput, 
  Alert, 
  ActivityIndicator, 
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { apiCreateVipUser } from '../../../api'; 
import * as ImagePicker from 'expo-image-picker';
import { useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const AddVipScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [name, setName] = useState('');
  const [identity, setIdentity] = useState('');
  const [contact, setContact] = useState('');
  const [tag, setTag] = useState<'VIP' | 'Regular'>('VIP');
  const [photo, setPhoto] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { user } = useSelector((state: RootState) => state.auth);
  const { data: broadcasts } = useGetBroadcastsQuery();

  const handleImagePick = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
      base64: true,
    });
    if (!result.canceled && result.assets?.[0]?.base64) {
      setPhoto(`data:image/jpeg;base64,${result.assets[0].base64}`);
    }
  };

  const handleAddVip = async () => {
    if (!name || !identity || !contact) return Alert.alert('Error', 'Please fill all required fields.');
    setLoading(true);
    try {
      const [first, ...last] = name.split(' ');
      await apiCreateVipUser({
        first_name: first,
        last_name: last.join(' ') || 'N/A',
        contact,
        access_level: tag === 'VIP' ? 'VIP' : 'SPECIAL',
        area_access: ['All'],
        start_time: new Date().toISOString(),
        end_time: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        photo: photo || '', 
      });
      Alert.alert('Success', 'VIP profile created.');
      router.back();
    } catch (error) { Alert.alert('Error', (error as Error).message); }
    finally { setLoading(false); }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="VIP Registry" subtitle="New Access Profile" icon="star" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.avatarSection}>
        <TouchableOpacity style={styles.avatarPicker} onPress={handleImagePick}>
            {photo ? <Image source={{ uri: photo }} style={styles.avatarImg} /> : <Ionicons name="camera" size={32} color={theme.colors.textSecondary} />}
            <View style={[styles.editBadge, { backgroundColor: theme.colors.primary }]}><Ionicons name="pencil" size={12} color="#FFFFFF" /></View>
        </TouchableOpacity>
        <Text style={styles.avatarHint}>Tap to upload VIP photo</Text>
      </View>

      <DashboardSection title="Account Tier">
        <View style={styles.tierToggle}>
            <TouchableOpacity style={[styles.tierBtn, tag === 'VIP' && styles.tierActive]} onPress={() => setTag('VIP')}>
                <Text style={[styles.tierText, tag === 'VIP' && styles.tierTextActive]}>VIP TIER</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.tierBtn, tag === 'Regular' && styles.tierActive]} onPress={() => setTag('Regular')}>
                <Text style={[styles.tierText, tag === 'Regular' && styles.tierTextActive]}>REGULAR</Text>
            </TouchableOpacity>
        </View>
      </DashboardSection>

      <DashboardSection title="Profile Details">
        <Text style={styles.label}>Full Name</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Hon. John Doe" placeholderTextColor={theme.colors.textSecondary} />

        <Text style={styles.label}>Identity / Title</Text>
        <TextInput style={styles.input} value={identity} onChangeText={setIdentity} placeholder="e.g. Foreign Dignitary" placeholderTextColor={theme.colors.textSecondary} />
        
        <Text style={styles.label}>Contact Reference</Text>
        <TextInput style={styles.input} value={contact} onChangeText={setContact} placeholder="Email or Phone Number" placeholderTextColor={theme.colors.textSecondary} />
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity style={[styles.submitBtn, loading && { opacity: 0.6 }]} onPress={handleAddVip} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="shield-checkmark" size={20} color="#FFFFFF" /><Text style={styles.submitBtnText}>ACTIVATE VIP PROFILE</Text></>}
          </TouchableOpacity>
      </View>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  avatarSection: { alignItems: 'center', marginTop: -40, marginBottom: 24 },
  avatarPicker: { width: 100, height: 100, borderRadius: 50, backgroundColor: theme.colors.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border, elevation: 4 },
  avatarImg: { width: 100, height: 100, borderRadius: 50 },
  editBadge: { position: 'absolute', bottom: 0, right: 0, width: 28, height: 28, borderRadius: 14, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#FFFFFF' },
  avatarHint: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 12, fontWeight: '600' },
  tierToggle: { flexDirection: 'row', backgroundColor: theme.colors.card, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: theme.colors.border },
  tierBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  tierActive: { backgroundColor: '#F59E0B' },
  tierText: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary },
  tierTextActive: { color: '#FFFFFF' },
  label: { fontSize: 12, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 16, fontSize: 15, color: theme.colors.text },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.isDark ? theme.colors.primary : '#111827', padding: 18, borderRadius: 16 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});


export default AddVipScreen;
