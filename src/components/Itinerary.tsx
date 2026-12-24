import { ArrowDown, ArrowUp, BedDouble, CalendarDays, Car, ChevronDown, ChevronLeft, ChevronRight, LayoutList, Clock, ExternalLink, Flag, Flame, Footprints, GripVertical, Home, LifeBuoy, MapPin, Moon, MoonStar, Plane, PlaneLanding, PlaneTakeoff, Plus, Route, Star, StickyNote, Sunset, TrainFront, TriangleAlert, Utensils, X } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { tripEnds, type TripEnd } from '../../shared/ends';
import { dayHeadline } from '../../shared/export';
import { byRoad, fmt } from '../../shared/flights';
import { dots, ltr, stayLinks } from '../../shared/lodging';
import { backupsOf, clock, dayPlan, exactClock, hoursText, lodgingSlots, type DayLeg, type LodgingSlot } from '../../shared/plan';
import { dayDate } from '../../shared/shabbat';
import type { Day, Place, Stay } from '../../shared/types';
import { STAY_COLOR, STAY_STYLE, STAY_TINT, dayColor, formatDuration, formatNights, mapsMode, mapsUrl, stayByNight } from '../lib/meta';
import { searchBox } from '../lib/outline';
import { DRAG_TYPE } from '../lib/places';
import { usePhone } from '../lib/phone';
import { WeatherChip } from './Weather';
import { flashWhenReady } from '../lib/flash';
import { useApp } from '../store';
import { chapterFill, chapterHighlights, chapterOfDays, chaptersOf, type Chapter } from '../../shared/chapters';
import { chapterColor } from '../lib/meta';
import { carDaysOf } from '../../shared/frame';
import { EndRow } from './EndBadge';
import { FoodMarks } from './FoodMarks';
import { PlaceImage } from './PlaceImage';
import { DayTimeline, DayViewSwitch } from './DayTimeline';
import { Backups } from './Backups';
import { PriorityTag } from './PriorityTag';
import { EventTag } from './EventTag';
import { StayRow, nightRuns } from './StayRow';

const weekday = new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: 'UTC' });

