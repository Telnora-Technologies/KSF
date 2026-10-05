import React, { useState } from 'react';
import { Crosshair, ExternalLink, Loader2, MapPin, X } from 'lucide-react';
import VenueMapPicker from './VenueMapPicker';

// Venue location for an operation (twin of the phone's VenuePinPicker): the exact
// spot plus how far around it still counts as "at the venue". Optional - an
// operation without a pin works as before. Set it by standing at the venue and
// using "Use my current location", or by typing the coordinates (copy them from
// Google Maps: right-click the spot). "Check on map" opens the spot in Google Maps.
// With the web Google Maps key set, a map picker is shown too: search an address,
// click the spot or drag the pin, and see the radius circle.
export interface VenuePin {
  latitude: number;
  longitude: number;
  radius: number; // metres
}

export const DEFAULT_VENUE_RADIUS = 150;
const MIN_RADIUS = 20;
const MAX_RADIUS = 5000;

interface Props {
  value: VenuePin | null;
  onChange: (next: VenuePin | null) => void;
}

const VenuePinFields: React.FC<Props> = ({ value, onChange }) => {
  const [latText, setLatText] = useState(value ? String(value.latitude) : '');
  const [lngText, setLngText] = useState(value ? String(value.longitude) : '');
  const [radiusText, setRadiusText] = useState(String(value?.radius ?? DEFAULT_VENUE_RADIUS));
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const radiusOf = (text: string) => {
    const n = parseInt(text, 10);
    return Number.isNaN(n) ? DEFAULT_VENUE_RADIUS : Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, n));
  };

  const apply = (latStr: string, lngStr: string, radStr: string) => {
    setError(null);
    if (!latStr.trim() && !lngStr.trim()) { onChange(null); return; }
    const lat = parseFloat(latStr);
    const lng = parseFloat(lngStr);
    if (Number.isNaN(lat) || Number.isNaN(lng)) { onChange(null); return; }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat === 0 && lng === 0)) {
      setError('That is not a real position.');
      onChange(null);
      return;
    }
    onChange({ latitude: lat, longitude: lng, radius: radiusOf(radStr) });
  };

  const useCurrent = () => {
    setError(null);
    if (!('geolocation' in navigator)) { setError('This browser cannot share its location. Type the coordinates instead.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setLatText(lat); setLngText(lng);
        apply(lat, lng, radiusText);
        setLocating(false);
      },
      () => { setLocating(false); setError('Location permission is needed. Allow it for this site, or type the coordinates.'); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const remove = () => { setLatText(''); setLngText(''); onChange(null); };

  // A spot chosen on the map fills the coordinate boxes too.
  const pickOnMap = (lat: number, lng: number) => {
    const la = lat.toFixed(6);
    const ln = lng.toFixed(6);
    setLatText(la);
    setLngText(ln);
    apply(la, ln, radiusText);
  };

  return (
    <div className="space-y-3">
      {value ? (
        <p className="flex items-center gap-2 text-sm font-semibold text-gray-800">
          <MapPin className="w-4 h-4 text-green-600" /> Pin set · {value.latitude.toFixed(5)}, {value.longitude.toFixed(5)} · {value.radius} m
        </p>
      ) : (
        <p className="text-xs text-gray-500">No venue location set. Optional - it lets the app show how far people are from the venue.</p>
      )}

      <button type="button" onClick={useCurrent} disabled={locating}
        className="w-full flex items-center justify-center gap-2 py-2 rounded-md border border-indigo-600 text-indigo-600 text-sm font-bold disabled:opacity-60">
        {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />} Use my current location
      </button>

      <VenueMapPicker
        latitude={value ? value.latitude : null}
        longitude={value ? value.longitude : null}
        radius={value ? value.radius : radiusOf(radiusText)}
        onPick={pickOnMap}
      />

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">Latitude</label>
          <input value={latText} onChange={(e) => { setLatText(e.target.value); apply(e.target.value, lngText, radiusText); }}
            inputMode="decimal" placeholder="9.0765" className="w-full px-2 py-2 bg-white border border-gray-300 rounded-md text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">Longitude</label>
          <input value={lngText} onChange={(e) => { setLngText(e.target.value); apply(latText, e.target.value, radiusText); }}
            inputMode="decimal" placeholder="7.3986" className="w-full px-2 py-2 bg-white border border-gray-300 rounded-md text-sm" />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-700 mb-1">Radius (metres)</label>
        <input value={radiusText} onChange={(e) => { setRadiusText(e.target.value); apply(latText, lngText, e.target.value); }}
          inputMode="numeric" maxLength={4} placeholder="150" className="w-full px-2 py-2 bg-white border border-gray-300 rounded-md text-sm" />
        <p className="text-xs text-gray-500 mt-1">How far around the pin still counts as at the venue ({MIN_RADIUS}-{MAX_RADIUS} m). Default {DEFAULT_VENUE_RADIUS} m.</p>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      <div className="flex items-center gap-4 text-sm font-bold">
        {value && (
          <a href={`https://www.google.com/maps?q=${value.latitude},${value.longitude}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-indigo-600 hover:underline">
            <ExternalLink className="w-3.5 h-3.5" /> Check on map
          </a>
        )}
        {(value || latText || lngText) && (
          <button type="button" onClick={remove} className="flex items-center gap-1 text-red-600 hover:underline">
            <X className="w-3.5 h-3.5" /> Remove venue location
          </button>
        )}
      </div>
    </div>
  );
};

export default VenuePinFields;
