import { CalendarDays, ExternalLink, RefreshCw, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dayPlan } from '../../shared/plan';
import { siteOf, sourcesOfArea, tripSources } from '../../shared/sources';
import type { Trip } from '../../shared/types';
import { dayLook, dayWeather, deg, ownDate, easyMonths, loadMonths, loadOfficialAlerts, lookOf, monthLook, monthsOf, rainAhead, severeSigns, sunTimes, uvWord, weatherPoint, weatherTips, windWord, slotOf, type DayWeather, type HourWeather, type Mood, type OfficialAlert, type WeatherTip, type WeatherWhen, type YearOfMonths } from '../../shared/weather';
import { dayColor } from '../lib/meta';
import { usePhone } from '../lib/phone';
import { isoOf } from '../lib/today';
import { hasHours, refreshWeather, useDayWeather, useHours, useWeatherUi, useWhen } from '../lib/weather';
import { useApp } from '../store';

const WEEKDAY = new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' });
const WEEKDAY_SHORT = new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: 'UTC' });
const MONTH = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const MONTH_ONLY = new Intl.DateTimeFormat('he-IL', { month: 'long', timeZone: 'UTC' });
const asDate = (slot: string) => new Date(`${slot.length === 7 ? `${slot}-01` : slot}T00:00:00Z`);
const dm = (slot: string) => `${Number(slot.slice(8, 10))}.${Number(slot.slice(5, 7))}`;
const slotLabel = (slot: string, long = false) => (slot.length === 7 ? MONTH.format(asDate(slot)) : `${(long ? WEEKDAY : WEEKDAY_SHORT).format(asDate(slot))} ${dm(slot)}`);
/** Numbers and clocks read left to right inside the Hebrew line. */
const Ltr = ({ children, className }: { children: React.ReactNode; className?: string }) => <span dir="ltr" className={className} style={{ unicodeBidi: 'isolate' }}>{children}</span>;

/** The sky of each kind of day, as a soft wash behind dark text: the figures stay easy to read on all of them. */
const SKY: Record<Mood, { from: string; to: string; glow: string }> = {
  sun: { from: '#fff4d6', to: '#ffe1bd', glow: '#ffc94d' },
  fair: { from: '#e9f3ff', to: '#fff0d8', glow: '#ffd36b' },
  cloud: { from: '#eef1f5', to: '#dde4ee', glow: '#c5cfdd' },
  fog: { from: '#f1f2f3', to: '#e2e5e8', glow: '#cfd4d9' },
  rain: { from: '#e1ecfa', to: '#c9daf1', glow: '#8fb4e8' },
  storm: { from: '#e2e2f3', to: '#c8c9e6', glow: '#8f8fd6' },
  snow: { from: '#f2f8fc', to: '#dcebf7', glow: '#b8dcf5' },
  night: { from: '#e6e9f2', to: '#d3d8e8', glow: '#aab4d4' },
};

// ---------------------------------------------------------------------------------------------------------------------
// The small signs on the board
// ---------------------------------------------------------------------------------------------------------------------

const tipTone = (tips: WeatherTip[]) => (tips.some((t) => t.tone === 'warn') ? 'warn' : null);

/**
 * The weather of a day in one small sign: the sky, the high and the low. A click opens the full window on that day.
 * What is only the usual of the season wears a dashed edge, so it is never taken for a forecast.
 */
export function WeatherChip({ day, size = 'md', inside = false, className = '' }: { day: number; size?: 'sm' | 'md'; /** Inside another button: drawn as a span that still answers a click. */ inside?: boolean; className?: string }) {
  const trip = useApp((s) => s.trip);
  const { weather: w, when } = useDayWeather(day);
  const show = useWeatherUi((s) => s.show);
  if (!w) return null;
  const look = dayLook(w);
  const warn = tipTone(weatherTips(trip, day, when)) === 'warn';
  const typical = w.kind === 'typical';
  const title = `${typical ? 'אופייני לעונה (לא תחזית)' : 'תחזית'}: ${look.text}. ${deg(w.tmin)} עד ${deg(w.tmax)}, ${typical ? `גשם בכ-${w.rainChance}% מהימים` : `סיכוי לגשם ${Math.round(w.rainChance)}%`}. לחצו לפירוט`;
  const cls = `inline-flex shrink-0 items-center gap-1 rounded-full font-semibold whitespace-nowrap transition hover:shadow-card ${size === 'sm' ? 'px-1.5 py-0.5 text-[11.5px]' : 'px-2 py-0.5 text-[12.5px]'} ${
    warn ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-300' : typical ? 'bg-white/70 text-ink-600 [outline:1px_dashed_var(--color-ink-300)] [outline-offset:-1px]' : 'bg-white text-ink-800 ring-1 ring-sand-200'
  } ${className}`;
  const body = (
    <>
      <span className={size === 'sm' ? 'text-[13px] leading-none' : 'text-[14px] leading-none'} aria-hidden>{look.emoji}</span>
      <Ltr>
        {deg(w.tmax)}
        {size === 'md' && <span className="font-normal text-ink-400">/{deg(w.tmin)}</span>}
      </Ltr>
    </>
  );
  const open = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    e.preventDefault();
    show(day);
  };
  if (inside)
    return (
      <span role="button" tabIndex={0} title={title} aria-label={title} onClick={open} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && open(e)} className={`${cls} cursor-pointer`}>
        {body}
      </span>
    );
  return (
    <button type="button" title={title} aria-label={title} onClick={open} className={cls}>
      {body}
    </button>
  );
}

/** The way into the weather of the whole trip, from the top bar. It shows even before a date is set: the window asks for one. */
export function WeatherButton({ className = '' }: { className?: string }) {
  const trip = useApp((s) => s.trip);
  const tripMode = useApp((s) => s.tripMode);
  const show = useWeatherUi((s) => s.show);
  useWeatherUi((s) => s.tick);
  const when = useWhen(trip);
  if (!trip.days.length) return null;
  const first = trip.days.map((d) => dayWeather(trip, d.number, when)).find((w) => w !== null);
  return (
    <button onClick={() => show(tripMode?.day ?? 1)} title="מזג האוויר בכל ימי הטיול" aria-label="מזג אוויר" className={className}>
      <span className="text-[15px] leading-none" aria-hidden>{first ? dayLook(first).emoji : '🌤️'}</span> <span className="@max-[1300px]:hidden">מזג אוויר</span>
    </button>
  );
}