/** The days, one compact row each. One day at a time is open: the same day that is in focus on the map. */
export function Itinerary() {
  const trip = useApp((s) => s.trip);
  const dispatch = useApp((s) => s.dispatch);
  const stopsCount = trip.days.reduce((n, d) => n + d.stops.length, 0);
  const nights = stayByNight(trip.stays);
  const slots = lodgingSlots(trip);
  const runs = nightRuns(trip);
  const ends = tripEnds(trip);
  // A long trip is worked on one chapter at a time: the list holds the open chapter, the strip above it holds them all.
  const chapters = chaptersOf(trip);
  const shownDays = useApp((s) => s.shownDays);
  const openChapter = chapters && shownDays ? chapterOfDays(trip, shownDays) : null;
  const daysWidth = useApp((s) => s.sizes.days);
  const phone = usePhone();
  const listed = openChapter ? trip.days.filter((d) => openChapter.days.includes(d.number)) : trip.days;
  const pickChapter = (c: Chapter | null) => {
    const { showDays, showAllDays } = useApp.getState();
    if (!c) return showAllDays();
    showDays(c.days);
    const points = c.legs.flatMap((l) => (l.base?.lat != null && l.base.lng != null ? [{ lat: l.base.lat, lng: l.base.lng }] : []));
    if (points.length) dispatch({ type: 'focus_map', points });
  };
  // "14.6–19.6": the dates of a run of days, once the trip has dates.
  const dates = (c: Chapter) => {
    if (!trip.startDate) return null;
    const at = (n: number) => { const d = new Date(`${trip.startDate}T12:00:00`); d.setDate(d.getDate() + n - 1); return `${d.getDate()}.${d.getMonth() + 1}`; };
    return ltr(`${at(c.days[0])}–${at(c.days[c.days.length - 1])}`);
  };
  const stopsIn = (c: Chapter) => trip.days.filter((d) => c.days.includes(d.number)).reduce((n, d) => n + d.stops.length, 0);
  const show = (e: TripEnd) => (e.lat != null && e.lng != null ? () => dispatch({ type: 'focus_map', points: [{ lat: e.lat!, lng: e.lng! }] }) : undefined);

  return (
    <aside style={daysWidth && !phone ? { width: daysWidth } : undefined} className={`@container/days flex max-h-full flex-col overflow-hidden ${phone ? 'w-full' : 'w-[clamp(300px,22vw,370px)] shrink-0 self-start'} rounded-3xl bg-white shadow-card`}>
      <header className="flex items-center gap-2 border-b border-sand-200 px-5 py-4">
        <CalendarDays className="h-[18px] w-[18px] text-brand-600" />
        <h2 className="text-[15px] font-bold">המסלול שלי</h2>
        <div className="flex-1" />
        {trip.daysCount > 0 && (
          <span className="text-[13px] font-medium text-ink-500">
            {trip.daysCount} ימים · {stopsCount} תחנות
          </span>
        )}
      </header>

      <div className="scroll-soft min-h-0 flex-1 space-y-2 overflow-y-auto py-3 ps-3 pe-1 [scrollbar-gutter:stable]">
        {trip.days.length === 0 ? (
          <div className="grid h-full place-items-center px-6 text-center">
            <div>
              <div className="mx-auto flex w-fit items-center gap-1.5">
                {[1, 2, 3].map((d) => (
                  <span
                    key={d}
                    className="grid h-9 w-9 place-items-center rounded-full text-sm font-bold text-white opacity-80"
                    style={{ background: dayColor(d) }}
                  >
                    {d}
                  </span>
                ))}
              </div>
              <div className="mt-4 text-base font-bold">כאן ייבנה המסלול</div>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
                יום אחרי יום, תחנה אחרי תחנה. כל מקום שתוסיפו מההצעות ייכנס לכאן ויתחבר על המפה.
              </p>
            </div>
          </div>
        ) : (
          chapters && !openChapter ? (
          // A long trip opens on its chapters: each is a trip of its own to step into, not a line in one long list.
          <>
            {ends.start && <EndRow end={ends.start} onClick={show(ends.start)} />}
            {chapters.map((c) => {
              const fill = chapterFill(trip, c);
              const color = chapterColor(c.index);
              const names = c.legs.map((l) => l.base?.name).filter((n): n is string => !!n).filter((n, i, all) => n !== all[i - 1]);
              const sights = chapterHighlights(trip, c, 3);
              const when = dates(c);
              return (
                <button
                  key={c.id}
                  onClick={() => pickChapter(c)}
                  aria-label={`פרק ${c.index + 1}: ${c.name}`}
                  className="group block w-full overflow-hidden rounded-2xl bg-white text-start ring-1 ring-sand-200 transition hover:shadow-card hover:ring-ink-300"
                >
                  <span className="flex items-center gap-2 px-3.5 py-2 text-white" style={{ background: color }}>
                    <span className="text-[11.5px] font-semibold opacity-90">פרק {c.index + 1} מתוך {chapters.length}</span>
                    <span className="flex-1" />
                    <span className="text-[11.5px] font-semibold">ימים {ltr(`${c.days[0]}–${c.days[c.days.length - 1]}`)}{when && <> · {when}</>}</span>
                  </span>
                  <span className="block px-3.5 pt-2.5 pb-3">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 text-[15.5px] leading-snug font-bold text-ink-900">{c.name}</span>
                      <ChevronLeft className="h-4 w-4 shrink-0 text-ink-300 transition group-hover:text-ink-700" />
                    </span>
                    <span className="mt-1 block text-[12.5px] leading-relaxed text-ink-500">{names.join(' ← ')}</span>
                    {sights.length > 0 && <span className="mt-1.5 block truncate text-[12.5px] text-ink-700">{sights.join(' · ')}</span>}
                    <span className="mt-2.5 flex items-center gap-2 text-[11.5px] text-ink-400">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sand-200">
                        <span className="block h-full rounded-full" style={{ width: `${fill.total ? (fill.filled / fill.total) * 100 : 0}%`, background: color }} />
                      </span>
                      <span className="shrink-0">{c.days.length} ימים · {stopsIn(c)} תחנות{fill.filled < fill.total ? ` · ${fill.total - fill.filled} ימים ריקים` : ''}</span>
                    </span>
                  </span>
                </button>
              );
            })}
            {ends.end && <EndRow end={ends.end} onClick={show(ends.end)} />}
          </>
          ) : (
          <>
            {openChapter && chapters && (
              <div className="sticky top-0 z-10 -mt-1 flex items-center gap-1.5 rounded-2xl px-3 py-2 text-white shadow-card" style={{ background: chapterColor(openChapter.index) }}>
                <button onClick={() => pickChapter(null)} title="כל הטיול" aria-label="חזרה לכל הפרקים" className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-white/20 px-2.5 text-[12px] font-bold transition hover:bg-white/35">
                  <LayoutList className="h-3.5 w-3.5" /> כל הטיול
                </button>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold opacity-90">פרק {openChapter.index + 1} מתוך {chapters.length} · ימים {ltr(`${openChapter.days[0]}–${openChapter.days[openChapter.days.length - 1]}`)}</span>
                  <span className="block truncate text-[14px] leading-tight font-bold">{openChapter.name}</span>
                </span>
                <button disabled={openChapter.index === 0} onClick={() => pickChapter(chapters[openChapter.index - 1])} title="הפרק הקודם" aria-label="הפרק הקודם" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/20 transition hover:bg-white/35 disabled:opacity-30">
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button disabled={openChapter.index === chapters.length - 1} onClick={() => pickChapter(chapters[openChapter.index + 1])} title="הפרק הבא" aria-label="הפרק הבא" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/20 transition hover:bg-white/35 disabled:opacity-30">
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </div>
            )}
            {ends.start && (!openChapter || openChapter.days.includes(1)) && <EndRow end={ends.start} onClick={show(ends.start)} />}
            {listed.map((day) => (
              <Fragment key={day.number}>
                {runs.has(day.number) && <StayRow run={runs.get(day.number)!} />}
                <DayCard
                  day={day}
                  stay={nights.get(day.number) ?? null}
                  alsoSearching={Object.values(trip.stays).filter((s) => s.status === 'in_trip' && !s.booked && s.nights.includes(day.number) && s !== nights.get(day.number)).map((s) => s.name)}
                  slot={slots.find((s) => s.nights.includes(day.number)) ?? null}
                />
              </Fragment>
            ))}
            {trip.daysCount < 30 && !openChapter && (
              <button
                onClick={() => dispatch({ type: 'set_trip', daysCount: trip.daysCount + 1 })}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-sand-300 py-2.5 text-[13px] font-medium text-ink-500 transition hover:border-ink-400 hover:text-ink-700"
              >
                <Plus className="h-4 w-4" /> הוסף יום
              </button>
            )}
            {ends.end && (!openChapter || openChapter.days.includes(trip.daysCount)) && <EndRow end={ends.end} onClick={show(ends.end)} />}
          </>
          )
        )}
      </div>
    </aside>
  );
}

/** "לפראג", but "ל-Hotel Josef": a Hebrew letter joined to a Latin name needs a hyphen. */
const joined = (letter: string, name: string) => (/^[A-Za-z0-9]/.test(name) ? `${letter}-${name}` : letter + name);

/** The rail of a day's timeline: a cell that holds a node, with the day's line running behind it. */
function Rail({ children }: { children?: React.ReactNode }) {
  return <span className="relative z-[1] flex w-6 shrink-0 justify-center">{children}</span>;
}

