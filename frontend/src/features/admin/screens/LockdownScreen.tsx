import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import axios from 'axios';
import { useGetLockdownStatusQuery, useSetLockdownMutation } from '../../../state/features/apiSlice';

const POLLING_INTERVAL = 10000;

const LockdownScreen = () => {
  const { data: lockdownData, isLoading, refetch } = useGetLockdownStatusQuery(undefined, {
    pollingInterval: POLLING_INTERVAL,
  });
  const [setLockdown, { isLoading: isUpdating }] = useSetLockdownMutation();
  const [isLockdown, setIsLockdown] = useState(false);
  const [isToggling, setIsToggling] = useState(false);

  useEffect(() => {
    if (lockdownData !== undefined && !isToggling) {
      setIsLockdown(lockdownData.lockdown);
    }
  }, [lockdownData, isToggling]);

  const handleError = (error: any) => {
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 401 || error.response?.status === 403) {
        Alert.alert(
          'Session Expired',
          'Your session has expired. Please log in again.',
          [
            {
              text: 'OK',
              onPress: () => router.replace('/(auth)/login'),
            },
          ]
        );
        return;
      }
      const message = error.response?.data?.message || error.message;
      Alert.alert('Error', message);
    } else {
      Alert.alert('Error', 'An unexpected error occurred');
    }
  };

  const handleToggle = async (value: boolean) => {
    if (isToggling || isUpdating) return;
    
    const action = value ? 'ENABLE' : 'DISABLE';
    Alert.alert(
      `Confirm ${action} Lockdown`,
      value
        ? 'This will prevent all non-admin users from accessing the system. Are you sure?'
        : 'This will restore normal system access for all users. Are you sure?',
      [
        { text: 'CANCEL', style: 'cancel', onPress: () => {
          setIsLockdown(lockdownData?.lockdown ?? false);
        }},
        {
          text: `${action} LOCKDOWN`,
          style: value ? 'destructive' : 'default',
          onPress: async () => {
            setIsToggling(true);
            try {
              await setLockdown(value).unwrap();
              setIsLockdown(value);
              Alert.alert(
                'Success',
                value ? 'System is now in lockdown mode' : 'Lockdown has been lifted'
              );
              setTimeout(() => router.back(), 500);
            } catch (error: any) {
              setIsLockdown(lockdownData?.lockdown ?? false);
              handleError(error);
            } finally {
              setIsToggling(false);
            }
          },
        },
      ]
    );
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#DC2626" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Lockdown Mode</Text>
            <Text style={styles.headerSubtitle}>Emergency system access control</Text>
          </View>
        </View>

        <View style={styles.content}>
          <View style={styles.statusCard}>
            <View style={[styles.statusIcon, { backgroundColor: isLockdown ? '#DC2626' : '#10B981' }]}>
              <Ionicons name={isLockdown ? 'lock-closed' : 'lock-open'} size={32} color="#FFFFFF" />
            </View>
            <Text style={styles.statusTitle}>
              {isLockdown ? 'SYSTEM IN LOCKDOWN' : 'SYSTEM NORMAL'}
            </Text>
            <Text style={styles.statusDescription}>
              {isLockdown
                ? 'Non-admin users are currently blocked from accessing the system'
                : 'All users have normal access to the system'}
            </Text>
          </View>

          <View style={styles.controlSection}>
            <Text style={styles.sectionTitle}>Lockdown Control</Text>
            <View style={styles.controlCard}>
              <View style={styles.controlInfo}>
                <Ionicons name="warning" size={24} color="#F59E0B" />
                <View style={styles.controlText}>
                  <Text style={styles.controlLabel}>
                    {isLockdown ? 'Disable Lockdown' : 'Enable Lockdown'}
                  </Text>
                  <Text style={styles.controlDescription}>
                    {isLockdown
                      ? 'Restore access for all non-admin users'
                      : 'Block access for all non-admin users'}
                  </Text>
                </View>
              </View>
              <Switch
                value={isLockdown}
                onValueChange={handleToggle}
                disabled={isUpdating || isToggling}
                trackColor={{ false: '#E5E7EB', true: '#FCA5A5' }}
                thumbColor={isLockdown ? '#DC2626' : '#9CA3AF'}
              />
            </View>
            {isUpdating && (
              <View style={styles.updatingOverlay}>
                <ActivityIndicator size="small" color="#DC2626" />
                <Text style={styles.updatingText}>Updating...</Text>
              </View>
            )}
          </View>

          <View style={styles.warningSection}>
            <View style={styles.warningCard}>
              <Ionicons name="information-circle" size={20} color="#3B82F6" />
              <Text style={styles.warningText}>
                When enabled, only users with ADMIN or GIDEON roles will be able to access the system.
                All other users will see a &quot;System Lockdown&quot; message.
              </Text>
            </View>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#1C1F24',
  },
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    backgroundColor: '#1C1F24',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 20,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#2A2D34',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#8F9297',
    marginTop: 2,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  statusCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  statusIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  statusTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 8,
  },
  statusDescription: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
  },
  controlSection: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 12,
  },
  controlCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  controlInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  controlText: {
    marginLeft: 12,
    flex: 1,
  },
  controlLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  controlDescription: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },
  updatingOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  updatingText: {
    marginLeft: 8,
    fontSize: 14,
    color: '#6B7280',
  },
  warningSection: {
    marginTop: 'auto',
  },
  warningCard: {
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  warningText: {
    flex: 1,
    marginLeft: 12,
    fontSize: 13,
    color: '#1E40AF',
    lineHeight: 18,
  },
});

export default LockdownScreen;
