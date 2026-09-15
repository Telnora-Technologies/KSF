import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal,
  ActivityIndicator, Alert, Platform, FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { 
  useGetOperationsQuery, 
  useGetUnitsQuery, 
  useGetSubUnitsQuery, 
  useGetZonesQuery 
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// ─── Types ───────────────────────────────────────────────────────────────────
interface UnitItem {
  id: number | string;
  name: string;
  description?: string;
  type: 'unit' | 'subunit';
}

interface ZoneItem {
  id: number | string;
  name: string;
  zone?: string;
}

// ─── Zone Card ────────────────────────────────────────────────────────────────
const ZoneDeployCard = ({
  zone, deployedUnits, onDeploy, theme,
}: {
  zone: ZoneItem;
  deployedUnits: UnitItem[];
  onDeploy: (zone: ZoneItem) => void;
  theme: AppTheme;
}) => {
  const s = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={s.zoneCard}>
      <View style={s.zoneCardTop}>
        <View style={s.zoneIcon}>
          <Ionicons name="map-outline" size={18} color={theme.colors.primary} />
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={s.zoneName}>{zone.name}</Text>
          {zone.zone && <Text style={s.zoneSubLabel}>{zone.zone}</Text>}
        </View>
        <View style={s.zoneUnitCount}>
          <Text style={[s.unitCountNum, { color: theme.colors.primary }]}>{deployedUnits.length}</Text>
          <Text style={s.unitCountLbl}>Units</Text>
        </View>
      </View>

      {deployedUnits.length > 0 && (
        <View style={s.deployedList}>
          {deployedUnits.map(u => (
            <View key={`${u.type}-${u.id}`} style={s.deployedChip}>
              <Ionicons name="shield-outline" size={11} color={theme.colors.primary} />
              <Text style={s.deployedChipText}>{u.name}</Text>
            </View>
          ))}
        </View>
      )}

      <TouchableOpacity style={s.deployBtn} onPress={() => onDeploy(zone)} activeOpacity={0.8}>
        <Ionicons name="add-circle-outline" size={14} color={theme.colors.primary} />
        <Text style={s.deployBtnText}>Deploy Unit to this Zone</Text>
      </TouchableOpacity>
    </View>
  );
};

