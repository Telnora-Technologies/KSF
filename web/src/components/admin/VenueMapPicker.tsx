import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { GOOGLE_MAPS_KEY, loadGoogleMaps } from '../../utils/googleMaps';

// Click-on-the-map venue picker (twin of the phone's map picker): search an
// address, click the spot or drag the pin, and a circle shows the radius. Needs
// the web Google Maps key; without one it renders nothing and the coordinate
// boxes above it do the job.
interface Props {
  latitude: number | null;
  longitude: number | null;
  radius: number; // metres
  onPick: (latitude: number, longitude: number) => void;
}

const DEFAULT_CENTER = { lat: 9.0765, lng: 7.3986 };

const VenueMapPicker: React.FC<Props> = ({ latitude, longitude, radius, onPick }) => {
  const div = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const marker = useRef<any>(null);
  const circle = useRef<any>(null);
  const maps = useRef<any>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Start the map once.
  useEffect(() => {
    if (!GOOGLE_MAPS_KEY) return;
    let cancelled = false;
    loadGoogleMaps()
      .then((g) => {
        if (cancelled || !div.current) return;
        maps.current = g;
        const hasPin = latitude != null && longitude != null;
        map.current = new g.Map(div.current, {
          center: hasPin ? { lat: latitude, lng: longitude } : DEFAULT_CENTER,
          zoom: hasPin ? 16 : 13,
          mapTypeId: 'hybrid',
          streetViewControl: false,
          fullscreenControl: false,
        });
        map.current.addListener('click', (e: any) => onPickRef.current(e.latLng.lat(), e.latLng.lng()));
        setReady(true);
      })
      .catch((e) => !cancelled && setFailed(e?.message || 'The map could not be loaded.'));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the pin and circle in step with the chosen spot and radius.
  useEffect(() => {
    if (!ready || !map.current || !maps.current) return;
    const g = maps.current;
    if (latitude == null || longitude == null) {
      marker.current?.setMap(null); marker.current = null;
      circle.current?.setMap(null); circle.current = null;
      return;
    }
    const pos = { lat: latitude, lng: longitude };
    if (!marker.current) {
      marker.current = new g.Marker({ map: map.current, position: pos, draggable: true });
      marker.current.addListener('dragend', (e: any) => onPickRef.current(e.latLng.lat(), e.latLng.lng()));
    } else {
      marker.current.setPosition(pos);
    }
    if (!circle.current) {
      circle.current = new g.Circle({ map: map.current, center: pos, radius, strokeColor: '#4F46E5', strokeWeight: 2, fillColor: '#4F46E5', fillOpacity: 0.15, clickable: false });
    } else {
      circle.current.setCenter(pos);
      circle.current.setRadius(radius);
    }
    map.current.panTo(pos);
  }, [ready, latitude, longitude, radius]);

  const search = async () => {
    if (!query.trim() || !maps.current) return;
    setSearching(true);
    setMessage(null);
    try {
      const geocoder = new maps.current.Geocoder();
      const res: any = await new Promise((resolve, reject) =>
        geocoder.geocode({ address: query.trim() }, (results: any, status: string) =>
          status === 'OK' && results?.length ? resolve(results[0]) : reject(new Error(status === 'ZERO_RESULTS' ? 'No place matches that. Try a fuller address, or click the map.' : 'The address search is not available right now. Click the map instead.'))),
      );
      const loc = res.geometry.location;
      map.current?.setZoom(17);
      onPickRef.current(loc.lat(), loc.lng());
    } catch (e: any) {
      setMessage(e?.message || 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  if (!GOOGLE_MAPS_KEY) return null;
  if (failed) return <p className="text-xs text-amber-700">{failed} You can still type the coordinates above.</p>;

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
          placeholder="Search an address or place..."
          className="flex-1 px-2 py-2 bg-white border border-gray-300 rounded-md text-sm"
        />
        <button type="button" onClick={search} disabled={!ready || searching}
          className="flex items-center gap-1 px-3 py-2 rounded-md border border-indigo-600 text-indigo-600 text-sm font-bold disabled:opacity-60">
          {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Search
        </button>
      </div>
      {message && <p className="text-xs text-red-600">{message}</p>}
      <div className="relative">
        <div ref={div} className="w-full h-64 rounded-lg border border-gray-200 bg-gray-100" />
        {!ready && <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>}
      </div>
      <p className="text-xs text-gray-500">Click the map or drag the pin to set the spot. The circle is the area that counts as at the venue.</p>
    </div>
  );
};

export default VenueMapPicker;
