import { normalizeTrip } from '../../shared/reducer';

const KEY = 'autoroute-v1';

/** What is saved in this browser, as text; null when nothing is there. */
export const savedText = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/**
 * Tries to bring the app back with the saved trip: the trip is cleaned the way every opened trip is,
 * and the screens that can fail on odd data (trip mode, the home screen) are left. Returns false when nothing could be saved.
 */
export function repairSaved(): boolean {
  const raw = savedText();
  if (!raw) return false;
  try {
    const data = JSON.parse(raw);
    const state = data?.state;
    if (!state || typeof state !== 'object') return false;
    if (state.trip) state.trip = normalizeTrip(state.trip);
    state.tripMode = null;
    state.home = false;
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/** Empties what is saved here. The caller has offered the backup first. */
export function clearSaved() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