/** "12 ק״מ · 20 דק׳ נסיעה": how one gets from a stop to the next. */
function LegLine({ leg }: { leg: DayLeg }) {
  const Icon = leg.mode === 'walk' ? Footprints : leg.mode === 'drive' ? Car : leg.mode === 'fly' ? Plane : TrainFront;
  const how = leg.mode === 'walk' ? 'הליכה' : leg.mode === 'drive' ? 'נסיעה' : leg.mode === 'fly' ? 'טיסה, כולל שדות התעופה' : 'בתחבורה ציבורית';
  return (
    <div
      className="flex items-center gap-2 py-1.5 text-[12px] leading-none text-ink-500"
      title={leg.road ? 'לפי מסלול כביש אמיתי' : leg.mode === 'walk' ? 'הערכה לפי המרחק' : leg.mode === 'fly' ? 'הערכה לפי המרחק, עם כשלוש שעות לשדות התעופה' : 'הערכה גסה, עד שמסלול הכביש ייטען'}
    >
      <Rail />
      <Icon className="h-3.5 w-3.5 shrink-0 text-ink-400" />
      <span>
        <b className="font-semibold text-ink-700">{hoursText(leg.minutes)}</b> {how}
        {leg.mode !== 'walk' && <span className="text-ink-400"> · {leg.km} ק״מ</span>}
        {!leg.road && leg.mode !== 'walk' && <span className="text-ink-400"> · הערכה</span>}
      </span>
    </div>
  );
}

/** Where the day sets out from, or where it ends: a small node on the rail. */
function EndPoint({ label, color, icon: Icon }: { label: string; color: string; icon: typeof Home }) {
  return (
    <div className="flex items-center gap-2 py-0.5 text-[12px] font-medium text-ink-500">
      <Rail>
        <span className="grid h-5 w-5 place-items-center rounded-full bg-white ring-2" style={{ color, '--tw-ring-color': color } as React.CSSProperties}>
          <Icon className="h-3 w-3" strokeWidth={2.4} />
        </span>
      </Rail>
      <span className="truncate">{label}</span>
    </div>
  );
}

/** On a trip that mixes the two: does this day have the car? A tap changes it. */
function DayRide({ day }: { day: number }) {
  const days = useApp((s) => carDaysOf(s.trip)?.join() ?? null);
  const list = days ? days.split(',').map(Number) : [];
  const on = list.includes(day);
  const Icon = on || !days ? Car : TrainFront;
  return (
    <button
      onClick={() => useApp.getState().dispatch({ type: 'set_trip', preferences: { carDays: on ? list.filter((d) => d !== day) : [...list, day] } })}
      aria-pressed={on}
      title={on ? 'ביום הזה יש רכב. לחיצה מסמנת שאין' : days ? 'ביום הזה אין רכב. לחיצה מסמנת שיש' : 'לסמן שביום הזה יש רכב. ימים שלא מסומנים נחשבים בתחבורה ציבורית'}
      className={`flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ring-1 transition ${on ? 'bg-brand-50 text-brand-700 ring-brand-300' : 'bg-white text-ink-600 ring-sand-300 hover:ring-ink-300'}`}
    >
      <Icon className="h-3 w-3" /> {on ? 'עם רכב' : days ? 'בלי רכב' : 'יש רכב ביום הזה?'}
    </button>
  );
}

