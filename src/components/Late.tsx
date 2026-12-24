import { Check, Clock, Hourglass, Undo2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { lateReplan } from '../../shared/late';
import { clock, dayPlan } from '../../shared/plan';
import { useApp } from '../store';

const nowMinutes = () => {
  const d = new Date();
  return Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5;
};
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const parse = (v: string) => (/^\d{2}:\d{2}$/.test(v) ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5)) : null);

/**
 * "We are late": from this hour and this place, what of the rest of the day still fits.
 * Only a suggestion: nothing changes until it is taken, and taking it can be undone here.
 */
export function LateCard({ day, done }: { day: number; done: string[] }) {
  const trip = useApp((s) => s.trip);
  const me = useApp((s) => s.live.pos);
  const dispatch = useApp((s) => s.dispatch);
  const [open, setOpen] = useState(false);
  const [time, setTime] = useState(() => hhmm(nowMinutes()));
  const [from, setFrom] = useState<'last' | 'me'>('last');
  const [applied, setApplied] = useState<{ order: string[]; spare: { id: string; was: 'must' | 'normal' | 'spare' | undefined }[] } | null>(null);

  const now = parse(time);
  const stops = useMemo(() => dayPlan(trip, day).stops, [trip, day]);
  const result = useMemo(() => (open && now !== null ? lateReplan(trip, { day, now, done, at: from === 'me' && me ? { lat: me.lat, lng: me.lng } : null }) : null), [open, trip, day, now, done, from, me]);
  if (!stops.length) return null;

  const take = () => {
    if (!result) return;
    const before = { order: stops.map((p) => p.id), spare: result.toSpare.map((id) => ({ id, was: trip.places[id]?.priority })) };
    for (const id of result.toSpare) dispatch({ type: 'update_place', placeId: id, patch: { priority: 'spare' } });
    if (result.reordered) dispatch({ type: 'order_day', day, placeIds: result.order });
    setApplied(before);
  };
  const undo = () => {
    if (!applied) return;
    for (const s of applied.spare) dispatch({ type: 'update_place', placeId: s.id, patch: { priority: s.was === 'must' || s.was === 'spare' ? s.was : 'normal' } });
    dispatch({ type: 'order_day', day, placeIds: applied.order });
    setApplied(null);
  };
  const name = (id: string) => trip.places[id]?.name ?? '';

  if (!open)
    return (
      <button onClick={() => { setTime(hhmm(nowMinutes())); setApplied(null); setOpen(true); }} className="flex w-full items-center gap-2 rounded-3xl bg-white px-4 py-3 text-start text-[14px] font-bold text-ink-800 shadow-card ring-1 ring-sand-200 hover:ring-ink-300">
        <Hourglass className="h-4 w-4 text-amber-600" /> אנחנו מאחרים?
        <span className="ms-auto text-[12px] font-medium text-ink-500">מה עוד נכנס להיום</span>
      </button>
    );

  const keepChip = (p: 'must' | 'normal' | 'spare') => (p === 'spare' ? <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">אם נספיק</span> : null);
  return (
    <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-sand-200" aria-label="אנחנו מאחרים">
      <div className="flex items-center gap-2">
        <h3 className="flex items-center gap-2 text-[14px] font-extrabold"><Hourglass className="h-4 w-4 text-amber-600" /> אנחנו מאחרים</h3>
        <button onClick={() => setOpen(false)} aria-label="סגירה" className="ms-auto grid h-8 w-8 place-items-center rounded-full text-ink-500 hover:bg-sand-100"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-[13px]">
        <label className="flex items-center gap-2 font-semibold text-ink-700">
          <Clock className="h-4 w-4" /> עכשיו
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-9 rounded-lg px-2 ring-1 ring-sand-300" />
        </label>
        <div className="flex gap-1 rounded-full bg-sand-100 p-1" role="group" aria-label="איפה אתם">
          <button onClick={() => setFrom('last')} aria-pressed={from === 'last'} className={`h-8 rounded-full px-3 text-[12.5px] font-bold ${from === 'last' ? 'bg-white shadow-card' : 'text-ink-500'}`}>אחרי התחנה האחרונה</button>
          <button onClick={() => setFrom('me')} disabled={!me} title={me ? '' : 'צריך לפתוח את המיקום במפה'} aria-pressed={from === 'me'} className={`h-8 rounded-full px-3 text-[12.5px] font-bold disabled:opacity-40 ${from === 'me' ? 'bg-white shadow-card' : 'text-ink-500'}`}>המיקום שלי</button>
        </div>
      </div>
      {now === null && <p className="mt-3 text-[13px] text-ink-500">צריך לבחור שעה.</p>}
      {result && (
        <div className="mt-3 space-y-3">
          <p className={`rounded-xl px-3 py-2 text-[13.5px] leading-relaxed font-semibold ${result.state === 'tight' ? 'bg-amber-50 text-amber-900' : 'bg-brand-50 text-brand-700'}`}>{result.summary}</p>
          {result.keep.length > 0 && (
            <ul className="space-y-1">
              {result.keep.map((k) => (
                <li key={k.id} className="flex items-center gap-2 text-[13.5px]">
                  <span className="w-12 shrink-0 text-ink-500">{clock(k.arrive)}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{k.name}</span>
                  {keepChip(k.priority)}
                  {k.wait >= 10 && <span className="shrink-0 text-[11.5px] text-ink-400">ממתינים {k.wait} דק׳</span>}
                </li>
              ))}
            </ul>
          )}
          {result.dropped.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[12.5px] font-bold text-ink-600">לא נכנס</div>
              {result.dropped.map((d) => (
                <p key={d.id} className="rounded-xl bg-sand-50 px-3 py-2 text-[13px] leading-relaxed text-ink-700">
                  {d.text}
                  {d.priority === 'must' && <span className="ms-1 font-bold text-amber-800">סימנתם אותה כחובה, ולכן היא נשארת ברשימה. אפשר להעביר אותה ליום אחר.</span>}
                  {d.priority === 'normal' && <span className="ms-1 text-ink-500">אפשר להעביר ל&quot;אם נספיק&quot;.</span>}
                </p>
              ))}
            </div>
          )}
          {applied ? (
            <div className="flex items-center gap-2 text-[13px] font-semibold text-brand-700">
              <Check className="h-4 w-4" /> ההצעה הוחלה.
              <button onClick={undo} className="ms-auto flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold text-ink-700 ring-1 ring-sand-300 hover:bg-sand-50"><Undo2 className="h-3.5 w-3.5" /> ביטול</button>
            </div>
          ) : (
            (result.toSpare.length > 0 || result.reordered) && (
              <div className="flex flex-wrap gap-2">
                <button onClick={take} className="h-10 rounded-full bg-brand-500 px-4 text-[13.5px] font-bold text-white shadow-card hover:bg-brand-600">
                  {result.toSpare.length ? `להעביר ל"אם נספיק" ${result.reordered ? 'ולסדר מחדש' : ''}` : 'לסדר מחדש'}
                </button>
                <button onClick={() => setOpen(false)} className="h-10 rounded-full px-4 text-[13.5px] font-semibold text-ink-700 ring-1 ring-sand-300 hover:bg-sand-50">להשאיר כמו שזה</button>
              </div>
            )
          )}
          {result.toSpare.length > 0 && !applied && <p className="text-[12px] text-ink-500">יעברו ל&quot;אם נספיק&quot;: {result.toSpare.map(name).join(', ')}.</p>}
        </div>
      )}
    </section>
  );
}
