import React, { useState, useCallback , useMemo} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  FlatList,
  Modal
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User, TrainingMaterial } from '../../../types';
import { useCreateTrainingMutation, useGetAdminTrainingsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useFocusEffect } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';


// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';

const UploadContentTab = ({ theme }: { theme: any }) => {
    const styles = createStyles(theme);
    const [title, setTitle] = useState('');
    const [type, setType] = useState<'text' | 'document' | 'audio' | 'video'>('text');
    const [message, setMessage] = useState('');
    const [fileUri, setFileUri] = useState<string | null>(null);
    const [fileName, setFileName] = useState<string | null>(null);
    const [createTraining, { isLoading }] = useCreateTrainingMutation();
    const [pickerVisible, setPickerVisible] = useState(false);

    const typeOptions: { label: string; value: string; icon: any }[] = [
        { label: 'Text', value: 'text', icon: 'document-text' },
        { label: 'Document (PDF)', value: 'document', icon: 'file-tray' },
        { label: 'Audio (MP3)', value: 'audio', icon: 'musical-note' },
        { label: 'Video (MP4)', value: 'video', icon: 'videocam' },
    ];

    const handlePickDocument = async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({ type: '*/*' });
            if (!result.canceled && result.assets?.[0]) {
                setFileUri(result.assets[0].uri);
                setFileName(result.assets[0].name);
            }
        } catch (err) { Alert.alert("Error", "Picker failed"); }
    };

    const handleSubmit = async () => {
        if (!title.trim()) return Alert.alert("Error", "Title required");
        let finalMsg = message;
        if (type !== 'text') {
            if (!fileUri) return Alert.alert("Error", "File required");
            const base64 = await FileSystem.readAsStringAsync(fileUri, { encoding: FileSystem.EncodingType.Base64 });
            finalMsg = `data:application/${fileName?.split('.').pop()};base64,${base64}`;
        }
        try {
            await createTraining({ title, type, message: finalMsg }).unwrap();
            Alert.alert("Success", "Material uploaded");
            setTitle(''); setType('text'); setMessage(''); setFileUri(null); setFileName(null);
        } catch (err) { Alert.alert("Error", "Upload failed"); }
    };

    return (
        <ScrollView contentContainerStyle={styles.form}>
            <Text style={[styles.label, { color: theme.colors.text }]}>Content Title</Text>
            <TextInput style={[styles.input, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={title} onChangeText={setTitle} placeholder="e.g. Standard Operating Procedures" placeholderTextColor={theme.colors.textSecondary} />
            
            <Text style={[styles.label, { color: theme.colors.text }]}>Material Type</Text>
            <TouchableOpacity 
                style={[styles.pickerBox, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]} 
                onPress={() => setPickerVisible(true)}
            >
                <View style={styles.pickerContent}>
                    <Ionicons name={typeOptions.find(o => o.value === type)?.icon || 'document'} size={20} color={theme.colors.textSecondary} />
                    <Text style={[styles.pickerText, { color: theme.colors.text }]}>
                        {typeOptions.find(o => o.value === type)?.label}
                    </Text>
                    <Ionicons name="chevron-down" size={20} color={theme.colors.textSecondary} />
                </View>
            </TouchableOpacity>

            <Modal visible={pickerVisible} transparent animationType="fade" onRequestClose={() => setPickerVisible(false)}>
                <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setPickerVisible(false)}>
                    <View style={[styles.modalContent, { backgroundColor: theme.colors.card }]}>
                        <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Select Material Type</Text>
                        {typeOptions.map((option) => (
                            <TouchableOpacity 
                                key={option.value}
                                style={[styles.modalOption, type === option.value && { backgroundColor: theme.colors.primary + '20' }]}
                                onPress={() => { setType(option.value as any); setPickerVisible(false); }}
                            >
                                <Ionicons name={option.icon} size={20} color={type === option.value ? theme.colors.primary : theme.colors.textSecondary} />
                                <Text style={[styles.modalOptionText, { color: type === option.value ? theme.colors.primary : theme.colors.text }]}>{option.label}</Text>
                                {type === option.value && <Ionicons name="checkmark" size={20} color={theme.colors.primary} />}
                            </TouchableOpacity>
                        ))}
                        <TouchableOpacity style={[styles.modalCancel, { borderColor: theme.colors.border }]} onPress={() => setPickerVisible(false)}>
                            <Text style={[styles.modalCancelText, { color: theme.colors.textSecondary }]}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </TouchableOpacity>
            </Modal>

            {/* Text body or file picker */}
            {type === 'text' ? (
                <TextInput style={[styles.input, styles.textArea, { backgroundColor: theme.colors.card, color: theme.colors.text, borderColor: theme.colors.border }]} value={message} onChangeText={setMessage} placeholder="Enter content..." multiline placeholderTextColor={theme.colors.textSecondary} />
            ) : (
                <TouchableOpacity style={[styles.uploadBtn, { backgroundColor: theme.isDark ? 'rgba(74, 92, 255, 0.15)' : 'rgba(74, 92, 255, 0.1)', borderColor: theme.colors.primary }]} onPress={handlePickDocument}>
                    <Ionicons name="cloud-upload" size={24} color={theme.colors.primary} />
                    <Text style={[styles.uploadBtnText, { color: theme.colors.primary }]}>{fileName || 'Select File'}</Text>
                </TouchableOpacity>
            )}

            <TouchableOpacity style={[styles.submitBtn, { backgroundColor: theme.colors.primary }]} onPress={handleSubmit} disabled={isLoading}>
                {isLoading ? <ActivityIndicator color={theme.colors.white} /> : <Text style={[styles.submitBtnText, { color: theme.colors.white }]}>PUBLISH MATERIAL</Text>}
            </TouchableOpacity>
        </ScrollView>
    );
};

