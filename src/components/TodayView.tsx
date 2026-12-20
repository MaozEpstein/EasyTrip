import { ArrowRight, Car, Check, ChevronDown, Clock, ExternalLink, Flame, LocateFixed, Navigation, PartyPopper, Phone, ShieldAlert, Sunset, Footprints, Bus, Plane } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { haversineKm } from '../../shared/geo';
import { hebrewHours } from '../../shared/hours';
import { clock, dayPlan, exactClock, type DayLeg, type DayPlan } from '../../shared/plan';
import { SITUATION_ROOM, lifeLine, missionPhones, tripCountries } from '../../shared/emergency';
import { dayDate } from '../../shared/shabbat';
import type { Place, Trip } from '../../shared/types';
import { startLive, stopLive } from '../lib/live';
import { todayOf } from '../lib/today';
import { dayColor, formatDuration } from '../lib/meta';
import { usePhone } from '../lib/phone';
import { useApp } from '../store';
import { MapView } from './LazyMap';
import { PlaceImage } from './PlaceImage';

const MODE: Record<DayLeg['mode'], { label: string; icon: typeof Car; maps: string | null }> = {
  drive: { label: 'נסיעה', icon: Car, maps: 'driving' },
  walk: { label: 'הליכה', icon: Footprints, maps: 'walking' },
  transit: { label: 'תחבורה ציבורית', icon: Bus, maps: 'transit' },
  fly: { label: 'טיסה', icon: Plane, maps: null },
};

const googleTo = (p: { lat: number; lng: number }, mode: string | null) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(6)},${p.lng.toFixed(6)}${mode ? `&travelmode=${mode}` : ''}`;
const wazeTo = (p: { lat: number; lng: number }) => `https://waze.com/ul?ll=${p.lat.toFixed(6)},${p.lng.toFixed(6)}&navigate=yes`;
const dateLabel = (iso: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : null);