function DayCard({ day, stay, slot, alsoSearching }: { day: Day; stay: Stay | null; slot: LodgingSlot | null; alsoSearching: string[] }) {
  const goToStage = useApp((s) => s.goToStage);
  const trip = useApp((s) => s.trip);
  const dispatch = useApp((s) => s.dispatch);
  // Travel times are redrawn when their road routes arrive.
  useApp((s) => s.roadsTick);
  const inFocus = useApp((s) => s.shownDays?.length === 1 && s.shownDays[0] === day.number);
  const open = inFocus || trip.daysCount === 1;
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    // The day may have been opened from the map: bring it into view once the others have folded.
    if (!inFocus) return;
    const t = setTimeout(() => {
      const el = card.current;
      const room = el?.parentElement?.clientHeight ?? 0;
      // A day longer than the list is read from its top.
      el?.scrollIntoView({ block: el.offsetHeight > room - 24 ? 'start' : 'nearest', behavior: 'smooth' });
    }, 60);
    return () => clearTimeout(t);
  }, [inFocus]);
  // Each row appears from the stage that deals with it: before that it would only be noise.
  const planning = trip.stage === 'attractions' || trip.stage === 'summary';
  const lodging = trip.stage === 'lodging' || planning;
  const color = dayColor(day.number);
  const plan = dayPlan(trip, day.number);
  const stops = plan.stops;
  const dayView = useApp((s) => s.dayView);
  const timelineOn = dayView === 'timeline' && planning && Boolean(plan.schedule);
  const total =plan.visitMinutes + plan.travelMinutes;
  // Where a dragged place would land: before this index, or at the end.
  const [dropAt, setDropAt] = useState<number | null>(null);
  const isPlace = (e: React.DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE);
  // Over a row, the upper half means "before it" and the lower half "after it".
  const landing = (e: React.DragEvent, row: number | null) => {
    if (row === null) return stops.length;
    const box = e.currentTarget.getBoundingClientRect();
    return e.clientY > box.top + box.height / 2 ? row + 1 : row;
  };
  const over = (row: number | null) => (e: React.DragEvent) => {
    if (!isPlace(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    setDropAt(landing(e, row));
  };
  const drop = (row: number | null) => (e: React.DragEvent) => {
    const id = e.dataTransfer.getData(DRAG_TYPE);
    const index = landing(e, row);
    setDropAt(null);
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    // Moving down inside the same day: the place leaves its row first, so the target shifts by one.
    const from = day.stops.indexOf(id);
    if (from === index || (from !== -1 && from + 1 === index)) return;
    dispatch({ type: 'assign', placeId: id, day: day.number, position: (from !== -1 && from < index ? index - 1 : index) + 1 });
  };
  const line = (index: number) => dropAt === index && <div className="my-0.5 h-1 rounded-full" style={{ background: color }} />;
  const moving = Boolean(plan.start && plan.end && plan.end.name !== plan.start.name);
  const endLabel = plan.end ? (plan.end.kind === 'departure' ? (byRoad(trip) ? `חזרה ${joined('ל', plan.end.name)}` : `${plan.end.name}`) : moving ? `ממשיכים ${joined('ל', plan.end.name)}` : `חזרה ${joined('ל', plan.end.name)}`) : '';
  const road = byRoad(trip);
  const startIcon = plan.start?.kind === 'arrival' ? (road ? Car : PlaneLanding) : plan.start?.kind === 'stay' ? BedDouble : Home;
  const endIcon = plan.end?.kind === 'departure' ? (road ? Car : PlaneTakeoff) : plan.end?.kind === 'stay' ? BedDouble : Home;

  // Days that share a base would all carry its name: what is in the day says more.
  const shared = trip.days.filter((d) => d.base?.name && d.base.name === day.base?.name).length > 1;
  const title = day.title || (shared && dots(dayHeadline(stops).names.slice(0, 2))) || day.base?.name || `יום ${day.number}`;
  const date = dayDate(trip, day.number);
  const when = date ? `${weekday.format(new Date(`${date}T00:00:00Z`))}${trip.startDate ? ` ${ltr(fmt(date))}` : ''}` : title === `יום ${day.number}` ? null : `יום ${day.number}`;
  const alerts = planning ? plan.notes.filter((n) => !plan.facts.includes(n)).length + (plan.reorder ? 1 : 0) : 0;
  const severalBases = new Set(trip.days.map((d) => d.base?.name).filter(Boolean)).size > 1;

  if (!open) {
    // Where the night is spent is said by the purple line above the days that share it.
    const facts = [
      when,
      stops.length ? (stops.length === 1 ? 'תחנה אחת' : `${stops.length} תחנות`) : planning ? 'עדיין ריק' : null,
      severalBases && title !== day.base?.name ? day.base?.name : null,
    ].filter(Boolean);
    const photos = planning ? stops.filter((p) => p.imageUrl).slice(0, 3) : [];
    return (
      <section ref={card} onDragOver={over(null)} onDragLeave={() => setDropAt(null)} onDrop={drop(null)}>
        <button
          onClick={() => useApp.getState().soloDay(day.number)}
          aria-expanded={false}
          title="לחיצה פותחת את היום, ומדגישה אותו במפה"
          className={`group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-start transition ${dropAt !== null ? 'bg-white shadow-card ring-2' : 'bg-sand-50 ring-1 ring-sand-200 hover:bg-white hover:shadow-card'}`}
          style={dropAt !== null ? ({ '--tw-ring-color': color } as React.CSSProperties) : undefined}
        >
          {/* The number answers with a small bounce when a place joins the day. */}
          <span key={stops.length} className="animate-pop grid h-8 w-8 shrink-0 place-items-center rounded-full text-[14px] font-bold text-white" style={{ background: color }}>
            {day.number}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] leading-snug font-bold text-ink-900">{title}</span>
            <span className="block truncate text-[12px] leading-snug text-ink-500">{dropAt !== null ? 'שחררו כאן' : dots(facts)}</span>
          </span>
          {plan.rest && <Flame className="h-4 w-4 shrink-0 text-amber-500" aria-label={plan.rest.resting ? 'שבת או חג' : 'ערב שבת או חג'} />}
          <WeatherChip day={day.number} size="sm" inside />
          {alerts > 0 && (
            // The mark leads to what it speaks of: the day opens on its note, framed for a moment.
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                useApp.getState().showDays([day.number]);
                flashWhenReady(`[data-alert="${day.number}"]`);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                e.stopPropagation();
                useApp.getState().showDays([day.number]);
                flashWhenReady(`[data-alert="${day.number}"]`);
              }}
              className="-my-1 flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-1 text-[12px] font-semibold text-amber-700 transition hover:bg-amber-100"
              title={`${alerts === 1 ? 'הערה אחת על היום' : `${alerts} הערות על היום`}. לחיצה מקפיצה אליה`}
              aria-label={`${alerts === 1 ? 'הערה אחת על היום' : `${alerts} הערות על היום`}. לחיצה מקפיצה אליה`}
            >
              <TriangleAlert className="h-3.5 w-3.5 text-amber-500" /> {alerts}
            </span>
          )}
          {photos.length > 0 && (
            <span className="flex shrink-0 -space-x-2 space-x-reverse @max-[340px]/days:hidden" aria-hidden>
              {photos.map((p) => (
                <PlaceImage key={p.id} place={p} className="h-7 w-7 rounded-full ring-2 ring-sand-50" />
              ))}
            </span>
          )}
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-300 transition group-hover:text-ink-700" />
        </button>
      </section>
    );
  }

  return (
    <section
      ref={card}
      className="animate-rise scroll-my-3 rounded-2xl bg-sand-50 ring-2 transition"
      style={{ '--tw-ring-color': dropAt !== null ? color : `color-mix(in srgb, ${color} 45%, transparent)` } as React.CSSProperties}
      onDragOver={over(null)}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropAt(null)}
      onDrop={drop(null)}
    >
      <header
        className={`flex items-start gap-2.5 px-3 pt-3 pb-2.5 ${inFocus ? 'cursor-pointer' : ''}`}
        onClick={(e) => inFocus && !(e.target as HTMLElement).closest('button, a') && useApp.getState().soloDay(day.number)}
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px] font-bold text-white" style={{ background: color }}>
          {day.number}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="truncate text-[15px] leading-tight font-bold text-ink-900">{title}</span>
            <span className="shrink-0 text-[12px] font-medium text-ink-400">{when}</span>
          </div>
          {day.base && title !== day.base.name && severalBases && (
            <button
              onClick={() => goToStage('skeleton')}
              title="האזור של היום. לחצו כדי לשנות בשלד"
              className="mt-0.5 flex items-center gap-0.5 text-[12px] font-semibold hover:underline"
              style={{ color }}
            >
              <MapPin className="h-3 w-3" /> {day.base.name}
            </button>
          )}
          {/* The day in numbers. It wraps instead of being cut off. */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-ink-500">
            {plan.rest && (
              <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 ring-1 ring-amber-200/70" title="לפי השעון של המקום. בלי נסיעות מכניסת השבת עד צאתה.">
                <Flame className="h-3 w-3 text-amber-500" />
                {plan.rest.resting
                  ? `${plan.rest.resting.yomTov ? 'חג' : 'שבת'}${plan.rest.ends !== null ? ` · יוצאת ${exactClock(plan.rest.ends)}` : ''}`
                  : `כניסת ${plan.rest.eve?.name ?? 'שבת'} ${exactClock(plan.rest.eve!.candle)}`}
              </span>
            )}
            <WeatherChip day={day.number} />
            {trip.preferences.transport === 'mixed' && trip.daysCount > 1 && <DayRide day={day.number} />}
            {stops.length === 0 ? (
              <span>עדיין ריק</span>
            ) : (
              <>
                <span className="flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-ink-400" /> {stops.length === 1 ? 'תחנה אחת' : `${stops.length} תחנות`}
                </span>
                {total > 0 && (
                  <span
                    className="flex items-center gap-1"
                    title={`ביקורים: ${hoursText(plan.visitMinutes || 0)} · בדרכים: ${hoursText(plan.travelMinutes)}${plan.direction ? ` · ${plan.direction.text}, עד ${hoursText(plan.direction.minutes)} מהלינה` : ''}. השעות הן הערכה כללית, לא לוח זמנים.`}
                  >
                    <Clock className="h-3 w-3 text-ink-400" />
                    {planning && plan.schedule ? `${clock(plan.schedule.from)}–${clock(plan.schedule.until)} בערך` : `כ-${hoursText(total)}`}
                  </span>
                )}
                {planning && plan.light && (
                  <span className="flex items-center gap-1" title={`זריחה ${exactClock(plan.light.rise)}, שקיעה ${exactClock(plan.light.set)}, לפי השעון של המקום${plan.light.exact ? '' : '. מחושב לאמצע החודש'}`}>
                    <Sunset className="h-3 w-3 text-ink-400" /> שקיעה {exactClock(plan.light.set)}
                  </span>
                )}
                {plan.travelMinutes >= 20 && (
                  <span className="flex items-center gap-1">
                    <Car className="h-3 w-3 text-ink-400" /> {hoursText(plan.travelMinutes)} בדרכים
                  </span>
                )}
              </>
            )}
          </div>
        </div>
        {stops.length > 0 && (
          <a
            href={mapsUrl(stops, mapsMode(trip, plan))}
            target="_blank"
            rel="noreferrer"
            title="פתח את היום ב-Google Maps"
            aria-label="פתח את היום ב-Google Maps"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-400 transition hover:bg-white hover:text-ink-900"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        {inFocus && (
          <button
            onClick={() => useApp.getState().soloDay(day.number)}
            title="סגירת היום וחזרה לכל הימים"
            aria-label="סגירת היום"
            aria-expanded
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-400 transition hover:bg-white hover:text-ink-900"
          >
            <ChevronDown className="h-4 w-4 rotate-180" />
          </button>
        )}
      </header>

      <div className="px-2.5 pb-2.5 empty:pb-1">
        {planning && day.number === 1 && !road && <FlightTime kind="landing" value={trip.landingTime} />}
        {planning && stops.length > 0 && !plan.rest?.resting && (day.number !== 1 || !trip.landingTime) && <DayStart day={day.number} value={day.startTime ?? null} />}
        {planning && stops.length > 0 && plan.schedule && <DayViewSwitch className="mb-2" />}
        {stops.length === 0 ? (
          planning && (
            <div
              className={`rounded-xl border border-dashed px-3 py-4 text-center text-[13px] leading-snug transition ${dropAt !== null ? 'bg-white text-ink-700' : 'border-sand-300 text-ink-500'}`}
              style={dropAt !== null ? { borderColor: color } : undefined}
            >
              {dropAt !== null ? 'שחררו כאן' : 'גררו לכאן מקום, או לחצו "הוסף לטיול" בכרטיס'}
            </div>
          )
        ) : timelineOn ? (
          <DayTimeline
            trip={trip}
            day={day.number}
            color={color}
            onOpen={(p) => {
              useApp.getState().setSelected(p.id);
              dispatch({ type: 'focus_map', points: [{ lat: p.lat, lng: p.lng }] });
            }}
          />
        ) : (
          <div className="relative">
            {/* The line of the day: everything on it is read from top to bottom. */}
            <span className="absolute top-2.5 bottom-2.5 start-[11px] w-0.5 rounded-full opacity-30" style={{ background: color }} />
            {plan.out && plan.out.minutes >= 5 && (
              <>
                <EndPoint label={`יוצאים ${joined('מ', plan.start!.name)}`} color={color} icon={startIcon} />
                <LegLine leg={plan.out} />
              </>
            )}
            {stops.map((p, i) => (
              <div key={p.id} onDragOver={over(i)} onDrop={drop(i)}>
                {line(i)}
                {i > 0 && <LegLine leg={plan.between[i - 1]} />}
                {planning &&
                  plan.schedule?.free
                    .filter((f) => f.before === i)
                    .map((f) => (
                      <div key={f.until} className="flex items-center gap-2 pt-1.5 text-[12px] leading-none text-ink-500" title={f.until === 'sunset' ? 'התחנה הבאה היא לשקיעה, והיום מגיע אליה מוקדם יותר.' : 'התחנה הבאה שייכת לערב, והיום מגיע אליה מוקדם יותר.'}>
                        <Rail />
                        {f.until === 'sunset' ? <Sunset className="h-3.5 w-3.5 shrink-0 text-ink-400" /> : <MoonStar className="h-3.5 w-3.5 shrink-0 text-ink-400" />}
                        <span>
                          <b className="font-semibold text-ink-700">{f.until === 'sunset' ? 'זמן חופשי עד השקיעה' : 'זמן חופשי עד הערב'}</b> · כ-{hoursText(f.minutes)}
                        </span>
                      </div>
                    ))}
                <StopRow place={p} day={day.number} index={i} count={stops.length} color={color} at={planning ? plan.schedule?.at[i] : undefined} detour={plan.detours[p.id]} />
                {planning && plan.schedule?.lunchAfter === i && (
                  <div className="flex items-center gap-2 pt-1.5 text-[12px] leading-none text-ink-500" title="זמן לאכול: מסעדה בסביבה או סנדוויץ׳ שהבאתם. זה רק מקום שמור ביום, לא תחנה.">
                    <Rail />
                    <Utensils className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                    <span>
                      <b className="font-semibold text-ink-700">הפסקת צהריים</b> · כ-45 דק׳
                    </span>
                  </div>
                )}
              </div>
            ))}
            {line(stops.length)}
            {plan.back && plan.back.minutes >= 5 && (
              <>
                <LegLine leg={plan.back} />
                <EndPoint label={endLabel} color={color} icon={endIcon} />
              </>
            )}
          </div>
        )}
        {planning && day.number === trip.daysCount && trip.daysCount > 1 && !road && <FlightTime kind="takeoff" value={trip.takeoffTime} />}
        {planning && plan.reorder && (
          <div data-alert={day.number} className="mt-2 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[12px] leading-snug text-amber-900 ring-1 ring-amber-200/70">
            <Route className="mt-px h-3.5 w-3.5 shrink-0 text-amber-500" />
            <div className="min-w-0 flex-1">
              {plan.reorder.why === 'light'
                ? 'הזריחה או השקיעה לא במקום הנכון ביום. בסדר אחר הן נופלות בזמן.'
                : plan.reorder.why === 'evening'
                ? 'תחנת ערב עומדת באמצע היום. עדיף שהיא תהיה בסופו.'
                : plan.reorder.why === 'meal'
                ? 'הארוחה יוצאת בשעה לא מתאימה. בסדר אחר היא נופלת על הצהריים או הערב.'
                : `התחנות הולכות הלוך וחזור. בסדר אחר הדרך קצרה בכ-${plan.reorder.savesKm >= 10 ? Math.round(plan.reorder.savesKm) : plan.reorder.savesKm} ק״מ.`}
              <button
                onClick={() => dispatch({ type: 'order_day', day: day.number, placeIds: plan.reorder!.ids })}
                className="mt-1.5 block rounded-full bg-white px-3 py-1 text-[12px] font-semibold text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100"
              >
                סדרו לי את היום
              </button>
            </div>
          </div>
        )}
        {planning && <Backups places={backupsOf(trip, day.number)} day={day.number} />}
        {planning && plan.setOut && (
          <button
            onClick={() => dispatch({ type: 'set_day_start', day: day.number, time: plan.setOut!.time })}
            className="mt-2 flex w-full items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-start text-[12px] leading-snug text-brand-800 ring-1 ring-brand-200 transition hover:bg-brand-100"
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>
              <b className="font-semibold">קבעו יציאה ב-{plan.setOut.time}</b>, {plan.setOut.why}
            </span>
          </button>
        )}
        {planning &&
          plan.notes.map((note) => (
            <div
              key={note}
              data-alert={plan.facts.includes(note) ? undefined : day.number}
              className={`mt-2 flex items-start gap-2 rounded-xl px-3 py-2 text-[12px] leading-snug ring-1 ${plan.facts.includes(note) ? 'bg-white text-ink-700 ring-sand-200' : 'bg-amber-50 text-amber-900 ring-amber-200/70'}`}
            >
              {plan.facts.includes(note) ? <Flame className="mt-px h-3.5 w-3.5 shrink-0 text-amber-500" /> : <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0 text-amber-500" />}
              {note}
            </div>
          ))}
        {stay ? <NightRow stay={stay} also={stay.booked ? [] : alsoSearching} /> : lodging && slot && slot.status !== 'skipped' && slot.status !== 'no_base' && <OpenNight slot={slot} />}
      </div>
    </section>
  );
}

