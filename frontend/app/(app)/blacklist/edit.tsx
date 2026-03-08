import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../src/state/store';
import { User } from '../../../src/types';
import { router } from 'expo-router';
import { useLocalSearchParams } from 'expo-router';
import { useGetBlacklistQuery } from '../../../src/state/features/apiSlice';

const Header = ({ user, onBack }: { user: User | null, onBack: () => void }) => (
    <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Blacklist Entry</Text>
        <View style={styles.headerRight}>
            <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
        </View>
    </View>
);

const BlacklistEditScreen = () => {
    const { id } = useLocalSearchParams<{ id: string }>();
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: blacklistData, isLoading } = useGetBlacklistQuery();

    const person = blacklistData?.find((item: any) => item.id === Number(id));

    const [formData, setFormData] = useState({
        name: '',
        identification: '',
        reason: '',
        contact: '',
        blacklist_type: 'person',
        notes: '',
    });

    useEffect(() => {
        if (person) {
            setFormData({
                name: person.name || '',
                identification: person.identification || '',
                reason: person.reason || '',
                contact: person.contact || '',
                blacklist_type: person.blacklist_type || 'person',
                notes: person.notes || '',
            });
        }
    }, [person]);

    const handleSubmit = () => {
        Alert.alert('Success', 'Blacklist entry updated successfully', [
            { text: 'OK', onPress: () => router.back() }
        ]);
    };

    if (isLoading) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.loadingContainer}>
                    <Text style={styles.loadingText}>Loading...</Text>
                </View>
            </SafeAreaView>
        );
    }

    if (!person) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <Header user={user} onBack={() => router.back()} />
                <View style={styles.errorContainer}>
                    <Ionicons name="alert-circle-outline" size={48} color="#EF4444" />
                    <Text style={styles.errorText}>Entry not found</Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header user={user} onBack={() => router.back()} />
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.formSection}>
                    <Text style={styles.label}>Full Name *</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter full name"
                        value={formData.name}
                        onChangeText={(text) => setFormData({ ...formData, name: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Identification (ID/Passport)</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter ID or passport number"
                        value={formData.identification}
                        onChangeText={(text) => setFormData({ ...formData, identification: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Contact Number</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter contact number"
                        keyboardType="phone-pad"
                        value={formData.contact}
                        onChangeText={(text) => setFormData({ ...formData, contact: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Blacklist Type</Text>
                    <View style={styles.typeSelector}>
                        {['person', 'vehicle', 'company'].map((type) => (
                            <TouchableOpacity
                                key={type}
                                style={[
                                    styles.typeButton,
                                    formData.blacklist_type === type && styles.typeButtonActive
                                ]}
                                onPress={() => setFormData({ ...formData, blacklist_type: type })}
                            >
                                <Text style={[
                                    styles.typeButtonText,
                                    formData.blacklist_type === type && styles.typeButtonTextActive
                                ]}>
                                    {type.charAt(0).toUpperCase() + type.slice(1)}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Reason *</Text>
                    <TextInput
                        style={[styles.input, styles.textArea]}
                        placeholder="Enter reason for blacklisting"
                        multiline
                        numberOfLines={4}
                        value={formData.reason}
                        onChangeText={(text) => setFormData({ ...formData, reason: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Notes</Text>
                    <TextInput
                        style={[styles.input, styles.textArea]}
                        placeholder="Additional notes"
                        multiline
                        numberOfLines={3}
                        value={formData.notes}
                        onChangeText={(text) => setFormData({ ...formData, notes: text })}
                    />
                </View>

                <TouchableOpacity style={styles.submitButton} onPress={handleSubmit}>
                    <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
                    <Text style={styles.submitButtonText}>Save Changes</Text>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#1C1F24' },
    container: { padding: 16, paddingBottom: 40 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1C1F24' },
    loadingText: { color: '#FFFFFF', marginTop: 16, fontSize: 16 },
    errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1C1F24', padding: 20 },
    errorText: { color: '#EF4444', marginTop: 16, fontSize: 16 },
    header: { 
        backgroundColor: '#1C1F24', 
        flexDirection: 'row', 
        alignItems: 'center', 
        paddingHorizontal: 16, 
        paddingVertical: 10 
    },
    backButton: { padding: 4, marginRight: 12 },
    headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
    headerRight: { flexDirection: 'row', alignItems: 'center' },
    headerAvatar: { width: 40, height: 40, borderRadius: 20 },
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
    typeSelector: { flexDirection: 'row', gap: 12 },
    typeButton: { 
        flex: 1, 
        paddingVertical: 12, 
        borderRadius: 12, 
        backgroundColor: '#2D3139',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#3D4149'
    },
    typeButtonActive: { backgroundColor: '#3B82F6', borderColor: '#3B82F6' },
    typeButtonText: { color: '#9CA3AF', fontWeight: '600' },
    typeButtonTextActive: { color: '#FFFFFF' },
    submitButton: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        justifyContent: 'center', 
        backgroundColor: '#3B82F6', 
        padding: 16, 
        borderRadius: 12,
        gap: 8,
        marginTop: 20
    },
    submitButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
});

export default BlacklistEditScreen;
