import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { UpdateBlacklistPayload } from '../../../src/types';
import { router, useLocalSearchParams } from 'expo-router';
import { useGetBlacklistQuery, useUpdateBlacklistMutation, useCreateBlacklistOtherUserMutation } from '../../../src/state/features/apiSlice';
import { useAppTheme } from '../../../src/theme/useAppTheme';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import PersonLinkPicker, { BlacklistLinkValue } from '../../../src/features/m_and_e/components/PersonLinkPicker';

const Header = ({ title, styles, theme }: { title: string, styles: any, theme: any }) => (
    <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={styles.headerRight} />
    </View>
);

type EditFormData = UpdateBlacklistPayload;

const BlacklistEditScreen = () => {
    const { id } = useLocalSearchParams<{ id: string }>();
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { data: blacklistData, isLoading: isLoadingEntry } = useGetBlacklistQuery();
    const [updateBlacklist, { isLoading: isUpdating }] = useUpdateBlacklistMutation();
    const [createOtherUser, { isLoading: isCreatingOutsider }] = useCreateBlacklistOtherUserMutation();

    const entry = blacklistData?.find((item: any) => item.id === Number(id));

    const [formData, setFormData] = useState<EditFormData>({
        name: '',
        identification: '',
        reason: '',
        contact: '',
        blacklist_type: 'person',
        notes: '',
        threat_level: 'Low',
        incident_date: '',
        incident_location: '',
    });
    const [linkValue, setLinkValue] = useState<BlacklistLinkValue>({ type: 'none' });

    useEffect(() => {
        if (entry) {
            setFormData({
                name: entry.name || '',
                identification: entry.identification || '',
                reason: entry.reason || '',
                contact: entry.contact || '',
                blacklist_type: entry.blacklist_type || 'person',
                notes: entry.notes || '',
                threat_level: (entry.threat_level as any) || 'Low',
                incident_date: entry.incident_date || '',
                incident_location: entry.incident_location || '',
            });
            // Pre-select whichever this entry is already linked to, so editing
            // doesn't silently unlink it unless the guard actively changes it.
            if (entry.user_id && entry.user) {
                setLinkValue({ type: 'staff', userId: entry.user_id, label: entry.user.name || `User #${entry.user_id}` });
            } else if (entry.other_user_id && entry.other_user) {
                setLinkValue({ type: 'outsider_existing', otherUserId: entry.other_user_id, label: entry.other_user.name || `Person #${entry.other_user_id}` });
            } else {
                setLinkValue({ type: 'none' });
            }
        }
    }, [entry]);

    const [showDatePicker, setShowDatePicker] = useState(false);

    const onDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
        setShowDatePicker(Platform.OS === 'ios');
        if (event.type === 'set' && selectedDate) {
            const formatted = selectedDate.toISOString().split('T')[0];
            setFormData(prev => ({ ...prev, incident_date: formatted }));
        }
    };

    const handleSubmit = async () => {
        if (!formData.name?.trim()) {
            Alert.alert('Error', 'Name is required');
            return;
        }
        if (!formData.reason?.trim()) {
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
                const created = await createOtherUser({
                    name: linkValue.name.trim(),
                    identity: linkValue.identity.trim(),
                    contact: linkValue.contact.trim(),
                    tag: linkValue.tag,
                }).unwrap();
                otherUserId = Number(created.id);
            }

            const payload: UpdateBlacklistPayload = {
                name: formData.name,
                identification: formData.identification || undefined,
                reason: formData.reason,
                contact: formData.contact || undefined,
                blacklist_type: formData.blacklist_type,
                notes: formData.notes || undefined,
                threat_level: formData.threat_level,
                incident_date: formData.incident_date || undefined,
                incident_location: formData.incident_location || undefined,
                user_id: userId,
                other_user_id: otherUserId,
            };
            await updateBlacklist({ id: Number(id), body: payload }).unwrap();
            Alert.alert('Success', 'Blacklist entry updated successfully', [
                { text: 'OK', onPress: () => router.back() }
            ]);
        } catch {
            Alert.alert('Error', 'Failed to update blacklist entry');
        }
    };

    if (isLoadingEntry) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={theme.colors.primary} />
                    <Text style={styles.loadingText}>Loading...</Text>
                </View>
            </SafeAreaView>
        );
    }

    if (!entry) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <Header title="Edit Blacklist Entry" styles={styles} theme={theme} />
                <View style={styles.errorContainer}>
                    <Ionicons name="alert-circle-outline" size={48} color={theme.colors.error} />
                    <Text style={styles.errorText}>Entry not found</Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header title="Edit Blacklist Entry" styles={styles} theme={theme} />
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
                    <Text style={styles.label}>Link to a Person (optional)</Text>
                    <PersonLinkPicker theme={theme} value={linkValue} onChange={setLinkValue} />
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
                    <Text style={styles.label}>Threat Level</Text>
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

                <TouchableOpacity
                    style={[styles.submitButton, (isUpdating || isCreatingOutsider) && styles.submitButtonDisabled]}
                    onPress={handleSubmit}
                    disabled={isUpdating || isCreatingOutsider}
                >
                    <Ionicons name="checkmark-circle-outline" size={20} color={theme.colors.white} />
                    <Text style={styles.submitButtonText}>
                        {isUpdating || isCreatingOutsider ? 'Saving...' : 'Save Changes'}
                    </Text>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    container: { padding: 16, paddingBottom: 40 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
    loadingText: { color: theme.colors.text, marginTop: 16, fontSize: 16 },
    errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background, padding: 20 },
    errorText: { color: theme.colors.error, marginTop: 16, fontSize: 16 },
    header: {
        backgroundColor: theme.colors.background,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 10,
    },
    backButton: { padding: 4, marginRight: 12 },
    headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
    headerRight: { width: 40 },
    formSection: { marginBottom: 20 },
    label: { fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8 },
    input: {
        backgroundColor: theme.colors.card,
        borderRadius: 12,
        padding: 16,
        color: theme.colors.text,
        fontSize: 16,
        borderWidth: 1,
        borderColor: theme.colors.border,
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
        borderColor: theme.colors.border,
    },
    typeButtonActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
    typeButtonText: { color: theme.colors.textSecondary, fontWeight: '600' },
    typeButtonTextActive: { color: theme.colors.white },
    submitButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.primary,
        padding: 16,
        borderRadius: 12,
        gap: 8,
        marginTop: 20,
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

export default BlacklistEditScreen;
