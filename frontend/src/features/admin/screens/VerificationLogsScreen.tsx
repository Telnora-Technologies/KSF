import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Image,
  TextInput, ActivityIndicator, Platform, FlatList, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import {
  useGetUsersQuery,
  useCheckBlacklistQuery,
} from '../../../state/features/apiSlice';
import { User } from '../../../types';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// ─── Types ────────────────────────────────────────────────────────────────────
type ScanResult = 'clear' | 'blacklisted' | null;

interface LogEntry {
  id: string;
  user: User;
  result: ScanResult;
  timestamp: Date;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const initials = (name: string) =>
  name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase();

const roleLabel = (roles: string[]) => {
  if (!roles?.length) return 'Personnel';
  if (roles.includes('gideon')) return 'Gideon';
  if (roles.includes('admin')) return 'Admin';
  if (roles.includes('unit_head')) return 'Unit Head';
  if (roles.includes('team_member')) return 'Team Member';
  return roles[0];
};

const formatTime = (d: Date) =>
  d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

// ─── Log Entry Row ─────────────────────────────────────────────────────────────
const LogRow = ({ entry, theme }: { entry: LogEntry; theme: AppTheme }) => {
  const isClear = entry.result === 'clear';
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center',
      backgroundColor: theme.colors.card, borderRadius: 12, padding: 12, marginBottom: 8,
      borderWidth: 1, borderColor: theme.colors.border,
      borderLeftWidth: 3, borderLeftColor: isClear ? theme.colors.success : theme.colors.error,
    }}>
      <View style={{
        width: 36, height: 36, borderRadius: 18,
        backgroundColor: isClear ? `${theme.colors.success}15` : `${theme.colors.error}15`,
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Ionicons
          name={isClear ? 'checkmark-circle' : 'ban'}
          size={20}
          color={isClear ? theme.colors.success : theme.colors.error}
        />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text }}>{entry.user.name}</Text>
        <Text style={{ fontSize: 12, color: theme.colors.textSecondary, marginTop: 1 }}>
          {roleLabel(entry.user.roles)}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <View style={{
          backgroundColor: isClear ? `${theme.colors.success}15` : `${theme.colors.error}15`,
          borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 4,
        }}>
          <Text style={{ fontSize: 11, fontWeight: '800', color: isClear ? theme.colors.success : theme.colors.error }}>
            {isClear ? 'CLEAR' : 'BLACKLISTED'}
          </Text>
        </View>
        <Text style={{ fontSize: 11, color: theme.colors.textSecondary }}>{formatTime(entry.timestamp)}</Text>
      </View>
    </View>
  );
};

