import React, { useState, useRef , useMemo} from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { router } from 'expo-router'
import { CameraView, useCameraPermissions } from 'expo-camera'
import {
  useGetBroadcastsQuery,
  useGetBadgesQuery,
  useGetBadgeByNumberQuery,
  useActivateBadgeMutation,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatusBadge } from '../../shared/components/StatusBadge';

const ScannerScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [isScanning, setIsScanning] = useState(false)
  const [scannedBadgeNumber, setScannedBadgeNumber] = useState('')
  const [isManualModalVisible, setIsManualModalVisible] = useState(false)
  const [manualCode, setManualCode] = useState('')

  const cameraRef = useRef<CameraView>(null)
  const [permission, requestPermission] = useCameraPermissions()

  const { data: broadcasts } = useGetBroadcastsQuery()
  const { data: badges } = useGetBadgesQuery()
  const { data: badgeData, isLoading: isCheckingBadge } = useGetBadgeByNumberQuery(scannedBadgeNumber, { skip: !scannedBadgeNumber })
  const [activateBadge, { isLoading: isActivating }] = useActivateBadgeMutation()

  const handleStartScan = async () => {
    if (!permission?.granted) {
      const { granted } = await requestPermission()
      if (!granted) return Alert.alert('Error', 'Camera permission needed');
    }
    setIsScanning(true); setScannedBadgeNumber('');
  }

  const handleManualSubmit = () => {
    if (!manualCode.trim()) {
      Alert.alert('Missing Code', 'Please enter a badge number.');
      return;
    }
    setScannedBadgeNumber(manualCode.trim());
    setIsManualModalVisible(false);
    setManualCode('');
  }

  const handleCapturePhoto = async () => {
    setIsScanning(false);
    Alert.alert(
      'Face Scan Unavailable',
      'Automatic face recognition is not available yet. Please use Manual entry to look up a badge number.'
    );
  }

  if (isScanning) {
    return (
      <View style={styles.camFull}>
        <CameraView style={styles.cam} ref={cameraRef}>
          <View style={styles.camOverlay}>
            <TouchableOpacity style={styles.camClose} onPress={() => setIsScanning(false)}><Ionicons name="close" size={28} color="#FFFFFF" /></TouchableOpacity>
            <View style={styles.camFrame} />
            <TouchableOpacity style={styles.camCapture} onPress={handleCapturePhoto}><View style={styles.camBtnInner}/></TouchableOpacity>
            <Text style={styles.camText}>POSITION FACE IN FRAME</Text>
          </View>
        </CameraView>
      </View>
    )
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Identity Scan" subtitle="Badge Verification" icon="scan" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.scanDisplay}>
        {isCheckingBadge ? <ActivityIndicator size="large" color="#4A5CFF" /> : 
         badgeData ? (
            <View style={styles.resultBox}>
                <Image source={{ uri: badgeData.photo }} style={styles.resultAvatar} />
                <Text style={styles.resultName}>{badgeData.first_name} {badgeData.last_name}</Text>
                <Text style={styles.resultRole}>{badgeData.role}</Text>
                <StatusBadge label={badgeData.status.toUpperCase()} type={badgeData.status === 'active' ? 'success' : 'error'} />
                {badgeData.status === 'active' && (
                    <TouchableOpacity style={styles.grantBtn} onPress={() => activateBadge(badgeData.id)}>
                        <Text style={styles.grantBtnText}>GRANT ACCESS</Text>
                    </TouchableOpacity>
                )}
            </View>
         ) : (
            <View style={styles.placeholderBox}>
                <Ionicons name="person" size={60} color="#E5E7EB" />
                <Text style={styles.placeholderText}>NO SCAN IN PROGRESS</Text>
                <TouchableOpacity style={styles.startBtn} onPress={handleStartScan}>
                    <Text style={styles.startBtnText}>START NEW SCAN</Text>
                </TouchableOpacity>
            </View>
         )
        }
      </View>

      <DashboardSection title="Entry Commands">
        <ActionGrid items={[
            { icon: "keypad", iconColor: "#3B82F6", title: "Manual", subtitle: "Enter code", href: "#", onPress: () => setIsManualModalVisible(true) },
            { icon: "time", iconColor: "#8B5CF6", title: "History", subtitle: "Scan logs", href: "/(app)/incidentHistory" },
            { icon: "warning", iconColor: "#EF4444", title: "Alert", subtitle: "QRF Trigger", href: "/(app)/emergencyPush" },
            { icon: "people", iconColor: "#10B981", title: "VIP List", subtitle: "Registry", href: "/(app)/badgePass" },
        ]} />
      </DashboardSection>

      <Modal visible={isManualModalVisible} transparent animationType="slide" onRequestClose={() => setIsManualModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Enter Badge Number</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. BADGE-1234"
              placeholderTextColor={theme.colors.textSecondary}
              value={manualCode}
              onChangeText={setManualCode}
              autoCapitalize="characters"
              autoFocus
            />
            <TouchableOpacity style={styles.grantBtn} onPress={handleManualSubmit}>
              <Text style={styles.grantBtnText}>LOOK UP</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.modalCancel} onPress={() => { setIsManualModalVisible(false); setManualCode(''); }}>
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  scanDisplay: { margin: 20, marginTop: -30, backgroundColor: theme.colors.card, borderRadius: 24, minHeight: 300, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border, elevation: 4 },
  placeholderBox: { alignItems: 'center', gap: 16 },
  placeholderText: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary, letterSpacing: 1 },
  startBtn: { backgroundColor: theme.colors.primary, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
  startBtnText: { color: '#FFFFFF', fontWeight: '800' },
  resultBox: { alignItems: 'center', padding: 20, width: '100%' },
  resultAvatar: { width: 100, height: 100, borderRadius: 50, marginBottom: 16 },
  resultName: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
  resultRole: { fontSize: 14, color: theme.colors.textSecondary, marginBottom: 12 },
  grantBtn: { backgroundColor: theme.colors.success, paddingHorizontal: 30, paddingVertical: 14, borderRadius: 12, marginTop: 20 },
  grantBtnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
  camFull: { flex: 1, backgroundColor: '#000' },
  cam: { flex: 1 },
  camOverlay: { flex: 1, justifyContent: 'space-between', padding: 30 },
  camClose: { alignSelf: 'flex-end', padding: 10, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 20 },
  camFrame: { width: 250, height: 250, alignSelf: 'center', borderWidth: 2, borderColor: theme.colors.primary, borderRadius: 30, borderStyle: 'dashed' },
  camCapture: { alignSelf: 'center', width: 70, height: 70, borderRadius: 35, backgroundColor: '#FFFFFF', padding: 4 },
  camBtnInner: { flex: 1, borderRadius: 35, borderWidth: 2, borderColor: theme.colors.primary },
  camText: { textAlign: 'center', color: '#FFFFFF', fontWeight: '900', letterSpacing: 1, fontSize: 12 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 30 },
  modalContent: { backgroundColor: theme.colors.card, borderRadius: 24, padding: 24 },
  modalTitle: { fontSize: 18, fontWeight: '800', marginBottom: 20, textAlign: 'center', color: theme.colors.text },
  modalInput: { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', borderRadius: 12, padding: 14, fontSize: 16, color: theme.colors.text, marginBottom: 16 },
  modalCancel: { marginTop: 12, alignItems: 'center', padding: 8 },
  modalCancelText: { color: theme.colors.textSecondary, fontWeight: '600' },
});

export default ScannerScreen;
