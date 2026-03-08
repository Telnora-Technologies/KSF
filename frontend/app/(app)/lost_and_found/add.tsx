import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../src/state/store';
import { router } from 'expo-router';
import { useCreateLostFoundItemMutation } from '../../../src/state/features/apiSlice';

const LostFoundAddScreen = () => {
    const { user } = useSelector((state: RootState) => state.auth);
    const [createItem, { isLoading }] = useCreateLostFoundItemMutation();

    const [formData, setFormData] = useState({
        item_name: '',
        description: '',
        category: 'electronics',
        location_found: '',
        notes: '',
    });

    const handleSubmit = async () => {
        if (!formData.item_name.trim()) {
            Alert.alert('Error', 'Item name is required');
            return;
        }
        if (!formData.description.trim()) {
            Alert.alert('Error', 'Description is required');
            return;
        }
        if (!formData.location_found.trim()) {
            Alert.alert('Error', 'Location found is required');
            return;
        }

        try {
            await createItem({
                item_name: formData.item_name,
                description: formData.description,
                category: formData.category,
                location_found: formData.location_found,
                notes: formData.notes || undefined,
            }).unwrap();
            Alert.alert('Success', 'Item added to lost & found successfully', [
                { text: 'OK', onPress: () => router.back() }
            ]);
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to add item');
        }
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.header}>
                <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
                    <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Add Lost & Found Item</Text>
                <View style={{ width: 40 }} />
            </View>
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.formSection}>
                    <Text style={styles.label}>Item Name *</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="e.g., Blue Backpack, Keys, Phone"
                        value={formData.item_name}
                        onChangeText={(text) => setFormData({ ...formData, item_name: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Category *</Text>
                    <View style={styles.categoryGrid}>
                        {['electronics', 'clothing', 'documents', 'accessories', 'other'].map((cat) => (
                            <TouchableOpacity
                                key={cat}
                                style={[
                                    styles.categoryButton,
                                    formData.category === cat && styles.categoryButtonActive
                                ]}
                                onPress={() => setFormData({ ...formData, category: cat })}
                            >
                                <Ionicons 
                                    name={
                                        cat === 'electronics' ? 'phone-portrait-outline' :
                                        cat === 'clothing' ? 'shirt-outline' :
                                        cat === 'documents' ? 'document-text-outline' :
                                        cat === 'accessories' ? 'watch-outline' : 'help-circle-outline'
                                    } 
                                    size={20} 
                                    color={formData.category === cat ? '#FFFFFF' : '#6B7280'} 
                                />
                                <Text style={[
                                    styles.categoryText,
                                    formData.category === cat && styles.categoryTextActive
                                ]}>
                                    {cat.charAt(0).toUpperCase() + cat.slice(1)}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Description *</Text>
                    <TextInput
                        style={[styles.input, styles.textArea]}
                        placeholder="Detailed description of the item"
                        multiline
                        numberOfLines={4}
                        value={formData.description}
                        onChangeText={(text) => setFormData({ ...formData, description: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Location Found *</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="e.g., Main Entrance, Parking Lot A"
                        value={formData.location_found}
                        onChangeText={(text) => setFormData({ ...formData, location_found: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Notes</Text>
                    <TextInput
                        style={[styles.input, styles.textArea]}
                        placeholder="Any additional notes"
                        multiline
                        numberOfLines={3}
                        value={formData.notes}
                        onChangeText={(text) => setFormData({ ...formData, notes: text })}
                    />
                </View>

                <TouchableOpacity 
                    style={[styles.submitButton, isLoading && styles.submitButtonDisabled]}
                    onPress={handleSubmit}
                    disabled={isLoading}
                >
                    <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
                    <Text style={styles.submitButtonText}>
                        {isLoading ? 'Adding...' : 'Add Item'}
                    </Text>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#1C1F24' },
    container: { padding: 16, paddingBottom: 40 },
    header: { 
        backgroundColor: '#1C1F24', 
        flexDirection: 'row', 
        alignItems: 'center', 
        paddingHorizontal: 16, 
        paddingVertical: 10,
        justifyContent: 'space-between'
    },
    backButton: { padding: 4 },
    headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: '#FFFFFF', textAlign: 'center' },
    formSection: { marginBottom: 20 },
    label: { fontSize: 14, fontWeight: '600', color: '#FFFFFF', marginBottom: 8 },
    input: { 
        backgroundColor: '#2D3139', 
        borderRadius: 12, 
        padding: 16, 
        color: '#FFFFFF',
        fontSize: 16,
        borderWidth: 1,
        borderColor: '#3D4149'
    },
    textArea: { minHeight: 100, textAlignVertical: 'top' },
    categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    categoryButton: { 
        flexDirection: 'row', 
        alignItems: 'center',
        paddingVertical: 10, 
        paddingHorizontal: 14, 
        borderRadius: 12, 
        backgroundColor: '#2D3139',
        gap: 6,
        borderWidth: 1,
        borderColor: '#3D4149'
    },
    categoryButtonActive: { backgroundColor: '#3B82F6', borderColor: '#3B82F6' },
    categoryText: { color: '#6B7280', fontWeight: '600', fontSize: 13 },
    categoryTextActive: { color: '#FFFFFF' },
    submitButton: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        justifyContent: 'center', 
        backgroundColor: '#10B981', 
        padding: 16, 
        borderRadius: 12,
        gap: 8,
        marginTop: 20
    },
    submitButtonDisabled: { backgroundColor: '#6B7280' },
    submitButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
});

export default LostFoundAddScreen;
