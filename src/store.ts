import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { applyCommand, emptyTrip, normalizeTrip } from '../shared/reducer';
import { NEXT_OPEN, closingStep } from './lib/closing';
import { destinationParts } from '../shared/frame';
import type { Outline } from './lib/outline';
import type { LiveState } from './lib/live';
import type { LayerId, NearbyItem } from '../shared/layers';
import { DEFAULT_OBSERVANCE } from '../shared/shabbat';
import type { ChatRequest, Command, DayBase, Observance, Provider, ServerEvent, SkeletonOption, Spot, StageId, Trip } from '../shared/types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
}

export type ChatMode = 'collapsed' | 'normal' | 'expanded';

interface AppState {
  trip: Trip;
  /** The saved trip this one came from or was saved as, so "save" can update it. */
  saved: { id: string; title: string } | null;
  chat: ChatMessage[];
  provider: Provider;
  /** Provider-format history, opaque to the client; echoed back to the server each turn. */
  apiHistory: unknown[];
  /** Which provider `apiHistory` belongs to (formats differ between providers). */
  historyProvider: Provider | null;
  quickReplies: string[];
  chatMode: ChatMode;
  /** Chat width in px after the user dragged its edge; null = the preset width of the mode. */
  chatWidth: number | null;
  /** Sizes the user dragged: the map's share beside the panel and above it (0–1), and the day list's width in px. */
  sizes: { mapSide: number | null; mapStack: number | null; days: number | null; today: number | null };
  /** Phone only: which of the screens is open, and whether the person asked for the computer view instead. */
  phoneTab: 'chat' | 'stage' | 'map' | 'days';
  viewMode: 'auto' | 'desktop';
  /** How an open day is shown: the list of stops, or the day laid on a clock. Kept on this device. */
  dayView: 'list' | 'timeline';
  trayOpen: boolean;
  /** Which map drawing is shown: a matter of taste, kept between visits. */
  mapStyle: string;
  /** The Shabbat and holiday settings a new trip starts with. */
  observanceDefault: Observance;
  saveObservanceDefault: () => void;
  /** What the user took off the map: any of 'routes', 'stops', 'suggestions', 'lodging', 'bases'. */
  mapHidden: string[];
  /** The user is drawing an area on the map, corner by corner, and what it is for. */
  drawing: { purpose: 'lodging' | 'attractions' } | null;
  startDrawing: (purpose: 'lodging' | 'attractions') => void;
  stopDrawing: () => void;
  toggleMapLayer: (id: string) => void;
  /** The days whose route and stops the map shows; null = all of them. */
  shownDays: number[] | null;
  setMapStyle: (id: string) => void;
  /** Click on a day in the map legend: from "all" it leaves only that day, after that it adds or removes one. */
  toggleDay: (day: number, all: number[]) => void;
  /** Show only this day on the map, or everything again when it already stands alone. */
  soloDay: (day: number) => void;
  showAllDays: () => void;
  /** Show these days only, on the map and in the list: a chapter of a long trip. */
  showDays: (days: number[]) => void;
  /** Past the welcome screen without a trip yet: the user chose to fill the form or open a stage. Not kept between visits. */
  started: boolean;
  /** The user went back to the welcome page from a trip. The trip stays as it is; any move into a trip leaves the page. Not kept between visits. */
  home: boolean;
  goHome: () => void;
  leaveHome: () => void;
  /** The lodging form in the chat. `followUp` is what to ask EasyTrip once it is submitted. */
  /** `night` = the form edits the preferences of that one lodging slot only. */
  lodgingForm: { followUp: string | null; night?: number } | null;
  /** The attractions form in the chat. `followUp` is what to ask EasyTrip once it is submitted; '' = nothing. */
  attractionsForm: { followUp: string | null } | null;
  /**
   * The closed place whose pin is being moved on the map, with where it stood before. Pins do not
   * move on their own: dragging is on only between "move the pin" and "done".
   */
  movingStay: { id: string; from: { lat: number; lng: number; approximate: boolean; streetLevel: boolean } } | null;
  startMoveStay: (id: string) => void;
  /** undo = put the pin back where it stood. */
  endMoveStay: (undo?: boolean) => void;
  /** Alternative skeletons EasyTrip offered, until one is chosen or they are closed. */
  skeletonOptions: SkeletonOption[];
  /** The lodging slot open in the lodging stage, by its first night. null = the first open one. */
  focusNight: number | null;
  /** Boundaries of lodging areas as the map knows them, by stay id. Looked up per session, never saved. */
  outlines: Record<string, Outline | null>;
  /** Goes up when road routes arrive, so travel times on the board are redrawn. */
  roadsTick: number;
  /** Road lookups still on their way. */
  roadsPending: number;