const AllContentTab = ({ theme }: { theme: any }) => {
    const styles = createStyles(theme);
    const { data: trainings = [], isLoading, refetch } = useGetAdminTrainingsQuery();
    useFocusEffect(useCallback(() => { refetch(); }, [refetch]));

    const getExtension = (type: string) => {
        switch(type) {
            case 'document': return 'pdf';
            case 'audio': return 'mp3';
            case 'video': return 'mp4';
            default: return 'txt';
        }
    };

    const getMimeType = (type: string) => {
        switch(type) {
            case 'document': return 'application/pdf';
            case 'audio': return 'audio/mpeg';
            case 'video': return 'video/mp4';
            default: return 'text/plain';
        }
    };

    const handleDownload = async (item: TrainingMaterial) => {
        try {
            if (item.type === 'text') {
                Alert.alert(item.title, item.message);
                return;
            }

            const base64Data = item.message.split(',')[1];
            if (!base64Data) {
                Alert.alert('Error', 'Invalid file data');
                return;
            }

            const extension = getExtension(item.type);
            const filename = `${item.title.replace(/\s+/g, '_')}.${extension}`;
            const fileUri = `${FileSystem.documentDirectory}${filename}`;

            await FileSystem.writeAsStringAsync(fileUri, base64Data, {
                encoding: FileSystem.EncodingType.Base64
            });

            const canShare = await Sharing.isAvailableAsync();
            if (canShare) {
                await Sharing.shareAsync(fileUri, {
                    mimeType: getMimeType(item.type),
                    dialogTitle: `Save ${item.title}`,
                });
            } else {
                Alert.alert('Success', `File saved to ${fileUri}`);
            }
        } catch (error) {
            console.error('Download error:', error);
            Alert.alert('Error', 'Failed to download file. Please try again.');
        }
    };

    const renderItem = ({ item }: { item: TrainingMaterial }) => (
        <View style={[styles.materialCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <View style={styles.materialMain}>
                <Ionicons name={item.type === 'text' ? 'reader' : 'document-text'} size={24} color={theme.colors.textSecondary} />
                <View style={styles.materialInfo}>
                    <Text style={[styles.materialTitle, { color: theme.colors.text }]}>{item.title}</Text>
                    <Text style={[styles.materialMeta, { color: theme.colors.textSecondary }]}>By {item.creator.firstname} • {new Date(item.created_at).toLocaleDateString()}</Text>
                </View>
            </View>
            <StatusBadge label={item.type} type="info" />
            <TouchableOpacity style={styles.downloadBtn} onPress={() => handleDownload(item)}>
                <Ionicons name={item.type === 'text' ? 'eye' : 'download'} size={20} color={theme.colors.primary} />
            </TouchableOpacity>
        </View>
    );

    return (
        <FlatList
            data={trainings}
            renderItem={renderItem}
            keyExtractor={(item) => item.id.toString()}
            contentContainerStyle={styles.list}
            ListEmptyComponent={() => <Text style={[styles.empty, { color: theme.colors.textSecondary }]}>No training materials found.</Text>}
        />
    );
};

const TrainingCenterScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const { data: broadcasts } = useGetBroadcastsQuery();
  const [activeTab, setActiveTab] = useState('upload');

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Training Center" subtitle="Force Intelligence" icon="school" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />
      
      <View style={styles.tabs}>
        <TouchableOpacity style={[styles.tab, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }, activeTab === 'upload' && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]} onPress={() => setActiveTab('upload')}>
            <Text style={[styles.tabText, { color: activeTab === 'upload' ? theme.colors.white : theme.colors.textSecondary }]}>Upload</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tab, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }, activeTab === 'view' && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]} onPress={() => setActiveTab('view')}>
            <Text style={[styles.tabText, { color: activeTab === 'view' ? theme.colors.white : theme.colors.textSecondary }]}>All Content</Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'upload' ? <UploadContentTab theme={theme} /> : <AllContentTab theme={theme} />}
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  tabs: { flexDirection: 'row', padding: 20, gap: 12, marginTop: -30 },
  tab: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1 },
  tabText: { fontWeight: '700', fontSize: 14 },
  form: { padding: 20 },
  label: { fontSize: 13, fontWeight: '800', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { borderRadius: 12, padding: 14, borderWidth: 1, marginBottom: 20, fontSize: 15 },
  textArea: { height: 150, textAlignVertical: 'top' },
  pickerBox: { borderRadius: 12, borderWidth: 1, marginBottom: 20, overflow: 'hidden' },
  pickerContent: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 },
  pickerText: { flex: 1, fontSize: 15 },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20, borderRadius: 12, borderStyle: 'dashed', borderWidth: 2, marginBottom: 20 },
  uploadBtnText: { fontWeight: '700' },
  submitBtn: { padding: 18, borderRadius: 12, alignItems: 'center' },
  submitBtnText: { fontWeight: '900', fontSize: 15, letterSpacing: 1 },
  list: { padding: 20 },
  materialCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, marginBottom: 12, borderWidth: 1 },
  materialMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  materialInfo: { flex: 1 },
  materialTitle: { fontSize: 15, fontWeight: '700' },
  materialMeta: { fontSize: 12, marginTop: 2 },
  downloadBtn: { padding: 8, marginLeft: 8 },
  empty: { textAlign: 'center', marginTop: 40, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 },
  modalContent: { borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 16, textAlign: 'center' },
  modalOption: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, marginBottom: 8, gap: 12 },
  modalOptionText: { flex: 1, fontSize: 16 },
  modalCancel: { padding: 14, borderRadius: 12, alignItems: 'center', marginTop: 8, borderWidth: 1 },
  modalCancelText: { fontSize: 16, fontWeight: '600' },
});

export default TrainingCenterScreen;
