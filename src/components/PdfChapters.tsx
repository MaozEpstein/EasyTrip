import { Backpack, BedDouble, CalendarDays, Camera, Car, CheckSquare, Clock, Image as ImageIcon, LayoutGrid, Lightbulb, Map as MapIcon, NotebookPen, Plane, PlaneLanding, PlaneTakeoff, QrCode, Route, Siren, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { careIn, lifeLine, SITUATION_ROOM, SITUATION_WHATSAPP, missionPhones, missionUrl, tripCountries, type Country } from '../../shared/emergency';
import { tripEnds, type TripEnd } from '../../shared/ends';
import { flightKnown, fmt } from '../../shared/flights';
import { carDaysOf } from '../../shared/frame';
import { chapterBases, chapterHighlights, chaptersOf, type Chapter as TripChapter } from '../../shared/chapters';
import { dots, ltr, stayDates } from '../../shared/lodging';
import { packingList } from '../../shared/packing';
import { dayLook, dayWeather, deg } from '../../shared/weather';
import { backupsOf, baseLegs, clock, dayPlan, exactClock, hoursText, lodgingSlots } from '../../shared/plan';
import { dayDate, dayRestOf } from '../../shared/shabbat';
import { dayTimeline, type TimelineStop } from '../../shared/timeline';
import type { Day, FlightLeg, Hospital, Place, Stay, Trip } from '../../shared/types';
import { chapterColor } from '../lib/meta';
import { CATEGORY, STAY_COLOR, STAY_STYLE, STAY_TINT, dayColor, formatDuration, formatNights, formatTravelers, formatWhen, mapsMode, mapsUrl, stayByNight } from '../lib/meta';
import { DAY_MAP_HEIGHT, MAP_WIDTH, TRIP_MAP_HEIGHT, type MapPicture, type Photo } from '../lib/tripPdf';
import { basesOf, printedAddress, type Nearby } from '../lib/nearby';
import { qrPath } from '../lib/qr';
import { EndBadge } from './EndBadge';
import { FoodMarks } from './FoodMarks';
import { PriorityTag } from './PriorityTag';

export type ChapterId = 'cover' | 'overview' | 'flights' | 'lodging' | 'logistics' | 'schedule' | 'week' | 'maps' | 'qr' | 'emergency' | 'photos' | 'hours' | 'ideas' | 'packing' | 'notes';

interface Chapter {
  id: ChapterId;
  label: string;
  hint: string;
  icon: LucideIcon;
  color: string;
  /** In the file unless taken out. */
  on: boolean;
  /** Why it cannot be in this trip's file; null when it can. */
  missing: (trip: Trip) => string | null;
}

const stopsOf = (trip: Trip) => trip.days.flatMap((d) => d.stops.map((id) => trip.places[id]).filter(Boolean));
const ideasOf = (trip: Trip) => Object.values(trip.places).filter((p) => p.status === 'suggested' && !p.backupDay);
const noStops = (trip: Trip) => (stopsOf(trip).length ? null : 'עוד אין מקומות במסלול');

/** The chapters in the order they come in the file. */
export const CHAPTERS: Chapter[] = [
  { id: 'cover', label: 'שער', hint: 'תמונה גדולה, שם הטיול והמסלול', icon: ImageIcon, color: '#0b7167', on: true, missing: () => null },
  { id: 'overview', label: 'הטיול במבט אחד', hint: 'מפה של כל הטיול וכותרת לכל יום', icon: Route, color: '#0b7167', on: true, missing: () => null },
  { id: 'flights', label: 'פרטי טיסה', hint: 'הלוך וחזור, שעות ומספרי טיסה', icon: Plane, color: '#0b84c6', on: true, missing: (t) => (flightKnown(t.flights.out) || flightKnown(t.flights.back) ? null : 'עוד לא הוזנו טיסות') },
  { id: 'lodging', label: 'מקומות לינה', hint: 'כל לילה, עם כתובת בשפה המקומית', icon: BedDouble, color: STAY_COLOR, on: true, missing: (t) => (Object.values(t.stays).some((s) => s.status === 'in_trip') ? null : 'עוד לא נבחרה לינה') },
  { id: 'logistics', label: 'סידורים והזמנות', hint: 'מה להזמין ומה לסדר, עם קישורים', icon: CheckSquare, color: '#d95a34', on: true, missing: (t) => (t.logistics.length ? null : 'אין סידורים רשומים') },
  { id: 'schedule', label: 'לו״ז', hint: 'יום אחרי יום: שעות, תחנות והערות', icon: CalendarDays, color: '#0f766e', on: true, missing: () => null },
  { id: 'week', label: 'לו״ז שבועי', hint: 'כמה ימים זה לצד זה על ציר שעות אחד, במבט אחד', icon: LayoutGrid, color: '#0f766e', on: true, missing: noStops },
  { id: 'maps', label: 'מפות המסלול', hint: 'מפה לכל יום, עם התחנות לפי הסדר', icon: MapIcon, color: '#3b5bdb', on: true, missing: noStops },
  { id: 'qr', label: 'קודי QR', hint: 'סורקים, והמסלול של היום נפתח בטלפון', icon: QrCode, color: '#334155', on: true, missing: noStops },
  { id: 'emergency', label: 'דף חירום', hint: 'מה עושים, למי מתקשרים וביטוח', icon: Siren, color: '#c2262e', on: true, missing: () => null },
  { id: 'photos', label: 'נספח תמונות', hint: 'תמונות המקומות לפי ימים', icon: Camera, color: '#be3a76', on: true, missing: (t) => noStops(t) ?? (stopsOf(t).some((p) => p.imageUrl) ? null : 'אין תמונות למקומות') },
  { id: 'hours', label: 'שעות חשובות', hint: 'שקיעה, כניסה אחרונה וזמני שבת', icon: Clock, color: '#a16207', on: false, missing: (t) => (hourRows(t).length ? null : 'חסרים תאריך או שעות כניסה') },
  { id: 'ideas', label: 'רעיונות לגיבוי', hint: 'מקומות שהוצעו ולא נכנסו למסלול', icon: Lightbulb, color: '#2f8f58', on: false, missing: (t) => (ideasOf(t).length ? null : 'לא נשארו הצעות פתוחות') },
  { id: 'packing', label: 'רשימת ציוד', hint: 'לסימון, לפי העונה ואופי הטיול', icon: Backpack, color: '#8a5a2b', on: false, missing: () => null },
  { id: 'notes', label: 'דף לכתיבה', hint: 'שורות ריקות לרשימות בדרך', icon: NotebookPen, color: '#475569', on: false, missing: () => null },
];
const chapterOf = (id: ChapterId) => CHAPTERS.find((c) => c.id === id)!;

/** A piece of a chapter that is never cut between two pages. */
export interface Block {
  key: string;
  chapter: ChapterId;
  node: ReactNode;
  /** Takes a whole page to its edges. */
  full?: boolean;
  /** Starts a new page, unless the one at hand has barely begun. */
  newPage?: boolean;
  /** Stays on one page with the block after it. */
  keepNext?: boolean;
  /** The title of its chapter: the list beside the pages jumps here. */
  opens?: boolean;
  /** Blocks of one group are kept together when a page can hold them. */
  group?: string;
}

export interface Pictures {
  photos: Record<string, Photo | null>;
  maps: Record<string, MapPicture>;
  cover: Photo | null;
  nearby: Nearby;
}

const weekday = new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' });
/** The weather of a day in a few words for print. What is only the usual of the season says so. */
const weatherLine = (trip: Trip, day: number) => {
  const w = dayWeather(trip, day);
  return w ? `${dayLook(w).emoji} ${ltr(`${deg(w.tmin)}–${deg(w.tmax)}`)}${w.kind === 'typical' ? ' (רגיל לעונה)' : ''}` : null;
};
const soft = (color: string, part: number) => `color-mix(in srgb, ${color} ${part}%, white)`;
const pairs = <T,>(list: T[], n = 2): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
export const tripName = (trip: Trip) => trip.title || trip.destination || 'הטיול';

function whenOf(trip: Trip, day: number): string | null {
  const date = dayDate(trip, day);
  return date && `${weekday.format(new Date(`${date}T00:00:00Z`))}${trip.startDate ? ` ${ltr(fmt(date))}` : ''}`;
}

/** A day's own title, or the places it is made of. */
function titleOf(trip: Trip, day: Day): string {
  if (day.title) return day.title;
  const names = day.stops.map((id) => trip.places[id]?.name).filter(Boolean);
  return names.length ? dots(names.slice(0, 3)) : (day.base?.name ?? 'יום פתוח');
}

const factsOf = (trip: Trip) => [formatWhen(trip), trip.daysCount === 1 ? 'יום אחד' : `${trip.daysCount} ימים`, formatTravelers(trip.travelers)].filter(Boolean);

export function blocksFor(trip: Trip, chosen: ChapterId[], pics: Pictures): Block[] {
  return CHAPTERS.filter((c) => chosen.includes(c.id) && !c.missing(trip)).flatMap((c) => BUILD[c.id](trip, pics));
}

const BUILD: Record<ChapterId, (trip: Trip, pics: Pictures) => Block[]> = {
  cover: (trip, pics) => [{ key: 'cover', chapter: 'cover', full: true, node: <Cover trip={trip} photo={pics.cover} /> }],
  overview,
  flights,
  lodging,
  logistics,
  schedule: (trip) => [
    heading('schedule', true),
    ...trip.days.flatMap((d) => {
      // A long trip: the first day of each chapter opens with the chapter's own line.
      const c = chaptersOf(trip)?.find((x) => x.id === d.number);
      return [...(c ? [{ key: `trip-chapter-${c.id}`, chapter: 'schedule' as const, group: `day-${d.number}`, keepNext: true, node: <div className="pt-1 pb-2"><TripChapterLine trip={trip} chapter={c} /></div> }] : []), ...dayBlocks(trip, d)];
    }),
    { key: 'schedule-foot', chapter: 'schedule', node: <p className="pb-5 text-[8.5pt] text-ink-500">השעות וזמני הנסיעה משוערים. שעות פתיחה ומחירים כדאי לבדוק מול המקום.</p> },
  ],
  week: (trip) => weekBlocks(trip),
  maps: (trip, pics) => [
    heading('maps', true),
    ...trip.days.filter((d) => d.stops.some((id) => trip.places[id])).map((d): Block => ({ key: `map-${d.number}`, chapter: 'maps', node: <DayMap trip={trip} day={d} picture={pics.maps[`day-${d.number}`]} /> })),
  ],
  qr,
  emergency,
  photos,
  hours,
  ideas,
  packing,
  notes: () => [
    heading('notes', true),
    {
      key: 'notes-lines',
      chapter: 'notes',
      node: (
        <div>
          {Array.from({ length: 23 }, (_, i) => (
            <div key={i} className="h-[10mm] border-b border-sand-300" />
          ))}
        </div>
      ),
    },
  ],
};

/** A chapter of a long trip (a country or a region of it) in one line: not a section of this booklet. */
function TripChapterLine({ trip, chapter: c }: { trip: Trip; chapter: TripChapter }) {
  const color = chapterColor(c.index);
  const from = c.days[0];
  const to = c.days[c.days.length - 1];
  const highlights = chapterHighlights(trip, c);
  const bases = chapterBases(c);
  return (
    <div className="flex items-stretch gap-3 overflow-hidden rounded-xl" style={{ background: soft(color, 9) }}>
      <span className="w-[1.6mm] shrink-0" style={{ background: color }} />
      <div className="min-w-0 flex-1 py-1.5 pe-3 leading-snug">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <span className="text-[11.5pt] font-bold">{c.name}</span>
          <span className="text-[9pt] text-ink-600">{from === to ? `יום ${from}` : <>ימים {ltr(`${from}–${to}`)}</>} · {c.nights === 1 ? 'לילה אחד' : `${c.nights} לילות`}{bases.length > 1 ? ` · ${bases.join(' ← ')}` : ''}</span>
        </div>
        {highlights.length > 0 && <div className="text-[9pt] text-ink-700">{highlights.join(' · ')}</div>}
      </div>
    </div>
  );
}

function heading(id: ChapterId, newPage = false): Block {
  const { label, icon: Icon, color } = chapterOf(id);
  return {
    key: `${id}-title`,
    chapter: id,
    opens: true,
    newPage,
    keepNext: true,
    group: newPage ? undefined : id,
    node: (
      <div className="flex items-center gap-2.5 pb-3.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white" style={{ background: color }}>
          <Icon className="h-5 w-5" />
        </span>
        <h2 className="text-[17pt] leading-none font-extrabold" style={{ color }}>{label}</h2>
        <span className="h-[2px] flex-1 rounded-full" style={{ background: soft(color, 25) }} />
      </div>
    ),
  };
}

function DayDot({ day, size = 'h-7 w-7 text-[11pt]' }: { day: number; size?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-full leading-none font-bold text-white ${size}`} style={{ background: dayColor(day) }}>
      {day}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Cover and overview
// ---------------------------------------------------------------------------

function Cover({ trip, photo }: { trip: Trip; photo: Photo | null }) {
  const route = baseLegs(trip).filter((l) => l.base).map((l) => l.base!.name);
  const { start, end } = tripEnds(trip);
  return (
    <div className="absolute inset-0 flex flex-col bg-brand-700 text-white">
      <div className="relative h-[186mm] shrink-0 overflow-hidden">
        {photo ? <img src={photo.src} alt="" className="h-full w-full object-cover" /> : <div className="h-full w-full" style={{ background: 'linear-gradient(150deg, #2aa596, #0b7167 55%, #3b5bdb)' }} />}
        {/* A stripe for every day, in its colour on the map and in the schedule. */}
        <div className="absolute inset-x-0 bottom-0 flex h-[2.5mm]">
          {trip.days.map((d) => (
            <span key={d.number} className="h-full flex-1" style={{ background: dayColor(d.number) }} />
          ))}
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-center px-[18mm]">
        <h1 className="text-[34pt] leading-[1.1] font-extrabold">{tripName(trip)}</h1>
        {trip.destination && trip.destination !== tripName(trip) && <p className="mt-1.5 text-[15pt] leading-tight text-brand-100">{trip.destination}</p>}
        <p className="mt-5 text-[13pt] font-semibold">{factsOf(trip).join('  ·  ')}</p>
        {(route.length > 1 || start || end) && (
          <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12pt] text-brand-100">
            {start && <CoverEnd end={start} />}
            {start && route.length > 0 && <span>←</span>}
            {route.length > 0 && <span>{route.join('  ←  ')}</span>}
            {end && route.length > 0 && <span>←</span>}
            {end && <CoverEnd end={end} />}
          </p>
        )}
      </div>
    </div>
  );
}

function CoverEnd({ end }: { end: TripEnd }) {
  return (
    <span className="flex items-center gap-1.5">
      <EndBadge end={end} className="h-6 w-6 !bg-white !text-brand-700" /> {end.name}
    </span>
  );
}

function overview(trip: Trip, pics: Pictures): Block[] {
  const { start, end } = tripEnds(trip);
  const legs = baseLegs(trip).filter((l) => l.base);
  const nights = (n: number) => (n === 0 ? 'בלי לילה' : n === 1 ? 'לילה אחד' : `${n} לילות`);
  const rows = pairs(trip.days);
  return [
    heading('overview', true),
    {
      key: 'overview-facts',
      chapter: 'overview',
      node: (
        <div className="pb-3">
          <div className="text-[15pt] leading-tight font-bold">{tripName(trip)}</div>
          <div className="text-ink-600">{factsOf(trip).join(' · ')}</div>
          {legs.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
              {start && <><EndBadge end={start} className="h-5 w-5" /> {start.name} <span>←</span></>}
              <span>{legs.map((l) => `${l.base!.name} (${nights(l.nights)})`).join('  ←  ')}</span>
              {end && <><span>←</span> <EndBadge end={end} className="h-5 w-5" /> {end.name}</>}
            </div>
          )}
        </div>
      ),
    },
    ...(stopsOf(trip).length
      ? [{ key: 'overview-map', chapter: 'overview' as const, node: <div className="pb-4"><Picture picture={pics.maps.all} height={TRIP_MAP_HEIGHT} /></div> }]
      : []),
    ...(chaptersOf(trip) ?? []).map((c, i, all): Block => ({
      key: `overview-chapter-${c.id}`,
      chapter: 'overview',
      node: (
        <div className={i === all.length - 1 ? 'pb-4' : 'pb-1.5'}>
          {i === 0 && <div className="mb-1.5 text-[12pt] font-bold">פרקי הטיול</div>}
          <TripChapterLine trip={trip} chapter={c} />
        </div>
      ),
    })),
    ...rows.map((row, i): Block => ({
      key: `overview-${i}`,
      chapter: 'overview',
      node: (
        <div className={`grid grid-cols-2 gap-2.5 ${i === rows.length - 1 ? 'pb-7' : 'pb-2.5'}`}>
          {row.map((d) => (
            <div key={d.number} className="flex items-center gap-2.5 rounded-xl px-3 py-2" style={{ background: soft(dayColor(d.number), 9) }}>
              <DayDot day={d.number} size="h-8 w-8 text-[12pt]" />
              <div className="min-w-0 leading-tight">
                <div className="line-clamp-2 font-bold">{titleOf(trip, d)}</div>
                <div className="mt-0.5 text-[9pt] text-ink-600">{[whenOf(trip, d.number), d.base?.name].filter(Boolean).join(' · ')}</div>
              </div>
            </div>
          ))}
        </div>
      ),
    })),
  ];
}

// ---------------------------------------------------------------------------
// Flights, lodging, arrangements
// ---------------------------------------------------------------------------

function flights(trip: Trip): Block[] {
  const { out, back } = trip.flights;
  const cards = [
    { leg: out, label: 'הלוך', icon: PlaneTakeoff },
    { leg: back, label: 'חזור', icon: PlaneLanding },
  ].filter((x) => flightKnown(x.leg));
  return [
    heading('flights'),
    ...cards.map((x, i): Block => ({ key: `flight-${x.label}`, chapter: 'flights', group: 'flights', node: <div className={i === cards.length - 1 ? 'pb-7' : 'pb-2.5'}><FlightCard {...x} /></div> })),
  ];
}

function FlightCard({ leg, label, icon: Icon }: { leg: FlightLeg; label: string; icon: LucideIcon }) {
  const color = chapterOf('flights').color;
  const side = (time: string | null, code: string | null, name: string, after = '') => (
    <div className="w-[48mm] shrink-0">
      <div className="text-[19pt] leading-none font-extrabold tabular-nums">
        {time ? ltr(time) : '—'}
        {after && <span className="ms-1 text-[9pt] font-semibold text-ink-500">{after}</span>}
      </div>
      <div className="mt-1.5 leading-tight font-semibold">{name || code || 'לא צוין'}</div>
      {code && name && !name.includes(code) && <div className="text-[9pt] text-ink-500">{code}</div>}
    </div>
  );
  return (
    <div className="flex items-center gap-4 rounded-2xl px-4 py-3.5" style={{ background: soft(color, 9) }}>
      <div className="w-[26mm] shrink-0 border-e-2 pe-2" style={{ borderColor: soft(color, 35) }}>
        <div className="flex items-center gap-1.5 text-[13pt] font-bold" style={{ color }}>
          <Icon className="h-5 w-5" /> {label}
        </div>
        {leg.date && <div className="mt-0.5 text-[10pt] font-semibold">{ltr(fmt(leg.date))}</div>}
        {leg.airline && <div className="text-[9pt] text-ink-600">{ltr(leg.airline)}</div>}
        {leg.number && <div className="text-[9pt] text-ink-600">{ltr(leg.number)}</div>}
      </div>
      {side(leg.departTime, leg.fromCode, leg.fromName)}
      <span className="h-0 flex-1 border-t-2 border-dashed" style={{ borderColor: soft(color, 55) }} />
      {side(leg.arriveTime, leg.toCode, leg.toName, leg.arriveDayOffset ? 'למחרת' : '')}
    </div>
  );
}

function lodging(trip: Trip, pics: Pictures): Block[] {
  const slots = lodgingSlots(trip).filter((s) => s.status !== 'skipped');
  const cards = slots.flatMap((slot) => {
    const closed = slot.stays.filter((s) => s.booked);
    return (closed.length ? closed : [null]).map((stay) => ({ slot, stay }));
  });
  return [
    heading('lodging'),
    ...cards.map(({ slot, stay }, i): Block => {
      const dates = stay && stayDates(stay, trip);
      const photo = stay?.imageUrl ? pics.photos[stay.imageUrl] : null;
      const under = [formatNights(stay ? stay.nights : slot.nights), dates && `${ltr(fmt(dates.checkIn))} עד ${ltr(fmt(dates.checkOut))}`, slot.base?.name].filter(Boolean).join(' · ');
      return {
        key: `stay-${slot.id}-${stay?.id ?? 'open'}`,
        chapter: 'lodging',
        group: 'lodging',
        node: (
          <div className={i === cards.length - 1 ? 'pb-7' : 'pb-2.5'}>
            <div className={`rounded-2xl border p-3 ${stay ? '' : 'border-dashed'}`} style={{ background: stay ? STAY_TINT : '#fff', borderColor: stay ? STAY_TINT : STAY_COLOR }}>
              <div className="flex items-center gap-4">
              {photo ? (
                <img src={photo.src} alt="" className="h-[20mm] w-[30mm] shrink-0 rounded-xl object-cover" />
              ) : (
                <span className="grid h-[12mm] w-[12mm] shrink-0 place-items-center rounded-xl text-white" style={{ background: STAY_COLOR }}>
                  <BedDouble className="h-6 w-6" />
                </span>
              )}
              <div className="min-w-0 leading-snug">
                <div className="text-[12.5pt] font-bold">{stay ? <bdi>{stay.name}</bdi> : 'לינה עוד פתוחה'}</div>
                <div className="text-ink-700">{under}</div>
                {stay && (
                  <div className="text-[9pt] text-ink-500">
                    {STAY_STYLE[stay.style].label}
                    {stay.url && <> · <a href={stay.url} className="underline" style={{ color: STAY_COLOR }}>לדף המקום</a></>}
                  </div>
                )}
              </div>
              </div>
              {stay && <ShowAddress stay={stay} nearby={pics.nearby} />}
            </div>
          </div>
        ),
      };
    }),
  ];
}

/** The address big enough to hold up to a driver, in the writing of the place. */
function ShowAddress({ stay, nearby }: { stay: Stay; nearby: Nearby }) {
  const address = printedAddress(stay, nearby.addresses[stay.id]);
  return (
    <div className="mt-2.5 rounded-xl bg-white px-3 py-2">
      <div className="text-[8.5pt] text-ink-600">{address ? 'הכתובת, להראות לנהג או לאמבולנס' : 'הכתובת המדויקת, להעתיק מאישור ההזמנה'}</div>
      {address ? (
        <>
          <div dir="auto" className="text-right text-[15pt] leading-snug font-bold">{address.main}</div>
          {address.under && <div dir="auto" className="text-right text-[9.5pt] text-ink-600">{address.under}</div>}
        </>
      ) : (
        <div className="mb-1 h-[8mm] border-b border-ink-400" />
      )}
    </div>
  );
}

function logistics(trip: Trip): Block[] {
  const color = chapterOf('logistics').color;
  const items = [...trip.logistics].sort((a, b) => (a.day ?? 0) - (b.day ?? 0));
  return [
    heading('logistics'),
    ...items.map((l, i): Block => ({
      key: `logi-${l.id}`,
      chapter: 'logistics',
      group: 'logistics',
      node: (
        <div className={`flex items-start gap-3 border-b border-sand-200 py-2 ${i === items.length - 1 ? 'mb-7' : ''}`}>
          <span className="mt-[0.8mm] h-[4mm] w-[4mm] shrink-0 rounded-[1mm] border-[1.5px]" style={{ borderColor: color }} />
          <div className="min-w-0 flex-1 leading-snug">
            <span className="font-bold">{l.title}</span>
            {l.detail && <div className="text-ink-700"><bdi>{l.detail}</bdi></div>}
            {l.link && <div><a href={l.link} className="text-[9pt] underline" style={{ color }}>לפתיחת הקישור</a></div>}
          </div>
          <span className="shrink-0 rounded-full px-2 py-0.5 text-[9pt] font-semibold" style={l.day ? { background: soft(dayColor(l.day), 12), color: dayColor(l.day) } : { background: '#f5f0e8', color: '#46536a' }}>
            {l.day ? `יום ${l.day}` : 'כל הטיול'}
          </span>
        </div>
      ),
    })),
  ];
}

// ---------------------------------------------------------------------------
// The days
// ---------------------------------------------------------------------------

function dayBlocks(trip: Trip, day: Day): Block[] {
  const plan = dayPlan(trip, day.number);
  const s = plan.schedule;
  const color = dayColor(day.number);
  const rest = dayRestOf(trip, day.number);
  const stay = stayByNight(trip.stays).get(day.number);
  const todo = trip.logistics.filter((l) => l.day === day.number);
  const withCar = carDaysOf(trip)?.includes(day.number);
  const side = [
    s && plan.stops.length ? ltr(`${clock(s.from)}–${clock(s.until)}`) : null,
    plan.travelMinutes ? `${hoursText(plan.travelMinutes)} בדרך` : null,
    withCar === undefined ? null : withCar ? 'עם רכב' : 'בלי רכב',
    plan.light && plan.stops.length ? `שקיעה ${ltr(exactClock(plan.light.set))}` : null,
    weatherLine(trip, day.number),
    rest?.eve ? `הדלקת נרות ${ltr(exactClock(rest.eve.candle))}` : null,
    rest?.ends != null ? `צאת ${rest.resting?.name ?? 'שבת'} ${ltr(exactClock(rest.ends))}` : rest?.resting ? (rest.resting.name ?? 'שבת') : null,
  ].filter(Boolean);
  const under = [whenOf(trip, day.number), day.base?.name ?? 'בלי בסיס'].filter(Boolean).join(' · ');
  const night = day.number < trip.daysCount && !day.nightSkipped;
  const group = `day-${day.number}`;
  const edge = { borderColor: soft(color, 30) };
  const block = (key: string, node: ReactNode, keepNext = false): Block => ({ key: `${group}-${key}`, chapter: 'schedule', group, keepNext, node });

  const head = (
    <div className="flex items-center gap-3 rounded-t-2xl px-3.5 py-2 text-white" style={{ background: color }}>
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-[13pt] leading-none font-extrabold" style={{ color }}>{day.number}</span>
      <div className="min-w-0 flex-1 leading-tight">
        <div className="text-[12.5pt] font-bold">{titleOf(trip, day)}</div>
        <div className="text-[9.5pt] opacity-90">{under}</div>
      </div>
      <div className="max-w-[62mm] shrink-0 text-end text-[9pt] leading-snug font-medium">{side.join(' · ')}</div>
    </div>
  );
  const foot = (
    <div className="pb-5">
      <div className="rounded-b-2xl border-x border-b px-3.5 py-2 text-[9.5pt] leading-snug" style={{ ...edge, background: soft(color, 9) }}>
        {todo.map((l) => (
          <div key={l.id}>
            <b>{l.title}</b>
            {l.detail && <>: <bdi>{l.detail}</bdi></>}
          </div>
        ))}
        <div className="flex min-h-[2mm] items-baseline justify-between gap-3">
          <span>{night && <><b>לינה:</b> {stay ? (stay.booked ? <bdi>{stay.name}</bdi> : `עוד לא נסגרה (מחפשים ב${stay.name})`) : 'עוד לא נסגרה'}</>}</span>
          {plan.stops.length > 0 && <a href={mapsUrl(plan.stops, mapsMode(trip, plan))} className="shrink-0 font-semibold underline" style={{ color }}>המסלול ב-Google Maps</a>}
        </div>
      </div>
    </div>
  );
  const rows = plan.stops.length
    ? plan.stops.map((p, i) => block(p.id, <StopRow place={p} time={s?.at[i] != null ? ltr(clock(s.at[i])) : `${i + 1}.`} color={color} edge={edge} tinted={i % 2 === 1} />, i === 0 || i === plan.stops.length - 1))
    : [
        block(
          'empty',
          <div className="border-x border-b px-3.5 py-2 text-ink-600" style={edge}>{plan.transfer ? `יום מעבר: ${hoursText(plan.transfer.minutes)} נסיעה.` : 'בלי מקומות מתוכננים.'}</div>,
          true,
        ),
      ];
  const ends = tripEnds(trip);
  const endRow = (e: TripEnd | null, key: string) => (e ? [block(key, <EndLine end={e} edge={edge} />, true)] : []);
  return [
    block('head', head, true),
    ...(day.number === 1 ? endRow(ends.start, 'start') : []),
    ...rows,
    ...(day.number === trip.daysCount ? endRow(ends.end, 'end') : []),
    ...(backupsOf(trip, day.number).length
      ? [
          block(
            'backups',
            <div className="border-x border-b px-3.5 py-1.5 text-[9.5pt] leading-snug" style={edge}>
              <div className="font-bold text-ink-700">חלופות, אם משהו לא מסתדר</div>
              {backupsOf(trip, day.number).map((p) => (
                <div key={p.id} className="mt-0.5">
                  <bdi className="font-semibold">{p.name}</bdi>
                  {p.entry?.last && <span className="text-ink-700"> · כניסה עד {ltr(p.entry.last)}</span>}
                  {p.note && <span className="text-ink-600"> · <bdi>{p.note}</bdi></span>}
                </div>
              ))}
            </div>,
            true,
          ),
        ]
      : []),
    block('foot', foot),
  ];
}

/** The start of the trip opens its first day, and its end closes the last. */
function EndLine({ end, edge }: { end: TripEnd; edge: { borderColor: string } }) {
  return (
    <div className="flex items-center gap-3 border-x border-b px-3.5 py-1" style={{ ...edge, background: '#f7f8fa' }}>
      <span className="w-[12mm] shrink-0"><EndBadge end={end} className="h-5 w-5" /></span>
      <div className="leading-tight">
        <b>{end.label}{end.time && <> ב-{ltr(end.time)}</>}</b> · <bdi>{end.name}</bdi>
      </div>
    </div>
  );
}

function StopRow({ place: p, time, color, edge, tinted }: { place: Place; time: string; color: string; edge: { borderColor: string }; tinted: boolean }) {
  return (
    <div className="flex gap-3 border-x border-b px-3.5 py-1" style={{ ...edge, background: tinted ? soft(color, 4) : '#fff' }}>
      <span className="w-[12mm] shrink-0 font-bold tabular-nums" style={{ color }}>{time}</span>
      <div className="min-w-0 flex-1 leading-snug">
        <div className="flex flex-wrap items-center gap-x-2">
          <bdi className="font-bold">{p.name}</bdi>
          <PriorityTag priority={p.priority} className="!text-[8.5pt]" />
          <FoodMarks place={p} className="!text-[8.5pt]" />
          {formatDuration(p.durationMinutes) && <span className="text-[9.5pt] text-ink-500">{formatDuration(p.durationMinutes)}</span>}
          {p.entry?.last && <span className="text-[9.5pt] font-semibold text-ink-700">כניסה עד {ltr(p.entry.last)}{!p.entry.confirmed && ' (לאמת)'}</span>}
        </div>
        {p.note && <div className="text-[9.5pt] text-ink-600"><bdi>{p.note}</bdi></div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Maps and photos
// ---------------------------------------------------------------------------

/** A map as a picture: the ground from the map's server, the way and the pins drawn over it as sharp lines. */
function Picture({ picture, height }: { picture: MapPicture | undefined; height: number }) {
  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl bg-sand-100 ring-1 ring-sand-300" style={{ width: MAP_WIDTH, height }}>
        {picture?.src && <img src={picture.src} alt="" className="absolute inset-0 h-full w-full" />}
        {picture ? (
          <svg viewBox={`0 0 ${MAP_WIDTH} ${height}`} className="absolute inset-0 h-full w-full" direction="ltr">
            {picture.lines.map((l, i) => (
              <path key={`under-${i}`} d={l.d} fill="none" stroke="#fff" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
            ))}
            {picture.lines.map((l, i) => (
              <path key={i} d={l.d} fill="none" stroke={l.color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            ))}
            {picture.pins.map((p, i) => (
              <g key={i}>
                <circle cx={p.x} cy={p.y} r={p.small ? 7.5 : 11.5} fill={p.color} stroke="#fff" strokeWidth={p.small ? 1.5 : 2.2} />
                <text x={p.x} y={p.y} dy="0.36em" textAnchor="middle" fill="#fff" fontSize={p.small ? 9 : 12.5} fontWeight={700}>{p.label}</text>
              </g>
            ))}
            {picture.ends.map((e, i) => {
              const Icon = { land: PlaneLanding, takeoff: PlaneTakeoff, plane: Plane, car: Car }[e.icon];
              return (
                <g key={`end-${i}`}>
                  {e.out !== null && <path d="M12.5 -5L18.5 0L12.5 5z" fill="#1b2430" transform={`translate(${e.x} ${e.y}) rotate(${e.out})`} />}
                  <circle cx={e.x} cy={e.y} r={10.5} fill="#1b2430" stroke="#fff" strokeWidth={2} />
                  {/* Outside the picture, the sign alone would look like the place itself. */}
                  {e.out !== null && (
                    <text x={e.x < 170 ? e.x + 22 : e.x - 22} y={e.y} dy="0.36em" textAnchor={e.x < 170 ? 'start' : 'end'} style={{ direction: 'ltr', paintOrder: 'stroke' }} fill="#1b2430" stroke="#fff" strokeWidth={3.5} strokeLinejoin="round" fontSize={11} fontWeight={700}>
                      {`לכיוון ${e.name}`}
                    </text>
                  )}
                  <Icon x={e.x - 6.5} y={e.y - 6.5} width={13} height={13} color="#fff" strokeWidth={2.2} />
                </g>
              );
            })}
          </svg>
        ) : (
          <div className="absolute inset-0 grid place-items-center text-ink-400">המפה בהכנה…</div>
        )}
      </div>
      <div className="mt-1 text-[7pt] leading-none text-ink-400">{ltr('© OpenMapTiles · © OpenStreetMap')}</div>
    </div>
  );
}

function DayLine({ trip, day, children }: { trip: Trip; day: Day; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 pb-2">
      <DayDot day={day.number} size="h-8 w-8 text-[12pt]" />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="text-[12.5pt] font-bold" style={{ color: dayColor(day.number) }}>{titleOf(trip, day)}</div>
        <div className="text-[9.5pt] text-ink-600">{[whenOf(trip, day.number), day.base?.name].filter(Boolean).join(' · ')}</div>
      </div>
      {children}
    </div>
  );
}

function DayMap({ trip, day, picture }: { trip: Trip; day: Day; picture: MapPicture | undefined }) {
  const plan = dayPlan(trip, day.number);
  return (
    <div className="pb-4">
      <DayLine trip={trip} day={day}>
        {plan.travelMinutes > 0 && <span className="text-[9.5pt] text-ink-600">{hoursText(plan.travelMinutes)} בדרך</span>}
      </DayLine>
      <Picture picture={picture} height={DAY_MAP_HEIGHT} />
      <ol className="mt-1.5 grid grid-cols-3 gap-x-4 text-[9pt] leading-snug">
        {plan.stops.map((p, i) => (
          <li key={p.id} className="flex gap-1">
            <b style={{ color: dayColor(day.number) }}>{i + 1}.</b> <bdi>{p.name}</bdi>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Codes for the phone, and the page for trouble
// ---------------------------------------------------------------------------

function qr(trip: Trip): Block[] {
  const cards = trip.days.flatMap((day) => {
    const plan = dayPlan(trip, day.number);
    const code = plan.stops.length ? qrPath(mapsUrl(plan.stops, mapsMode(trip, plan)).replace(/%2C/g, ',')) : null;
    return code ? [{ day, stops: plan.stops.length, code }] : [];
  });
  const rows = pairs(cards);
  return [
    heading('qr'),
    { key: 'qr-how', chapter: 'qr', group: 'qr', keepNext: true, node: <p className="pb-3 text-ink-700">מכוונים את המצלמה של הטלפון אל הקוד של היום, והמסלול נפתח ב-Google Maps עם התחנות לפי הסדר.</p> },
    ...rows.map((row, i): Block => ({
      key: `qr-${i}`,
      chapter: 'qr',
      group: 'qr',
      node: (
        <div className={`grid grid-cols-2 gap-3 ${i === rows.length - 1 ? 'pb-7' : 'pb-3'}`}>
          {row.map(({ day, stops, code }) => (
            <div key={day.number} className="flex items-center gap-3 rounded-2xl border-2 p-2" style={{ borderColor: soft(dayColor(day.number), 45) }}>
              <svg viewBox={`0 0 ${code.size} ${code.size}`} className="h-[38mm] w-[38mm] shrink-0 bg-white" shapeRendering="crispEdges" role="img" aria-label={`קוד QR ליום ${day.number}`}>
                <path d={code.d} fill="#000" />
              </svg>
              <div className="min-w-0 leading-tight">
                <DayDot day={day.number} size="h-8 w-8 text-[12pt]" />
                <div className="mt-1.5 line-clamp-3 font-bold">{titleOf(trip, day)}</div>
                <div className="mt-1 text-[9pt] text-ink-600">{[whenOf(trip, day.number), stops === 1 ? 'תחנה אחת' : `${stops} תחנות`].filter(Boolean).join(' · ')}</div>
              </div>
            </div>
          ))}
        </div>
      ),
    })),
  ];
}

/** What is known, or a line to write it on. */
function Fill({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div className="flex items-end gap-2 pt-[2.8mm]">
      <span className="shrink-0 font-semibold">{label}</span>
      {value ? <span className="min-w-0 flex-1">{value}</span> : <span className="h-[5mm] flex-1 border-b border-ink-400" />}
    </div>
  );
}

/** Where to go from a base, with a code that opens the way there on the phone. */
function HospitalCard({ base, hospital: h }: { base: string; hospital: Hospital | null | undefined }) {
  const { color } = chapterOf('emergency');
  const code = h && qrPath(`https://www.google.com/maps/dir/?api=1&destination=${h.lat.toFixed(5)},${h.lng.toFixed(5)}`);
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-2xl border p-2.5" style={{ borderColor: soft(color, 35) }}>
      <div className="min-w-0 flex-1 leading-snug">
        <div className="text-[9pt] font-semibold" style={{ color }}>ליד {base}{h && ` · כ-${Math.max(1, Math.round(h.km))} ק״מ בקו אוויר`}</div>
        {h ? (
          <>
            <div dir="auto" className="text-right text-[11pt] leading-tight font-bold">{h.name}</div>
            {h.otherName && <div className="text-[9pt] text-ink-700"><bdi>{h.otherName}</bdi></div>}
            {h.address && <div className="text-[9pt] text-ink-700"><bdi>{h.address}</bdi></div>}
            {h.phone && <div className="text-[9pt] text-ink-700">{ltr(h.phone)}</div>}
            {!h.emergencyRoom && <div className="text-[8.5pt] font-semibold" style={{ color }}>לא ידוע אם יש חדר מיון. כדאי לבדוק.</div>}
          </>
        ) : (
          <div className="mt-[6mm] mb-1 border-b border-ink-400" />
        )}
      </div>
      {code && (
        <svg viewBox={`0 0 ${code.size} ${code.size}`} className="h-[21mm] w-[21mm] shrink-0 bg-white" shapeRendering="crispEdges" role="img" aria-label={`קוד QR לניווט אל ${h.name}`}>
          <path d={code.d} fill="#000" />
        </svg>
      )}
    </div>
  );
}

function Phone({ label, number, note, color }: { label: string; number: string; note?: string; color?: string }) {
  return (
    <div className="shrink-0 leading-tight">
      <div className="text-[8.5pt] text-ink-700">{[label, note].filter(Boolean).join(' · ')}</div>
      <div className={`tabular-nums ${color ? 'text-[12.5pt] font-extrabold' : 'text-[11pt] font-semibold'}`} style={{ color }}>{ltr(number)}</div>
    </div>
  );
}

/** Israel's embassy in that country, as the last line of its card. */
function Embassy({ country: c }: { country: Country }) {
  const { color } = chapterOf('emergency');
  const url = missionUrl(c);
  const { main, urgent, note } = missionPhones(c);
  if (!c.embassy) return <div className="mt-2 px-1 text-[9.5pt] text-ink-700">אין כאן שגרירות ישראלית. פונים לחדר המצב.</div>;
  return (
    <div className="mt-2 flex items-center gap-5 px-1">
      <div className="min-w-0 flex-1 leading-tight">
        <div className="font-bold">שגרירות ישראל, {c.embassy}</div>
        {url && <a href={url} className="text-[9pt] underline" style={{ color }}>לאתר השגרירות</a>}
      </div>
      {main && main !== urgent && <Phone label="בשעות העבודה" number={main} />}
      {urgent && <Phone label={main === urgent ? 'טלפון וחירום' : 'קו חירום'} number={urgent} note={note} color={color} />}
      {!main && !urgent && <span className="flex flex-1 items-end gap-2">טלפון <span className="h-[5mm] flex-1 border-b border-ink-400" /></span>}
    </div>
  );
}

function Numbers({ country: c }: { country: Country }) {
  const { color } = chapterOf('emergency');
  const cell = (label: string, number: string | undefined, strong = false) =>
    number && (
      <div key={label} className="flex-1 rounded-xl px-2 py-1.5 text-center" style={strong ? { background: color, color: '#fff' } : { background: '#fff' }}>
        <div className="text-[18pt] leading-none font-extrabold tabular-nums">{ltr(number)}</div>
        <div className="mt-0.5 text-[9pt] font-semibold">{label}</div>
      </div>
    );
  return (
    <div className="rounded-2xl px-3 pt-2 pb-2.5" style={{ background: soft(color, 9) }}>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <span className="text-[13pt] font-bold">{c.name}</span>
        {c.more && <span className="text-[9.5pt] text-ink-700">{c.more}</span>}
      </div>
      <div className="flex gap-2">
        {cell('כל מקרה חירום', c.all, true)}
        {cell('משטרה', c.police)}
        {cell('אמבולנס', c.ambulance)}
        {cell('כיבוי אש', c.fire)}
      </div>
      {c.name !== 'ישראל' && <Embassy country={c} />}
    </div>
  );
}

/** The order of things, as it is in the countries of this trip. */
function FirstSteps({ countries, insured }: { countries: Country[]; insured: boolean }) {
  const { color } = chapterOf('emergency');
  const lines = [...new Set(countries.map(lifeLine).filter(Boolean))] as string[];
  const call = lines.length === 1 ? ltr(lines[0]) : countries.filter(lifeLine).map((c) => `${c.name} ${ltr(lifeLine(c)!)}`).join(' · ');
  const step = (n: number, title: string, body: ReactNode) => (
    <li className="flex gap-2.5">
      <span className="mt-[0.5mm] grid h-[5.5mm] w-[5.5mm] shrink-0 place-items-center rounded-full text-[9.5pt] font-bold text-white" style={{ background: color }}>{n}</span>
      <div className="min-w-0 leading-snug"><b>{title}</b> {body}</div>
    </li>
  );
  // Countries with nothing special of their own share one line.
  const cares = new Map<string, { care: ReturnType<typeof careIn>; names: string[] }>();
  for (const c of countries) {
    const care = careIn(c);
    const key = `${care.number}|${care.text}`;
    cares.set(key, { care, names: [...(cares.get(key)?.names ?? []), c.name] });
  }
  return (
    <ol className="mt-1.5 flex flex-col gap-1.5">
      {step(1, 'סכנת חיים:', <>מתקשרים {call ? <b style={{ color }}>{call}</b> : 'למספר החירום המקומי'}, אומרים קודם איפה נמצאים, ולא מנתקים ראשונים.</>)}
      {step(
        2,
        'כואב, אבל לא מסוכן:',
        countries.length === 0
          ? 'בית מרקחת או מרפאה. המלון ומוקד הביטוח יודעים להפנות לרופא.'
          : [...cares.values()].map(({ care, names }) => (
              <div key={names[0]}>
                {countries.length > 1 && <span className="font-semibold">{names.join(', ')}: </span>}
                {care.number && <><b style={{ color }}>{ltr(care.number)}</b> · </>}
                {care.text}
              </div>
            )),
      )}
      {insured && step(3, 'לפני שמשלמים:', 'מתקשרים למוקד הביטוח. הוא מאשר את הטיפול ומפנה למקום שהוא עובד איתו.')}
    </ol>
  );
}

function emergency(trip: Trip, pics: Pictures): Block[] {
  const { color } = chapterOf('emergency');
  const countries = tripCountries(trip).slice(0, 4);
  const abroad = countries.filter((c) => c.name !== 'ישראל');
  const away = abroad.length > 0 || !countries.length;
  const policy = trip.insurance;
  const block = (key: string, node: ReactNode, keepNext = false): Block => ({ key: `emergency-${key}`, chapter: 'emergency', group: 'emergency', node, keepNext });
  const part = (key: string, title: string, node: ReactNode, keepNext = false) =>
    block(key, <div className="pb-3"><div className="text-[12pt] font-bold" style={{ color }}>{title}</div>{node}</div>, keepNext);
  return [
    heading('emergency', true),
    ...countries.map((c) => block(c.name, <div className="pb-2"><Numbers country={c} /></div>)),
    ...(countries.length ? [] : [part('unknown', 'מספרי חירום במדינה', <><Fill label="משטרה" /><Fill label="אמבולנס" /><Fill label="כיבוי אש" /></>)]),
    ...(away
      ? [
          ...(countries.length ? [] : [part('embassy', 'שגרירות ישראל', <Fill label="עיר וטלפון" />)]),
          block(
            'room',
            <div className="pb-4">
              <div className="rounded-xl border px-3 py-2" style={{ borderColor: soft(color, 40) }}>
                <b>חדר המצב של משרד החוץ, 24 שעות: {ltr(SITUATION_ROOM)}</b>
                <div className="text-[9.5pt] text-ink-700">כשלא מצליחים להשיג את השגרירות. בווטסאפ: {ltr(SITUATION_WHATSAPP)}</div>
              </div>
            </div>,
          ),
        ]
      : []),
    part('first', 'מה עושים קודם', <FirstSteps countries={countries} insured={away} />),
    ...pairs(basesOf(trip)).map((row, i, all) =>
      block(
        `hospitals-${i}`,
        <div className={i === all.length - 1 ? 'pb-3.5' : 'pb-2'}>
          {i === 0 && <div className="mb-1.5 text-[12pt] font-bold" style={{ color }}>בית חולים קרוב</div>}
          <div className="grid grid-cols-2 gap-2.5">
            {row.map((b) => <HospitalCard key={b.name} base={b.name} hospital={pics.nearby.hospitals[b.name]} />)}
          </div>
        </div>,
      ),
    ),
    ...(away
      ? [
          part(
            'insurance',
            'ביטוח נסיעות',
            <>
              <div className="grid grid-cols-2 gap-x-6">
                <Fill label="חברה" value={policy?.company && <bdi>{policy.company}</bdi>} />
                <Fill label="מספר פוליסה" value={policy?.policy && ltr(policy.policy)} />
              </div>
              <Fill label="מוקד חירום" value={policy?.phone && <b className="text-[13pt]" style={{ color }}>{ltr(policy.phone)}</b>} />
              <div className="pt-0.5 text-[9.5pt] font-semibold text-ink-700">להתקשר לפני אשפוז או טיפול יקר, ולשמור קבלות.</div>
              <Fill label="כיסויים והערות" value={policy?.notes && <bdi>{policy.notes}</bdi>} />
            </>,
          ),
        ]
      : []),
    part('personal', 'פרטים אישיים', <><div className="grid grid-cols-2 gap-x-6"><Fill label="איש קשר בבית" /><Fill label="ביטול כרטיס אשראי" /></div><Fill label="תרופות, אלרגיות וסוג דם" /></>, true),
    ...(countries.length ? [block('check', <p className="pb-2 text-[8.5pt] text-ink-500">מספרי החירום והשגרירויות מדצמבר 2026, ובתי החולים מ-OpenStreetMap. כדאי לאמת לפני הנסיעה.</p>)] : []),
  ];
}

function photos(trip: Trip, pics: Pictures): Block[] {
  const days = trip.days.flatMap((day) => {
    const list = day.stops.map((id) => trip.places[id]).filter((p) => p?.imageUrl && pics.photos[p.imageUrl] !== null);
    return list.length ? [{ day, list }] : [];
  });
  const fromWiki = days.every((d) => d.list.every((p) => /^https?:\/\/[a-z.]*wikimedia\.org\//.test(p.imageUrl!)));
  return [
    heading('photos', true),
    ...days.flatMap(({ day, list }) => {
      const group = `photos-${day.number}`;
      // One or two, or four, are shown large; any other number goes three in a row.
      const columns = list.length === 1 ? 1 : list.length === 2 || list.length === 4 ? 2 : 3;
      const rows = pairs(list, columns);
      return [
        { key: `${group}-head`, chapter: 'photos' as const, group, keepNext: true, node: <DayLine trip={trip} day={day} /> },
        ...rows.map((row, i): Block => ({ key: `${group}-${i}`, chapter: 'photos', group, node: <PhotoRow row={row} columns={columns} pics={pics} color={dayColor(day.number)} last={i === rows.length - 1} /> })),
      ];
    }),
    {
      key: 'photos-credit',
      chapter: 'photos',
      node: <p className="pb-5 text-[8pt] text-ink-500">{fromWiki ? 'התמונות מ-Wikimedia Commons. הצלם והרישיון של כל תמונה רשומים בדף שלה שם.' : 'הזכויות בתמונות שמורות לבעליהן.'}</p>,
    },
  ];
}

function PhotoRow({ row, columns, pics, color, last }: { row: Place[]; columns: number; pics: Pictures; color: string; last: boolean }) {
  const height = columns === 1 ? '70mm' : columns === 2 ? '54mm' : '40mm';
  return (
    <div className={`grid gap-3 ${last ? 'pb-5' : 'pb-2'}`} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {row.map((p) => (
        <figure key={p.id} className="m-0">
          <div className="overflow-hidden rounded-xl bg-sand-100" style={{ height, borderBottom: `1.2mm solid ${color}` }}>
            {pics.photos[p.imageUrl!] && <img src={pics.photos[p.imageUrl!]!.src} alt="" className="h-full w-full object-cover" />}
          </div>
          <figcaption className="mt-1 h-[9mm] overflow-hidden text-[9.5pt] leading-tight font-semibold">{p.name}</figcaption>
        </figure>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hours, ideas, packing
// ---------------------------------------------------------------------------

function hourRows(trip: Trip) {
  return trip.days.flatMap((d) => {
    const plan = dayPlan(trip, d.number);
    const rest = dayRestOf(trip, d.number);
    const facts: { label: string; time: string; check?: boolean }[] = [];
    if (plan.light) facts.push({ label: 'זריחה', time: exactClock(plan.light.rise) }, { label: 'שקיעה', time: exactClock(plan.light.set) });
    if (rest?.eve) facts.push({ label: 'הדלקת נרות', time: exactClock(rest.eve.candle) });
    if (rest?.ends != null) facts.push({ label: `צאת ${rest.resting?.name ?? 'שבת'}`, time: exactClock(rest.ends) });
    for (const p of plan.stops) {
      if (p.entry?.last) facts.push({ label: `${p.name}, כניסה עד`, time: p.entry.last, check: !p.entry.confirmed });
      else if (p.entry?.closes) facts.push({ label: `${p.name}, סגירה`, time: p.entry.closes, check: !p.entry.confirmed });
    }
    return facts.length ? [{ day: d.number, when: whenOf(trip, d.number), base: d.base?.name ?? '', facts }] : [];
  });
}

function hours(trip: Trip): Block[] {
  return [
    heading('hours'),
    ...hourRows(trip).map((r, i, all): Block => ({
      key: `hours-${r.day}`,
      chapter: 'hours',
      group: 'hours',
      node: (
        <div className={`flex gap-3 border-b border-sand-200 py-2 ${i === all.length - 1 ? 'mb-7' : ''}`}>
          <DayDot day={r.day} />
          <div className="w-[34mm] shrink-0 leading-tight">
            <div className="font-bold">{r.when ?? `יום ${r.day}`}</div>
            <div className="text-[9pt] text-ink-500">{r.base}</div>
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap gap-x-5 gap-y-0.5">
            {r.facts.map((f) => (
              <span key={f.label}>
                <span className="text-ink-600">{f.label}</span> <b className="tabular-nums">{ltr(f.time)}</b>
                {f.check && <span className="text-[9pt] text-ink-500"> (לאמת)</span>}
              </span>
            ))}
          </div>
        </div>
      ),
    })),
  ];
}

function ideas(trip: Trip): Block[] {
  return [
    heading('ideas'),
    ...pairs(ideasOf(trip).slice(0, 16)).map((row, i, all): Block => ({
      key: `ideas-${i}`,
      chapter: 'ideas',
      group: 'ideas',
      node: (
        <div className={`grid grid-cols-2 gap-3 ${i === all.length - 1 ? 'pb-7' : 'pb-3'}`}>
          {row.map((p) => (
            <div key={p.id} className="rounded-xl border-s-4 px-3 py-2" style={{ borderColor: CATEGORY[p.category].color, background: CATEGORY[p.category].tint }}>
              <div className="leading-tight font-bold">{p.name}</div>
              <div className="text-[9pt] text-ink-500">{dots([p.area, formatDuration(p.durationMinutes)])}</div>
              <div className="mt-0.5 text-[9.5pt] leading-snug text-ink-700">{p.description}</div>
            </div>
          ))}
        </div>
      ),
    })),
  ];
}

function packing(trip: Trip): Block[] {
  const { color } = chapterOf('packing');
  return [
    heading('packing', true),
    ...pairs(packingList(trip)).map((row, i): Block => ({
      key: `packing-${i}`,
      chapter: 'packing',
      node: (
        <div className="grid grid-cols-2 gap-4 pb-4">
          {row.map((g) => (
            <div key={g.title} className="rounded-2xl px-4 py-3" style={{ background: soft(color, 7) }}>
              <div className="mb-1.5 text-[12pt] font-bold" style={{ color }}>{g.title}</div>
              {g.items.map((item) => (
                <div key={item} className="flex items-start gap-2 py-[1.1mm] leading-snug">
                  <span className="mt-[0.6mm] h-[3.6mm] w-[3.6mm] shrink-0 rounded-[0.8mm] border-[1.4px] bg-white" style={{ borderColor: color }} />
                  {item}
                </div>
              ))}
            </div>
          ))}
        </div>
      ),
    })),
  ];
}

/** The days side by side on one clock: a week (or half a long trip) per page, so the whole trip is seen at once. */
function weekBlocks(trip: Trip): Block[] {
  const days = trip.days;
  // With dates: one page per calendar week, Sunday to Saturday (a trip that starts on Tuesday shows Tuesday to Saturday, and Sunday opens a new page).
  // Without dates there are no weekdays: seven days to a page, in equal parts.
  const dated = days.every((d) => dayDate(trip, d.number));
  let chunks: Day[][];
  if (dated) {
    chunks = [];
    for (const d of days) {
      const weekday = new Date(`${dayDate(trip, d.number)}T00:00:00Z`).getUTCDay();
      if (!chunks.length || weekday === 0) chunks.push([]);
      chunks[chunks.length - 1].push(d);
    }
  } else {
    const pages = Math.max(1, Math.ceil(days.length / 7));
    const size = Math.ceil(days.length / pages);
    chunks = Array.from({ length: pages }, (_, k) => days.slice(k * size, k * size + size));
  }
  return [
    heading('week', true),
    ...chunks.map((chunk, k): Block => ({
      key: `week-${k}`,
      chapter: 'week',
      newPage: k > 0,
      keepNext: k === chunks.length - 1,
      node: <WeekGrid trip={trip} days={chunk} />,
    })),
    { key: 'week-foot', chapter: 'week', node: <p className="pt-2 text-[8pt] text-ink-500">השעות הן הערכה כללית, לא לוח זמנים. מקווקו: אם נספיק. הקו הכתום: שקיעה. לפרטים ולסדר המלא, ראו את הלו״ז.</p> },
  ];
}

function WeekGrid({ trip, days }: { trip: Trip; days: Day[] }) {
  const lines = days.map((d) => ({ day: d, tl: dayTimeline(trip, d.number) }));
  // The clock runs from the first stop to the last one (a day's own window can reach past midnight and would stretch every column).
  const edges = lines.flatMap((x) => (x.tl ? x.tl.items.filter((i) => i.kind === 'stop').flatMap((i) => [i.s, i.e]) : []));
  const from = Math.floor(Math.min(...edges, 12 * 60) / 60) * 60;
  const until = Math.min(Math.ceil(Math.max(...edges, from + 60) / 60) * 60, from + 20 * 60);
  const hours = (until - from) / 60;
  const GRID = 800;
  const per = Math.min(70, GRID / hours);
  const height = hours * per;
  const y = (m: number) => (m - from) * (per / 60);
  const rail = Array.from({ length: hours + 1 }, (_, i) => from / 60 + i);
  return (
    <div className="flex gap-1" dir="rtl">
      <div className="relative w-[7mm] shrink-0" style={{ marginTop: '12mm', height }} aria-hidden>
        {rail.map((h) => (
          <span key={h} className="absolute -translate-y-1/2 text-[6.5pt] text-ink-400 tabular-nums" style={{ top: (h * 60 - from) * (per / 60) }}>{String(h % 24).padStart(2, '0')}</span>
        ))}
      </div>
      {lines.map(({ day, tl }) => {
        const color = dayColor(day.number);
        return (
          <div key={day.number} className="min-w-0" style={{ flex: '0 0 calc((100% - 7mm - 28px) / 7)' }}>
            <div className="mb-1 flex h-[11mm] flex-col items-center justify-center overflow-hidden rounded-lg px-0.5 text-center leading-tight text-white" style={{ background: color }}>
              <span className="text-[9pt] font-extrabold">{day.number}</span>
              <span className="text-[6.5pt] opacity-95">{whenOf(trip, day.number) ?? ''}</span>
            </div>
            <div className="relative overflow-hidden rounded-md border" style={{ height, borderColor: soft(color, 30), backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${per - 1}px, ${soft(color, 16)} ${per - 1}px, ${soft(color, 16)} ${per}px)` }}>
              {!tl && <span className="block pt-3 text-center text-[7pt] text-ink-400">יום פתוח</span>}
              {tl?.sunset != null && (
                <div className="absolute inset-x-0 z-[1] border-t border-dashed border-amber-500" style={{ top: y(tl.sunset) }} />
              )}
              {tl?.items.map((it, i) => {
                if (it.kind !== 'stop') return null;
                const st: TimelineStop = it;
                const spare = st.place.priority === 'spare';
                const bad = st.problem?.level === 'closed';
                return (
                  <div
                    key={i}
                    className="absolute inset-x-[1px] overflow-hidden rounded-[3px] px-[2px] py-[1px] leading-[1.15]"
                    style={{
                      top: y(st.s),
                      height: Math.max(y(st.e) - y(st.s) - 1, 10),
                      background: spare ? '#fff' : soft(color, 16),
                      border: spare ? `1px dashed ${color}` : bad ? '1px solid #d9342b' : `1px solid ${soft(color, 45)}`,
                    }}
                  >
                    <span className="block text-[6.8pt] font-bold">{st.place.name}</span>
                    <span className="block text-[5.8pt] text-ink-500 tabular-nums" dir="ltr">{clock(st.s)}–{clock(st.e)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