  busy: boolean;
  statusText: string | null;
  focus: { points: { lat: number; lng: number }[]; nonce: number } | null;
  hoveredId: string | null;
  selectedId: string | null;

  /** `silent` = background enrichment (photos, details): not a step the user can undo. */
  dispatch: (command: Command, silent?: boolean) => void;
  /** "I'm on the trip": the screen of one day, with what is next. Kept between visits; null = planning. */
  tripMode: { day: number; done: string[] } | null;
  enterTripMode: (day: number) => void;
  setTripDay: (day: number) => void;
  toggleDone: (placeId: string) => void;
  exitTripMode: () => void;
  /** "What is around me" on the trip screen: the layers the traveller opened (all closed at first), and what they found. Not kept. */
  nearbyOn: LayerId[];
  nearbyRadius: number;
  nearbyCenter: 'me' | 'stop';
  nearbyData: Partial<Record<LayerId, NearbyItem[]>>;
  nearbyStatus: Partial<Record<LayerId, 'loading' | 'ok' | 'error'>>;
  nearbySel: string | null;
  /** The point the layers look around: the traveller's position, or the next stop. */
  nearbyAt: { lat: number; lng: number } | null;
  setNearbyAt: (p: { lat: number; lng: number } | null) => void;
  toggleLayer: (id: LayerId) => void;
  setNearby: (id: LayerId, status: 'loading' | 'ok' | 'error', items: NearbyItem[] | null) => void;
  setNearbyRadius: (m: number) => void;
  setNearbyCenter: (c: 'me' | 'stop') => void;
  setNearbySel: (id: string | null) => void;
  /** The traveller's position, while they have it switched on. Not kept. */
  live: LiveState;
  /** Earlier states of the trip, newest last: what undo goes back to. Not kept between visits. */
  past: Trip[];
  future: Trip[];
  undoEdit: () => void;
  /** Goes back several steps at once (1 = the same as undoEdit). The steps passed can be brought back with redo. */
  undoMany: (steps: number) => void;
  redoEdit: () => void;
  send: (text: string) => Promise<void>;
  /** Stops the answer that is currently streaming. */
  stop: () => void;
  setTrayOpen: (open: boolean) => void;
  openLodgingForm: (followUp?: string, night?: number) => void;
  closeLodgingForm: () => void;
  openAttractionsForm: (followUp?: string) => void;
  closeAttractionsForm: () => void;
  /** Opens a stage of the plan; for lodging, optionally on a specific slot. */
  goToStage: (stage: StageId, night?: number) => void;
  /** Answers "help me close what is open" from the board itself, and opens the first thing (or the next one). */
  closeOpen: (next?: boolean) => void;
  /** What was gone through in this round of closing. */
  closingSeen: string[];
  resetAll: () => void;
  /** Replaces the trip with a ready-made one. The old trip and chat can be brought back with undo. */
  loadExample: (trip: Trip) => void;
  /** Opens one of the user's own saved trips. */
  openSaved: (trip: Trip, saved: { id: string; title: string }) => void;
  setSaved: (saved: { id: string; title: string } | null) => void;
  /** The trip and chat as they were before the last "new trip", until the next message is sent. */
  undo: Pick<AppState, 'trip' | 'saved' | 'chat' | 'apiHistory' | 'historyProvider'> | null;
  undoReset: () => void;
  setChatMode: (mode: ChatMode) => void;
  setChatWidth: (width: number | null) => void;
  setPhoneTab: (tab: AppState['phoneTab']) => void;
  setViewMode: (mode: AppState['viewMode']) => void;
  setDayView: (view: AppState['dayView']) => void;
  setSize: (key: 'mapSide' | 'mapStack' | 'days' | 'today', value: number | null) => void;
  setProvider: (provider: Provider) => void;
  setHovered: (id: string | null) => void;
  setSelected: (id: string | null) => void;
}

