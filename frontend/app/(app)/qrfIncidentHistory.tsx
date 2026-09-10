import React from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { ScreenContainer } from '../../src/features/shared/components/ScreenContainer';
import { AppHeader } from '../../src/features/shared/components/AppHeader';
import { useAppTheme } from '../../src/theme/useAppTheme';
import { useGetQRFAssignedIncidentsQuery } from '../../src/state/features/apiSlice';
import { StatusBadge } from '../../src/features/shared/components/StatusBadge';

const QRFIncidentHistoryScreen = () => {
  const theme = useAppTheme();
  const { data: incidents, isLoading } = useGetQRFAssignedIncidentsQuery();
  
  const styles = createStyles(theme);

  const handleIncidentPress = (incidentId: number) => {
    router.push({
      pathname: '/(app)/qrfIncidentDetail',
      params: { id: incidentId.toString() },
    });
  };

  if (isLoading) {
    return (
      <ScreenContainer edges={['top']}>
        <AppHeader title="Incident History" subtitle="QRF Assignments" icon="list" showBackButton />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Incident History" subtitle="QRF Assignments" icon="list" showBackButton />
      <FlatList
        data={incidents || []}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No incident history</Text>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity 
            style={styles.incidentCard}
            onPress={() => handleIncidentPress(item.id)}
            activeOpacity={0.7}
          >
            <View style={styles.cardHeader}>
              <Text style={styles.incidentCode}>#{item.incident_code}</Text>
              <StatusBadge 
                label={item.status} 
                type={item.severity === 'critical' ? 'error' : item.severity === 'moderate' ? 'warning' : 'info'} 
              />
            </View>
            <Text style={styles.incidentType}>{item.type}</Text>
            <Text style={styles.incidentDesc} numberOfLines={2}>{item.description}</Text>
            <Text style={styles.incidentDate}>
              {new Date(item.created_at).toLocaleDateString()}
            </Text>
          </TouchableOpacity>
        )}
      />
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { padding: 16 },
  emptyContainer: { padding: 40, alignItems: 'center' },
  emptyText: { color: theme.colors.textSecondary, fontSize: 16 },
  incidentCard: { 
    backgroundColor: theme.colors.card, 
    padding: 16, 
    borderRadius: 12, 
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  incidentCode: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600' },
  incidentType: { fontSize: 16, fontWeight: '700', color: theme.colors.text, marginBottom: 4 },
  incidentDesc: { fontSize: 14, color: theme.colors.textSecondary, marginBottom: 8 },
  incidentDate: { fontSize: 12, color: theme.colors.textSecondary },
});

export default QRFIncidentHistoryScreen;