/** When the day sets out. Nine in the morning unless another hour is chosen; the hours of the stops follow it. */
function DayStart({ day, value }: { day: number; value: string | null }) {
  return (
    <label className="mb-2 flex items-center gap-2 text-[12px] text-ink-500" title="שעת היציאה של היום הזה. כל השעות של התחנות נספרות ממנה.">
      <Rail>
        <Clock className="h-3.5 w-3.5 text-ink-400" />
      </Rail>
      <span>יוצאים בשעה</span>
      <input
        type="time"
        value={value ?? '09:00'}
        onChange={(e) => useApp.getState().dispatch({ type: 'set_day_start', day, time: e.target.value === '09:00' ? null : e.target.value || null })}
        aria-label={`שעת היציאה ביום ${day}`}
        className="h-7 rounded-lg bg-white px-1.5 text-[12px] font-semibold text-ink-900 ring-1 ring-sand-300 outline-none focus:ring-2 focus:ring-brand-400"
      />
    </label>
  );
}

/** When the flight lands or takes off: it sets how much of the first and last day there is. */
function FlightTime({ kind, value }: { kind: 'landing' | 'takeoff'; value: string | null }) {
  const landing = kind === 'landing';
  const Icon = landing ? PlaneLanding : PlaneTakeoff;
  return (
    <label
      className={`flex items-center gap-2 text-[12px] text-ink-500 ${landing ? 'mb-2' : 'mt-2'}`}
      title={landing ? 'היום הראשון מתחיל כשעה וחצי אחרי הנחיתה' : 'ביום האחרון צריך להיות בשדה שלוש שעות לפני ההמראה. טיסה מאוחרת משאירה יום כמעט מלא.'}
    >
      <Rail>
        <Icon className="h-3.5 w-3.5 text-ink-400" />
      </Rail>
      <span>{landing ? 'נחיתה בשעה' : 'המראה בשעה'}</span>
      <input
        type="time"
        value={value ?? ''}
        onChange={(e) => useApp.getState().dispatch({ type: 'set_flight_times', [kind]: e.target.value || null })}
        aria-label={landing ? 'שעת הנחיתה ביום הראשון' : 'שעת ההמראה ביום האחרון'}
        className="h-7 rounded-lg bg-white px-1.5 text-[12px] font-semibold text-ink-900 ring-1 ring-sand-300 outline-none focus:ring-2 focus:ring-brand-400"
      />
      {!value && <span className="text-ink-400">לא חובה</span>}
    </label>
  );
}