/** No sign of life from the server for this long: give up instead of spinning forever. */
const STALL_MS = 150_000;
const SLOW_MS = 30_000;
/** Off the map until the user opens them (in the map's layer menu): the Shabbat walking range, the bases and skeleton, and the suggestions. */
export const DEFAULT_MAP_HIDDEN = ['walk', 'bases', 'suggestions'];

let activeRequest: AbortController | null = null;
/** Undo steps kept, and the last change made by hand (a burst of the same kind counts as one). */
const MAX_UNDO = 40;
let lastEdit = { type: '', at: 0 };
/** What the change after a saved state was, in words, so the history list can name its steps. Keyed by the state object itself. */
const STEP_NAME: Record<string, string> = {
  assign: 'הוספת תחנה ליום',
  unassign: 'הוצאת תחנה מהיום',
  order_day: 'שינוי סדר התחנות',
  swap_days: 'החלפה בין שני ימים',
  dismiss: 'הסרת מקום',
  restore: 'החזרת מקומות שהוסרו',
  update_place: 'עריכת מקום',
  show_suggestions: 'הצעות חדשות',
  set_bases: 'שינוי בסיסים',
  set_endpoints: 'שינוי הגעה ויציאה',
  set_night: 'שינוי לילה',
  set_day_start: 'שינוי שעת התחלה',
  set_trip: 'שינוי פרטי הטיול',
  choose_stay: 'בחירת לינה',
  unchoose_stay: 'ביטול בחירת לינה',
  update_stay: 'עריכת לינה',
  set_logistics: 'שינוי ברשימת ההכנות',
  remove_logistics: 'הסרה מרשימת ההכנות',
  set_flight: 'שינוי בטיסה',
  set_chapters: 'שינוי פרקים',
  set_family: 'שינוי בגרסאות הטיול',
  set_budget: 'שינוי בתקציב',
  set_budget_figure: 'שינוי מחיר בתקציב',
  set_place_price: 'שינוי מחיר כניסה',
  fill_prices: 'מילוי מחירים',
  set_expense: 'רישום הוצאה',
  remove_expense: 'הסרת הוצאה',
};
const stepNames = new WeakMap<object, string>();
const nameStep = (state: object, name: string) => void stepNames.set(state, name);
/** The name of the change made after this saved state. */
export const stepName = (state: object) => stepNames.get(state) ?? 'שינוי';

/** Set when the assistant's commands reached the trip during the turn being streamed. */
let turnTouched = false;

const uid = () => Math.random().toString(36).slice(2, 10);

/** Photos the user added live on this device only: the server has no use for them. */
function withoutLocalPhotos(trip: Trip): Trip {
  const stays = Object.fromEntries(
    Object.entries(trip.stays).map(([id, s]) => [id, s.imageUrl?.startsWith('data:') ? { ...s, imageUrl: null } : s]),
  );
  return { ...trip, stays };
}

async function streamChat(body: ChatRequest, onEvent: (event: ServerEvent) => void, signal: AbortSignal) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as ServerEvent);
    }
  }
}

/** Finds a typed place name on the map, for edits the user makes by hand. Coordinates are optional. */
export async function locateBase(name: string, context: string | null): Promise<DayBase> {
  let hit: { lat: number; lng: number; label: string | null; spanKm?: number } | null = null;
  try {
    const query = new URLSearchParams({ q: name, ...(context && { near: context }) });
    const res = await fetch(`/api/geocode?${query}`);
    hit = res.ok ? ((await res.json()).hit ?? null) : null;
  } catch {
    hit = null;
  }
  // Booking sites want the name in English; fall back to what was typed.
  const searchArea = hit?.label ?? (context && !name.includes(',') ? `${name}, ${context}` : name);
  return { name, searchArea, lat: hit?.lat ?? null, lng: hit?.lng ?? null, ...(hit?.spanKm && { spanKm: hit.spanKm }) };
}

