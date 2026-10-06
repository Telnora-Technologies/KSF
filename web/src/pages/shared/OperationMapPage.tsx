import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Layers, Loader2, MapPin, RefreshCw, Search, X } from 'lucide-react';
import { attendanceApi, operationMapApi, operationsApi, ApiOperationMap, ApiOperationMapPerson, ApiNearestResponders, ApiOperationTrail, ApiFoundPerson } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { formatDistance } from '../../utils/distance';
import { groupNearby } from '../../utils/mapGroups';

// Twin of the phone's OperationMapScreen: one operation on one map - the venue
// circle, every person you may see WITH THEIR NAME on the pin (coloured by role,
// ringed green when their app is open), and the operation's incidents. The server
// decides who each viewer sees. The map itself needs a web Google Maps key
// (VITE_GOOGLE_MAPS_API_KEY); without one the same people appear in the list below,
// each with a link that opens their spot in Google Maps.
const ROLE_COLORS: Record<string, string> = {
  gideon: '#E11D48', surveillance: '#06B6D4', access_control: '#8B5CF6', traffic_unit: '#F59E0B',
  crowd_control: '#F97316', quick_response: '#EF4444', transport_lead: '#3B82F6',
  transport_dispatcher: '#0EA5E9', transport_coordinator: '#22C55E', transport_conductor: '#84CC16',
};
const ROLE_LABELS: Record<string, string> = {
  gideon: 'Gideon', surveillance: 'Surveillance', access_control: 'Access Control', traffic_unit: 'Traffic Unit',
  crowd_control: 'Crowd Control', quick_response: 'Quick Response', transport_lead: 'Transport Lead',
  transport_dispatcher: 'Transport Dispatcher', transport_coordinator: 'Transport Coordinator', transport_conductor: 'Transport Conductor',
};
const roleColor = (r: string) => ROLE_COLORS[r] || '#64748B';
const roleLabel = (r: string) => ROLE_LABELS[r] || r.replace(/_/g, ' ');

const timeAgo = (iso?: string | null) => {
  if (!iso) return 'no position yet';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
};

const escapeXml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c] as string));