/** "I'm on the trip": one day, what is next, and the way there. Read-only: the plan itself is changed in the planning screens. */
export function TodayView() {
  const trip = useApp((s) => s.trip);
  const mode = useApp((s) => s.tripMode)!;
  const { setTripDay, exitTripMode } = useApp.getState();
  const phone = usePhone();
  const day = Math.min(Math.max(mode.day, 1), Math.max(trip.daysCount, 1));
  const today = useMemo(() => todayOf(trip), [trip]);

  // After a reload the map's day comes back with the screen.
  useEffect(() => {
    useApp.setState({ shownDays: [day] });
  }, [day]);
  useEffect(() => () => stopLive(), []);

  const plan = useMemo(() => dayPlan(trip, day), [trip, day]);
  const color = dayColor(day);

  const list = (
    <div className="scroll-soft min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pt-3 pb-8">
      <NextStop plan={plan} done={mode.done} day={day} />
      <RestBlock plan={plan} />
      <AllStops plan={plan} done={mode.done} color={color} />
      <Logistics trip={trip} day={day} />
      <Emergency trip={trip} />
    </div>
  );
  const map = (
    <div className="relative h-full w-full">
      <MapView />
      <LiveButton />
    </div>
  );

  return (
    <div className="flex h-dvh flex-col bg-sand-50 text-ink-900">
      <header className="shrink-0 border-b border-sand-200 bg-white px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <div className="flex items-center gap-2">
          <button onClick={exitTripMode} aria-label="חזרה לתכנון" title="חזרה לתכנון" className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold text-ink-700 ring-1 ring-sand-200 transition hover:bg-sand-50">
            <ArrowRight className="h-4 w-4" /> לתכנון
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[16px] leading-tight font-extrabold">
              יום {day}
              {dateLabel(dayDate(trip, day)) && <span className="font-semibold text-ink-500"> · {dateLabel(dayDate(trip, day))}</span>}
              {today === day && <span className="ms-2 rounded-full bg-brand-50 px-2 py-0.5 align-middle text-[11px] font-bold text-brand-700">היום</span>}
            </div>
            <div className="truncate text-[12px] text-ink-500">{trip.title || trip.destination || 'הטיול'}</div>
          </div>
        </div>
        <div className="scrollbar-none -mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3" role="tablist" aria-label="ימי הטיול">
          {trip.days.map((d) => {
            const on = d.number === day;
            return (
              <button
                key={d.number}
                role="tab"
                aria-selected={on}
                onClick={() => setTripDay(d.number)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold transition ${on ? 'text-white shadow-card' : 'bg-white text-ink-700 ring-1 ring-sand-200 hover:ring-ink-300'}`}
                style={on ? { background: dayColor(d.number) } : undefined}
              >
                {d.number}
                {today === d.number && <span className="ms-1">•</span>}
              </button>
            );
          })}
        </div>
      </header>
      {phone ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="h-[38dvh] shrink-0">{map}</div>
          {list}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex w-[460px] max-w-[45vw] shrink-0 flex-col border-e border-sand-200">{list}</div>
          <div className="flex min-w-0 flex-1 flex-col p-3">
            <div className="relative min-h-0 flex-1 overflow-hidden rounded-3xl bg-sand-100">{map}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function LiveButton() {
  const live = useApp((s) => s.live);
  const dispatch = useApp((s) => s.dispatch);
  const on = live.status === 'on' || live.status === 'asking';
  const note =
    live.status === 'denied' ? 'הדפדפן חסם את המיקום. אפשר לאשר אותו בהגדרות האתר.' : live.status === 'unavailable' ? 'לא הצלחנו לקבל מיקום מהמכשיר.' : live.status === 'asking' ? 'מחפש מיקום…' : null;
  return (
    <div className="absolute bottom-9 left-3 z-[30] flex max-w-[80%] flex-col items-start gap-1.5">
      <div className="flex gap-1.5">
        <button
          onClick={() => (on ? stopLive() : startLive())}
          aria-pressed={on}
          title="המיקום נשאר במכשיר שלך ולא נשלח לשום מקום"
          className={`flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold shadow-card transition ${on ? 'bg-[#1d6fe8] text-white' : 'bg-white text-ink-800 ring-1 ring-sand-200 hover:ring-ink-300'}`}
        >
          <LocateFixed className="h-4 w-4" /> {on ? 'מיקום פתוח' : 'הצג את המיקום שלי'}
        </button>
        {live.pos && (
          <button onClick={() => dispatch({ type: 'focus_map', points: [{ lat: live.pos!.lat, lng: live.pos!.lng }] })} className="h-10 rounded-full bg-white px-3.5 text-[13px] font-bold text-[#1d6fe8] shadow-card ring-1 ring-sand-200">
            מרכז אותי
          </button>
        )}
      </div>
      {note && <p className="rounded-xl bg-white/95 px-2.5 py-1.5 text-[12px] leading-snug text-ink-600 shadow-card">{note}</p>}
    </div>
  );
}

function legInto(plan: DayPlan, i: number): DayLeg | null {
  return i === 0 ? plan.out : (plan.between[i - 1] ?? null);
}

function NextStop({ plan, done, day }: { plan: DayPlan; done: string[]; day: number }) {
  const toggleDone = useApp((s) => s.toggleDone);
  const dispatch = useApp((s) => s.dispatch);
  const setSelected = useApp((s) => s.setSelected);
  const setTripDay = useApp((s) => s.setTripDay);
  const daysCount = useApp((s) => s.trip.daysCount);
  const me = useApp((s) => s.live.pos);
  const i = plan.stops.findIndex((p) => !done.includes(p.id));

  if (!plan.stops.length)
    return (
      <Card>
        <p className="text-[15px] font-bold">אין תחנות מתוכננות ליום הזה</p>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-500">{plan.transfer ? 'זה יום מעבר בין בסיסים.' : 'אפשר להוסיף תחנות במסך התכנון.'}</p>
      </Card>
    );
  if (i === -1)
    return (
      <Card>
        <p className="flex items-center gap-2 text-[16px] font-extrabold">
          <PartyPopper className="h-5 w-5 text-brand-600" /> סיימתם את היום
        </p>
        {day < daysCount && (
          <button onClick={() => setTripDay(day + 1)} className="mt-3 h-10 rounded-full bg-brand-500 px-5 text-[14px] font-bold text-white shadow-card hover:bg-brand-600">
            ליום {day + 1}
          </button>
        )}
      </Card>
    );

  const p: Place = plan.stops[i];
  const leg = legInto(plan, i);
  const m = leg ? MODE[leg.mode] : null;
  const at = plan.schedule?.at[i];
  const hours = p.details?.hours ? (hebrewHours(p.details.hours) ?? p.details.hours) : null;
  const away = me ? haversineKm(me, p) : null;
  const dur = formatDuration(p.durationMinutes);
  return (
    <section className="overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-sand-200" aria-label="התחנה הבאה">
      <div className="relative">
        <PlaceImage place={p} className="h-36 w-full" />
        <span className="absolute top-3 right-3 rounded-full bg-black/55 px-3 py-1 text-[12px] font-bold text-white backdrop-blur">{done.length ? 'התחנה הבאה' : 'התחנה הראשונה'}</span>
        {p.priority === 'spare' && <span className="absolute top-3 left-3 rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-blue-700">אם נספיק</span>}
      </div>
      <div className="p-4">
        <h2 className="text-[19px] leading-snug font-extrabold">{p.name}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-600">
          {at !== undefined && (
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" /> בערך {clock(at)}
            </span>
          )}
          {m && leg && (
            <span className="flex items-center gap-1">
              <m.icon className="h-3.5 w-3.5" /> {m.label} {leg.minutes} דק׳ · {Math.round(leg.km)} ק״מ
            </span>
          )}
          {dur && <span>שהייה: {dur}</span>}
          {away !== null && <span className="font-semibold text-[#1d6fe8]">{away < 1 ? `כ-${Math.round(away * 1000)} מ׳` : `כ-${away.toFixed(1)} ק״מ`} ממך</span>}
        </div>
        {hours && <p className="mt-2 text-[13px] text-ink-700">שעות: {hours}</p>}
        {p.note && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] leading-relaxed text-amber-900">{p.note}</p>}
        {p.description && <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-ink-500">{p.description}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={googleTo(p, m?.maps ?? null)} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center gap-1.5 rounded-full bg-brand-500 px-5 text-[14px] font-bold text-white shadow-card hover:bg-brand-600">
            <Navigation className="h-4 w-4" /> ניווט ב-Google Maps
          </a>
          <a href={wazeTo(p)} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center gap-1.5 rounded-full bg-white px-4 text-[14px] font-bold text-ink-800 ring-1 ring-sand-300 hover:ring-ink-400">
            Waze <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            onClick={() => {
              setSelected(p.id);
              dispatch({ type: 'focus_map', points: [{ lat: p.lat, lng: p.lng }] });
            }}
            className="h-11 rounded-full px-4 text-[14px] font-semibold text-ink-700 ring-1 ring-sand-200 hover:bg-sand-50"
          >
            במפה
          </button>
          <button onClick={() => toggleDone(p.id)} className="flex h-11 items-center gap-1.5 rounded-full px-4 text-[14px] font-bold text-brand-700 ring-1 ring-brand-300 hover:bg-brand-50">
            <Check className="h-4 w-4" /> היינו כאן
          </button>
        </div>
      </div>
    </section>
  );
}

function RestBlock({ plan }: { plan: DayPlan }) {
  const rest = plan.rest;
  const sunset = plan.light ? exactClock(plan.light.set) : null;
  if (!rest && !sunset) return null;
  return (
    <div className="space-y-2">
      {rest && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 px-4 py-3 text-[14px] leading-snug font-semibold text-amber-900 ring-1 ring-amber-200">
          <Flame className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <span>
            {rest.resting
              ? `היום ${rest.resting.yomTov ? 'חג' : 'שבת'}: בלי נסיעות, הליכה בלבד.${rest.ends !== null ? ` היציאה בשעה ${exactClock(rest.ends)}.` : ''}`
              : `כניסת ${rest.eve?.name ?? 'שבת'} בשעה ${exactClock(rest.eve!.candle)}. כדאי להיות בלינה לפני.`}
          </span>
        </div>
      )}
      {sunset && (
        <p className="flex items-center gap-1.5 px-1 text-[13px] text-ink-500">
          <Sunset className="h-4 w-4" /> שקיעה בשעה {sunset}
          {plan.light && !plan.light.exact && ' (בערך)'}
        </p>
      )}
    </div>
  );
}

function AllStops({ plan, done, color }: { plan: DayPlan; done: string[]; color: string }) {
  const toggleDone = useApp((s) => s.toggleDone);
  const dispatch = useApp((s) => s.dispatch);
  const setSelected = useApp((s) => s.setSelected);
  if (plan.stops.length < 2) return null;
  return (
    <Card>
      <h3 className="mb-2 text-[14px] font-extrabold">כל היום</h3>
      <ul className="space-y-1">
        {plan.stops.map((p, i) => {
          const was = done.includes(p.id);
          const at = plan.schedule?.at[i];
          return (
            <li key={p.id} className="flex items-center gap-2.5">
              <button onClick={() => toggleDone(p.id)} aria-pressed={was} aria-label={was ? `לבטל סימון: ${p.name}` : `סימון שהיינו: ${p.name}`} className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-bold ring-2 transition ${was ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white text-white ring-sand-300'}`} style={!was ? { background: color, boxShadow: 'none' } : undefined}>
                {was ? <Check className="h-4 w-4" /> : i + 1}
              </button>
              <button
                onClick={() => {
                  setSelected(p.id);
                  dispatch({ type: 'focus_map', points: [{ lat: p.lat, lng: p.lng }] });
                }}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1.5 text-start hover:bg-sand-50"
              >
                <span className={`min-w-0 flex-1 truncate text-[14px] font-semibold ${was ? 'text-ink-400 line-through' : ''}`}>{p.name}</span>
                {p.priority === 'spare' && <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">אם נספיק</span>}
                {at !== undefined && <span className="shrink-0 text-[12px] text-ink-400">{clock(at)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Logistics({ trip, day }: { trip: Trip; day: number }) {
  const items = trip.logistics.filter((l) => l.day === day || l.day === null);
  if (!items.length) return null;
  return (
    <Card>
      <h3 className="mb-2 text-[14px] font-extrabold">הזמנות ופרטים</h3>
      <ul className="space-y-2.5">
        {items.map((l) => (
          <li key={l.id} className="text-[13px] leading-relaxed">
            <div className="font-bold text-ink-900">
              {l.title}
              {l.day === null && <span className="ms-1.5 text-[11px] font-medium text-ink-400">לכל הטיול</span>}
            </div>
            {l.detail && <div className="whitespace-pre-wrap text-ink-600">{l.detail}</div>}
            {l.link && /^https?:\/\//.test(l.link) && (
              <a href={l.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 underline-offset-2 hover:underline">
                פתיחה <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Emergency({ trip }: { trip: Trip }) {
  const countries = tripCountries(trip).slice(0, 4);
  const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;
  return (
    <details className="group rounded-3xl bg-white shadow-card ring-1 ring-sand-200">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3.5 text-[14px] font-extrabold">
        <ShieldAlert className="h-4 w-4 text-coral-600" /> חירום ושגרירות
        <ChevronDown className="ms-auto h-4 w-4 text-ink-400 transition group-open:rotate-180" />
      </summary>
      <div className="space-y-3 px-4 pb-4 text-[13px] leading-relaxed">
        {countries.map((c) => {
          const nums = [c.all && `חירום ${c.all}`, c.police && `משטרה ${c.police}`, c.ambulance && `אמבולנס ${c.ambulance}`, c.fire && `כיבוי ${c.fire}`].filter(Boolean);
          const urgent = missionPhones(c).urgent;
          const call = lifeLine(c);
          return (
            <div key={c.name}>
              <div className="font-bold">{c.name}</div>
              <div className="text-ink-600">{nums.join(' · ')}</div>
              {c.more && <div className="text-ink-500">{c.more}</div>}
              <div className="mt-1.5 flex flex-wrap gap-2">
                {call && (
                  <a href={tel(call)} className="flex h-9 items-center gap-1.5 rounded-full bg-coral-50 px-3.5 text-[13px] font-bold text-coral-600 ring-1 ring-coral-500/30">
                    <Phone className="h-3.5 w-3.5" /> חיוג ל-{call}
                  </a>
                )}
                {urgent && (
                  <a href={tel(urgent)} dir="ltr" className="flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-ink-700 ring-1 ring-sand-300">
                    <Phone className="h-3.5 w-3.5" /> שגרירות {c.embassy}: {urgent}
                  </a>
                )}
              </div>
            </div>
          );
        })}
        <a href={tel(SITUATION_ROOM)} dir="ltr" className="flex h-9 w-fit items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-ink-700 ring-1 ring-sand-300">
          <Phone className="h-3.5 w-3.5" /> חדר המצב של משרד החוץ: {SITUATION_ROOM}
        </a>
        <p className="text-[12px] text-ink-400">מספרים עלולים להשתנות: כדאי לוודא לפני הנסיעה.</p>
      </div>
    </details>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-sand-200">{children}</section>;
}
