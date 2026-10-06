import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    SafeAreaView,
    TouchableOpacity,
    ScrollView,
    Alert,
    Image,
    Share,
    Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSelector, useDispatch } from 'react-redux';
import { RootState } from '@/src/state/store';
import { apiSlice, useUploadBlacklistCsvMutation, useGetBulkBlacklistImportJobQuery, BlacklistBulkImportRowResult } from '@/src/state/features/apiSlice';
import { useAppTheme } from '@/src/theme/useAppTheme';
import { toCSV, parseCSV } from '@/src/utils/csv';

const TEMPLATE_COLUMNS = ['name', 'reason', 'blacklist_type', 'threat_level', 'contact', 'notes', 'incident_date', 'incident_location'];
const REQUIRED_COLUMNS = ['name', 'reason'];

const Header = ({ user, theme, styles }: { user: any; theme: any; styles: any }) => (
    <View style={styles.header}>
        <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
            <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Bulk Import</Text>
            <Text style={styles.headerSubtitle}>Blacklist from Spreadsheet</Text>
        </View>
        {user?.avatar && <Image source={{ uri: user.avatar }} style={styles.headerAvatar} />}
    </View>
);

const BlacklistBulkImportScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const dispatch = useDispatch();
    const [uploadBlacklistCsv, { isLoading: isUploading }] = useUploadBlacklistCsvMutation();

    const [lastUpload, setLastUpload] = useState<{ name: string; time: string } | null>(null);
    const [activeJobId, setActiveJobId] = useState<number | null>(null);
    const [jobDone, setJobDone] = useState(false);

    // Same pattern as the Users bulk-import screen: the upload only starts a
    // background job on the server - poll it every 2s until it leaves
    // "processing" instead of holding one request open for a large file.
    const { data: job, isError: jobLookupFailed } = useGetBulkBlacklistImportJobQuery(activeJobId as number, {
        skip: activeJobId === null,
        pollingInterval: jobDone ? 0 : 2000, skipPollingIfUnfocused: true,
    });

    useEffect(() => {
        if (jobLookupFailed && !jobDone) {
            setJobDone(true);
            Alert.alert('Lost Contact', 'Could not check on the import. It may still be running — check the Blacklist list before uploading again.');
        }
    }, [jobLookupFailed]);

    useEffect(() => {
        if (job && job.status !== 'processing') {
            setJobDone(true);
            if (job.status === 'completed') {
                dispatch(apiSlice.util.invalidateTags([{ type: 'Blacklist', id: 'LIST' }]));
                Alert.alert(
                    job.success_count === job.total ? 'Success' : 'Partially Completed',
                    `${job.success_count} of ${job.total} row(s) added to the blacklist. See the results below for details.`
                );
            } else {
                Alert.alert('Upload Failed', job.error || 'The import job failed.');
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [job]);

    const lastResults = (job?.status === 'completed' ? (job.results as BlacklistBulkImportRowResult[]) : null) || null;

    // Preview before import - the file is read and parsed client-side first,
    // so the person sees real header/row data before any entry is created,
    // same as the Users bulk-import screen's own preview step.
    const [pendingImport, setPendingImport] = useState<{
        name: string;
        uri: string;
        mimeType?: string;
        headers: string[];
        rows: string[][];
        totalRows: number;
    } | null>(null);

    const handleFilePick = async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: ['text/csv', 'text/comma-separated-values', 'application/csv'],
            });
            if (!result.canceled && result.assets?.[0]) {
                const asset = result.assets[0];
                const text = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.UTF8 });
                const parsed = parseCSV(text);
                if (parsed.length === 0) {
                    Alert.alert('Empty File', 'That file has no rows to import.');
                    return;
                }
                const [headerRow, ...dataRows] = parsed;
                const lowerHeaders = headerRow.map(h => h.trim().toLowerCase());
                const missing = REQUIRED_COLUMNS.filter(c => !lowerHeaders.includes(c));
                if (missing.length > 0) {
                    Alert.alert('Missing Columns', `This file is missing required column(s): ${missing.join(', ')}.`);
                    return;
                }
                setPendingImport({
                    name: asset.name || 'file',
                    uri: asset.uri,
                    mimeType: asset.mimeType,
                    headers: headerRow,
                    rows: dataRows.slice(0, 20),
                    totalRows: dataRows.length,
                });
            }
        } catch {
            Alert.alert('Error', 'Failed to select or read the file.');
        }
    };

    const confirmImport = async () => {
        if (!pendingImport) return;
        const { uri, name, mimeType } = pendingImport;
        setPendingImport(null);
        try {
            const formData = new FormData();
            formData.append('csvFile', {
                uri,
                name: name || 'blacklist.csv',
                type: mimeType || 'text/csv',
            } as any);

            const startedJob = await uploadBlacklistCsv(formData).unwrap();
            setLastUpload({ name: name || 'file', time: new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) });
            setJobDone(false);
            setActiveJobId(startedJob.id);
        } catch (e: any) {
            Alert.alert('Upload Failed', e?.data?.message || 'Could not upload the file. Please try again.');
        }
    };

    const handleDownloadTemplate = async () => {
        const csv = toCSV(TEMPLATE_COLUMNS, []);
        try {
            const filename = 'blacklist_import_template.csv';
            const fileUri = `${FileSystem.documentDirectory}${filename}`;
            await FileSystem.writeAsStringAsync(fileUri, csv, { encoding: FileSystem.EncodingType.UTF8 });
            const canShare = await Sharing.isAvailableAsync();
            if (canShare) {
                await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: filename, UTI: 'public.comma-separated-values-text' });
            } else {
                await Share.share({ title: filename, message: csv });
            }
        } catch (e: any) {
            if (e?.message !== 'The user did not share') {
                Alert.alert('Error', 'Could not share the template.');
            }
        }
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header user={user} theme={theme} styles={styles} />
            <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
                <TouchableOpacity
                    style={styles.heroCard}
                    onPress={handleFilePick}
                    activeOpacity={0.88}
                    accessibilityLabel="Upload Blacklist CSV"
                    accessibilityRole="button"
                >
                    <View style={styles.heroLeft}>
                        <Text style={styles.heroTitle}>Upload Blacklist</Text>
                        <Text style={styles.heroSubtitle}>Import CSV files up to 10 MB</Text>
                        <View style={styles.heroBadge}>
                            <Text style={styles.heroBadgeText}>+ Add Entries in Bulk</Text>
                        </View>
                    </View>
                    <View style={styles.heroIconWrap}>
                        <Ionicons name="cloud-upload-outline" size={36} color={theme.colors.white} />
                    </View>
                </TouchableOpacity>

                <TouchableOpacity
                    style={styles.dropzone}
                    onPress={handleFilePick}
                    activeOpacity={0.85}
                    accessibilityLabel="Drop file here or tap to browse"
                    accessibilityRole="button"
                >
                    <View style={styles.dropzoneIconWrap}>
                        <Ionicons name="document-text-outline" size={36} color={theme.colors.textSecondary} />
                    </View>
                    <Text style={styles.dropzoneHeading}>Drop file here or tap to browse</Text>
                    <Text style={styles.dropzoneSub}>CSV only · up to 10 MB</Text>
                    <View style={styles.dropzoneCta}>
                        <Ionicons name="folder-open-outline" size={16} color={theme.colors.primary} />
                        <Text style={styles.dropzoneCtaText}>{isUploading ? 'Uploading…' : 'Choose File'}</Text>
                    </View>
                </TouchableOpacity>

                <View style={styles.templateCard}>
                    <View style={[styles.templateIconBg, { backgroundColor: `${theme.colors.info}20` }]}>
                        <Ionicons name="download-outline" size={20} color={theme.colors.info} />
                    </View>
                    <View style={styles.templateInfo}>
                        <Text style={styles.templateTitle}>Share Import Template</Text>
                        <Text style={styles.templateSub}>Get the correct column format for bulk import</Text>
                    </View>
                    <TouchableOpacity
                        style={styles.downloadBtn}
                        onPress={handleDownloadTemplate}
                        accessibilityLabel="Share Import Template"
                        accessibilityRole="button"
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    >
                        <Text style={styles.downloadBtnText}>Share</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.guideCard}>
                    <View style={styles.guideHeader}>
                        <Ionicons name="information-circle-outline" size={18} color={theme.colors.primary} />
                        <Text style={styles.guideTitle}>Columns</Text>
                    </View>
                    {REQUIRED_COLUMNS.map(col => (
                        <View key={col} style={styles.guideRow}>
                            <View style={styles.guideDot} />
                            <Text style={styles.guideCol}>{col}</Text>
                            <Text style={styles.guideRequired}>required</Text>
                        </View>
                    ))}
                    {TEMPLATE_COLUMNS.filter(c => !REQUIRED_COLUMNS.includes(c)).map(col => (
                        <View key={col} style={styles.guideRow}>
                            <View style={[styles.guideDot, { backgroundColor: theme.colors.textSecondary }]} />
                            <Text style={styles.guideCol}>{col}</Text>
                            <Text style={styles.guideOptional}>optional</Text>
                        </View>
                    ))}
                    <Text style={styles.guideNote}>
                        Each row creates one blacklist entry. Leave blacklist_type blank for
                        &ldquo;person&rdquo; and threat_level blank for &ldquo;Low&rdquo;. Photos, videos and other
                        evidence can&apos;t come from a spreadsheet — add those afterward by
                        editing the entry.
                    </Text>
                </View>

                <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Last Upload</Text>
                </View>
                {lastUpload ? (
                    <View style={styles.uploadRow}>
                        <View style={[styles.uploadRowIcon, { backgroundColor: `${theme.colors.success}20` }]}>
                            <Ionicons name="checkmark-circle-outline" size={22} color={theme.colors.success} />
                        </View>
                        <View style={styles.uploadRowBody}>
                            <Text style={styles.uploadRowTitle} numberOfLines={1}>{lastUpload.name}</Text>
                            <Text style={styles.uploadRowSub}>Uploaded {lastUpload.time}</Text>
                        </View>
                    </View>
                ) : (
                    <View style={styles.emptyUploads}>
                        <Ionicons name="cloud-upload-outline" size={28} color={theme.colors.textSecondary} />
                        <Text style={styles.emptyUploadsText}>No files uploaded this session yet.</Text>
                    </View>
                )}

                {job && job.status === 'processing' && (
                    <View style={styles.uploadRow}>
                        <View style={styles.uploadRowBody}>
                            <Text style={styles.uploadRowTitle}>Importing… {job.processed} of {job.total} rows</Text>
                            <View style={styles.progressTrack}>
                                <View style={[styles.progressFill, { backgroundColor: theme.colors.primary, width: `${job.total ? Math.round((job.processed / job.total) * 100) : 0}%` }]} />
                            </View>
                        </View>
                    </View>
                )}

                {lastResults && lastResults.length > 0 && (
                    <>
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>Import Results</Text>
                        </View>
                        {lastResults.map(row => (
                            <View key={row.row} style={styles.resultRow}>
                                <View style={[styles.uploadRowIcon, { backgroundColor: row.success ? `${theme.colors.success}20` : `${theme.colors.error}20` }]}>
                                    <Ionicons
                                        name={row.success ? 'checkmark-circle-outline' : 'close-circle-outline'}
                                        size={22}
                                        color={row.success ? theme.colors.success : theme.colors.error}
                                    />
                                </View>
                                <View style={styles.uploadRowBody}>
                                    <Text style={styles.uploadRowTitle} numberOfLines={1}>
                                        Row {row.row}: {row.name}
                                    </Text>
                                    {row.success ? (
                                        <Text style={styles.uploadRowSub}>Added to the blacklist.</Text>
                                    ) : (
                                        <Text style={styles.resultError}>{row.error}</Text>
                                    )}
                                </View>
                            </View>
                        ))}
                    </>
                )}
            </ScrollView>

            <Modal visible={!!pendingImport} animationType="slide" transparent onRequestClose={() => setPendingImport(null)}>
                <View style={styles.previewOverlay}>
                    <View style={styles.previewCard}>
                        <Text style={styles.previewTitle}>Preview Import</Text>
                        <Text style={styles.previewSubtitle}>
                            {pendingImport?.name} · {pendingImport?.totalRows} row{pendingImport?.totalRows === 1 ? '' : 's'}
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                            <View>
                                <View style={styles.previewHeaderRow}>
                                    {pendingImport?.headers.map((h, i) => (
                                        <Text key={i} style={styles.previewHeaderCell}>{h}</Text>
                                    ))}
                                </View>
                                <ScrollView style={{ maxHeight: 260 }}>
                                    {pendingImport?.rows.map((r, ri) => (
                                        <View key={ri} style={styles.previewDataRow}>
                                            {r.map((cell, ci) => (
                                                <Text key={ci} style={styles.previewDataCell} numberOfLines={1}>{cell}</Text>
                                            ))}
                                        </View>
                                    ))}
                                </ScrollView>
                            </View>
                        </ScrollView>
                        {!!pendingImport && pendingImport.totalRows > pendingImport.rows.length && (
                            <Text style={styles.previewMore}>…and {pendingImport.totalRows - pendingImport.rows.length} more rows in the file</Text>
                        )}
                        <Text style={styles.previewWarning}>
                            Every row creates a new blacklist entry. This cannot be undone in bulk.
                        </Text>
                        <View style={styles.previewActions}>
                            <TouchableOpacity
                                style={styles.previewCancelBtn}
                                onPress={() => setPendingImport(null)}
                                accessibilityLabel="Cancel import"
                                accessibilityRole="button"
                            >
                                <Text style={styles.previewCancelText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.previewImportBtn}
                                onPress={confirmImport}
                                accessibilityLabel={`Import ${pendingImport?.totalRows} row${pendingImport?.totalRows === 1 ? '' : 's'}`}
                                accessibilityRole="button"
                            >
                                <Text style={styles.previewImportText}>Import {pendingImport?.totalRows} Row{pendingImport?.totalRows === 1 ? '' : 's'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    container: { padding: 16, paddingBottom: 40 },
    header: {
        flexDirection: 'row', alignItems: 'center',
        paddingHorizontal: 16, paddingVertical: 10,
        backgroundColor: theme.colors.background,
        borderBottomWidth: 1, borderBottomColor: theme.colors.border,
    },
    backButton: { padding: 4, marginRight: 12 },
    headerTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
    headerSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
    headerAvatar: { width: 40, height: 40, borderRadius: 20 },
    heroCard: {
        backgroundColor: theme.colors.primary,
        borderRadius: 16, padding: 20,
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: 16,
        shadowColor: theme.colors.primary,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.3, shadowRadius: 12, elevation: 8,
    },
    heroLeft: { flex: 1 },
    heroTitle: { color: theme.colors.white, fontSize: 20, fontWeight: 'bold' },
    heroSubtitle: { color: 'rgba(255,255,255,0.8)', fontSize: 13, marginTop: 4 },
    heroBadge: {
        marginTop: 12, alignSelf: 'flex-start',
        backgroundColor: 'rgba(255,255,255,0.2)',
        paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20,
    },
    heroBadgeText: { color: theme.colors.white, fontSize: 12, fontWeight: '600' },
    heroIconWrap: {
        width: 64, height: 64, borderRadius: 32,
        backgroundColor: 'rgba(255,255,255,0.2)',
        justifyContent: 'center', alignItems: 'center', marginLeft: 16,
    },
    dropzone: {
        backgroundColor: theme.colors.card,
        borderRadius: 14, paddingVertical: 32, paddingHorizontal: 20,
        alignItems: 'center',
        borderWidth: 2, borderColor: theme.colors.border, borderStyle: 'dashed',
        marginBottom: 16, gap: 6,
    },
    dropzoneIconWrap: {
        width: 64, height: 64, borderRadius: 32,
        backgroundColor: `${theme.colors.textSecondary}18`,
        justifyContent: 'center', alignItems: 'center', marginBottom: 4,
    },
    dropzoneHeading: { fontSize: 16, fontWeight: '600', color: theme.colors.text },
    dropzoneSub: { fontSize: 13, color: theme.colors.textSecondary },
    dropzoneCta: {
        flexDirection: 'row', alignItems: 'center', gap: 6,
        marginTop: 12,
        backgroundColor: `${theme.colors.primary}18`,
        paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10,
    },
    dropzoneCtaText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
    templateCard: {
        flexDirection: 'row', alignItems: 'center', gap: 12,
        backgroundColor: theme.colors.card,
        borderRadius: 12, padding: 14,
        borderWidth: 1, borderColor: theme.colors.border,
        marginBottom: 16,
    },
    templateIconBg: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
    templateInfo: { flex: 1 },
    templateTitle: { fontSize: 14, fontWeight: '600', color: theme.colors.text },
    templateSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
    downloadBtn: {
        backgroundColor: `${theme.colors.info}18`,
        paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8,
    },
    downloadBtnText: { color: theme.colors.info, fontWeight: '700', fontSize: 13 },
    guideCard: {
        backgroundColor: theme.colors.card,
        borderRadius: 12, padding: 16,
        borderWidth: 1, borderColor: theme.colors.border,
        marginBottom: 20,
    },
    guideHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
    guideTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
    guideRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
    guideDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.primary },
    guideCol: { flex: 1, fontSize: 13, color: theme.colors.text, fontFamily: 'monospace' },
    guideRequired: { fontSize: 11, color: theme.colors.success, fontWeight: '600', backgroundColor: `${theme.colors.success}18`, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
    guideOptional: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600', backgroundColor: `${theme.colors.textSecondary}18`, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
    guideNote: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 10, lineHeight: 17 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    sectionTitle: { fontSize: 17, fontWeight: 'bold', color: theme.colors.text },
    uploadRow: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: theme.colors.card,
        borderRadius: 12, padding: 14, marginBottom: 10,
        borderWidth: 1, borderColor: theme.colors.border,
        gap: 12,
    },
    uploadRowIcon: { width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
    uploadRowBody: { flex: 1 },
    uploadRowTitle: { fontSize: 14, fontWeight: '600', color: theme.colors.text, flex: 1, marginRight: 8 },
    uploadRowSub: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 6 },
    resultRow: {
        flexDirection: 'row', alignItems: 'flex-start',
        backgroundColor: theme.colors.card,
        borderRadius: 12, padding: 14, marginBottom: 10,
        borderWidth: 1, borderColor: theme.colors.border,
        gap: 12,
    },
    resultError: { fontSize: 12, color: theme.colors.error, marginTop: 2 },
    progressTrack: { height: 5, backgroundColor: theme.colors.border, borderRadius: 3 },
    progressFill: { height: '100%', borderRadius: 3 },
    emptyUploads: {
        alignItems: 'center', gap: 8, paddingVertical: 28,
        backgroundColor: theme.colors.card, borderRadius: 12,
        borderWidth: 1, borderColor: theme.colors.border,
    },
    emptyUploadsText: { fontSize: 13, color: theme.colors.textSecondary, fontWeight: '600' },
    previewOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    previewCard: { backgroundColor: theme.colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '80%' },
    previewTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
    previewSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 14 },
    previewHeaderRow: { flexDirection: 'row', backgroundColor: `${theme.colors.primary}15`, borderRadius: 8 },
    previewHeaderCell: { width: 110, paddingHorizontal: 8, paddingVertical: 8, fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary, textTransform: 'uppercase' },
    previewDataRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
    previewDataCell: { width: 110, paddingHorizontal: 8, paddingVertical: 8, fontSize: 12, color: theme.colors.text },
    previewMore: { fontSize: 12, color: theme.colors.textSecondary, fontStyle: 'italic', marginTop: 8 },
    previewWarning: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 12, marginBottom: 4 },
    previewActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
    previewCancelBtn: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', backgroundColor: `${theme.colors.textSecondary}20` },
    previewCancelText: { color: theme.colors.text, fontWeight: '700', fontSize: 14 },
    previewImportBtn: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', backgroundColor: theme.colors.primary },
    previewImportText: { color: theme.colors.white, fontWeight: '700', fontSize: 14 },
});

export default BlacklistBulkImportScreen;
