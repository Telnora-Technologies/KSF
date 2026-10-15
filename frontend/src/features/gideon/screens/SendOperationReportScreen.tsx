import React, { useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import {
  useGetGideonOperationsQuery,
  useGetOperationReportsQuery,
  useSendOperationReportMutation,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import type { AppTheme } from '../../../theme/theme'
import { TourTarget } from '../../tutor/TourTarget'

// Lets Gideon compile an end-of-operation report: auto-pulled incident stats
// for the selected operation, plus a free-text narrative, sent to Admin (and
// Gideon) as a scoped broadcast and saved onto the operation's event summary.
const SendOperationReportScreen = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])

  const { data: operations = [], isLoading: isLoadingOps } = useGetGideonOperationsQuery()
  const [selectedOpId, setSelectedOpId] = useState<string | null>(null)
  const [narrative, setNarrative] = useState('')

  const { data: incidents = [], isLoading: isLoadingIncidents } = useGetOperationReportsQuery(
    { operationId: Number(selectedOpId) },
    { skip: !selectedOpId }
  )

  const [sendOperationReport, { isLoading: isSending }] = useSendOperationReportMutation()

  const selectedOp = operations.find((o) => o.id === selectedOpId)

  const severityCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const inc of incidents) {
      counts[inc.severity] = (counts[inc.severity] || 0) + 1
    }
    return counts
  }, [incidents])

  const handleSend = async () => {
    if (!selectedOpId) {
      Alert.alert('Select an Operation', 'Choose which operation this report covers.')
      return
    }
    if (!narrative.trim()) {
      Alert.alert('Summary Required', 'Add a short narrative summarizing what happened.')
      return
    }
    try {
      await sendOperationReport({ operationId: Number(selectedOpId), narrative: narrative.trim() }).unwrap()
      Alert.alert('Report Sent', 'Your operation report has been sent to Admin.', [
        { text: 'OK', onPress: () => router.back() },
      ])
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to send operation report.')
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Send Operation Report</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.sectionLabel}>Operation</Text>
        {isLoadingOps ? (
          <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 12 }} />
        ) : operations.length === 0 ? (
          <Text style={styles.emptyText}>No operations assigned to you yet.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.opScroll} keyboardShouldPersistTaps="handled">
            {operations.map((op) => (
              <TouchableOpacity
                key={op.id}
                style={[styles.opChip, selectedOpId === op.id && styles.opChipSelected]}
                onPress={() => setSelectedOpId(op.id)}
                accessibilityLabel={`Operation: ${op.title}${selectedOpId === op.id ? ', selected' : ''}`}
                accessibilityRole="button"
              >
                <Text style={[styles.opChipText, selectedOpId === op.id && styles.opChipTextSelected]} numberOfLines={1}>
                  {op.title}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {selectedOp && (
          <>
            <View style={styles.opCard}>
              <Text style={styles.opCardTitle}>{selectedOp.title}</Text>
              <Text style={styles.opCardMeta}>{selectedOp.location} · {selectedOp.date}</Text>
              <Text style={styles.opCardMeta}>Status: {selectedOp.status}</Text>
            </View>

            <Text style={styles.sectionLabel}>Auto-Pulled Summary</Text>
            {isLoadingIncidents ? (
              <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 12 }} />
            ) : (
              <View style={styles.statsRow}>
                <View style={styles.statCard}>
                  <Text style={styles.statCount}>{incidents.length}</Text>
                  <Text style={styles.statLabel}>Total Incidents</Text>
                </View>
                {Object.entries(severityCounts).map(([severity, count]) => (
                  <View key={severity} style={styles.statCard}>
                    <Text style={styles.statCount}>{count}</Text>
                    <Text style={styles.statLabel}>{severity}</Text>
                  </View>
                ))}
              </View>
            )}

            <Text style={styles.sectionLabel}>Your Summary</Text>
            <TextInput
              style={styles.narrativeInput}
              placeholder="Summarize what happened during this operation — key events, outcomes, concerns..."
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              value={narrative}
              onChangeText={setNarrative}
            />

            <TourTarget id="gideon.report_send">
            <TouchableOpacity
              style={[styles.sendButton, isSending && styles.sendButtonDisabled]}
              onPress={handleSend}
              disabled={isSending}
              accessibilityLabel={isSending ? 'Sending operation report' : 'Send report to Admin'}
              accessibilityRole="button"
            >
              {isSending ? (
                <ActivityIndicator color={theme.colors.white} />
              ) : (
                <>
                  <Ionicons name="send" size={20} color={theme.colors.white} />
                  <Text style={styles.sendButtonText}>Send Report to Admin</Text>
                </>
              )}
            </TouchableOpacity>
            </TourTarget>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    backButton: { marginRight: 12, padding: 4 },
    headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
    content: { padding: 16, paddingBottom: 60 },
    sectionLabel: { fontSize: 14, fontWeight: '700', color: theme.colors.text, marginBottom: 8, marginTop: 16 },
    emptyText: { color: theme.colors.textSecondary, fontStyle: 'italic' },
    opScroll: { marginBottom: 4 },
    opChip: {
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: 20,
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      marginRight: 8,
      maxWidth: 180,
    },
    opChipSelected: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
    opChipText: { color: theme.colors.textSecondary, fontWeight: '600', fontSize: 13 },
    opChipTextSelected: { color: theme.colors.white },
    opCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      padding: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      marginTop: 12,
    },
    opCardTitle: { fontSize: 16, fontWeight: 'bold', color: theme.colors.text, marginBottom: 4 },
    opCardMeta: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
    statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    statCard: {
      flexGrow: 1,
      minWidth: 90,
      alignItems: 'center',
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      paddingVertical: 14,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    statCount: { fontSize: 22, fontWeight: 'bold', color: theme.colors.text },
    statLabel: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
    narrativeInput: {
      backgroundColor: theme.colors.card,
      minHeight: 140,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      textAlignVertical: 'top',
      fontSize: 15,
      color: theme.colors.text,
    },
    sendButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: theme.colors.primary,
      paddingVertical: 16,
      borderRadius: 12,
      marginTop: 20,
    },
    sendButtonDisabled: { opacity: 0.6 },
    sendButtonText: { color: theme.colors.white, fontSize: 16, fontWeight: 'bold' },
  })

export default SendOperationReportScreen