/** Where the hours of a place come from, in a few words. */
function entrySource(place: Place): string {
  const e = place.entry!;
  return `${e.season === 'winter' ? 'שעות חורף. ' : e.season === 'summer' ? 'שעות קיץ. ' : ''}${e.source ? `לפי ${e.source}` : 'הוקלד ידנית'}${e.confirmed ? '' : '. לא אומת, כדאי לבדוק'}`;
}

function StopRow(props: { place: Place; day: number; index: number; count: number; color: string; at?: number; detour?: number }) {
  const { place, day, index, count, color, at, detour } = props;
  const [editing, setEditing] = useState(false);
  const next = place.priority === 'must' ? 'spare' : place.priority === 'spare' ? 'normal' : 'must';
  const daysCount = useApp((s) => s.trip.daysCount);
  const active = useApp((s) => s.hoveredId === place.id || s.selectedId === place.id);
  const { dispatch, setHovered, setSelected } = useApp.getState();
  const duration = formatDuration(place.durationMinutes);
  const move = (position: number) => dispatch({ type: 'assign', placeId: place.id, day, position });
  const show = () => {
    setSelected(place.id);
    dispatch({ type: 'focus_map', points: [{ lat: place.lat, lng: place.lng }] });
  };

  return (
    <div
      data-stop={place.id}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, place.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      // A tap focuses the row, which brings up its actions where there is no hover.
      tabIndex={0}
      onClick={show}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && show()}
      title="לחיצה מציגה במפה · גרירה מעבירה למקום אחר ביום או ליום אחר"
      onMouseEnter={() => setHovered(place.id)}
      onMouseLeave={() => setHovered(null)}
      className="group flex cursor-grab items-center gap-2 outline-none active:cursor-grabbing"
    >
      <Rail>
        <span className="grid h-6 w-6 place-items-center rounded-full text-[12px] font-bold text-white ring-2 ring-sand-50" style={{ background: color }}>
          {index + 1}
        </span>
      </Rail>
      <div
        className={`relative flex min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-white p-2 transition group-focus-visible:ring-2 ${active ? 'shadow-card ring-2' : 'ring-1 ring-sand-200 hover:ring-sand-300'}`}
        style={{ '--tw-ring-color': active ? color : undefined } as React.CSSProperties}
      >
        <PlaceImage place={place} className="h-11 w-11 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-[14px] leading-[1.25] font-semibold text-ink-900" title={place.name}>
            {place.anchor && <Star className="me-1 -mt-0.5 inline h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-label="עיקר היום" />}
            {place.name}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] leading-none text-ink-500">
            {at !== undefined && <b className="font-semibold text-ink-700">{clock(at)}</b>}
            {at !== undefined && (duration || place.custom) && <span className="text-ink-300">·</span>}
            {duration ? <span>{duration}</span> : place.custom ? <span>מקום שלי</span> : at === undefined && <span className="truncate">{place.description}</span>}
            <EventTag event={place.event} />
            {place.priority === 'must' && <PriorityTag priority="must" title="לא מדלגים על זה" />}
            {place.priority === 'spare' && <PriorityTag priority="spare" title={`אם יישאר זמן. אפשר לדלג בלי לאבד את היום${detour ? `. מוסיף ${detour} דק׳ לדרך` : ''}`} />}
            <FoodMarks place={place} />
            {place.entry?.last && <span title={entrySource(place)}>כניסה עד {place.entry.last}</span>}
            {detour && place.priority !== 'spare' ? <span title="כמה זמן התחנה הזאת מוסיפה לדרך הישירה">+{detour} דק׳ לדרך</span> : null}
          </div>
          {editing ? (
            <input
              autoFocus
              defaultValue={place.note ?? ''}
              maxLength={300}
              placeholder="הערה: מחיר, למי זה מתאים, מה להזמין"
              onClick={(e) => e.stopPropagation()}
              onBlur={(e) => {
                setEditing(false);
                if ((e.target.value.trim() || '') !== (place.note ?? '')) dispatch({ type: 'update_place', placeId: place.id, patch: { note: e.target.value } });
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') {
                  (e.target as HTMLInputElement).value = place.note ?? '';
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="mt-1 w-full rounded-md bg-sand-50 px-1.5 py-1 text-[12px] text-ink-800 ring-1 ring-sand-200 outline-none focus:ring-brand-400"
            />
          ) : (
            place.note && <div className="mt-1 line-clamp-1 text-[12px] leading-snug text-ink-600" title={place.note}>{place.note}</div>
          )}
        </div>
        <GripVertical className="h-4 w-4 shrink-0 text-ink-300 transition group-hover:opacity-0" />

      {/* Actions float over the row on hover, so names keep their full width */}
      <div
        className="pointer-events-none absolute inset-y-1.5 left-1.5 flex items-center gap-0.5 rounded-lg bg-white/95 ps-3 pe-1 opacity-0 shadow-[-14px_0_12px_-4px_white] transition group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
        <RowButton label="הקדם" keyboardOnly disabled={index === 0} onClick={() => move(index)}>
          <ArrowUp className="h-3.5 w-3.5" />
        </RowButton>
        <RowButton label="אחר כך" keyboardOnly disabled={index === count - 1} onClick={() => move(index + 2)}>
          <ArrowDown className="h-3.5 w-3.5" />
        </RowButton>
        <RowButton label={next === 'must' ? 'סמן כחובה' : next === 'spare' ? 'סמן כ״אם נספיק״' : 'חזרה לרגיל'} onClick={() => dispatch({ type: 'update_place', placeId: place.id, patch: { priority: next } })}>
          <Flag className={`h-3.5 w-3.5 ${place.priority === 'must' ? 'fill-ink-900 text-ink-900' : place.priority === 'spare' ? 'text-ink-400' : ''}`} />
        </RowButton>
        <RowButton label="להפוך לחלופה: יישמר מתחת ליום" onClick={() => dispatch({ type: 'update_place', placeId: place.id, patch: { backupDay: day } })}>
          <LifeBuoy className="h-3.5 w-3.5" />
        </RowButton>
        <RowButton label="הערה" onClick={() => setEditing(true)}>
          <StickyNote className="h-3.5 w-3.5" />
        </RowButton>
        <RowButton label={place.anchor ? 'כבר לא עיקר היום' : 'סמן כעיקר היום'} onClick={() => dispatch({ type: 'update_place', placeId: place.id, patch: { anchor: !place.anchor } })}>
          <Star className={`h-3.5 w-3.5 ${place.anchor ? 'fill-amber-400 text-amber-400' : ''}`} />
        </RowButton>
        {daysCount > 1 && (
          <select
            value={day}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => dispatch({ type: 'assign', placeId: place.id, day: Number(e.target.value) })}
            title="העבר ליום אחר"
            aria-label="העבר ליום אחר"
            className="h-6 cursor-pointer rounded-md bg-sand-100 px-1 text-[12px] font-medium text-ink-700 outline-none hover:bg-sand-200"
          >
            {Array.from({ length: daysCount }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                יום {d}
              </option>
            ))}
          </select>
        )}
        <RowButton label="הסר מהמסלול" onClick={() => dispatch({ type: 'unassign', placeIds: [place.id] })}>
          <X className="h-3.5 w-3.5" />
        </RowButton>
      </div>
      </div>
    </div>
  );
}

