import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { router } from 'expo-router';

import { useGetZonesQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import { theme as staticTheme, type AppTheme } from '../../../theme/theme';

// TODO: Replace with real camera API when available
const cameraStatuses = [
  { status: 'online', label: 'Online', color: '#2196F3' },
  { status: 'motion', label: 'Motion', color: '#FFC107' },
  { status: 'alert', label: 'Alert', color: '#DC3545' },
  { status: 'offline', label: 'Offline', color: staticTheme.colors.textSecondary },
];

const CameraMapScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: zones, isLoading: isLoadingZones } = useGetZonesQuery();
  const [selectedZone, setSelectedZone] = useState<string | null>(null);

  // TODO: Replace with real camera API filtered by selectedZone
  const cameras: { id: string; name: string; status: string; latitude: number; longitude: number }[] = [];

  // Use the first zone as default selected if available
  React.useEffect(() => {
    if (!selectedZone && zones && zones.length > 0) {
      setSelectedZone(zones[0].name);
    }
  }, [zones, selectedZone]);

  // Default region (Abuja, Nigeria) — Zone type has no location field
  const initialRegion = React.useMemo(() => ({
    latitude: 9.0596301,
    longitude: 7.4855197,
    latitudeDelta: 0.005,
    longitudeDelta: 0.005,
  }), []);

  const getMarkerColor = (status: string) => {
      const statusInfo = cameraStatuses.find(s => s.status === status);
      return statusInfo ? statusInfo.color : '#95A5A6';
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Camera Map</Text>
            <Text style={styles.headerSubtitle}>Interactive surveillance layout</Text>
          </View>
        </View>
        <View style={styles.headerIcons}>
            <TouchableOpacity style={styles.headerIconButton}>
                <Ionicons name="search" size={18} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.headerIconButton}>
                <Ionicons name="filter" size={18} color="#FFFFFF" />
            </TouchableOpacity>
        </View>
      </View>

      {/* Main Content Area */}
      <ScrollView contentContainerStyle={styles.container}>
        {/* Zone Selector */}
        <View style={styles.zoneSection}>
          <View style={styles.zoneSelector}>
            {isLoadingZones ? (
              <ActivityIndicator size="small" color="#2196F3" />
            ) : (
              zones?.map((zone) => (
                <TouchableOpacity
                  key={zone.id}
                  style={[
                    styles.zoneButton,
                    selectedZone === zone.name && styles.zoneButtonActive,
                  ]}
                  onPress={() => setSelectedZone(zone.name)}
                >
                  <Text style={[
                    styles.zoneButtonText,
                    selectedZone === zone.name && styles.zoneButtonTextActive
                  ]}>
                    {zone.name}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </View>
          <View style={styles.liveIndicator}>
            <View style={styles.liveDot} />
          </View>
        </View>
        <View style={styles.mapSection}>
          <View style={styles.mapBackground}>
            <MapView
              provider={PROVIDER_GOOGLE}
              style={styles.map}
              initialRegion={initialRegion}
              mapType="hybrid"
            >
              {/* TODO: Render camera markers from backend data here */}
              {cameras.map(camera => (
                <Marker
                  key={camera.id}
                  coordinate={{ latitude: camera.latitude, longitude: camera.longitude }}
                  title={camera.id}
                  description={`Status: ${camera.status}`}
                >
                  <View style={styles.cameraPoint}>
                    <View style={[
                      styles.cameraIcon,
                      { backgroundColor: getMarkerColor(camera.status) }
                    ]}>
                      <Ionicons name="videocam" size={16} color="#FFFFFF" />
                    </View>
                    <Text style={styles.cameraLabel}>{camera.id}</Text>
                  </View>
                </Marker>
              ))}
            </MapView>
          </View>
        </View>

        {/* Camera Status Legend */}
        <View style={styles.statusSection}>
          <View style={styles.statusHeader}>
            <Text style={styles.statusTitle}>Camera Status</Text>
            <TouchableOpacity style={styles.refreshButton}>
              <Text style={styles.refreshButtonText}>Refresh</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.statusGrid}>
            {cameraStatuses.map((item) => (
              <View key={item.status} style={styles.statusItem}>
                <View style={[styles.statusDot, { backgroundColor: item.color }]} />
                <Text style={styles.statusLabel}>{item.label}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flexGrow: 1,
  },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.card,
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
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  headerIcons: {
    flexDirection: 'row',
    gap: 12,
  },
  headerIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center'
  },
  zoneSection: {
    backgroundColor: theme.colors.background,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  zoneSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  zoneButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  zoneButtonActive: {
    backgroundColor: '#2196F3',
    borderColor: '#2196F3',
  },
  zoneButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#7F8C8D',
  },
  zoneButtonTextActive: {
    color: '#FFFFFF',
  },
  liveIndicator: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E8F5E8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#4CAF50',
  },
  mapSection: {
    backgroundColor: theme.colors.background,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  mapBackground: {
    height: 350,
    backgroundColor: theme.colors.card,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    overflow: 'hidden',
  },
  map: {
      ...StyleSheet.absoluteFillObject,
  },
  cameraPoint: {
    alignItems: 'center',
  },
  cameraIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.7)'
  },
  cameraLabel: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 4,
    borderRadius: 4,
    textAlign: 'center',
  },
  statusSection: {
    backgroundColor: theme.colors.card,
    padding: 16,
    borderRadius: 12,
    marginTop: 16,
  },
  statusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2C3E50',
  },
  refreshButton: {
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  refreshButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1976D2',
  },
  statusGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statusItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  statusLabel: {
    fontSize: 14,
    color: '#2C3E50',
    fontWeight: '500',
  },
});

export default CameraMapScreen;
