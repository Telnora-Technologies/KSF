import { Alert, Share } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Workforce } from '../types';
import { toCSV } from './csv';

// Export of the people given an ID (Workforce members) as a CSV file: the ID, the
// name, the organization and branch, age and phone number. Admin-only screens call
// this; it is shared through the phone's own Share menu (email, WhatsApp, Drive...).
const HEADERS = ['ID', 'Name', 'Organization', 'Branch', 'Age', 'Phone'];

export const workforceToRows = (members: Workforce[], organizationName: (organizationId: number) => string): string[][] =>
  members.map((m: any) => [
    m.label || '',
    m.name || (m.user ? `${m.user.firstname} ${m.user.lastname}` : ''),
    organizationName(m.organization_id) || '',
    m.location?.name || '',
    m.age ? String(m.age) : '',
    m.phone_number || '',
  ]);

export const shareWorkforceCsv = async (members: Workforce[], organizationName: (organizationId: number) => string, baseName: string): Promise<void> => {
  if (members.length === 0) {
    Alert.alert('Nothing to export', 'There are no members with an ID to export here yet.');
    return;
  }
  const safe = baseName.replace(/[^a-zA-Z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || 'members';
  const filename = `ids-${safe}.csv`;
  const csv = toCSV(HEADERS, workforceToRows(members, organizationName));
  try {
    const fileUri = `${FileSystem.documentDirectory}${filename}`;
    await FileSystem.writeAsStringAsync(fileUri, csv, { encoding: FileSystem.EncodingType.UTF8 });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: filename, UTI: 'public.comma-separated-values-text' });
    } else {
      await Share.share({ title: filename, message: csv });
    }
  } catch (e: any) {
    if (e?.message !== 'The user did not share') Alert.alert('Export failed', e?.message || 'Could not export. Please try again.');
  }
};
