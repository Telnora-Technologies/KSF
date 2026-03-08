import React, { useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useUpdateDepartmentMutation } from '../src/state/features/apiSlice';

export default function EditDepartmentScreen() {
  const params = useLocalSearchParams();
  const [name, setName] = useState(params.title || params.department || '');
  const [description, setDescription] = useState(params.subtitle || '');
  const [updateDepartment, { isLoading }] = useUpdateDepartmentMutation();
  const handleUpdate = async () => {
    try {
      await updateDepartment({ id: params.id, name, description }).unwrap();
      Alert.alert('Success', 'Department updated successfully.');
      router.back();
    } catch (err) {
      Alert.alert('Error', 'Failed to update department.');
    }
  };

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
        <TextInput style={styles.input} value={description} onChangeText={setDescription} />
        <TouchableOpacity style={styles.saveButton} onPress={handleUpdate}>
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
  saveButton: { backgroundColor: '#4CAF50', padding: 10, borderRadius: 5 },
  saveButtonText: { color: '#fff', fontWeight: 'bold' },
});