// ─── Main Screen ─────────────────────────────────────────────────────────────
export default function UnitDeploymentScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { data: operations = [], isLoading: operationsLoading, refetch: refetchOperations } = useGetOperationsQuery();
  const { data: rawUnits = [], isLoading: unitsLoading, refetch: refetchUnits } = useGetUnitsQuery();
  const { data: rawSubUnits = [], isLoading: subUnitsLoading, refetch: refetchSubUnits } = useGetSubUnitsQuery();
  const { data: rawZones = [], isLoading: zonesLoading, refetch: refetchZones } = useGetZonesQuery();

  const loading = operationsLoading || unitsLoading || subUnitsLoading || zonesLoading;

  const [selectedOp, setSelectedOp] = useState<any | null>(null);
  const [selectedZone, setSelectedZone] = useState<ZoneItem | null>(null);
  const [unitModalVisible, setUnitModalVisible] = useState(false);
  const [opModalVisible, setOpModalVisible] = useState(false);

  // Local deployment state (in-session only)
  const [deployments, setDeployments] = useState<Record<string, UnitItem[]>>({});

  const zones: ZoneItem[] = useMemo(() => 
    rawZones.map((z: any) => ({ id: z.id, name: z.name, zone: z.zone })), 
    [rawZones]
  );

  const units: UnitItem[] = useMemo(() => [
    ...rawUnits.map((u: any) => ({ id: u.id, name: u.name, description: u.description, type: 'unit' as const })),
    ...rawSubUnits.map((u: any) => ({ id: u.id, name: u.name, description: u.description, type: 'subunit' as const })),
  ], [rawUnits, rawSubUnits]);

  // Set default operation
  useMemo(() => {
    if (operations.length > 0 && !selectedOp) {
      setSelectedOp(operations[0]);
    }
  }, [operations, selectedOp]);

  const load = () => {
    refetchOperations();
    refetchUnits();
    refetchSubUnits();
    refetchZones();
  };

  const handleDeployUnit = (zone: ZoneItem) => {
    setSelectedZone(zone);
    setUnitModalVisible(true);
  };

  const confirmDeploy = (unit: UnitItem) => {
    if (!selectedZone) return;
    const key = String(selectedZone.id);
    setDeployments(prev => {
      const existing = prev[key] || [];
      if (existing.find(u => u.id === unit.id && u.type === unit.type)) return prev;
      return { ...prev, [key]: [...existing, unit] };
    });
    setUnitModalVisible(false);
    // There is no backend record of zone deployments today — this view is a
    // planning aid only. Say so plainly rather than implying it was saved.
    Alert.alert('Added to Plan', `${unit.name} added to the ${selectedZone.name} plan for this session. This is not saved to the server and will reset when you leave this screen.`);
  };

  const handleRemoveUnit = (zoneId: string | number, unitId: string | number) => {
    const key = String(zoneId);
    setDeployments(prev => ({ ...prev, [key]: (prev[key] || []).filter(u => u.id !== unitId) }));
  };

  const totalDeployed = useMemo(() =>
    Object.values(deployments).reduce((acc, units) => acc + units.length, 0)
  , [deployments]);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.title}>Unit Deployment</Text>
          <Text style={styles.subtitle}>Assign units to operational zones</Text>
        </View>
        <TouchableOpacity onPress={load} style={styles.refreshBtn}>
          <Ionicons name="refresh" size={20} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading deployment data…</Text>
        </View>
      ) : (
        <>
          {/* Operation selector */}
          <TouchableOpacity style={styles.opSelector} onPress={() => setOpModalVisible(true)} activeOpacity={0.8}>
            <View style={styles.opSelectorLeft}>
              <View style={styles.opSelectorIcon}>
                <Ionicons name="layers" size={16} color={theme.colors.primary} />
              </View>
              <View style={{ marginLeft: 10, flex: 1 }}>
                <Text style={styles.opSelectorLabel}>Selected Operation</Text>
                <Text style={styles.opSelectorName} numberOfLines={1}>
                  {selectedOp ? `OP-${selectedOp.id} · ${selectedOp.title}` : 'Select an operation'}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-down" size={18} color={theme.colors.textSecondary} />
          </TouchableOpacity>

          {/* Stats strip */}
          <View style={styles.statsStrip}>
            <View style={styles.statItem}>
              <Text style={[styles.statNum, { color: theme.colors.primary }]}>{zones.length}</Text>
              <Text style={styles.statLbl}>Zones</Text>
            </View>
            <View style={styles.statDiv} />
            <View style={styles.statItem}>
              <Text style={[styles.statNum, { color: '#8B5CF6' }]}>{units.length}</Text>
              <Text style={styles.statLbl}>Units Available</Text>
            </View>
            <View style={styles.statDiv} />
            <View style={styles.statItem}>
              <Text style={[styles.statNum, { color: theme.colors.success }]}>{totalDeployed}</Text>
              <Text style={styles.statLbl}>Deployed</Text>
            </View>
          </View>

          {/* Zone list */}
          {zones.length === 0 ? (
            <View style={styles.emptyZones}>
              <View style={styles.emptyIcon}>
                <Ionicons name="map-outline" size={36} color={theme.colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>No zones configured</Text>
              <Text style={styles.emptySub}>Create operational zones in the geofencing settings first.</Text>
              <TouchableOpacity style={styles.goBtn} onPress={() => router.push('/(app)/geofencing')} activeOpacity={0.8}>
                <Text style={styles.goBtnText}>Go to Geofencing →</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              <Text style={styles.sectionLabel}>Operational Zones · {zones.length} Zones</Text>
              {zones.map(zone => (
                <ZoneDeployCard
                  key={zone.id}
                  zone={zone}
                  deployedUnits={deployments[String(zone.id)] || []}
                  onDeploy={handleDeployUnit}
                  theme={theme}
                />
              ))}
            </ScrollView>
          )}
        </>
      )}

      {/* Unit selection modal */}
      <Modal visible={unitModalVisible} transparent animationType="slide" onRequestClose={() => setUnitModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Unit to Deploy</Text>
              <TouchableOpacity onPress={() => setUnitModalVisible(false)}>
                <Ionicons name="close" size={22} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            {selectedZone && (
              <View style={styles.modalZoneBanner}>
                <Ionicons name="map" size={14} color={theme.colors.primary} />
                <Text style={styles.modalZoneText}>Deploying to: {selectedZone.name}</Text>
              </View>
            )}
            <FlatList
              data={units}
              keyExtractor={item => `${item.type}-${item.id}`}
              renderItem={({ item }) => (
                <TouchableOpacity style={styles.unitRow} onPress={() => confirmDeploy(item)} activeOpacity={0.8}>
                  <View style={[styles.unitTypeIcon, { backgroundColor: item.type === 'unit' ? `${theme.colors.primary}20` : `${theme.colors.success}20` }]}>
                    <Ionicons name={item.type === 'unit' ? 'shield' : 'shield-half'} size={16} color={item.type === 'unit' ? theme.colors.primary : theme.colors.success} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.unitName}>{item.name}</Text>
                    <Text style={styles.unitType}>{item.type === 'unit' ? 'Unit' : 'Sub-Unit'}</Text>
                  </View>
                  <Ionicons name="add-circle-outline" size={20} color={theme.colors.primary} />
                </TouchableOpacity>
              )}
              contentContainerStyle={{ paddingBottom: 20 }}
              ListEmptyComponent={
                <View style={styles.noUnits}>
                  <Text style={styles.noUnitsText}>No units available. Create units in the structure settings.</Text>
                </View>
              }
            />
          </View>
        </View>
      </Modal>

      {/* Operation selector modal */}
      <Modal visible={opModalVisible} transparent animationType="slide" onRequestClose={() => setOpModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Operation</Text>
              <TouchableOpacity onPress={() => setOpModalVisible(false)}>
                <Ionicons name="close" size={22} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={operations}
              keyExtractor={item => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.unitRow, selectedOp?.id === item.id && styles.unitRowSelected]}
                  onPress={() => { setSelectedOp(item); setOpModalVisible(false); }}
                  activeOpacity={0.8}
                >
                  <View style={[styles.unitTypeIcon, { backgroundColor: `${theme.colors.primary}20` }]}>
                    <Ionicons name="layers" size={16} color={theme.colors.primary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.unitName}>{item.title}</Text>
                    <Text style={styles.unitType}>OP-{item.id} · {item.status}</Text>
                  </View>
                  {selectedOp?.id === item.id && <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />}
                </TouchableOpacity>
              )}
              contentContainerStyle={{ paddingBottom: 20 }}
            />
          </View>
        </View>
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
  refreshBtn: { padding: 8, borderRadius: 10, backgroundColor: `${theme.colors.primary}15` },

  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { marginTop: 12, fontSize: 14, color: theme.colors.textSecondary },

  opSelector: {
    flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 12,
    backgroundColor: theme.colors.card, borderRadius: 12, padding: 14,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  opSelectorLeft: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  opSelectorIcon: {
    width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: `${theme.colors.primary}15`,
  },
  opSelectorLabel: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600', textTransform: 'uppercase' },
  opSelectorName: { fontSize: 14, fontWeight: '700', color: theme.colors.text, marginTop: 2 },

  statsStrip: {
    flexDirection: 'row', marginHorizontal: 16, marginBottom: 12,
    backgroundColor: theme.colors.card, borderRadius: 12,
    borderWidth: 1, borderColor: theme.colors.border, overflow: 'hidden',
  },
  statItem: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  statNum: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  statLbl: { fontSize: 10, color: theme.colors.textSecondary, fontWeight: '600', textTransform: 'uppercase', marginTop: 2 },
  statDiv: { width: 1, backgroundColor: theme.colors.border, marginVertical: 10 },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },
  sectionLabel: {
    fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary,
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10,
  },

  zoneCard: {
    backgroundColor: theme.colors.card, borderRadius: 14, padding: 14, marginBottom: 12,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  zoneCardTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  zoneIcon: {
    width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: `${theme.colors.primary}15`,
  },
  zoneName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  zoneSubLabel: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 1 },
  zoneUnitCount: { alignItems: 'center' },
  unitCountNum: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  unitCountLbl: { fontSize: 10, color: theme.colors.textSecondary, fontWeight: '600' },
  deployedList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  deployedChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: `${theme.colors.primary}15`, borderRadius: 8,
    borderWidth: 1, borderColor: `${theme.colors.primary}30`,
  },
  deployedChipText: { fontSize: 12, fontWeight: '600', color: theme.colors.primary },
  deployBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 9, borderRadius: 9,
    backgroundColor: `${theme.colors.primary}10`,
    borderWidth: 1, borderColor: `${theme.colors.primary}30`,
  },
  deployBtnText: { fontSize: 13, fontWeight: '600', color: theme.colors.primary },

  emptyZones: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  emptyIcon: {
    width: 72, height: 72, borderRadius: 20, backgroundColor: `${theme.colors.primary}15`,
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: theme.colors.text, marginBottom: 6 },
  emptySub: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center', lineHeight: 20, marginBottom: 16 },
  goBtn: {
    paddingHorizontal: 20, paddingVertical: 11, borderRadius: 10,
    backgroundColor: `${theme.colors.primary}15`,
    borderWidth: 1, borderColor: `${theme.colors.primary}40`,
  },
  goBtnText: { fontSize: 13, fontWeight: '700', color: theme.colors.primary },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: theme.colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    maxHeight: '75%', paddingBottom: 20,
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 16, borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  modalZoneBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 6, padding: 12, margin: 12,
    backgroundColor: `${theme.colors.primary}10`,
    borderRadius: 10, borderWidth: 1, borderColor: `${theme.colors.primary}25`,
  },
  modalZoneText: { fontSize: 13, fontWeight: '600', color: theme.colors.primary },

  unitRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  unitRowSelected: { backgroundColor: `${theme.colors.primary}08` },
  unitTypeIcon: {
    width: 36, height: 36, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  unitName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  unitType: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
  noUnits: { padding: 32, alignItems: 'center' },
  noUnitsText: { fontSize: 14, color: theme.colors.textSecondary, textAlign: 'center' },
});
