import React, { useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, TextInput, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useUpdateRegionMutation } from '../src/state/features/apiSlice';

export default function EditRegionScreen() {
  const params = useLocalSearchParams();
  const nameParam = typeof params.title === 'string' ? params.title : Array.isArray(params.title) ? params.title[0] : typeof params.region === 'string' ? params.region : Array.isArray(params.region) ? params.region[0] : '';
  const [name, setName] = useState(nameParam);
  const expressionParam = typeof params.subtitle === 'string' ? params.subtitle : Array.isArray(params.subtitle) ? params.subtitle[0] : '';
  const [expression, setExpression] = useState(expressionParam);
  const [updateRegion, { isLoading }] = useUpdateRegionMutation();

  const idParam = typeof params.id === 'string' ? parseInt(params.id) : Array.isArray(params.id) ? parseInt(params.id[0]) : undefined;

  const handleUpdate = async () => {
    if (typeof idParam !== 'number' || Number.isNaN(idParam)) {
      Alert.alert('Error', 'Missing location ID.');
      return;
    }
    if (!name.trim() || !expression.trim()) {
      Alert.alert('Error', 'Name and identifier are required.');
      return;
    }
    try {
      await updateRegion({ id: idParam, name: name.trim(), expression: expression.trim() }).unwrap();
      Alert.alert('Success', 'Location updated successfully.');
      router.back();
    } catch (err: any) {
      Alert.alert('Error', err?.data?.message || 'Failed to update location.');
    }
  };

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
        <TextInput style={styles.input} value={expression} onChangeText={setExpression} />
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
  saveButton: { backgroundColor: '#4CAF50', padding: 10, borderRadius: 5 },
  saveButtonText: { color: '#fff' },
});
