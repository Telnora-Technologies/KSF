import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { errText, opsRecordApi, RecGps, RecGpsPerson } from '../../../services/opsRecordApi';
import { distanceText, EmptyState, ErrorState, ExportBar, Spinner, whenText } from './shared';

const COLORS = ['#2563EB', '#DC2626', '#16A34A', '#9333EA', '#EA580C', '#0891B2', '#DB2777', '#4D7C0F'];
const MAX_POINTS = 500;
const inputCls = 'w-full min-h-[44px] px-3 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500';

const gm = (): any => (window as any).google?.maps;

/** Loads the Google map script once (the same key the other Admin maps use). Resolves false if it cannot load. */
function useGoogleMaps(): 'loading' | 'ready' | 'failed' {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(gm() ? 'ready' : 'loading');
  useEffect(() => {
    if (gm()) { setState('ready'); return; }
    const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!key) { setState('failed'); return; }
    let stopped = false;
    const existing = document.getElementById('googleMapsScript');
    if (!existing) {
      (window as any).initOpsRecordMap = () => { if (!stopped) setState('ready'); };
      const s = document.createElement('script');
      s.id = 'googleMapsScript';
      s.src = `https://maps.googleapis.com/maps/api/js?key=${key}&callback=initOpsRecordMap`;
      s.async = true; s.defer = true;
      s.onerror = () => { if (!stopped) setState('failed'); };
      document.head.appendChild(s);
    }
    // Another page may already be loading it: wait for it to appear.
    const t0 = Date.now();
    const timer = window.setInterval(() => {
      if (gm()) { window.clearInterval(timer); if (!stopped) setState('ready'); }
      else if (Date.now() - t0 > 20000) { window.clearInterval(timer); if (!stopped) setState('failed'); }
    }, 300);
    return () => { stopped = true; window.clearInterval(timer); };
  }, []);
  return state;
}

const ms = (iso?: string | null): number => { const t = iso ? new Date(iso).getTime() : NaN; return isNaN(t) ? 0 : t; };

