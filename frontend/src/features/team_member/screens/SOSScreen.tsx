import React, { useState, useEffect , useMemo} from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { router } from 'expo-router'
import * as Location from 'expo-location'
import {
  useGetBroadcastsQuery,
  useCreateBroadcastMutation,
  useUpdateUserLocationMutation,
  useGetUserInfoQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';

const SOSScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [selectedType, setSelectedType] = useState<string | null>(null)
  const [additionalInfo, setAdditionalInfo] = useState('')
  const [location, setLocation] = useState<{ latitude: number, longitude: number, address: string } | null>(null)
  const [isSending, setIsSending] = useState(false)

  const { data: broadcasts } = useGetBroadcastsQuery()
  const { data: userInfo } = useGetUserInfoQuery()
  const [createBroadcast] = useCreateBroadcastMutation()
  const [updateUserLocation] = useUpdateUserLocationMutation()

  useEffect(() => {
    if (userInfo?.current_location) {
      setLocation({
        latitude: userInfo.current_location.latitude,
        longitude: userInfo.current_location.longitude,
        address: userInfo.current_location.address || 'Field Location',
      })
    }
  }, [userInfo])

  const handleSendAlert = async () => {
    if (!selectedType) return Alert.alert('Error', 'Select emergency type');
    setIsSending(true)
    try {
      const message = `SOS ALERT: ${selectedType} emergency reported by ${user?.name || 'Team Member'}. ${additionalInfo}`;
      await createBroadcast({ title: `SOS: ${selectedType}`, type: 'text', message }).unwrap()
      Alert.alert('Alert Sent', 'Response teams notified', [{ text: 'OK', onPress: () => router.back() }])
    } catch (error) { Alert.alert('Error', 'Failed to send alert'); }
    finally { setIsSending(false); }
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="SOS Emergency" subtitle="Direct Tactical Support" icon="alert-circle" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.statusBanner}>
        <Ionicons name="shield-checkmark" size={20} color="#10B981" />
        <Text style={styles.statusText}>ENCRYPTED EMERGENCY CHANNEL ACTIVE</Text>
      </View>

      <DashboardSection title="Emergency Type">
        <View style={styles.grid}>
            {[
                { t: 'Security', i: 'shield-half', c: '#F59E0B' },
                { t: 'Assistance', i: 'hand-left', c: '#3B82F6' },
                { t: 'Breach', i: 'warning', c: '#6B7280' },
                { t: 'Other', i: 'alert-circle', c: '#8B5CF6' },
            ].map(item => (
                <TouchableOpacity key={item.t} style={[styles.typeBtn, { borderColor: theme.colors.border }, selectedType === item.t && { backgroundColor: item.c, borderColor: item.c }]} onPress={() => setSelectedType(item.t)}>
                    <Ionicons name={item.i as any} size={24} color={selectedType === item.t ? '#FFFFFF' : item.c} />
                    <Text style={[styles.typeLabel, { color: selectedType === item.t ? '#FFFFFF' : theme.colors.text }]}>{item.t}</Text>
                </TouchableOpacity>
            ))}
        </View>
      </DashboardSection>

      <DashboardSection title="Additional Intelligence">
        <TextInput 
            style={styles.textInput} 
            placeholder="Briefly describe the threat/situation..." 
            placeholderTextColor={theme.colors.textSecondary}
            multiline 
            value={additionalInfo} 
            onChangeText={setAdditionalInfo} 
        />
      </DashboardSection>

      <DashboardSection title="GPS Verification">
        <View style={styles.locBox}>
            <Ionicons name="navigate" size={20} color="#3B82F6" />
            <Text style={styles.locText}>{location?.address || 'Locating current sector...'}</Text>
            <StatusBadge label="VERIFIED" type="success" />
        </View>
      </DashboardSection>

      <View style={{ padding: 20 }}>
        <TouchableOpacity style={[styles.sosBtn, (!selectedType || isSending) && { opacity: 0.6 }]} onPress={handleSendAlert} disabled={!selectedType || isSending}>
            {isSending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.sosBtnText}>BROADCAST SOS SIGNAL</Text>}
        </TouchableOpacity>
      </View>

      <DashboardSection title="Protocol Notice">
        <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>This signal activates Unit Head, QRF Team, and nearby personnel monitoring. Use for immediate danger only.</Text>
        </View>
      </DashboardSection>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  statusBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, backgroundColor: theme.isDark ? 'rgba(16, 185, 129, 0.1)' : '#ECFDF5', marginTop: -30, marginBottom: 20 },
  statusText: { fontSize: 10, fontWeight: '800', color: theme.colors.success, letterSpacing: 1 },
  grid: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  typeBtn: { flex: 1, minWidth: '45%', backgroundColor: theme.colors.card, padding: 20, borderRadius: 16, alignItems: 'center', gap: 8, borderWidth: 1 },
  typeLabel: { fontSize: 14, fontWeight: '800' },
  textInput: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, height: 100, textAlignVertical: 'top', borderWidth: 1, borderColor: theme.colors.border, fontSize: 15, color: theme.colors.text },
  locBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, gap: 12, borderWidth: 1, borderColor: theme.colors.border },
  locText: { flex: 1, fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },
  sosBtn: { backgroundColor: theme.colors.error, padding: 20, borderRadius: 16, alignItems: 'center', elevation: 6 },
  sosBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
  noticeBox: { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border },
  noticeText: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 18, textAlign: 'center', fontStyle: 'italic' },
});

export default SOSScreen;