// ─── Main Screen ─────────────────────────────────────────────────────────────
export default function VerificationLogsScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [permission, requestPermission] = useCameraPermissions();
  const { data: usersData, isLoading: loadingUsers } = useGetUsersQuery();

  // UI state
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [showPicker, setShowPicker] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [sessionLog, setSessionLog] = useState<LogEntry[]>([]);

  // Skip query until a user is selected
  const { data: checkResult, isFetching: checkingBlacklist } = useCheckBlacklistQuery(
    { user_id: selectedUser ? parseInt(selectedUser.id, 10) : undefined },
    { skip: !selectedUser || !isScanning },
  );

  useEffect(() => {
    if (!permission) requestPermission();
  }, [permission]);

  // When check resolves, process result
  useEffect(() => {
    if (!isScanning || !selectedUser || checkingBlacklist) return;
    if (checkResult === undefined) return;
    const result: ScanResult = (checkResult as any)?.blacklisted ? 'blacklisted' : 'clear';
    setScanResult(result);
    setIsScanning(false);
    setSessionLog(prev => [{
      id: `${Date.now()}`,
      user: selectedUser,
      result,
      timestamp: new Date(),
    }, ...prev]);
  }, [checkResult, checkingBlacklist, isScanning]);

  const filteredUsers = useMemo(() => {
    const all = usersData || [];
    if (!search.trim()) return all;
    const q = search.toLowerCase();
    return all.filter((u: User) => u.name.toLowerCase().includes(q) || u.role?.toLowerCase().includes(q));
  }, [usersData, search]);

  const handleSelectUser = useCallback((u: User) => {
    setSelectedUser(u);
    setScanResult(null);
    setShowPicker(false);
    setSearch('');
  }, []);

  const handleScan = () => {
    if (!selectedUser) return;
    setScanResult(null);
    setIsScanning(true);
  };

  const handleClear = () => {
    setSelectedUser(null);
    setScanResult(null);
    setIsScanning(false);
  };

  const stats = useMemo(() => ({
    total: sessionLog.length,
    clear: sessionLog.filter(e => e.result === 'clear').length,
    flagged: sessionLog.filter(e => e.result === 'blacklisted').length,
  }), [sessionLog]);

  const cameraGranted = permission?.granted;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.title}>Verification Logs</Text>
          <Text style={styles.subtitle}>Scan & verify personnel status</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

        {/* Camera Feed */}
        <View style={styles.cameraCard}>
          <View style={styles.cameraContainer}>
            {!cameraGranted ? (
              <View style={styles.cameraPlaceholder}>
                <Ionicons name="camera-outline" size={40} color="rgba(255,255,255,0.5)" />
                <Text style={styles.cameraPlaceholderText}>Camera access required</Text>
                <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
                  <Text style={styles.permBtnText}>Grant Permission</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <CameraView style={styles.camera} facing={facing}>
                {/* Face frame overlay */}
                <View style={styles.faceOverlay}>
                  <View style={[styles.corner, styles.cornerTL]} />
                  <View style={[styles.corner, styles.cornerTR]} />
                  <View style={[styles.corner, styles.cornerBL]} />
                  <View style={[styles.corner, styles.cornerBR]} />
                </View>
                {/* Flip camera button */}
                <TouchableOpacity
                  style={styles.flipBtn}
                  onPress={() => setFacing(f => f === 'front' ? 'back' : 'front')}
                >
                  <Ionicons name="camera-reverse-outline" size={26} color="#fff" />
                </TouchableOpacity>
                {/* Scan status badge */}
                {isScanning && (
                  <View style={styles.scanningBadge}>
                    <ActivityIndicator size="small" color="#fff" />
                    <Text style={styles.scanningText}>Verifying...</Text>
                  </View>
                )}
                {scanResult !== null && !isScanning && (
                  <View style={[styles.resultOverlay, { backgroundColor: scanResult === 'clear' ? 'rgba(16,185,129,0.85)' : 'rgba(239,68,68,0.85)' }]}>
                    <Ionicons name={scanResult === 'clear' ? 'checkmark-circle' : 'ban'} size={36} color="#fff" />
                    <Text style={styles.resultOverlayText}>
                      {scanResult === 'clear' ? 'ACCESS CLEAR' : 'BLACKLISTED'}
                    </Text>
                  </View>
                )}
              </CameraView>
            )}
          </View>

          {/* Selected user chip */}
          {selectedUser ? (
            <View style={styles.selectedUserRow}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: `${theme.colors.primary}20`, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.colors.primary }}>{initials(selectedUser.name)}</Text>
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text }}>{selectedUser.name}</Text>
                <Text style={{ fontSize: 12, color: theme.colors.textSecondary }}>{roleLabel(selectedUser.roles)}</Text>
              </View>
              <TouchableOpacity onPress={handleClear} style={{ padding: 4 }}>
                <Ionicons name="close-circle" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.pickUserBtn} onPress={() => setShowPicker(true)} activeOpacity={0.85}>
              <Ionicons name="person-add-outline" size={18} color={theme.colors.primary} />
              <Text style={styles.pickUserBtnText}>Select Personnel to Verify</Text>
            </TouchableOpacity>
          )}

          {/* Scan button */}
          <TouchableOpacity
            style={[styles.scanBtn, (!selectedUser || isScanning) && styles.scanBtnDisabled]}
            onPress={handleScan}
            disabled={!selectedUser || isScanning}
            activeOpacity={0.85}
          >
            {isScanning
              ? <ActivityIndicator size="small" color="#fff" />
              : <Ionicons name="scan-circle-outline" size={22} color="#fff" />
            }
            <Text style={styles.scanBtnText}>{isScanning ? 'Verifying...' : 'Run Verification'}</Text>
          </TouchableOpacity>
        </View>

        {/* Session stats */}
        {sessionLog.length > 0 && (
          <View style={styles.statsRow}>
            <View style={[styles.statPill, { borderColor: theme.colors.border }]}>
              <Text style={[styles.statNum, { color: theme.colors.text }]}>{stats.total}</Text>
              <Text style={[styles.statLbl, { color: theme.colors.textSecondary }]}>Scanned</Text>
            </View>
            <View style={[styles.statPill, { borderColor: `${theme.colors.success}40` }]}>
              <Text style={[styles.statNum, { color: theme.colors.success }]}>{stats.clear}</Text>
              <Text style={[styles.statLbl, { color: theme.colors.success }]}>Clear</Text>
            </View>
            <View style={[styles.statPill, { borderColor: `${theme.colors.error}40` }]}>
              <Text style={[styles.statNum, { color: theme.colors.error }]}>{stats.flagged}</Text>
              <Text style={[styles.statLbl, { color: theme.colors.error }]}>Flagged</Text>
            </View>
          </View>
        )}

        {/* Session log */}
        <View style={styles.logSection}>
          <Text style={styles.sectionTitle}>Session Log</Text>
          {sessionLog.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="scan-outline" size={32} color={theme.colors.textSecondary} />
              <Text style={styles.emptyText}>No verifications yet this session</Text>
              <Text style={[styles.emptyText, { fontSize: 13, marginTop: 3 }]}>Select a person and run verification above</Text>
            </View>
          ) : (
            sessionLog.map(entry => (
              <LogRow key={entry.id} entry={entry} theme={theme} />
            ))
          )}
        </View>

      </ScrollView>

      {/* Person Picker Modal */}
      <Modal visible={showPicker} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowPicker(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
          <View style={styles.pickerHeader}>
            <Text style={styles.pickerTitle}>Select Personnel</Text>
            <TouchableOpacity onPress={() => setShowPicker(false)} style={{ padding: 4 }}>
              <Ionicons name="close" size={24} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          <View style={styles.pickerSearch}>
            <Ionicons name="search" size={15} color={theme.colors.textSecondary} />
            <TextInput
              style={styles.pickerSearchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search by name or role..."
              placeholderTextColor={theme.colors.textSecondary}
              autoFocus
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={16} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
          {loadingUsers ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
            </View>
          ) : (
            <FlatList
              data={filteredUsers}
              keyExtractor={(u: User) => u.id}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
              renderItem={({ item }: { item: User }) => (
                <TouchableOpacity
                  style={{
                    flexDirection: 'row', alignItems: 'center',
                    paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: theme.colors.border,
                  }}
                  onPress={() => handleSelectUser(item)}
                  activeOpacity={0.7}
                >
                  {item.avatar
                    ? <Image source={{ uri: item.avatar }} style={{ width: 40, height: 40, borderRadius: 20 }} />
                    : (
                      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: `${theme.colors.primary}20`, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.primary }}>{initials(item.name)}</Text>
                      </View>
                    )
                  }
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: theme.colors.text }}>{item.name}</Text>
                    <Text style={{ fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 }}>{roleLabel(item.roles)}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              )}
            />
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  backBtn: { padding: 6 },
  title: { fontSize: 22, fontWeight: '800', color: theme.colors.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },

  cameraCard: {
    backgroundColor: theme.colors.card, borderRadius: 16, overflow: 'hidden',
    borderWidth: 1, borderColor: theme.colors.border, marginBottom: 16,
  },
  cameraContainer: { height: 280, backgroundColor: '#000' },
  camera: { flex: 1 },
  cameraPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  flipBtn: {
    position: 'absolute', top: 12, right: 12,
    backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 22,
    width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
  },
  cameraPlaceholderText: { color: 'rgba(255,255,255,0.6)', fontSize: 15, fontWeight: '600' },
  permBtn: { backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
  permBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },

  // Face overlay corners
  faceOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', width: 28, height: 28, borderColor: '#fff', opacity: 0.85 },
  cornerTL: { top: 60, left: '28%', borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 6 },
  cornerTR: { top: 60, right: '28%', borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 6 },
  cornerBL: { bottom: 60, left: '28%', borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 6 },
  cornerBR: { bottom: 60, right: '28%', borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 6 },

  scanningBadge: {
    position: 'absolute', bottom: 16, alignSelf: 'center',
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 20,
    paddingHorizontal: 18, paddingVertical: 9,
  },
  scanningText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  resultOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center', gap: 10,
  },
  resultOverlayText: { color: '#fff', fontSize: 22, fontWeight: '900', letterSpacing: 1.5 },

  selectedUserRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: theme.colors.border,
  },
  pickUserBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14,
    borderTopWidth: 1, borderTopColor: theme.colors.border,
  },
  pickUserBtnText: { fontSize: 14, fontWeight: '600', color: theme.colors.primary },
  scanBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    margin: 12, paddingVertical: 14, borderRadius: 12,
    backgroundColor: theme.colors.primary,
    ...Platform.select({ ios: { shadowColor: theme.colors.primary, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }, android: { elevation: 5 } }),
  },
  scanBtnDisabled: { opacity: 0.5 },
  scanBtnText: { fontSize: 15, fontWeight: '700', color: '#fff' },

  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  statPill: {
    flex: 1, alignItems: 'center', paddingVertical: 12,
    backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1,
  },
  statNum: { fontSize: 22, fontWeight: '800' },
  statLbl: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase', marginTop: 2 },

  logSection: { gap: 10 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.text, marginBottom: 4 },
  emptyCard: {
    alignItems: 'center', paddingVertical: 40, gap: 8,
    backgroundColor: theme.colors.card, borderRadius: 14,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  emptyText: { fontSize: 15, fontWeight: '700', color: theme.colors.textSecondary, textAlign: 'center' },

  // Picker modal
  pickerHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  pickerTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  pickerSearch: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: theme.colors.card, borderRadius: 12,
    marginHorizontal: 16, marginVertical: 12,
    paddingHorizontal: 14, paddingVertical: Platform.OS === 'ios' ? 11 : 8,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  pickerSearchInput: { flex: 1, fontSize: 14, color: theme.colors.text },
});