/** Where the night after this day is spent. */
function NightRow({ stay, also }: { stay: Stay; also: string[] }) {
  const trip = useApp((s) => s.trip);
  const active = useApp((s) => s.hoveredId === stay.id || s.selectedId === stay.id);
  const { dispatch, setHovered, setSelected } = useApp.getState();
  const outline = useApp((s) => s.outlines[stay.id]);
  const link = stayLinks(stay, trip, stay.approximate ? null : searchBox(stay, outline))[0];
  const Icon = STAY_STYLE[stay.style].icon;

  return (
    <div
      onMouseEnter={() => setHovered(stay.id)}
      onMouseLeave={() => setHovered(null)}
      className={`mt-2 flex items-center gap-1 rounded-xl ps-1 pe-1.5 transition ${active ? 'ring-2' : ''} ${stay.booked ? '' : 'border border-dashed'}`}
      style={{
        // An area still being searched reads lighter than a place that is closed.
        background: stay.booked ? STAY_TINT : 'transparent',
        borderColor: STAY_COLOR,
        ...(active && ({ '--tw-ring-color': STAY_COLOR } as React.CSSProperties)),
      }}
    >
      <button
        onClick={() => {
          setSelected(stay.id);
          dispatch({ type: 'focus_map', points: [{ lat: stay.lat, lng: stay.lng }] });
        }}
        title="פרטים, לילות וקישורי חיפוש"
        className="flex min-w-0 flex-1 items-center gap-2 py-1.5 ps-1.5 text-start"
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white" style={{ color: STAY_COLOR }}>
          <Moon className="h-3.5 w-3.5" strokeWidth={2.3} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-ink-900">{stay.booked ? stay.name : `מחפשים לינה ב${[stay.name, ...also].join(', ')}`}</span>
          <span className="flex items-center gap-1 text-[12px]" style={{ color: STAY_COLOR }}>
            <Icon className="h-3 w-3" /> {stay.booked ? 'נסגר' : 'עוד לא נסגר מקום'}
          </span>
        </span>
      </button>
      {(!stay.booked || stay.url) && <a
        href={stay.booked ? stay.url! : link.url}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        title={stay.booked ? 'פתח את המקום באתר' : `חפש ב-${link.site}`}
        className="flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold transition hover:brightness-95"
        style={{ color: STAY_COLOR }}
      >
        <ExternalLink className="h-3 w-3" /> {stay.booked ? 'פתח' : 'חפש'}
      </a>}
    </div>
  );
}

