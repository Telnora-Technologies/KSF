import React, { useState , useMemo} from 'react'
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
import { useAppTheme } from '../../../theme/useAppTheme'
import {
  useRegisterVehicleMutation,
  useCreateBroadcastMutation,
  useGetVehiclesQuery,
  useUpdateVehicleStatusMutation,
} from '../../../state/features/apiSlice'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';

const VehicleAccessScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)

  // Registration state
  const [vehiclePlate, setVehiclePlate] = useState('')
  const [vehicleOwner, setVehicleOwner] = useState('')
  const [vehicleMake, setVehicleMake] = useState('')
  const [vehicleNotes, setVehicleNotes] = useState('')

  // API hooks
  const [registerVehicle, { isLoading: isRegistering }] = useRegisterVehicleMutation()
  const [createBroadcast] = useCreateBroadcastMutation()
  const { data: vehicles, isLoading: isLoadingVehicles } = useGetVehiclesQuery()
  const [updateVehicleStatus] = useUpdateVehicleStatusMutation()

  const recentScans = (Array.isArray(vehicles) ? vehicles : [])
    .slice(0, 10)
    .map((v) => ({
      id: v.id,
      plate: v.plate_number,
      title: v.owner_name || 'VIP Arrival',
      subtitle: `${v.make || ''} ${v.model || ''}`,
      time: new Date(v.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: v.status || 'pending',
    }))

  const handleSetStatus = (vehicleId: number, status: 'cleared' | 'blocked') => {
    updateVehicleStatus({ vehicleId, status }).catch(() => Alert.alert('Error', 'Failed to update vehicle status.'))
  }

  const handleRegisterVehicle = async () => {
    if (!vehiclePlate.trim() || !vehicleOwner.trim()) {
      Alert.alert('Error', 'Plate number and owner name are required.')
      return
    }

    try {
      await registerVehicle({
        plate_number: vehiclePlate.trim().toUpperCase(),
        owner_name: vehicleOwner.trim(),
        vehicle_type: 'car',
        make: vehicleMake.trim() || undefined,
        notes: vehicleNotes.trim() || undefined,
      }).unwrap()

      Alert.alert('Success', 'Vehicle logged successfully.')
      setVehiclePlate('')
      setVehicleOwner('')
      setVehicleMake('')
      setVehicleNotes('')
    } catch (error: any) {
      Alert.alert('Error', 'Failed to log vehicle.')
    }
  }

  const handleAlertSecurity = async () => {
    try {
      await createBroadcast({
        title: 'Security Alert: Entry Point',
        type: 'text',
        message: 'Assistance needed at VIP entry point.',
        targets: [{ role_name: 'quick_response' }],
      }).unwrap()
      Alert.alert('Success', 'Security alerted.')
    } catch (error) {
      Alert.alert('Error', 'Failed to alert.')
    }
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="Vehicle Registry" 
        subtitle="VIP & Entry Log" 
        icon="car" 
        userAvatar={user?.avatar}
        showBackButton
      />

      <DashboardSection title="New Entry Log">
        <View style={styles.formCard}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>License Plate *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. ABC-1234"
              placeholderTextColor={theme.colors.textSecondary}
              value={vehiclePlate}
              onChangeText={setVehiclePlate}
              autoCapitalize="characters"
            />
          </View>
          
          <View style={styles.inputGroup}>
            <Text style={styles.label}>VIP / Owner Name *</Text>
            <TextInput
              style={styles.input}
              placeholder="Name for identification"
              placeholderTextColor={theme.colors.textSecondary}
              value={vehicleOwner}
              onChangeText={setVehicleOwner}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Vehicle Description</Text>
            <TextInput
              style={styles.input}
              placeholder="Make, Model, Color"
              placeholderTextColor={theme.colors.textSecondary}
              value={vehicleMake}
              onChangeText={setVehicleMake}
            />
          </View>

          <TouchableOpacity
            style={[styles.submitButton, isRegistering && styles.disabledButton]}
            onPress={handleRegisterVehicle}
            disabled={isRegistering}
          >
            {isRegistering ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="add-circle" size={20} color="#FFFFFF" />
                <Text style={styles.submitButtonText}>Log Entry</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </DashboardSection>

      <DashboardSection title="Recent Activity">
        {isLoadingVehicles ? (
          <ActivityIndicator style={{ padding: 20 }} />
        ) : recentScans.length > 0 ? (
          recentScans.map((item) => (
            <View key={item.id} style={styles.scanCard}>
              <View style={styles.plateBadge}>
                <Text style={styles.plateText}>{item.plate}</Text>
              </View>
              <View style={styles.scanInfo}>
                <Text style={styles.scanTitle}>{item.title}</Text>
                <Text style={styles.scanSubtitle}>{item.subtitle}</Text>
                <View style={styles.statusActions}>
                  {item.status !== 'cleared' && (
                    <TouchableOpacity style={styles.statusActionBtn} onPress={() => handleSetStatus(item.id, 'cleared')}>
                      <Text style={styles.statusActionText}>Clear</Text>
                    </TouchableOpacity>
                  )}
                  {item.status !== 'blocked' && (
                    <TouchableOpacity style={[styles.statusActionBtn, styles.statusActionBtnDanger]} onPress={() => handleSetStatus(item.id, 'blocked')}>
                      <Text style={[styles.statusActionText, styles.statusActionTextDanger]}>Block</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              <View style={styles.scanEnd}>
                <Text style={styles.scanTime}>{item.time}</Text>
                <StatusBadge
                  label={item.status === 'blocked' ? 'Blocked' : item.status === 'cleared' ? 'Cleared' : 'Pending'}
                  type={item.status === 'blocked' ? 'error' : item.status === 'cleared' ? 'success' : 'warning'}
                />
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.emptyText}>No recent entries</Text>
        )}
      </DashboardSection>

      <View style={{ paddingHorizontal: 20, paddingBottom: 20 }}>
          <TouchableOpacity style={styles.alertButton} onPress={handleAlertSecurity}>
            <Ionicons name="warning" size={24} color="#FFFFFF" />
            <Text style={styles.alertText}>URGENT QRF REQUEST</Text>
          </TouchableOpacity>
      </View>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  formCard: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.borderRadius.l,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  inputGroup: { marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '700', color: theme.colors.text, marginBottom: 8 },
  input: {
    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB',
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
    color: theme.colors.text,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
    marginTop: 8,
  },
  disabledButton: { opacity: 0.6 },
  submitButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  
  scanCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    padding: 14,
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  plateBadge: { 
    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.1)' : '#F3F4F6', 
    paddingHorizontal: 12, 
    paddingVertical: 8, 
    borderRadius: 8, 
    marginRight: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  plateText: { fontWeight: '800', color: theme.colors.text, fontSize: 14 },
  scanInfo: { flex: 1 },
  scanTitle: { fontWeight: '700', color: theme.colors.text, fontSize: 15 },
  scanSubtitle: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 },
  statusActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  statusActionBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: theme.isDark ? 'rgba(16,185,129,0.15)' : '#ECFDF5' },
  statusActionBtnDanger: { backgroundColor: theme.isDark ? 'rgba(239,68,68,0.15)' : '#FEF2F2' },
  statusActionText: { fontSize: 11, fontWeight: '800', color: '#059669' },
  statusActionTextDanger: { color: '#DC2626' },
  scanEnd: { alignItems: 'flex-end', gap: 4 },
  scanTime: { color: theme.colors.textSecondary, fontSize: 11, fontWeight: '600' },
  
  alertButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.error,
    paddingVertical: 18,
    borderRadius: 16,
    gap: 12,
    shadowColor: theme.colors.error,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  alertText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
})


export default VehicleAccessScreen
