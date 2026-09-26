import React, { useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, TextInput, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useUpdateDepartmentMutation } from '../src/state/features/apiSlice';
import { useRequireAuth } from '../src/state/hooks/useRequireAuth';

export default function EditDepartmentScreen() {
  // This screen lives at the app's root, outside the (app) layout that
  // normally guards every screen - see useRequireAuth for why.
  const authReady = useRequireAuth();
  const params = useLocalSearchParams();
  const getParam = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value ?? '';
  };
  const [name, setName] = useState(getParam('title') || getParam('department'));
  const [description, setDescription] = useState(getParam('subtitle'));
  // Once badges have been issued under this department's Expression, it's
  // locked (see UpdateDepartment on the backend) — Name stays freely editable.
  const issuedCount = Number(getParam('issuedCount')) || 0;
  const codeLocked = issuedCount > 0;
  const [updateDepartment, { isLoading }] = useUpdateDepartmentMutation();
  const handleUpdate = async () => {
    try {
      const idValue = Number(getParam('id'));
      if (!Number.isFinite(idValue)) {
        Alert.alert('Error', 'Missing department ID.');
        return;
      }
      await updateDepartment({ id: idValue, name, ...(codeLocked ? {} : { expression: description }) }).unwrap();
      Alert.alert('Success', 'Department updated successfully.');
      router.back();
    } catch (err: any) {
      Alert.alert('Error', err?.data?.message || 'Failed to update department.');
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
        <Text style={styles.headerTitle}>Edit Department</Text>
      </View>
      <View style={styles.container}>
        <Text style={styles.label}>Department Name:</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} />
        <Text style={styles.label}>Description:</Text>
        {codeLocked ? (
          <>
            <Text style={[styles.input, styles.readOnlyValue]}>{description}</Text>
            <Text style={styles.noteText}>
              {issuedCount} badge{issuedCount === 1 ? '' : 's'} already use this code, so it cannot be changed.
            </Text>
          </>
        ) : (
          <TextInput style={styles.input} value={description} onChangeText={setDescription} />
        )}
        <TouchableOpacity style={styles.saveButton} onPress={handleUpdate} disabled={isLoading}>
          <Text style={styles.saveButtonText}>Save</Text>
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
  input: { fontSize: 16, color: '#333', padding: 10, borderWidth: 1, borderColor: '#ccc' },
  readOnlyValue: { backgroundColor: '#F3F4F6', color: '#666' },
  noteText: { fontSize: 13, color: '#888', marginTop: 6 },
  saveButton: { backgroundColor: '#4CAF50', padding: 10, borderRadius: 5, marginTop: 16 },
  saveButtonText: { color: '#fff', fontWeight: 'bold' },
});
