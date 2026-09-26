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
import { useAddToBlacklistMutation, useCreateBlacklistOtherUserMutation } from '@/src/state/features/apiSlice';
import { useAppTheme } from '@/src/theme/useAppTheme';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { Video, ResizeMode } from 'expo-av';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import PersonLinkPicker, { BlacklistLinkValue } from '@/src/features/m_and_e/components/PersonLinkPicker';

const Header = ({ user, title, styles, theme }: { user: User | null, title: string, styles: any, theme: any }) => (
    <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={styles.headerRight}>
            <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
        </View>
    </View>
);

type BlacklistFormData = Omit<AddToBlacklistPayload, 'user_id' | 'other_user_id'>;

const BlacklistAddScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const [addToBlacklist, { isLoading }] = useAddToBlacklistMutation();
    const [createOtherUser, { isLoading: isCreatingOutsider }] = useCreateBlacklistOtherUserMutation();

    const [formData, setFormData] = useState<BlacklistFormData>({
        name: '',
        identification: '',
        reason: '',
        contact: '',
        blacklist_type: 'person',
        threat_level: 'Low',
        notes: '',
        incident_images: [],
        incident_video: '',
        incident_date: '',
        incident_location: '',
    });
    const [linkValue, setLinkValue] = useState<BlacklistLinkValue>({ type: 'none' });
    const [showDatePicker, setShowDatePicker] = useState(false);

    const onDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
        setShowDatePicker(Platform.OS === 'ios');
        if (event.type === 'set' && selectedDate) {
            const formatted = selectedDate.toISOString().split('T')[0];
            setFormData(prev => ({ ...prev, incident_date: formatted }));
        }
    };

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

    // The picked/recorded video is only ever a `file://...` path meaningful on
    // THIS phone — same problem incident_images already solves by base64
    // encoding before sending. This reads the file into base64 (expo-video-picker
    // doesn't return video base64 the way it does for images) and builds the
    // same `data:<mime>;base64,...` shape misc.ParseBase64Image expects on the
    // backend, so the async S3 upload there can actually process it.
    const [isProcessingVideo, setIsProcessingVideo] = useState(false);
    // The local file:// uri is kept only for the on-screen <Video> preview
    // (expo-av does not reliably play a base64 data: uri); the base64 data
    // URI in formData.incident_video is what actually gets submitted.
    const [videoPreviewUri, setVideoPreviewUri] = useState('');
    const encodeVideoAsset = async (uri: string, mimeType?: string) => {
        setIsProcessingVideo(true);
        try {
            const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
            const type = mimeType || 'video/mp4';
            setVideoPreviewUri(uri);
            setFormData(prev => ({
                ...prev,
                incident_video: `data:${type};base64,${base64}`
            }));
        } catch {
            Alert.alert('Error', 'Failed to process the video. Please try a shorter clip.');
        } finally {
            setIsProcessingVideo(false);
        }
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
            await encodeVideoAsset(result.assets[0].uri, result.assets[0].mimeType);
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
            await encodeVideoAsset(result.assets[0].uri, result.assets[0].mimeType);
        }
    };

    const removeIncidentVideo = () => {
        setFormData(prev => ({ ...prev, incident_video: '' }));
        setVideoPreviewUri('');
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
        if (linkValue.type === 'outsider_new') {
            if (!linkValue.name.trim() || !linkValue.identity.trim() || !linkValue.contact.trim()) {
                Alert.alert('Error', 'New person needs a name, identification and contact');
                return;
            }
        }

        try {
            let userId: number | undefined;
            let otherUserId: number | undefined;
            if (linkValue.type === 'staff') {
                userId = linkValue.userId;
            } else if (linkValue.type === 'outsider_existing') {
                otherUserId = linkValue.otherUserId;
            } else if (linkValue.type === 'outsider_new') {
                // Create the outsider record first, then link the blacklist
                // entry to its real id — never a guessed/raw number.
                const created = await createOtherUser({
                    name: linkValue.name.trim(),
                    identity: linkValue.identity.trim(),
                    contact: linkValue.contact.trim(),
                    tag: linkValue.tag,
                }).unwrap();
                otherUserId = Number(created.id);
            }

            // Prepare payload - serialize incident_images array to JSON string for backend
            const payload = {
                ...formData,
                user_id: userId,
                other_user_id: otherUserId,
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
            <Header user={user} title="Add to Blacklist" styles={styles} theme={theme} />
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.formSection}>
                    <Text style={styles.label}>Full Name *</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter full name"
                        placeholderTextColor={theme.colors.textSecondary}
                        value={formData.name}
                        onChangeText={(text) => setFormData({ ...formData, name: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Identification (ID/Passport)</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter ID or passport number"
                        placeholderTextColor={theme.colors.textSecondary}
                        value={formData.identification}
                        onChangeText={(text) => setFormData({ ...formData, identification: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Contact Number</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter contact number"
                        placeholderTextColor={theme.colors.textSecondary}
                        keyboardType="phone-pad"
                        value={formData.contact}
                        onChangeText={(text) => setFormData({ ...formData, contact: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Link to a Person (optional)</Text>
                    <PersonLinkPicker theme={theme} value={linkValue} onChange={setLinkValue} />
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
                    <Text style={styles.label}>Threat Level *</Text>
                    <View style={styles.typeSelector}>
                        {(['Low', 'Medium', 'High', 'Critical'] as const).map((level) => (
                            <TouchableOpacity
                                key={level}
                                style={[
                                    styles.typeButton,
                                    formData.threat_level === level && styles.typeButtonActive
                                ]}
                                onPress={() => setFormData({ ...formData, threat_level: level })}
                            >
                                <Text style={[
                                    styles.typeButtonText,
                                    formData.threat_level === level && styles.typeButtonTextActive
                                ]}>
                                    {level}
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
                        placeholderTextColor={theme.colors.textSecondary}
                        multiline
                        numberOfLines={4}
                        value={formData.reason}
                        onChangeText={(text) => setFormData({ ...formData, reason: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Incident Date</Text>
                    <TouchableOpacity
                        style={styles.datePickerButton}
                        onPress={() => setShowDatePicker(true)}
                    >
                        <Ionicons name="calendar-outline" size={20} color={theme.colors.textSecondary} />
                        <Text style={[styles.datePickerText, !formData.incident_date && { color: theme.colors.textSecondary }]}>
                            {formData.incident_date || 'Select incident date'}
                        </Text>
                    </TouchableOpacity>
                    {showDatePicker && (
                        <DateTimePicker
                            value={formData.incident_date ? new Date(formData.incident_date) : new Date()}
                            mode="date"
                            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                            onChange={onDateChange}
                            maximumDate={new Date()}
                        />
                    )}
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Incident Location</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter incident location"
                        placeholderTextColor={theme.colors.textSecondary}
                        value={formData.incident_location}
                        onChangeText={(text) => setFormData({ ...formData, incident_location: text })}
                    />
                </View>

                <View style={styles.formSection}>
                    <Text style={styles.label}>Incident Images (max 5)</Text>
                    <View style={styles.mediaButtonsRow}>
                        <TouchableOpacity style={styles.mediaButton} onPress={pickIncidentImages}>
                            <Ionicons name="images-outline" size={20} color={theme.colors.primary} />
                            <Text style={styles.mediaButtonText}>Gallery</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.mediaButton} onPress={takeIncidentPhoto}>
                            <Ionicons name="camera-outline" size={20} color={theme.colors.primary} />
                            <Text style={styles.mediaButtonText}>Camera</Text>
                        </TouchableOpacity>
                    </View>
                    {formData.incident_images && formData.incident_images.length > 0 && (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.imagePreviewContainer}>
                            {formData.incident_images.map((image, index) => (
                                <View key={index} style={styles.imagePreviewWrapper}>
                                    <Image source={{ uri: image }} style={styles.imagePreview} />
                                    <TouchableOpacity style={styles.removeImageButton} onPress={() => removeIncidentImage(index)}>
                                        <Ionicons name="close-circle" size={24} color={theme.colors.error} />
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
                            <Ionicons name="videocam-outline" size={20} color={theme.colors.primary} />
                            <Text style={styles.mediaButtonText}>Gallery</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.mediaButton} onPress={recordIncidentVideo}>
                            <Ionicons name="recording-outline" size={20} color={theme.colors.primary} />
                            <Text style={styles.mediaButtonText}>Record</Text>
                        </TouchableOpacity>
                    </View>
                    {isProcessingVideo ? (
                        <Text style={styles.mediaButtonText}>Processing video...</Text>
                    ) : formData.incident_video && videoPreviewUri ? (
                        <View style={styles.videoPreviewWrapper}>
                            <Video
                                source={{ uri: videoPreviewUri }}
                                style={styles.videoPreview}
                                useNativeControls
                                resizeMode={ResizeMode.CONTAIN}
                            />
                            <TouchableOpacity style={styles.removeVideoButton} onPress={removeIncidentVideo}>
                                <Ionicons name="trash-outline" size={20} color={theme.colors.white} />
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
                        placeholderTextColor={theme.colors.textSecondary}
                        multiline
                        numberOfLines={3}
                        value={formData.notes}
                        onChangeText={(text) => setFormData({ ...formData, notes: text })}
                    />
                </View>

                <TouchableOpacity
                    style={[styles.submitButton, (isLoading || isCreatingOutsider) && styles.submitButtonDisabled]}
                    onPress={handleSubmit}
                    disabled={isLoading || isCreatingOutsider}
                >
                    <Ionicons name="checkmark-circle-outline" size={20} color={theme.colors.white} />
                    <Text style={styles.submitButtonText}>
                        {isLoading || isCreatingOutsider ? 'Adding...' : 'Add to Blacklist'}
                    </Text>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    container: { padding: 16, paddingBottom: 40 },
    header: { 
        backgroundColor: theme.colors.background, 
        flexDirection: 'row', 
        alignItems: 'center', 
        paddingHorizontal: 16, 
        paddingVertical: 10 
    },
    backButton: { padding: 4, marginRight: 12 },
    headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
    headerRight: { flexDirection: 'row', alignItems: 'center' },
    headerAvatar: { width: 40, height: 40, borderRadius: 20 },
    formSection: { marginBottom: 20 },
    label: { fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8 },
    input: { 
        backgroundColor: theme.colors.card, 
        borderRadius: 12, 
        padding: 16, 
        color: theme.colors.text,
        fontSize: 16,
        borderWidth: 1,
        borderColor: theme.colors.border
    },
    textArea: { minHeight: 100, textAlignVertical: 'top' },
    typeSelector: { flexDirection: 'row', gap: 12 },
    typeButton: { 
        flex: 1, 
        paddingVertical: 12, 
        borderRadius: 12, 
        backgroundColor: theme.colors.card,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: theme.colors.border
    },
    typeButtonActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
    typeButtonText: { color: theme.colors.textSecondary, fontWeight: '600' },
    typeButtonTextActive: { color: theme.colors.white },
    mediaButtonsRow: {
        flexDirection: 'row',
        gap: 12,
    },
    mediaButton: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.card,
        paddingVertical: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
        gap: 8,
    },
    mediaButtonText: {
        color: theme.colors.primary,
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
        backgroundColor: theme.colors.background,
        borderRadius: 12,
    },
    videoPreviewWrapper: {
        marginTop: 12,
        borderRadius: 12,
        overflow: 'hidden',
        backgroundColor: theme.colors.card,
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
        backgroundColor: theme.colors.error,
        paddingVertical: 12,
        gap: 8,
    },
    removeVideoText: {
        color: theme.colors.white,
        fontSize: 14,
        fontWeight: '600',
    },
    submitButton: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        justifyContent: 'center', 
        backgroundColor: theme.colors.error, 
        padding: 16, 
        borderRadius: 12,
        gap: 8,
        marginTop: 20
    },
    submitButtonDisabled: { backgroundColor: theme.colors.inactive },
    submitButtonText: { color: theme.colors.white, fontSize: 16, fontWeight: 'bold' },
    datePickerButton: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: theme.colors.card,
        borderRadius: 12,
        padding: 16,
        borderWidth: 1,
        borderColor: theme.colors.border,
        gap: 10,
    },
    datePickerText: {
        color: theme.colors.text,
        fontSize: 16,
    },
});

export default BlacklistAddScreen;
