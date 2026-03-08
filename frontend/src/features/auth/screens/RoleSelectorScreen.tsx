import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Image, ActivityIndicator } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { RootState } from '../../../state/store';
import { setSelectedRole } from '../../../state/features/authSlice';
import { UserRole } from '../../../types';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';

const roleDetails: { [key in UserRole]?: { title: string; icon: keyof typeof Ionicons.glyphMap } } = {
  admin: { title: 'Admin Control', icon: 'shield-checkmark' },
  gideon: { title: 'Gideon Commander', icon: 'star' },
  unit_head: { title: 'Unit Head', icon: 'people' },
  team_member: { title: 'Team Member', icon: 'person' },
  monitoring_evaluation: { title: 'M & E', icon: 'analytics' },
  surveillance: { title: 'Surveillance', icon: 'videocam' },
  traffic_unit: { title: 'Traffic Unit', icon: 'car-sport' },
  crowd_control: { title: 'Crowd Control', icon: 'body' },
  access_control: { title: 'Access Control', icon: 'finger-print' },
  quick_response: { title: 'Quick Response', icon: 'flash' },
  transport_coordinator: { title: 'Transport Coordinator', icon: 'car-sport' },
  transport_dispatcher: { title: 'Transport Dispatcher', icon: 'bus' },
  transport_lead: { title: 'Transport Lead', icon: 'git-merge' },
};

const RoleSelectorScreen = () => {
  const theme = useAppTheme();
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const styles = createStyles(theme);

  const handleRoleSelect = (role: UserRole) => {
    dispatch(setSelectedRole(role));
    router.replace('/(app)/dashboard');
  };

  if (!user || !user.roles) {
    return (
      <ScreenContainer edges={['top']}>
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 100 }} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Role Selection" subtitle="Tactical Identity" icon="person" userAvatar={user.avatar} />

      <View style={styles.welcomeSection}>
        <View style={styles.avatarBox}>
            <Image source={{ uri: user.avatar }} style={styles.avatarImg} />
        </View>
        <Text style={styles.welcomeText}>WELCOME, {user.name.toUpperCase()}</Text>
        <Text style={styles.hintText}>Choose your operational role for this session</Text>
      </View>

      <View style={styles.grid}>
          {user.roles.map((role) => {
            const details = roleDetails[role];
            if (!details) return null;
            return (
              <TouchableOpacity key={role} style={styles.card} onPress={() => handleRoleSelect(role)}>
                <View style={styles.iconBox}>
                  <Ionicons name={details.icon} size={32} color={theme.colors.primary} />
                </View>
                <Text style={styles.cardTitle}>{details.title.toUpperCase()}</Text>
                <Ionicons name="chevron-forward" size={14} color={theme.colors.textSecondary} style={styles.chevron} />
              </TouchableOpacity>
            );
          })}
      </View>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  welcomeSection: { alignItems: 'center', marginTop: -40, marginBottom: 30 },
  avatarBox: { padding: 4, borderRadius: 54, backgroundColor: theme.colors.card, elevation: 8, marginBottom: 16 },
  avatarImg: { width: 100, height: 100, borderRadius: 50, borderWidth: 2, borderColor: theme.colors.primary },
  welcomeText: { fontSize: 18, fontWeight: '900', color: theme.colors.text, letterSpacing: 1 },
  hintText: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 8, fontWeight: '600' },
  grid: { paddingHorizontal: 20, gap: 12 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, elevation: 2 },
  iconBox: { width: 56, height: 56, borderRadius: 14, backgroundColor: theme.isDark ? 'rgba(74, 92, 255, 0.1)' : '#F0F2FF', justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  cardTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: theme.colors.text, letterSpacing: 0.5 },
  chevron: { marginLeft: 8 },
});

export default RoleSelectorScreen;
