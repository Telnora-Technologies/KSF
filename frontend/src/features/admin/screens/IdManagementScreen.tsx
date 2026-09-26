import React, { useMemo, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    SafeAreaView,
    TouchableOpacity,
    ScrollView,
    ActivityIndicator,
    Alert,
    Modal,
    TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import {
    useGetOrganizationsQuery,
    useGetIdSlotsQuery,
    useGetIdSlotHistoryQuery,
    useRevokeWorkforceIdMutation,
} from '../../../state/features/apiSlice';
import type { WorkforceIdSlot } from '../../../types';

type Styles = ReturnType<typeof createStyles>;

// Fixed-contrast badge colors (dark text on a light chip), same established
// pattern as the shared StatusBadge component - deliberately identical in
// light and dark mode rather than theme-driven, so left as literals.
const STATUS_COLORS: Record<string, { color: string; bg: string }> = {
    ACTIVE: { color: '#065F46', bg: '#D1FAE5' },
    AVAILABLE: { color: '#1E40AF', bg: '#DBEAFE' },
    REVOKED: { color: '#991B1B', bg: '#FEE2E2' },
};

const Header = ({ styles, iconColor }: { styles: Styles; iconColor: string }) => (
    <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
            <Ionicons name="arrow-back" size={24} color={iconColor} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>ID Management</Text>
        <View style={{ width: 32 }} />
    </View>
);

const SlotRow = ({ slot, styles, onRevoke, onHistory }: { slot: WorkforceIdSlot; styles: Styles; onRevoke: () => void; onHistory: () => void }) => {
    const badge = STATUS_COLORS[slot.status] || STATUS_COLORS.AVAILABLE;
    return (
        <View style={styles.slotRow}>
            <View style={styles.slotInfo}>
                <Text style={styles.slotLabel}>{slot.label}</Text>
                <Text style={styles.slotSub}>
                    {slot.status === 'ACTIVE' && slot.current_holder_id ? `Held by ${slot.holder_name || `workforce #${slot.current_holder_id}`}` : null}
                    {slot.status === 'REVOKED' && slot.available_at ? `Eligible for reuse ${new Date(slot.available_at).toLocaleString()}` : null}
                    {slot.status === 'AVAILABLE' ? 'Ready to assign' : null}
                </Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                <Text style={[styles.statusBadgeText, { color: badge.color }]}>{slot.status}</Text>
            </View>
            <TouchableOpacity
              style={styles.iconButton}
              onPress={onHistory}
              accessibilityLabel={`View history for ${slot.label}`}
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
                <Ionicons name="time-outline" size={20} color={STATUS_COLORS.AVAILABLE.color} />
            </TouchableOpacity>
            {slot.status === 'ACTIVE' && (
                <TouchableOpacity
                  style={styles.iconButton}
                  onPress={onRevoke}
                  accessibilityLabel={`Revoke ${slot.label}`}
                  accessibilityRole="button"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                    {/* Matches the STATUS_COLORS.REVOKED red above - SlotRow has
                        no theme in scope (only `styles` is threaded through),
                        and this is part of the same fixed-contrast badge family. */}
                    <Ionicons name="close-circle-outline" size={20} color="#B91C1C" />
                </TouchableOpacity>
            )}
        </View>
    );
};

const IdManagementScreen = () => {
    const theme = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    const { data: organizations = [], isLoading: loadingOrgs } = useGetOrganizationsQuery();
    const [organizationId, setOrganizationId] = useState<number | null>(null);
    const activeOrgId = organizationId ?? organizations[0]?.id ?? null;

    const { data: slots = [], isLoading: loadingSlots, error: slotsError } = useGetIdSlotsQuery(activeOrgId as number, { skip: !activeOrgId });
    const [revokeWorkforceId] = useRevokeWorkforceIdMutation();

    const [historySlotId, setHistorySlotId] = useState<number | null>(null);
    const { data: history = [] } = useGetIdSlotHistoryQuery(historySlotId as number, { skip: !historySlotId });

    const [revokeTarget, setRevokeTarget] = useState<WorkforceIdSlot | null>(null);
    const [reason, setReason] = useState('');

    const handleRevoke = async () => {
        if (!revokeTarget?.current_holder_id || !reason.trim()) {
            Alert.alert('Reason required', 'Please enter a reason for revoking this ID.');
            return;
        }
        try {
            await revokeWorkforceId({ id: revokeTarget.current_holder_id, reason: reason.trim() }).unwrap();
            setRevokeTarget(null);
            setReason('');
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to revoke ID.');
        }
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header styles={styles} iconColor={theme.colors.text} />
            <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
                <View style={styles.orgTabBar}>
                    {loadingOrgs ? <ActivityIndicator color={theme.colors.primary} /> : organizations.map(org => (
                        <TouchableOpacity
                            key={org.id}
                            style={[styles.orgTab, activeOrgId === org.id && { backgroundColor: theme.colors.primary }]}
                            onPress={() => setOrganizationId(org.id)}
                            accessibilityLabel={org.name || org.code}
                            accessibilityRole="button"
                        >
                            <Text style={[styles.orgTabText, activeOrgId === org.id && { color: theme.colors.white }]}>{org.code}</Text>
                        </TouchableOpacity>
                    ))}
                </View>

                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>ID Slots — {organizations.find(o => o.id === activeOrgId)?.name || 'No organization selected'}</Text>
                    </View>
                    <Text style={styles.helperText}>
                        Each ID&apos;s status moves through AVAILABLE → ACTIVE → REVOKED → AVAILABLE. Revoked IDs
                        automatically become reassignable 72 hours after revocation — the lowest eligible ID is
                        always reused before a new one is created.
                    </Text>
                    {loadingSlots ? <ActivityIndicator style={{ marginTop: 20 }} color={theme.colors.primary} /> : (
                        slotsError ? (
                            <Text style={styles.emptyText}>Failed to load IDs. Please try again shortly.</Text>
                        ) : slots.length === 0 ? (
                            <Text style={styles.emptyText}>No IDs have been assigned in this organization yet.</Text>
                        ) : slots.map(slot => (
                            <SlotRow
                                key={slot.id}
                                slot={slot}
                                styles={styles}
                                onHistory={() => setHistorySlotId(slot.id)}
                                onRevoke={() => setRevokeTarget(slot)}
                            />
                        ))
                    )}
                </View>
            </ScrollView>

            <Modal visible={!!revokeTarget} transparent animationType="fade" onRequestClose={() => setRevokeTarget(null)}>
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <Text style={styles.modalTitle}>Revoke {revokeTarget?.label}</Text>
                        <Text style={styles.helperText}>This starts a 72-hour cooling-off period before the ID can be reassigned.</Text>
                        <TextInput
                            style={styles.modalInput}
                            placeholder="Reason for revocation"
                            placeholderTextColor={theme.colors.textSecondary}
                            value={reason}
                            onChangeText={setReason}
                            multiline
                        />
                        <View style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
                            <TouchableOpacity
                              style={styles.modalCancelBtn}
                              onPress={() => { setRevokeTarget(null); setReason(''); }}
                              accessibilityLabel="Cancel"
                              accessibilityRole="button"
                            >
                                <Text style={{ color: theme.colors.text, fontWeight: '700' }}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.modalRevokeBtn}
                              onPress={handleRevoke}
                              accessibilityLabel={`Revoke ${revokeTarget?.label}`}
                              accessibilityRole="button"
                            >
                                <Text style={{ color: theme.colors.white, fontWeight: '700' }}>Revoke</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            <Modal visible={!!historySlotId} transparent animationType="fade" onRequestClose={() => setHistorySlotId(null)}>
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <Text style={styles.modalTitle}>ID History</Text>
                        <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
                            {history.length === 0 ? <Text style={styles.helperText}>No assignments yet.</Text> : history.map(h => (
                                <View key={h.id} style={styles.historyRow}>
                                    <Text style={styles.historyMain}>{h.person_name || `Person #${h.workforce_id}`}</Text>
                                    <Text style={styles.historySub}>Assigned {new Date(h.assigned_at).toLocaleString()}</Text>
                                    {h.revoked_at ? (
                                        <Text style={styles.historySub}>Revoked {new Date(h.revoked_at).toLocaleString()} — {h.revocation_reason}</Text>
                                    ) : (
                                        // Same fixed ACTIVE green as STATUS_COLORS above, kept
                                        // literal for consistency with that established badge family.
                                        <Text style={[styles.historySub, { color: '#065F46', fontWeight: '700' }]}>Current holder</Text>
                                    )}
                                </View>
                            ))}
                        </ScrollView>
                        <TouchableOpacity
                          style={styles.modalCancelBtn}
                          onPress={() => setHistorySlotId(null)}
                          accessibilityLabel="Close"
                          accessibilityRole="button"
                        >
                            <Text style={{ color: theme.colors.text, fontWeight: '700' }}>Close</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
};

// --- Styles ---
const createStyles = (theme: AppTheme) => StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    container: { backgroundColor: theme.colors.background, paddingBottom: 30 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10, backgroundColor: theme.colors.background },
    backButton: { padding: 4 },
    headerTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
    orgTabBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 8, flexWrap: 'wrap' },
    orgTab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.card },
    orgTabText: { fontWeight: '700', color: theme.colors.text },
    section: { marginHorizontal: 16, marginTop: 24 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    sectionTitle: { fontSize: 16, fontWeight: 'bold', color: theme.colors.text, flexShrink: 1 },
    helperText: { color: theme.colors.textSecondary, fontSize: 12, marginBottom: 12, lineHeight: 18 },
    emptyText: { color: theme.colors.textSecondary, textAlign: 'center', marginTop: 20 },
    slotRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 12, marginBottom: 8, gap: 8 },
    slotInfo: { flex: 1 },
    slotLabel: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
    slotSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
    statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
    statusBadgeText: { fontSize: 11, fontWeight: '800' },
    iconButton: { padding: 6 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
    modalCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20 },
    modalTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text, marginBottom: 8 },
    modalInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, padding: 12, minHeight: 60, color: theme.colors.text, textAlignVertical: 'top', marginTop: 8 },
    modalCancelBtn: { flex: 1, padding: 14, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border },
    modalRevokeBtn: { flex: 1, padding: 14, borderRadius: 10, alignItems: 'center', backgroundColor: theme.colors.error },
    historyRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
    historyMain: { fontWeight: '700', color: theme.colors.text },
    historySub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
});

export default IdManagementScreen;
