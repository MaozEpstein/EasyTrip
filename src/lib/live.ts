import { useApp } from '../store';

/**
 * The traveller's own position, only while they ask for it. It stays in this browser: nothing is sent anywhere.
 * Later layers (kosher and vegan food nearby, places worth a look) read the same position.
 */
export type LiveState = { status: 'off' | 'asking' | 'on' | 'denied' | 'unavailable'; pos: { lat: number; lng: number; accuracy: number } | null };

let watchId: number | null = null;

export function startLive() {
  const set = useApp.setState;
  if (!('geolocation' in navigator)) return set({ live: { status: 'unavailable', pos: null } });
  if (watchId !== null) return;
  set({ live: { status: 'asking', pos: null } });
  watchId = navigator.geolocation.watchPosition(
    (p) => set({ live: { status: 'on', pos: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy } } }),
    (e) => {
      stopWatch();
      set({ live: { status: e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable', pos: null } });
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
  );
}

function stopWatch() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}

export function stopLive() {
  stopWatch();
  useApp.setState({ live: { status: 'off', pos: null } });
}
