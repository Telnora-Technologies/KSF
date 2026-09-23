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
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import {
  useGetBroadcastsQuery,
  useCreateUserMutation
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { passwordProblem } from '../../../utils/passwordRules';

const AddUserScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user: currentUser } = useSelector((state: RootState) => state.auth);
  const { data: broadcasts } = useGetBroadcastsQuery();
  const [createUser, { isLoading: isCreatingUser }] = useCreateUserMutation();

  const [firstname, setFirstname] = useState('');
  const [lastname, setLastname] = useState('');
  const [user_name, setUser_name] = useState('');
  const [password, setPassword] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [rank, setRank] = useState('');

  const handleAddUser = async () => {
    if (!firstname || !lastname || !user_name || !password) {
      return Alert.alert('Error', 'Please fill all required fields.');
    }
    const problem = passwordProblem(password, user_name);
    if (problem) {
      return Alert.alert('Error', problem);
    }
    try {
      await createUser({
        firstname,
        lastname,
        user_name,
        password,
        contact: contact || undefined,
        email: email || undefined,
        rank: rank || undefined,
        // A new account starts with no role — personnel roles are granted
        // by putting this person on an operation's roster; Admin/M&E
        // standing is granted afterward from that user's profile.
        roles: [],
      }).unwrap();
      Alert.alert('Success', 'User created successfully.');
      router.back();
    } catch (error) {
      Alert.alert('Error', (error as any)?.data?.message || (error as Error).message || 'Could not create user.');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Creator" subtitle="Add New Personnel" icon="person-add" showBackButton userAvatar={currentUser?.avatar} notificationCount={broadcasts?.length} />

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

        <Text style={[styles.label, { color: theme.colors.text }]}>Access Password (8 or more characters)</Text>
        <TextInput style={[styles.input, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={password} onChangeText={setPassword} secureTextEntry placeholder="••••••••" placeholderTextColor={theme.colors.textSecondary} />

        <Text style={[styles.label, { color: theme.colors.text }]}>Phone Number (Optional)</Text>
        <TextInput style={[styles.input, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={contact} onChangeText={setContact} keyboardType="phone-pad" placeholder="e.g. +234 801 234 5678" placeholderTextColor={theme.colors.textSecondary} />

        <View style={styles.inputRow}>
            <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.colors.text }]}>Email (Optional)</Text>
                <TextInput style={[styles.input, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="j.doe@example.com" placeholderTextColor={theme.colors.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.colors.text }]}>Rank / Position (Optional)</Text>
                <TextInput style={[styles.input, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={rank} onChangeText={setRank} placeholder="e.g. Sergeant, Team Lead" placeholderTextColor={theme.colors.textSecondary} />
            </View>
        </View>
      </DashboardSection>

      <View style={{ paddingHorizontal: 20 }}>
        <Text style={{ fontSize: 13, color: theme.colors.textSecondary }}>
          No role is assigned here — this account starts bare. Personnel roles (access control,
          surveillance, etc.) are granted by putting this person on an operation's roster; Admin
          or M&E standing can be granted afterward from that user's profile.
        </Text>
      </View>

      <View style={{ padding: 20 }}>
          <TouchableOpacity style={[styles.createBtn, isCreatingUser && { opacity: 0.6 }, { backgroundColor: theme.colors.primary }]} onPress={handleAddUser} disabled={isCreatingUser}>
              {isCreatingUser ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.createBtnText}>PROVISION ACCOUNT</Text>}
          </TouchableOpacity>
      </View>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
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