// A pin that always shows the person's name: a dark label with the name above a
// coloured dot, drawn as an SVG so no map style or key feature is needed.
const personIcon = (p: ApiOperationMapPerson) => {
  const label = escapeXml((p.name.length > 18 ? `${p.name.split(' ')[0]} ${p.name.split(' ').slice(1).map((w) => w[0]).join('')}.` : p.name) + (p.is_lead ? ' ★' : ''));
  const width = Math.max(60, label.length * 7 + 28);
  const color = roleColor(p.role);
  const ring = p.online ? '#10B981' : '#94A3B8';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="44"><rect x="1" y="1" rx="9" ry="9" width="${width - 2}" height="24" fill="#0F172A" fill-opacity="0.9" stroke="${color}" stroke-width="2"/><circle cx="12" cy="13" r="4" fill="${ring}"/><text x="21" y="17" font-family="Arial,sans-serif" font-size="11" font-weight="700" fill="#FFFFFF">${label}</text><circle cx="${width / 2}" cy="35" r="6" fill="${color}" stroke="${ring}" stroke-width="3"/></svg>`;
  return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, width, height: 44 };
};

const OperationMapPage: React.FC = () => {
  const { user } = useAuth();
  const seesAll = user?.selectedRole === 'admin' || user?.selectedRole === 'monitoring_evaluation';
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const [choices, setChoices] = useState<{ id: number; name: string }[]>([]);
  const [opId, setOpId] = useState<number | null>(null);
  const [data, setData] = useState<ApiOperationMap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState<ApiOperationMapPerson | null>(null);
  const [selectedIncident, setSelectedIncident] = useState<ApiOperationMap['incidents'][number] | null>(null);
  const [nearest, setNearest] = useState<ApiNearestResponders | null>(null);
  const [nearestError, setNearestError] = useState<string | null>(null);
  // Movement trail of the chosen person (Admin, M&E, the operation's Gideon and its
  // team leads only - the server enforces it; the button is only offered to them).
  const [trailFor, setTrailFor] = useState<ApiOperationMapPerson | null>(null);
  const [trailMinutes, setTrailMinutes] = useState(0); // 0 = since check-in
  const [trail, setTrail] = useState<ApiOperationTrail | null>(null);
  const [trailError, setTrailError] = useState<string | null>(null);
  // Zoom level of the map (so close-together people can be grouped) and the group opened by a click.
  const [zoomLevel, setZoomLevel] = useState(15);
  const [selectedGroup, setSelectedGroup] = useState<ApiOperationMapPerson[] | null>(null);
  const lastFit = useRef('');
  const mapDiv = useRef<HTMLDivElement>(null);
  const mapObj = useRef<any>(null);
  const overlays = useRef<any[]>([]);

  // Which operations can be shown: all running ones for Admin/M&E, else the ones I am on.
  useEffect(() => {
    (async () => {
      try {
        if (seesAll) {
          const res = await operationsApi.getAllOperations();
          const list = (res.success && Array.isArray(res.data) ? res.data : [])
            .filter((o: any) => (o.status || '').toLowerCase() === 'active')
            .map((o: any) => ({ id: o.id, name: o.name }));
          setChoices(list);
          if (list.length === 1) setOpId(list[0].id);
        } else {
          const res = await attendanceApi.getMine();
          const list = res.success ? res.data.operations ?? [] : [];
          setChoices(list);
          if (list.length === 1) setOpId(list[0].id);
        }
      } catch (e: any) {
        setError(e?.message || 'Could not load operations.');
      } finally {
        setLoading(false);
      }
    })();
  }, [seesAll]);

  const load = async (id: number) => {
    setError(null);
    try {
      const res = await operationMapApi.get(id);
      if (!res.success) throw new Error(res.message || 'Could not load the map.');
      setData(res.data);
    } catch (e: any) {
      setError(e?.message || 'Could not load the map.');
    }
  };
  useEffect(() => {
    if (!opId) return;
    setData(null);
    load(opId);
    const t = window.setInterval(() => load(opId), 30000);
    return () => window.clearInterval(t);
  }, [opId]);

  // Who is closest to the chosen incident; refreshed every 30 s while it is open.
  // The server only answers Admin, M&E, the operation's Gideon and its team leads.
  useEffect(() => {
    if (!selectedIncident) { setNearest(null); setNearestError(null); return; }
    let cancelled = false;
    const run = async () => {
      try {
        const res = await operationMapApi.nearest(selectedIncident.id);
        if (cancelled) return;
        if (!res.success) throw new Error(res.message || 'Could not load.');
        setNearest(res.data);
        setNearestError(null);
      } catch (e: any) {
        if (!cancelled) setNearestError(e?.message || 'Could not work out who is closest.');
      }
    };
    setNearest(null);
    run();
    const t = window.setInterval(run, 30000);
    return () => { cancelled = true; window.clearInterval(t); };
  }, [selectedIncident?.id]);

  useEffect(() => {
    if (!trailFor || !opId) { setTrail(null); setTrailError(null); return; }
    let cancelled = false;
    const run = async () => {
      try {
        const res = await operationMapApi.trail(opId, trailFor.user_id, trailMinutes);
        if (cancelled) return;
        if (!res.success) throw new Error(res.message || 'Could not load the trail.');
        setTrail(res.data);
        setTrailError(null);
      } catch (e: any) {
        if (!cancelled) setTrailError(e?.message || 'Could not load the trail.');
      }
    };
    setTrail(null);
    run();
    const t = window.setInterval(run, 30000);
    return () => { cancelled = true; window.clearInterval(t); };
  }, [trailFor?.user_id, trailMinutes, opId]);

  // "Where is...?": type a name, get the last known position. The server limits the
  // answer to the people this person may see (and refuses everyone else).
  const [findText, setFindText] = useState('');
  const [found, setFound] = useState<ApiFoundPerson[] | null>(null);
  const [findLoading, setFindLoading] = useState(false);
  const [findError, setFindError] = useState<string | null>(null);
  const [foundPin, setFoundPin] = useState<ApiFoundPerson | null>(null);
  const runFind = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = findText.trim();
    if (q.length < 2) return;
    setFindLoading(true);
    setFindError(null);
    try {
      const res = await operationMapApi.find(q);
      setFound(res.success ? res.data || [] : []);
    } catch (err) {
      setFound(null);
      setFindError(err instanceof Error ? err.message : 'Could not search. Please try again.');
    } finally {
      setFindLoading(false);
    }
  };
  const showFoundOnMap = (f: ApiFoundPerson) => {
    if (f.latitude == null || f.longitude == null) return;
    setFoundPin(f);
    if (mapObj.current) {
      mapObj.current.panTo({ lat: f.latitude, lng: f.longitude });
      mapObj.current.setZoom(17);
    }
  };
  const foundAge = (f: ApiFoundPerson) => {
    const m = f.minutes_ago;
    if (m == null) return 'no position yet';
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.floor(m / 60);
    return h < 24 ? h + ' h ago' : Math.floor(h / 24) + ' d ago';
  };

  const people = data?.people ?? [];
  const myEntry = people.find((p) => String(p.user_id) === String(user?.id));
  const canSeeTrails = seesAll || Boolean(myEntry && (myEntry.is_lead || myEntry.role === 'gideon'));
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const roles = useMemo(() => Array.from(new Set(people.map((p) => p.role))), [people]);
  const shown = people.filter((p) => (filter === 'all' ? true : filter === 'online' ? p.online : p.role === filter));

  // Load the Google Maps script once (only when a key exists).
  const [mapsReady, setMapsReady] = useState<boolean>(Boolean((window as any).google?.maps));
  useEffect(() => {
    if (!apiKey || mapsReady) return;
    const w = window as any;
    if (w.google?.maps) { setMapsReady(true); return; }
    let script = document.getElementById('googleMapsScript') as HTMLScriptElement | null;
    const done = () => setMapsReady(true);
    if (!script) {
      script = document.createElement('script');
      script.id = 'googleMapsScript';
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}`;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', done);
    return () => script?.removeEventListener('load', done);
  }, [apiKey, mapsReady]);

  // Draw the venue circle, names and incidents.
  useEffect(() => {
    const w = window as any;
    if (!mapsReady || !data || !mapDiv.current || !w.google?.maps) return;
    const g = w.google.maps;
    // The map box is removed while an error shows and a new one appears afterwards;
    // a map still attached to the old box would draw on something nobody can see.
    if (mapObj.current && mapObj.current.getDiv() !== mapDiv.current) {
      mapObj.current = null;
      overlays.current = [];
      lastFit.current = '';
    }
    const venue = data.operation;
    const hasVenue = venue.venue_latitude != null && venue.venue_longitude != null;
    if (!mapObj.current) {
      mapObj.current = new g.Map(mapDiv.current, {
        center: { lat: venue.venue_latitude ?? 9.0765, lng: venue.venue_longitude ?? 7.3986 },
        zoom: 15,
        mapTypeId: 'hybrid',
      });
      mapObj.current.addListener('idle', () => setZoomLevel(mapObj.current.getZoom()));
    }
    overlays.current.forEach((o) => o.setMap(null));
    overlays.current = [];
    const bounds = new g.LatLngBounds();
    if (hasVenue) {
      const center = { lat: venue.venue_latitude as number, lng: venue.venue_longitude as number };
      overlays.current.push(new g.Circle({ map: mapObj.current, center, radius: venue.venue_radius_m || 150, strokeColor: '#4F46E5', strokeWeight: 2, fillColor: '#4F46E5', fillOpacity: 0.15 }));
      overlays.current.push(new g.Marker({ map: mapObj.current, position: center, title: venue.venue || venue.name }));
      bounds.extend(center);
    }
    // People who would overlap at this zoom become one numbered bubble; zoomed right
    // in, everyone gets their own named pin.
    const located = shown.filter((p) => typeof p.latitude === 'number' && typeof p.longitude === 'number') as (ApiOperationMapPerson & { latitude: number; longitude: number })[];
    const degPerPx = 360 / (256 * Math.pow(2, zoomLevel));
    const groups = zoomLevel >= 19
      ? located.map((p) => ({ items: [p], latitude: p.latitude, longitude: p.longitude }))
      : groupNearby(located, 70 * degPerPx * 0.75, 90 * degPerPx);
    groups.forEach((grp) => {
      grp.items.forEach((p) => bounds.extend({ lat: p.latitude, lng: p.longitude }));
      if (grp.items.length > 1) {
        const gm = new g.Marker({
          map: mapObj.current,
          position: { lat: grp.latitude, lng: grp.longitude },
          title: `${grp.items.length} people close together`,
          label: { text: String(grp.items.length), color: '#FFFFFF', fontWeight: '800', fontSize: '13px' },
          icon: { path: g.SymbolPath.CIRCLE, scale: 17, fillColor: '#4F46E5', fillOpacity: 0.92, strokeColor: '#FFFFFF', strokeWeight: 3 },
        });
        gm.addListener('click', () => {
          setSelectedGroup(grp.items);
          setSelected(null);
          const gb = new g.LatLngBounds();
          grp.items.forEach((p) => gb.extend({ lat: p.latitude, lng: p.longitude }));
          mapObj.current.fitBounds(gb, 80);
        });
        overlays.current.push(gm);
        return;
      }
      const p = grp.items[0];
      const icon = personIcon(p);
      const m = new g.Marker({
        map: mapObj.current,
        position: { lat: p.latitude, lng: p.longitude },
        title: p.name,
        icon: { url: icon.url, scaledSize: new g.Size(icon.width, icon.height), anchor: new g.Point(icon.width / 2, 35) },
      });
      m.addListener('click', () => setSelected(p));
      overlays.current.push(m);
    });
    if (foundPin && foundPin.latitude != null && foundPin.longitude != null) {
      overlays.current.push(new g.Marker({
        map: mapObj.current,
        position: { lat: foundPin.latitude, lng: foundPin.longitude },
        title: foundPin.name + ' - ' + foundAge(foundPin),
        icon: { path: g.SymbolPath.CIRCLE, scale: 9, fillColor: '#2563EB', fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 3 },
      }));
    }
    data.incidents.forEach((i) => {
      const m = new g.Marker({ map: mapObj.current, position: { lat: i.latitude, lng: i.longitude }, title: `${i.type} - ${i.severity}`, label: '!' });
      m.addListener('click', () => { setSelectedIncident(i); setSelected(null); });
      overlays.current.push(m);
      bounds.extend({ lat: i.latitude, lng: i.longitude });
    });
    // Only draw a trail that belongs to the person chosen (the previous person's
    // path can still be in state for one render after a new choice).
    if (trailFor && trail && trail.user_id === trailFor.user_id && trail.points.length > 1) {
      const path = trail.points.map((pt) => ({ lat: pt.latitude, lng: pt.longitude }));
      overlays.current.push(new g.Polyline({ map: mapObj.current, path, strokeColor: roleColor(trailFor.role), strokeWeight: 4 }));
      const step = Math.ceil(trail.points.length / 40);
      trail.points.forEach((pt, idx) => {
        if (trail.points.length > 40 && idx % step !== 0 && idx !== trail.points.length - 1) return;
        overlays.current.push(new g.Marker({
          map: mapObj.current, position: { lat: pt.latitude, lng: pt.longitude }, title: fmtTime(pt.at),
          icon: { path: g.SymbolPath.CIRCLE, scale: 5, fillColor: '#FFFFFF', fillOpacity: 1, strokeColor: roleColor(trailFor.role), strokeWeight: 2 },
        }));
      });
      // Frame the path once per trail choice (not on every refresh or zoom).
      const trailKey = `trail|${trailFor.user_id}|${trailMinutes}`;
      if (lastFit.current !== trailKey) {
        lastFit.current = trailKey;
        const tb = new g.LatLngBounds();
        path.forEach((pt) => tb.extend(pt));
        mapObj.current.fitBounds(tb, 60);
      }
      return;
    }
    // Frame everything once per operation / filter - never on a refresh or a zoom,
    // so the viewer's own zoom and position are left alone.
    const fitKey = `all|${opId}|${filter}`;
    if (!bounds.isEmpty() && lastFit.current !== fitKey) {
      lastFit.current = fitKey;
      mapObj.current.fitBounds(bounds, 60);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapsReady, data, filter, trail, trailFor, zoomLevel, foundPin]);

  if (loading) return <div className="flex justify-center p-16"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>;

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-4">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center"><MapPin className="w-5 h-5 text-gray-700" /></span>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">Operation Map</h1>
          <p className="text-sm text-gray-600">{data?.operation.name || 'Venue, people and incidents'}</p>
        </div>
        {opId && <button onClick={() => load(opId)} aria-label="Refresh map" className="p-2 rounded-lg hover:bg-gray-100"><RefreshCw className="w-5 h-5 text-indigo-600" /></button>}
      </div>

      {!opId ? (
        choices.length === 0 ? (
          <div className="text-center text-sm text-gray-500 py-16 bg-white rounded-lg border border-gray-200">There is no running operation to show on a map.</div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-gray-600">Which operation?</p>
            {choices.map((o) => (
              <button key={o.id} onClick={() => setOpId(o.id)} className="w-full flex items-center gap-3 text-left bg-white border border-gray-200 rounded-xl p-4 hover:border-gray-300">
                <Layers className="w-5 h-5 text-indigo-600" /> <span className="font-bold text-gray-900">{o.name}</span>
              </button>
            ))}
          </div>
        )
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : !data ? (
        <div className="flex justify-center p-16"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>
      ) : (
        <>
          {canSeeTrails && (
            <div className="bg-white rounded-xl border border-gray-200 p-3 space-y-2">
              <form onSubmit={runFind} className="flex items-center gap-2">
                <Search className="w-4 h-4 text-gray-400 flex-shrink-0" />
                <input
                  value={findText}
                  onChange={(e) => { setFindText(e.target.value); if (!e.target.value.trim()) { setFound(null); setFoundPin(null); setFindError(null); } }}
                  placeholder="Where is...? Type a name"
                  aria-label="Search for a person by name"
                  className="flex-1 text-sm focus:outline-none"
                />
                <button type="submit" disabled={findText.trim().length < 2 || findLoading} className="text-sm font-extrabold text-indigo-600 disabled:opacity-40">Find</button>
              </form>
              {findLoading && <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />}
              {findError && <p className="text-xs text-gray-600">{findError}</p>}
              {found && !findLoading && found.length === 0 && (
                <p className="text-xs text-gray-600">Nobody found with that name among the people you can see.</p>
              )}
              {found && found.length > 0 && (
                <div className="max-h-56 overflow-y-auto divide-y divide-gray-100">
                  {found.map((f) => (
                    <div key={f.user_id} className="py-2 flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-bold text-gray-900">
                          {f.name} <span className={f.online ? 'text-emerald-600 font-semibold' : 'text-gray-400 font-semibold'}>{f.online ? '● online' : '○ offline'}</span>
                        </div>
                        <div className="text-xs text-gray-500">{f.role ? roleLabel(f.role) : 'Not on a running operation'}{f.operation_name ? ' · ' + f.operation_name : ''}</div>
                        {f.has_position ? (
                          <div className={`text-xs ${f.stale ? 'text-amber-600 font-bold' : 'text-gray-500'}`}>
                            {f.address || 'Address not known'} · {foundAge(f)}{f.stale ? ' (old position)' : ''}
                          </div>
                        ) : (
                          <div className="text-xs text-gray-500">No position known yet.</div>
                        )}
                      </div>
                      {f.has_position && (
                        apiKey ? (
                          <button onClick={() => showFoundOnMap(f)} className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-extrabold">Show on map</button>
                        ) : (
                          <a href={'https://www.google.com/maps?q=' + f.latitude + ',' + f.longitude} target="_blank" rel="noreferrer" className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-extrabold">Open in Google Maps</a>
                        )
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {[{ id: 'all', label: `Everyone · ${people.length}` }, { id: 'online', label: `Online · ${people.filter((p) => p.online).length}` }, ...roles.map((r) => ({ id: r, label: roleLabel(r) }))].map((f) => (
              <button key={f.id} onClick={() => setFilter(f.id)}
                className={`px-3 py-1.5 rounded-full border text-xs font-bold ${filter === f.id ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 text-gray-800'}`}>{f.label}</button>
            ))}
          </div>

          {apiKey ? (
            <div ref={mapDiv} className="w-full h-[420px] rounded-xl border border-gray-200 bg-gray-100" />
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-sm p-4">
              The map view needs a web Google Maps key, which has not been set up yet. The people below are the same ones the map will show, and each has a link that opens their spot in Google Maps.
            </div>
          )}
          {data.operation.venue_latitude == null && (
            <p className="text-xs text-gray-500">No venue location is set for this operation. Admin can add one when editing it.</p>
          )}

          {selectedGroup && (
            <div className="bg-white rounded-xl border-2 border-indigo-600 p-4 space-y-1">
              <div className="flex items-center">
                <div className="flex-1 font-extrabold text-gray-900">{selectedGroup.length} people close together</div>
                <button onClick={() => setSelectedGroup(null)} aria-label="Close group" className="p-1 rounded hover:bg-gray-100"><X className="w-4 h-4 text-gray-500" /></button>
              </div>
              {selectedGroup.map((p) => (
                <div key={p.user_id} className="flex items-center gap-3 py-2 border-t border-gray-100 cursor-pointer hover:bg-gray-50" onClick={() => { setSelectedGroup(null); setSelected(p); }}>
                  <span className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: roleColor(p.role), border: `3px solid ${p.online ? '#10B981' : '#94A3B8'}` }} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-gray-900">{p.name}{p.is_lead ? ' ★' : ''}</div>
                    <div className="text-xs text-gray-500">{roleLabel(p.role)} · {p.online ? 'Online' : 'Offline'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {trailFor && (
            <div className="bg-white rounded-xl border-2 p-4 space-y-2" style={{ borderColor: roleColor(trailFor.role) }}>
              <div className="flex items-center">
                <div className="flex-1 font-extrabold text-gray-900">Trail · {trailFor.name}</div>
                <button onClick={() => setTrailFor(null)} aria-label="Hide trail" className="p-1 rounded hover:bg-gray-100"><X className="w-4 h-4 text-gray-500" /></button>
              </div>
              <div className="flex flex-wrap gap-2">
                {[{ m: 0, label: 'Since check-in' }, { m: 120, label: 'Last 2 h' }, { m: 30, label: 'Last 30 min' }].map((w) => (
                  <button key={w.m} onClick={() => setTrailMinutes(w.m)}
                    className={`px-3 py-1.5 rounded-full border text-xs font-bold ${trailMinutes === w.m ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 text-gray-800'}`}>{w.label}</button>
                ))}
              </div>
              {!trail && !trailError && <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />}
              {trailError && <div className="text-sm text-gray-600">{trailError}</div>}
              {trail && trail.points.length < 2 && (
                <div className="text-sm text-gray-600">Not enough movement saved yet to draw a path{trail.points.length === 1 ? ` (only the spot at ${fmtTime(trail.points[0].at)})` : ''}.</div>
              )}
              {trail && trail.points.length >= 2 && (
                <>
                  <div className="text-sm text-gray-600">
                    {fmtTime(trail.points[0].at)} to {fmtTime(trail.points[trail.points.length - 1].at)} · {formatDistance(trail.length_m)} walked{trail.checked_out ? ' · checked out' : ''}{apiKey ? ' · click a dot on the map for its time' : ''}
                  </div>
                  {!apiKey && (
                    <div className="max-h-40 overflow-y-auto text-xs text-gray-600 divide-y divide-gray-100">
                      {trail.points.map((pt) => (
                        <div key={pt.at} className="py-1 flex justify-between">
                          <span>{fmtTime(pt.at)}</span>
                          <a href={`https://www.google.com/maps?q=${pt.latitude},${pt.longitude}`} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">Open in Maps</a>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {selectedIncident && (
            <div className="bg-white rounded-xl border-2 border-red-600 p-4 space-y-1">
              <div className="flex items-center">
                <div className="flex-1 font-extrabold text-gray-900">{selectedIncident.type} · {selectedIncident.severity}</div>
                <button onClick={() => setSelectedIncident(null)} aria-label="Close incident" className="p-1 rounded hover:bg-gray-100"><X className="w-4 h-4 text-gray-500" /></button>
              </div>
              <div className="text-sm text-gray-600">{selectedIncident.status}{selectedIncident.address ? ` · ${selectedIncident.address}` : ''}</div>
              <div className="text-sm font-extrabold text-gray-900 pt-2">Who is closest?</div>
              {!nearest && !nearestError && <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />}
              {nearestError && <div className="text-sm text-gray-600">Only Admin, M&amp;E, the Gideon and team leads of this operation can see this.</div>}
              {nearest && nearest.responders.length === 0 && (
                <div className="text-sm text-gray-600">Nobody checked in has reported a position in the last 15 minutes.</div>
              )}
              {nearest?.responders.map((r) => (
                <div key={r.user_id} className="flex items-center gap-3 py-2 border-t border-gray-100">
                  <span className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: roleColor(r.role), border: `3px solid ${r.online ? '#10B981' : '#94A3B8'}` }} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-gray-900">{r.name}{r.is_lead ? ' ★' : ''}</div>
                    <div className="text-xs text-gray-500">
                      {roleLabel(r.role)} · {formatDistance(r.distance_m)} away · {r.online ? 'Online' : `seen ${r.minutes_ago < 1 ? 'just now' : `${r.minutes_ago} min ago`}`}
                    </div>
                  </div>
                </div>
              ))}
              {nearest && nearest.no_recent_position > 0 && (
                <div className="text-xs text-gray-500">{nearest.no_recent_position} checked-in {nearest.no_recent_position === 1 ? 'person has' : 'people have'} no recent position and {nearest.no_recent_position === 1 ? 'is' : 'are'} not listed.</div>
              )}
              <div className="text-xs text-gray-500">Straight-line distance, not by road.</div>
            </div>
          )}

          {selected && (
            <div className="bg-white rounded-xl border-2 p-4 space-y-1" style={{ borderColor: roleColor(selected.role) }}>
              <div className="font-extrabold text-gray-900">{selected.name}{selected.is_lead ? ' ★ team lead' : ''}</div>
              <div className="text-sm text-gray-600">{roleLabel(selected.role)} · {selected.online ? 'Online now' : `Last seen ${timeAgo(selected.last_seen_at)}`}</div>
              {canSeeTrails && selected.checked_in && (
                <button onClick={() => { setTrail(null); setTrailFor(selected); setTrailMinutes(0); }} className="mt-1 px-3 py-1.5 rounded-full border border-indigo-600 text-indigo-600 text-xs font-bold">Show trail</button>
              )}
              {selected.address && <div className="text-sm text-gray-600">{selected.address}</div>}
              {selected.distance_now_m != null && <div className="text-sm text-gray-600">{formatDistance(selected.distance_now_m)} from venue now</div>}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
            {roles.map((r) => (
              <span key={r} className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ backgroundColor: roleColor(r) }} />{roleLabel(r)}</span>
            ))}
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-slate-500" style={{ border: '2px solid #10B981' }} />Online</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-slate-500" style={{ border: '2px solid #94A3B8' }} />Offline</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-red-600" />Incident</span>
            <span>★ team lead · a number is a group, click it to open</span>
          </div>

          <p className="text-xs text-gray-500">Admin, M&amp;E and the operation's Gideon see everybody here. Team leads see their own team. Everyone else sees only themselves.</p>

          {data.incidents.length > 0 && (
            <>
              <h2 className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{data.incidents.length} incident{data.incidents.length === 1 ? '' : 's'}</h2>
              <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
                {data.incidents.map((i) => (
                  <div key={`irow-${i.id}`} className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-gray-50" onClick={() => { setSelectedIncident(i); setSelected(null); }}>
                    <span className="w-4 h-4 rounded-full flex-shrink-0 border-2 border-white shadow" style={{ backgroundColor: i.severity === 'critical' ? '#DC2626' : '#F59E0B' }} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-gray-900">{i.type} · {i.severity}</div>
                      <div className="text-xs text-gray-500">{i.status}{i.address ? ` · ${i.address}` : ''} · click to see who is closest</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <h2 className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
            {shown.length} {shown.length === 1 ? 'person' : 'people'}{data.incidents.length ? ` · ${data.incidents.length} incident${data.incidents.length === 1 ? '' : 's'} on the map` : ''}
          </h2>
          <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
            {shown.map((p) => (
              <div key={p.user_id} className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-gray-50" onClick={() => setSelected(p)}>
                <span className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: roleColor(p.role), border: `3px solid ${p.online ? '#10B981' : '#94A3B8'}` }} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-gray-900">{p.name}{p.is_lead ? ' ★' : ''}</div>
                  <div className="text-xs text-gray-500">
                    {roleLabel(p.role)} · {p.online ? 'Online' : 'Offline'}{p.checked_in ? ' · Checked in' : ''}{p.distance_now_m != null ? ` · ${formatDistance(p.distance_now_m)} away` : ''}
                  </div>
                </div>
                {typeof p.latitude === 'number' ? (
                  <a href={`https://www.google.com/maps?q=${p.latitude},${p.longitude}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-xs font-bold text-indigo-600 hover:underline">Open in Maps</a>
                ) : <span className="text-xs text-gray-400">no position</span>}
              </div>
            ))}
            {shown.length === 0 && <div className="px-4 py-6 text-sm text-gray-500 text-center">No one matches this filter.</div>}
          </div>
        </>
      )}
    </div>
  );
};

export default OperationMapPage;
