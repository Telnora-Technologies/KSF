import React, { useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, Image, TextInput, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useUpdateWorkforceMutation } from '../src/state/features/apiSlice';

export default function EditWorkforceScreen() {
  const params = useLocalSearchParams();
  const getParam = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value ?? '';
  };
  const [name, setName] = useState(getParam('title') || getParam('member'));
  const [label, setLabel] = useState(getParam('subtitle'));
  const [updateWorkforce, { isLoading }] = useUpdateWorkforceMutation();
  const handleUpdate = async () => {
    try {
      const idValue = Number(getParam('id'));
      if (!Number.isFinite(idValue)) {
        Alert.alert('Error', 'Missing workforce ID.');
        return;
      }
      await updateWorkforce({ id: idValue, name, label }).unwrap();
      Alert.alert('Success', 'Member updated successfully.');
      router.back();
    } catch (err) {
      Alert.alert('Error', 'Failed to update member.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#111" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Member</Text>
      </View>
      <View style={styles.container}>
        <Text style={styles.label}>Member Name:</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} />
        <Text style={styles.label}>Label:</Text>
        <TextInput style={styles.input} value={label} onChangeText={setLabel} />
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
  avatar: { width: 60, height: 60, borderRadius: 30, marginBottom: 16 },
  input: { fontSize: 16, color: '#333', marginBottom: 16 },
  saveButton: { backgroundColor: '#000', color: '#fff', padding: 10, borderRadius: 5 },
  saveButtonText: { fontSize: 16, fontWeight: 'bold' },
});
