import { Clock, Minus, Plus, Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fmt } from '../../shared/flights';
import { clock } from '../../shared/plan';
import { dayDate } from '../../shared/shabbat';
import { dayTimeline, type TimelineItem, type TimelineStop } from '../../shared/timeline';
import { planRetime } from '../../shared/weekdrop';
import { toast } from '../lib/toast';
import { dayColor, formatDuration } from '../lib/meta';
import { useApp } from '../store';
import { MODE } from './DayTimeline';
import { PlaceImage } from './PlaceImage';

const weekday = new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' });
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** What one cell of the weekly board says, and the hours it lets the traveller change. */
export function WeekStopDetail({ id, day, onClose }: { id: string; day: number; onClose: () => void }) {
  const trip = useApp((s) => s.trip);
  const place = trip.places[id];
  const tl = dayTimeline(trip, day);
  const items: TimelineItem[] = tl?.items ?? [];
  const at = items.findIndex((i) => i.kind === 'stop' && i.place.id === id);
  const stop = at >= 0 ? (items[at] as TimelineStop) : null;
  const before = at > 0 ? items[at - 1] : null;
  const first = at >= 0 && !items.slice(0, at).some((i) => i.kind === 'stop');
  const length = place?.durationMinutes ?? (stop ? stop.e - stop.s : 60);
  const [text, setText] = useState(String(length));
  useEffect(() => setText(String(length)), [length]);
  const startNow = stop ? hhmm(stop.s) : '';
  const endNow = stop ? hhmm(stop.e) : '';
  const [from, setFrom] = useState(startNow);
  const [to, setTo] = useState(endNow);
  useEffect(() => setFrom(startNow), [startNow]);
  useEffect(() => setTo(endNow), [endNow]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  if (!place) return null;

  const color = dayColor(day);
  const date = dayDate(trip, day);
  const dayName = date ? `${weekday.format(new Date(`${date}T00:00:00Z`))} ${fmt(date)}` : `יום ${day}`;
  const { dispatch, undoEdit } = useApp.getState();
  const undo = { label: 'ביטול', run: () => undoEdit() };
  const setLength = (minutes: number) => {
    const next = Math.max(15, Math.min(600, Math.round(minutes / 5) * 5));
    setText(String(next));
    if (next === length) return;
    dispatch({ type: 'update_place', placeId: id, patch: { durationMinutes: next } });
    toast(`${place.name}: ${formatDuration(next)}`, undo);
  };
  const setStart = (value: string) => dispatch({ type: 'set_day_start', day, time: value && value !== '09:00' ? value : null });
  /** The typed start or end: the visit and the stops around it follow. */
  const retime = (which: 'start' | 'end', value: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(value);
    if (!m || !stop) return;
    const drop = planRetime(trip, day, id, which, Number(m[1]) * 60 + Number(m[2]));
    if (drop.command) {
      dispatch(drop.command);
      toast(drop.text, undo);
    } else {
      setFrom(hhmm(stop.s));
      setTo(hhmm(stop.e));
      if (drop.text) toast(drop.text);
    }
  };
  const makeOptional = () => {
    dispatch({ type: 'update_place', placeId: id, patch: { backupDay: day } });
    toast(`${place.name}: אופציונלי ליום ${day}`, undo);
    onClose();
  };
  const addToDay = () => {
    const count = items.filter((i) => i.kind === 'stop').length;
    dispatch({ type: 'assign', placeId: id, day, position: count });
    toast(`${place.name}: נוסף ליום ${day}`, undo);
    onClose();
  };
  const travel = before?.kind === 'travel' ? before : null;
  const extra = [place.why, place.description].filter(Boolean);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-ink-900/40 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div dir="rtl" role="dialog" aria-modal="true" aria-label={`פרטי ${place.name}`} data-testid="week-detail" className="animate-rise flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-float">
        <div className="flex items-start gap-3 border-b border-sand-200 p-4" style={{ background: `color-mix(in srgb, ${color} 12%, white)` }}>
          <PlaceImage place={place} className="h-16 w-16 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1">
            <h3 className="text-[16px] leading-tight font-extrabold">{place.name}</h3>
            {place.area && <div className="text-[12px] text-ink-500">{place.area}</div>}
            <div className="mt-1 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-bold text-white" style={{ background: color }}>
              יום {day} · {dayName}
            </div>
          </div>
          <button onClick={onClose} aria-label="סגור" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-500 hover:bg-white"><X className="h-4 w-4" /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-[13px] leading-relaxed">
          {stop ? (
            <div className="flex items-center gap-2 rounded-xl bg-sand-50 px-3 py-2">
              <Clock className="h-4 w-4 text-ink-500" />
              <span className="font-bold tabular-nums" dir="ltr">{clock(stop.s)}–{clock(stop.e)}</span>
              {place.priority === 'spare' && <span className="rounded-full border border-dashed px-2 text-[11px] font-semibold" style={{ borderColor: color }}>אם נספיק</span>}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl bg-sand-50 px-3 py-2 font-semibold"><Sparkles className="h-4 w-4 text-ink-500" /> אופציונלי: מחכה בצד, בלי שעה</div>
          )}
          {stop?.problem && <div className={`rounded-xl px-3 py-2 text-[12.5px] font-bold ${stop.problem.level === 'closed' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>{stop.problem.text}</div>}
          {travel && (
            <div className="flex items-center gap-2 text-ink-600">
              {(() => {
                const m = MODE[travel.leg.mode];
                return <m.icon className="h-4 w-4" />;
              })()}
              הדרך לכאן: {MODE[travel.leg.mode].label} {travel.leg.minutes} דק׳
            </div>
          )}
          {extra.map((t, i) => <p key={i} className={i === 0 && place.why ? 'font-semibold text-ink-800' : 'text-ink-600'}>{t}</p>)}
          {place.note && <p className="rounded-xl bg-sand-50 px-3 py-2 text-ink-700">{place.note}</p>}
          {place.entry && (place.entry.last || place.entry.closes) && (
            <p className="text-ink-600">{place.entry.last ? `כניסה אחרונה ${place.entry.last}` : ''}{place.entry.last && place.entry.closes ? ' · ' : ''}{place.entry.closes ? `סוגר ${place.entry.closes}` : ''}</p>
          )}

          <div className="space-y-2 border-t border-sand-200 pt-3">
            <div className="text-[12px] font-extrabold text-ink-500">עריכת זמנים</div>
            {stop && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <label className="flex items-center gap-2"><span className="w-24 shrink-0 font-semibold">התחלה</span><input type="time" value={from} onChange={(e) => setFrom(e.target.value)} onBlur={(e) => retime('start', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label="שעת התחלה" className="h-8 rounded-lg border border-sand-300 px-2 font-bold tabular-nums" /></label>
                <label className="flex items-center gap-2"><span className="font-semibold">סיום</span><input type="time" value={to} onChange={(e) => setTo(e.target.value)} onBlur={(e) => retime('end', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label="שעת סיום" className="h-8 rounded-lg border border-sand-300 px-2 font-bold tabular-nums" /></label>
              </div>
            )}
            <div className="flex items-center gap-2">
              <span className="w-24 shrink-0 font-semibold">משך הביקור</span>
              <button onClick={() => setLength(length - 15)} aria-label="פחות רבע שעה" className="grid h-8 w-8 place-items-center rounded-full border border-sand-300 hover:bg-sand-50"><Minus className="h-4 w-4" /></button>
              <input
                type="number"
                min={15}
                max={600}
                step={5}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onBlur={() => setLength(Number(text) || length)}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                aria-label="משך הביקור בדקות"
                className="h-8 w-16 rounded-lg border border-sand-300 text-center font-bold tabular-nums"
              />
              <button onClick={() => setLength(length + 15)} aria-label="יותר רבע שעה" className="grid h-8 w-8 place-items-center rounded-full border border-sand-300 hover:bg-sand-50"><Plus className="h-4 w-4" /></button>
              <span className="text-[12px] text-ink-500">דקות</span>
            </div>
            {stop && (
              <div className="flex items-center gap-2">
                <span className="w-24 shrink-0 font-semibold">יציאה ביום {day}</span>
                <input type="time" value={hhmm(tl?.from ?? 540)} onChange={(e) => setStart(e.target.value)} aria-label={`שעת יציאה ביום ${day}`} className="h-8 rounded-lg border border-sand-300 px-2 font-bold tabular-nums" />
              </div>
            )}
            {stop && <p className="text-[11.5px] leading-snug text-ink-500">{first ? 'זו התחנה הראשונה: שינוי ההתחלה מזיז את שעת היציאה של כל היום. שינוי הסיום משנה את משך הביקור.' : 'התחלה מאוחרת יותר משאירה מרווח ריק לפני התחנה, וכל מה שאחריה זז איתו. התחלה מוקדמת יותר קודם מחזירה את המרווח, ואחר כך מקצרת את התחנה שלפניה. שינוי הסיום משנה את משך הביקור, והתחנות הבאות זזות.'}</p>}
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-sand-200 p-3">
          {stop ? (
            <button onClick={makeOptional} className="rounded-full border border-sand-300 px-4 py-1.5 text-[12.5px] font-bold hover:bg-sand-50">הפוך לאופציונלי</button>
          ) : (
            <button onClick={addToDay} className="rounded-full border border-sand-300 px-4 py-1.5 text-[12.5px] font-bold hover:bg-sand-50">הכנס ליום {day}</button>
          )}
          <button onClick={onClose} className="rounded-full bg-ink-900 px-5 py-1.5 text-[12.5px] font-bold text-white">סגור</button>
        </div>
      </div>
    </div>
  );
}
