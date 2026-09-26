import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User } from '../../../types';
import { router } from 'expo-router';
// --- CORRECTED IMPORTS ---
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { useReportIncidentMutation } from '../../../state/features/apiSlice';
import { reportAlreadyExplained } from '../../../utils/operationChoice';


// --- Reusable Components (No Changes) ---

type Styles = ReturnType<typeof createStyles>;

const Header = ({ user, styles, theme }: { user: User | null; styles: Styles; theme: AppTheme }) => (
    <View style={styles.header}>
        <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
            <Ionicons name="arrow-back" size={24} color={theme.colors.white} />
        </TouchableOpacity>
        <View style={{flex: 1}}>
            <Text style={styles.headerTitle}>Entry Check</Text>
            <Text style={styles.headerSubtitle}>Manual verification & incident logging</Text>
        </View>
        <View style={styles.headerRight}>
            <TouchableOpacity
                onPress={() => router.push('/(app)/settings')}
                accessibilityLabel="Settings"
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
                <Ionicons name="settings-outline" size={24} color={theme.colors.white} />
            </TouchableOpacity>
            <TouchableOpacity
                onPress={() => router.push('/(app)/settings')}
                accessibilityLabel="Settings"
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
                <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
            </TouchableOpacity>
        </View>
    </View>
);

const Section = ({ title, children, styles }: { title: string, children: React.ReactNode; styles: Styles }) => (
    <View style={styles.section}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {children}
    </View>
);

const AlertActionButton = ({ text, icon, color, styles, onPress, disabled, theme }: { text: string, icon: keyof typeof Ionicons.glyphMap, color: string; styles: Styles; onPress: () => void; disabled?: boolean; theme: AppTheme }) => (
    <TouchableOpacity
        style={[styles.alertButton, { backgroundColor: color }, disabled && { opacity: 0.6 }]}
        onPress={onPress}
        disabled={disabled}
        accessibilityLabel={`Log ${text}`}
        accessibilityRole="button"
    >
        <Ionicons name={icon} size={24} color={theme.colors.white} />
        <Text style={styles.alertButtonText}>{text}</Text>
    </TouchableOpacity>
);

const ScannerScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
    const { user } = useSelector((state: RootState) => state.auth);
    // --- CORRECTED PERMISSION HANDLING ---
    const [permission, requestPermission] = useCameraPermissions();
    const cameraRef = useRef<CameraView>(null);
    const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
    const [reportIncident, { isLoading: isReporting }] = useReportIncidentMutation();

    useEffect(() => {
        if (!permission) {
          requestPermission();
        }
    }, [permission, requestPermission]);

    const handleCapture = async () => {
        if (!cameraRef.current) return;
        try {
            const photo = await cameraRef.current.takePictureAsync({ base64: true, quality: 0.5 });
            if (photo?.base64) {
                setCapturedPhoto(`data:image/jpeg;base64,${photo.base64}`);
                Alert.alert('Photo Captured', 'This photo will be attached to the next entry logged below.');
            }
        } catch {
            Alert.alert('Error', 'Failed to capture photo.');
        }
    };

    const handleLogEntry = (kind: 'unauthorized' | 'vip' | 'mismatch' | 'emergency' | 'manual') => {
        const configs: Record<typeof kind, { title: string; type: string; severity: 'critical' | 'moderate' | 'minor' }> = {
            unauthorized: { title: 'Unauthorized Entry Attempt', type: 'unauthorized_entry', severity: 'critical' },
            vip: { title: 'VIP Access Logged', type: 'vip_access', severity: 'minor' },
            mismatch: { title: 'ID Could Not Be Verified', type: 'id_mismatch', severity: 'moderate' },
            emergency: { title: 'Emergency at Entry Point', type: 'emergency', severity: 'critical' },
            manual: { title: 'Manual Entry Check', type: 'manual_check', severity: 'minor' },
        };
        const config = configs[kind];

        Alert.alert(config.title, 'Log this entry-point event now?', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Log It',
                style: kind === 'unauthorized' || kind === 'emergency' ? 'destructive' : 'default',
                onPress: async () => {
                    try {
                        await reportIncident({
                            payload: {
                                title: config.title,
                                report_type: 'access_control',
                                type: config.type,
                                description: `${config.title}, logged by ${user?.name || 'an operator'} at the entry checkpoint.`,
                                incident_location: { address: 'Entry Checkpoint', region: 'Field' },
                                severity: config.severity,
                                media_urls: capturedPhoto || '',
                            },
                        }).unwrap();
                        setCapturedPhoto(null);
                        Alert.alert('Logged', 'This has been recorded and leadership notified.');
                    } catch (error) {
                        if (!reportAlreadyExplained(error)) Alert.alert('Error', 'Failed to log this entry. Please try again.');
                    }
                },
            },
        ]);
    };

    const renderCameraView = () => {
        if (!permission) {
            return (
                <View style={styles.cameraFeedPlaceholder}>
                    <ActivityIndicator size="large" color="rgba(255,255,255,0.7)" />
                    <Text style={styles.cameraFeedText}>Requesting Camera...</Text>
                </View>
            );
        }
        if (!permission.granted) {
            return (
                <View style={styles.cameraFeedPlaceholder}>
                    <Ionicons name="warning-outline" size={40} color="rgba(255,255,255,0.7)" />
                    <Text style={styles.cameraFeedText}>No Camera Access</Text>
                    <TouchableOpacity
                         onPress={requestPermission}
                         accessibilityLabel="Grant camera permission"
                         accessibilityRole="button"
                         hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    >
                         <Text style={styles.permissionButtonText}>Grant Permission</Text>
                    </TouchableOpacity>
                </View>
            );
        }
        return (
            // --- CORRECTED COMPONENT AND PROP ---
            <CameraView ref={cameraRef} style={styles.cameraFeed} facing="back" />
        );
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header user={user} styles={styles} theme={theme} />
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.scannerStatusCard}>
                    <View style={styles.scannerIconContainer}>
                        <Ionicons name="camera-outline" size={32} color={theme.colors.success} />
                    </View>
                    <Text style={styles.scannerStatusTitle}>Manual Entry Check</Text>
                    <Text style={styles.scannerStatusSubtitle}>Automatic face/badge recognition is not available yet — check ID visually, capture a photo if needed, then log the outcome below</Text>
                    <View style={styles.scannerReadyIndicator}>
                        <View style={styles.readyDot} />
                        <Text style={styles.readyText}>Camera Ready</Text>
                    </View>
                </View>

                <View style={styles.cameraFeedCard}>
                    {renderCameraView()}
                    <View style={styles.cameraFeedActions}>
                        <TouchableOpacity
                            style={styles.feedActionButton}
                            onPress={handleCapture}
                            disabled={!permission?.granted}
                            accessibilityLabel={capturedPhoto ? 'Retake photo' : 'Capture photo'}
                            accessibilityRole="button"
                        >
                            <Ionicons name="camera" size={20} color={theme.colors.white} />
                            <Text style={styles.feedActionButtonText}>{capturedPhoto ? 'Retake' : 'Capture'}</Text>
                        </TouchableOpacity>
                        {capturedPhoto && (
                            <View style={{flexDirection: 'row', alignItems: 'center', gap: 6}}>
                                <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
                                <Text style={{ color: theme.colors.white, fontSize: 12 }}>Photo ready</Text>
                            </View>
                        )}
                    </View>
                </View>

                <View style={styles.verifyActions}>
                    <TouchableOpacity
                        style={styles.manualCheckButton}
                        onPress={() => handleLogEntry('manual')}
                        disabled={isReporting}
                        accessibilityLabel="Log manual check"
                        accessibilityRole="button"
                    >
                        <Ionicons name="person-add-outline" size={22} color={theme.colors.white} />
                        <Text style={styles.verifyButtonText}>Log Manual Check</Text>
                    </TouchableOpacity>
                </View>

                <Section title="Alert Actions" styles={styles}>
                    <View style={styles.alertActionsGrid}>
                        <AlertActionButton text="Unauthorized" icon="stop-circle-outline" color={theme.colors.error} styles={styles} onPress={() => handleLogEntry('unauthorized')} disabled={isReporting} theme={theme} />
                        {/* no theme token for this VIP purple accent - intentional one-off, left literal */}
                        <AlertActionButton text="VIP Access" icon="star-outline" color="#8B5CF6" styles={styles} onPress={() => handleLogEntry('vip')} disabled={isReporting} theme={theme} />
                        <AlertActionButton text="ID Mismatch" icon="sad-outline" color={theme.colors.warning} styles={styles} onPress={() => handleLogEntry('mismatch')} disabled={isReporting} theme={theme} />
                        <AlertActionButton text="Emergency" icon="warning-outline" color={theme.colors.error} styles={styles} onPress={() => handleLogEntry('emergency')} disabled={isReporting} theme={theme} />
                    </View>
                </Section>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  container: { backgroundColor: theme.colors.background, padding: 16 },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: { padding: 8, marginRight: 8 },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.white },
  headerSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  scannerStatusCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 24, alignItems: 'center', marginBottom: 16 },
  // no theme token for this pale-green icon tint - intentional fixed accent, left literal
  scannerIconContainer: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#D1FAE5', justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  scannerStatusTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text },
  scannerStatusSubtitle: { color: theme.colors.textSecondary, marginTop: 4, textAlign: 'center' },
  scannerReadyIndicator: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  readyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.success },
  // fixed dark-green text for contrast against the fixed pale-green background above - left literal
  readyText: { color: '#065F46', fontWeight: '600' },
  cameraFeedCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 12, marginBottom: 16 },
  cameraFeed: { height: 200, borderRadius: 8, overflow: 'hidden' },
  cameraFeedPlaceholder: { height: 200, justifyContent: 'center', alignItems: 'center', borderRadius: 8, borderWidth: 2, borderColor: 'rgba(255,255,255,0.2)', borderStyle: 'dashed' },
  cameraFeedText: { color: 'rgba(255,255,255,0.9)', fontWeight: '600', marginTop: 8 },
  cameraFeedSubtitle: { color: 'rgba(255,255,255,0.7)', fontSize: 12 },
  permissionButtonText: { color: theme.colors.info, fontWeight: 'bold', marginTop: 12, fontSize: 16 },
  cameraFeedActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  feedActionButton: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 },
  feedActionButtonText: { color: theme.colors.white, fontWeight: '600' },
  verifyActions: { flexDirection: 'row', gap: 16, marginBottom: 16 },
  autoVerifyButton: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.success, paddingVertical: 14, borderRadius: 12, gap: 8 },
  manualCheckButton: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.warning, paddingVertical: 14, borderRadius: 12, gap: 8 },
  verifyButtonText: { color: theme.colors.white, fontSize: 16, fontWeight: 'bold' },
  section: { marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text, marginBottom: 12 },
  card: { backgroundColor: theme.colors.card, borderRadius: 12 },
  recentItem: { flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  recentAvatar: { width: 48, height: 48, borderRadius: 24, marginRight: 12 },
  recentInfo: { flex: 1 },
  recentName: { fontSize: 16, fontWeight: 'bold' },
  recentDetails: { color: theme.colors.textSecondary, fontSize: 13, marginTop: 2 },
  recentTime: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 4 },
  alertActionsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  alertButton: { width: '48%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 16, borderRadius: 12, gap: 8, marginBottom: 12 },
  alertButtonText: { color: theme.colors.white, fontWeight: 'bold' },
  statsCard: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-around', borderBottomWidth: 1, borderBottomColor: theme.colors.border, paddingBottom: 12 },
  statItem: { alignItems: 'center' },
  statNumber: { fontSize: 24, fontWeight: 'bold', color: theme.colors.text },
  statLabel: { color: theme.colors.textSecondary },
  accuracyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 },
  accuracyLabel: { fontSize: 16, color: theme.colors.text },
  accuracyValue: { fontSize: 20, fontWeight: 'bold', color: theme.colors.success },
  // borderTopColor left as-is (not in the touched-property list); borderColor mapped to success
  progressCircle: { width: 32, height: 32, borderRadius: 16, borderWidth: 4, borderColor: theme.colors.success, borderTopColor: '#DBEAFE' },
});

export default ScannerScreen;
