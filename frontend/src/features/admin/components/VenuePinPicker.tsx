import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, TextInput, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import MapView, { Marker, Circle, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import { useAppTheme } from '../../../theme/useAppTheme';

// Venue location for an operation: the exact spot plus how far around it still
// counts as "at the venue". Optional - an operation without a pin works as before.
// Three ways to set it: stand there and tap "Use my current location", drop a pin
// on the map, or search an address. Everything map-based (check-in distance, the
// operation map, left-the-area alerts) builds on this.
export interface VenuePin {
  latitude: number;
  longitude: number;
  radius: number; // metres
}

export const DEFAULT_VENUE_RADIUS = 150;
const MIN_RADIUS = 20;
const MAX_RADIUS = 5000;

const DEFAULT_REGION: Region = { latitude: 9.0765, longitude: 7.3986, latitudeDelta: 0.05, longitudeDelta: 0.05 };

export const VenuePinPicker: React.FC<{
  value: VenuePin | null;
  onChange: (next: VenuePin | null) => void;
}> = ({ value, onChange }) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [showMap, setShowMap] = useState(false);
  const [locating, setLocating] = useState(false);
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [region, setRegion] = useState<Region>(DEFAULT_REGION);
  const [radiusText, setRadiusText] = useState(String(value?.radius ?? DEFAULT_VENUE_RADIUS));

  const radiusOf = (text: string): number => {
    const n = parseInt(text, 10);
    if (Number.isNaN(n)) return value?.radius ?? DEFAULT_VENUE_RADIUS;
    return Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, n));
  };

  const place = (latitude: number, longitude: number) => {
    onChange({ latitude, longitude, radius: radiusOf(radiusText) });
    setRegion((prev) => ({ ...prev, latitude, longitude }));
  };

  const useCurrent = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', "Allow location to use your current position, or pick the spot on the map.");
        return;
      }
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      place(current.coords.latitude, current.coords.longitude);
    } catch {
      Alert.alert('Could not get your location', 'Try again, or pick the spot on the map.');
    } finally {
      setLocating(false);
    }
  };

  const openMap = () => {
    if (value) setRegion({ latitude: value.latitude, longitude: value.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 });
    setShowMap(true);
  };

  const runSearch = async () => {
    if (!search.trim()) return;
    setSearching(true);
    try {
      const results = await Location.geocodeAsync(search.trim());
      if (!results.length) {
        Alert.alert('Not found', 'No place matches that. Try a fuller address, or tap the map.');
        return;
      }
      const { latitude, longitude } = results[0];
      place(latitude, longitude);
      setRegion({ latitude, longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 });
    } catch {
      Alert.alert('Search failed', 'Could not look that address up. Tap the map to place the pin instead.');
    } finally {
      setSearching(false);
    }
  };

  const applyRadius = (text: string) => {
    setRadiusText(text);
    if (value) onChange({ ...value, radius: radiusOf(text) });
  };

  return (
    <View>
      {value ? (
        <View style={styles.summary}>
          <Ionicons name="location" size={18} color={theme.colors.success} />
          <Text style={styles.summaryText}>
            Pin set · {value.latitude.toFixed(5)}, {value.longitude.toFixed(5)} · {value.radius} m
          </Text>
        </View>
      ) : (
        <Text style={styles.hint}>No venue location set. Optional - it lets the app show how far people are from the venue.</Text>
      )}

      <View style={styles.row}>
        <TouchableOpacity style={styles.btn} onPress={useCurrent} disabled={locating} accessibilityRole="button" accessibilityLabel="Use my current location">
          {locating ? <ActivityIndicator size="small" color={theme.colors.primary} /> : <Ionicons name="locate" size={16} color={theme.colors.primary} />}
          <Text style={styles.btnText}>Use my current location</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btn} onPress={openMap} accessibilityRole="button" accessibilityLabel="Pick on map">
          <Ionicons name="map" size={16} color={theme.colors.primary} />
          <Text style={styles.btnText}>{value ? 'Adjust on map' : 'Pick on map'}</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.label}>Radius (metres)</Text>
      <TextInput
        style={styles.input}
        value={radiusText}
        onChangeText={applyRadius}
        keyboardType="number-pad"
        maxLength={4}
        placeholder="150"
        placeholderTextColor={theme.colors.textSecondary}
      />
      <Text style={styles.hint}>How far around the pin still counts as at the venue ({MIN_RADIUS}-{MAX_RADIUS} m). Default {DEFAULT_VENUE_RADIUS} m.</Text>

      {value && (
        <TouchableOpacity onPress={() => onChange(null)} accessibilityRole="button" accessibilityLabel="Remove venue location" style={{ marginTop: 6 }}>
          <Text style={styles.remove}>Remove venue location</Text>
        </TouchableOpacity>
      )}

      <Modal visible={showMap} animationType="slide" onRequestClose={() => setShowMap(false)}>
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setShowMap(false)} accessibilityRole="button" accessibilityLabel="Close map" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <Ionicons name="close" size={22} color={theme.colors.text} />
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Venue location</Text>
            <TouchableOpacity onPress={() => setShowMap(false)} accessibilityRole="button" accessibilityLabel="Done">
              <Text style={styles.done}>Done</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={15} color={theme.colors.textSecondary} />
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              onSubmitEditing={runSearch}
              returnKeyType="search"
              placeholder="Search an address or place…"
              placeholderTextColor={theme.colors.textSecondary}
            />
            {searching && <ActivityIndicator size="small" color={theme.colors.primary} />}
          </View>
          <MapView
            provider={PROVIDER_GOOGLE}
            style={{ flex: 1 }}
            region={region}
            onRegionChangeComplete={setRegion}
            mapType="hybrid"
            onPress={(e) => place(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude)}
          >
            {value && (
              <>
                <Marker
                  coordinate={{ latitude: value.latitude, longitude: value.longitude }}
                  draggable
                  onDragEnd={(e) => place(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude)}
                />
                <Circle
                  center={{ latitude: value.latitude, longitude: value.longitude }}
                  radius={value.radius}
                  strokeColor={theme.colors.primary}
                  fillColor={`${theme.colors.primary}33`}
                />
              </>
            )}
          </MapView>
          <Text style={[styles.hint, { padding: 12 }]}>Tap the map or drag the pin to set the spot. The circle is the area that counts as at the venue.</Text>
        </SafeAreaView>
      </Modal>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  summaryText: { flex: 1, fontSize: 13, fontWeight: '700', color: theme.colors.text },
  hint: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: theme.colors.primary, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 8 },
  btnText: { fontSize: 12, fontWeight: '800', color: theme.colors.primary },
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 8, fontSize: 15, color: theme.colors.text },
  remove: { fontSize: 13, fontWeight: '800', color: theme.colors.error },
  modalSafe: { flex: 1, backgroundColor: theme.colors.background },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  modalTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  done: { fontSize: 14, fontWeight: '800', color: theme.colors.primary },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.card, borderRadius: 12, margin: 12, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: theme.colors.border },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.text },
});
