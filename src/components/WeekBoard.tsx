import { CalendarRange, ChevronLeft, ChevronRight, Moon, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { fmt } from '../../shared/flights';
import { backupsOf, clock, exactClock } from '../../shared/plan';
import type { Place } from '../../shared/types';
import { dayDate, dayRestOf } from '../../shared/shabbat';
import { calendarWeeks, dayTimeline, type TimelineStop } from '../../shared/timeline';
import { planDrop, resizedDuration, type Drop } from '../../shared/weekdrop';
import { toast } from '../lib/toast';
import { dayColor, formatDuration } from '../lib/meta';
import { useApp } from '../store';
import { MODE } from './DayTimeline';
import { PlaceImage } from './PlaceImage';
import { WeekStopDetail } from './WeekStopDetail';

interface WeekUi {
  open: boolean;
  show: () => void;
  close: () => void;
}
export const useWeekUi = create<WeekUi>((set) => ({ open: false, show: () => set({ open: true }), close: () => set({ open: false }) }));

/** Mounted once: the weekly board, in a window. */
export function WeekBoardDialog() {
  const open = useWeekUi((s) => s.open);
  return open ? <Board /> : null;
}

const PER_HOUR = 54;
const weekday = new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' });
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

interface Gesture {
  id: string;
  day: number;
  mode: 'move' | 'resize';
  x: number;
  y: number;
  s: number;
  e: number;
  touch: boolean;
  started: boolean;
  /** A backup card (not on any day): dragged by where the pointer is, not by a block on the clock. */
  card?: boolean;
  timer?: number;
}
interface Live {
  id: string;
  mode: 'move' | 'resize';
  dx: number;
  dy: number;
  toDay: number;
  hint: string;
}

function Board() {
  const trip = useApp((s) => s.trip);
  const close = useWeekUi((s) => s.close);
  const weeks = useMemo(() => calendarWeeks(trip), [trip]);
  const [w, setW] = useState(0);
  const week = weeks[Math.min(w, weeks.length - 1)] ?? [];
  const [live, setLive] = useState<Live | null>(null);
  const [detail, setDetail] = useState<{ id: string; day: number } | null>(null);
  const lastTap = useRef<{ id: string; at: number } | null>(null);
  const cols = useRef(new Map<number, HTMLElement>());
  const gesture = useRef<Gesture | null>(null);
  const tripRef = useRef(trip);
  tripRef.current = trip;
  // The listeners on the window must be the same functions when they are added and removed, whatever the board has drawn since.
  const api = useRef<{ onMove: (e: PointerEvent) => void; onUp: (e: PointerEvent) => void; stop: () => void; noScroll: (e: TouchEvent) => void }>(null as never);
  const stable = useMemo(() => ({ move: (e: PointerEvent) => api.current.onMove(e), up: (e: PointerEvent) => api.current.onUp(e), cancel: () => api.current.stop(), still: (e: TouchEvent) => api.current.noScroll(e) }), []);

  const lines = week.map((n) => ({ n, tl: dayTimeline(trip, n), date: dayDate(trip, n), rest: dayRestOf(trip, n) }));
  const edges = lines.flatMap((x) => (x.tl ? x.tl.items.filter((i): i is TimelineStop => i.kind === 'stop').flatMap((i) => [i.s, i.e]) : []));
  const from = Math.floor(Math.min(...edges, 8 * 60) / 60) * 60;
  const until = Math.min(Math.ceil(Math.max(...edges, 19 * 60) / 60) * 60, from + 20 * 60);
  const hours = (until - from) / 60;
  const height = hours * PER_HOUR;
  const y = (m: number) => (m - from) * (PER_HOUR / 60);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (gesture.current?.started) api.current.stop();
      else close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  const columnAt = (clientX: number, fallback: number) => {
    for (const [n, el] of cols.current) {
      const r = el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right) return n;
    }
    return fallback;
  };

  function stop() {
    const g = gesture.current;
    if (g?.timer) window.clearTimeout(g.timer);
    gesture.current = null;
    setLive(null);
    window.removeEventListener('pointermove', stable.move);
    window.removeEventListener('pointerup', stable.up);
    window.removeEventListener('pointercancel', stable.cancel);
    window.removeEventListener('touchmove', stable.still);
  }
  function noScroll(e: TouchEvent) {
    if (gesture.current?.started) e.preventDefault();
  }
  /** What dropping here would do. Column 0 is the one of the optional places. */
  function decide(g: Gesture, clientX: number, clientY: number, dy: number): { toDay: number; drop: Drop } {
    const t = tripRef.current;
    const toDay = columnAt(clientX, g.day);
    const name = t.places[g.id]?.name ?? '';
    if (toDay === 0) {
      return g.card
        ? { toDay, drop: { command: null, text: `${name}: גוררים ליום כדי להכניס אותו` } }
        : { toDay, drop: { command: { type: 'update_place', placeId: g.id, patch: { backupDay: g.day } }, text: `${name}: אופציונלי ליום ${g.day}` } };
    }
    if (g.card) {
      const top = cols.current.get(toDay)?.getBoundingClientRect().top ?? clientY;
      return { toDay, drop: planDrop(t, g.id, g.day, toDay, from + ((clientY - top) * 60) / PER_HOUR, 0) };
    }
    const delta = (dy * 60) / PER_HOUR;
    return { toDay, drop: planDrop(t, g.id, g.day, toDay, (g.s + g.e) / 2 + delta, delta) };
  }
  function preview(g: Gesture, clientX: number, clientY: number, dx: number, dy: number): Live {
    if (g.mode === 'resize') {
      const place = tripRef.current.places[g.id];
      const dur = resizedDuration(g.e - g.s, (dy * 60) / PER_HOUR);
      return { id: g.id, mode: 'resize', dx: 0, dy, toDay: g.day, hint: `${place?.name ?? ''}: ${formatDuration(dur) ?? ''}` };
    }
    const { toDay, drop } = decide(g, clientX, clientY, dy);
    return { id: g.id, mode: 'move', dx, dy, toDay, hint: drop.text || 'ללא שינוי: אין מרווח להקדים' };
  }
  function begin(g: Gesture, clientX: number, clientY: number) {
    g.started = true;
    if (g.touch) navigator.vibrate?.(10);
    setLive(preview(g, clientX, clientY, clientX - g.x, clientY - g.y));
  }
  function onMove(ev: PointerEvent) {
    const g = gesture.current;
    if (!g) return;
    const dx = ev.clientX - g.x;
    const dy = ev.clientY - g.y;
    if (!g.started) {
      const far = Math.hypot(dx, dy);
      if (g.touch) {
        if (far > 8) stop();
      } else if (far > 4) begin(g, ev.clientX, ev.clientY);
      return;
    }
    setLive(preview(g, ev.clientX, ev.clientY, dx, dy));
  }
  function onUp(ev: PointerEvent) {
    const g = gesture.current;
    if (!g) return;
    const started = g.started;
    const dx = ev.clientX - g.x;
    const dy = ev.clientY - g.y;
    const l = started ? preview(g, ev.clientX, ev.clientY, dx, dy) : null;
    stop();
    // Two quick presses on the same cell, with no drag: its details open (a double click, or a double tap on touch).
    if (!started && g.mode === 'move') {
      const prev = lastTap.current;
      if (prev && prev.id === g.id && Date.now() - prev.at < 450) {
        lastTap.current = null;
        setDetail({ id: g.id, day: g.day });
      } else lastTap.current = { id: g.id, at: Date.now() };
      return;
    }
    if (!l) return;
    const t = tripRef.current;
    const { dispatch, undoEdit } = useApp.getState();
    const undo = { label: 'ביטול', run: () => undoEdit() };
    if (g.mode === 'resize') {
      const place = t.places[g.id];
      const dur = resizedDuration(g.e - g.s, (dy * 60) / PER_HOUR);
      if (!place || dur === g.e - g.s) return;
      dispatch({ type: 'update_place', placeId: g.id, patch: { durationMinutes: dur } });
      toast(`${place.name}: ${formatDuration(dur)}`, undo);
      return;
    }
    const { drop } = decide(g, ev.clientX, ev.clientY, dy);
    if (!drop.command) {
      if (!g.card && l.toDay !== 0) toast('אין מרווח להקדים: השעה של תחנה נגזרת מהסדר ביום, ממשך הביקורים ומשעת היציאה. אפשר לגרור אותה לסדר אחר, למשוך את הקצה התחתון של התחנה שלפניה, או לשנות את שעת היציאה בראש העמודה.');
      return;
    }
    dispatch(drop.command);
    toast(drop.text, undo);
  }
  api.current = { onMove, onUp, stop, noScroll };
  useEffect(() => () => api.current.stop(), []);
  const press = (ev: React.PointerEvent, st: TimelineStop, day: number, mode: Gesture['mode']) => {
    if (ev.button !== 0) return;
    if (mode === 'resize') ev.stopPropagation();
    const g: Gesture = { id: st.place.id, day, mode, x: ev.clientX, y: ev.clientY, s: st.s, e: st.e, touch: ev.pointerType === 'touch', started: false };
    gesture.current = g;
    if (g.touch) g.timer = window.setTimeout(() => gesture.current === g && begin(g, g.x, g.y), mode === 'resize' ? 120 : 260);
    else if (mode === 'resize') ev.preventDefault();
    window.addEventListener('pointermove', stable.move);
    window.addEventListener('pointerup', stable.up);
    window.addEventListener('pointercancel', stable.cancel);
    window.addEventListener('touchmove', stable.still, { passive: false });
  };

  const pressCard = (ev: React.PointerEvent, p: Place) => {
    if (ev.button !== 0 || !p.backupDay) return;
    const g: Gesture = { id: p.id, day: p.backupDay, mode: 'move', card: true, x: ev.clientX, y: ev.clientY, s: 0, e: 0, touch: ev.pointerType === 'touch', started: false };
    gesture.current = g;
    if (g.touch) g.timer = window.setTimeout(() => gesture.current === g && begin(g, g.x, g.y), 260);
    window.addEventListener('pointermove', stable.move);
    window.addEventListener('pointerup', stable.up);
    window.addEventListener('pointercancel', stable.cancel);
    window.addEventListener('touchmove', stable.still, { passive: false });
  };
  // What the traveller keeps as "if there is time": every card says which day it belongs to.
  const optional = week.map((n) => ({ n, places: backupsOf(trip, n) })).filter((x) => x.places.length);
  const setStart = (day: number, value: string) => useApp.getState().dispatch({ type: 'set_day_start', day, time: value && value !== '09:00' ? value : null });
  const rail = Array.from({ length: hours + 1 }, (_, i) => from / 60 + i);
  const range = (n: number[]) => (n.length > 1 ? `${fmt(dayDate(trip, n[0]) ?? '') || `יום ${n[0]}`} – ${fmt(dayDate(trip, n[n.length - 1]) ?? '') || `יום ${n[n.length - 1]}`}` : `יום ${n[0]}`);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-ink-900/45 p-0 backdrop-blur-[2px] md:p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div dir="rtl" role="dialog" aria-modal="true" aria-label="לוח שבועי" className="animate-rise flex h-full w-full max-w-[1400px] flex-col overflow-hidden bg-sand-50 shadow-float md:rounded-3xl">
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-sand-200 bg-white px-4 py-3">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-50 text-brand-700"><CalendarRange className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1 basis-40">
            <h2 className="text-[16px] leading-tight font-extrabold">לוח שבועי</h2>
            <p className="text-[12px] leading-snug text-ink-500 max-md:hidden">גוררים תחנה ליום אחר או למקום אחר ביום, ולמטה באותו מקום כדי להשאיר מרווח לפניה. לחיצה כפולה על תחנה: פרטים ועריכת זמנים. מושכים את הקצה התחתון שלה כדי לשנות את משך הביקור. במסך מגע לוחצים ממושכות וגוררים.</p>
            <p className="text-[11.5px] leading-snug text-ink-500 md:hidden">לחיצה ממושכת על תחנה וגרירה: ליום אחר או למקום אחר. הקצה התחתון: משך הביקור.</p>
          </div>
          {weeks.length > 1 && (
            <div className="flex shrink-0 items-center gap-1 rounded-full bg-sand-100 p-0.5 max-md:order-last max-md:mx-auto" role="group" aria-label="שבוע">
              <button onClick={() => setW(Math.min(weeks.length - 1, w + 1))} disabled={w >= weeks.length - 1} aria-label="השבוע הבא" className="grid h-8 w-8 place-items-center rounded-full text-ink-600 hover:bg-white disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
              <span className="min-w-[8.5rem] px-1 text-center text-[12.5px] font-bold tabular-nums">שבוע {Math.min(w, weeks.length - 1) + 1} מתוך {weeks.length} · <span dir="ltr">{range(week)}</span></span>
              <button onClick={() => setW(Math.max(0, w - 1))} disabled={w <= 0} aria-label="השבוע הקודם" className="grid h-8 w-8 place-items-center rounded-full text-ink-600 hover:bg-white disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
            </div>
          )}
          <button onClick={close} aria-label="סגור" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-500 hover:bg-sand-100 hover:text-ink-900"><X className="h-5 w-5" /></button>
        </div>
        <div className="relative min-h-0 flex-1 overflow-auto px-3 pb-6" style={{ touchAction: live ? 'none' : 'auto' }}>
          {live && <div className="sticky top-2 z-[60] mx-auto -mb-9 w-fit max-w-full rounded-full bg-ink-900 px-4 py-1.5 text-[12.5px] font-semibold text-white shadow-float">{live.hint}</div>}
          <div className="flex gap-1.5 pt-3" style={{ minWidth: week.length * 132 + 40 + 196 }}>
            <div className="relative w-8 shrink-0" style={{ marginTop: 78 }} aria-hidden>
              <div className="relative" style={{ height }}>
                {rail.map((h) => (
                  <span key={h} className="absolute -translate-y-1/2 text-[11px] text-ink-400 tabular-nums" style={{ top: (h * 60 - from) * (PER_HOUR / 60) }}>{String(h % 24).padStart(2, '0')}:00</span>
                ))}
              </div>
            </div>
            {lines.map(({ n, tl, date, rest }) => {
              const color = dayColor(n);
              const over = live?.mode === 'move' && live.toDay === n && live.dx !== 0;
              const day = trip.days.find((d) => d.number === n);
              return (
                <div key={n} className="min-w-[124px] flex-1">
                  <div className="mb-1.5 flex h-[72px] flex-col justify-between rounded-xl px-2 py-1.5 text-white" style={{ background: color }}>
                    <div className="flex items-center gap-1.5">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white text-[12px] leading-none font-extrabold" style={{ color }}>{n}</span>
                      <span className="min-w-0 truncate text-[12px] font-bold">{date ? `${weekday.format(new Date(`${date}T00:00:00Z`))} ${fmt(date)}` : `יום ${n}`}</span>
                    </div>
                    <div className="truncate text-[11px] opacity-95">{day?.title || day?.base?.name || ''}</div>
                    <label className="flex items-center gap-1 text-[11px] opacity-95">
                      יוצאים
                      <input
                        type="time"
                        value={tl ? hhmm(tl.from) : (day?.startTime ?? '09:00')}
                        onChange={(e) => setStart(n, e.target.value)}
                        aria-label={`שעת יציאה ביום ${n}`}
                        className="h-5 w-[4.6rem] rounded bg-white/90 max-md:w-[6.4rem] px-1 text-[11px] font-semibold text-ink-900 tabular-nums"
                      />
                    </label>
                  </div>
                  <div
                    ref={(el) => {
                      if (el) cols.current.set(n, el);
                      else cols.current.delete(n);
                    }}
                    data-testid={`week-col-${n}`}
                    className={`relative overflow-visible rounded-xl border transition ${over ? 'ring-2 ring-offset-1' : ''}`}
                    style={{ height, borderColor: `color-mix(in srgb, ${color} 30%, white)`, background: rest?.resting ? 'repeating-linear-gradient(135deg,#fbf5e6 0 8px,#f6edd5 8px 16px)' : 'white', ['--tw-ring-color' as string]: color }}
                  >
                    {rail.map((h) => (
                      <div key={h} className="absolute inset-x-0 border-t border-sand-200/80" style={{ top: (h * 60 - from) * (PER_HOUR / 60) }} aria-hidden />
                    ))}
                    {rest?.resting && <span className="absolute inset-x-0 top-1 z-[1] flex items-center justify-center gap-1 text-[11px] font-bold text-amber-800"><Moon className="h-3 w-3" /> {rest.resting.name}</span>}
                    {tl?.sunset != null && tl.sunset <= until * 1 && <div className="absolute inset-x-0 z-[1] border-t-2 border-dashed border-amber-400/80" style={{ top: y(tl.sunset) }} title={`שקיעה ${exactClock(tl.sunset)}`} />}
                    {tl?.items.map((it, i) => {
                      if (it.kind === 'travel') {
                        const gap = y(it.e) - y(it.s);
                        const m = MODE[it.leg.mode];
                        return (
                          <div key={i} className={`pointer-events-none absolute inset-x-0 z-[2] flex items-center ${gap < 20 ? 'justify-end pe-1.5' : 'justify-center'}`} style={{ top: y(it.s), height: Math.max(gap, 18) }} aria-label={`${m.label} ${it.leg.minutes} דקות`}>
                            {gap >= 30 && <span className="absolute inset-y-1 border-s-2 border-dotted border-ink-300" aria-hidden />}
                            <span className="relative flex items-center gap-1 rounded-full border border-sand-300 bg-white px-2 py-px text-[10.5px] font-semibold whitespace-nowrap text-ink-600 shadow-sm">
                              <m.icon className="h-3 w-3" /> {it.leg.mode === 'transit' ? 'תח״צ' : m.label} {it.leg.minutes} דק׳
                            </span>
                          </div>
                        );
                      }
                      if (it.kind !== 'stop') return null;
                      const p = it.place;
                      const mine = live?.id === p.id;
                      const resizing = mine && live!.mode === 'resize';
                      const spare = p.priority === 'spare';
                      const bad = it.problem?.level === 'closed';
                      const h = Math.max(y(it.e) - y(it.s) - 2, 26) + (resizing ? live!.dy : 0);
                      const tall = h >= 74;
                      return (
                        <div
                          key={p.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`${p.name}, ${clock(it.s)} עד ${clock(it.e)}. גוררים כדי להזיז, לחיצה כפולה לפרטים ולעריכת זמנים.`}
                          data-testid={`week-stop-${p.id}`}
                          onPointerDown={(e) => press(e, it, n, 'move')}
                          onKeyDown={(e) => e.key === 'Enter' && setDetail({ id: p.id, day: n })}
                          className={`absolute inset-x-1 select-none overflow-hidden rounded-lg px-1.5 py-1 text-start leading-tight ${mine ? 'z-[70] cursor-grabbing shadow-float' : 'cursor-grab hover:shadow-card'} ${spare ? 'border-[1.5px] border-dashed bg-white' : 'border'}`}
                          style={{
                            top: y(it.s) + 1,
                            height: Math.max(h, 26),
                            touchAction: 'pan-x pan-y',
                            transform: mine && live!.mode === 'move' ? `translate(${live!.dx}px, ${live!.dy}px)` : undefined,
                            opacity: mine && live!.mode === 'move' ? 0.92 : 1,
                            background: spare ? undefined : `color-mix(in srgb, ${color} 14%, white)`,
                            borderColor: bad ? '#d9342b' : spare ? color : `color-mix(in srgb, ${color} 40%, white)`,
                          }}
                        >
                          <div className="flex gap-1.5">
                            {tall && <PlaceImage place={p} className="h-9 w-9 shrink-0 rounded-md" />}
                            <div className="min-w-0 flex-1">
                              {h < 46 ? (
                                <div className="flex items-baseline gap-1.5">
                                  <span className="min-w-0 flex-1 truncate text-[12px] font-extrabold">{p.name}</span>
                                  <span className="shrink-0 text-[10.5px] text-ink-500 tabular-nums" dir="ltr">{clock(it.s)}</span>
                                </div>
                              ) : (
                                <>
                                  <div className="line-clamp-2 text-[12px] font-extrabold">{p.name}</div>
                                  <div className="text-[10.5px] text-ink-500 tabular-nums"><span dir="ltr">{clock(it.s)}–{clock(it.e)}</span></div>
                                </>
                              )}
                            </div>
                          </div>
                          {it.problem && <div className={`mt-0.5 truncate text-[10px] font-bold ${bad ? 'text-red-700' : 'text-amber-800'}`}>{it.problem.text}</div>}
                          <div
                            onPointerDown={(e) => press(e, it, n, 'resize')}
                            className="absolute inset-x-0 bottom-0 flex h-3.5 cursor-ns-resize items-end justify-center pb-0.5"
                            style={{ touchAction: 'none' }}
                            aria-label="משך הביקור: מושכים"
                            data-testid={`week-resize-${p.id}`}
                          >
                            <span className="h-[3px] w-8 rounded-full bg-ink-400/50" />
                          </div>
                        </div>
                      );
                    })}
                    {!tl && <span className="absolute inset-x-0 top-8 text-center text-[11.5px] text-ink-400">יום פתוח: גוררים לכאן תחנה</span>}
                  </div>
                </div>
              );
            })}
            <div className="w-[188px] shrink-0">
              <div className="mb-1.5 flex h-[72px] flex-col justify-between rounded-xl bg-ink-700 px-2.5 py-1.5 text-white">
                <div className="flex items-center gap-1.5 text-[13px] font-extrabold"><Sparkles className="h-4 w-4" /> אופציונליים</div>
                <p className="text-[11px] leading-snug opacity-90">אם יהיה זמן. כל כרטיס מסומן ביום שהוא מתאים לו.</p>
              </div>
              <div
                ref={(el) => {
                  if (el) cols.current.set(0, el);
                  else cols.current.delete(0);
                }}
                data-testid="week-optional"
                className={`overflow-y-auto rounded-xl border border-dashed border-sand-300 bg-white/70 p-1.5 transition ${live?.toDay === 0 && live.dx !== 0 ? 'ring-2 ring-ink-500 ring-offset-1' : ''}`}
                style={{ height }}
              >
                {optional.length === 0 && <p className="px-2 pt-6 text-center text-[11.5px] leading-snug text-ink-400">אין עדיין. גוררים לכאן תחנה כדי להפוך אותה לאופציונלית, והיא נשארת קשורה ליום שלה.</p>}
                {optional.map(({ n, places }) => {
                  const color = dayColor(n);
                  const date = dayDate(trip, n);
                  return (
                    <div key={n} className="mb-2">
                      <div className="mb-1 flex items-center gap-1.5 rounded-full px-1.5 py-0.5 text-[11.5px] font-bold" style={{ background: `color-mix(in srgb, ${color} 16%, white)`, color }}>
                        <span className="grid h-5 w-5 place-items-center rounded-full text-[11px] leading-none text-white" style={{ background: color }}>{n}</span>
                        ל{date ? `${weekday.format(new Date(`${date}T00:00:00Z`))} ${fmt(date)}` : `יום ${n}`}
                      </div>
                      {places.map((p) => {
                        const mine = live?.id === p.id;
                        return (
                          <div
                            key={p.id}
                            role="button"
                            tabIndex={0}
                            aria-label={`${p.name}, אופציונלי ליום ${n}. גוררים ליום כדי להכניס.`}
                            data-testid={`week-card-${p.id}`}
                            onPointerDown={(e) => pressCard(e, p)}
                            onKeyDown={(e) => e.key === 'Enter' && setDetail({ id: p.id, day: n })}
                            className={`mb-1 flex select-none gap-1.5 rounded-lg border border-dashed bg-white p-1.5 ${mine ? 'relative z-[70] cursor-grabbing shadow-float' : 'cursor-grab hover:shadow-card'}`}
                            style={{ borderColor: color, transform: mine ? `translate(${live!.dx}px, ${live!.dy}px)` : undefined, touchAction: 'pan-x pan-y' }}
                          >
                            <PlaceImage place={p} className="h-10 w-10 shrink-0 rounded-md" />
                            <div className="min-w-0 flex-1">
                              <div className="line-clamp-2 text-[12px] leading-tight font-extrabold">{p.name}</div>
                              {p.durationMinutes ? <div className="text-[10.5px] text-ink-500">{formatDuration(p.durationMinutes)}</div> : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
      {detail && <WeekStopDetail id={detail.id} day={detail.day} onClose={() => setDetail(null)} />}
    </div>
  );
}
