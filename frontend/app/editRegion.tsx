import React, { useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, TextInput } from 'react-native';
import { Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useUpdateUnitMutation } from '../src/state/features/apiSlice';

export default function EditRegionScreen() {
  // DEBUG: Log params to help debug navigation/black screen issues
  console.log('EditRegionScreen params:', JSON.stringify(useLocalSearchParams()));
  const params = useLocalSearchParams();
  // Type-safe extraction for name
  const nameParam = typeof params.title === 'string' ? params.title : Array.isArray(params.title) ? params.title[0] : typeof params.region === 'string' ? params.region : Array.isArray(params.region) ? params.region[0] : '';
  const [name, setName] = useState(nameParam);
  // Type-safe extraction for description
  const descParam = typeof params.subtitle === 'string' ? params.subtitle : Array.isArray(params.subtitle) ? params.subtitle[0] : '';
  const [description, setDescription] = useState(descParam);
  const [updateUnit, { isLoading }] = useUpdateUnitMutation();

  // Type-safe extraction for id
  const idParam = typeof params.id === 'string' ? parseInt(params.id) : Array.isArray(params.id) ? parseInt(params.id[0]) : undefined;

  const handleUpdate = async () => {
    try {
      if (typeof name !== 'string' || typeof description !== 'string' || typeof idParam !== 'number') {
        Alert.alert('Error', 'Invalid region data.');
        return;
      }
      await updateUnit({ id: idParam, name, description }).unwrap();
      Alert.alert('Success', 'Region updated successfully.');
      router.back();
    } catch (err) {
      Alert.alert('Error', 'Failed to update region.');
    }
  };

  // DEBUG: Show which state is being rendered
  if (typeof name !== 'string' || typeof description !== 'string' || typeof idParam !== 'number') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Text style={{ color: 'red', margin: 20 }}>DEBUG: Invalid region data. name: {String(name)}, description: {String(description)}, id: {String(idParam)}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#111" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Region</Text>
      </View>
      <View style={styles.container}>
        <Text style={styles.label}>Region Name:</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} />
        <Text style={styles.label}>Description:</Text>
        <TextInput style={styles.input} value={description} onChangeText={setDescription} />
        <TouchableOpacity style={styles.saveButton} onPress={handleUpdate} disabled={isLoading}>
          <Text style={styles.saveButtonText}>{isLoading ? 'Saving...' : 'Save'}</Text>
        </TouchableOpacity>
        {/* DEBUG: Show current values */}
        <Text style={{ marginTop: 20, color: 'gray' }}>DEBUG: name: {String(name)}, description: {String(description)}, id: {String(idParam)}</Text>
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
  saveButton: { backgroundColor: '#4CAF50', padding: 10, borderRadius: 5 },
  saveButtonText: { color: '#fff' },
});