const RecordGps: React.FC<{ opId: number; retentionDays?: number }> = ({ opId, retentionDays }) => {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<RecGps | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [cursor, setCursor] = useState<number | null>(null); // replay position (ms); null = whole trail
  const [playing, setPlaying] = useState(false);
  const mapState = useGoogleMaps();
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const overlays = useRef<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await opsRecordApi.gps(opId, { from: from || undefined, to: to || undefined }, MAX_POINTS);
      setData(r);
      setPicked((prev) => {
        const ids = new Set(r.people.map((p) => p.person.id));
        const keep = prev.filter((i) => ids.has(i));
        return keep.length ? keep : r.people.length ? [r.people[0].person.id] : [];
      });
      setCursor(null); setPlaying(false);
    } catch (e) { setError(errText(e)); setData(null); }
    finally { setLoading(false); }
  }, [opId, from, to]);
  useEffect(() => { load(); }, [load]);

  const people = useMemo(() => data?.people || [], [data]);
  const shown: RecGpsPerson[] = useMemo(() => people.filter((p) => picked.includes(p.person.id) && p.points.length > 0), [people, picked]);
  const colorOf = (id: number) => COLORS[Math.max(0, people.findIndex((p) => p.person.id === id)) % COLORS.length];

  // The time range of the people on the map, for the replay slider.
  const range = useMemo(() => {
    let lo = Infinity, hi = -Infinity;
    shown.forEach((p) => p.points.forEach((pt) => { const t = ms(pt.at); if (t) { lo = Math.min(lo, t); hi = Math.max(hi, t); } }));
    return lo <= hi ? { lo, hi } : null;
  }, [shown]);

  // Replay: move the position forward a little at a time until the end.
  useEffect(() => {
    if (!playing || !range) return;
    const step = Math.max(1000, (range.hi - range.lo) / 150);
    const timer = window.setInterval(() => {
      setCursor((c) => {
        const next = (c === null || c >= range.hi ? range.lo : c) + step;
        if (next >= range.hi) { setPlaying(false); return range.hi; }
        return next;
      });
    }, 150);
    return () => window.clearInterval(timer);
  }, [playing, range]);

  // Draw the trails.
  useEffect(() => {
    const maps = gm();
    if (mapState !== 'ready' || !maps || !mapEl.current) return;
    if (!mapRef.current) mapRef.current = new maps.Map(mapEl.current, { center: { lat: 9.0596, lng: 7.4855 }, zoom: 12, mapTypeId: 'hybrid' });
    const map = mapRef.current;
    overlays.current.forEach((o) => o.setMap(null));
    overlays.current = [];
    const bounds = new maps.LatLngBounds();
    let any = false;
    shown.forEach((p) => {
      const color = colorOf(p.person.id);
      const pts = p.points.filter((pt) => cursor === null || ms(pt.at) <= cursor);
      const path = pts.map((pt) => ({ lat: Number(pt.lat), lng: Number(pt.lng) }));
      p.points.forEach((pt) => { bounds.extend({ lat: Number(pt.lat), lng: Number(pt.lng) }); any = true; });
      if (path.length === 0) return;
      overlays.current.push(new maps.Polyline({ path, map, strokeColor: color, strokeOpacity: 0.9, strokeWeight: 4 }));
      const mark = (pos: { lat: number; lng: number }, label: string, title: string, fill: string) =>
        overlays.current.push(new maps.Marker({
          position: pos, map, title,
          label: { text: label, color: '#ffffff', fontWeight: 'bold', fontSize: '11px' },
          icon: { path: maps.SymbolPath.CIRCLE, scale: 11, fillColor: fill, fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 2 },
        }));
      mark(path[0], 'S', `${p.person.name}: start`, '#16A34A');
      const last = path[path.length - 1];
      if (path.length > 1 || cursor !== null) mark(last, cursor === null ? 'E' : '•', `${p.person.name}: ${cursor === null ? 'end' : 'now'}`, cursor === null ? '#DC2626' : color);
    });
    if (any && cursor === null) {
      map.fitBounds(bounds);
      const l = maps.event.addListenerOnce(map, 'idle', () => { if (map.getZoom() > 18) map.setZoom(18); });
      overlays.current.push({ setMap: () => maps.event.removeListener(l) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapState, shown, cursor]);

  const toggle = (id: number) => { setPlaying(false); setCursor(null); setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); };

  return (
    <div className="space-y-3">
      <div className="bg-white border border-gray-200 rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-gray-900">
        <label className="text-xs font-semibold text-gray-700">From
          <input type="date" className={`${inputCls} mt-1`} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-xs font-semibold text-gray-700">To
          <input type="date" className={`${inputCls} mt-1`} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      <p className="text-xs text-gray-700">GPS history is kept for {retentionDays || 90} days.{data?.note ? ` ${data.note}` : ''}</p>

      <ExportBar opId={opId} category="gps" filters={{ from: from || undefined, to: to || undefined, person_id: picked.length === 1 ? picked[0] : undefined }} tabLabel="GPS trails" />

      {loading ? <Spinner text="Loading the trails…" />
        : error ? <ErrorState message={error} onRetry={load} />
        : people.length === 0 ? <EmptyState title="Nothing recorded here yet." hint="Trails appear once people share their location during the operation." />
        : (
          <>
            <div className="bg-white border border-gray-200 rounded-2xl divide-y divide-gray-100 text-gray-900">
              <div className="p-3 text-xs font-semibold uppercase tracking-wide text-gray-600">Tick the people to show on the map</div>
              {people.map((p) => (
                <label key={p.person.id} className="flex items-start gap-3 p-3 min-h-[44px] cursor-pointer">
                  <input type="checkbox" className="w-5 h-5 mt-0.5" checked={picked.includes(p.person.id)} onChange={() => toggle(p.person.id)} />
                  <span className="w-3 h-3 rounded-full mt-1.5 flex-shrink-0" style={{ backgroundColor: colorOf(p.person.id) }} aria-hidden="true" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-gray-900">{p.person.name}</span>
                    <span className="block text-xs text-gray-700">
                      {distanceText(p.distance_m)} travelled · {p.point_count} {p.point_count === 1 ? 'point' : 'points'}
                    </span>
                    <span className="block text-xs text-gray-600">First seen {whenText(p.first_at)} · last seen {whenText(p.last_at)}</span>
                  </span>
                </label>
              ))}
            </div>

            {data?.downsampled && <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">Showing a simplified path (about {MAX_POINTS} points per person) so the map stays quick. The downloads hold every point.</p>}

            <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
              {mapState === 'failed' ? (
                <div className="p-6 text-center text-sm text-gray-800">The map could not load here. The distances and times above are still correct, and the GPS download holds every point.</div>
              ) : (
                <div ref={mapEl} className="h-[380px] w-full bg-gray-100" aria-label="Map of the trails" />
              )}
            </div>

            {range && shown.length > 0 && (
              <div className="bg-white border border-gray-200 rounded-2xl p-3 space-y-2 text-gray-900">
                <div className="flex items-center gap-3">
                  <button onClick={() => setPlaying((v) => !v)} className="min-h-[44px] min-w-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold" aria-label={playing ? 'Pause replay' : 'Play replay'}>
                    {playing ? <><Pause className="w-4 h-4" />Pause</> : <><Play className="w-4 h-4" />Play</>}
                  </button>
                  {cursor !== null && (
                    <button onClick={() => { setPlaying(false); setCursor(null); }} className="min-h-[44px] px-3 text-sm font-semibold text-indigo-700">Show the whole trail</button>
                  )}
                </div>
                <input type="range" className="w-full h-8" min={range.lo} max={range.hi} step={Math.max(1, Math.round((range.hi - range.lo) / 500))}
                  value={cursor ?? range.hi} onChange={(e) => { setPlaying(false); setCursor(Number(e.target.value)); }} aria-label="Move through time" />
                <p className="text-xs text-gray-700">{cursor === null ? 'Whole trail shown. Press Play or drag the slider to replay it.' : `Replaying: ${whenText(new Date(cursor).toISOString())}`}</p>
              </div>
            )}
          </>
        )}
    </div>
  );
};

export default RecordGps;
