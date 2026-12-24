import { ArrowLeft, BedDouble, Car, Check, ChevronDown, CircleDashed, Clock, ExternalLink, Flame, MoonStar, PlaneLanding, PlaneTakeoff, StickyNote, Sun, Sunrise, Route as RouteIcon, Sunset, TrainFront, TriangleAlert } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { tripEnds, type TripEnd } from '../../shared/ends';
import { byRoad, flightIssues, flightKnown, fmt } from '../../shared/flights';
import { dayHeadline } from '../../shared/export';
import { siteOf, tripSources, type CountrySources } from '../../shared/sources';
import { carDaysOf, frameMissing } from '../../shared/frame';
import { dots, ltr } from '../../shared/lodging';
import { STAGES, backupsOf, baseLegs, clock, dayPlan, exactClock, hoursText, lodgingSlots, sameBase, stageProgress, travelBetween, type OpenItem } from '../../shared/plan';
import { dayDate, dayRestOf } from '../../shared/shabbat';
import type { Day, FlightLeg, Place, StageId, Trip } from '../../shared/types';
import { chapterBases, chapterFill, chapterHighlights, chaptersOf, type Chapter } from '../../shared/chapters';
import { PRIORITY, chapterColor, dayColor, formatDuration, formatTravelers, formatWhen, mapsMode, mapsUrl, stayByNight } from '../lib/meta';
import { WeatherChip } from './Weather';
import { useApp } from '../store';
import { PlaceImage } from './PlaceImage';
import { DayTimeline, DayViewSwitch } from './DayTimeline';
import { EndBadge } from './EndBadge';
import { FoodMarks } from './FoodMarks';
import { StayRow, nightRuns } from './StayRow';
import { Backups } from './Backups';
import { PriorityTag } from './PriorityTag';

const CARD = 'rounded-2xl bg-white shadow-card ring-1 ring-sand-200';
const weekday = new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: 'UTC' });

/**
 * The whole trip on one screen. Built to be skimmed: a day is a headline and its pictures, an open day is its
 * stops by part of the day. Long notes wait behind a click, and only what is still missing is listed.
 */
