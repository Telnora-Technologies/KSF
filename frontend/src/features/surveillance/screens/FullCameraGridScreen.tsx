import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { useReportIncidentMutation } from '../../../state/features/apiSlice';
import { reportAlreadyExplained } from '../../../utils/operationChoice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';

// U5b: this screen had no theme integration at all - a plain module-level
// StyleSheet, no useAppTheme() anywhere - so every color was hardcoded
// regardless of light/dark mode. Wired it up the same way every other
// screen in the app already does: createStyles(theme), theme threaded as a
// prop into the two local subcomponents that render color.
const CameraFeedCard = ({ camera, styles, theme }: { camera: any, styles: any, theme: AppTheme }) => {
  const statusStyles: Record<string, { bg: string, text: string }> = {
    PRIORITY: { bg: theme.colors.error, text: theme.colors.white },
    MOTION: { bg: theme.colors.warning, text: theme.colors.white },
    // ALERT is a fixed light-amber pill with fixed dark text for contrast,
    // regardless of theme - no token matches this exact pair, same
    // established fixed-contrast pattern used elsewhere in this app.
    ALERT: { bg: '#FBBF24', text: '#78350F' },
    LIVE: { bg: theme.colors.success, text: theme.colors.white },
  };
  const currentStatus = statusStyles[camera.status as string] || statusStyles.LIVE;

  return (
    <View style={styles.cameraCard}>
      <Image source={camera.image} style={styles.cameraImage} />
      <View style={styles.cameraOverlay}>
        <Text style={styles.cameraName}>{camera.name}</Text>
        <Text style={styles.cameraTime}>{camera.time}</Text>
      </View>
       <View style={[styles.cameraStatus, { backgroundColor: currentStatus.bg }]}>
          <Text style={[styles.cameraStatusText, { color: currentStatus.text }]}>{camera.status}</Text>
        </View>
    </View>
  );
};

// --- THIS IS THE CORRECTED BOTTOM NAVIGATION BAR ---
const BottomNavBar = ({ onAlertQRF, isAlerting, styles, theme }: { onAlertQRF: () => void; isAlerting: boolean; styles: any; theme: AppTheme }) => (
    <View style={styles.bottomNav}>
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => router.push('/(app)/reports')}
          accessibilityLabel="Capture"
          accessibilityRole="button"
        >
            <Ionicons name="camera-outline" size={24} color={theme.colors.info} />
            <Text style={[styles.navText, {color: theme.colors.info}]}>Capture</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => router.push('/(app)/reports')}
          accessibilityLabel="Tag"
          accessibilityRole="button"
        >
            <Ionicons name="bookmark-outline" size={24} color={theme.colors.textSecondary} />
            <Text style={styles.navText}>Tag</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => router.push('/(app)/reports')}
          accessibilityLabel="Record"
          accessibilityRole="button"
        >
            <Ionicons name="disc-outline" size={24} color={theme.colors.textSecondary} />
            <Text style={styles.navText}>Record</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.navItem}
          onPress={onAlertQRF}
          disabled={isAlerting}
          accessibilityLabel={isAlerting ? 'Sending QRF alert' : 'Alert QRF'}
          accessibilityRole="button"
        >
            <Ionicons name="alert-circle-outline" size={24} color={theme.colors.error} />
            <Text style={[styles.navText, { color: theme.colors.error }]}>{isAlerting ? 'Sending...' : 'Alert QRF'}</Text>
        </TouchableOpacity>
    </View>
);


const FullCameraGridScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const [reportIncident, { isLoading: isAlerting }] = useReportIncidentMutation();

    const handleAlertQRF = () => {
        Alert.alert(
            'Alert QRF',
            'Send an immediate Quick Response Force alert from this camera station?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Send Alert',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await reportIncident({
                                payload: {
                                    title: 'QRF Alert from Camera Grid',
                                    report_type: 'qrf',
                                    type: 'surveillance_alert',
                                    description: `QRF alert triggered by ${user?.name || 'a surveillance operator'} from the full camera grid.`,
                                    incident_location: { address: 'Surveillance Station', region: 'Field' },
                                    severity: 'critical',
                                    media_urls: '',
                                },
                            }).unwrap();
                            Alert.alert('Alert Sent', 'QRF has been notified.');
                        } catch (error) {
                            if (!reportAlreadyExplained(error)) Alert.alert('Error', 'Failed to send QRF alert. Please try again or contact QRF directly.');
                        }
                    },
                },
            ]
        );
    };

    const cameras = [
      { name: 'Entrance A', status: 'PRIORITY', time: '14:23:45', image: { uri: 'https://via.placeholder.com/400x200?text=Entrance+A' } },
      { name: 'Auditorium', status: 'LIVE', time: '03:46:32', image: { uri: 'https://via.placeholder.com/400x200?text=Auditorium' } },
      { name: 'Parking B', status: 'MOTION', time: '14:23:45', image: { uri: 'https://via.placeholder.com/400x200?text=Parking+B' } },
      { name: 'VIP Gate', status: 'LIVE', time: '03:46:32', image: { uri: 'https://via.placeholder.com/400x200?text=VIP+Gate' } },
      { name: 'Entrance B', status: 'ALERT', time: '03:46:48', image: { uri: 'https://via.placeholder.com/400x200?text=Entrance+B' } },
      { name: 'Backstage', status: 'LIVE', time: '03:46:32', image: { uri: 'https://via.placeholder.com/400x200?text=Backstage' } },
      { name: 'Parking A', status: 'LIVE', time: '03:46:48', image: { uri: 'https://via.placeholder.com/400x200?text=Parking+A' } },
      { name: 'Loading Dock', status: 'LIVE', time: '03:46:32', image: { uri: 'https://via.placeholder.com/400x200?text=Loading+Dock' } },
    ];

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader 
        title="Full Camera Grid" 
        subtitle="25/25 Nodes Active" 
        icon="videocam" 
        showBackButton 
        userAvatar={user?.avatar}
        rightElement={<View style={styles.liveBadge}><View style={styles.liveDot}/><Text style={styles.liveText}>REC</Text></View>}
      />
      
      <ScrollView contentContainerStyle={styles.cameraGrid}>
        {cameras.map((camera, index) => <CameraFeedCard key={index} camera={camera} styles={styles} theme={theme} />)}
      </ScrollView>
      <BottomNavBar onAlertQRF={handleAlertQRF} isAlerting={isAlerting} styles={styles} theme={theme} />
    </ScreenContainer>
  );
};

// safeArea/header/headerLeft/logoContainer/headerTitle/headerSubtitle/
// headerRight/priorityButton/priorityButtonText/autoText/headerAvatar/
// backButton below are dead styles - this screen renders the shared
// AppHeader/ScreenContainer instead of its own header, left as found (not
// part of this color-theming pass; removing dead code is a separate task).
const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    justifyContent: 'space-between'
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logoContainer: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.card },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.white },
  headerSubtitle: { fontSize: 13, color: theme.colors.success },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  priorityButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.info, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, gap: 6 },
  priorityButtonText: { color: theme.colors.white, fontWeight: 'bold', fontSize: 13 },
  autoText: { color: theme.colors.textSecondary },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  cameraGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', padding: 8, backgroundColor: theme.colors.background },
  cameraCard: { width: '49%', marginBottom: 8, backgroundColor: theme.colors.card, borderRadius: 8, overflow: 'hidden', position: 'relative' },
  cameraImage: { width: '100%', height: 120, resizeMode: 'cover' },
  cameraOverlay: { position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between' },
  // The black scrim behind these labels is fixed regardless of theme - the
  // underlying photo is never theme-aware either, so that background is
  // intentionally left as a literal. The label text itself is white in both
  // modes, so it uses the (identical-valued) white token instead of a raw hex.
  cameraName: { backgroundColor: 'rgba(0,0,0,0.5)', color: theme.colors.white, fontSize: 12, fontWeight: 'bold', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4 },
  cameraTime: { backgroundColor: 'rgba(0,0,0,0.5)', color: theme.colors.white, fontSize: 12, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4 },
  cameraStatus: { position: 'absolute', bottom: 8, right: 8, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  cameraStatusText: { fontSize: 11, fontWeight: 'bold', textTransform: 'uppercase' },
  bottomNav: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  navItem: { alignItems: 'center', flex: 1 },
  navText: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  backButton: { padding: 8 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(239,68,68,0.15)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.error },
  liveText: { color: theme.colors.error, fontSize: 12, fontWeight: 'bold' },
});

export default FullCameraGridScreen;
