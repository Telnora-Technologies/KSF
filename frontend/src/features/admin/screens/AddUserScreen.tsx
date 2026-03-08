import React, { useState, useEffect , useMemo} from 'react';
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
import { apiCreateUser, apiGetRoles, Role } from '../../../api/index';
import * as ImagePicker from 'expo-image-picker';
import { useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const RoleSelector = ({ roles, selectedRoles, onSelect, theme, styles }: { roles: Role[], selectedRoles: number[], onSelect: (id: number) => void, theme: any, styles: any }) => {
    if (!roles || roles.length === 0) return <ActivityIndicator />;
    return (
        <View style={styles.roleGrid}>
            {roles.map(role => {
                const isSelected = selectedRoles.includes(role.id);
                return (
                    <TouchableOpacity key={role.id} style={[styles.roleChip, { backgroundColor: isSelected ? theme.colors.primary : theme.colors.card, borderColor: isSelected ? theme.colors.primary : theme.colors.border }]} onPress={() => onSelect(role.id)}>
                        <Ionicons name={isSelected ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={isSelected ? '#FFFFFF' : theme.colors.textSecondary} />
                        <Text style={[styles.roleText, { color: isSelected ? '#FFFFFF' : theme.colors.textSecondary }]}>{role.name.replace(/_/g, ' ')}</Text>
                    </TouchableOpacity>
                );
            })}
        </View>
    );
};

const AddUserScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user: currentUser } = useSelector((state: RootState) => state.auth);
  const { data: broadcasts } = useGetBroadcastsQuery();
  const [firstname, setFirstname] = useState('');
  const [lastname, setLastname] = useState('');
  const [user_name, setUser_name] = useState('');
  const [password, setPassword] = useState('');
  const [contact, setContact] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<number[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [isLoadingRoles, setIsLoadingRoles] = useState(true);
  const [isCreatingUser, setIsCreatingUser] = useState(false);

  useEffect(() => {
    const fetchRoles = async () => {
        try {
            const fetchedRoles = await apiGetRoles();
            setRoles(fetchedRoles);
        } catch (e) {} finally { setIsLoadingRoles(false); }
    };
    fetchRoles();
  }, []);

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

  const handleAddUser = async () => {
    if (!firstname || !lastname || !user_name || !password || selectedRoles.length === 0) {
      return Alert.alert('Error', 'Please fill all required fields.');
    }
    setIsCreatingUser(true);
    try {
      await apiCreateUser({ firstname, lastname, user_name, password, contact: contact || undefined, roles: selectedRoles, photo: photo || undefined });
      Alert.alert('Success', 'User created successfully.');
      router.back();
    } catch (error) {
      Alert.alert('Error', error instanceof Error ? error.message : 'Could not create user.');
    } finally { setIsCreatingUser(false); }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Creator" subtitle="Add New Personnel" icon="person-add" showBackButton userAvatar={currentUser?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.avatarSection}>
        <TouchableOpacity style={[styles.avatarPicker, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]} onPress={handleImagePick}>
            {photo ? <Image source={{ uri: photo }} style={styles.avatarImg} /> : <Ionicons name="camera" size={32} color={theme.colors.textSecondary} />}
            <View style={[styles.editBadge, { backgroundColor: theme.colors.primary }]}><Ionicons name="pencil" size={12} color="#FFFFFF" /></View>
        </TouchableOpacity>
        <Text style={[styles.avatarHint, { color: theme.colors.textSecondary }]}>Tap to upload personnel photo</Text>
      </View>

      <DashboardSection title="Basic Information">
        <View style={styles.inputRow}>
            <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.colors.text }]}>First Name</Text>
                <TextInput style={[styles.input, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={firstname} onChangeText={setFirstname} placeholder="John" placeholderTextColor={theme.colors.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.colors.text }]}>Last Name</Text>
                <TextInput style={[styles.input, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={lastname} onChangeText={setLastname} placeholder="Doe" placeholderTextColor={theme.colors.textSecondary} />
            </View>
        </View>

        <Text style={[styles.label, { color: theme.colors.text }]}>Username</Text>
        <TextInput style={[styles.input, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={user_name} onChangeText={setUser_name} autoCapitalize="none" placeholder="j.doe" placeholderTextColor={theme.colors.textSecondary} />

        <Text style={[styles.label, { color: theme.colors.text }]}>Access Password</Text>
        <TextInput style={[styles.input, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={password} onChangeText={setPassword} secureTextEntry placeholder="••••••••" placeholderTextColor={theme.colors.textSecondary} />

        <Text style={[styles.label, { color: theme.colors.text }]}>Contact (Optional)</Text>
        <TextInput style={[styles.input, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={contact} onChangeText={setContact} keyboardType="phone-pad" placeholder="+251 ..." placeholderTextColor={theme.colors.textSecondary} />
      </DashboardSection>

      <DashboardSection title="Assign Roles">
        <RoleSelector roles={roles} selectedRoles={selectedRoles} onSelect={(id) => setSelectedRoles(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id])} theme={theme} styles={styles} />
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity style={[styles.createBtn, isCreatingUser && { opacity: 0.6 }, { backgroundColor: theme.colors.primary }]} onPress={handleAddUser} disabled={isCreatingUser}>
              {isCreatingUser ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.createBtnText}>PROVISION ACCOUNT</Text>}
          </TouchableOpacity>
      </View>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  avatarSection: { alignItems: 'center', marginTop: -40, marginBottom: 24 },
  avatarPicker: { width: 100, height: 100, borderRadius: 50, justifyContent: 'center', alignItems: 'center', borderWidth: 1, elevation: 4 },
  avatarImg: { width: 100, height: 100, borderRadius: 50 },
  editBadge: { position: 'absolute', bottom: 0, right: 0, width: 28, height: 28, borderRadius: 14, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#FFFFFF' },
  avatarHint: { fontSize: 12, marginTop: 12, fontWeight: '600' },
  inputRow: { flexDirection: 'row', gap: 12 },
  label: { fontSize: 12, fontWeight: '800', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { borderRadius: 12, padding: 14, borderWidth: 1, marginBottom: 16, fontSize: 15 },
  roleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  roleChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  roleText: { fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },
  createBtn: { padding: 18, borderRadius: 16, alignItems: 'center' },
  createBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});


export default AddUserScreen;