export function SummaryOverview({ items }: { items: OpenItem[] }) {
  const trip = useApp((s) => s.trip);
  // Travel times are redrawn when their road routes arrive.
  useApp((s) => s.roadsTick);
  // The day open here is the day in focus on the map.
  const focus = useApp((s) => (s.shownDays?.length === 1 ? s.shownDays[0] : null));
  const { soloDay } = useApp.getState();
  const stays = stayByNight(trip.stays);
  const runs = nightRuns(trip);
  const severalBases = new Set(trip.days.map((d) => d.base?.name)).size > 1;
  // A long trip is summed up chapter by chapter: a line each, and the days of a chapter behind a click.
  const chapters = chaptersOf(trip);
  const [opened, setOpened] = useState<number[]>([]);
  const toggleChapter = (id: number) => setOpened((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const dayRows = (days: Day[]) =>
    days.map((day) => (
      <Fragment key={day.number}>
        {runs.has(day.number) && <StayRow run={runs.get(day.number)!} className="w-9 ms-2" />}
        <DayRow
          trip={trip}
          day={day}
          severalBases={severalBases}
          stayName={stays.get(day.number)?.name ?? null}
          booked={Boolean(stays.get(day.number)?.booked)}
          open={focus === day.number}
          onToggle={() => soloDay(day.number)}
        />
      </Fragment>
    ));

  if (!trip.days.length) {
    return <div className={`${CARD} p-4 text-sm text-ink-500`}>עוד אין טיול לסכם. מתחילים במסגרת: לאן ולכמה ימים.</div>;
  }
  return (
    <div className="@container flex flex-col gap-2 pb-2">
      <div className={CARD}>
        <Header trip={trip} />
        <Readiness trip={trip} items={items} />
      </div>
      {chapters ? (
        <div className="flex flex-col gap-2">
          {chapters.map((c) => {
            const open = opened.includes(c.id) || (focus !== null && c.days.includes(focus));
            return (
              <Fragment key={c.id}>
                <ChapterRow trip={trip} chapter={c} open={open} onToggle={() => toggleChapter(c.id)} />
                {open && <div className="flex flex-col gap-2 ps-3">{dayRows(trip.days.filter((d) => c.days.includes(d.number)))}</div>}
              </Fragment>
            );
          })}
          {dayRows(trip.days.filter((d) => !chapters.some((c) => c.days.includes(d.number))))}
        </div>
      ) : (
        <div className="flex flex-col gap-2">{dayRows(trip.days)}</div>
      )}
      <OfficialSources countries={tripSources(trip)} />
    </div>
  );
}

/** Where to check a fact before the trip: the official sites of each country on the route, as the app knows them. */
function OfficialSources({ countries }: { countries: CountrySources[] }) {
  const [open, setOpen] = useState(false);
  if (!countries.length) return null;
  const link = (url: string, label?: string) => (
    <a key={url} href={url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 rounded-full bg-sand-50 px-2.5 py-1 text-[12.5px] font-medium text-ink-700 ring-1 ring-sand-200 transition hover:text-brand-600 hover:ring-brand-300">
      <ExternalLink className="h-3 w-3 shrink-0" /> <span dir="ltr">{label ?? siteOf(url)}</span>
    </a>
  );
  return (
    <section className={CARD}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-3 text-start">
        <span className="flex-1">
          <span className="block text-[14px] font-bold text-ink-900">מקורות רשמיים לבדיקה לפני הנסיעה</span>
          <span className="block text-[12.5px] text-ink-500">{countries.map((c) => c.hebrew).join(' · ')}. שעות, סגירות ומחירים משתנים: כאן בודקים אותם.</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-ink-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-sand-200 px-4 py-3">
          {countries.map((c) => (
            <div key={c.hebrew}>
              <div className="mb-1.5 text-[13px] font-bold text-ink-900">{c.hebrew}</div>
              <div className="flex flex-col gap-1.5">
                {[
                  ['תיירות', c.tourism ? [c.tourism] : []],
                  ['פארקים ואתרים', c.parks ?? []],
                  ['אזהרות ודרכים', c.alerts ?? []],
                ].map(([label, urls]) => (urls as string[]).length > 0 && (
                  <div key={label as string} className="flex flex-wrap items-center gap-1.5">
                    <span className="w-[5.5rem] shrink-0 text-[12px] text-ink-400">{label as string}</span>
                    {(urls as string[]).map((u) => link(u))}
                  </div>
                ))}
                {(c.kosher?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="w-[5.5rem] shrink-0 text-[12px] text-ink-400">כשרות</span>
                    {c.kosher!.map((k) => link(k.url, k.name))}
                    {!c.kosher!.some((k) => k.checked) && <span className="text-[11.5px] text-ink-400">לא ראינו שיש שם רשימה של מקומות</span>}
                  </div>
                )}
                {c.data?.some((d) => d.live) && <div className="text-[12px] text-ink-500">האפליקציה שואלת את שירות הפארקים ישירות לגבי סגירות והתראות.</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** One chapter of a long trip in a line: where, how long, what it is about and how much of it is planned. */
function ChapterRow({ trip, chapter, open, onToggle }: { trip: Trip; chapter: Chapter; open: boolean; onToggle: () => void }) {
  const color = chapterColor(chapter.index);
  const fill = chapterFill(trip, chapter);
  const bases = chapterBases(chapter);
  const highlights = chapterHighlights(trip, chapter);
  const from = chapter.days[0];
  const to = chapter.days[chapter.days.length - 1];
  const state = fill.filled === 0 ? { text: 'ריק', tone: 'bg-sand-100 text-ink-500' } : fill.filled >= fill.total ? { text: 'מלא', tone: 'bg-brand-50 text-brand-700' } : { text: `${fill.filled} מתוך ${fill.total} ימים`, tone: 'bg-amber-50 text-amber-700' };
  return (
    <button onClick={onToggle} aria-expanded={open} className={`${CARD} flex w-full items-stretch gap-3 overflow-hidden text-start transition hover:ring-ink-300`}>
      <span className="w-1.5 shrink-0" style={{ background: color }} />
      <span className="min-w-0 flex-1 py-3">
        <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className="text-[16px] font-bold text-ink-900">{chapter.name}</span>
          <span className="text-[12.5px] text-ink-500">
            {from === to ? `יום ${from}` : <>ימים {ltr(`${from}–${to}`)}</>} · {chapter.nights === 1 ? 'לילה אחד' : `${chapter.nights} לילות`}
          </span>
        </span>
        {bases.length > 1 && <span className="mt-0.5 block truncate text-[12.5px] text-ink-700">{bases.join(' ← ')}</span>}
        {highlights.length > 0 && <span className="mt-0.5 block truncate text-[12.5px] text-ink-500">{highlights.join(' · ')}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2 pe-3.5">
        <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${state.tone}`}>{state.text}</span>
        <ChevronDown className={`h-4 w-4 text-ink-400 transition ${open ? 'rotate-180' : ''}`} />
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// The trip in three lines: what, the way, the flights
// ---------------------------------------------------------------------------

function Header({ trip }: { trip: Trip }) {
  const legs = baseLegs(trip).filter((l) => l.base);
  const ends = tripEnds(trip);
  const km = legs.reduce((n, l) => n + (l.travel?.km ?? 0), 0);
  const stops = trip.days.reduce((n, d) => n + d.stops.length, 0);
  const facts = [formatWhen(trip), `${trip.daysCount} ימים`, formatTravelers(trip.travelers), stops ? `${stops} מקומות` : null, km >= 20 ? `כ-${Math.round(km / 10) * 10} ק״מ בין הבסיסים` : null].filter(Boolean);
  const { out, back } = trip.flights;
  const flights = [out, back].filter(hasFlight);

  return (
    <div className="px-5 pt-4 pb-3.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h3 className="text-[22px] leading-tight font-extrabold text-ink-900">{trip.title || trip.destination || 'הטיול'}</h3>
        <span className="text-[13px] text-ink-500">{facts.join(' · ')}</span>
      </div>
      {legs.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {ends.start && <EndChip end={ends.start} />}
          {legs.map((leg, i) => (
            <span key={leg.id} className="flex items-center gap-1.5">
              {(i > 0 || ends.start) && <ArrowLeft className="h-3.5 w-3.5 text-ink-300" />}
              <span className="flex items-center gap-1.5 rounded-full bg-sand-50 py-1 ps-1.5 pe-2.5 text-[13px] font-semibold text-ink-900 ring-1 ring-sand-200">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: dayColor(leg.id) }} />
                {leg.base!.name}
                <span className="text-[12px] font-normal text-ink-500">{leg.nights === 0 ? 'בלי לילה' : leg.nights === 1 ? 'לילה' : `${leg.nights} לילות`}</span>
              </span>
            </span>
          ))}
          {ends.end && (
            <span className="flex items-center gap-1.5">
              <ArrowLeft className="h-3.5 w-3.5 text-ink-300" />
              <EndChip end={ends.end} />
            </span>
          )}
        </div>
      )}
      {flights.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-700">
          {hasFlight(out) && <FlightLine leg={out} icon={PlaneLanding} label="הלוך" />}
          {hasFlight(back) && <FlightLine leg={back} icon={PlaneTakeoff} label="חזור" />}
        </div>
      )}
    </div>
  );
}

function EndChip({ end }: { end: TripEnd }) {
  return (
    <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-900" title={end.kind === 'arrival' ? 'נקודת ההתחלה' : 'נקודת הסיום'}>
      <EndBadge end={end} className="h-5.5 w-5.5" />
      {end.name}
      <span className="text-[12px] font-normal text-ink-500">{end.label}{end.time && ` ${ltr(end.time)}`}</span>
    </span>
  );
}

const hasFlight = flightKnown;

function FlightLine({ leg, icon: Icon, label }: { leg: FlightLeg; icon: typeof PlaneLanding; label: string }) {
  const side = (code: string | null, name: string) => code ?? name;
  // One hour alone says which one it is.
  const times = leg.departTime && leg.arriveTime ? `${leg.departTime}–${leg.arriveTime}` : (leg.departTime ?? leg.arriveTime);
  const which = leg.departTime && leg.arriveTime ? '' : leg.departTime ? 'המראה ' : 'נחיתה ';
  const flight = [leg.airline, leg.number].filter(Boolean).join(' ');
  return (
    <span className="flex items-center gap-1.5">
      <Icon className="h-3.5 w-3.5 text-brand-600" />
      <span className="font-semibold">{label}</span>
      {(leg.fromName || leg.toName) && <span>{ltr(`${side(leg.fromCode, leg.fromName)} → ${side(leg.toCode, leg.toName)}`)}</span>}
      {leg.date && <span>{ltr(fmt(leg.date))}</span>}
      {times && <span>{which}{ltr(times)}{leg.arriveTime && leg.arriveDayOffset > 0 && ' למחרת'}</span>}
      {flight && <span className="text-ink-500">{ltr(flight)}</span>}
      {leg.booked && <Check className="h-3.5 w-3.5 text-brand-600" strokeWidth={2.6} />}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Where every stage stands, and what is still open
// ---------------------------------------------------------------------------

type Mark = 'done' | 'partial' | 'empty';

function readiness(trip: Trip): { stage: StageId; mark: Mark; text: string }[] {
  const progress = stageProgress(trip);
  const mark = (id: StageId): Mark => (progress[id] === 'done' ? 'done' : progress[id] === 'empty' ? 'empty' : 'partial');
  const { out, back } = trip.flights;
  const known = [out, back].filter(hasFlight).length;
  const bookedFlights = [out, back].filter((f) => f.booked).length;
  const issues = flightIssues(trip).length;
  const missing = frameMissing(trip).length;
  const withBase = trip.days.filter((d) => d.base).length;
  const bases = baseLegs(trip).filter((l) => l.base).length;
  const slots = lodgingSlots(trip).filter((s) => s.status !== 'skipped');
  const closed = slots.filter((s) => s.status === 'closed').length;
  const withStops = trip.days.filter((d) => d.stops.length).length;
  const days = trip.days.length;
  return [
    {
      stage: 'flight',
      mark: issues ? 'partial' : bookedFlights === 2 || byRoad(trip) ? 'done' : known ? 'partial' : 'empty',
      text: issues ? 'לא תואמת לימי הטיול' : bookedFlights === 2 ? 'שתי הטיסות סגורות' : known ? (bookedFlights ? 'טיסה אחת סגורה' : 'עוד לא הוזמנה') : byRoad(trip) ? 'נוסעים ברכב' : 'עוד לא הוזנה',
    },
    { stage: 'frame', mark: mark('frame'), text: missing ? (missing === 1 ? 'חסרה תשובה אחת' : `חסרות ${missing} תשובות`) : 'מלאה' },
    { stage: 'skeleton', mark: mark('skeleton'), text: withBase === days ? (bases === 1 ? 'בסיס אחד' : `${bases} בסיסים`) : `${withBase} מתוך ${days} ימים` },
    { stage: 'lodging', mark: mark('lodging'), text: slots.length ? `${closed} מתוך ${slots.length} סגורות` : 'אין לילות' },
    { stage: 'attractions', mark: mark('attractions'), text: withStops === days ? 'בכל הימים' : `${withStops} מתוך ${days} ימים` },
  ];
}

/** Only what is still missing. Stages that are done are one word, not a row of ticks: the steps above already show them. */
function Readiness({ trip, items }: { trip: Trip; items: OpenItem[] }) {
  const goToStage = useApp((s) => s.goToStage);
  const [showOpen, setShowOpen] = useState(false);
  const missing = readiness(trip).filter((r) => r.mark !== 'done' && !(r.stage === 'flight' && r.mark === 'empty'));
  const label = (id: StageId) => STAGES.find((s) => s.id === id)!.label;
  // "All closed" must not hide that some days carry a remark worth reading.
  const remarks = trip.days.filter((d) => { const p = dayPlan(trip, d.number); return p.notes.some((n) => !p.facts.includes(n)); }).map((d) => d.number);
  const look = remarks.length > 0 && (
    <span className="flex items-center gap-1 text-[13px] font-medium text-amber-800">
      <TriangleAlert className="h-3.5 w-3.5 text-amber-500" /> {remarks.length === 1 ? 'הערה ליום' : 'הערות לימים'}
      {remarks.map((n) => (
        <button key={n} onClick={() => useApp.getState().soloDay(n)} aria-label={`לפתוח את יום ${n}`} title={`לפתוח את יום ${n}`} className="grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold text-white transition hover:scale-110" style={{ background: dayColor(n) }}>{n}</button>
      ))}
    </span>
  );
  if (!items.length && !missing.length) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-sand-200 px-5 py-2.5">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-brand-700"><Check className="h-4 w-4" strokeWidth={2.6} /> הכול סגור</span>
        {look}
      </div>
    );
  }
  return (
    <div className="border-t border-sand-200 px-5 py-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="me-1 text-[13px] font-semibold text-ink-700">מה נשאר</span>
        {missing.map((r) => (
          <button
            key={r.stage}
            onClick={() => goToStage(r.stage)}
            title={`פתיחת שלב ה${label(r.stage)}`}
            className="flex items-center gap-1.5 rounded-full bg-sand-50 py-1 ps-1.5 pe-2.5 text-start ring-1 ring-sand-200 transition hover:ring-ink-300"
          >
            <StatusDot mark={r.mark} />
            <span className="text-[13px] font-semibold text-ink-900">{label(r.stage)}</span>
            <span className="text-[12px] text-ink-500">{r.text}</span>
          </button>
        ))}
        <div className="flex-1" />
        {look}
        {items.length > 0 && (
          <button onClick={() => setShowOpen(!showOpen)} aria-expanded={showOpen} className="flex items-center gap-1 rounded-full px-2 py-1 text-[13px] font-semibold text-coral-600 transition hover:bg-coral-50">
            {items.length === 1 ? 'דבר אחד לסגור' : `${items.length} דברים לסגור`}
            <ChevronDown className={`h-3.5 w-3.5 transition ${showOpen ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
      {showOpen && items.length > 0 && (
        <ul className="mt-2 flex flex-col gap-0.5 border-t border-sand-200 pt-2">
          {items.map((item, i) => (
            <li key={i}>
              <button onClick={() => goToStage(item.stage, item.night)} className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-start text-[13px] text-ink-900 transition hover:bg-sand-50">
                <CircleDashed className="h-3.5 w-3.5 shrink-0 text-coral-500" />
                <span className="w-16 shrink-0 text-[12px] font-semibold text-ink-400">{label(item.stage)}</span>
                <span className="min-w-0 flex-1">{item.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StatusDot({ mark }: { mark: Mark }) {
  if (mark === 'done') {
    return (
      <span className="grid h-4 w-4 place-items-center rounded-full bg-brand-600 text-white">
        <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
      </span>
    );
  }
  return <span className={`h-4 w-4 rounded-full border-2 ${mark === 'partial' ? 'border-coral-500 bg-coral-100' : 'border-sand-300 bg-white'}`} />;
}

// ---------------------------------------------------------------------------
// A day: its headline and pictures; its stops by part of the day when it is open
// ---------------------------------------------------------------------------

function DayRow(props: { trip: Trip; day: Day; severalBases: boolean; stayName: string | null; booked: boolean; open: boolean; onToggle: () => void }) {
  const { trip, day, open } = props;
  const plan = dayPlan(trip, day.number);
  const color = dayColor(day.number);
  const date = dayDate(trip, day.number);
  const rest = dayRestOf(trip, day.number);
  const prev = trip.days[day.number - 2];
  const moved = prev && day.base && prev.base && !sameBase(prev.base, day.base);
  const head = dayHeadline(plan.stops);
  const alerts = plan.notes.filter((n) => !plan.facts.includes(n));
  const drive = moved ? travelBetween(prev.base, day.base, trip, day.number) : null;
  const last = day.number === trip.daysCount;
  const restLabel = rest?.resting ? (rest.resting.name ?? 'שבת') : rest?.eve ? `ערב ${rest.eve.name ?? 'שבת'}` : null;
  const names = dots(head.names.length ? head.names : plan.stops.map((p) => p.name));
  // The day's own title when it has one; else what it is made of.
  const title = day.title || names || (drive ? 'יום מעבר' : day.number === 1 && trip.landingTime ? `נחיתה ב-${ltr(trip.landingTime)}` : 'עוד בלי מקומות');
  const when = date ? `${weekday.format(new Date(`${date}T00:00:00Z`))}${trip.startDate ? ` ${ltr(fmt(date))}` : ''}` : `יום ${day.number}`;
  const under = [when, props.severalBases || !day.base ? (day.base?.name ?? 'בלי בסיס') : null, drive ? `${hoursText(drive.minutes)} נסיעה` : null].filter(Boolean);
  // The pictures of the day: what it is for first, the "if we manage" only when there is room.
  const faces = [...plan.stops].sort((a, b) => Number(a.priority === 'spare') - Number(b.priority === 'spare')).filter((p) => p.imageUrl).slice(0, 4);

  // An opened day comes up to the top, so its stops are in view on a small screen too.
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (open) box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [open]);

  return (
    <section ref={box} className={`${CARD} relative overflow-hidden`}>
      <span className="absolute inset-y-0 start-0 w-1" style={{ background: color }} />
      <button onClick={props.onToggle} aria-expanded={open} className="flex w-full items-center gap-3 py-3 ps-5 pe-3.5 text-start transition hover:bg-sand-50">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px] font-bold text-white" style={{ background: color }}>
          {day.number}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[16px] leading-snug font-bold ${plan.stops.length || day.title ? 'text-ink-900' : 'text-ink-400'}`} title={title}>{title}</span>
          <span className="mt-0.5 block truncate text-[13px] text-ink-500">
            {dots(under)}
          </span>
        </span>
        {restLabel && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-semibold text-amber-800">
            <Flame className="h-3 w-3 text-amber-500" /> {restLabel}
          </span>
        )}
        {alerts.length > 0 && !open && (
          <span title={alerts.join('\n')} aria-label={`${alerts.length} הערות ליום ${day.number}`}>
            <TriangleAlert className="h-4 w-4 shrink-0 text-amber-500" />
          </span>
        )}
        {!open && faces.length > 0 && (
          <span className="hidden shrink-0 gap-1 @xl:flex">
            {faces.map((p) => (
              <PlaceImage key={p.id} place={p} className="h-10 w-14 rounded-lg" />
            ))}
          </span>
        )}
        <ChevronDown className={`h-4 w-4 shrink-0 text-ink-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <DayDetails trip={trip} day={day} night={last ? null : day.nightSkipped ? 'בלי לינה' : props.stayName ? (props.booked ? props.stayName : `מחפשים ב${props.stayName}`) : 'לינה עוד פתוחה'} booked={props.booked} />}
    </section>
  );
}

const PARTS = [
  { id: 'morning', label: 'בוקר', icon: Sunrise, until: 12 * 60 },
  { id: 'noon', label: 'מהצהריים', icon: Sun, until: 17 * 60 },
  { id: 'evening', label: 'ערב', icon: MoonStar, until: Infinity },
] as const;

function DayDetails({ trip, day, night, booked }: { trip: Trip; day: Day; night: string | null; booked: boolean }) {
  const { goToStage } = useApp.getState();
  const dayView = useApp((st) => st.dayView);
  const plan = dayPlan(trip, day.number);
  const s = plan.schedule;
  const color = dayColor(day.number);
  const todo = trip.logistics.filter((l) => l.day === day.number);
  const diary = trip.diary[String(day.number)];
  // Every stop in the part of the day it is reached in. A part only moves forward, so the order of the day is kept.
  let part = 0;
  const groups = PARTS.map((p) => ({ ...p, stops: [] as { place: Place; at: number | null; order: number }[] }));
  plan.stops.forEach((place, i) => {
    const at = s?.at[i] ?? null;
    while (at !== null && part < PARTS.length - 1 && at >= PARTS[part].until) part++;
    groups[part].stops.push({ place, at, order: i + 1 });
  });
  const shown = groups.filter((g) => g.stops.length);
  const fact = 'flex items-center gap-1.5';
  const withCar = carDaysOf(trip)?.includes(day.number);

  return (
    <div className="border-t border-sand-200 px-5 pt-3 pb-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-ink-700">
        {s && <span className={fact}><Clock className="h-4 w-4 text-ink-400" /> {ltr(`${clock(s.from)}–${clock(s.until)}`)}</span>}
        {plan.travelMinutes > 0 && <span className={fact}><RouteIcon className="h-4 w-4 text-ink-400" /> {hoursText(plan.travelMinutes)} בדרך</span>}
        {withCar !== undefined && <span className={fact}>{withCar ? <Car className="h-4 w-4 text-ink-400" /> : <TrainFront className="h-4 w-4 text-ink-400" />} {withCar ? 'יום עם רכב' : 'בלי רכב'}</span>}
        {plan.light && <span className={fact}><Sunset className="h-4 w-4 text-ink-400" /> שקיעה {exactClock(plan.light.set)}</span>}
        <WeatherChip day={day.number} />
        {night && <span className={`${fact} ${booked ? '' : 'text-ink-500'}`}><BedDouble className="h-4 w-4 text-ink-400" /> {night}</span>}
      </div>

      {s && plan.stops.length > 0 && <DayViewSwitch className="mt-4" />}
      {s && dayView === 'timeline' && plan.stops.length > 0 && (
        <div className="mt-3 rounded-2xl bg-sand-50 p-3">
          <DayTimeline
            trip={trip}
            day={day.number}
            color={color}
            onOpen={(p) => {
              useApp.getState().setSelected(p.id);
              useApp.getState().dispatch({ type: 'focus_map', points: [{ lat: p.lat, lng: p.lng }] });
            }}
          />
        </div>
      )}
      {shown.length > 0 && !(s && dayView === 'timeline') && (
        <div className={`mt-4 grid gap-x-5 gap-y-4 ${shown.length === 3 ? '@3xl:grid-cols-3' : shown.length === 2 ? '@xl:grid-cols-2' : ''}`}>
          {shown.map((g) => (
            <div key={g.id} className="min-w-0">
              <div className="mb-2 flex items-center gap-1.5 text-[13px] font-bold text-ink-500">
                <g.icon className="h-4 w-4" /> {g.label}
              </div>
              <ol className="flex flex-col gap-2">
                {g.stops.map((x) => (
                  <StopCard key={x.place.id} {...x} color={color} />
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      <Backups places={backupsOf(trip, day.number)} day={day.number} className="mt-4" />

      {plan.notes.length > 0 && (
        <div className="mt-4 flex flex-col gap-1.5 rounded-xl bg-amber-50 px-3.5 py-2.5 text-[13px] leading-snug text-amber-900">
          {plan.notes.map((n) => (
            <div key={n} className="flex items-start gap-2">
              {plan.facts.includes(n) ? <Flame className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" /> : <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />} {n}
            </div>
          ))}
        </div>
      )}
      {todo.length > 0 && (
        <div className="mt-4">
          <div className="mb-1 text-[13px] font-bold text-ink-500">לסדר ליום הזה</div>
          <ul className="flex flex-col gap-1">
            {todo.map((l) => (
              <li key={l.id} className="flex items-center gap-2 text-[13px] text-ink-900">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />
                {l.link ? (
                  <a href={l.link} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer" className="flex items-center gap-1 hover:text-brand-700 hover:underline">
                    {l.title} <ExternalLink className="h-3 w-3 text-ink-400" />
                  </a>
                ) : (
                  l.title
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {diary && <div className="mt-3 line-clamp-2 text-[13px] text-ink-500"><span className="font-semibold text-ink-700">יומן מסע:</span> {diary}</div>}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {plan.stops.length > 0 && (
          <a href={mapsUrl(plan.stops, mapsMode(trip, plan))} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer" className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold text-ink-700 ring-1 ring-sand-200 transition hover:ring-ink-300">
            <ExternalLink className="h-3.5 w-3.5" /> Google Maps
          </a>
        )}
        <button onClick={() => goToStage('attractions')} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-brand-700 transition hover:bg-brand-50">
          עריכת היום
        </button>
      </div>
    </div>
  );
}

/** One stop: picture, name, hour. A must is green and an "if we manage" is dashed blue; the note opens on a click. */
function StopCard({ place, at, order, color }: { place: Place; at: number | null; order: number; color: string }) {
  const [open, setOpen] = useState(false);
  const { setHovered } = useApp.getState();
  const spare = place.priority === 'spare';
  const mark = place.priority ? PRIORITY[place.priority] : null;
  const duration = formatDuration(place.durationMinutes);
  return (
    <li onMouseEnter={() => setHovered(place.id)} onMouseLeave={() => setHovered(null)}>
      <button
        onClick={() => setOpen(!open)}
        disabled={!place.note}
        aria-expanded={place.note ? open : undefined}
        title={place.note && !open ? 'לחיצה מציגה את ההערה' : undefined}
        className={`w-full rounded-xl border p-2 text-start transition enabled:hover:shadow-card ${spare ? 'border-dashed' : ''} ${mark ? '' : 'border-sand-200 bg-sand-50'}`}
        style={mark ? { background: mark.tint, borderColor: mark.line } : undefined}
      >
        <span className="flex items-center gap-3">
          <PlaceImage place={place} className={`shrink-0 rounded-lg ${spare ? 'h-11 w-11' : 'h-14 w-14'}`} />
          <span className="min-w-0 flex-1">
            <span className={`line-clamp-2 leading-tight ${spare ? 'text-[13px] font-semibold text-ink-700' : 'text-[14px] font-bold text-ink-900'}`}>{place.name}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-ink-500">
              <b className="text-[13px] font-bold tabular-nums" style={{ color }}>{at !== null ? clock(at) : `${order}.`}</b>
              {duration && <span>{duration}</span>}
              <PriorityTag priority={place.priority} title={spare ? 'אם יישאר זמן' : 'לא מדלגים על זה'} />
              <FoodMarks place={place} />
            </span>
          </span>
          {place.note && <StickyNote className={`h-3.5 w-3.5 shrink-0 self-start ${open ? 'text-ink-700' : 'text-ink-300'}`} aria-label="יש הערה" />}
        </span>
        {open && place.note && <span className="mt-2 block border-t border-sand-200 pt-2 text-[13px] leading-snug text-ink-700">{place.note.replace(/ ₪/g, '\u00a0₪')}</span>}
      </button>
    </li>
  );
}
