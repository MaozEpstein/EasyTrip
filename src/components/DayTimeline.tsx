import { Bus, Car, Check, Footprints, ListOrdered, Moon, Plane, Sunset, Utensils, GanttChart } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { clock, exactClock } from '../../shared/plan';
import { dayTimeline, layoutTimeline, type TimelineStop } from '../../shared/timeline';
import type { Place, Trip } from '../../shared/types';
import { formatDuration } from '../lib/meta';
import { useApp } from '../store';
import { PlaceImage } from './PlaceImage';

const PER_HOUR = 76;
const MIN_STOP = 58;
const MODE = { drive: { label: 'נסיעה', icon: Car }, walk: { label: 'הליכה', icon: Footprints }, transit: { label: 'תחבורה ציבורית', icon: Bus }, fly: { label: 'טיסה', icon: Plane } } as const;

/** The switch between the list of a day and the day on a clock. The choice is kept on this device. */
export function DayViewSwitch({ className = '' }: { className?: string }) {
  const view = useApp((s) => s.dayView);
  const set = useApp((s) => s.setDayView);
  const btn = (id: 'list' | 'timeline', label: string, Icon: typeof ListOrdered) => (
    <button
      onClick={() => set(id)}
      aria-pressed={view === id}
      className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold transition ${view === id ? 'bg-white text-ink-900 shadow-card' : 'text-ink-500 hover:text-ink-800'}`}
    >
      <Icon className="h-3.5 w-3.5" /> {label}
    </button>
  );
  return (
    <div className={`flex w-fit gap-0.5 rounded-full bg-sand-100 p-0.5 ${className}`} role="group" aria-label="תצוגת היום">
      {btn('list', 'רשימה', ListOrdered)}
      {btn('timeline', 'ציר זמן', GanttChart)}
    </div>
  );
}

const nowMinutes = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/** One day laid on a clock: blocks sized by the time they take, the ways between them, free hours, the sunset, and a line for now. */
export function DayTimeline({ trip, day, color, live = false, done = [], onOpen }: { trip: Trip; day: number; color: string; live?: boolean; done?: string[]; onOpen: (p: Place) => void }) {
  useApp((s) => s.roadsTick);
  const tl = useMemo(() => dayTimeline(trip, day), [trip, day]);
  const [now, setNow] = useState(nowMinutes);
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => setNow(nowMinutes()), 30_000);
    return () => window.clearInterval(id);
  }, [live]);
  const lay = useMemo(() => (tl ? layoutTimeline(tl, PER_HOUR, MIN_STOP) : null), [tl]);
  if (!tl || !lay) return <p className="px-1 py-3 text-[13px] text-ink-500">אין עדיין שעות ליום הזה: אחרי שיש בו תחנות הוא מצויר כאן.</p>;

  const first = Math.floor(tl.from / 60);
  const last = Math.ceil(tl.until / 60);
  const hours = Array.from({ length: last - first + 1 }, (_, k) => first + k);
  const inside = (m: number) => m >= tl.from && m <= tl.until;
  const height = Math.max(lay.total, lay.y(last * 60)) + 8;
  const problems = tl.items.filter((i): i is TimelineStop => i.kind === 'stop' && i.problem !== null);

  return (
    <div data-testid="day-timeline">
      {problems.length > 0 && (
        <p className="mb-2 px-1 text-[12.5px] leading-snug text-amber-900">
          {problems.length === 1 ? 'תחנה אחת' : `${problems.length} תחנות`} עם שעות פתיחה שלא מתאימות: {problems.map((p) => p.place.name).join(', ')}. השעות מהמפה ויכולות להיות ישנות.
        </p>
      )}
      <div className="relative" style={{ height }} role="list" aria-label="ציר הזמן של היום">
        {hours.map((h) => (
          <div key={h} className="absolute inset-x-0" style={{ top: lay.y(h * 60) }} aria-hidden>
            <div className="border-t border-sand-200" />
            <span className="absolute start-0 -top-2 w-11 bg-sand-50 pe-1 text-[11px] text-ink-400 tabular-nums">{String(h % 24).padStart(2, '0')}:00</span>
          </div>
        ))}
        {tl.sunset !== null && inside(tl.sunset) && (
          <div className="absolute inset-x-0 z-[1] border-t-2 border-dashed border-amber-400/80" style={{ top: lay.y(tl.sunset) }}>
            <span className="absolute end-0 -top-3 flex items-center gap-1 bg-sand-50 px-1.5 text-[11px] font-bold text-amber-700">
              <Sunset className="h-3 w-3" /> שקיעה {exactClock(tl.sunset)}
            </span>
          </div>
        )}
        <div className="absolute inset-y-0 end-0 start-12">
          {lay.placed.map(({ item, top, height: h }, k) => {
            if (item.kind === 'free')
              return (
                <div key={k} role="listitem" className="absolute inset-x-0 flex items-center justify-center rounded-xl px-3 text-center text-[12px] text-ink-500" style={{ top: top + 2, height: Math.max(h - 4, 18), background: 'repeating-linear-gradient(135deg,#faf7f1 0 8px,#f2ede2 8px 16px)' }}>
                  {item.until === 'sunset' ? 'זמן חופשי עד השקיעה' : item.until === 'evening' ? 'זמן חופשי עד הערב' : 'זמן פנוי'} · {formatDuration(item.e - item.s) ?? ''}
                </div>
              );
            if (item.kind === 'lunch')
              return (
                <div key={k} role="listitem" className="absolute inset-x-0 flex items-center gap-2 rounded-xl bg-[#f4efe6] px-3 text-[12.5px] font-semibold text-ink-700" style={{ top: top + 1, height: Math.max(h - 2, 24) }}>
                  <Utensils className="h-3.5 w-3.5" /> הפסקת צהריים · {clock(item.s)}
                </div>
              );
            if (item.kind === 'travel') {
              const m = MODE[item.leg.mode];
              return (
                <div key={k} role="listitem" className="absolute inset-x-0 flex items-center gap-2 ps-3 text-[12px] text-ink-500" style={{ top, height: h }}>
                  <span className="h-full border-s-2 border-dotted border-sand-300" aria-hidden />
                  <m.icon className="h-3.5 w-3.5 shrink-0" /> {m.label} {item.leg.minutes} דק׳ · {item.leg.km < 1 ? `${Math.max(50, Math.round(item.leg.km * 100) * 10)} מ׳` : `${Math.round(item.leg.km)} ק״מ`}
                </div>
              );
            }
            const p = item.place;
            const was = done.includes(p.id);
            const spare = p.priority === 'spare';
            const bad = item.problem?.level === 'closed';
            return (
              <div key={k} role="listitem" className="absolute inset-x-0" style={{ top: top + 1, height: h - 2 }}>
                {item.open && (
                  <span
                    className={`absolute inset-y-0 -end-2 w-1.5 rounded-full ${bad ? 'bg-red-500' : item.problem ? 'bg-amber-500' : 'bg-sand-300'}`}
                    title={`שעות פתיחה: ${item.open.from !== null ? clock(item.open.from) : '…'}–${clock(item.open.to)}`}
                    style={{ top: Math.max(0, lay.y(item.open.from ?? item.s) - top), bottom: 'auto', height: Math.max(8, lay.y(item.open.to) - lay.y(item.open.from ?? item.s)) }}
                  />
                )}
                <button
                  onClick={() => onOpen(p)}
                  className={`flex h-full w-full items-stretch gap-2.5 overflow-hidden rounded-2xl p-1.5 text-start transition hover:shadow-card ${spare ? 'border-[1.5px] border-dashed border-[#9bb8d6] bg-white' : 'border border-transparent'} ${was ? 'opacity-55' : ''}`}
                  style={spare ? undefined : { background: `color-mix(in srgb, ${color} 12%, white)`, borderColor: `color-mix(in srgb, ${color} 28%, white)` }}
                >
                  <PlaceImage place={p} className={`h-full w-14 shrink-0 rounded-xl ${h < 90 ? 'max-h-[3.4rem] self-center' : ''}`} />
                  <span className="min-w-0 flex-1 self-center">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {was && <Check className="h-4 w-4 shrink-0 text-brand-600" />}
                      <span className={`text-[14px] leading-tight font-extrabold ${was ? 'line-through' : ''}`}>{p.name}</span>
                      {spare && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">אם נספיק</span>}
                      {p.evening && <Moon className="h-3.5 w-3.5 text-ink-400" aria-label="ערב" />}
                      {item.problem && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${bad ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>{item.problem.text}</span>}
                    </span>
                    <span className="block text-[12px] leading-snug text-ink-500 tabular-nums">
                      <span dir="ltr">{clock(item.s)}–{clock(item.e)}</span>
                      {p.durationMinutes ? ` · ${formatDuration(p.durationMinutes)}` : ''}
                    </span>
                  </span>
                </button>
              </div>
            );
          })}
          {live && inside(now) && (
            <div className="absolute inset-x-0 z-[5] border-t-2 border-[#d9342b]" style={{ top: lay.y(now) }}>
              <span className="absolute -top-2.5 -start-2 rounded-full bg-[#d9342b] px-2 py-px text-[11px] font-bold text-white">עכשיו {exactClock(now)}</span>
            </div>
          )}
        </div>
      </div>
      <p className="mt-2 px-1 text-[11.5px] leading-snug text-ink-400">השעות הן הערכה כללית, לא לוח זמנים. את הסדר משנים ב&quot;רשימה&quot;. הפס הצר בצד התחנה הוא שעות הפתיחה: אדום סגור, כתום מאוחר.</p>
    </div>
  );
}
