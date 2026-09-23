import React, { useState, useEffect , useMemo} from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  ScrollView,
  Image
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { router } from 'expo-router'
import * as Location from 'expo-location'
import * as ImagePicker from 'expo-image-picker'
import {
  useGetBroadcastsQuery,
  useReportIncidentMutation,
  useUpdateUserLocationMutation,
} from '../../../state/features/apiSlice'
import { reportAlreadyExplained } from '../../../utils/operationChoice'
import { useAppTheme } from '../../../theme/useAppTheme'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const ReportIncidentScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [selectedType, setSelectedType] = useState('Suspicious Person')
  const [selectedPriority, setSelectedPriority] = useState('Medium')
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState<{ latitude: number, longitude: number, address: string } | null>(null)
  const [isGettingLocation, setIsGettingLocation] = useState(false)
  const [mediaFiles, setMediaFiles] = useState<string[]>([])
  const [isUploadingMedia, setIsUploadingMedia] = useState(false)

  const { data: broadcasts } = useGetBroadcastsQuery()
  const [reportIncident, { isLoading: isSubmitting }] = useReportIncidentMutation()
  const [updateUserLocation] = useUpdateUserLocationMutation()

  useEffect(() => { getCurrentLocation(); }, [])

  const getCurrentLocation = async () => {
    setIsGettingLocation(true)
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') return setIsGettingLocation(false)
      const curr = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
      const [geo] = await Location.reverseGeocodeAsync({ latitude: curr.coords.latitude, longitude: curr.coords.longitude })
      const addr = geo ? `${geo.street || ''}, ${geo.city || ''}` : 'Active Field Position'
      setLocation({ latitude: curr.coords.latitude, longitude: curr.coords.longitude, address: addr })
      await updateUserLocation({ latitude: curr.coords.latitude, longitude: curr.coords.longitude, address: addr }).unwrap()
    } catch (e) {} finally { setIsGettingLocation(false); }
  }

  const pickImageFromCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync()
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Camera access is needed to take photos.')
      return
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images', 'videos'],
      allowsEditing: true,
      quality: 0.8,
    })

    if (!result.canceled && result.assets[0]) {
      setMediaFiles(prev => [...prev, result.assets[0].uri])
    }
  }

  const pickImageFromGallery = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Gallery access is needed to select photos.')
      return
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      quality: 0.8,
      selectionLimit: 5,
    })

    if (!result.canceled && result.assets.length > 0) {
      const newUris = result.assets.map(asset => asset.uri)
      setMediaFiles(prev => [...prev, ...newUris].slice(0, 5))
    }
  }

  const removeMedia = (index: number) => {
    setMediaFiles(prev => prev.filter((_, i) => i !== index))
  }

  const showMediaOptions = () => {
    Alert.alert(
      'Add Media',
      'Choose how to add photos or videos',
      [
        { text: 'Take Photo/Video', onPress: pickImageFromCamera },
        { text: 'Choose from Gallery', onPress: pickImageFromGallery },
        { text: 'Cancel', style: 'cancel' },
      ]
    )
  }

  const handleSubmit = async () => {
    if (!description.trim()) return Alert.alert('Error', 'Provide description');
    if (!location) return Alert.alert('Error', 'Waiting for GPS');
    try {
      const pMap: any = { Low: 'minor', Medium: 'moderate', High: 'critical' };
      // In production, upload media files to storage and get URLs
      // For now, we'll pass the local URIs (backend should handle upload)
      const mediaUrlsString = mediaFiles.join(',');
      await reportIncident({ payload: {
          title: selectedType,
          type: selectedType.toLowerCase().replace(/\s+/g, '_'),
          description: description.trim(),
          incident_location: { address: location.address, region: 'Field' },
          severity: pMap[selectedPriority],
          media_urls: mediaUrlsString,
      }}).unwrap()
      Alert.alert('Success', 'Report filed', [{ text: 'OK', onPress: () => router.back() }])
    } catch (error) { if (!reportAlreadyExplained(error)) Alert.alert('Error', 'Submission failed'); }
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Incident Report" subtitle="Field Intelligence" icon="document-text" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Category" containerStyle={{ marginTop: -20 }}>
        <View style={styles.grid}>
            {['Suspicious Person', 'Lost Item', 'Security Breach', 'Accident', 'Other'].map(t => (
                <TouchableOpacity key={t} style={[styles.typeBtn, selectedType === t && styles.typeActive]} onPress={() => setSelectedType(t)}>
                    <Text style={[styles.typeText, selectedType === t && styles.typeTextActive]}>{t}</Text>
                </TouchableOpacity>
            ))}
        </View>
      </DashboardSection>

      <DashboardSection title="Incident Details">
        <TextInput 
            style={styles.textInput} 
            placeholder="Describe the situation in detail..." 
            placeholderTextColor={theme.colors.textSecondary}
            multiline 
            value={description} 
            onChangeText={setDescription} 
        />
      </DashboardSection>

      <DashboardSection title="Media Evidence">
        <View style={styles.mediaContainer}>
          {mediaFiles.map((uri, index) => (
            <View key={index} style={styles.mediaPreview}>
              <Image source={{ uri }} style={styles.mediaImage} />
              <TouchableOpacity style={styles.removeMediaBtn} onPress={() => removeMedia(index)}>
                <Ionicons name="close-circle" size={22} color="#EF4444" />
              </TouchableOpacity>
            </View>
          ))}
          {mediaFiles.length < 5 && (
            <TouchableOpacity style={styles.addMediaBtn} onPress={showMediaOptions}>
              <Ionicons name="camera" size={28} color={theme.colors.primary} />
              <Text style={styles.addMediaText}>Add Photo/Video</Text>
            </TouchableOpacity>
          )}
        </View>
        <Text style={styles.mediaHint}>Add up to 5 photos or videos as evidence</Text>
      </DashboardSection>

      <DashboardSection title="Location Status">
        <View style={styles.locBox}>
            <Ionicons name="location" size={20} color="#3B82F6" />
            <View style={{ flex: 1 }}>
                <Text style={styles.locTitle}>Detected Position</Text>
                <Text style={styles.locAddr}>{isGettingLocation ? 'Syncing GPS...' : location?.address || 'Locating...'}</Text>
            </View>
            <TouchableOpacity onPress={getCurrentLocation}><Ionicons name="refresh" size={20} color="#6B7280" /></TouchableOpacity>
        </View>
      </DashboardSection>

      <DashboardSection title="Priority Level">
        <View style={styles.grid}>
            {['Low', 'Medium', 'High'].map(p => (
                <TouchableOpacity key={p} style={[styles.prioBtn, selectedPriority === p && { backgroundColor: p === 'High' ? '#EF4444' : p === 'Medium' ? '#F59E0B' : '#10B981' }]} onPress={() => setSelectedPriority(p)}>
                    <Text style={[styles.prioText, selectedPriority === p && { color: '#FFFFFF' }]}>{p}</Text>
                </TouchableOpacity>
            ))}
        </View>
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity style={[styles.submitBtn, isSubmitting && { opacity: 0.6 }]} onPress={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="send" size={20} color="#FFFFFF" /><Text style={styles.submitBtnText}>SUBMIT FIELD REPORT</Text></>}
          </TouchableOpacity>
      </View>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  grid: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  typeBtn: { flex: 1, minWidth: '45%', padding: 16, borderRadius: 12, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  typeActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  typeText: { fontWeight: '700', color: theme.colors.textSecondary },
  typeTextActive: { color: '#FFFFFF' },
  textInput: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, height: 120, textAlignVertical: 'top', borderWidth: 1, borderColor: theme.colors.border, fontSize: 15, color: theme.colors.text },
  // Media styles
  mediaContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  mediaPreview: { width: 80, height: 80, borderRadius: 12, overflow: 'hidden', position: 'relative' },
  mediaImage: { width: '100%', height: '100%' },
  removeMediaBtn: { position: 'absolute', top: -4, right: -4, backgroundColor: '#FFFFFF', borderRadius: 11 },
  addMediaBtn: { width: 80, height: 80, borderRadius: 12, backgroundColor: theme.colors.card, borderWidth: 2, borderColor: theme.colors.border, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  addMediaText: { fontSize: 9, color: theme.colors.textSecondary, marginTop: 4, fontWeight: '600', textAlign: 'center' },
  mediaHint: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 10, fontStyle: 'italic' },
  // Location & Priority styles
  locBox: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border },
  locTitle: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary },
  locAddr: { fontSize: 14, fontWeight: '600', color: theme.colors.text, marginTop: 2 },
  prioBtn: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  prioText: { fontWeight: '800', color: theme.colors.textSecondary, fontSize: 13 },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.isDark ? theme.colors.primary : '#111827', padding: 18, borderRadius: 16 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});

export default ReportIncidentScreen;
