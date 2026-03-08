import React, { useState } from 'react';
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
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '@/src/state/store';
import { User, AddToBlacklistPayload } from '@/src/types';
import { router } from 'expo-router';
import { useGetBroadcastsQuery, useAddToBlacklistMutation } from '@/src/state/features/apiSlice';
import * as ImagePicker from 'expo-image-picker';
import { Video, ResizeMode } from 'expo-av';

const Header = ({ user, title }: { user: User | null, title: string }) => (
    <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={styles.headerRight}>
            <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
        </View>
    </View>
);

const BlacklistAddScreen = () => {
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const [addToBlacklist, { isLoading }] = useAddToBlacklistMutation();

    const [formData, setFormData] = useState<AddToBlacklistPayload>({
        name: '',
        identification: '',
        reason: '',
        contact: '',
        blacklist_type: 'person',
        notes: '',
        incident_images: [],
        incident_video: '',
        incident_date: '',
        incident_location: '',
    });

    const pickIncidentImages = async () => {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert('Permission Required', 'Please grant media library access to add images.');
            return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            allowsMultipleSelection: true,
            quality: 0.7,
            base64: true,
            selectionLimit: 5,
        });

        if (!result.canceled && result.assets) {
            const newImages = result.assets
                .filter(asset => asset.base64)
                .map(asset => `data:image/jpeg;base64,${asset.base64}`);
            setFormData(prev => ({
                ...prev,
                incident_images: [...(prev.incident_images || []), ...newImages].slice(0, 5)
            }));
        }
    };

    const takeIncidentPhoto = async () => {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert('Permission Required', 'Please grant camera access to take photos.');
            return;
        }

        const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.7,
            base64: true,
        });

        if (!result.canceled && result.assets?.[0]?.base64) {
            const newImage = `data:image/jpeg;base64,${result.assets[0].base64}`;
            setFormData(prev => ({
                ...prev,
                incident_images: [...(prev.incident_images || []), newImage].slice(0, 5)
            }));
        }
    };

    const removeIncidentImage = (index: number) => {
        setFormData(prev => ({
            ...prev,
            incident_images: prev.incident_images?.filter((_, i) => i !== index) || []
        }));
    };

    const pickIncidentVideo = async () => {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert('Permission Required', 'Please grant media library access to add videos.');
            return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Videos,
            quality: 0.5,
            videoMaxDuration: 60,
        });

        if (!result.canceled && result.assets?.[0]?.uri) {
            setFormData(prev => ({
                ...prev,
                incident_video: result.assets[0].uri
            }));
        }
    };

    const recordIncidentVideo = async () => {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert('Permission Required', 'Please grant camera access to record videos.');
            return;
        }

        const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Videos,
            quality: 0.5,
            videoMaxDuration: 60,
        });

        if (!result.canceled && result.assets?.[0]?.uri) {
            setFormData(prev => ({
                ...prev,
                incident_video: result.assets[0].uri
            }));
        }
    };

    const removeIncidentVideo = () => {
        setFormData(prev => ({ ...prev, incident_video: '' }));
    };

    const handleSubmit = async () => {
        if (!formData.name.trim()) {
            Alert.alert('Error', 'Name is required');
            return;
        }
        if (!formData.reason.trim()) {
            Alert.alert('Error', 'Reason is required');
            return;
        }

        try {
            // Prepare payload - serialize incident_images array to JSON string for backend
            const payload = {
                ...formData,
                incident_images: formData.incident_images && formData.incident_images.length > 0 
                    ? JSON.stringify(formData.incident_images) 
                    : undefined,
            };
            await addToBlacklist(payload as any).unwrap();
            Alert.alert('Success', 'Person added to blacklist successfully', [
                { text: 'OK', onPress: () => router.back() }
            ]);
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to add to blacklist');
        }
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header user={user} title="Add to Blacklist" />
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
                    <Text style={styles.label}>Blacklist Type *</Text>
                    <View style={styles.typeSelector}>
                        {['person', 'vehicle', 'company'].map((type) => (
                            <TouchableOpacity
                                key={type}
                                style={[
                                    styles.typeButton,
                                    formData.blacklist_type === type && styles.typeButtonActive
                                ]}
                                onPress={() => setFormData({ ...formData, blacklist_type: type as any })}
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
                    <Text style={styles.label}>Incident Date</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter incident date (e.g., 2026-03-03)"
                        value={formData.incident_date}
                        onChangeText={(text) => setFormData({ ...formData, incident_date: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Incident Location</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter incident location"
                        value={formData.incident_location}
                        onChangeText={(text) => setFormData({ ...formData, incident_location: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Incident Images (max 5)</Text>
                    <View style={styles.mediaButtonsRow}>
                        <TouchableOpacity style={styles.mediaButton} onPress={pickIncidentImages}>
                            <Ionicons name="images-outline" size={20} color="#3B82F6" />
                            <Text style={styles.mediaButtonText}>Gallery</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.mediaButton} onPress={takeIncidentPhoto}>
                            <Ionicons name="camera-outline" size={20} color="#3B82F6" />
                            <Text style={styles.mediaButtonText}>Camera</Text>
                        </TouchableOpacity>
                    </View>
                    {formData.incident_images && formData.incident_images.length > 0 && (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.imagePreviewContainer}>
                            {formData.incident_images.map((image, index) => (
                                <View key={index} style={styles.imagePreviewWrapper}>
                                    <Image source={{ uri: image }} style={styles.imagePreview} />
                                    <TouchableOpacity style={styles.removeImageButton} onPress={() => removeIncidentImage(index)}>
                                        <Ionicons name="close-circle" size={24} color="#EF4444" />
                                    </TouchableOpacity>
                                </View>
                            ))}
                        </ScrollView>
                    )}
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Incident Video (max 60s)</Text>
                    <View style={styles.mediaButtonsRow}>
                        <TouchableOpacity style={styles.mediaButton} onPress={pickIncidentVideo}>
                            <Ionicons name="videocam-outline" size={20} color="#3B82F6" />
                            <Text style={styles.mediaButtonText}>Gallery</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.mediaButton} onPress={recordIncidentVideo}>
                            <Ionicons name="recording-outline" size={20} color="#3B82F6" />
                            <Text style={styles.mediaButtonText}>Record</Text>
                        </TouchableOpacity>
                    </View>
                    {formData.incident_video ? (
                        <View style={styles.videoPreviewWrapper}>
                            <Video
                                source={{ uri: formData.incident_video }}
                                style={styles.videoPreview}
                                useNativeControls
                                resizeMode={ResizeMode.CONTAIN}
                            />
                            <TouchableOpacity style={styles.removeVideoButton} onPress={removeIncidentVideo}>
                                <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
                                <Text style={styles.removeVideoText}>Remove Video</Text>
                            </TouchableOpacity>
                        </View>
                    ) : null}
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

                <TouchableOpacity 
                    style={[styles.submitButton, isLoading && styles.submitButtonDisabled]}
                    onPress={handleSubmit}
                    disabled={isLoading}
                >
                    <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
                    <Text style={styles.submitButtonText}>
                        {isLoading ? 'Adding...' : 'Add to Blacklist'}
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
    mediaButtonsRow: {
        flexDirection: 'row',
        gap: 12,
    },
    mediaButton: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#2D3139',
        paddingVertical: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#3D4149',
        gap: 8,
    },
    mediaButtonText: {
        color: '#3B82F6',
        fontSize: 14,
        fontWeight: '600',
    },
    imagePreviewContainer: {
        marginTop: 12,
    },
    imagePreviewWrapper: {
        position: 'relative',
        marginRight: 12,
    },
    imagePreview: {
        width: 100,
        height: 100,
        borderRadius: 12,
    },
    removeImageButton: {
        position: 'absolute',
        top: -8,
        right: -8,
        backgroundColor: '#1C1F24',
        borderRadius: 12,
    },
    videoPreviewWrapper: {
        marginTop: 12,
        borderRadius: 12,
        overflow: 'hidden',
        backgroundColor: '#2D3139',
    },
    videoPreview: {
        width: '100%',
        height: 200,
        backgroundColor: '#000',
    },
    removeVideoButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#EF4444',
        paddingVertical: 12,
        gap: 8,
    },
    removeVideoText: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: '600',
    },
    submitButton: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        justifyContent: 'center', 
        backgroundColor: '#EF4444', 
        padding: 16, 
        borderRadius: 12,
        gap: 8,
        marginTop: 20
    },
    submitButtonDisabled: { backgroundColor: '#6B7280' },
    submitButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
});

export default BlacklistAddScreen;
