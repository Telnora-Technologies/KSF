import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { 
  useGetBroadcastsQuery,
  useGetZonesQuery,
  useCreateZoneMutation,
  useUpdateZoneMutation,
  useDeleteZoneMutation
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import * as Location from 'expo-location';
import MapView, { Marker, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import { Zone } from '../../../types';

import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const ManageZonesScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const { data: broadcasts } = useGetBroadcastsQuery();
  const { data: zones, isLoading: loading } = useGetZonesQuery();
  const [createZone, { isLoading: saving }] = useCreateZoneMutation();
  const [updateZone, { isLoading: editSaving }] = useUpdateZoneMutation();
  const [deleteZone] = useDeleteZoneMutation();

  const broadcastCount = broadcasts?.length || 0;
  const [zoneName, setZoneName] = useState('');
  const [zoneArea, setZoneArea] = useState('');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [showMapModal, setShowMapModal] = useState(false);
  const [mapMode, setMapMode] = useState<'create' | 'edit'>('create');
  const [locating, setLocating] = useState(false);
  const [mapRegion, setMapRegion] = useState<Region>({
    latitude: 9.0596301,
    longitude: 7.4855197,
    latitudeDelta: 0.08,
    longitudeDelta: 0.08,
  });
  const [editingZone, setEditingZone] = useState<Zone | null>(null);
  const [editName, setEditName] = useState('');
  const [editZoneCode, setEditZoneCode] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editLatitude, setEditLatitude] = useState<number | null>(null);
  const [editLongitude, setEditLongitude] = useState<number | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);

  useEffect(() => {
    const initLocation = async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;
        const current = await Location.getCurrentPositionAsync({});
        const region = {
          latitude: current.coords.latitude,
          longitude: current.coords.longitude,
          latitudeDelta: 0.08,
          longitudeDelta: 0.08,
        };
        setMapRegion(region);
      } catch {
        // keep default region
      }
    };
    initLocation();
  }, []);

  const selectedCoords = useMemo(() => {
    if (latitude === null || longitude === null) return null;
    return { latitude, longitude };
  }, [latitude, longitude]);

  const resolveAddress = async (lat: number, lng: number, mode: 'create' | 'edit') => {
    try {
      const results = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
      const place = results?.[0];
      if (!place) return;
      const formatted = [
        place.name,
        place.street,
        place.city,
        place.region,
        place.country,
      ].filter(Boolean).join(', ');
      if (!formatted) return;
      if (mode === 'create') {
        setAddress(formatted);
      } else {
        setEditAddress(formatted);
      }
    } catch {
      // ignore reverse geocode failures
    }
  };

  const handlePickOnMap = async (mode: 'create' | 'edit') => {
    setMapMode(mode);
    if (mode === 'edit' && editLatitude !== null && editLongitude !== null) {
      setMapRegion((prev) => ({ ...prev, latitude: editLatitude, longitude: editLongitude }));
    }
    setShowMapModal(true);
  };

  const handleUseCurrentLocation = async (mode: 'create' | 'edit') => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Location permission is needed to use current location.');
        return;
      }
      const current = await Location.getCurrentPositionAsync({});
      const lat = current.coords.latitude;
      const lng = current.coords.longitude;
      if (mode === 'create') {
        setLatitude(lat);
        setLongitude(lng);
      } else {
        setEditLatitude(lat);
        setEditLongitude(lng);
      }
      setMapRegion((prev) => ({ ...prev, latitude: lat, longitude: lng }));
      await resolveAddress(lat, lng, mode);
    } catch {
      Alert.alert('Error', 'Failed to get current location.');
    } finally {
      setLocating(false);
    }
  };

  const handleCreateZone = async () => {
    if (!zoneName.trim() || !zoneArea.trim() || !address.trim() || latitude === null || longitude === null) {
      Alert.alert('Missing Info', 'Please provide zone name, area, and location.');
      return;
    }
    try {
      await createZone({
        name: zoneName.trim(),
        zone: zoneArea.trim(),
        address: address.trim(),
        latitude,
        longitude,
      }).unwrap();
      setZoneName('');
      setZoneArea('');
      setAddress('');
      setLatitude(null);
      setLongitude(null);
      Alert.alert('Zone Created', 'Operational zone added successfully.');
    } catch (error) {
      Alert.alert('Error', (error as any)?.data?.message || (error as Error).message || 'Failed to create zone.');
    }
  };

  const openEditZone = (zone: Zone) => {
    setEditingZone(zone);
    setEditName(zone.name || '');
    setEditZoneCode(zone.zone || '');
    setEditAddress(zone.address || '');
    setEditLatitude(typeof zone.latitude === 'number' ? zone.latitude : null);
    setEditLongitude(typeof zone.longitude === 'number' ? zone.longitude : null);
    if (typeof zone.latitude === 'number' && typeof zone.longitude === 'number') {
      setMapRegion((prev) => ({ ...prev, latitude: zone.latitude as number, longitude: zone.longitude as number }));
    }
    setShowEditModal(true);
  };

  const handleUpdateZone = async () => {
    if (!editingZone) return;
    if (!editName.trim() || !editZoneCode.trim() || !editAddress.trim() || editLatitude === null || editLongitude === null) {
      Alert.alert('Missing Info', 'Please provide zone name, area, and location.');
      return;
    }
    try {
      await updateZone({
        id: editingZone.id,
        data: {
          name: editName.trim(),
          zone: editZoneCode.trim(),
          address: editAddress.trim(),
          latitude: editLatitude,
          longitude: editLongitude,
        }
      }).unwrap();
      setShowEditModal(false);
      setEditingZone(null);
      Alert.alert('Zone Updated', 'Operational zone updated successfully.');
    } catch (error) {
      Alert.alert('Error', (error as any)?.data?.message || (error as Error).message || 'Failed to update zone.');
    }
  };

  const handleDeleteZone = (zone: Zone) => {
    Alert.alert('Delete Zone', `Delete "${zone.name}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteZone(zone.id).unwrap();
            Alert.alert('Deleted', 'Zone removed successfully.');
          } catch (error) {
            Alert.alert('Error', (error as any)?.data?.message || (error as Error).message || 'Failed to delete zone.');
          }
        },
      },
    ]);
  };

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader
        title="Operational Zones"
        subtitle="Create & Manage Areas"
        icon="map"
        showBackButton
        userAvatar={user?.avatar}
        notificationCount={broadcastCount}
      />
      <FlatList
        data={zones}
        keyExtractor={(z) => z.id.toString()}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View>
            <DashboardSection title="Create Zone" containerStyle={{ marginTop: -20 }}>
              <Text style={styles.label}>Zone Name</Text>
              <TextInput
                style={styles.input}
                value={zoneName}
                onChangeText={setZoneName}
                placeholder="e.g. Gate A - North"
                placeholderTextColor={theme.colors.textSecondary}
              />

              <Text style={styles.label}>Zone Area / Code</Text>
              <TextInput
                style={styles.input}
                value={zoneArea}
                onChangeText={setZoneArea}
                placeholder="e.g. A1, North Wing"
                placeholderTextColor={theme.colors.textSecondary}
              />

              <Text style={styles.label}>Zone Address</Text>
              <TextInput
                style={styles.input}
                value={address}
                onChangeText={setAddress}
                placeholder="Pick location on map"
                placeholderTextColor={theme.colors.textSecondary}
              />

              <View style={styles.locationRow}>
                <TouchableOpacity
                  style={styles.pickBtn}
                  onPress={() => handlePickOnMap('create')}
                  accessibilityLabel="Pick location on map"
                  accessibilityRole="button"
                >
                  <Ionicons name="map" size={18} color={theme.colors.primary} />
                  <Text style={styles.pickBtnText}>Pick on Map</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.pickBtn}
                  onPress={() => handleUseCurrentLocation('create')}
                  disabled={locating}
                  accessibilityLabel="Use current location"
                  accessibilityRole="button"
                >
                  {locating ? (
                    <ActivityIndicator color={theme.colors.primary} />
                  ) : (
                    <>
                      <Ionicons name="locate" size={18} color={theme.colors.primary} />
                      <Text style={styles.pickBtnText}>Use Current</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>

              <Text style={styles.coordText}>
                {selectedCoords
                  ? `Lat ${selectedCoords.latitude.toFixed(6)} · Lng ${selectedCoords.longitude.toFixed(6)}`
                  : 'No location selected'}
              </Text>

              <TouchableOpacity
                style={[styles.submitBtn, saving && { opacity: 0.6 }]}
                onPress={handleCreateZone}
                disabled={saving}
                accessibilityLabel="Add zone"
                accessibilityRole="button"
              >
                {saving ? (
                  <ActivityIndicator color={theme.colors.white} />
                ) : (
                  <>
                    <Ionicons name="add-circle" size={20} color={theme.colors.white} />
                    <Text style={styles.submitBtnText}>ADD ZONE</Text>
                  </>
                )}
              </TouchableOpacity>
            </DashboardSection>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Existing Zones</Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={theme.colors.primary} style={styles.loading} />
          ) : (
            <Text style={styles.emptyText}>No zones yet. Create your first operational zone above.</Text>
          )
        }
        renderItem={({ item }) => (
          <View style={styles.zoneCard}>
            <View style={styles.zoneHeader}>
              <View style={styles.zoneInfo}>
                <Text style={styles.zoneName}>{item.name}</Text>
                <Text style={styles.zoneArea}>{item.zone}</Text>
                {item.address ? <Text style={styles.zoneAddress}>{item.address}</Text> : null}
              </View>
              {item.is_restricted ? (
                <View style={styles.restrictedBadge}>
                  <Ionicons name="lock-closed" size={12} color={theme.colors.white} />
                  <Text style={styles.restrictedText}>Restricted</Text>
                </View>
              ) : null}
            </View>
            {typeof item.latitude === 'number' && typeof item.longitude === 'number' ? (
              <View style={styles.mapPreviewWrap}>
                <MapView
                  provider={PROVIDER_GOOGLE}
                  style={styles.mapPreview}
                  mapType="hybrid"
                  pointerEvents="none"
                  initialRegion={{
                    latitude: item.latitude,
                    longitude: item.longitude,
                    latitudeDelta: 0.02,
                    longitudeDelta: 0.02,
                  }}
                >
                  <Marker coordinate={{ latitude: item.latitude, longitude: item.longitude }} />
                </MapView>
              </View>
            ) : (
              <View style={styles.mapPlaceholder}>
                <Ionicons name="map" size={16} color={theme.colors.textSecondary} />
                <Text style={styles.mapPlaceholderText}>No coordinates saved</Text>
              </View>
            )}
            <View style={styles.zoneActions}>
              <TouchableOpacity
                style={styles.editBtn}
                onPress={() => openEditZone(item)}
                accessibilityLabel={`Edit ${item.name}`}
                accessibilityRole="button"
              >
                <Ionicons name="create" size={14} color={theme.colors.primary} />
                <Text style={styles.editBtnText}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => handleDeleteZone(item)}
                accessibilityLabel={`Delete ${item.name}`}
                accessibilityRole="button"
              >
                <Ionicons name="trash" size={14} color={theme.colors.white} />
                <Text style={styles.deleteBtnText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      />

      <Modal visible={showMapModal} animationType="slide" onRequestClose={() => setShowMapModal(false)}>
        <View style={styles.mapModal}>
          <View style={styles.mapHeader}>
            <Text style={styles.mapTitle}>Select Zone Location</Text>
            <TouchableOpacity
              onPress={() => setShowMapModal(false)}
              accessibilityLabel="Close"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={22} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          <View style={styles.mapContainer}>
            <MapView
              provider={PROVIDER_GOOGLE}
              style={styles.map}
              region={mapRegion}
              onRegionChangeComplete={setMapRegion}
              mapType="hybrid"
              onPress={(e) => {
                const lat = e.nativeEvent.coordinate.latitude;
                const lng = e.nativeEvent.coordinate.longitude;
                if (mapMode === 'create') {
                  setLatitude(lat);
                  setLongitude(lng);
                } else {
                  setEditLatitude(lat);
                  setEditLongitude(lng);
                }
                resolveAddress(lat, lng, mapMode);
              }}
            >
              {mapMode === 'create' && selectedCoords ? <Marker coordinate={selectedCoords} /> : null}
              {mapMode === 'edit' && editLatitude !== null && editLongitude !== null ? (
                <Marker coordinate={{ latitude: editLatitude, longitude: editLongitude }} />
              ) : null}
            </MapView>
          </View>
          <View style={styles.mapFooter}>
            <TouchableOpacity
              style={styles.mapActionBtn}
              onPress={() => setShowMapModal(false)}
              accessibilityLabel="Done picking location"
              accessibilityRole="button"
            >
              <Text style={styles.mapActionText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={showEditModal} animationType="slide" onRequestClose={() => setShowEditModal(false)}>
        <View style={styles.editModal}>
          <View style={styles.mapHeader}>
            <Text style={styles.mapTitle}>Edit Zone</Text>
            <TouchableOpacity
              onPress={() => setShowEditModal(false)}
              accessibilityLabel="Close"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={22} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          <View style={styles.editBody}>
            <Text style={styles.label}>Zone Name</Text>
            <TextInput
              style={styles.input}
              value={editName}
              onChangeText={setEditName}
              placeholder="Zone name"
              placeholderTextColor={theme.colors.textSecondary}
            />

            <Text style={styles.label}>Zone Area / Code</Text>
            <TextInput
              style={styles.input}
              value={editZoneCode}
              onChangeText={setEditZoneCode}
              placeholder="Zone area"
              placeholderTextColor={theme.colors.textSecondary}
            />

            <Text style={styles.label}>Zone Address</Text>
            <TextInput
              style={styles.input}
              value={editAddress}
              onChangeText={setEditAddress}
              placeholder="Pick location on map"
              placeholderTextColor={theme.colors.textSecondary}
            />

            <View style={styles.locationRow}>
              <TouchableOpacity
                style={styles.pickBtn}
                onPress={() => handlePickOnMap('edit')}
                accessibilityLabel="Pick location on map"
                accessibilityRole="button"
              >
                <Ionicons name="map" size={18} color={theme.colors.primary} />
                <Text style={styles.pickBtnText}>Pick on Map</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.pickBtn}
                onPress={() => handleUseCurrentLocation('edit')}
                disabled={locating}
                accessibilityLabel="Use current location"
                accessibilityRole="button"
              >
                {locating ? (
                  <ActivityIndicator color={theme.colors.primary} />
                ) : (
                  <>
                    <Ionicons name="locate" size={18} color={theme.colors.primary} />
                    <Text style={styles.pickBtnText}>Use Current</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            <Text style={styles.coordText}>
              {editLatitude !== null && editLongitude !== null
                ? `Lat ${editLatitude.toFixed(6)} · Lng ${editLongitude.toFixed(6)}`
                : 'No location selected'}
            </Text>
          </View>
          <View style={styles.editFooter}>
            <TouchableOpacity
              style={[styles.submitBtn, editSaving && { opacity: 0.6 }]}
              onPress={handleUpdateZone}
              disabled={editSaving}
              accessibilityLabel="Save changes"
              accessibilityRole="button"
            >
              {editSaving ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.submitBtnText}>SAVE CHANGES</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) =>
  StyleSheet.create({
    label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
    input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 16, fontSize: 15, color: theme.colors.text },
    submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
    submitBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
    listContent: { paddingBottom: 40 },
    sectionHeader: { marginHorizontal: 20, marginBottom: 12 },
    sectionTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text },
    loading: { marginVertical: 16 },
    locationRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
    pickBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.primary, backgroundColor: theme.isDark ? 'rgba(59,130,246,0.1)' : '#EEF2FF', alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 },
    pickBtnText: { fontWeight: '800', color: theme.colors.primary, letterSpacing: 0.3 },
    coordText: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 16 },
    zoneCard: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 12 },
    zoneHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
    zoneInfo: { flex: 1, marginRight: 12 },
    zoneName: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
    zoneArea: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
    zoneAddress: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
    restrictedBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.colors.error, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
    restrictedText: { color: theme.colors.white, fontWeight: '700', fontSize: 11 },
    emptyText: { textAlign: 'center', color: theme.colors.textSecondary, paddingVertical: 20 },
    mapPreviewWrap: { marginTop: 12, height: 140, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border },
    mapPreview: { ...StyleSheet.absoluteFillObject },
    mapPlaceholder: { marginTop: 12, height: 80, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB' },
    mapPlaceholderText: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600' },
    zoneActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
    editBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.primary, backgroundColor: theme.isDark ? 'rgba(59,130,246,0.1)' : '#EEF2FF' },
    editBtnText: { color: theme.colors.primary, fontWeight: '800' },
    deleteBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.colors.error },
    deleteBtnText: { color: theme.colors.white, fontWeight: '800' },
    mapModal: { flex: 1, backgroundColor: theme.colors.background },
    mapHeader: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    mapTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
    mapContainer: { flex: 1, marginHorizontal: 16, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border },
    map: { ...StyleSheet.absoluteFillObject },
    mapFooter: { padding: 20 },
    mapActionBtn: { backgroundColor: theme.colors.primary, padding: 16, borderRadius: 14, alignItems: 'center' },
    mapActionText: { color: theme.colors.white, fontWeight: '800', letterSpacing: 0.6 },
    editModal: { flex: 1, backgroundColor: theme.colors.background },
    editBody: { flex: 1, paddingHorizontal: 20 },
    editFooter: { padding: 20 },
  });

export default ManageZonesScreen;
