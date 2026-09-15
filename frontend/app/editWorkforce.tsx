import React from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';

// Workforce records have no admin-editable fields: identity
// (user/department/location/organization) is fixed at assignment time, and
// the Label is system-derived from the ID slot — it must never diverge from
// it. This screen used to offer "Name"/"Label" inputs that saved nothing
// (the backend silently no-opped), showing a false "updated successfully"
// alert. It's now a read-only detail view; to change who holds an ID, use
// Revoke (Department Members screen) followed by a new assignment.
export default function EditWorkforceScreen() {
  const params = useLocalSearchParams();
  const getParam = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value ?? '';
  };
  const name = getParam('title') || getParam('member') || getParam('name');
  const label = getParam('subtitle');

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#111" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Member Details</Text>
      </View>
      <View style={styles.container}>
        <Text style={styles.label}>Member Name</Text>
        <Text style={styles.value}>{name || '—'}</Text>
        <Text style={styles.label}>ID Label</Text>
        <Text style={styles.value}>{label || '—'}</Text>
        <Text style={styles.noteText}>
          Workforce records aren't directly editable. To move this person off their current ID, revoke it from the
          Department Members screen — a new ID is issued automatically on reassignment.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16 },
  backButton: { marginRight: 12 },
  headerTitle: { fontSize: 20, fontWeight: 'bold' },
  container: { padding: 20 },
  label: { fontSize: 13, fontWeight: '700', color: '#666', marginBottom: 4, marginTop: 16, textTransform: 'uppercase' },
  value: { fontSize: 16, color: '#111' },
  noteText: { marginTop: 28, fontSize: 14, color: '#666', lineHeight: 20 },
});