/** No stay yet for this night: opens its lodging slot, where it can be closed by hand or with EasyTrip. */
function OpenNight({ slot }: { slot: LodgingSlot }) {
  const goToStage = useApp((s) => s.goToStage);
  return (
    <button
      onClick={() => goToStage('lodging', slot.id)}
      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-sand-300 py-2 text-[12px] font-medium text-ink-500 transition hover:border-[#7d55cc] hover:text-[#7d55cc]"
    >
      <BedDouble className="h-3.5 w-3.5" /> לינה · {formatNights(slot.nights)} · עוד לא נסגר
    </button>
  );
}

/** keyboardOnly: with a mouse the row is dragged, so the arrows show only once the row is focused (keyboard, touch). */
function RowButton(props: { label: string; disabled?: boolean; keyboardOnly?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      // The row itself is clickable (it shows the place on the map): its buttons act on their own.
      onClick={(e) => {
        e.stopPropagation();
        props.onClick();
      }}
      disabled={props.disabled}
      title={props.label}
      aria-label={props.label}
      className={`h-6 w-6 place-items-center rounded-md text-ink-500 transition hover:bg-sand-100 hover:text-ink-900 disabled:opacity-25 disabled:hover:bg-transparent ${props.keyboardOnly ? 'hidden group-focus-within:grid' : 'grid'}`}
    >
      {props.children}
    </button>
  );
}
