// The search window's own state, and where a found thing leads: the day opens, the row is brought into view and
// framed for a moment, and the map goes to it.
import { create } from 'zustand';
import { lodgingSlots } from '../../shared/plan';
import type { Hit } from '../../shared/search';
import { useApp } from '../store';
import { flashWhenReady } from './flash';
import { dayColor, STAY_COLOR } from './meta';

interface SearchUi {
  open: boolean;
  /** A name typed in the search and not found: the "a place of my own" card opens with it. */
  addName: string | null;
  /** A waiting card the search leads to: the tray drops its filter so the card is there. */
  reveal: string | null;
  /** The summary's tab a hit lives in. */
  summaryTab: 'logistics' | 'diary' | null;
  show: () => void;
  close: () => void;
}

export const useSearchUi = create<SearchUi>((set) => ({
  open: false,
  addName: null,
  reveal: null,
  summaryTab: null,
  show: () => set({ open: true }),
  close: () => set({ open: false }),
}));

const narrow = () => useApp.getState().viewMode !== 'desktop' && window.matchMedia('(max-width: 767px)').matches;

/** Goes to what was found. */
export function goToHit(hit: Hit) {
  const app = useApp.getState();
  const phone = narrow();
  useSearchUi.getState().close();
  const place = hit.place;
  const onMap = (id: string, at: { lat: number; lng: number }, select = !phone) => {
    // On a phone a chosen pin takes the screen to the map: there the list is what was asked for.
    if (select) app.setSelected(id);
    app.dispatch({ type: 'focus_map', points: [{ lat: at.lat, lng: at.lng }] });
  };

  // During the trip: the day's screen moves to the day of the stop.
  if (app.tripMode) {
    if ((hit.kind === 'stop' || hit.kind === 'note') && hit.day && place) {
      app.setTripDay(hit.day);
      flashWhenReady(`[data-stop="${hit.id}"]`, dayColor(hit.day));
      window.setTimeout(() => onMap(hit.id, place, true), 80);
    } else if (place) onMap(hit.id, place, true);
    else if (hit.kind === 'stay') {
      const stay = app.trip.stays[hit.id];
      if (stay) onMap(stay.id, stay, true);
    } else if (hit.kind === 'logistics') {
      if (hit.day) app.setTripDay(hit.day);
      flashWhenReady(`[data-logistics="${hit.id}"]`);
    } else if (hit.kind === 'diary' && hit.day) app.setTripDay(hit.day);
    return;
  }

  if (app.home) app.leaveHome();
  switch (hit.kind) {
    case 'stop':
    case 'backup':
    case 'note': {
      if (!place) return;
      if (hit.kind === 'note' && hit.day === null) return revealCard(hit.id, place, phone);
      if (app.trip.stage !== 'attractions') app.goToStage('attractions');
      if (hit.day) app.showDays([hit.day]);
      if (phone) app.setPhoneTab('days');
      onMap(hit.id, place);
      flashWhenReady(`[data-stop="${hit.id}"]`, hit.day ? dayColor(hit.day) : undefined, 420);
      return;
    }
    case 'suggestion':
      if (place) revealCard(hit.id, place, phone);
      return;
    case 'stay': {
      const stay = app.trip.stays[hit.id];
      if (!stay) return;
      const slot = lodgingSlots(app.trip).find((s) => s.nights.some((n) => stay.nights.includes(n)));
      app.goToStage('lodging', slot?.id);
      if (phone) app.setPhoneTab('stage');
      onMap(stay.id, stay);
      flashWhenReady(`[data-stay="${hit.id}"]`, STAY_COLOR, 420);
      return;
    }
    case 'logistics':
    case 'diary':
      useSearchUi.setState({ summaryTab: hit.kind });
      // A place card left open on the map would cover what was asked for.
      app.setSelected(null);
      if (app.trip.stage !== 'summary') app.goToStage('summary');
      if (phone) app.setPhoneTab('stage');
      flashWhenReady(hit.kind === 'diary' ? `[data-diary="${hit.id}"]` : `[data-logistics="${hit.id}"]`, hit.day ? dayColor(hit.day) : undefined, 420);
      return;
  }
}

function revealCard(id: string, place: { lat: number; lng: number }, phone: boolean) {
  const app = useApp.getState();
  useSearchUi.setState({ reveal: id });
  if (app.trip.stage !== 'attractions') app.goToStage('attractions');
  // A chapter left open would keep cards of other chapters out of the tray.
  app.showAllDays();
  app.setTrayOpen(true);
  if (phone) app.setPhoneTab('stage');
  else app.setSelected(id);
  app.dispatch({ type: 'focus_map', points: [{ lat: place.lat, lng: place.lng }] });
  flashWhenReady(`[data-card="${id}"]`, undefined, 420);
}

/** Not in the trip: the "a place of my own" card opens with the name already in it. */
export function addFromSearch(name: string) {
  const app = useApp.getState();
  useSearchUi.setState({ open: false, addName: name.trim().slice(0, 120) });
  if (app.tripMode) app.exitTripMode();
  if (app.home) app.leaveHome();
  if (app.trip.stage !== 'attractions') app.goToStage('attractions');
  app.setTrayOpen(true);
  if (narrow()) app.setPhoneTab('stage');
  flashWhenReady('[data-own-place]', undefined, 420);
}
