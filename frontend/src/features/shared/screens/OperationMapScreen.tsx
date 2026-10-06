import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSelector } from 'react-redux';
import MapView, { Marker, Circle, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import {
  useGetOperationMapQuery,
  useGetOperationsQuery,
  useGetMyAttendanceQuery,
  useGetNearestRespondersQuery,
  useGetOperationTrailQuery,
  useFindPersonQuery,
} from '../../../state/features/apiSlice';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import type { OperationMapPerson, OperationMapIncident, FoundPerson } from '../../../types';
import { formatDistance } from '../../../utils/distance';
import { groupNearby, MapGroup } from '../../../utils/mapGroups';

// One operation on one map: the venue circle, every person the viewer may see
// WITH THEIR NAME on the pin (coloured by role, ringed green when their app is
// open, grey when not), and the operation's incidents. The server decides who
// each viewer sees: Admin, M&E and the operation's Gideon see everyone; a roster
// member sees their own team. The list under the map repeats the same people.

const ROLE_COLORS: Record<string, string> = {
  gideon: '#E11D48',
  surveillance: '#06B6D4',
  access_control: '#8B5CF6',
  traffic_unit: '#F59E0B',
  crowd_control: '#F97316',
  quick_response: '#EF4444',
  transport_lead: '#3B82F6',
  transport_dispatcher: '#0EA5E9',
  transport_coordinator: '#22C55E',
  transport_conductor: '#84CC16',
};
const ROLE_LABELS: Record<string, string> = {
  gideon: 'Gideon',
  surveillance: 'Surveillance',
  access_control: 'Access Control',
  traffic_unit: 'Traffic Unit',
  crowd_control: 'Crowd Control',
  quick_response: 'Quick Response',
  transport_lead: 'Transport Lead',
  transport_dispatcher: 'Transport Dispatcher',
  transport_coordinator: 'Transport Coordinator',
  transport_conductor: 'Transport Conductor',
};
const roleColor = (role: string) => ROLE_COLORS[role] || '#64748B';
const roleLabel = (role: string) => ROLE_LABELS[role] || role.replace(/_/g, ' ');

const timeAgo = (iso?: string | null) => {
  if (!iso) return 'no position yet';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
};

// Several people close together at this zoom: one bubble with how many. Tap it to
// zoom in and list them.
const GroupPin: React.FC<{ count: number; latitude: number; longitude: number; trackChanges: boolean; onPress: () => void }> = ({ count, latitude, longitude, trackChanges, onPress }) => (
  <Marker coordinate={{ latitude, longitude }} tracksViewChanges={trackChanges} anchor={{ x: 0.5, y: 0.5 }} onPress={onPress}>
    <View style={pin.group}>
      <Text style={pin.groupText}>{count}</Text>
    </View>
  </Marker>
);

// A pin that always shows the person's name. The view is drawn once (the map
// keeps re-reading it for a moment, then stops, so panning stays smooth).
const PersonPin: React.FC<{ person: OperationMapPerson; trackChanges: boolean }> = ({ person, trackChanges }) => {
  const color = roleColor(person.role);
  const first = person.name.split(' ')[0] || person.name;
  const label = person.name.length > 16 ? `${first} ${person.name.split(' ').slice(1).map((w) => w[0]).join('')}.` : person.name;
  return (
    <Marker
      coordinate={{ latitude: person.latitude as number, longitude: person.longitude as number }}
      tracksViewChanges={trackChanges}
      anchor={{ x: 0.5, y: 1 }}
    >
      <View style={pin.wrap}>
        <View style={[pin.label, { borderColor: color }]}>
          <View style={[pin.statusDot, { backgroundColor: person.online ? '#10B981' : '#94A3B8' }]} />
          <Text style={pin.labelText} numberOfLines={1}>{label}{person.is_lead ? ' ★' : ''}</Text>
        </View>
        <View style={[pin.dot, { backgroundColor: color, borderColor: person.online ? '#10B981' : '#94A3B8' }]} />
      </View>
    </Marker>
  );
};

const OperationMapScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const params = useLocalSearchParams<{ opId?: string }>();
  const { selectedRole, user: me } = useSelector((state: RootState) => state.auth);
  const seesAllOperations = selectedRole === 'admin' || selectedRole === 'monitoring_evaluation';

  // Which operation: the one passed in, else the only one on offer, else pick.
  const { data: allOperations = [] } = useGetOperationsQuery(undefined, { skip: !seesAllOperations });
  const { data: mine } = useGetMyAttendanceQuery(undefined, { skip: seesAllOperations });
  const choices = useMemo(() => {
    if (seesAllOperations) {
      return allOperations
        .filter((o) => (o.status_raw || '').toLowerCase() === 'active')
        .map((o) => ({ id: Number(o.id), name: o.title }));
    }
    return (mine?.operations ?? []).map((o) => ({ id: o.id, name: o.name }));
  }, [seesAllOperations, allOperations, mine]);

  const [chosen, setChosen] = useState<number | null>(params.opId ? Number(params.opId) : null);
  const opId = chosen ?? (choices.length === 1 ? choices[0].id : null);

  const { data, isLoading, isError, error, refetch } = useGetOperationMapQuery(opId ?? 0, {
    skip: !opId,
    pollingInterval: 30000, skipPollingIfUnfocused: true,
  });

  const [roleFilter, setRoleFilter] = useState<string>('all'); // 'all' | 'online' | a role id
  const [selected, setSelected] = useState<OperationMapPerson | null>(null);
  const [selectedIncident, setSelectedIncident] = useState<OperationMapIncident | null>(null);
  // Who is closest to the chosen incident (the server only answers Admin, M&E, the
  // operation's Gideon and its team leads; anyone else just sees no panel).
  const { currentData: nearest, isFetching: nearestLoading, isError: nearestError } = useGetNearestRespondersQuery(selectedIncident?.id ?? 0, {
    skip: !selectedIncident,
    pollingInterval: 30000, skipPollingIfUnfocused: true,
  });
  // Movement trail of the chosen person (Admin, M&E, the operation's Gideon and its
  // team leads only - the server enforces it; the button is only offered to them).
  const [trailFor, setTrailFor] = useState<OperationMapPerson | null>(null);
  const [trailMinutes, setTrailMinutes] = useState(0); // 0 = since check-in
  const { currentData: trail, isFetching: trailLoading, isError: trailError, error: trailErr } = useGetOperationTrailQuery(
    { operationId: opId ?? 0, userId: trailFor?.user_id ?? 0, minutes: trailMinutes },
    { skip: !trailFor || !opId, pollingInterval: 30000, skipPollingIfUnfocused: true},
  );
  // How far the map is zoomed, so close-together people can be grouped.
  const [zoom, setZoom] = useState<{ latitudeDelta: number; longitudeDelta: number } | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<OperationMapPerson[] | null>(null);
  const [trackChanges, setTrackChanges] = useState(true);
  const mapRef = useRef<MapView>(null);

  // Draw the name pins, then stop re-reading them so the map stays smooth. A pin
  // only needs redrawing when something it shows actually changed (who, role,
  // online, position) - not on every 30 s refresh that brings the same picture,
  // which made the phone re-render every pin bitmap each time.
  const pinsKey = useMemo(
    () => (data?.people ?? []).map((p) => `:::::`).join('|'),
    [data],
  );
  useEffect(() => {
    setTrackChanges(true);
    const t = setTimeout(() => setTrackChanges(false), 1500);
    return () => clearTimeout(t);
  }, [pinsKey, roleFilter, zoom?.latitudeDelta]);

  const people = useMemo(() => data?.people ?? [], [data]);
  const roles = useMemo(() => Array.from(new Set(people.map((p) => p.role))), [people]);
  const shown = useMemo(
    () => people.filter((p) => (roleFilter === 'all' ? true : roleFilter === 'online' ? p.online : p.role === roleFilter)),
    [people, roleFilter],
  );
  const myEntry = people.find((p) => String(p.user_id) === String(me?.id));
  const canSeeTrails = seesAllOperations || Boolean(myEntry && (myEntry.is_lead || myEntry.role === 'gideon'));
  // "Where is...?": type a name, get the last known position. The server limits
  // the answer to the people this person may see (and refuses everyone else).
  const [findText, setFindText] = useState('');
  const [findQuery, setFindQuery] = useState('');
  const [foundPin, setFoundPin] = useState<FoundPerson | null>(null);
  const { currentData: found, isFetching: findLoading, isError: findError, error: findErr } = useFindPersonQuery(findQuery, {
    skip: !findQuery || !canSeeTrails,
  });
  const showFoundOnMap = (f: FoundPerson) => {
    if (f.latitude == null || f.longitude == null) return;
    setFoundPin(f);
    mapRef.current?.animateToRegion({ latitude: f.latitude, longitude: f.longitude, latitudeDelta: 0.004, longitudeDelta: 0.004 }, 400);
  };
  const trailLine = (trail?.points ?? []).map((p) => ({ latitude: p.latitude, longitude: p.longitude }));
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Frame the whole path when a trail arrives.
  useEffect(() => {
    if (trailLine.length < 2 || !mapRef.current) return;
    mapRef.current.fitToCoordinates(trailLine, { edgePadding: { top: 90, right: 60, bottom: 60, left: 60 }, animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trail?.points.length, trail?.user_id]);

  const onMap = shown.filter((p) => typeof p.latitude === 'number' && typeof p.longitude === 'number');
  // Group people who would overlap at this zoom; zoomed right in, show everyone.
  const groups: MapGroup<OperationMapPerson & { latitude: number; longitude: number }>[] = useMemo(() => {
    const pts = onMap as (OperationMapPerson & { latitude: number; longitude: number })[];
    if (!zoom || zoom.latitudeDelta < 0.0015) return pts.map((p) => ({ items: [p], latitude: p.latitude, longitude: p.longitude }));
    return groupNearby(pts, zoom.latitudeDelta / 5, zoom.longitudeDelta / 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onMap.map((p) => `${p.user_id}:${p.latitude}:${p.longitude}`).join('|'), zoom?.latitudeDelta, zoom?.longitudeDelta]);

  const openGroup = (g: MapGroup<OperationMapPerson & { latitude: number; longitude: number }>) => {
    setSelectedGroup(g.items);
    setSelected(null);
    mapRef.current?.fitToCoordinates(g.items.map((p) => ({ latitude: p.latitude, longitude: p.longitude })), { edgePadding: { top: 120, right: 80, bottom: 80, left: 80 }, animated: true });
  };

  // Frame the venue, the people and the incidents once the data arrives.
  useEffect(() => {
    if (!data || !mapRef.current) return;
    const points: { latitude: number; longitude: number }[] = [];
    if (data.operation.venue_latitude != null && data.operation.venue_longitude != null) {
      points.push({ latitude: data.operation.venue_latitude, longitude: data.operation.venue_longitude });
    }
    data.people.forEach((p) => { if (typeof p.latitude === 'number' && typeof p.longitude === 'number') points.push({ latitude: p.latitude, longitude: p.longitude }); });
    data.incidents.forEach((i) => points.push({ latitude: i.latitude, longitude: i.longitude }));
    if (points.length === 0) return;
    const t = setTimeout(() => {
      mapRef.current?.fitToCoordinates(points, { edgePadding: { top: 90, right: 60, bottom: 60, left: 60 }, animated: true });
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.operation.id, data?.people.length]);

  const focusOn = (p: OperationMapPerson) => {
    setSelected(p);
    if (typeof p.latitude === 'number' && typeof p.longitude === 'number') {
      mapRef.current?.animateToRegion({ latitude: p.latitude, longitude: p.longitude, latitudeDelta: 0.004, longitudeDelta: 0.004 }, 400);
    }
  };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
        <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
      </TouchableOpacity>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.title} numberOfLines={1}>Operation Map</Text>
        <Text style={styles.subtitle} numberOfLines={1}>{data?.operation.name || 'Venue, people and incidents'}</Text>
      </View>
      {opId ? (
        <TouchableOpacity onPress={() => refetch()} accessibilityRole="button" accessibilityLabel="Refresh map" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Ionicons name="refresh" size={20} color={theme.colors.primary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );

  // No operation chosen yet.
  if (!opId) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          {choices.length === 0 ? (
            <Text style={styles.empty}>There is no running operation to show on a map.</Text>
          ) : (
            <>
              <Text style={styles.hint}>Which operation?</Text>
              {choices.map((o) => (
                <TouchableOpacity key={o.id} style={styles.choice} onPress={() => setChosen(o.id)} accessibilityRole="button" accessibilityLabel={`Open map for ${o.name}`}>
                  <Ionicons name="layers" size={18} color={theme.colors.primary} />
                  <Text style={styles.choiceText}>{o.name}</Text>
                  <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              ))}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <ActivityIndicator style={{ marginTop: 60 }} color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  if (isError || !data) {
    const msg = (error as any)?.data?.message || 'Could not load the map.';
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <Text style={styles.empty}>{msg}</Text>
        <TouchableOpacity onPress={() => refetch()} accessibilityRole="button"><Text style={[styles.empty, { color: theme.colors.primary, fontWeight: '700' }]}>Try again</Text></TouchableOpacity>
      </SafeAreaView>
    );
  }

  const venue = data.operation;
  const hasVenue = venue.venue_latitude != null && venue.venue_longitude != null;

  return (
    <SafeAreaView style={styles.container}>
      {header}

      <View style={styles.filterRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
          {[{ id: 'all', label: `Everyone · ${people.length}` }, { id: 'online', label: `Online · ${people.filter((p) => p.online).length}` }, ...roles.map((r) => ({ id: r, label: roleLabel(r) }))].map((f) => (
            <TouchableOpacity
              key={f.id}
              onPress={() => setRoleFilter(f.id)}
              style={[styles.chip, roleFilter === f.id && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
              accessibilityRole="button"
              accessibilityState={{ selected: roleFilter === f.id }}
              accessibilityLabel={f.label}
            >
              <Text style={[styles.chipText, roleFilter === f.id && { color: theme.colors.white }]}>{f.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {canSeeTrails && (
        <View style={styles.findBox}>
          <View style={styles.findRow}>
            <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
            <TextInput
              value={findText}
              onChangeText={(t) => { setFindText(t); if (!t.trim()) { setFindQuery(''); setFoundPin(null); } }}
              onSubmitEditing={() => setFindQuery(findText.trim())}
              placeholder="Where is...? Type a name"
              placeholderTextColor={theme.colors.textSecondary}
              returnKeyType="search"
              autoCapitalize="none"
              style={styles.findInput}
              accessibilityLabel="Search for a person by name"
            />
            <TouchableOpacity
              onPress={() => setFindQuery(findText.trim())}
              disabled={findText.trim().length < 2}
              accessibilityRole="button"
              accessibilityLabel="Search"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={findText.trim().length < 2 && { opacity: 0.4 }}
            >
              <Text style={styles.findGo}>Find</Text>
            </TouchableOpacity>
          </View>
          {findQuery ? (
            findLoading ? (
              <ActivityIndicator style={{ marginVertical: 8 }} color={theme.colors.primary} />
            ) : findError ? (
              <Text style={styles.findNote}>{(findErr as any)?.data?.message || 'Could not search. Please try again.'}</Text>
            ) : (found ?? []).length === 0 ? (
              <Text style={styles.findNote}>Nobody found with that name among the people you can see.</Text>
            ) : (
              <ScrollView style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled">
                {(found ?? []).map((f) => (
                  <View key={f.user_id} style={styles.findResult}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.findName}>
                        {f.name} <Text style={{ color: f.online ? '#10B981' : theme.colors.textSecondary }}>{f.online ? '● online' : '○ offline'}</Text>
                      </Text>
                      <Text style={styles.findMeta}>
                        {f.role ? roleLabel(f.role) : 'Not on a running operation'}{f.operation_name ? ` · ${f.operation_name}` : ''}
                      </Text>
                      {f.has_position ? (
                        <Text style={[styles.findMeta, f.stale && { color: theme.colors.warning, fontWeight: '700' }]}>
                          {f.address || 'Address not known'} · {timeAgo(f.last_seen_at)}{f.stale ? ' (old position)' : ''}
                        </Text>
                      ) : (
                        <Text style={styles.findMeta}>No position known yet.</Text>
                      )}
                    </View>
                    {f.has_position && (
                      <TouchableOpacity onPress={() => showFoundOnMap(f)} accessibilityRole="button" accessibilityLabel={`Show ${f.name} on the map`} style={styles.findShow}>
                        <Text style={styles.findShowText}>Show on map</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </ScrollView>
            )
          ) : null}
        </View>
      )}
      <View style={styles.mapWrap}>
        <MapView
          ref={mapRef}
          onRegionChangeComplete={(r) => setZoom({ latitudeDelta: r.latitudeDelta, longitudeDelta: r.longitudeDelta })}
          provider={PROVIDER_GOOGLE}
          style={StyleSheet.absoluteFill}
          mapType="hybrid"
          initialRegion={{
            latitude: venue.venue_latitude ?? 9.0765,
            longitude: venue.venue_longitude ?? 7.3986,
            latitudeDelta: 0.02,
            longitudeDelta: 0.02,
          }}
        >
          {hasVenue && (
            <>
              <Circle
                center={{ latitude: venue.venue_latitude as number, longitude: venue.venue_longitude as number }}
                radius={venue.venue_radius_m || 150}
                strokeColor={theme.colors.primary}
                strokeWidth={2}
                fillColor={`${theme.colors.primary}26`}
              />
              <Marker coordinate={{ latitude: venue.venue_latitude as number, longitude: venue.venue_longitude as number }} title={venue.venue || venue.name} pinColor={theme.colors.primary} />
            </>
          )}
          {groups.map((g) => g.items.length === 1
            ? <PersonPin key={g.items[0].user_id} person={g.items[0]} trackChanges={trackChanges} />
            : <GroupPin key={`g-${g.items.map((p) => p.user_id).join('-')}`} count={g.items.length} latitude={g.latitude} longitude={g.longitude} trackChanges={trackChanges} onPress={() => openGroup(g)} />)}
          {trailFor && trailLine.length > 1 && (
            <>
              <Polyline coordinates={trailLine} strokeColor={roleColor(trailFor.role)} strokeWidth={4} />
              {(trail?.points ?? []).filter((_, idx, arr) => arr.length <= 40 || idx % Math.ceil(arr.length / 40) === 0 || idx === arr.length - 1).map((pt) => (
                <Marker key={`tp-${pt.at}`} coordinate={{ latitude: pt.latitude, longitude: pt.longitude }} title={fmtTime(pt.at)} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: roleColor(trailFor.role) }} />
                </Marker>
              ))}
            </>
          )}
          {foundPin && foundPin.latitude != null && foundPin.longitude != null && (
            <Marker
              coordinate={{ latitude: foundPin.latitude, longitude: foundPin.longitude }}
              title={foundPin.name}
              description={foundPin.minutes_ago != null ? timeAgo(foundPin.last_seen_at) : undefined}
              pinColor="#2563EB"
            />
          )}
          {data.incidents.map((i) => (
            <Marker
              key={`inc-${i.id}`}
              coordinate={{ latitude: i.latitude, longitude: i.longitude }}
              title={`${i.type} · ${i.severity}`}
              description={`${i.status}${i.address ? ` · ${i.address}` : ''}`}
              pinColor={i.severity === 'critical' ? '#DC2626' : '#F59E0B'}
              onPress={() => { setSelectedIncident(i); setSelected(null); }}
            />
          ))}
        </MapView>
        {!hasVenue && (
          <View style={styles.noPin}>
            <Text style={styles.noPinText}>No venue location set for this operation. Admin can add one when editing it.</Text>
          </View>
        )}
      </View>

      <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: 30 }}>
        {selectedIncident && (
          <View style={[styles.card, { borderColor: '#DC2626' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[styles.cardName, { flex: 1 }]}>{selectedIncident.type} · {selectedIncident.severity}</Text>
              <TouchableOpacity onPress={() => setSelectedIncident(null)} accessibilityRole="button" accessibilityLabel="Close incident">
                <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.cardLine}>{selectedIncident.status}{selectedIncident.address ? ` · ${selectedIncident.address}` : ''}</Text>
            <Text style={[styles.cardName, { fontSize: 14, marginTop: 8 }]}>Who is closest?</Text>
            {nearestLoading && !nearest ? <ActivityIndicator color={theme.colors.primary} /> : null}
            {nearestError ? <Text style={styles.cardLine}>Only Admin, M&E, the Gideon and team leads of this operation can see this.</Text> : null}
            {nearest && nearest.responders.length === 0 && (
              <Text style={styles.cardLine}>Nobody checked in has reported a position in the last 15 minutes.</Text>
            )}
            {nearest?.responders.map((r) => (
              <View key={r.user_id} style={styles.responderRow}>
                <View style={[styles.rowDot, { backgroundColor: roleColor(r.role), borderColor: r.online ? '#10B981' : '#94A3B8' }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName}>{r.name}{r.is_lead ? ' ★' : ''}</Text>
                  <Text style={styles.rowSub}>
                    {roleLabel(r.role)} · {formatDistance(r.distance_m)} away · {r.online ? 'Online' : `seen ${r.minutes_ago < 1 ? 'just now' : `${r.minutes_ago} min ago`}`}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.messageBtn}
                  onPress={() => router.push({ pathname: '/(app)/chat', params: { startUserId: String(r.user_id) } })}
                  accessibilityRole="button"
                  accessibilityLabel={`Message ${r.name}`}
                >
                  <Ionicons name="chatbubble-ellipses-outline" size={16} color={theme.colors.primary} />
                  <Text style={styles.messageBtnText}>Message</Text>
                </TouchableOpacity>
              </View>
            ))}
            {nearest && nearest.no_recent_position > 0 && (
              <Text style={styles.rowSub}>{nearest.no_recent_position} checked-in {nearest.no_recent_position === 1 ? 'person has' : 'people have'} no recent position and {nearest.no_recent_position === 1 ? 'is' : 'are'} not listed.</Text>
            )}
            <Text style={styles.rowSub}>Straight-line distance, not by road.</Text>
          </View>
        )}

        {selectedGroup && (
          <View style={[styles.card, { borderColor: theme.colors.primary }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[styles.cardName, { flex: 1 }]}>{selectedGroup.length} people close together</Text>
              <TouchableOpacity onPress={() => setSelectedGroup(null)} accessibilityRole="button" accessibilityLabel="Close group">
                <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>
            {selectedGroup.map((p) => (
              <TouchableOpacity key={p.user_id} style={styles.responderRow} onPress={() => { setSelectedGroup(null); focusOn(p); }} accessibilityRole="button" accessibilityLabel={`Show ${p.name}`}>
                <View style={[styles.rowDot, { backgroundColor: roleColor(p.role), borderColor: p.online ? '#10B981' : '#94A3B8' }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName}>{p.name}{p.is_lead ? ' ★' : ''}</Text>
                  <Text style={styles.rowSub}>{roleLabel(p.role)} · {p.online ? 'Online' : 'Offline'}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {trailFor && (
          <View style={[styles.card, { borderColor: roleColor(trailFor.role) }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[styles.cardName, { flex: 1 }]}>Trail · {trailFor.name}</Text>
              <TouchableOpacity onPress={() => setTrailFor(null)} accessibilityRole="button" accessibilityLabel="Hide trail">
                <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              {[{ m: 0, label: 'Since check-in' }, { m: 120, label: 'Last 2 h' }, { m: 30, label: 'Last 30 min' }].map((w) => (
                <TouchableOpacity key={w.m} onPress={() => setTrailMinutes(w.m)}
                  style={[styles.chip, trailMinutes === w.m && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
                  accessibilityRole="button" accessibilityState={{ selected: trailMinutes === w.m }}>
                  <Text style={[styles.chipText, trailMinutes === w.m && { color: theme.colors.white }]}>{w.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {trailLoading && !trail ? <ActivityIndicator color={theme.colors.primary} /> : null}
            {trailError ? <Text style={styles.cardLine}>{(trailErr as any)?.data?.message || 'Could not load the trail.'}</Text> : null}
            {trail && trail.points.length < 2 && (
              <Text style={styles.cardLine}>Not enough movement saved yet to draw a path{trail.points.length === 1 ? ` (only the spot at ${fmtTime(trail.points[0].at)})` : ''}.</Text>
            )}
            {trail && trail.points.length >= 2 && (
              <Text style={styles.cardLine}>
                {fmtTime(trail.points[0].at)} to {fmtTime(trail.points[trail.points.length - 1].at)} · {formatDistance(trail.length_m)} walked{trail.checked_out ? ' · checked out' : ''} · tap a dot for its time
              </Text>
            )}
          </View>
        )}

        {selected && (
          <View style={[styles.card, { borderColor: roleColor(selected.role) }]}>
            <Text style={styles.cardName}>{selected.name}{selected.is_lead ? ' ★ team lead' : ''}</Text>
            <Text style={styles.cardLine}>{roleLabel(selected.role)} · {selected.online ? 'Online now' : `Last seen ${timeAgo(selected.last_seen_at)}`}</Text>
            {canSeeTrails && selected.checked_in && (
              <TouchableOpacity style={[styles.messageBtn, { alignSelf: 'flex-start', marginTop: 6 }]} onPress={() => { setTrailFor(selected); setTrailMinutes(0); }} accessibilityRole="button" accessibilityLabel={`Show trail of ${selected.name}`}>
                <Ionicons name="footsteps-outline" size={16} color={theme.colors.primary} />
                <Text style={styles.messageBtnText}>Show trail</Text>
              </TouchableOpacity>
            )}
            {selected.address ? <Text style={styles.cardLine}>{selected.address}</Text> : null}
            {selected.distance_now_m != null && <Text style={styles.cardLine}>{formatDistance(selected.distance_now_m)} from venue now</Text>}
            <Text style={styles.cardLine}>
              {selected.checked_in
                ? `Checked in${selected.in_distance_m != null ? ` ${formatDistance(selected.in_distance_m)} from venue${selected.in_outside_venue ? ' (outside the area)' : ''}` : ''}${selected.checked_out ? ' · checked out' : ''}`
                : 'Not checked in today'}
            </Text>
          </View>
        )}

        <View style={styles.legend}>
          {roles.map((r) => (
            <View key={r} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: roleColor(r) }]} />
              <Text style={styles.legendText}>{roleLabel(r)}</Text>
            </View>
          ))}
          <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#64748B', borderWidth: 2, borderColor: '#10B981' }]} /><Text style={styles.legendText}>Online</Text></View>
          <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#64748B', borderWidth: 2, borderColor: '#94A3B8' }]} /><Text style={styles.legendText}>Offline</Text></View>
          <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#DC2626' }]} /><Text style={styles.legendText}>Incident</Text></View>
          <Text style={styles.legendText}>★ team lead · a number is a group, tap to open it</Text>
        </View>

        <Text style={styles.privacy}>Admin, M&E and the operation&apos;s Gideon see everybody here. Team leads see their own team. Everyone else sees only themselves.</Text>

        {data.incidents.length > 0 && (
          <>
            <Text style={styles.listTitle}>{data.incidents.length} incident{data.incidents.length === 1 ? '' : 's'}</Text>
            {data.incidents.map((i) => (
              <TouchableOpacity key={`irow-${i.id}`} style={styles.row} onPress={() => { setSelectedIncident(i); setSelected(null); }} accessibilityRole="button" accessibilityLabel={`Who is closest to the ${i.type} incident`}>
                <View style={[styles.rowDot, { backgroundColor: i.severity === 'critical' ? '#DC2626' : '#F59E0B', borderColor: '#FFFFFF' }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName}>{i.type} · {i.severity}</Text>
                  <Text style={styles.rowSub}>{i.status}{i.address ? ` · ${i.address}` : ''} · tap to see who is closest</Text>
                </View>
              </TouchableOpacity>
            ))}
          </>
        )}

        <Text style={styles.listTitle}>{shown.length} {shown.length === 1 ? 'person' : 'people'}{data.incidents.length ? ` · ${data.incidents.length} incident${data.incidents.length === 1 ? '' : 's'} on the map` : ''}</Text>
        {shown.map((p) => (
          <TouchableOpacity key={p.user_id} style={styles.row} onPress={() => focusOn(p)} accessibilityRole="button" accessibilityLabel={`Show ${p.name} on the map`}>
            <View style={[styles.rowDot, { backgroundColor: roleColor(p.role), borderColor: p.online ? '#10B981' : '#94A3B8' }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowName}>{p.name}{p.is_lead ? ' ★' : ''}</Text>
              <Text style={styles.rowSub}>
                {roleLabel(p.role)} · {p.online ? 'Online' : 'Offline'}{p.checked_in ? ' · Checked in' : ''}{p.distance_now_m != null ? ` · ${formatDistance(p.distance_now_m)} away` : ''}
              </Text>
            </View>
            {typeof p.latitude !== 'number' && <Text style={styles.noPos}>no position</Text>}
          </TouchableOpacity>
        ))}
        {shown.length === 0 && <Text style={styles.empty}>No one matches this filter.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
};

const pin = StyleSheet.create({
  wrap: { alignItems: 'center' },
  label: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(15,23,42,0.88)', borderRadius: 10, borderWidth: 1.5, paddingHorizontal: 7, paddingVertical: 3, maxWidth: 150 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  labelText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 3, marginTop: 3 },
  group: { minWidth: 34, height: 34, borderRadius: 17, paddingHorizontal: 6, backgroundColor: 'rgba(79,70,229,0.92)', borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  groupText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
  subtitle: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  hint: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 10 },
  empty: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center', padding: 24 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 10 },
  choiceText: { flex: 1, fontSize: 15, fontWeight: '700', color: theme.colors.text },
  filterRow: { paddingBottom: 8 },
  findBox: { marginHorizontal: 16, marginBottom: 8, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 12, paddingVertical: 4 },
  findRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  findInput: { flex: 1, color: theme.colors.text, paddingVertical: 10, fontSize: 14 },
  findGo: { color: theme.colors.primary, fontWeight: '800', fontSize: 14 },
  findNote: { fontSize: 12, color: theme.colors.textSecondary, paddingVertical: 8 },
  findResult: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.colors.border },
  findName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  findMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 1 },
  findShow: { backgroundColor: theme.colors.primary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  findShowText: { color: theme.colors.white, fontSize: 11, fontWeight: '800' },
  chip: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
  mapWrap: { height: 340, marginHorizontal: 16, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border },
  noPin: { position: 'absolute', left: 8, right: 8, bottom: 8, backgroundColor: 'rgba(15,23,42,0.85)', borderRadius: 10, padding: 8 },
  noPinText: { color: '#FFFFFF', fontSize: 11, textAlign: 'center' },
  list: { flex: 1, paddingHorizontal: 16, marginTop: 12 },
  privacy: { fontSize: 11, color: theme.colors.textSecondary, marginBottom: 10 },
  listTitle: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, color: theme.colors.textSecondary, marginBottom: 8 },
  card: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 2, padding: 14, marginBottom: 12, gap: 3 },
  cardName: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  cardLine: { fontSize: 13, color: theme.colors.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  rowDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 3 },
  rowName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  rowSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  noPos: { fontSize: 11, color: theme.colors.textSecondary },
  legend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 12, height: 12, borderRadius: 6 },
  legendText: { fontSize: 11, color: theme.colors.textSecondary },
  responderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.colors.border },
  messageBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: theme.colors.primary, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5 },
  messageBtnText: { fontSize: 12, fontWeight: '700', color: theme.colors.primary },
});

export default OperationMapScreen;