/** Trip mode, at the top of the day screen: how it is right now, and a tap for the rest. */
export function WeatherNow({ day }: { day: number }) {
  const trip = useApp((s) => s.trip);
  const { weather: w, point, slot } = useDayWeather(day);
  const show = useWeatherUi((s) => s.show);
  const { hours } = useHours(point, slot && slot === ownDate(trip, day) ? slot : null);
  const now = hours?.now;
  const look = now ? lookOf(now.code, now.isDay) : w ? dayLook(w) : null;
  return (
    <button
      onClick={() => show(day)}
      title="מזג האוויר של היום, לפי שעות"
      aria-label="מזג אוויר"
      className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-sand-50 px-3 text-[14px] font-extrabold text-ink-900 ring-1 ring-sand-200 transition hover:bg-white"
    >
      <span className="text-[19px] leading-none" aria-hidden>{look?.emoji ?? '🌤️'}</span>
      {now ? <Ltr>{deg(now.temp)}</Ltr> : w ? <Ltr>{deg(w.tmax)}<span className="font-semibold text-ink-400">/{deg(w.tmin)}</span></Ltr> : <span className="text-[13px] font-bold">מזג אוויר</span>}
    </button>
  );
}

/** Trip mode, above the next stop: rain on its way in the hours left of today. Silent when the sky stays dry. */
export function RainAlert({ day }: { day: number }) {
  const trip = useApp((s) => s.trip);
  const { point, slot } = useDayWeather(day);
  const show = useWeatherUi((s) => s.show);
  const today = slot !== null && slot === isoOf(new Date()) && slot === ownDate(trip, day);
  const { hours } = useHours(point, today ? slot : null);
  if (!today || !hours) return null;
  const from = hours.now?.hour ?? new Date().getHours();
  const rain = rainAhead(hours, from);
  if (!rain) return null;
  const clock = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
  return (
    <button onClick={() => show(day)} className="flex w-full items-center gap-2.5 rounded-2xl bg-[#e6f0fc] px-4 py-3 text-start text-[14px] leading-snug font-semibold text-[#1c4f8f] ring-1 ring-[#bcd4f2] transition hover:bg-[#dbe9fa]">
      <span className="text-[20px] leading-none" aria-hidden>🌧️</span>
      <span className="min-w-0 flex-1">
        {rain.from <= from ? 'גשם עכשיו' : <>גשם מ-<Ltr>{clock(rain.from)}</Ltr></>}
        {rain.until < 24 && <> עד <Ltr>{clock(rain.until)}</Ltr> בערך</>}
      </span>
      <span className="shrink-0 text-[12px] font-bold underline-offset-2 hover:underline">לפי שעות</span>
    </button>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The window
// ---------------------------------------------------------------------------------------------------------------------

/** The weather window: one day in full, with the other days of the trip a tap away. Mounted once, opened from anywhere. */
export function WeatherDialog() {
  const open = useWeatherUi((s) => s.open);
  const close = useWeatherUi((s) => s.close);
  const phone = usePhone();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);
  if (!open) return null;
  return (
    <div className={`fixed inset-0 z-[80] flex bg-ink-900/45 backdrop-blur-[2px] ${phone ? 'items-end' : 'items-center justify-center p-4'}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="מזג אוויר"
        className={`animate-rise flex w-full flex-col overflow-hidden bg-sand-50 shadow-float ${phone ? 'max-h-[92dvh] rounded-t-[28px]' : 'max-h-[92vh] max-w-[640px] rounded-[28px] ring-1 ring-sand-200'}`}
      >
        <div data-weather-scroll className="scrollbar-none min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          <Sheet day={open.day} />
        </div>
      </div>
    </div>
  );
}

function Sheet({ day }: { day: number }) {
  const trip = useApp((s) => s.trip);
  const show = useWeatherUi((s) => s.show);
  const close = useWeatherUi((s) => s.close);
  const loading = useWeatherUi((s) => s.loading);
  const failed = useWeatherUi((s) => s.failed);
  const shown = trip.days.some((d) => d.number === day) ? day : (trip.days[0]?.number ?? 1);
  const { weather: w, when, slot, point } = useDayWeather(shown);
  const [picking, setPicking] = useState(false);
  const own = ownDate(trip, 1) !== null;
  // The window never waits for a tap on "refresh": a day that has nothing yet is read as soon as it is shown.
  const lacking = Boolean(when && point && !w);
  useEffect(() => {
    if (lacking) void refreshWeather();
  }, [lacking, shown, slot]);
  const mood: Mood = w ? dayLook(w).mood : 'fair';
  const sky = SKY[mood];
  const dayName = trip.days.find((d) => d.number === shown);
  const movingTrip = new Set(trip.days.map((d) => weatherPoint(trip, d.number)?.name).filter(Boolean)).size > 1;

  return (
    <>
      {/* The sky of the day. */}
      <div className="relative shrink-0 overflow-hidden px-5 pt-5 pb-5 transition-colors duration-500 sm:px-7" style={{ background: `linear-gradient(160deg, ${sky.from}, ${sky.to})` }}>
        <div className="pointer-events-none absolute -top-16 -left-10 h-56 w-56 rounded-full opacity-60 blur-3xl" style={{ background: sky.glow }} aria-hidden />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-bold text-ink-700">
              <span className="grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[12px] font-extrabold text-white" style={{ background: dayColor(shown) }}>{shown}</span>
              <span>יום {shown}{slot ? ` · ${slotLabel(slot, true)}` : ''}</span>
            </div>
            <h2 className="mt-1 truncate text-[20px] leading-tight font-extrabold text-ink-900">
              {point?.name || dayName?.title || trip.destination || 'מזג אוויר'}
              {w?.elevation !== undefined && w.elevation >= 600 && <span className="ms-2 text-[13px] font-bold text-ink-600">גובה <Ltr>{w.elevation.toLocaleString('en-US')}</Ltr> מ׳</span>}
            </h2>
          </div>
          <button onClick={close} aria-label="סגור" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/70 text-ink-700 transition hover:bg-white hover:text-ink-900">
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {w ? (
          <Hero w={w} />
        ) : (
          <div className="relative mt-4 flex items-center gap-3">
            <span className="text-[56px] leading-none" aria-hidden>🌤️</span>
            <p className="text-[15px] leading-snug font-semibold text-ink-700">
              {!when ? 'מתי נוסעים? בחרו חודש או תאריך, ונראה מה מזג האוויר שם.' : !point ? 'ליום הזה עוד אין מקום: צריך יעד, אזור או תחנה כדי לבדוק את מזג האוויר.' : loading ? 'בודק את מזג האוויר…' : failed ? 'לא הצלחנו לקבל את מזג האוויר.' : 'בודק את מזג האוויר…'}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-5 px-5 pt-4 pb-5 sm:px-7">
        {(!own || picking) && <WhenPicker trip={trip} when={when} open={!when || picking} onToggle={() => setPicking((p) => !p)} />}

        {when && trip.days.length > 1 && <DayStrip trip={trip} when={when} shown={shown} onPick={show} />}

        {w && point && (
          <>
            {w.kind === 'typical' && (
              <p className="rounded-2xl bg-white px-4 py-3 text-[13px] leading-relaxed text-ink-600 ring-1 ring-sand-200">
                <b className="text-ink-900">זו לא תחזית.</b> {slot && slot.length === 10 && slot < isoOf(new Date()) ? 'התאריך הזה כבר עבר, אז מוצג' : 'עוד מוקדם מדי לתחזית, אז מוצג'} מה שהיה כאן {slot?.length === 7 ? `בחודש ${MONTH_ONLY.format(asDate(slot))}` : 'בתאריכים האלה'} בשנים {w.years ? <Ltr>{w.years[0]}–{w.years[1]}</Ltr> : 'האחרונות'}.
                {slot?.length === 10 && slot > isoOf(new Date()) && ' תחזית אמיתית תופיע כאן מעצמה כשבועיים לפני היום הזה.'}
                {movingTrip && <span className="mt-1 block"><b className="text-ink-900">למה הימים שונים זה מזה?</b> בגלל המקום, לא בגלל התאריך: כל יום נבדק היכן שהתחנות שלו נמצאות, גם כשהלינה במקום אחר. כל אלף מטר גובה מורידים בערך שש מעלות.</span>}
              </p>
            )}
            {slot && <Hours key={`${slot}|${w.kind}`} trip={trip} day={shown} point={point} date={slot} own={slot === ownDate(trip, shown)} usual={!(w.kind === 'forecast' && hasHours(slot))} />}
            <Details w={w} point={point} />
            <Tips trip={trip} day={shown} when={when} />
            <Warnings trip={trip} day={shown} w={w} point={point} />
          </>
        )}

        {when && !w && failed && !loading && (
          <button onClick={() => void refreshWeather(true)} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-500 text-[14px] font-bold text-white shadow-card transition hover:bg-brand-600">
            <RefreshCw className="h-4 w-4" /> לנסות שוב
          </button>
        )}
        {when && !w && loading && <div className="h-40 animate-pulse rounded-3xl bg-sand-200/70" />}

        <Foot w={w} loading={loading} />
      </div>
    </>
  );
}

function Hero({ w }: { w: DayWeather }) {
  const look = dayLook(w);
  const typical = w.kind === 'typical';
  return (
    <div className="relative mt-4">
      <div className="flex items-center gap-4">
        <span key={look.emoji} className="animate-pop text-[76px] leading-none drop-shadow-[0_6px_10px_rgb(27_36_48/0.18)]" aria-hidden>{look.emoji}</span>
        <div className="min-w-0">
          <div className="flex items-end gap-3" dir="ltr">
            <div className="text-center">
              <div className="text-[30px] leading-none font-bold text-ink-500">{deg(w.tmin)}</div>
              <div className="mt-1 text-[11px] font-bold text-ink-500">{typical ? 'לילה רגיל' : 'מינימום'}</div>
            </div>
            <div className="text-center">
              <div className="text-[58px] leading-[0.9] font-extrabold tracking-tight text-ink-900">{deg(w.tmax)}</div>
              <div className="mt-1 text-[11px] font-bold text-ink-600">{typical ? 'יום רגיל' : 'מקסימום'}</div>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-extrabold ${typical ? 'bg-white/80 text-ink-700 [outline:1.5px_dashed_var(--color-ink-300)] [outline-offset:-1.5px]' : 'bg-brand-600 text-white'}`}>
          {typical ? 'אופייני לעונה' : <><span className="h-1.5 w-1.5 rounded-full bg-white" /> תחזית</>}
        </span>
        <p className="text-[16px] leading-snug font-bold text-ink-900">{look.text}</p>
      </div>
    </div>
  );
}

/** For a trip that has no date: a month or a date to look at. It stays in this window and changes nothing in the trip. */
function WhenPicker({ trip, when, open, onToggle }: { trip: Trip; when: WeatherWhen; open: boolean; onToggle: () => void }) {
  const setPick = useWeatherUi((s) => s.setPick);
  const pick = useWeatherUi((s) => s.pick);
  const name = trip.destination ?? trip.title ?? '';
  const choose = (p: string | null) => {
    setPick(p, name);
    if (p && open && when) onToggle();
    void Promise.resolve().then(() => refreshWeather());
  };
  const current = when ? ('start' in when ? when.start : when.month) : null;
  const fromTrip = current !== null && current === trip.startMonth && !pick;

  if (!open && when)
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-white px-4 py-2.5 text-[13px] text-ink-700 ring-1 ring-sand-200">
        <CalendarDays className="h-4 w-4 shrink-0 text-ink-400" />
        <span className="min-w-0 flex-1">
          מוצג לפי <b className="text-ink-900">{'start' in when ? `יציאה ב-${dm(when.start)}.${when.start.slice(0, 4)}` : MONTH.format(asDate(when.month))}</b>
          <span className="text-ink-500">{fromTrip ? ' · החודש של הטיול' : ' · רק כאן, התאריך של הטיול לא משתנה'}</span>
        </span>
        <button onClick={onToggle} className="shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-bold text-brand-700 hover:bg-brand-50">שינוי</button>
      </div>
    );

  return (
    <section className="rounded-3xl bg-white p-4 ring-1 ring-sand-200">
      <h3 className="text-[15px] font-extrabold text-ink-900">לאיזה זמן לבדוק?</h3>
      <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-500">הבחירה משמשת רק את מזג האוויר. התאריך של הטיול עצמו נשאר כמו שהוא.</p>
      <div className="mt-3">
        <MonthStrip trip={trip} current={current} onPick={choose} />
      </div>
      <label className="mt-3 flex flex-wrap items-center gap-2 text-[13px] font-semibold text-ink-700">
        או היום הראשון של הטיול:
        <input
          type="date"
          min={isoOf(new Date())}
          value={current?.length === 10 ? current : ''}
          onChange={(e) => e.target.value && choose(e.target.value)}
          className="h-10 rounded-xl bg-sand-50 px-3 text-[14px] font-semibold text-ink-900 ring-1 ring-sand-200 outline-none focus:ring-2 focus:ring-brand-400"
        />
        {pick && (
          <button type="button" onClick={() => choose(null)} className="rounded-full px-2.5 py-1 text-[12.5px] font-bold text-ink-500 hover:bg-sand-100 hover:text-ink-900">ניקוי</button>
        )}
      </label>
    </section>
  );
}

