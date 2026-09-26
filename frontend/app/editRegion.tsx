import React, { useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, TextInput, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useUpdateRegionMutation } from '../src/state/features/apiSlice';
import { useRequireAuth } from '../src/state/hooks/useRequireAuth';

export default function EditRegionScreen() {
  // This screen lives at the app's root, outside the (app) layout that
  // normally guards every screen - see useRequireAuth for why.
  const authReady = useRequireAuth();
  const params = useLocalSearchParams();
  const nameParam = typeof params.title === 'string' ? params.title : Array.isArray(params.title) ? params.title[0] : typeof params.region === 'string' ? params.region : Array.isArray(params.region) ? params.region[0] : '';
  const [name, setName] = useState(nameParam);
  const expressionParam = typeof params.subtitle === 'string' ? params.subtitle : Array.isArray(params.subtitle) ? params.subtitle[0] : '';
  const [expression, setExpression] = useState(expressionParam);
  const [updateRegion, { isLoading }] = useUpdateRegionMutation();

  const idParam = typeof params.id === 'string' ? parseInt(params.id) : Array.isArray(params.id) ? parseInt(params.id[0]) : undefined;
  const issuedCountParam = typeof params.issuedCount === 'string' ? params.issuedCount : Array.isArray(params.issuedCount) ? params.issuedCount[0] : '';
  // Once badges have been issued under this location's Expression, it's
  // locked (see UpdateLocation on the backend) — Name stays freely editable.
  const issuedCount = Number(issuedCountParam) || 0;
  const codeLocked = issuedCount > 0;

  const handleUpdate = async () => {
    if (typeof idParam !== 'number' || Number.isNaN(idParam)) {
      Alert.alert('Error', 'Missing location ID.');
      return;
    }
    if (!name.trim() || (!codeLocked && !expression.trim())) {
      Alert.alert('Error', 'Name and identifier are required.');
      return;
    }
    try {
      await updateRegion({ id: idParam, name: name.trim(), ...(codeLocked ? {} : { expression: expression.trim() }) }).unwrap();
      Alert.alert('Success', 'Location updated successfully.');
      router.back();
    } catch (err: any) {
      Alert.alert('Error', err?.data?.message || 'Failed to update location.');
    }
  };

  if (!authReady) {
    return (
      <SafeAreaView style={[styles.safeArea, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#111" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Location</Text>
      </View>
      <View style={styles.container}>
        <Text style={styles.label}>Location Name:</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} />
        <Text style={styles.label}>Identifier / Expression:</Text>
        {codeLocked ? (
          <>
            <Text style={[styles.input, styles.readOnlyValue]}>{expression}</Text>
            <Text style={styles.noteText}>
              {issuedCount} badge{issuedCount === 1 ? '' : 's'} already use this code, so it cannot be changed.
            </Text>
          </>
        ) : (
          <TextInput style={styles.input} value={expression} onChangeText={setExpression} />
        )}
        <TouchableOpacity style={styles.saveButton} onPress={handleUpdate} disabled={isLoading}>
          <Text style={styles.saveButtonText}>{isLoading ? 'Saving...' : 'Save'}</Text>
        </TouchableOpacity>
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
  label: { fontSize: 16, fontWeight: '600', marginBottom: 8 },
  value: { fontSize: 16, color: '#333', marginBottom: 16 },
  input: { fontSize: 16, padding: 8, borderWidth: 1, borderColor: '#ccc' },
  readOnlyValue: { backgroundColor: '#F3F4F6', color: '#666' },
  noteText: { fontSize: 13, color: '#888', marginTop: 6 },
  saveButton: { backgroundColor: '#4CAF50', padding: 10, borderRadius: 5, marginTop: 16 },
  saveButtonText: { color: '#fff' },
});
