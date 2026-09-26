import React, { useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, TextInput, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useUpdateWorkforceMutation } from '../src/state/features/apiSlice';
import { personProblem, personPayload } from '../src/utils/workforcePerson';
import { useRequireAuth } from '../src/state/hooks/useRequireAuth';

// Edit an outside person's details on the workforce: name, age and phone number.
// The ID label, department and branch are fixed when the ID is issued; to move
// someone, revoke the ID (Department Members screen) and add them again.
export default function EditWorkforceScreen() {
  // This screen lives at the app's root, outside the (app) layout that
  // normally guards every screen - see useRequireAuth for why.
  const authReady = useRequireAuth();
  const params = useLocalSearchParams();
  const getParam = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value ?? '';
  };
  const id = parseInt(getParam('id'), 10);
  const label = getParam('label');

  const [name, setName] = useState(getParam('name'));
  const [age, setAge] = useState(getParam('age'));
  const [phone, setPhone] = useState(getParam('phone'));
  const [updateWorkforce, { isLoading }] = useUpdateWorkforceMutation();

  const handleSave = async () => {
    const problem = personProblem({ name, age, phone });
    if (problem) return Alert.alert('Check the details', problem);
    if (Number.isNaN(id)) return Alert.alert('Error', 'This person could not be found.');
    try {
      await updateWorkforce({ id, ...personPayload({ name, age, phone }) }).unwrap();
      Alert.alert('Saved', 'The details were updated.');
      router.back();
    } catch (error: any) {
      Alert.alert('Could not save', error?.data?.message || 'Please try again.');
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
        <Text style={styles.headerTitle}>Edit Person</Text>
      </View>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>ID</Text>
        <Text style={styles.value}>{label || '—'}</Text>

        <Text style={styles.label}>Full name</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} autoCapitalize="words" placeholder="Full name" placeholderTextColor="#9CA3AF" />

        <Text style={styles.label}>Age</Text>
        <TextInput style={styles.input} value={age} onChangeText={setAge} keyboardType="number-pad" maxLength={3} placeholder="Age" placeholderTextColor="#9CA3AF" />

        <Text style={styles.label}>Phone number</Text>
        <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Phone number" placeholderTextColor="#9CA3AF" />

        <TouchableOpacity style={[styles.saveButton, isLoading && { opacity: 0.6 }]} onPress={handleSave} disabled={isLoading}>
          {isLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>SAVE CHANGES</Text>}
        </TouchableOpacity>

        <Text style={styles.noteText}>
          The ID, department and branch cannot be changed here. To move this person, revoke their ID from the
          Department Members screen and add them again.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16 },
  backButton: { marginRight: 12 },
  headerTitle: { fontSize: 20, fontWeight: 'bold' },
  container: { padding: 20 },
  label: { fontSize: 13, fontWeight: '700', color: '#666', marginBottom: 6, marginTop: 16, textTransform: 'uppercase' },
  value: { fontSize: 16, color: '#111', fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: '#111' },
  saveButton: { marginTop: 28, backgroundColor: '#4A5CFF', padding: 16, borderRadius: 14, alignItems: 'center' },
  saveText: { color: '#fff', fontWeight: '900', letterSpacing: 1 },
  noteText: { marginTop: 24, fontSize: 14, color: '#666', lineHeight: 20 },
});
