import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { router } from 'expo-router';

import { useAppTheme } from '../../../theme/useAppTheme';
import { theme as staticTheme, type AppTheme } from '../../../theme/theme';

// TODO: Replace with real camera API when available
// Module-scope data (no component, so the reactive useAppTheme() hook isn't
// available here) - uses the static theme import like the existing 'offline'
// entry did. Safe because info/warning/error are identical in light and dark.
const cameraStatuses = [
  { status: 'online', label: 'Online', color: staticTheme.colors.info },
  { status: 'motion', label: 'Motion', color: staticTheme.colors.warning },
  { status: 'alert', label: 'Alert', color: staticTheme.colors.error },
  { status: 'offline', label: 'Offline', color: staticTheme.colors.textSecondary },
];

const CameraMapScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // TODO: Replace with real camera API
  const cameras: { id: string; name: string; status: string; latitude: number; longitude: number }[] = [];

  // Default region (Abuja, Nigeria) — no real camera location data yet
  const initialRegion = React.useMemo(() => ({
    latitude: 9.0596301,
    longitude: 7.4855197,
    latitudeDelta: 0.005,
    longitudeDelta: 0.005,
  }), []);

  const getMarkerColor = (status: string) => {
      const statusInfo = cameraStatuses.find(s => s.status === status);
      return statusInfo ? statusInfo.color : theme.colors.textSecondary;
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="chevron-back" size={24} color={theme.colors.white} />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Camera Map</Text>
            <Text style={styles.headerSubtitle}>Interactive surveillance layout</Text>
          </View>
        </View>
        <View style={styles.headerIcons}>
            <TouchableOpacity
                style={styles.headerIconButton}
                accessibilityLabel="Search cameras"
                accessibilityRole="button"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
                <Ionicons name="search" size={18} color={theme.colors.white} />
            </TouchableOpacity>
            <TouchableOpacity
                style={styles.headerIconButton}
                accessibilityLabel="Filter cameras"
                accessibilityRole="button"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
                <Ionicons name="filter" size={18} color={theme.colors.white} />
            </TouchableOpacity>
        </View>
      </View>

      {/* Main Content Area */}
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.zoneSection}>
          <Text style={styles.headerSubtitle}>Live Camera Layout</Text>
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
                      <Ionicons name="videocam" size={16} color={theme.colors.white} />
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
            <TouchableOpacity
              style={styles.refreshButton}
              accessibilityLabel="Refresh camera status"
              accessibilityRole="button"
            >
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
    color: theme.colors.white,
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
  // no theme token for this pale-green icon tint - intentional fixed accent, left literal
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
    backgroundColor: theme.colors.success,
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
    color: theme.colors.white,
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
    color: theme.colors.text,
  },
  // fixed pale-blue background + fixed dark-blue text below - intentional
  // fixed-contrast pairing, no theme token, left literal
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
    color: theme.colors.text,
    fontWeight: '500',
  },
});

export default CameraMapScreen;
