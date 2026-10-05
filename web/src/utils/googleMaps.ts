// Loads the Google Maps JavaScript API once and resolves with window.google.maps.
// Needs the web key (VITE_GOOGLE_MAPS_API_KEY); rejects with a plain message when
// there is none, or when Google refuses to load (for example a blocked address).
export const GOOGLE_MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

let loading: Promise<any> | null = null;

export function loadGoogleMaps(): Promise<any> {
  const w = window as any;
  if (w.google?.maps?.Map) return Promise.resolve(w.google.maps);
  if (!GOOGLE_MAPS_KEY) return Promise.reject(new Error('No Google Maps key is set for the web.'));
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    let script = document.getElementById('googleMapsScript') as HTMLScriptElement | null;
    const onLoad = () => (w.google?.maps?.Map ? resolve(w.google.maps) : reject(new Error('Google Maps did not start.')));
    const onError = () => { loading = null; reject(new Error('Google Maps could not be loaded.')); };
    if (!script) {
      script = document.createElement('script');
      script.id = 'googleMapsScript';
      script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_KEY}`;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
  });
  return loading;
}
