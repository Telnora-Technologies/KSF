import { Alert, Linking } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { TrainingMaterial } from '../types';

/**
 * Non-text training materials are uploaded to S3 asynchronously (see
 * `pkg/Training/usecase/Training_usecase.go`'s `CreateTraining`). Once the
 * upload finishes, `item.message` holds a plain HTTPS URL. Older records
 * (created before that change) may still hold the legacy
 * `data:application/<ext>;base64,<...>` format, so both are handled here.
 */

const getExtension = (type: TrainingMaterial['type']) => {
  switch (type) {
    case 'document':
      return 'pdf';
    case 'audio':
      return 'mp3';
    case 'video':
      return 'mp4';
    default:
      return 'txt';
  }
};

const getMimeType = (type: TrainingMaterial['type']) => {
  switch (type) {
    case 'document':
      return 'application/pdf';
    case 'audio':
      return 'audio/mpeg';
    case 'video':
      return 'video/mp4';
    default:
      return 'text/plain';
  }
};

/**
 * Opens/downloads a training material item, handling text content, S3 URLs,
 * the legacy base64 data-URI format, and the brief window right after upload
 * where `item.message` is still empty while the S3 upload finishes in the
 * background.
 */
export const openTrainingItem = async (item: TrainingMaterial): Promise<void> => {
  try {
    if (item.type === 'text') {
      Alert.alert(item.title, item.message);
      return;
    }

    if (!item.message) {
      Alert.alert('Still Uploading', 'This file is still being processed. Please try again shortly.');
      return;
    }

    if (item.message.startsWith('http')) {
      const canOpen = await Linking.canOpenURL(item.message);
      if (canOpen) {
        await Linking.openURL(item.message);
      } else {
        Alert.alert('Error', 'Unable to open this file link.');
      }
      return;
    }

    // Legacy format: data:application/<ext>;base64,<...>
    const base64Data = item.message.split(',')[1];
    if (!base64Data) {
      Alert.alert('Error', 'Invalid file data');
      return;
    }

    const extension = getExtension(item.type);
    const filename = `${item.title.replace(/\s+/g, '_')}.${extension}`;
    const fileUri = `${FileSystem.documentDirectory}${filename}`;

    await FileSystem.writeAsStringAsync(fileUri, base64Data, {
      encoding: FileSystem.EncodingType.Base64,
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
    console.error('Training file open error:', error);
    Alert.alert('Error', 'Failed to open file. Please try again.');
  }
};
