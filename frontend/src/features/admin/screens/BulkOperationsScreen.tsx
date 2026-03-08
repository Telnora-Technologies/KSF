import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Alert,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { apiUploadUsersCSV } from '../../../api';
import { useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

type AppTheme = ReturnType<typeof useAppTheme>;

type UploadStatus = 'Completed' | 'Processing' | 'Failed';
interface UploadItem {
  title: string;
  subtitle: string;
  status: UploadStatus;
  progress: number;
  records: string;
  errors?: number;
}

const Header = ({ user }: { user: any }) => {
  const theme = useAppTheme();
  const localStyles = useMemo(() => createStyles(theme), [theme]);
  const { data: broadcastsData } = useGetBroadcastsQuery();
  const broadcastCount = Array.isArray(broadcastsData) ? broadcastsData.length : ((broadcastsData as any)?.data?.length ?? 0);
  return (
    <View style={localStyles.header}>
      <TouchableOpacity style={localStyles.backButton} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
      </TouchableOpacity>
      <View>
        <Text style={localStyles.headerTitle}>Bulk Operations</Text>
        <Text style={localStyles.headerSubtitle}>Import & Export Data</Text>
      </View>
      <View style={localStyles.headerRight}>
        <TouchableOpacity onPress={() => router.push('/(app)/notifications')}>
          <Ionicons name="notifications-outline" size={26} color={theme.colors.text} />
          {broadcastCount > 0 && (
            <View style={localStyles.notificationBadge}>
              <Text style={localStyles.notificationText}>{broadcastCount}</Text>
            </View>
          )}
        </TouchableOpacity>
        {user?.avatar && <Image source={{ uri: user.avatar }} style={localStyles.headerAvatar} />}
      </View>
    </View>
  );
};

const TabBar = ({ active, onChange }: { active: string, onChange: (t: string) => void }) => {
  const theme = useAppTheme();
  const localStyles = useMemo(() => createStyles(theme), [theme]);
  const tabs = ['Upload', 'Export', 'History'];
  return (
    <View style={localStyles.tabBar}>
      {tabs.map(tab => (
        <TouchableOpacity
          key={tab}
          style={[localStyles.tab, active === tab && localStyles.tabActive]}
          onPress={() => onChange(tab)}
          activeOpacity={0.8}
        >
          <Text style={[localStyles.tabText, active === tab && localStyles.tabTextActive]}>{tab}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const StatCard = ({ count, label, icon, color }: { count: number | string, label: string, icon: keyof typeof Ionicons.glyphMap, color: string }) => {
  const theme = useAppTheme();
  const localStyles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={localStyles.statCard}>
      <View style={[localStyles.statIconBg, { backgroundColor: `${color}22` }]}>
        <Ionicons name={icon} size={22} color={color} />
      </View>
      <Text style={localStyles.statCount}>{count}</Text>
      <Text style={localStyles.statLabel}>{label}</Text>
    </View>
  );
};

const UploadItemRow = ({ item }: { item: UploadItem }) => {
  const theme = useAppTheme();
  const localStyles = useMemo(() => createStyles(theme), [theme]);
  const statusConfig: Record<UploadStatus, { color: string; bgColor: string; icon: keyof typeof Ionicons.glyphMap }> = {
    Completed: { color: '#16A34A', bgColor: '#ECFDF5', icon: 'checkmark-circle-outline' },
    Processing: { color: '#D97706', bgColor: '#FEF3C7', icon: 'time-outline' },
    Failed: { color: '#DC2626', bgColor: '#FEF2F2', icon: 'alert-circle-outline' },
  };
  const s = statusConfig[item.status] || statusConfig.Processing;
  return (
    <View style={localStyles.uploadRow}>
      <View style={[localStyles.uploadRowIcon, { backgroundColor: s.bgColor }]}>
        <Ionicons name={s.icon} size={22} color={s.color} />
      </View>
      <View style={localStyles.uploadRowBody}>
        <View style={localStyles.uploadRowTop}>
          <Text style={localStyles.uploadRowTitle} numberOfLines={1}>{item.title}</Text>
          <View style={[localStyles.statusPill, { backgroundColor: s.bgColor }]}>
            <Text style={[localStyles.statusPillText, { color: s.color }]}>{item.status}</Text>
          </View>
        </View>
        <Text style={localStyles.uploadRowSub}>{item.subtitle}</Text>
        <View style={localStyles.progressTrack}>
          <View style={[localStyles.progressFill, { width: `${item.progress}%`, backgroundColor: s.color }]} />
        </View>
        <View style={localStyles.uploadRowFooter}>
          <Text style={localStyles.uploadRowRecords}>{item.records}</Text>
          {item.errors && item.errors > 0 && (
            <TouchableOpacity style={localStyles.errorsLink}>
              <Ionicons name="eye-outline" size={14} color="#EF4444" />
              <Text style={localStyles.errorsLinkText}>{item.errors} errors</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
};


const BulkOperationsScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [activeTab, setActiveTab] = useState('Upload');
  const [isUploading, setIsUploading] = useState(false);
  const { token, user } = useSelector((state: RootState) => state.auth);

  const recentUploads: UploadItem[] = [
    { title: 'members_batch_1.xlsx', subtitle: 'Uploaded 2 hours ago', status: 'Completed', progress: 100, records: '245 records' },
    { title: 'uk_members.csv', subtitle: 'Processing — estimated 4 min remaining', status: 'Processing', progress: 62, records: '189 / 312 records' },
    { title: 'members_errors.xlsx', subtitle: 'Failed validation — 2 hours ago', status: 'Failed', progress: 0, records: '312 records', errors: 23 },
  ];

  const handleFilePick = async () => {
    if (!token) {
      Alert.alert('Authentication Required', 'You must be logged in to upload files.');
      return;
    }
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
      });
      if (!result.canceled && result.assets?.[0]) {
        setIsUploading(true);
        try {
          await apiUploadUsersCSV(result.assets[0].uri);
          Alert.alert('Upload Started', `${result.assets[0].name} is now being processed.`);
        } catch (e) {
          Alert.alert('Upload Failed', 'Could not upload the file. Please try again.');
        } finally {
          setIsUploading(false);
        }
      }
    } catch {
      Alert.alert('Error', 'Failed to select file.');
    }
  };

  const renderUploadTab = () => (
    <>
      {/* Hero Upload Card */}
      <TouchableOpacity style={styles.heroCard} onPress={handleFilePick} activeOpacity={0.88}>
        <View style={styles.heroLeft}>
          <Text style={styles.heroTitle}>Upload Members</Text>
          <Text style={styles.heroSubtitle}>Import CSV or XLSX files up to 10 MB</Text>
          <View style={styles.heroBadge}>
            <Text style={styles.heroBadgeText}>+ Add Users in Bulk</Text>
          </View>
        </View>
        <View style={styles.heroIconWrap}>
          <Ionicons name="cloud-upload-outline" size={36} color="#FFFFFF" />
        </View>
      </TouchableOpacity>

      {/* Stats Row */}
      <View style={styles.statsRow}>
        <StatCard count={1247} label="Total Imported" icon="people-outline" color="#10B981" />
        <StatCard count={3} label="Active Jobs" icon="sync-outline" color="#F59E0B" />
        <StatCard count={23} label="Failed Records" icon="alert-circle-outline" color="#EF4444" />
      </View>

      {/* Dropzone */}
      <TouchableOpacity style={styles.dropzone} onPress={handleFilePick} activeOpacity={0.85}>
        <View style={styles.dropzoneIconWrap}>
          <Ionicons name="document-text-outline" size={36} color={theme.colors.textSecondary} />
        </View>
        <Text style={styles.dropzoneHeading}>Drop files here or tap to browse</Text>
        <Text style={styles.dropzoneSub}>Supports CSV · XLSX · up to 10 MB</Text>
        <View style={styles.dropzoneCta}>
          <Ionicons name="folder-open-outline" size={16} color={theme.colors.primary} />
          <Text style={styles.dropzoneCtaText}>{isUploading ? 'Uploading…' : 'Choose File'}</Text>
        </View>
      </TouchableOpacity>

      {/* Template Card */}
      <View style={styles.templateCard}>
        <View style={[styles.templateIconBg, { backgroundColor: '#3B82F620' }]}>
          <Ionicons name="download-outline" size={20} color="#3B82F6" />
        </View>
        <View style={styles.templateInfo}>
          <Text style={styles.templateTitle}>Download Import Template</Text>
          <Text style={styles.templateSub}>Get the correct column format for bulk import</Text>
        </View>
        <TouchableOpacity style={styles.downloadBtn}>
          <Text style={styles.downloadBtnText}>Download</Text>
        </TouchableOpacity>
      </View>

      {/* Format Guide */}
      <View style={styles.guideCard}>
        <View style={styles.guideHeader}>
          <Ionicons name="information-circle-outline" size={18} color={theme.colors.primary} />
          <Text style={styles.guideTitle}>Required Columns</Text>
        </View>
        {['firstname', 'lastname', 'email', 'phone', 'role'].map(col => (
          <View key={col} style={styles.guideRow}>
            <View style={styles.guideDot} />
            <Text style={styles.guideCol}>{col}</Text>
            <Text style={styles.guideRequired}>required</Text>
          </View>
        ))}
        {['unit', 'department', 'badge_number'].map(col => (
          <View key={col} style={styles.guideRow}>
            <View style={[styles.guideDot, { backgroundColor: theme.colors.textSecondary }]} />
            <Text style={styles.guideCol}>{col}</Text>
            <Text style={styles.guideOptional}>optional</Text>
          </View>
        ))}
      </View>

      {/* Recent Uploads */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Uploads</Text>
        <TouchableOpacity><Text style={styles.sectionAction}>View All</Text></TouchableOpacity>
      </View>
      {recentUploads.map((item, i) => <UploadItemRow key={i} item={item} />)}
    </>
  );

  const renderExportTab = () => (
    <View style={styles.comingSoonCard}>
      <View style={styles.comingSoonIconWrap}>
        <Ionicons name="download-outline" size={40} color={theme.colors.primary} />
      </View>
      <Text style={styles.comingSoonTitle}>Export Center</Text>
      <Text style={styles.comingSoonSub}>Generate PDF and CSV reports for operations, personnel, and incidents. Available in next release.</Text>
      <View style={styles.comingSoonBadge}>
        <Text style={styles.comingSoonBadgeText}>Coming Soon</Text>
      </View>
    </View>
  );

  const renderHistoryTab = () => (
    <>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Upload History</Text>
      </View>
      {recentUploads.map((item, i) => <UploadItemRow key={i} item={item} />)}
      {recentUploads.map((item, i) => <UploadItemRow key={`b${i}`} item={{ ...item, subtitle: '3 days ago' }} />)}
    </>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} />
      <TabBar active={activeTab} onChange={setActiveTab} />
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {activeTab === 'Upload' && renderUploadTab()}
        {activeTab === 'Export' && renderExportTab()}
        {activeTab === 'History' && renderHistoryTab()}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  container: { padding: 16, paddingBottom: 40 },
  // Header
  header: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: theme.colors.background,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  backButton: { padding: 8 },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
  headerSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  notificationBadge: {
    position: 'absolute', right: -5, top: -5,
    backgroundColor: '#E74C3C', borderRadius: 10,
    width: 20, height: 20, justifyContent: 'center', alignItems: 'center',
    borderWidth: 2, borderColor: theme.colors.background,
  },
  notificationText: { color: '#FFF', fontSize: 10, fontWeight: 'bold' },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  // Tabs
  tabBar: {
    flexDirection: 'row',
    backgroundColor: theme.colors.background,
    paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  tab: {
    flex: 1, paddingVertical: 14, alignItems: 'center',
    borderBottomWidth: 3, borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: theme.colors.primary },
  tabText: { fontSize: 14, fontWeight: '600', color: theme.colors.textSecondary },
  tabTextActive: { color: theme.colors.primary },
  // Hero Upload Card
  heroCard: {
    backgroundColor: theme.colors.primary,
    borderRadius: 16, padding: 20,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 16,
    shadowColor: theme.colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3, shadowRadius: 12, elevation: 8,
  },
  heroLeft: { flex: 1 },
  heroTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  heroSubtitle: { color: 'rgba(255,255,255,0.8)', fontSize: 13, marginTop: 4 },
  heroBadge: {
    marginTop: 12, alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20,
  },
  heroBadgeText: { color: '#FFF', fontSize: 12, fontWeight: '600' },
  heroIconWrap: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center', alignItems: 'center', marginLeft: 16,
  },
  // Stats
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  statCard: {
    flex: 1,
    backgroundColor: theme.colors.card,
    borderRadius: 12, padding: 14,
    alignItems: 'center', gap: 6,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  statIconBg: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  statCount: { fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
  statLabel: { fontSize: 11, color: theme.colors.textSecondary, textAlign: 'center' },
  // Dropzone
  dropzone: {
    backgroundColor: theme.colors.card,
    borderRadius: 14, paddingVertical: 32, paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: 2, borderColor: theme.colors.border, borderStyle: 'dashed',
    marginBottom: 16, gap: 6,
  },
  dropzoneIconWrap: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: `${theme.colors.textSecondary}18`,
    justifyContent: 'center', alignItems: 'center', marginBottom: 4,
  },
  dropzoneHeading: { fontSize: 16, fontWeight: '600', color: theme.colors.text },
  dropzoneSub: { fontSize: 13, color: theme.colors.textSecondary },
  dropzoneCta: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginTop: 12,
    backgroundColor: `${theme.colors.primary}18`,
    paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10,
  },
  dropzoneCtaText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
  // Template Card
  templateCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: theme.colors.card,
    borderRadius: 12, padding: 14,
    borderWidth: 1, borderColor: theme.colors.border,
    marginBottom: 16,
  },
  templateIconBg: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  templateInfo: { flex: 1 },
  templateTitle: { fontSize: 14, fontWeight: '600', color: theme.colors.text },
  templateSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  downloadBtn: {
    backgroundColor: '#3B82F618',
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8,
  },
  downloadBtnText: { color: '#3B82F6', fontWeight: '700', fontSize: 13 },
  // Format Guide
  guideCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12, padding: 16,
    borderWidth: 1, borderColor: theme.colors.border,
    marginBottom: 20,
  },
  guideHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  guideTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  guideRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  guideDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.primary },
  guideCol: { flex: 1, fontSize: 13, color: theme.colors.text, fontFamily: 'monospace' },
  guideRequired: { fontSize: 11, color: '#10B981', fontWeight: '600', backgroundColor: '#10B98118', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  guideOptional: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600', backgroundColor: `${theme.colors.textSecondary}18`, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  // Section Header
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 17, fontWeight: 'bold', color: theme.colors.text },
  sectionAction: { fontSize: 13, color: theme.colors.primary, fontWeight: '600' },
  // Upload Row
  uploadRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: theme.colors.border,
    gap: 12,
  },
  uploadRowIcon: { width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  uploadRowBody: { flex: 1 },
  uploadRowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  uploadRowTitle: { fontSize: 14, fontWeight: '600', color: theme.colors.text, flex: 1, marginRight: 8 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  statusPillText: { fontSize: 11, fontWeight: '700' },
  uploadRowSub: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 6 },
  progressTrack: { height: 5, backgroundColor: theme.colors.border, borderRadius: 3 },
  progressFill: { height: '100%', borderRadius: 3 },
  uploadRowFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 5 },
  uploadRowRecords: { fontSize: 12, color: theme.colors.textSecondary },
  errorsLink: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  errorsLinkText: { color: '#EF4444', fontSize: 12, fontWeight: '600' },
  // Coming Soon
  comingSoonCard: {
    alignItems: 'center', paddingVertical: 60, paddingHorizontal: 32,
    backgroundColor: theme.colors.card,
    borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border,
    marginTop: 16,
  },
  comingSoonIconWrap: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: `${theme.colors.primary}18`,
    justifyContent: 'center', alignItems: 'center', marginBottom: 20,
  },
  comingSoonTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.text, marginBottom: 10 },
  comingSoonSub: { fontSize: 14, color: theme.colors.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: 20 },
  comingSoonBadge: {
    backgroundColor: `${theme.colors.primary}20`,
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20,
  },
  comingSoonBadgeText: { color: theme.colors.primary, fontWeight: '700', fontSize: 13 },
});

export default BulkOperationsScreen;