function DayStrip({ trip, when, shown, onPick }: { trip: Trip; when: WeatherWhen; shown: number; onPick: (day: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [shown]);
  // Where each day is: on a trip that moves, the place explains most of the difference between days.
  const places = Object.fromEntries(trip.days.map((d) => [d.number, weatherPoint(trip, d.number)?.name ?? '']));
  const several = new Set(Object.values(places).filter(Boolean)).size > 1;
  // How high each day is, shown when the trip climbs: a thousand metres up is about six degrees colder.
  const high = trip.days.map((d) => dayWeather(trip, d.number, when)?.elevation).filter((e) => e !== undefined);
  const heights = high.length > 1 && Math.max(...high) - Math.min(...high) >= 300;
  return (
    <div ref={box} role="tablist" aria-label="ימי הטיול" className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:-mx-7 sm:px-7">
      {trip.days.map((d) => {
        const w = dayWeather(trip, d.number, when);
        const slot = slotOf(when, d.number);
        const on = d.number === shown;
        const color = dayColor(d.number);
        const warn = w ? tipTone(weatherTips(trip, d.number, when)) === 'warn' : false;
        return (
          <button
            key={d.number}
            role="tab"
            aria-selected={on}
            onClick={() => onPick(d.number)}
            className={`relative flex min-w-[76px] flex-1 shrink-0 flex-col items-center rounded-2xl px-1 pt-2 pb-2 transition sm:max-w-[120px] ${on ? 'bg-white shadow-card ring-2' : 'bg-white/60 ring-1 ring-sand-200 hover:bg-white'}`}
            style={on ? ({ '--tw-ring-color': color } as React.CSSProperties) : undefined}
          >
            {warn && <span className="absolute top-1.5 left-1.5 h-2 w-2 rounded-full bg-amber-500" title="יש המלצה ליום הזה" />}
            <span className="grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-extrabold text-white" style={{ background: color }}>{d.number}</span>
            <span className="mt-1 text-[11px] leading-tight font-semibold text-ink-500">{slot && slot.length === 10 ? <>{WEEKDAY_SHORT.format(asDate(slot))} <Ltr>{dm(slot)}</Ltr></> : `יום ${d.number}`}</span>
            {several && <span className="mt-0.5 w-full truncate px-0.5 text-center text-[11px] leading-tight font-bold text-ink-800" title={places[d.number]}>{places[d.number] || ' '}</span>}
            {heights && <span className="w-full truncate text-center text-[10.5px] leading-tight font-semibold text-ink-400">{w?.elevation !== undefined ? <><Ltr>{w.elevation.toLocaleString('en-US')}</Ltr> מ׳</> : ' '}</span>}
            <span className={`mt-1 text-[24px] leading-none ${w?.kind === 'typical' ? 'opacity-80' : ''}`} aria-hidden>{w ? dayLook(w).emoji : '·'}</span>
            <Ltr className="mt-1.5 text-[13px] leading-none font-extrabold text-ink-900">{w ? deg(w.tmax) : '–'}</Ltr>
            <Ltr className="mt-0.5 text-[12px] leading-none font-semibold text-ink-400">{w ? deg(w.tmin) : ''}</Ltr>
          </button>
        );
      })}
    </div>
  );
}

/** Hour by hour. The numbered dots are the stops of the day, at about the hour each is reached. */
function Hours({ trip, day, point, date, own, usual }: { trip: Trip; day: number; point: { lat: number; lng: number }; date: string; own: boolean; /** Not a forecast: the usual hours of the season. */ usual: boolean }) {
  const { hours, loading, retry } = useHours(point, date, usual);
  const heading = usual ? 'לפי שעות · רגיל לעונה' : 'לפי שעות';
  const box = useRef<HTMLDivElement>(null);
  const plan = useMemo(() => (own ? dayPlan(trip, day) : null), [trip, day, own]);
  const stopsAt = useMemo(() => {
    const at = new Map<number, number[]>();
    plan?.schedule?.at.forEach((m, i) => {
      const h = Math.floor(m / 60) % 24;
      at.set(h, [...(at.get(h) ?? []), i + 1]);
    });
    return at;
  }, [plan]);
  const nowHour = hours?.now?.hour ?? null;
  const first = Math.min(6, plan?.schedule ? Math.floor(plan.schedule.from / 60) : 6, nowHour ?? 6);
  const list = (hours?.hours ?? []).filter((h) => h.hour >= first);
  const key = `${date}|${list.length}`;
  useEffect(() => {
    const target = box.current?.querySelector(nowHour !== null ? '[data-now="true"]' : '[data-first-stop="true"]');
    target?.scrollIntoView({ block: 'nearest', inline: 'center' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!list.length)
    return (
      <section aria-label="לפי שעות">
        <h3 className="mb-2 text-[15px] font-extrabold text-ink-900">{heading}</h3>
        {loading ? (
          <div className="h-[150px] animate-pulse rounded-3xl bg-sand-200/70" />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-[13px] text-ink-600 ring-1 ring-sand-200">
            <span>לא הצלחנו לקבל את הפירוט לפי שעות.</span>
            <button onClick={retry} className="flex items-center gap-1.5 rounded-full bg-brand-500 px-3.5 py-1.5 text-[12.5px] font-bold text-white hover:bg-brand-600">
              <RefreshCw className="h-3.5 w-3.5" /> לנסות שוב
            </button>
          </div>
        )}
      </section>
    );
  const temps = list.map((h) => h.temp);
  const lo = Math.min(...temps);
  const span = Math.max(1, Math.max(...temps) - lo);
  const firstStop = Math.min(...stopsAt.keys());
  const color = dayColor(day);
  const anyRain = list.some((h) => h.rainChance >= 15);
  return (
    <section aria-label="לפי שעות">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-extrabold text-ink-900">{heading}</h3>
        {stopsAt.size > 0 && (
          <span className="flex items-center gap-1.5 text-[12px] text-ink-500">
            <span className="grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-extrabold text-white" style={{ background: color }}>1</span> מתי בערך מגיעים לכל תחנה
          </span>
        )}
      </div>
      <div ref={box} className="scroll-soft overflow-x-auto rounded-3xl bg-white ring-1 ring-sand-200">
        <div className="flex w-max px-2 py-3">
          {list.map((h) => (
            <Hour key={h.hour} h={h} now={h.hour === nowHour} stops={stopsAt.get(h.hour) ?? []} firstStop={h.hour === firstStop} lift={(h.temp - lo) / span} color={color} rainRow={anyRain} />
          ))}
        </div>
      </div>
      {!usual && hours && Date.now() - hours.at > 2 * 3600_000 && (
        <p className="mt-2 text-[12px] font-semibold text-amber-800">
          השעות כאן נקראו {isoOf(new Date(hours.at)) === isoOf(new Date()) ? 'היום' : `ב-${new Date(hours.at).getDate()}.${new Date(hours.at).getMonth() + 1}`} ב-<Ltr>{`${String(new Date(hours.at).getHours()).padStart(2, '0')}:${String(new Date(hours.at).getMinutes()).padStart(2, '0')}`}</Ltr>, ולא התעדכנו מאז (אין קליטה?).
        </p>
      )}
      {anyRain && (
        <p className="mt-2 flex items-start gap-1.5 text-[12px] leading-relaxed text-ink-600">
          <span aria-hidden>💧</span>
          <span>
            <b className="text-[#2f6fc4]">האחוז הכחול הוא הסיכוי לגשם</b> באותה שעה, לא כמות הגשם. {usual ? 'כאן: בכמה מהימים בשנים שעברו ירד גשם בשעה הזאת.' : 'כמה גשם צפוי בסך הכול כתוב למטה, באריח "גשם".'}
          </span>
        </p>
      )}
      {usual && (
        <p className="mt-1 text-[12px] leading-relaxed text-ink-500">
          זו לא תחזית: כך נראה כאן יום רגיל {date.length === 7 ? 'באמצע החודש הזה' : 'בתאריכים האלה'}{hours?.typical ? <>, לפי השנים <Ltr>{hours.typical[0]}–{hours.typical[1]}</Ltr></> : null}.
        </p>
      )}
    </section>
  );
}

function Hour({ h, now, stops, firstStop, lift, color, rainRow }: { h: HourWeather; now: boolean; stops: number[]; firstStop: boolean; lift: number; color: string; rainRow: boolean }) {
  const look = lookOf(h.code, h.isDay);
  const wet = h.rainChance >= 15;
  return (
    <div data-now={now} data-first-stop={firstStop} className={`flex w-[54px] shrink-0 flex-col items-center px-1 ${now ? 'rounded-2xl bg-brand-50 ring-1 ring-brand-300' : ''} ${h.isDay ? '' : 'text-ink-500'}`} title={`${look.text} · מרגיש כמו ${deg(h.feels)} · רוח ${Math.round(h.wind)} קמ״ש`}>
      <div className="flex h-5 items-center gap-0.5">
        {stops.slice(0, 2).map((n) => (
          <span key={n} className="grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-extrabold text-white" style={{ background: color }}>{n}</span>
        ))}
      </div>
      <Ltr className={`text-[12px] font-bold ${now ? 'text-brand-700' : 'text-ink-500'}`}>{now ? 'עכשיו' : `${String(h.hour).padStart(2, '0')}:00`}</Ltr>
      {/* The warmer the hour, the higher its sign sits: the line of the day shows without a chart. */}
      <div className="relative mt-1 h-[62px] w-full">
        <div className="absolute inset-x-0 flex flex-col items-center transition-all" style={{ bottom: `${Math.round(lift * 18)}px` }}>
          <span className="text-[22px] leading-none" aria-hidden>{look.emoji}</span>
          <Ltr className="mt-1 text-[14px] leading-none font-extrabold text-ink-900">{deg(h.temp)}</Ltr>
        </div>
      </div>
      <div className={`mt-1 w-full flex-col items-center justify-end ${rainRow ? 'flex h-7' : 'hidden'}`}>
        {wet && (
          <>
            <span className="flex items-center gap-0.5 text-[11px] leading-none font-bold text-[#2f6fc4]"><span className="text-[9px]" aria-hidden>💧</span><Ltr>{Math.round(h.rainChance)}%</Ltr></span>
            <span className="mt-1 h-1.5 w-8 overflow-hidden rounded-full bg-[#dbe8f8]">
              <span className="block h-full rounded-full bg-[#4a8fe0]" style={{ width: `${Math.min(100, h.rainChance)}%` }} />
            </span>
          </>
        )}
      </div>
    </div>
  );
}

function Tile({ emoji, label, value, sub }: { emoji: string; label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-white p-3 ring-1 ring-sand-200">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sand-100 text-[20px] leading-none" aria-hidden>{emoji}</span>
      <div className="min-w-0">
        <div className="text-[12px] font-semibold text-ink-500">{label}</div>
        <div className="text-[15.5px] leading-tight font-extrabold text-ink-900">{value}</div>
        {sub && <div className="mt-0.5 text-[12px] leading-snug text-ink-500">{sub}</div>}
      </div>
    </div>
  );
}

const lightHours = (sun: { rise: string; set: string }) => {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const span = (m(sun.set) - m(sun.rise) + 1440) % 1440;
  return `${Math.floor(span / 60)}:${String(span % 60).padStart(2, '0')} שעות אור`;
};

function Details({ w, point }: { w: DayWeather; point: { lat: number; lng: number } }) {
  const sun = sunTimes(w, point);
  const forecast = w.kind === 'forecast';
  const OUT_OF = ['', '', 'שניים', 'שלושה', 'ארבעה', 'חמישה', 'שישה', 'שבעה', 'שמונה', 'עשרה', 'עשרה'];
  const oneIn = (share: number) => (share >= 85 ? 'כמעט כל יום' : share >= 58 ? 'ברוב הימים' : share >= 9 ? `ביום אחד מתוך ${OUT_OF[Math.round(100 / share)]}` : share >= 4 ? 'לעיתים רחוקות' : 'כמעט אף פעם');
  return (
    <section aria-label="פירוט">
      <h3 className="mb-2 text-[15px] font-extrabold text-ink-900">{forecast ? 'הפרטים של היום' : 'מה רגיל בעונה הזאת'}</h3>
      <div className={`grid grid-cols-2 gap-2 ${forecast ? 'sm:grid-cols-3' : ''}`}>
        {forecast ? (
          <>
            <Tile emoji="🌡️" label="מרגיש כמו" value={<Ltr>{deg(w.feelsMin ?? w.tmin)} – {deg(w.feelsMax ?? w.tmax)}</Ltr>} sub={<>בפועל <Ltr>{deg(w.tmin)} – {deg(w.tmax)}</Ltr></>} />
            <Tile emoji="🌧️" label="גשם" value={<>סיכוי <Ltr>{Math.round(w.rainChance)}%</Ltr></>} sub={w.rainMm >= 0.1 ? <>כ-<Ltr>{w.rainMm < 1 ? w.rainMm.toFixed(1) : Math.round(w.rainMm)}</Ltr> מ״מ{(w.rainHours ?? 0) >= 1 ? <>, כ-{Math.round(w.rainHours!)} שעות</> : null}</> : w.rainChance >= 40 ? 'אם ירד, מעט מאוד' : 'כמעט בלי גשם'} />
            <Tile emoji="💨" label="רוח" value={<>עד <Ltr>{Math.round(w.wind)}</Ltr> קמ״ש</>} sub={(w.gusts ?? 0) > w.wind + 10 ? <>משבים עד <Ltr>{Math.round(w.gusts!)}</Ltr></> : windWord(w.wind)} />
            <Tile emoji="☀️" label="קרינת UV" value={<><Ltr>{Math.round(w.uv ?? 0)}</Ltr> · {uvWord(w.uv ?? 0)}</>} sub={(w.uv ?? 0) >= 6 ? 'קרם הגנה וכובע' : (w.uv ?? 0) >= 3 ? 'קרם הגנה בצהריים' : 'בלי הגנה מיוחדת'} />
            <Tile emoji="💧" label="לחות" value={<Ltr>{Math.round(w.humidity ?? 0)}%</Ltr>} sub={(w.humidity ?? 0) >= 75 ? 'לח' : (w.humidity ?? 0) <= 35 ? 'יבש' : 'נוח'} />
            <Tile emoji="☁️" label="עננות" value={<Ltr>{Math.round(w.cloud ?? 0)}%</Ltr>} sub={(w.cloud ?? 0) >= 80 ? 'שמיים מכוסים' : (w.cloud ?? 0) >= 40 ? 'מעונן חלקית' : 'שמיים פתוחים'} />
            {(w.snowCm ?? 0) >= 0.5 && <Tile emoji="❄️" label="שלג" value={<>כ-<Ltr>{Math.round(w.snowCm!)}</Ltr> ס״מ</>} />}
          </>
        ) : (
          <>
            <Tile emoji="🌡️" label="טמפרטורה רגילה" value={<Ltr>{deg(w.tmin)} – {deg(w.tmax)}</Ltr>} sub={<>יום חם: <Ltr>{deg(w.hot ?? w.tmax)}</Ltr> · לילה קר: <Ltr>{deg(w.cold ?? w.tmin)}</Ltr></>} />
            <Tile emoji="🌧️" label="ימי גשם" value={oneIn(w.rainChance)} sub={w.rainChance >= 8 ? <><Ltr>{w.rainChance}%</Ltr> מהימים, כ-<Ltr>{Math.round(w.rainMm)}</Ltr> מ״מ ביום גשום</> : 'העונה יבשה'} />
            <Tile emoji="☀️" label="שעות שמש" value={<>כ-<Ltr>{Math.round(w.sunHours ?? 0)}</Ltr> ביום</>} sub={(w.sunHours ?? 0) >= 9 ? 'שמשי מאוד' : (w.sunHours ?? 0) >= 5 ? 'שמש חלק מהיום' : 'מעונן רוב הזמן'} />
            <Tile emoji="💨" label="רוח" value={<>עד <Ltr>{Math.round(w.wind)}</Ltr> קמ״ש</>} sub={windWord(w.wind)} />
            {(w.snowChance ?? 0) >= 5 && <div className="col-span-full"><Tile emoji="❄️" label="ימי שלג" value={oneIn(w.snowChance!)} sub={<><Ltr>{w.snowChance}%</Ltr> מהימים</>} /></div>}
          </>
        )}
        {sun && (
          <div className="col-span-full flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-sand-200">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sand-100 text-[20px] leading-none" aria-hidden>🌅</span>
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-5 gap-y-0.5 text-[15.5px] font-extrabold text-ink-900">
              <span><span className="text-[12px] font-semibold text-ink-500">זריחה </span><Ltr>{sun.rise}</Ltr></span>
              <span><span className="text-[12px] font-semibold text-ink-500">שקיעה </span><Ltr>{sun.set}</Ltr></span>
              <span className="text-[12px] font-semibold text-ink-500">{lightHours(sun)} · לפי השעון של המקום</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Tips({ trip, day, when }: { trip: Trip; day: number; when: WeatherWhen }) {
  const dispatch = useApp((s) => s.dispatch);
  const show = useWeatherUi((s) => s.show);
  const [swapped, setSwapped] = useState<{ a: number; b: number } | null>(null);
  const tips = weatherTips(trip, day, when);
  const own = ownDate(trip, 1) !== null;
  if (!tips.length && !swapped) return null;
  const tone = { warn: 'bg-amber-50 text-amber-950 ring-amber-200', good: 'bg-brand-50 text-brand-700 ring-brand-100', info: 'bg-white text-ink-800 ring-sand-200' };
  return (
    <section aria-label="המלצות">
      <h3 className="mb-2 text-[15px] font-extrabold text-ink-900">מה כדאי לעשות</h3>
      <div className="space-y-2">
        {swapped && (
          <div className="flex items-start gap-3 rounded-2xl bg-brand-50 p-3.5 text-[13.5px] leading-relaxed font-semibold text-brand-700 ring-1 ring-brand-100">
            <span className="text-[20px] leading-none" aria-hidden>✅</span>
            <span className="min-w-0 flex-1">התוכניות של יום {swapped.a} ויום {swapped.b} הוחלפו. הלינה נשארה במקומה.</span>
            <button
              onClick={() => {
                useApp.getState().undoEdit();
                setSwapped(null);
              }}
              className="shrink-0 rounded-full bg-white px-3 py-1 text-[12.5px] font-bold text-brand-700 ring-1 ring-brand-300 hover:bg-brand-50"
            >
              ביטול
            </button>
          </div>
        )}
        {tips.map((t) => (
          <div key={t.id} className={`flex items-start gap-3 rounded-2xl p-3.5 text-[13.5px] leading-relaxed ring-1 ${tone[t.tone]}`}>
            <span className="text-[20px] leading-none" aria-hidden>{t.emoji}</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t.text}</p>
              {t.swapWith !== undefined && own && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      dispatch({ type: 'swap_days', a: day, b: t.swapWith! });
                      setSwapped({ a: day, b: t.swapWith! });
                    }}
                    className="h-9 rounded-full bg-amber-600 px-4 text-[13px] font-bold text-white shadow-card transition hover:bg-amber-700"
                  >
                    להחליף בין יום {day} ליום {t.swapWith}
                  </button>
                  <button onClick={() => show(t.swapWith!)} className="h-9 rounded-full bg-white px-3.5 text-[13px] font-bold text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100">
                    לראות את יום {t.swapWith}
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11.5px] leading-relaxed text-ink-400">אלה המלצות בלבד. מה נחשב "בחוץ" מוערך לפי סוג המקומות ביום.</p>
    </section>
  );
}

/**
 * Is there weather out of the ordinary on this day? Said plainly, with where the answer comes from: the country's own
 * warnings where its service can be read (the United States), else what the forecast itself shows. The official sites
 * stay a tap away, since only they know of floods, closures and warnings issued this morning.
 */
function Warnings({ trip, day, w, point }: { trip: Trip; day: number; w: DayWeather; point: { lat: number; lng: number } }) {
  const country = sourcesOfArea(trip.days.find((d) => d.number === day)?.base?.searchArea) ?? tripSources(trip)[0] ?? null;
  const links = country?.alerts ?? [];
  const usa = Boolean(country?.names.includes('united states'));
  const forecast = w.kind === 'forecast';
  const [official, setOfficial] = useState<{ at: number; alerts: OfficialAlert[] } | null>(null);
  const key = `${point.lat},${point.lng}`;
  useEffect(() => {
    setOfficial(null);
    if (!usa || !forecast) return;
    let live = true;
    void loadOfficialAlerts(point).then((a) => live && setOfficial(a));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, usa, forecast]);
  if (!forecast && !links.length) return null;

  const signs = severeSigns(w);
  const onDay = official?.alerts.filter((a) => a.from <= w.slot && w.slot <= a.until) ?? [];
  const clear = forecast && !signs.length && !onDay.length;
  const read = official ? new Date(official.at) : null;
  return (
    <section aria-label="מזג אוויר חריג" className={`rounded-2xl p-3.5 ring-1 ${!forecast ? 'bg-white ring-sand-200' : clear ? 'bg-brand-50/70 ring-brand-100' : 'bg-amber-50 ring-amber-200'}`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[20px] leading-none ${!forecast ? 'bg-sand-100' : clear ? 'bg-white' : 'bg-white'}`} aria-hidden>{!forecast ? '🗓️' : clear ? '✅' : '⚠️'}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14px] leading-tight font-extrabold text-ink-900">
            {!forecast ? 'אזהרות: עוד מוקדם לדעת' : clear ? 'לא נראה מזג אוויר חריג ביום הזה' : 'מזג אוויר חריג ביום הזה'}
          </h3>
          {!forecast && <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-500">אזהרות על סופות, שיטפונות ושלג מתפרסמות רק ימים ספורים מראש. קרוב ליום הזה ייכתב כאן אם יש משהו.</p>}
          {forecast && (signs.length > 0 || onDay.length > 0) && (
            <ul className="mt-1.5 space-y-1 text-[13.5px] leading-snug font-semibold text-amber-950">
              {onDay.map((a) => (
                <li key={a.event + a.from} className="flex gap-1.5">
                  <span aria-hidden>•</span>
                  <span>אזהרה רשמית: <Ltr>{a.event}</Ltr></span>
                </li>
              ))}
              {signs.map((t) => (
                <li key={t} className="flex gap-1.5">
                  <span aria-hidden>•</span>
                  <span>לפי התחזית: {t}</span>
                </li>
              ))}
            </ul>
          )}
          {forecast && (
            <p className="mt-1 text-[12px] leading-relaxed text-ink-500">
              {usa && official
                ? <>נבדק מול שירות מזג האוויר של ארה״ב ב-<Ltr>{`${String(read!.getHours()).padStart(2, '0')}:${String(read!.getMinutes()).padStart(2, '0')}`}</Ltr>{onDay.length ? '.' : ': אין אזהרה רשמית שחלה על היום הזה.'} בנוסף נבדקה התחזית עצמה.</>
                : <>נבדק לפי התחזית בלבד: רוח, גשם, שלג, סופות וטמפרטורות קיצוניות. {links.length ? 'אזהרות רשמיות, שיטפונות וחסימות מופיעים רק באתר הרשמי:' : 'זו לא בדיקה של אזהרות רשמיות.'}</>}
            </p>
          )}
          {links.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] font-semibold text-ink-500">האתר הרשמי · {country!.hebrew}:</span>
              {links.map((u) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12.5px] font-bold text-ink-800 ring-1 ring-sand-200 transition hover:ring-ink-300">
                  <Ltr>{siteOf(u)}</Ltr> <ExternalLink className="h-3.5 w-3.5 text-ink-400" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// When to go
// ---------------------------------------------------------------------------------------------------------------------

const MONTH_SHORT = new Intl.DateTimeFormat('he-IL', { month: 'short', timeZone: 'UTC' });

/**
 * The twelve months ahead at the trip's place, each with what it usually brings, to choose when to go. The comfortable
 * months wear a small green dot and nothing shouts about the others. Every month can be picked.
 */
export function MonthStrip({ trip, current, onPick }: { trip: Trip; current: string | null; onPick: (month: string) => void }) {
  const at = weatherPoint(trip, trip.days[0]?.number ?? 1);
  const key = at ? `${at.lat},${at.lng}` : '';
  const [year, setYear] = useState<YearOfMonths | null>(() => (at ? monthsOf(at) : null));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!at) return;
    let live = true;
    setYear(monthsOf(at));
    setFailed(false);
    void loadMonths(at, isoOf(new Date())).then((y) => {
      if (!live) return;
      setYear(y);
      setFailed(!y);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const beach = trip.preferences.interests.includes('beach');
  const easy = year ? easyMonths(year.months, beach) : [];
  const cells = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() + i, 1));
      return { id: d.toISOString().slice(0, 7), month: d.getUTCMonth() + 1, label: MONTH_SHORT.format(d), year: d.getUTCFullYear(), first: i === 0 || d.getUTCMonth() === 0 };
    });
  }, []);
  return (
    <div>
      <div className="grid grid-cols-4 gap-1.5 min-[520px]:grid-cols-6">
        {cells.map((c) => {
          const m = year?.months.find((x) => x.month === c.month);
          const on = current === c.id;
          const good = easy.includes(c.month);
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onPick(c.id)}
              aria-pressed={on}
              title={m ? `${MONTH_ONLY.format(new Date(Date.UTC(c.year, c.month - 1, 1)))} ${c.year}: ${monthLook(m).text}. ${deg(m.tmin)} עד ${deg(m.tmax)}, גשם בכ-${m.rainChance}% מהימים` : undefined}
              className={`relative flex flex-col items-center rounded-2xl px-1 pt-1.5 pb-2 transition ${on ? 'bg-brand-500 text-white shadow-card' : 'bg-sand-100 text-ink-800 hover:bg-sand-200'}`}
            >
              {good && <span className={`absolute top-1.5 left-1.5 h-2 w-2 rounded-full ${on ? 'bg-white' : 'bg-brand-400'}`} aria-label="נוח" />}
              <span className="text-[13px] leading-tight font-bold">{c.label}</span>
              <span className={`h-3 text-[10px] leading-none font-semibold ${on ? 'text-white/80' : 'text-ink-400'}`}>{c.first ? c.year : ''}</span>
              {m ? (
                <>
                  <span className="mt-0.5 text-[20px] leading-none" aria-hidden>{monthLook(m).emoji}</span>
                  <Ltr className="mt-1 text-[13px] leading-none font-extrabold">
                    {deg(m.tmax)}
                    <span className={`font-semibold ${on ? 'text-white/75' : 'text-ink-400'}`}>/{deg(m.tmin)}</span>
                  </Ltr>
                  <span className={`mt-1 flex items-center gap-0.5 text-[10.5px] leading-none font-semibold ${on ? 'text-white/85' : 'text-[#2f6fc4]'}`}><span className="text-[8px]" aria-hidden>💧</span><Ltr>{m.rainChance}%</Ltr></span>
                </>
              ) : (
                <span className={`mt-1 h-[46px] w-8 rounded-lg ${failed || !at ? '' : 'animate-pulse bg-sand-200'}`} />
              )}
            </button>
          );
        })}
      </div>
      {year && at && (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] leading-relaxed text-ink-500">
          {easy.length > 0 && <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-brand-400" /> {beach ? 'חם ויבש יחסית, טוב לחוף' : 'נעים ויבש יחסית'}</span>}
          <span>💧 בכמה מימי החודש יורד גשם</span>
          <span>לפי {at.name || 'היעד'}, ממוצע <Ltr>{year.years[0]}–{year.years[1]}</Ltr></span>
        </p>
      )}
    </div>
  );
}

/**
 * In the frame of the trip, under "when": one quiet line that opens the twelve months of the destination. Closed until
 * asked for, and gone once an exact date is set. Picking a month sets the month of the trip.
 */
export function BestMonths() {
  const trip = useApp((s) => s.trip);
  const dispatch = useApp((s) => s.dispatch);
  const [open, setOpen] = useState(false);
  const at = weatherPoint(trip, trip.days[0]?.number ?? 1);
  if (!at || trip.startDate) return null;
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-1.5 rounded-full py-1 text-[12.5px] font-semibold text-brand-700 hover:underline">
        <span aria-hidden>🌤️</span> מתי הכי נעים שם? {open ? 'הסתרה' : 'הצגה לפי חודשים'}
      </button>
      {open && (
        <div className="animate-rise mt-2 rounded-2xl bg-white p-3 ring-1 ring-sand-200">
          <MonthStrip trip={trip} current={trip.startMonth} onPick={(m) => dispatch({ type: 'set_trip', startMonth: m })} />
        </div>
      )}
    </div>
  );
}

function Foot({ w, loading }: { w: DayWeather | null; loading: boolean }) {
  const at = w ? new Date(w.at) : null;
  const sameDay = at ? isoOf(at) === isoOf(new Date()) : false;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-sand-200 pt-3 text-[12px] text-ink-500">
      <span className="min-w-0">
        מקור: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="font-semibold underline-offset-2 hover:underline">Open-Meteo</a>
        {at && w?.kind === 'forecast' && <> · עודכן {sameDay ? 'היום ב-' : `ב-${at.getDate()}.${at.getMonth() + 1} ב-`}<Ltr>{`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`}</Ltr></>}
      </span>
      <button onClick={() => void refreshWeather(true)} disabled={loading} className="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-bold text-ink-600 transition hover:bg-white hover:text-ink-900">
        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> רענון
      </button>
    </div>
  );
}