/** Finds a typed destination on the map: each of its places ("ליסבון ופורטו" is two), or the text as a whole. */
export async function locateDestination(text: string): Promise<Spot[]> {
  const find = async (names: string[]) =>
    (await Promise.all(names.map((name) => locateBase(name, null)))).flatMap((b) =>
      b.lat != null && b.lng != null ? [{ name: b.name, lat: b.lat, lng: b.lng }] : [],
    );
  const parts = destinationParts(text);
  const spots = parts.length > 1 ? await find(parts) : [];
  return spots.length ? spots : find([text]);
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      trip: emptyTrip(),
      saved: null,
      chat: [],
      provider: 'gemini',
      apiHistory: [],
      historyProvider: null,
      quickReplies: [],
      chatMode: 'normal',
      chatWidth: null,
      sizes: { mapSide: null, mapStack: null, days: null, today: null },
      phoneTab: 'chat',
      viewMode: 'auto',
      dayView: 'list',
      trayOpen: true,
      mapStyle: 'liberty',
      observanceDefault: { ...DEFAULT_OBSERVANCE },
      // The hours and the weekday belong to one trip, not to every new one.
      saveObservanceDefault: () => set((s) => ({ observanceDefault: { ...s.trip.observance, manualCandle: null, manualEnds: null, startWeekday: null } })),
      mapHidden: [...DEFAULT_MAP_HIDDEN],
      drawing: null,
      startDrawing: (purpose) => set({ drawing: { purpose }, selectedId: null }),
      stopDrawing: () => set({ drawing: null }),
      shownDays: null,
      started: false,
      home: false,
      lodgingForm: null,
      attractionsForm: null,
      movingStay: null,
      skeletonOptions: [],
      focusNight: null,
      closingSeen: [],
      outlines: {},
      roadsTick: 0,
      roadsPending: 0,
      busy: false,
      statusText: null,
      focus: null,
      hoveredId: null,
      selectedId: null,

      dispatch: (command, silent) => {
        if (command.type === 'focus_map') {
          set({ focus: { points: command.points, nonce: Date.now() } });
        } else if (command.type === 'lodging_form') {
          get().openLodgingForm();
        } else if (command.type === 'attractions_form') {
          get().openAttractionsForm();
        } else if (command.type === 'skeleton_options') {
          set({ skeletonOptions: command.options });
        } else if (command.type === 'quick_replies') {
          set({ quickReplies: command.options });
        } else {
          set((s) => {
            const next = applyCommand(s.trip, command);
            if (silent || s.busy || next === s.trip) return { trip: next };
            // A burst of the same kind of change (dragging, typing) is one step.
            const now = Date.now();
            const merge = lastEdit.type === command.type && now - lastEdit.at < 700 && s.past.length > 0;
            lastEdit = { type: command.type, at: now };
            if (!merge) nameStep(s.trip, STEP_NAME[command.type] ?? 'שינוי');
            return { trip: next, past: merge ? s.past : [...s.past, s.trip].slice(-MAX_UNDO), future: [] };
          });
        }
      },
      tripMode: null,
      live: { status: 'off', pos: null },
      nearbyOn: [],
      nearbyRadius: 1000,
      nearbyCenter: 'me',
      nearbyData: {},
      nearbyStatus: {},
      nearbySel: null,
      nearbyAt: null,
      setNearbyAt: (nearbyAt) => set({ nearbyAt }),
      toggleLayer: (id) =>
        set((s) => (s.nearbyOn.includes(id) ? { nearbyOn: s.nearbyOn.filter((x) => x !== id), nearbySel: s.nearbySel?.startsWith(`${id}:`) ? null : s.nearbySel } : { nearbyOn: [...s.nearbyOn, id] })),
      setNearby: (id, status, items) => set((s) => ({ nearbyStatus: { ...s.nearbyStatus, [id]: status }, nearbyData: items ? { ...s.nearbyData, [id]: items } : s.nearbyData })),
      setNearbyRadius: (nearbyRadius) => set({ nearbyRadius }),
      setNearbyCenter: (nearbyCenter) => set({ nearbyCenter, nearbyData: {} }),
      setNearbySel: (nearbySel) => set({ nearbySel }),
      enterTripMode: (day) => set({ tripMode: { day, done: [] }, home: false, shownDays: [day], selectedId: null }),
      setTripDay: (day) => set((s) => (s.tripMode ? { tripMode: { ...s.tripMode, day }, shownDays: [day], selectedId: null } : {})),
      toggleDone: (id) =>
        set((s) => (s.tripMode ? { tripMode: { ...s.tripMode, done: s.tripMode.done.includes(id) ? s.tripMode.done.filter((x) => x !== id) : [...s.tripMode.done, id] } } : {})),
      exitTripMode: () => set({ tripMode: null, shownDays: null, selectedId: null, nearbyOn: [], nearbyData: {}, nearbyStatus: {}, nearbySel: null }),
      past: [],
      future: [],
      undoEdit: () =>
        set((s) => {
          const back = s.past.at(-1);
          if (!back || s.busy) return {};
          lastEdit = { type: '', at: 0 };
          return { trip: back, past: s.past.slice(0, -1), future: [s.trip, ...s.future].slice(0, MAX_UNDO) };
        }),
      undoMany: (steps) =>
        set((s) => {
          const k = Math.min(Math.floor(steps), s.past.length);
          if (k < 1 || s.busy) return {};
          lastEdit = { type: '', at: 0 };
          const at = s.past.length - k;
          // What was undone stays ahead, oldest first, so redo walks forward through it again.
          return { trip: s.past[at], past: s.past.slice(0, at), future: [...s.past.slice(at + 1), s.trip, ...s.future].slice(0, MAX_UNDO) };
        }),
      redoEdit: () =>
        set((s) => {
          const [forward, ...rest] = s.future;
          if (!forward || s.busy) return {};
          lastEdit = { type: '', at: 0 };
          return { trip: forward, past: [...s.past, s.trip].slice(-MAX_UNDO), future: rest };
        }),

      send: async (raw) => {
        const text = raw.trim();
        if (!text || get().busy) return;
        if (text === NEXT_OPEN) return get().closeOpen(true);
        if (get().home) set({ home: false });
        const replyId = uid();
        const patchReply = (patch: (m: ChatMessage) => ChatMessage) =>
          set((s) => ({ chat: s.chat.map((m) => (m.id === replyId ? patch(m) : m)) }));

        // After a provider switch the old history is in the wrong format: start the new
        // provider from the visible conversation instead.
        const { provider, historyProvider, chat } = get();
        const switched = historyProvider !== null && historyProvider !== provider;
        const base = switched ? [] : get().apiHistory;
        const request: ChatRequest = {
          provider,
          history: base,
          text,
          // The insurance policy is no business of an assistant.
          trip: { ...withoutLocalPhotos(get().trip), insurance: null },
          ...(switched && {
            transcript: chat.filter((m) => m.text && !m.error).map(({ role, text }) => ({ role, text })),
          }),
        };
        const before = get().trip;
        turnTouched = false;
        set((s) => ({
          undo: null,
          busy: true,
          statusText: null,
          quickReplies: [],
          chat: [...s.chat, { id: uid(), role: 'user', text }, { id: replyId, role: 'assistant', text: '' }],
        }));

        const controller = new AbortController();
        activeRequest = controller;
        let stalled = false;
        let timer = 0;
        let slow = 0;
        const keepAlive = () => {
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            stalled = true;
            controller.abort();
          }, STALL_MS);
          // A long silence is said out loud, so waiting does not look like a frozen screen.
          window.clearTimeout(slow);
          slow = window.setTimeout(() => get().busy && set({ statusText: 'לוקח יותר זמן מהרגיל… אפשר לחכות או לעצור ולשלוח שוב' }), SLOW_MS);
        };
        keepAlive();

        try {
          await streamChat(request, (event) => {
            keepAlive();
            switch (event.type) {
              case 'text':
                patchReply((m) => ({ ...m, text: event.replace ? event.delta : m.text + event.delta }));
                break;
              case 'status':
                set({ statusText: event.text });
                break;
              case 'command': {
                const c = event.command;
                if (!['focus_map', 'quick_replies', 'skeleton_options', 'lodging_form', 'attractions_form'].includes(c.type)) turnTouched = true;
                get().dispatch(c);
                // The assistant builds the screen: what it just put on the board comes into view.
                if (c.type === 'show_stays' && c.stays.length) get().goToStage('lodging', Math.min(...c.stays[0].nights));
                else if (c.type === 'lodging_form') get().goToStage('lodging');
                else if (c.type === 'attractions_form') get().goToStage('attractions');
                else if (c.type === 'show_suggestions' && c.places.length) get().goToStage('attractions');
                else if (c.type === 'set_bases' || (c.type === 'skeleton_options' && c.options.length)) get().goToStage('skeleton');
                // The skeleton was settled in the chat: the alternatives on the board are over.
                if (c.type === 'set_bases') set({ skeletonOptions: [] });
                break;
              }
              case 'done':
                set({ apiHistory: [...base, ...event.messages], historyProvider: provider });
                break;
              case 'error':
                patchReply((m) => ({ ...m, error: true, text: m.text ? `${m.text}\n\n${event.message}` : event.message }));
                break;
            }
          }, controller.signal);
        } catch {
          if (!controller.signal.aborted) {
            patchReply((m) => ({
              ...m,
              error: true,
              text: 'אין חיבור לשרת של EasyTrip. ודאו שהוא רץ (npm run dev) ונסו שוב.',
            }));
          } else if (stalled) {
            patchReply((m) => ({ ...m, error: true, text: 'התשובה מתעכבת יותר מדי ועצרתי אותה. נסו לשלוח שוב.' }));
          } else {
            patchReply((m) => ({ ...m, text: m.text ? `${m.text}\n\n_(נעצר)_` : '_(נעצר)_' }));
          }
        } finally {
          window.clearTimeout(timer);
          window.clearTimeout(slow);
          if (activeRequest === controller) activeRequest = null;
          patchReply((m) => (m.text ? m : { ...m, text: 'עדכנתי את הלוח ✓' }));
          // A whole turn of the assistant is one step to undo, and only if it changed the board.
          if (turnTouched) nameStep(before, 'שינוי של העוזר');
          set((s) => (turnTouched && s.trip !== before ? { busy: false, statusText: null, past: [...s.past, before].slice(-MAX_UNDO), future: [] } : { busy: false, statusText: null }));
        }
      },

      undo: null,
      undoReset: () => set((s) => (s.undo ? { ...s.undo, undo: null, quickReplies: [] } : {})),
      resetAll: () =>
        set((s) => ({
          undo: { trip: s.trip, saved: s.saved, chat: s.chat, apiHistory: s.apiHistory, historyProvider: s.historyProvider },
          trip: { ...emptyTrip(), observance: { ...s.observanceDefault } },
          saved: null,
          chat: [],
          apiHistory: [],
          historyProvider: null,
          quickReplies: [],
          focus: null,
          selectedId: null,
          lodgingForm: null,
          attractionsForm: null,
          skeletonOptions: [],
          focusNight: null,
          shownDays: null,
          started: false,
          home: false,
          past: [],
          future: [],
          tripMode: null,
        })),
      loadExample: (trip) =>
        set((s) => ({
          undo: { trip: s.trip, saved: s.saved, chat: s.chat, apiHistory: s.apiHistory, historyProvider: s.historyProvider },
          trip: normalizeTrip(trip),
          saved: null,
          chat: [],
          apiHistory: [],
          historyProvider: null,
          quickReplies: [],
          focus: null,
          selectedId: null,
          lodgingForm: null,
          attractionsForm: null,
          skeletonOptions: [],
          focusNight: null,
          shownDays: null,
          home: false,
          past: [],
          future: [],
          tripMode: null,
        })),
      openSaved: (trip, saved) =>
        set((s) => ({
          undo: { trip: s.trip, saved: s.saved, chat: s.chat, apiHistory: s.apiHistory, historyProvider: s.historyProvider },
          trip: normalizeTrip(trip),
          saved,
          chat: [],
          apiHistory: [],
          historyProvider: null,
          quickReplies: [],
          focus: null,
          selectedId: null,
          lodgingForm: null,
          attractionsForm: null,
          skeletonOptions: [],
          focusNight: null,
          shownDays: null,
          home: false,
          past: [],
          future: [],
          tripMode: null,
        })),
      setSaved: (saved) => set({ saved }),
      goHome: () => set({ home: true }),
      leaveHome: () => set({ home: false }),
      stop: () => activeRequest?.abort(),
      setTrayOpen: (trayOpen) => set({ trayOpen }),
      setMapStyle: (mapStyle) => set({ mapStyle }),
      toggleMapLayer: (id) => set((s) => ({ mapHidden: s.mapHidden.includes(id) ? s.mapHidden.filter((x) => x !== id) : [...s.mapHidden, id] })),
      toggleDay: (day, all) =>
        set((s) => {
          const now = s.shownDays?.filter((d) => all.includes(d)) ?? [];
          // Everything is showing: the first click picks that day. After that each click adds a day or takes it off, and the choice stays until it is clicked again.
          if (!now.length || now.length === all.length) return { shownDays: [day] };
          const next = now.includes(day) ? now.filter((d) => d !== day) : [...now, day];
          return { shownDays: next.length === 0 || next.length === all.length ? null : next };
        }),
      soloDay: (day) => set((s) => ({ shownDays: s.shownDays?.length === 1 && s.shownDays[0] === day ? null : [day] })),
      showAllDays: () => set({ shownDays: null }),
      showDays: (days) => set({ shownDays: days.length ? days : null }),
      // The form lives in the chat, so a minimized chat opens with it.
      openLodgingForm: (followUp, night) =>
        set((s) => ({
          lodgingForm: { followUp: followUp ?? null, night },
          chatMode: s.chatMode === 'collapsed' ? 'normal' : s.chatMode,
        })),
      closeLodgingForm: () => set({ lodgingForm: null }),
      startMoveStay: (id) => {
        const stay = get().trip.stays[id];
        if (!stay) return;
        set({
          movingStay: { id, from: { lat: stay.lat, lng: stay.lng, approximate: Boolean(stay.approximate), streetLevel: Boolean(stay.streetLevel) } },
          selectedId: null,
          focus: { points: [{ lat: stay.lat, lng: stay.lng }], nonce: Date.now() },
        });
      },
      endMoveStay: (undo) => {
        const moving = get().movingStay;
        if (moving && undo) get().dispatch({ type: 'update_stay', stayId: moving.id, patch: moving.from });
        set({ movingStay: null });
      },
      openAttractionsForm: (followUp) =>
        set((s) => ({
          attractionsForm: { followUp: followUp ?? null },
          lodgingForm: null,
          chatMode: s.chatMode === 'collapsed' ? 'normal' : s.chatMode,
        })),
      closeAttractionsForm: () => set({ attractionsForm: null }),
      closeOpen: (next = false) => {
        if (get().busy) return;
        const seen = next ? get().closingSeen : [];
        const step = closingStep(get().trip, seen);
        if (step.item) get().goToStage(step.item.stage, step.item.night);
        set((s) => ({
          undo: null,
          chatMode: s.chatMode === 'collapsed' ? 'normal' : s.chatMode,
          closingSeen: step.item ? [...seen, step.item.text] : [],
          quickReplies: step.chips,
          chat: [...s.chat, { id: uid(), role: 'user', text: next ? NEXT_OPEN : 'עזור לי לסגור את מה שפתוח' }, { id: uid(), role: 'assistant', text: step.text }],
        }));
      },
      goToStage: (stage, night) =>
        set((s) => ({
          trip: applyCommand(s.trip, { type: 'set_stage', stage }),
          trayOpen: true,
          started: true,
          home: false,
          ...(night !== undefined && { focusNight: night }),
        })),
      // The preset buttons win over a dragged width; minimizing keeps it for when the chat comes back.
      setChatMode: (chatMode) => set((s) => ({ chatMode, chatWidth: chatMode === 'collapsed' ? s.chatWidth : null })),
      setChatWidth: (chatWidth) => set({ chatWidth }),
      setPhoneTab: (phoneTab) => set({ phoneTab }),
      setViewMode: (viewMode) => set({ viewMode }),
      setDayView: (dayView) => set({ dayView }),
      setSize: (key, value) => set((s) => ({ sizes: { ...s.sizes, [key]: value } })),
      setProvider: (provider) => set({ provider }),
      setHovered: (hoveredId) => set({ hoveredId }),
      setSelected: (selectedId) => set({ selectedId }),
    }),
    {
      name: 'autoroute-v1',
      // Version 2: the map's defaults changed; whoever never chose gets them too.
      version: 2,
      migrate: (state, version) => (version < 2 ? { ...(state as object), mapHidden: [...DEFAULT_MAP_HIDDEN] } : state) as never,
      // A trip saved by an older version lacks the newer fields (lodging, dates).
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<AppState>;
        return { ...current, ...s, trip: normalizeTrip(s.trip ?? current.trip) };
      },
      partialize: ({ tripMode, trip, saved, skeletonOptions, chat, provider, apiHistory, historyProvider, quickReplies, chatMode, chatWidth, sizes, viewMode, dayView, trayOpen, mapStyle, mapHidden, observanceDefault }) => ({
        sizes,
        viewMode,
        dayView,
        observanceDefault,
        mapStyle,
        mapHidden,
        chatWidth,
        trayOpen,
        tripMode,
        trip,
        saved,
        // The chat says they wait on the board, so they are still there after a refresh.
        skeletonOptions,
        chat,
        provider,
        apiHistory,
        historyProvider,
        quickReplies,
        chatMode,
      }),
    },
  ),
);
