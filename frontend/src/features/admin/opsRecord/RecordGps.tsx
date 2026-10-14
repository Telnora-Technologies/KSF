import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps'
import { useAppTheme } from '../../../theme/useAppTheme'
import DateField from '../../../components/DateField'
import { errText, opsRecordApi, RecGps, RecGpsPerson } from './opsRecordApi'
import { Centered, ExportBar, distanceText, whenText } from './parts'

const COLORS = ['#2563EB', '#DC2626', '#16A34A', '#9333EA', '#EA580C', '#0891B2', '#DB2777', '#4D7C0F']
const MAX_POINTS = 500
const STEPS = 100 // the replay moves in this many steps

const ms = (iso?: string | null): number => { const t = iso ? new Date(iso).getTime() : NaN; return isNaN(t) ? 0 : t }

// GPS trails: pick people, see their paths on the map with start (S) and end (E) markers, and replay them over time.
const RecordGps: React.FC<{ opId: number; retentionDays?: number }> = ({ opId, retentionDays }) => {
  const theme = useAppTheme()
  const s = useMemo(() => createStyles(theme), [theme])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [data, setData] = useState<RecGps | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [step, setStep] = useState<number | null>(null) // replay position 0..STEPS; null = whole trail
  const [playing, setPlaying] = useState(false)
  const mapRef = useRef<MapView>(null)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const r = await opsRecordApi.gps(opId, { from: from || undefined, to: to || undefined }, MAX_POINTS)
      setData(r)
      setPicked((prev) => {
        const ids = new Set(r.people.map((p) => p.person.id))
        const keep = prev.filter((i) => ids.has(i))
        return keep.length ? keep : r.people.length ? [r.people[0].person.id] : []
      })
      setStep(null); setPlaying(false)
    } catch (e) { setError(errText(e)); setData(null) }
    finally { setLoading(false) }
  }, [opId, from, to])
  useEffect(() => { load() }, [load])

  const people = useMemo(() => data?.people || [], [data])
  const colorOf = (id: number) => COLORS[Math.max(0, people.findIndex((p) => p.person.id === id)) % COLORS.length]
  const shown: RecGpsPerson[] = useMemo(() => people.filter((p) => picked.includes(p.person.id) && p.points.length > 0), [people, picked])

  const range = useMemo(() => {
    let lo = Infinity, hi = -Infinity
    shown.forEach((p) => p.points.forEach((pt) => { const t = ms(pt.at); if (t) { lo = Math.min(lo, t); hi = Math.max(hi, t) } }))
    return lo <= hi ? { lo, hi } : null
  }, [shown])
  const cursor = range && step !== null ? range.lo + ((range.hi - range.lo) * step) / STEPS : null

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => {
      setStep((c) => {
        const next = (c === null || c >= STEPS ? 0 : c) + 1
        if (next >= STEPS) setPlaying(false)
        return Math.min(next, STEPS)
      })
    }, 150)
    return () => clearInterval(timer)
  }, [playing])

  // Fit the map around the chosen trails whenever the choice changes.
  useEffect(() => {
    const all = shown.flatMap((p) => p.points.map((pt) => ({ latitude: Number(pt.lat), longitude: Number(pt.lng) })))
    if (all.length > 0) setTimeout(() => mapRef.current?.fitToCoordinates(all, { edgePadding: { top: 40, right: 40, bottom: 40, left: 40 }, animated: true }), 300)
  }, [shown])

  const toggle = (id: number) => { setPlaying(false); setStep(null); setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])) }
  const pct = step === null ? 100 : (step / STEPS) * 100

  return (
    <View style={{ gap: 12 }}>
      <View style={s.card}>
        <DateField label="From" value={from} onChange={setFrom} maxDate={to || undefined} optional />
        <DateField label="To" value={to} onChange={setTo} minDate={from || undefined} optional />
      </View>

      <Text style={s.muted}>GPS history is kept for {retentionDays || 90} days.{data?.note ? ` ${data.note}` : ''}</Text>

      <ExportBar opId={opId} category="gps" filters={{ from: from || undefined, to: to || undefined, person_id: picked.length === 1 ? picked[0] : undefined }} tabLabel="GPS trails" />

      {loading ? <Centered busy title="Loading the trails…" />
        : error ? <Centered icon="cloud-offline-outline" title={error} action={{ label: 'Try again', onPress: load }} />
        : people.length === 0 ? <Centered icon="navigate-outline" title="Nothing recorded here yet." hint="Trails appear once people share their location during the operation." />
        : (
          <>
            <View style={s.card}>
              <Text style={s.label}>TAP THE PEOPLE TO SHOW ON THE MAP</Text>
              {people.map((p) => {
                const on = picked.includes(p.person.id)
                return (
                  <TouchableOpacity key={p.person.id} style={s.person} onPress={() => toggle(p.person.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={p.person.name}>
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? theme.colors.primary : theme.colors.textSecondary} />
                    <View style={[s.swatch, { backgroundColor: colorOf(p.person.id) }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.name}>{p.person.name}</Text>
                      <Text style={s.sub}>{distanceText(p.distance_m)} travelled · {p.point_count} {p.point_count === 1 ? 'point' : 'points'}</Text>
                      <Text style={s.muted}>First seen {whenText(p.first_at)} · last seen {whenText(p.last_at)}</Text>
                    </View>
                  </TouchableOpacity>
                )
              })}
            </View>

            {data?.downsampled ? <Text style={s.warn}>Showing a simplified path (about {MAX_POINTS} points per person) so the map stays quick. The downloads hold every point.</Text> : null}

            <View style={s.mapCard}>
              <MapView ref={mapRef} provider={PROVIDER_GOOGLE} style={{ flex: 1 }} mapType="hybrid"
                initialRegion={{ latitude: 9.0596, longitude: 7.4855, latitudeDelta: 0.1, longitudeDelta: 0.1 }}>
                {shown.map((p) => {
                  const color = colorOf(p.person.id)
                  const pts = p.points.filter((pt) => cursor === null || ms(pt.at) <= cursor)
                  const path = pts.map((pt) => ({ latitude: Number(pt.lat), longitude: Number(pt.lng) }))
                  if (path.length === 0) return null
                  const last = path[path.length - 1]
                  return (
                    <React.Fragment key={p.person.id}>
                      <Polyline coordinates={path} strokeColor={color} strokeWidth={4} />
                      <Marker coordinate={path[0]} title={`${p.person.name}: start`} pinColor="green" />
                      {(path.length > 1 || cursor !== null) ? <Marker coordinate={last} title={`${p.person.name}: ${cursor === null ? 'end' : 'now'}`} pinColor={cursor === null ? 'red' : color} /> : null}
                    </React.Fragment>
                  )
                })}
              </MapView>
            </View>
            <Text style={s.muted}>Green pin = where the trail starts. Red pin = where it ends.</Text>

            {range && shown.length > 0 ? (
              <View style={s.card}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <TouchableOpacity style={s.ctl} onPress={() => { setPlaying(false); setStep((c) => Math.max(0, (c ?? STEPS) - 5)) }} accessibilityRole="button" accessibilityLabel="Step back">
                    <Ionicons name="play-back" size={18} color={theme.colors.white} />
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.ctl, { flex: 1, flexDirection: 'row', gap: 6 }]} onPress={() => setPlaying((v) => !v)} accessibilityRole="button" accessibilityLabel={playing ? 'Pause replay' : 'Play replay'}>
                    <Ionicons name={playing ? 'pause' : 'play'} size={18} color={theme.colors.white} />
                    <Text style={s.ctlText}>{playing ? 'Pause' : 'Play'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.ctl} onPress={() => { setPlaying(false); setStep((c) => Math.min(STEPS, (c ?? 0) + 5)) }} accessibilityRole="button" accessibilityLabel="Step forward">
                    <Ionicons name="play-forward" size={18} color={theme.colors.white} />
                  </TouchableOpacity>
                </View>
                <View style={s.track}><View style={[s.fill, { width: `${pct}%` }]} /></View>
                <Text style={s.muted}>{cursor === null ? 'Whole trail shown. Press Play to replay it.' : `Replaying: ${whenText(new Date(cursor).toISOString())}`}</Text>
                {cursor !== null ? (
                  <TouchableOpacity style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => { setPlaying(false); setStep(null) }} accessibilityRole="button">
                    <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>Show the whole trail</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </>
        )}
    </View>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 12, gap: 10 },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: theme.colors.textSecondary },
  person: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44, paddingVertical: 4 },
  swatch: { width: 12, height: 12, borderRadius: 6, marginTop: 6 },
  name: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  sub: { fontSize: 12, color: theme.colors.text },
  muted: { fontSize: 12, color: theme.colors.textSecondary },
  warn: { fontSize: 12, fontWeight: '700', color: '#92400E', backgroundColor: '#FEF3C7', borderRadius: 12, padding: 10 },
  mapCard: { height: 360, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border },
  ctl: { minHeight: 44, minWidth: 44, borderRadius: 12, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  ctlText: { color: theme.colors.white, fontWeight: '700' },
  track: { height: 8, borderRadius: 4, backgroundColor: theme.colors.border, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: theme.colors.primary },
})

export default RecordGps
