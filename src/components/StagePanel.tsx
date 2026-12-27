import { BestMonths } from './Weather';
import {
  CalendarRange,
  FileInput,
  AlertTriangle,
  ArrowLeft,
  BedDouble,
  Check,
  CalendarPlus,
  ChevronDown,
  CircleDashed,
  FileDown,
  ExternalLink,
  Flame,
  MapPin,
  Minus,
  MoonStar,
  Plane,
  Car,
  TrainFront,
  PlaneLanding,
  PlaneTakeoff,
  X,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Split,
  TriangleAlert,
  Merge,
  Ban,
  Pencil,
  Scissors,
} from 'lucide-react';
import { Fragment, Suspense, lazy, useEffect, useState } from 'react';
import { BUDGET_LEVELS, INTERESTS, PACES, PARTIES, TRANSPORTS, carDaysOf, carRuns, frameMissing, rideOn, isPastDate, type FrameField } from '../../shared/frame';
import { byRoad, flightIssues } from '../../shared/flights';
import { haversineKm } from '../../shared/geo';
import { BUDGETS, NEEDS, briefFor, formatPrice, linkIn, lodgingCost, ltr, multiAreaLinks, siteLinks } from '../../shared/lodging';
import { totalIn, useRates } from '../lib/rates';
import { useRoads } from '../lib/roads';
import { baseLegs, baseReachKm, stopsHub, lodgingSlots, openItems, sameBase, skeletonNotes, STAGES, travelBetween, type BaseLeg, type LodgingSlot, type Travel } from '../../shared/plan';
import { applyCommand } from '../../shared/reducer';
import type { Currency, DayBase, InterestId, PartyId, SkeletonOption, Stay, StayStyle, Trip } from '../../shared/types';
import { STAY_COLOR, STAY_STYLE, STAY_TINT, chapterColor, dayColor, formatNights, tripDates } from '../lib/meta';
import { chaptersOf, type Chapter } from '../../shared/chapters';
import { locateBase, locateDestination, useApp } from '../store';
import { DiscoveryTray } from './DiscoveryTray';
import { FlightStage } from './FlightStage';
import { DiaryPanel, LogisticsPanel } from './Logbook';
import { useSearchUi } from '../lib/search';
import { toast } from '../lib/toast';
import { useImportUi } from './Import';
import { BudgetButton } from './Budget';
import { baseBox, searchBox } from '../lib/outline';
import { EndBadge } from './EndBadge';
import { findLodging } from '../lib/resolve';
import { PriceField, StaySuggestionCard } from './Stays';
import { SummaryOverview } from './SummaryOverview';
import { useWeekUi } from './WeekBoard';
const PdfExport = lazy(() => import('./PdfExport').then((m) => ({ default: m.PdfExport })));
import { fileName } from '../lib/fileName';
import { calendarFile } from '../../shared/export';

/** The working area under the map: one panel per stage of the plan. */
export function StagePanel() {
  const stage = useApp((s) => s.trip.stage);
  switch (stage) {
    case 'flight':
      return <FlightStage />;
    case 'frame':
      return <FrameStage />;
    case 'skeleton':
      return <SkeletonStage />;
    case 'lodging':
      return <LodgingStage />;
    case 'attractions':
      return <DiscoveryTray />;
    case 'summary':
      return <SummaryStage />;
  }
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

function Panel(props: { title: string; hint?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      {/* On a narrow screen the hint and the buttons each get their own line instead of running off the edge. */}
      <div className="flex min-h-9 flex-wrap items-center gap-x-2.5 gap-y-1.5 px-1">
        <h2 className="shrink-0 text-[15px] font-bold">{props.title}</h2>
        {props.hint && <span className="min-w-0 truncate text-xs text-ink-500 max-md:order-last max-md:basis-full">{props.hint}</span>}
        {props.actions && <div className="ms-auto flex flex-wrap items-center gap-2.5 max-md:order-last max-md:ms-0 max-md:basis-full">{props.actions}</div>}
      </div>
      <div className="mt-2">{props.children}</div>
    </section>
  );
}

function AskButton({ children, onClick, color }: { children: React.ReactNode; onClick: () => void; color?: string }) {
  const busy = useApp((s) => s.busy);
  return (
    <button
      disabled={busy}
      onClick={onClick}
      title="EasyTrip יעשה את זה בשבילכם"
      className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold text-brand-700 shadow-sm ring-1 ring-sand-200 transition hover:ring-brand-400 disabled:opacity-40"
      style={color ? { color } : undefined}
    >
      <Sparkles className="h-3.5 w-3.5" />
      {children}
    </button>
  );
}

function NextButton({ to }: { to: (typeof STAGES)[number]['id'] }) {
  const goToStage = useApp((s) => s.goToStage);
  const label = STAGES.find((s) => s.id === to)!.label;
  return (
    <button
      onClick={() => goToStage(to)}
      className="flex shrink-0 items-center gap-1.5 rounded-full bg-ink-900 px-3.5 py-1.5 text-[13px] font-semibold text-white transition hover:bg-ink-700"
    >
      המשך ל{label} <ArrowLeft className="h-3.5 w-3.5" />
    </button>
  );
}

function Field(props: { label: string; children: React.ReactNode; grow?: boolean; missing?: boolean; optional?: boolean; note?: string }) {
  return (
    <div className={props.grow ? 'min-w-[220px] flex-1' : ''}>
      <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink-700">
        {props.label}
        {props.missing && <span className="h-1.5 w-1.5 rounded-full bg-coral-500" title="עוד לא נענה" />}
        {props.note && <span className="font-normal text-ink-400">{props.note}</span>}
      </span>
      {props.children}
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <div className="mt-1 text-[12px] leading-tight text-ink-400">{children}</div>;
}

/** A text answer that is saved when the user leaves the field. */
function TextField(props: { value: string | null; onCommit: (text: string) => void; placeholder: string; label: string; width?: string }) {
  const [text, setText] = useState(props.value ?? '');
  useEffect(() => setText(props.value ?? ''), [props.value]);
  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const t = text.trim();
        if (t !== (props.value ?? '')) props.onCommit(t);
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      placeholder={props.placeholder}
      aria-label={props.label}
      className={`${INPUT} ${props.width ?? ''}`}
    />
  );
}

function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      title={title}
      className={`rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${
        on ? 'bg-brand-500 text-white' : 'bg-sand-100 text-ink-700 hover:bg-sand-200'
      }`}
    >
      {children}
    </button>
  );
}

function Count(props: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  const btn =
    'grid h-7 w-7 place-items-center rounded-full bg-sand-100 text-ink-700 transition hover:bg-sand-200 disabled:opacity-30';
  return (
    <div className="flex h-9 items-center gap-2">
      <button className={btn} disabled={props.value <= props.min} onClick={() => props.onChange(props.value - 1)} aria-label={`פחות ${props.label}`}>
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="w-5 text-center text-sm font-bold">{props.value}</span>
      <button className={btn} disabled={props.value >= props.max} onClick={() => props.onChange(props.value + 1)} aria-label={`עוד ${props.label}`}>
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

const INPUT =
  'block h-9 w-full rounded-xl bg-sand-100 px-3 text-sm font-medium text-ink-900 outline-none placeholder:font-normal placeholder:text-ink-400 focus:ring-2 focus:ring-brand-400';

function Choice<T extends string>(props: { options: { id: T; label: string; hint?: string }[]; value: T | null; onChange: (v: T) => void }) {
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1">
      {props.options.map((o) => (
        <Chip key={o.id} on={props.value === o.id} onClick={() => props.onChange(o.id)} title={o.hint}>
          {o.label}
        </Chip>
      ))}
    </div>
  );
}

/** "A mix" says little by itself: which days have the car. Every other day is on public transport. */
function CarDays({ missing }: { missing: boolean }) {
  const trip = useApp((s) => s.trip);
  const { dispatch } = useApp.getState();
  const days = carDaysOf(trip) ?? [];
  const runs = carRuns(days);
  const set = (carDays: number[]) => dispatch({ type: 'set_trip', preferences: { carDays } });
  const said = runs.map(([a, b]) => (a === b ? `ביום ${a}` : `מיום ${a} עד יום ${b}`)).join(', ');
  return (
    <Field label="באילו ימים יש רכב" missing={missing} note="השאר בתחבורה ציבורית">
      <div className="flex flex-wrap gap-1.5">
        {trip.days.map((d) => {
          const on = days.includes(d.number);
          return (
            <button
              key={d.number}
              onClick={() => set(on ? days.filter((x) => x !== d.number) : [...days, d.number])}
              aria-pressed={on}
              aria-label={`יום ${d.number}: ${on ? 'עם רכב' : 'בלי רכב'}`}
              title={[d.base?.name, d.title].filter(Boolean).join(' · ') || undefined}
              className={`flex h-9 min-w-[60px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-[13px] font-semibold transition ${on ? 'bg-brand-500 text-white' : 'bg-sand-100 text-ink-600 hover:bg-sand-200'}`}
            >
              {on ? <Car className="h-4 w-4" /> : days.length ? <TrainFront className="h-4 w-4 text-ink-400" /> : null}
              יום {d.number}
            </button>
          );
        })}
      </div>
      <Note>
        {!days.length
          ? 'לא יודעים עדיין? אפשר לסמן גם אחרי השלד, בכל יום במסלול.'
          : `רכב ${said}.${runs.length > 1 ? ` אלה ${runs.length} השכרות נפרדות; לפעמים זול ופשוט יותר לשכור ברצף.` : ''}`}
      </Note>
    </Field>
  );
}

const CARD = 'rounded-2xl bg-white p-4 shadow-card ring-1 ring-sand-200';

// ---------------------------------------------------------------------------
// Flight (placeholder for now)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Frame: one structured form for the basic facts of the trip
// ---------------------------------------------------------------------------

type WhenMode = 'exact' | 'month' | 'open';

const monthLabel = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** This month and the 17 after it, as YYYY-MM. */
function comingMonths(): { id: string; label: string }[] {
  const now = new Date();
  return Array.from({ length: 18 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    return { id: d.toISOString().slice(0, 7), label: monthLabel.format(d) };
  });
}

function FrameStage() {
  const trip = useApp((s) => s.trip);
  const { dispatch, send, goToStage } = useApp.getState();
  const prefs = trip.preferences;
  const { adults, children, childAges } = trip.travelers;
  const missing = frameMissing(trip);
  const lacks = (field: FrameField) => missing.some((m) => m.field === field);
  const blocked = missing.some((m) => m.hard);
  const today = new Date().toISOString().slice(0, 10);

  const [locating, setLocating] = useState(false);
  const setDestination = async (text: string) => {
    dispatch({ type: 'set_trip', destination: text });
    if (!text) return;
    setLocating(true);
    const spots = await locateDestination(text);
    setLocating(false);
    // The answer may arrive after the destination was changed again.
    if (useApp.getState().trip.destination === text) dispatch({ type: 'set_trip', destinationSpots: spots });
  };

  // Shortening the trip throws away what was planned for the last days: ask first.
  const setDays = (n: number) => {
    if (n < trip.daysCount) {
      const lost = trip.days.slice(n);
      const stops = lost.reduce((sum, d) => sum + d.stops.length, 0);
      const bases = lost.filter((d) => d.base).length;
      const nights = Object.values(trip.stays).filter((s) => s.status === 'in_trip' && s.nights.some((x) => x >= n)).length;
      const parts = [
        stops && (stops === 1 ? 'תחנה אחת' : `${stops} תחנות`),
        bases && (bases === 1 ? 'הבסיס של יום אחד' : `הבסיסים של ${bases} ימים`),
        nights && (nights === 1 ? 'לילות בלינה אחת' : `לילות ב-${nights} לינות`),
      ].filter(Boolean);
      if (parts.length) {
        dispatch({ type: 'set_trip', daysCount: n });
        toast(`קוצר ל-${n === 1 ? 'יום אחד' : `${n} ימים`}. הוסרו מהתוכנית: ${parts.join(', ')}.`, { label: 'ביטול', run: () => useApp.getState().undoEdit() });
        return;
      }
    }
    dispatch({ type: 'set_trip', daysCount: n });
  };

  const answered: WhenMode | null = trip.startDate ? 'exact' : trip.startMonth ? 'month' : trip.datesOpen ? 'open' : null;
  const [mode, setMode] = useState<WhenMode | null>(answered);
  useEffect(() => {
    if (answered) setMode(answered);
  }, [answered]);
  const pickMode = (m: WhenMode) => {
    setMode(m);
    if (m === 'open') dispatch({ type: 'set_trip', datesOpen: true });
  };

  const pickParty = (party: PartyId) => {
    const travelers =
      party === 'solo'
        ? { adults: 1, children: 0 }
        : party === 'couple'
          ? { adults: 2, children: 0 }
          : party === 'family'
            ? { children: Math.max(1, children) }
            : { adults: Math.max(2, adults), children: 0 };
    dispatch({ type: 'set_trip', preferences: { party }, travelers });
  };
  const setAge = (index: number, age: number | null) =>
    dispatch({ type: 'set_trip', travelers: { childAges: childAges.map((a, i) => (i === index ? age : a)) } });
  const toggleInterest = (id: InterestId) =>
    dispatch({
      type: 'set_trip',
      preferences: { interests: prefs.interests.includes(id) ? prefs.interests.filter((x) => x !== id) : [...prefs.interests, id] },
    });
  const dates = tripDates(trip);
  // What can wait: folded away, with one line that says what is already in it.
  const [more, setMore] = useState(false);
  const road = byRoad(trip);
  const later = [trip.origin && `מ${trip.origin}`, trip.arrival && `${road ? 'מתחילים' : 'נוחתים'} ב${trip.arrival.name}`, trip.departure && (road ? `מסיימים ב${trip.departure.name}` : `ממריאים מ${trip.departure.name}`), BUDGET_LEVELS.find((b) => b.id === prefs.budget)?.label, trip.title].filter(Boolean);

  return (
    <Panel
      title="מסגרת הטיול"
      hint={missing.length ? (missing.length === 1 ? 'נשארה שאלה אחת, מסומנת בנקודה' : `נשארו ${missing.length} שאלות, מסומנות בנקודה`) : 'המסגרת מלאה. אפשר להמשיך לשלד.'}
      actions={
        <>
          {!trip.destination && <AskButton onClick={() => void send('המלץ לי על יעד לטיול.')}>המלץ לי על יעד</AskButton>}
          <button
            onClick={() => goToStage('skeleton')}
            disabled={blocked}
            title={blocked ? 'קודם צריך יעד ומספר ימים' : missing.length ? 'אפשר להמשיך, ולהשלים את השאר אחר כך' : undefined}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ${
              missing.length ? 'bg-white text-ink-900 ring-1 ring-sand-300 hover:ring-ink-400' : 'bg-ink-900 text-white hover:bg-ink-700'
            }`}
          >
            המשך לשלד <ArrowLeft className="h-3.5 w-3.5" />
          </button>
        </>
      }
    >
      <div className={`${CARD} space-y-5 p-5`}>
        {/* Where and how long */}
        <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
          <Field label="לאן" missing={lacks('destination')} grow>
            <TextField value={trip.destination} onCommit={(t) => void setDestination(t)} placeholder="למשל: אגם קומו, או ליסבון ופורטו" label="יעד" />
            <Note>
              {locating
                ? 'מאתר על המפה…'
                : !trip.destination
                  ? 'עיר, אזור או מדינה. אפשר כמה יעדים.'
                  : trip.destinationSpots.length
                    ? 'מסומן על המפה'
                    : 'לא אותר על המפה. נסו שם מדויק יותר, או המשיכו כך.'}
            </Note>
          </Field>
          <Field label="כמה ימים" missing={lacks('days')}>
            <Count label="ימים" value={trip.daysCount} min={1} max={30} onChange={setDays} />
          </Field>
          <Field label="מתי" missing={lacks('when')}>
            <div className="flex flex-wrap items-center gap-2">
              <Choice
                options={[
                  { id: 'exact', label: 'תאריך מדויק' },
                  { id: 'month', label: 'חודש בערך' },
                  { id: 'open', label: 'עוד לא יודע' },
                ]}
                value={mode}
                onChange={pickMode}
              />
              {mode === 'exact' && (
                <input
                  type="date"
                  min={today}
                  value={trip.startDate ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) dispatch({ type: 'set_trip', startDate: null });
                    else if (!isPastDate(v, today)) dispatch({ type: 'set_trip', startDate: v });
                  }}
                  aria-label="היום הראשון של הטיול"
                  className={`${INPUT} !w-[150px]`}
                />
              )}
              {mode === 'month' && (
                <select
                  value={trip.startMonth ?? ''}
                  onChange={(e) => dispatch({ type: 'set_trip', startMonth: e.target.value || null })}
                  aria-label="החודש של הטיול"
                  className={`${INPUT} !w-[150px] cursor-pointer`}
                >
                  <option value="">בחרו חודש</option>
                  {comingMonths().map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <Note>
              {dates
                ? `${dates}${trip.daysCount > 1 ? ` · ${trip.daysCount - 1} לילות` : ''}`
                : mode === 'exact'
                  ? 'היום הראשון של הטיול'
                  : 'מחירי לינה אמיתיים דורשים תאריך מדויק. אפשר להוסיף אחר כך.'}
            </Note>
            <BestMonths />
            {/* Someone who keeps Shabbat: without the date nobody can tell which day is Friday. */}
            {(trip.observance.shabbat || trip.observance.holidays) && !trip.startDate && (
              <div className="mt-1 flex max-w-[260px] items-start gap-1 text-[12px] leading-tight font-medium text-amber-600">
                <Flame className="mt-px h-3 w-3 shrink-0" />
                <span>שומרים שבת: בלי תאריך מדויק (או לפחות היום בשבוע שיוצאים בו) אי אפשר לתכנן את השבת.</span>
              </div>
            )}
          </Field>
        </div>

        {/* Who */}
        <div className="flex flex-wrap items-start gap-x-6 gap-y-4 border-t border-sand-200 pt-5">
          <Field label="מי נוסע" missing={lacks('party')}>
            <Choice options={PARTIES} value={prefs.party} onChange={pickParty} />
          </Field>
          <Field label="מבוגרים">
            <Count label="מבוגרים" value={adults} min={1} max={20} onChange={(n) => dispatch({ type: 'set_trip', travelers: { adults: n } })} />
          </Field>
          <Field label="ילדים">
            <Count label="ילדים" value={children} min={0} max={20} onChange={(n) => dispatch({ type: 'set_trip', travelers: { children: n } })} />
          </Field>
          {children > 0 && (
            <Field label="גילאי הילדים" missing={lacks('child_ages')}>
              <div className="flex h-9 flex-wrap items-center gap-1.5">
                {childAges.map((age, i) => (
                  <select
                    key={i}
                    value={age ?? ''}
                    onChange={(e) => setAge(i, e.target.value === '' ? null : Number(e.target.value))}
                    aria-label={`גיל ילד ${i + 1}`}
                    className={`${INPUT} !w-[68px] cursor-pointer !px-2`}
                  >
                    <option value="">גיל</option>
                    {Array.from({ length: 18 }, (_, a) => (
                      <option key={a} value={a}>
                        {a === 0 ? 'עד שנה' : a}
                      </option>
                    ))}
                  </select>
                ))}
              </div>
            </Field>
          )}
        </div>

        {/* How */}
        <div className="flex flex-wrap items-start gap-x-6 gap-y-4 border-t border-sand-200 pt-5">
          <Field label="קצב" missing={lacks('pace')}>
            <Choice options={PACES} value={prefs.pace} onChange={(pace) => dispatch({ type: 'set_trip', preferences: { pace } })} />
          </Field>
          <Field label="איך מתניידים" missing={lacks('transport')}>
            <Choice options={TRANSPORTS} value={prefs.transport} onChange={(transport) => dispatch({ type: 'set_trip', preferences: { transport } })} />
          </Field>
          {prefs.transport === 'mixed' && trip.daysCount > 1 && <CarDays missing={lacks('car_days')} />}
        </div>

        {/* What */}
        <div className="border-t border-sand-200 pt-5">
          <Field label="מה מעניין אתכם" missing={lacks('interests')} note="אפשר לסמן כמה">
            <div className="flex flex-wrap gap-1.5">
              {INTERESTS.map((o) => (
                <Chip key={o.id} on={prefs.interests.includes(o.id)} onClick={() => toggleInterest(o.id)}>
                  {o.label}
                </Chip>
              ))}
            </div>
          </Field>
        </div>
      </div>

        {flightIssues(trip).length > 0 && (
          <button onClick={() => goToStage('flight')} className="mt-3 flex w-full items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-start text-[13px] leading-snug text-amber-900 ring-1 ring-amber-200/70 transition hover:bg-amber-100/70">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <span className="flex-1">{flightIssues(trip)[0].text}</span>
            <span className="shrink-0 font-semibold">לשלב הטיסה</span>
          </button>
        )}

      <div className={`${CARD} mt-3 !p-0`}>
        <button onClick={() => setMore(!more)} aria-expanded={more} className="flex w-full items-center gap-3 rounded-2xl px-5 py-3.5 text-start">
          <span className="text-[14px] font-bold text-ink-900">אפשר אחר כך</span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-ink-500">{later.length ? later.join(' · ') : 'מוצא, שדות תעופה ושעות, תקציב ושם לטיול'}</span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-ink-400 transition ${more ? 'rotate-180' : ''}`} />
        </button>
        {more && (
          <div className="flex flex-wrap items-start gap-x-6 gap-y-4 border-t border-sand-200 p-5">
          <Field label="מאיפה יוצאים" optional>
            <TextField value={trip.origin} onCommit={(t) => dispatch({ type: 'set_trip', origin: t || null })} placeholder="למשל: תל אביב" label="נקודת מוצא" width="!w-[150px]" />
          </Field>
          <Field label="נוחתים ב…" optional note="שדה תעופה ושעה. לפיהם נבנה היום הראשון.">
            <AirportField kind="arrival" />
          </Field>
          <Field label="ממריאים מ…" optional note="צריך להיות בשדה 3 שעות לפני ההמראה.">
            <AirportField kind="departure" />
          </Field>
          <Field label="רמת תקציב" optional>
            <Choice
              options={BUDGET_LEVELS}
              value={prefs.budget}
              onChange={(budget) => dispatch({ type: 'set_trip', preferences: { budget: prefs.budget === budget ? null : budget } })}
            />
          </Field>
          <Field label="שם הטיול" optional>
            <TextField value={trip.title} onCommit={(t) => dispatch({ type: 'set_trip', title: t })} placeholder="למשל: קיץ באלפים" label="שם הטיול" width="!w-[170px]" />
          </Field>
          </div>
        )}
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Skeleton: the bases of the trip, and how many days in each
// ---------------------------------------------------------------------------

const travelText = (t: Travel) =>
  `${t.km} ק״מ · ${t.minutes < 90 ? `~${Math.max(5, Math.round(t.minutes / 5) * 5)} דק׳` : `~${(t.minutes / 60).toFixed(1).replace('.0', '')} שע׳`}`;
/** Where the figures come from: a routed drive, or a straight-line guess. */
const travelSource = (t: Travel, transit: boolean) => (t.air ? 'טיסה, כולל שדות התעופה' : t.road ? 'נסיעה בכביש' : transit ? 'הערכה לתחבורה ציבורית' : 'הערכה גסה');

const daysText = (days: number[]) => (days.length === 1 ? `יום ${days[0]}` : `ימים ${ltr(`${days[0]}–${days[days.length - 1]}`)}`);
const nightsText = (n: number) => (n === 0 ? 'בלי לילה' : n === 1 ? 'לילה אחד' : `${n} לילות`);

function SkeletonStage() {
  const trip = useApp((s) => s.trip);
  const options = useApp((s) => s.skeletonOptions);
  const { send, goToStage, dispatch } = useApp.getState();
  useApp((s) => s.roadsTick);

  if (!trip.days.length) {
    return (
      <Panel title="שלד הטיול" hint="איפה נמצאים בכל יום">
        <div className={`${CARD} flex items-center gap-3 text-sm text-ink-700`}>
          <span className="flex-1">כדי לבנות שלד צריך קודם לדעת כמה ימים יש בטיול.</span>
          <button onClick={() => goToStage('frame')} className="rounded-full bg-sand-100 px-3.5 py-2 text-[13px] font-semibold hover:bg-sand-200">
            למסגרת הטיול
          </button>
        </div>
      </Panel>
    );
  }

  const legs = baseLegs(trip);
  const chapters = chaptersOf(trip);
  const notes = skeletonNotes(trip);
  const missing = trip.days.filter((d) => !d.base).length;
  const reach = baseReachKm(trip);
  const setDays = (days: number[], base: DayBase | null) => dispatch({ type: 'set_bases', bases: days.map((day) => ({ day, base })) });
  const showAll = () => {
    const points = useApp.getState().trip.days.flatMap((d) => (d.base?.lat != null && d.base.lng != null ? [{ lat: d.base.lat, lng: d.base.lng }] : []));
    if (points.length) dispatch({ type: 'focus_map', points });
  };

  const focusChapter = (c: Chapter) => {
    const points = c.legs.flatMap((l) => (l.base?.lat != null && l.base.lng != null ? [{ lat: l.base.lat, lng: l.base.lng }] : []));
    if (points.length) dispatch({ type: 'focus_map', points });
  };
  // Without chapters the legs stand in one row, as before; with them, each chapter is a titled group of the same row.
  const groups: { chapter: Chapter | null; legs: BaseLeg[] }[] = chapters ? chapters.map((c) => ({ chapter: c, legs: c.legs })) : [{ chapter: null, legs }];
  // The division is the app's suggestion: the user may start a chapter anywhere, join two, name them, or do without.
  const starts = (chapters ?? []).map((c) => c.key);
  const splitAt = (key: string) => dispatch({ type: 'set_chapters', starts: [...starts, key] });
  const joinBack = (c: Chapter) => dispatch(starts.length <= 2 ? { type: 'set_chapters', mode: 'never', starts: null } : { type: 'set_chapters', starts: starts.filter((k) => k !== c.key) });
  const rename = (c: Chapter, name: string) => dispatch({ type: 'set_chapters', names: { [c.key]: name.trim() || null } });
  const plan = trip.chapterPlan;
  const byApp = chaptersOf({ ...trip, chapterPlan: undefined });
  const divideNow = () => dispatch(byApp ? { type: 'set_chapters', reset: true } : { type: 'set_chapters', mode: 'always', starts: null });

  return (
    <Panel
      title="שלד הטיול"
      hint={
        missing
          ? `איפה ישנים בכל יום · נשארו ${missing} ימים לקבוע`
          : `${legs.length === 1 ? 'בסיס אחד' : `${legs.length} בסיסים`} · בסיס הוא העיירה והסביבה שלה, עד כ-${reach} ק״מ`
      }
      actions={
        <>
          <AskButton
            onClick={() =>
              void send(missing === trip.days.length ? 'הצע לי כמה חלופות לשלד הטיול: באיזה בסיס נמצאים בכל יום.' : 'הצע לי חלופות אחרות לשלד, כדי שאוכל להשוות.')
            }
          >
            {missing === trip.days.length ? 'הצע לי שלד' : 'הצע חלופות'}
          </AskButton>
          {/* Either order works: sleep first and plan around it, or fill the days and sleep near them. */}
          {!missing && <span className="shrink-0 text-[12px] font-medium text-ink-500 @max-[1100px]:hidden">מה קודם?</span>}
          <NextButton to="lodging" />
          {!missing && <NextButton to="attractions" />}
        </>
      }
    >
      {options.length > 0 && (
        <div className="mb-2">
          <div className="mb-1.5 flex items-center gap-2 px-1 text-xs font-semibold text-ink-700">
            <Sparkles className="h-3.5 w-3.5 text-brand-600" /> חלופות לבחירה
            <span className="font-normal text-ink-400">השלד הנוכחי לא משתנה עד שבוחרים</span>
            <div className="flex-1" />
            <button onClick={() => dispatch({ type: 'skeleton_options', options: [] })} className="rounded-full px-2 py-1 font-medium text-ink-500 hover:bg-white hover:text-ink-900">
              סגור
            </button>
          </div>
          <div className="scroll-soft -mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
            {options.map((o) => (
              <OptionCard key={o.id} option={o} />
            ))}
          </div>
        </div>
      )}

      <div className="scroll-soft -mx-1 flex items-stretch gap-1.5 overflow-x-auto px-1 pt-1 pb-2 max-md:flex-col max-md:overflow-x-visible">
        <EndpointCard kind="arrival" />
        {groups.map((g) => {
          const row = g.legs.map((leg, j) => {
            const i = legs.findIndex((l) => l.id === leg.id);
            return (
              <Fragment key={leg.id}>
                {j > 0 && (
                  <div className="relative flex shrink-0">
                    <TravelChip day={leg.id} travel={leg.travel} first={false} />
                    {g.chapter && (
                      <button
                        onClick={() => splitAt(g.chapter!.legKeys[j])}
                        title="להתחיל כאן פרק חדש"
                        aria-label="להתחיל כאן פרק חדש"
                        className="absolute start-1/2 bottom-1 grid h-6 w-6 translate-x-1/2 place-items-center rounded-full text-ink-300 transition hover:bg-white hover:text-ink-900 hover:shadow-sm"
                      >
                        <Scissors className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
                <LegCard leg={leg} previous={legs[i - 1] ?? null} next={legs[i + 1] ?? null} setDays={setDays} showAll={showAll} />
              </Fragment>
            );
          });
          const first = g.legs[0];
          const opens = first.id === legs[0].id;
          const chip = <TravelChip day={first.id} travel={opens ? travelBetween(trip.arrival, first.base, trip, 1) : first.travel} first={opens} />;
          if (!g.chapter) return <Fragment key={first.id}>{chip}{row}</Fragment>;
          return (
            <Fragment key={first.id}>
              {chip}
              <ChapterGroup chapter={g.chapter} onFocus={() => focusChapter(g.chapter!)} onRename={(name) => rename(g.chapter!, name)} onJoin={g.chapter.index > 0 ? () => joinBack(g.chapter!) : undefined}>
                {row}
              </ChapterGroup>
            </Fragment>
          );
        })}
        <TravelChip day={trip.daysCount} travel={travelBetween(legs[legs.length - 1].base, trip.departure, trip, trip.daysCount)} first />
        <EndpointCard kind="departure" />
      </div>

      {!missing && legs.length > 1 && (
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-1 px-1 text-[12px] text-ink-500">
          {chapters ? (
            <>
              <span>פרקים: חלוקה {plan?.starts ? 'שלכם' : 'של האפליקציה'}. אפשר לשנות שם, לפצל במספריים שבין שני בסיסים, או לאחד.</span>
              {plan && (
                <button onClick={() => dispatch({ type: 'set_chapters', reset: true })} className="rounded-full px-2 py-0.5 font-semibold text-ink-700 hover:bg-white hover:text-ink-900">
                  {byApp ? 'חזרה לחלוקה של האפליקציה' : 'ביטול הפרקים'}
                </button>
              )}
              {(!plan || byApp) && (
                <button onClick={() => dispatch({ type: 'set_chapters', mode: 'never', starts: null })} className="rounded-full px-2 py-0.5 font-semibold text-ink-700 hover:bg-white hover:text-ink-900">
                  בלי פרקים
                </button>
              )}
            </>
          ) : (
            <button onClick={divideNow} className="rounded-full px-2 py-0.5 font-semibold text-ink-700 hover:bg-white hover:text-ink-900">
              לחלק את הטיול לפרקים
            </button>
          )}
        </div>
      )}

      {notes.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 px-1">
          {notes.map((n, i) => (
            <span key={i} className="flex items-center gap-1.5 text-xs text-ink-700" title="הערה בלבד. ההחלטה שלכם.">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" /> {n.text}
              {n.fix && (
                <button
                  onClick={() => {
                    const a = n.fix!.airport;
                    dispatch({ type: 'set_endpoints', [n.fix!.kind]: { name: n.fix!.label, searchArea: `${a.name} Airport`, lat: a.lat, lng: a.lng } });
                  }}
                  className="shrink-0 rounded-full bg-sand-100 px-2.5 py-0.5 text-[12px] font-semibold text-ink-900 hover:bg-sand-200"
                >
                  החלף ל-{n.fix.airport.code}
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </Panel>
  );
}

/** One chapter of a long trip: its name and days above, its bases below. Only a grouping: nothing in the plan changes. */
function ChapterGroup({ chapter, onFocus, onRename, onJoin, children }: { chapter: Chapter; onFocus: () => void; onRename: (name: string) => void; onJoin?: () => void; children: React.ReactNode }) {
  const color = chapterColor(chapter.index);
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    if (draft !== null && draft.trim() !== chapter.name) onRename(draft);
    setDraft(null);
  };
  const from = chapter.days[0];
  const to = chapter.days[chapter.days.length - 1];
  return (
    <div className="flex shrink-0 flex-col rounded-3xl px-2 pt-2 pb-2 ring-1" style={{ background: `${color}10`, ['--tw-ring-color' as string]: `${color}40` }}>
      <div className="group/chapter mb-1.5 flex items-center gap-1">
        {draft !== null ? (
          <span className="flex items-center gap-2 px-2 py-0.5">
            <span className="h-3 w-1 shrink-0 rounded-full" style={{ background: color }} />
            <input
              autoFocus
              value={draft}
              maxLength={40}
              placeholder="שם לפרק, למשל צפון תאילנד"
              onChange={(e) => setDraft(e.target.value)}
              onBlur={save}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save();
                if (e.key === 'Escape') setDraft(null);
              }}
              className="w-48 rounded-lg bg-white px-2 py-0.5 text-[13px] font-bold text-ink-900 ring-1 ring-sand-200 outline-none focus:ring-brand-500"
            />
          </span>
        ) : (
          <button onClick={onFocus} title="להציג את הפרק על המפה" className="flex items-center gap-2 rounded-full px-2 py-0.5 text-start transition hover:bg-white/70">
            <span className="h-3 w-1 shrink-0 rounded-full" style={{ background: color }} />
            <span className="text-[13px] font-bold text-ink-900">{chapter.name}</span>
            <span className="text-[12px] text-ink-500">
              {daysText(chapter.days)} · {nightsText(chapter.nights)}
            </span>
          </button>
        )}
        {draft === null && (
          <>
            <button onClick={() => setDraft(chapter.named ? chapter.name : '')} title="לתת לפרק שם" aria-label="לתת לפרק שם" className="grid h-6 w-6 place-items-center rounded-full text-ink-400 transition hover:bg-white hover:text-ink-900">
              <Pencil className="h-3 w-3" />
            </button>
            {onJoin && (
              <button onClick={onJoin} title="לאחד עם הפרק הקודם" aria-label="לאחד עם הפרק הקודם" className="grid h-6 w-6 place-items-center rounded-full text-ink-400 transition hover:bg-white hover:text-ink-900">
                <Merge className="h-3.5 w-3.5" />
              </button>
            )}
          </>
        )}
      </div>
      <div className="flex items-stretch gap-1.5">{children}</div>
    </div>
  );
}

function TravelChip({ travel, day, first }: { travel: Travel | null; day: number; first?: boolean }) {
  const transit = useApp((s) => rideOn(s.trip, day) === 'public');
  // Between two bases there is always a move; to and from the endpoints only when both are known.
  if (!travel && first) return <span className="w-1 shrink-0" />;
  const long = travel && travel.minutes > 240;
  return (
    <div className="flex w-[88px] shrink-0 flex-col items-center justify-center gap-1 text-center max-md:w-full max-md:flex-row max-md:gap-2.5 max-md:py-0.5">
      <ArrowLeft className={`h-4 w-4 max-md:-rotate-90 ${long ? 'text-amber-500' : 'text-ink-300'}`} />
      <span className={`text-[12px] leading-tight font-medium ${long ? 'text-amber-600' : 'text-ink-500'}`}>{travel ? travelText(travel) : 'מעבר'}</span>
      {travel && <span className="text-[12px] leading-none text-ink-400">{travelSource(travel, transit)}</span>}
    </div>
  );
}

function LegCard(props: {
  leg: BaseLeg;
  previous: BaseLeg | null;
  next: BaseLeg | null;
  setDays: (days: number[], base: DayBase | null) => void;
  showAll: () => void;
}) {
  const { leg, previous, next, setDays } = props;
  const trip = useApp((s) => s.trip);
  const [saving, setSaving] = useState(false);
  const last = !next;
  const lastDay = leg.days[leg.days.length - 1];

  const rename = async (name: string) => {
    if (!name) return setDays(leg.days, null);
    setSaving(true);
    const base = await locateBase(name, trip.destination);
    setSaving(false);
    setDays(leg.days, base);
    props.showAll();
  };
  // One more day here comes from the neighbour: the next base, or the previous one for the last base.
  const donor = next ?? previous;
  const grow = () => donor && setDays([next ? next.days[0] : previous!.days[previous!.days.length - 1]], leg.base);
  const shrink = () => donor && setDays([next ? lastDay : leg.days[0]], donor.base);
  const split = () => setDays([lastDay], null);
  const remove = () => setDays(leg.days, (previous?.base ?? next?.base) ?? null);
  const tool = 'grid h-6 w-6 place-items-center rounded-full bg-sand-100 text-ink-700 transition hover:bg-sand-200 disabled:opacity-30';

  return (
    <div className="animate-rise flex w-[236px] shrink-0 flex-col rounded-2xl bg-white p-3 shadow-card ring-1 ring-sand-200 max-md:w-full">
      <div className="flex items-center gap-1">
        {leg.days.slice(0, 6).map((d) => (
          <span key={d} className="grid h-5 w-5 place-items-center rounded-full text-[12px] font-bold text-white" style={{ background: dayColor(d) }}>
            {d}
          </span>
        ))}
        {leg.days.length > 6 && <span className="text-[12px] text-ink-400">+{leg.days.length - 6}</span>}
        <div className="flex-1" />
        {!leg.base ? (
          <CircleDashed className="h-4 w-4 text-ink-300" />
        ) : leg.base.lat == null ? (
          <AlertTriangle className="h-4 w-4 text-amber-500" />
        ) : (
          <Check className="h-4 w-4 text-brand-500" strokeWidth={2.6} />
        )}
      </div>

      <div className="relative mt-2">
        <MapPin className="pointer-events-none absolute top-1/2 right-2.5 z-10 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
        <TextField value={leg.base?.name ?? null} onCommit={(t) => void rename(t)} placeholder="איפה ישנים?" label={`הבסיס של ${daysText(leg.days)}`} width="!ps-8" />
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-ink-700">
          {saving ? 'מאתר על המפה…' : `${daysText(leg.days)} · ${nightsText(leg.nights)}`}
        </span>
        <button className={tool} onClick={shrink} disabled={!donor || leg.days.length < 2} title="יום אחד פחות כאן" aria-label={`יום פחות ב${leg.base?.name ?? 'בסיס'}`}>
          <Minus className="h-3 w-3" />
        </button>
        <button className={tool} onClick={grow} disabled={!donor || donor.days.length < 2} title="יום אחד יותר כאן" aria-label={`יום נוסף ב${leg.base?.name ?? 'בסיס'}`}>
          <Plus className="h-3 w-3" />
        </button>
      </div>

      <div className="mt-1.5 flex items-center gap-1 text-[12px] text-ink-400">
        <span className="min-w-0 flex-1 truncate">
          {leg.base?.lat === null ? 'לא אותר על המפה' : last ? `יום ${lastDay}: יום החזרה` : leg.base ? '' : 'עיירה או עיר'}
        </span>
        {leg.days.length > 1 && (
          <button onClick={split} title="לפצל את היום האחרון לבסיס חדש" className="flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 font-medium text-ink-500 hover:bg-sand-100 hover:text-ink-900">
            <Split className="h-3 w-3" /> פצל
          </button>
        )}
        {(previous || next) && (
          <button onClick={remove} title="להסיר את הבסיס ולצרף את הימים שלו לבסיס השכן" aria-label="הסר בסיס" className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-sand-100 hover:text-ink-900">
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Where the trip lands or takes off. Optional: it only adds the first and last transfer. */
/** The airport and the hour of one end of the trip. Both optional; the ticket will fill them in later. */
function AirportField({ kind }: { kind: 'arrival' | 'departure' }) {
  const point = useApp((s) => s.trip[kind]);
  const other = useApp((s) => s.trip[kind === 'arrival' ? 'departure' : 'arrival']);
  const time = useApp((s) => (kind === 'arrival' ? s.trip.landingTime : s.trip.takeoffTime));
  const destination = useApp((s) => s.trip.destination);
  const dispatch = useApp((s) => s.dispatch);
  const set = async (name: string) => {
    const value = name ? await locateBase(name, destination) : null;
    // One airport usually serves both ways: the other end follows until it is set on its own.
    const both = value && !other;
    dispatch({ type: 'set_endpoints', ...(kind === 'arrival' || both ? { arrival: value } : {}), ...(kind === 'departure' || both ? { departure: value } : {}) });
  };
  return (
    <div className="flex items-center gap-1.5">
      <TextField value={point?.name ?? null} onCommit={(t) => void set(t)} placeholder="שדה תעופה" label={kind === 'arrival' ? 'שדה הנחיתה' : 'שדה ההמראה'} width="!w-[150px]" />
      <input
        type="time"
        value={time ?? ''}
        onChange={(e) => dispatch({ type: 'set_flight_times', [kind === 'arrival' ? 'landing' : 'takeoff']: e.target.value || null })}
        aria-label={kind === 'arrival' ? 'שעת הנחיתה' : 'שעת ההמראה'}
        className="h-9 rounded-xl bg-white px-2 text-[13px] font-medium text-ink-900 ring-1 ring-sand-300 outline-none focus:ring-2 focus:ring-brand-400"
      />
      {point && point.lat == null && <span className="text-[12px] text-amber-600">לא אותר על המפה</span>}
    </div>
  );
}

function EndpointCard({ kind }: { kind: 'arrival' | 'departure' }) {
  const point = useApp((s) => s.trip[kind]);
  const destination = useApp((s) => s.trip.destination);
  const dispatch = useApp((s) => s.dispatch);
  const set = async (name: string) => {
    const value = name ? await locateBase(name, destination) : null;
    dispatch(kind === 'arrival' ? { type: 'set_endpoints', arrival: value } : { type: 'set_endpoints', departure: value });
  };
  const road = useApp((s) => byRoad(s.trip));
  const time = useApp((s) => (kind === 'arrival' ? s.trip.landingTime : s.trip.takeoffTime));
  const start = kind === 'arrival';
  const what = road ? (start ? 'יציאה' : 'סיום') : start ? 'נחיתה' : 'המראה';
  // No card: the bases are what is decided here, and the ends only close the way on both sides.
  return (
    <div className="flex w-[116px] shrink-0 flex-col items-center justify-center text-center max-md:w-full max-md:flex-row max-md:gap-3 max-md:py-1">
      <EndBadge end={{ kind, road }} className={`h-7 w-7 ${point ? '' : 'opacity-35'}`} />
      <span className="mt-1.5 text-[12px] leading-none text-ink-500">
        {what}
        {time && <> {ltr(time)}</>}
      </span>
      <TextField
        value={point?.name ?? null}
        onCommit={(t) => void set(t)}
        placeholder={road ? 'מאיפה?' : 'איזה שדה?'}
        label={start ? 'נקודת ההתחלה' : 'נקודת הסיום'}
        width="mt-0.5 !h-7 !rounded-lg !bg-transparent !px-1 text-center !text-[13.5px] !font-bold transition hover:!bg-white focus:!bg-white"
      />
      {point && point.lat == null && <span className="text-[12px] text-amber-600">לא אותר על המפה</span>}
    </div>
  );
}

/** One alternative skeleton: its bases in order, what it costs in moves, and a button to take it. */
function OptionCard({ option }: { option: SkeletonOption }) {
  const trip = useApp((s) => s.trip);
  const dispatch = useApp((s) => s.dispatch);
  const preview = applyCommand(option.departure ? applyCommand(trip, { type: 'set_endpoints', departure: option.departure }) : trip, { type: 'set_bases', bases: option.bases });
  useRoads(preview);
  useApp((s) => s.roadsTick);
  const legs = baseLegs(preview).filter((l) => l.base);
  const km = legs.reduce((n, l) => n + (l.travel?.km ?? 0), 0);
  const choose = () => {
    if (option.departure) dispatch({ type: 'set_endpoints', departure: option.departure });
    dispatch({ type: 'set_bases', bases: option.bases });
    dispatch({ type: 'skeleton_options', options: [] });
    const points = option.bases.flatMap(({ base }) => (base.lat != null && base.lng != null ? [{ lat: base.lat, lng: base.lng }] : []));
    if (points.length) dispatch({ type: 'focus_map', points });
  };
  return (
    <div className="animate-rise flex max-w-[340px] min-w-[240px] flex-1 flex-col rounded-2xl bg-brand-50 p-3 ring-1 ring-brand-100">
      <div className="text-[14px] font-bold text-ink-900">{option.title}</div>
      <p className="mt-0.5 text-xs leading-snug text-ink-700">{option.summary}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs font-semibold text-ink-900">
        {legs.map((l, i) => (
          <Fragment key={l.id}>
            {i > 0 && <ArrowLeft className="h-3 w-3 text-ink-400" />}
            <span className="rounded-full bg-white px-2 py-0.5">
              {l.base!.name} · {l.nights || 'חזרה'}
            </span>
          </Fragment>
        ))}
      </div>
      {option.departure && (
        <div className="mt-2 flex items-center gap-1.5 text-[12px] font-semibold text-brand-700">
          <PlaneTakeoff className="h-3.5 w-3.5" /> טסים הביתה מ{preview.departure?.name ?? option.departure.name}, בלי לחזור
        </div>
      )}
      <div className="mt-2 flex items-center gap-2">
        <span className="min-w-0 flex-1 text-[12px] text-ink-500">
          {legs.length === 1 ? 'בלי מעברים' : `${legs.length === 2 ? 'מעבר אחד' : `${legs.length - 1} מעברים`}${km ? ` · ${km} ק״מ` : ''}`}
        </span>
        <button onClick={choose} className="shrink-0 rounded-full bg-ink-900 px-3.5 py-1.5 text-[13px] font-semibold text-white transition hover:bg-ink-700">
          בחר את זה
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lodging: one slot at a time
// ---------------------------------------------------------------------------

const SLOT_TEXT: Record<LodgingSlot['status'], string> = {
  open: 'פתוח',
  area: 'נבחר אזור',
  closed: 'סגור',
  review: 'רחוק מהבסיס',
  skipped: 'בלי לינה',
  no_base: 'חסר אזור',
};

type LodgingStep = 1 | 2 | 3;

function LodgingStage() {
  const trip = useApp((s) => s.trip);
  const focusNight = useApp((s) => s.focusNight);
  const [picked, setPicked] = useState<{ key: string; step: LodgingStep } | null>(null);
  const { send, dispatch, goToStage, openLodgingForm } = useApp.getState();
  const slots = lodgingSlots(trip);
  const slot =
    slots.find((s) => s.nights.includes(focusNight ?? -1)) ??
    slots.find((s) => s.status === 'open') ??
    slots.find((s) => s.status === 'area') ??
    slots[0] ??
    null;
  // The slot on screen stays put while it changes: closing it must not jump to the next one.
  const shown = slot?.id ?? null;
  useEffect(() => {
    if (shown !== null && focusNight !== shown) useApp.setState({ focusNight: shown });
  }, [shown, focusNight]);

  if (!slot) {
    return (
      <Panel title="לינה" hint="אין לילות לסגור" actions={<NextButton to={trip.daysCount ? 'attractions' : 'frame'} />}>
        <div className={`${CARD} text-sm text-ink-700`}>
          {trip.daysCount ? 'בטיול של יום אחד אין לילות. אפשר להמשיך לאטרקציות.' : 'קודם קבעו כמה ימים יש בטיול, במסגרת הטיול.'}
        </div>
      </Panel>
    );
  }

  const where = slot.base ? ` ב${slot.base.name}` : '';
  const ask = `איפה כדאי לחפש לינה ל${formatNights(slot.nights)}${where}? המלץ לי על אזורים.`;
  // The areas picked to search in (several can be picked together), and the places already closed.
  const areas = slot.stays.filter((s) => !s.booked);
  const area = areas[0] ?? null;
  const booked = slot.stays.filter((s) => s.booked);
  // Closed places that were taken out: one tap brings them back.
  const removed = Object.values(trip.stays).filter((s) => s.booked && s.status === 'suggested' && s.nights.some((n) => slot.nights.includes(n)));
  const todo = slots.find((s) => s !== slot && (s.status === 'open' || s.status === 'area'));
  const onward = todo ? { label: `ל${formatNights(todo.nights)}`, go: () => goToStage('lodging', todo.id) } : { label: 'לאטרקציות', go: () => goToStage('attractions') };
  const askAi = () => (briefFor(trip, slot.id) ? void send(ask) : openLodgingForm(ask));
  const options = Object.values(trip.stays).filter(
    (s) => s.status === 'suggested' && !s.booked && s.nights.some((n) => slot.nights.includes(n)),
  );
  const firstDay = trip.days[slot.id - 1];
  const previous = slots[slots.indexOf(slot) - 1];
  const canMerge = firstDay.nightSeparate && previous && sameBase(previous.base, slot.base);
  const open = slots.filter((s) => s.status === 'open' || s.status === 'area' || s.status === 'no_base').length;
  const usable = slot.status !== 'skipped' && slot.status !== 'no_base';
  // One step on the screen. It follows the state of the slot until the user picks a step, and again on another slot.
  const settled = booked.length > 0 && (slot.status === 'closed' || slot.status === 'review');
  const natural: LodgingStep = settled ? 3 : area ? 2 : 1;
  const step = picked && picked.key === `${slot.id}:${natural}` ? picked.step : natural;
  const go = (n: LodgingStep) => setPicked({ key: `${slot.id}:${natural}`, step: n });

  return (
    <Panel
      title="לינה"
      hint={open ? `משבצת אחת בכל פעם · נשארו ${open}` : 'כל הלילות סגורים'}
      actions={
        <>
          <button
            onClick={() => openLodgingForm('')}
            className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium text-ink-500 transition hover:bg-white hover:text-ink-900"
            title="תקציב, סגנון ודברים שחשובים לכם, לכל הטיול"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> העדפות
          </button>
          <NextButton to="attractions" />
        </>
      }
    >
      {/* The slots: consecutive nights in the same base are one decision. Their tools sit at the end of the row. */}
      <div className="flex items-center gap-2 max-md:flex-wrap">
        <div className="scroll-soft -mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-1 max-md:basis-full">
          {slots.map((s) => (
            <SlotChip key={s.id} slot={s} active={s === slot} onClick={() => goToStage('lodging', s.id)} />
          ))}
        </div>
        {slot.nights.length > 1 && slot.status !== 'skipped' && (
          <ToolButton
            icon={Split}
            onClick={() => slot.nights.slice(1).forEach((n) => dispatch({ type: 'set_night', day: n, separate: true }))}
          >
            פצל ללילות נפרדים
          </ToolButton>
        )}
        {canMerge && (
          <ToolButton icon={Merge} onClick={() => dispatch({ type: 'set_night', day: slot.id, separate: false })}>
            אחד עם הקודמים
          </ToolButton>
        )}
        <ToolButton
          icon={Ban}
          onClick={() => slot.nights.forEach((n) => dispatch({ type: 'set_night', day: n, skipped: slot.status !== 'skipped' }))}
        >
          {slot.status === 'skipped' ? 'כן צריך לינה' : 'לא צריך לינה'}
        </ToolButton>
      </div>

      {slot.status === 'no_base' ? (
        <div className={`${CARD} mt-2 flex items-center gap-3 text-sm text-ink-700`}>
          <span className="flex-1">לינה נסגרת לפי האזור של כל יום. קבעו קודם איפה נמצאים בימים האלה.</span>
          <button onClick={() => goToStage('skeleton')} className="rounded-full bg-sand-100 px-3.5 py-2 text-[13px] font-semibold hover:bg-sand-200">
            לשלד הטיול
          </button>
        </div>
      ) : slot.status === 'skipped' ? (
        <div className={`${CARD} mt-2 text-sm text-ink-700`}>סימנתם שלא צריך לינה ב{formatNights(slot.nights)}.</div>
      ) : (
        usable && (
          <div className="mt-2">
            <div className="flex flex-wrap items-center gap-1.5 px-0.5" role="tablist" aria-label="השלבים של סגירת לינה">
              {!(settled && step === 3) ? (
                <>
                  <StepTab n={1} on={step === 1} done={Boolean(area) || booked.length > 0} onClick={() => go(1)}>
                    {areas.length > 1 ? `איפה מחפשים · ${areas.length} אזורים` : area ? `איפה מחפשים · ${area.name}` : 'איפה מחפשים'}
                  </StepTab>
                  <StepTab n={2} on={step === 2} onClick={() => go(2)}>
                    חיפוש באתרים
                  </StepTab>
                  <StepTab n={3} on={step === 3} done={slot.status === 'closed'} onClick={() => go(3)}>
                    סגרתי מקום
                  </StepTab>
                </>
              ) : (
                <ToolButton icon={Search} onClick={() => go(1)}>
                  לחפש מקום אחר
                </ToolButton>
              )}
              <div className="flex-1" />
              {step === 1 && (
                <AskButton color={STAY_COLOR} onClick={askAi}>
                  {options.length || area ? 'עוד אזורים' : 'המלץ לי על אזורים'}
                </AskButton>
              )}
            </div>
            <div key={step} className="animate-stage mt-1.5">
              {step === 1 && (
                <div className="scroll-soft -mx-1 flex gap-3 overflow-x-auto px-1 pt-1 pb-2">
                  {/* First in the row: it is the one card that comes from the user's own plan. */}
                  <HubCard slot={slot} />
                  {areas.map((s) => (
                    <StaySuggestionCard key={s.id} stay={s} base={slot.base} />
                  ))}
                  {options.map((s) => (
                    <StaySuggestionCard key={s.id} stay={s} nights={slot.nights} base={slot.base} />
                  ))}
                  {!area && !options.length && (
                    <div className="flex min-w-[260px] flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-sand-300 p-5 text-center">
                      <MapPin className="h-5 w-5" style={{ color: STAY_COLOR }} />
                      <div className="mt-1.5 text-[14px] font-bold text-ink-900">{slot.base?.name} והסביבה</div>
                      <p className="mt-1 max-w-[380px] text-[13px] leading-snug text-ink-500">EasyTrip ימליץ על כמה אזורים, עם היתרון והחיסרון של כל אחד. אפשר גם לחפש בכל האזור.</p>
                      <button onClick={() => go(2)} className="mt-2.5 rounded-full px-4 py-1.5 text-[13px] font-semibold" style={{ background: STAY_TINT, color: STAY_COLOR }}>
                        לחפש בכל האזור
                      </button>
                    </div>
                  )}
                  <OwnAreaCard slot={slot} />
                </div>
              )}
              {step === 2 && <SiteSearchCard slot={slot} areas={areas} onFound={() => go(3)} />}
              {step === 3 && (
                <div className="scroll-soft -mx-1 flex gap-3 overflow-x-auto px-1 pt-1 pb-2">
                  {booked.map((s) => (
                    <StaySuggestionCard key={s.id} stay={s} onward={onward} />
                  ))}
                  {slot.status !== 'closed' && slot.status !== 'review' && <BookedCard slot={slot} />}
                  {removed.length > 0 && slot.status !== 'closed' && (
                    <div className="flex w-[220px] shrink-0 flex-col gap-2 rounded-2xl border border-dashed border-sand-300 p-3">
                      <div className="text-[13px] font-bold text-ink-900">הוסרו מהטיול</div>
                      {removed.map((s) => (
                        <div key={s.id} className="flex items-center gap-2 text-[13px]">
                          <bdi className="min-w-0 flex-1 truncate text-ink-700" title={s.name}>{s.name}</bdi>
                          <button onClick={() => dispatch({ type: 'choose_stay', stayId: s.id, nights: s.nights })} className="shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: STAY_TINT, color: STAY_COLOR }}>
                            להחזיר
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )
      )}
    </Panel>
  );
}

/** One of the three steps of closing a slot: where to look, searching on the sites, the place that was closed. */
function StepTab(props: { n: number; on: boolean; done?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      role="tab"
      aria-selected={props.on}
      onClick={props.onClick}
      className={`flex max-w-[260px] items-center gap-1.5 rounded-full py-1 ps-1 pe-3 text-[13px] font-semibold transition ${props.on ? 'bg-white text-ink-900 shadow-sm ring-1 ring-sand-200' : 'text-ink-500 hover:bg-white/70 hover:text-ink-900'}`}
    >
      <span
        className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full text-[12px] font-bold"
        style={props.done || props.on ? { background: STAY_COLOR, color: '#fff' } : { background: STAY_TINT, color: STAY_COLOR }}
      >
        {props.done && !props.on ? <Check className="h-3 w-3" strokeWidth={3} /> : props.n}
      </span>
      <span className="truncate">{props.children}</span>
    </button>
  );
}

function SlotChip({ slot, active, onClick }: { slot: LodgingSlot; active: boolean; onClick: () => void }) {
  const done = slot.status === 'closed';
  const Icon = done ? Check : slot.status === 'review' ? AlertTriangle : slot.status === 'skipped' ? Ban : slot.status === 'area' ? Search : MoonStar;
  const picked = slot.stays.find((s) => (done ? s.booked : !s.booked));
  const searching = slot.stays.filter((s) => !s.booked).length;
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex shrink-0 items-center gap-2 rounded-2xl py-1.5 ps-2 pe-3 text-start transition ${
        active ? 'bg-white shadow-card ring-2' : 'bg-white/60 ring-1 ring-sand-200 hover:bg-white'
      }`}
      style={active ? ({ '--tw-ring-color': STAY_COLOR } as React.CSSProperties) : undefined}
    >
      <span
        className="grid h-7 w-7 place-items-center rounded-full"
        style={
          done
            ? { background: STAY_COLOR, color: '#fff' }
            : slot.status === 'review'
              ? { background: '#fde0d5', color: '#d95a34' }
              : { background: STAY_TINT, color: STAY_COLOR }
        }
      >
        <Icon className="h-3.5 w-3.5" strokeWidth={2.5} />
      </span>
      <span>
        <span className="block text-xs leading-tight font-bold text-ink-900">
          {formatNights(slot.nights)}
          {slot.base ? ` · ${slot.base.name}` : ''}
        </span>
        <span className="block text-[12px] leading-tight text-ink-500">
          {(done || slot.status === 'area') && picked ? (done ? `${SLOT_TEXT.closed} · ${picked.name}` : searching > 1 ? `מחפשים ב-${searching} אזורים` : `מחפשים ב${picked.name}`) : SLOT_TEXT[slot.status]}
        </span>
      </span>
    </button>
  );
}

function ToolButton({ icon: Icon, onClick, children, disabled }: { icon: typeof Split; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-ink-500 transition hover:bg-white hover:text-ink-900 disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <Icon className="h-3.5 w-3.5" /> {children}
    </button>
  );
}

/** Searching on the sites themselves: pick a site, and it opens filtered by the preferences set here. */
function SiteSearchCard({ slot, areas, onFound }: { slot: LodgingSlot; areas: Stay[]; onFound: () => void }) {
  const trip = useApp((s) => s.trip);
  const outlines = useApp((s) => s.outlines);
  const area = areas[0] ?? null;
  const { openLodgingForm, dispatch } = useApp.getState();
  const own = Boolean(trip.slotBriefs[slot.id]);
  const brief = briefFor(trip, slot.id);
  if (!slot.base) return null;
  // An area picked from the recommendations takes the place of the base as where to search.
  const where = areas.length > 1 ? `${areas.length} האזורים שבחרתם` : (area?.name ?? slot.base.name);
  const links =
    areas.length > 1
      ? multiAreaLinks(areas, areas.map((a) => searchBox(a, outlines[a.id])), slot.base.searchArea, slot.nights, trip)
      : siteLinks(area?.searchArea ?? slot.base.searchArea, slot.nights, trip, area?.custom ? undefined : area?.style, area, area && !area.approximate ? searchBox(area, outlines[area.id]) : baseBox(slot.base));
  const budget = brief && brief.budget !== 'any' ? BUDGETS.find((b) => b.id === brief.budget)?.label : null;
  const filters = [
    brief?.styles.map((id) => STAY_STYLE[id].label).join(', '),
    budget && `${budget} ללילה`,
    ...NEEDS.filter((n) => brief?.needs.includes(n.id)).map((n) => n.label),
    ...(brief?.customNeeds ?? []),
  ].filter(Boolean);
  const several = lodgingSlots(trip).length > 1;
  const edit = 'rounded-full px-2 py-0.5 text-[12px] font-semibold text-ink-500 ring-1 ring-sand-300 transition hover:text-ink-900';
  return (
    <div className="mt-1 mb-2 flex gap-6 rounded-2xl bg-white p-4 shadow-card ring-1 ring-sand-200 @max-[1000px]:flex-col @max-[1000px]:gap-3">
      <div className="w-[300px] shrink-0 @max-[1000px]:w-full">
      <p className="text-[12px] leading-snug text-ink-500">
        האתר נפתח על <b className="font-semibold text-ink-900">{where}</b>, עם {trip.startDate ? 'התאריכים, הנוסעים' : 'הנוסעים'} והסינון:
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {areas.map((a) => (
          <button
            key={a.id}
            onClick={() => dispatch({ type: 'unchoose_stay', stayIds: [a.id] })}
            title="להוריד את האזור הזה מהחיפוש"
            className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold text-white"
            style={{ background: STAY_COLOR }}
          >
            {areas.length > 1 ? a.name : `אזור: ${a.name}`} <X className="h-2.5 w-2.5" strokeWidth={3} />
          </button>
        ))}
        {filters.length ? (
          filters.map((f) => (
            <span key={f} className="rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ background: STAY_TINT, color: STAY_COLOR }}>
              {f}
            </span>
          ))
        ) : (
          <span className="text-[12px] text-ink-400">{brief ? 'בלי סינון מיוחד' : 'עוד לא הוגדר סינון'} · ב-Booking תמיד: ציון אורחים 8+</span>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <button onClick={() => openLodgingForm('', several && own ? slot.id : undefined)} className={edit}>
          {brief ? 'שנה סינון' : 'הגדר סינון'}
        </button>
        {several && !own && brief && (
          <button onClick={() => openLodgingForm('', slot.id)} className={edit} title="תקציב, סגנון ודרישות שונים רק למשבצת הזו">
            אחר ללילות האלה
          </button>
        )}
        {own && (
          <button
            onClick={() => dispatch({ type: 'set_slot_brief', night: slot.id, brief: null })}
            title="לחזור להעדפות הכלליות של הטיול"
            className="flex items-center gap-1 rounded-full bg-ink-900 px-2 py-0.5 text-[12px] font-semibold text-white"
          >
            מותאם ללילות האלה <X className="h-2.5 w-2.5" strokeWidth={3} />
          </button>
        )}
      </div>
      <button onClick={onFound} className="mt-3 flex items-center gap-1 text-[13px] font-semibold hover:underline" style={{ color: STAY_COLOR }}>
        מצאתם והזמנתם? הוסיפו את המקום <ArrowLeft className="h-3.5 w-3.5" />
      </button>
      </div>
      <div className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(190px,1fr))] content-start gap-2">
        {links.map((l) => (
          <a
            key={l.site + l.label}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            className="flex items-center gap-2 rounded-xl bg-sand-100 px-3.5 py-2.5 text-ink-900 transition hover:bg-sand-200"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] leading-tight font-bold">{l.site}</span>
              <span className="block truncate text-[12px] text-ink-500">{l.label}</span>
            </span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-ink-400" />
          </a>
        ))}
      </div>
    </div>
  );
}

/** An area of the user's own: a quarter or a neighbourhood typed by name. A framed area comes from the map. */
/** Days were filled before lodging: the stops themselves show where it is good to sleep. */
function HubCard({ slot }: { slot: LodgingSlot }) {
  const trip = useApp((s) => s.trip);
  const { dispatch } = useApp.getState();
  const hub = slot.status === 'closed' ? null : stopsHub(trip, slot.nights, slot.base);
  const NAME = 'סביב התחנות שלכם';
  if (!hub || !slot.base || slot.stays.some((s) => s.name === NAME)) return null;
  const dLat = hub.radiusKm / 110.574;
  const dLng = hub.radiusKm / (111.32 * Math.cos((hub.lat * Math.PI) / 180));
  const bounds = { north: hub.lat + dLat, south: hub.lat - dLat, east: hub.lng + dLng, west: hub.lng - dLng };
  const corners = [{ lat: bounds.north, lng: bounds.east }, { lat: bounds.south, lng: bounds.west }];
  const days = hub.days.length === 1 ? `יום ${hub.days[0]}` : `ימים ${hub.days[0]}–${hub.days[hub.days.length - 1]}`;
  const search = () => {
    const stay: Stay = {
      id: `s_${Math.random().toString(36).slice(2, 10)}`,
      name: NAME,
      searchArea: slot.base!.searchArea,
      style: briefFor(trip, slot.id)?.styles[0] ?? 'apartment',
      budget: null,
      description: `האזור שבו מתרכזות התחנות של ${days}. Airbnb נפתח בדיוק בתוכו, ו-Booking סביב המרכז שלו.`,
      nights: slot.nights,
      lat: hub.lat,
      lng: hub.lng,
      imageUrl: null,
      status: 'suggested',
      bounds,
      custom: true,
    };
    dispatch({ type: 'show_stays', stays: [stay], replace: false });
    dispatch({ type: 'choose_stay', stayId: stay.id, nights: slot.nights });
    dispatch({ type: 'focus_map', points: corners });
  };
  return (
    <div className="flex w-[250px] shrink-0 flex-col rounded-2xl bg-white p-3.5 shadow-card ring-1 ring-sand-200" style={{ borderTop: `3px solid ${STAY_COLOR}` }}>
      <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink-900">
        <MapPin className="h-4 w-4" style={{ color: STAY_COLOR }} /> קרוב לתחנות שלכם
      </div>
      <p className="mt-1.5 text-[12px] leading-snug text-ink-700">
        {hub.stops} התחנות של {days} מתרכזות כ-{hub.fromBaseKm} ק״מ ממרכז {slot.base.name}. לינה לידן קרובה לכל תחנה בכ-{hub.nearerKm} ק״מ בממוצע.
      </p>
      <p className="mt-1 text-[12px] leading-snug text-ink-500">זו נקודת האמצע של התחנות. בדקו במפה שזה אזור שנעים לישון בו.</p>
      <div className="mt-auto flex gap-1.5 pt-2.5">
        <button onClick={search} className="flex-1 rounded-full px-3 py-1.5 text-[13px] font-semibold text-white transition hover:opacity-90" style={{ background: STAY_COLOR }}>
          חפש לינה באזור הזה
        </button>
        <button onClick={() => dispatch({ type: 'focus_map', points: corners })} className="rounded-full bg-sand-100 px-3 py-1.5 text-[13px] font-semibold text-ink-700 transition hover:bg-sand-200">
          הצג במפה
        </button>
      </div>
    </div>
  );
}

function OwnAreaCard({ slot }: { slot: LodgingSlot }) {
  const trip = useApp((s) => s.trip);
  const dispatch = useApp((s) => s.dispatch);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    const name = text.trim();
    if (!name || busy || !slot.base) return;
    setBusy(true);
    const found = await locateBase(name, slot.base.searchArea);
    setBusy(false);
    // Found far from the base: a namesake somewhere else, so it counts as not found.
    const near =
      found.lat != null && found.lng != null && slot.base.lat != null && slot.base.lng != null
        ? haversineKm({ lat: found.lat, lng: found.lng }, { lat: slot.base.lat, lng: slot.base.lng }) <= 80
        : found.lat != null;
    const stay: Stay = {
      id: `s_${Math.random().toString(36).slice(2, 10)}`,
      name,
      searchArea: near ? found.searchArea : `${name}, ${slot.base.searchArea}`,
      style: briefFor(trip, slot.id)?.styles[0] ?? 'hotel',
      budget: null,
      description: near
        ? 'אזור שהוספתם בעצמכם.'
        : 'האזור לא אותר במפה. ייתכן שהאתר לא יכיר את השם וייפתח על כל העיר: בדקו שם, או סמנו את האזור במפה.',
      nights: slot.nights,
      lat: near ? found.lat! : (slot.base.lat ?? 0),
      lng: near ? found.lng! : (slot.base.lng ?? 0),
      imageUrl: null,
      status: 'suggested',
      approximate: !near,
      custom: true,
    };
    dispatch({ type: 'show_stays', stays: [stay], replace: false });
    dispatch({ type: 'choose_stay', stayId: stay.id, nights: slot.nights });
    if (near) dispatch({ type: 'focus_map', points: [{ lat: stay.lat, lng: stay.lng }] });
    setText('');
  };

  return (
    <div className="flex w-[216px] shrink-0 flex-col gap-1.5 rounded-2xl border border-dashed border-sand-300 p-3">
      <div className="text-[13px] font-bold text-ink-900">אזור משלי</div>
      <p className="text-[12px] leading-snug text-ink-500">רובע, שכונה או כפר שאתם כבר יודעים שתרצו.</p>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && void add()}
        placeholder="למשל: הרובע היהודי"
        aria-label="אזור משלי לחיפוש לינה"
        className={INPUT}
        dir="auto"
      />
      <p className="text-[12px] leading-snug text-ink-400 short:hidden">אין לאזור שם? התקרבו אליו במפה ולחצו "לחפש לינה באזור שבמפה".</p>
      <button
        onClick={() => void add()}
        disabled={!text.trim() || busy}
        className="mt-auto rounded-xl py-2 text-[13px] font-semibold transition hover:brightness-95 disabled:opacity-40"
        style={{ background: STAY_TINT, color: STAY_COLOR }}
      >
        {busy ? 'מאתר…' : 'לחפש שם'}
      </button>
    </div>
  );
}

/** "I closed a place": a link, an address or a name puts the place on the map and into the slot's nights. */
function BookedCard({ slot }: { slot: LodgingSlot }) {
  const dispatch = useApp((s) => s.dispatch);
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<Currency>('EUR');
  const [state, setState] = useState<'idle' | 'saving' | 'need_name' | 'failed'>('idle');
  const link = linkIn(text);
  const isLink = link !== null;

  const add = async () => {
    const q = link ?? text.trim();
    if (!q || state === 'saving') return;
    setState('saving');
    const base = slot.base;
    const found = await findLodging(q, base?.searchArea ?? null, base);
    if (!found) return setState('failed');
    // A full address typed in one go: the name is what comes before the first comma, the address stays in the description.
    const typedName = !isLink && q.includes(',') ? q.split(',')[0].trim() : '';
    const title = name.trim() || (typedName.length >= 2 && found.name === q ? typedName : found.name);
    // A link that does not say what the place is called: ask once, keep everything else.
    if (!title) return setState('need_name');
    const located = found.lat != null && found.lng != null;
    const stay: Stay = {
      id: `s_${Math.random().toString(36).slice(2, 10)}`,
      name: title,
      searchArea: base?.searchArea ?? title,
      style: found.kind ?? 'hotel',
      budget: null,
      description: title !== q && !isLink && found.name === q ? `${q}. מקום שסגרתם בעצמכם.` : 'מקום שסגרתם בעצמכם.',
      nights: slot.nights,
      lat: found.lat ?? base?.lat ?? 0,
      lng: found.lng ?? base?.lng ?? 0,
      imageUrl: found.imageUrl,
      status: 'suggested',
      booked: true,
      url: found.url,
      approximate: !located,
      streetLevel: Boolean(found.streetLevel),
      address: !isLink && q.includes(',') && /\d/.test(q) ? q : (found.address ?? null),
      price: Number(amount) > 0 ? { amount: Number(amount), currency } : null,
    };
    dispatch({ type: 'show_stays', stays: [stay], replace: false });
    dispatch({ type: 'choose_stay', stayId: stay.id, nights: slot.nights });
    if (located) dispatch({ type: 'focus_map', points: [{ lat: stay.lat, lng: stay.lng }] });
    setText('');
    setName('');
    setAmount('');
    setState('idle');
  };

  return (
    <div className="flex w-full max-w-[560px] shrink-0 flex-col gap-2 rounded-2xl bg-white p-4 shadow-card ring-1 ring-sand-200">
      <p className="text-[13px] leading-snug text-ink-700">מצאתם והזמנתם? הוסיפו את המקום, והוא ייכנס למפה ול{formatNights(slot.nights)}.</p>
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setState('idle');
        }}
        onKeyDown={(e) => e.key === 'Enter' && void add()}
        placeholder="קישור, כתובת או שם המקום"
        aria-label="קישור, כתובת או שם של מקום הלינה"
        className={INPUT}
        dir="auto"
      />
      {(state === 'need_name' || (isLink && name)) && (
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
          placeholder="איך לקרוא למקום?"
          aria-label="שם המקום"
          autoFocus
          className={INPUT}
        />
      )}
      <PriceField amount={amount} currency={currency} onAmount={setAmount} onCurrency={setCurrency} />
      <ul className="space-y-0.5 text-[12px] leading-snug text-ink-400 short:hidden">
        {state === 'need_name' ? (
          <li className="text-coral-600">הקישור לא כולל את שם המקום. תנו לו שם קצר.</li>
        ) : state === 'failed' ? (
          <li className="text-coral-600">לא הצלחתי לבדוק את זה כרגע. נסו שוב.</li>
        ) : (
          <>
            <li>קישור מ-Airbnb מביא גם שם ותמונה.</li>
            <li>כתובת מלאה באנגלית נותנת את המיקום המדויק ביותר.</li>
            <li>המחיר לא חובה. הוא נכנס לסיכום עלות הלינה.</li>
          </>
        )}
      </ul>
      <button
        onClick={() => void add()}
        disabled={!text.trim() || state === 'saving' || (state === 'need_name' && !name.trim())}
        className="mt-auto flex items-center justify-center gap-1.5 rounded-xl py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
        style={{ background: STAY_COLOR }}
      >
        <Plus className="h-4 w-4" /> {state === 'saving' ? 'מאתר…' : `הוסף ל${formatNights(slot.nights)}`}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Summary: what is still open
// ---------------------------------------------------------------------------

/** Hands the trip to the browser as a calendar file. Nothing leaves the computer. */
function saveCalendar(trip: Trip) {
  const url = URL.createObjectURL(new Blob([calendarFile(trip, new Date())], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(trip.title || trip.destination || 'trip', 'ics');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SummaryStage() {
  const trip = useApp((s) => s.trip);
  const { goToStage, closeOpen } = useApp.getState();
  const items = openItems(trip);
  const cost = lodgingCost(trip);
  // Prices in several currencies: one rough total, so the number can be compared with a budget.
  const rates = useRates(cost.totals.length > 1);
  const total = rates && cost.totals.length > 1 ? totalIn(cost.totals, rates) : null;
  // A search hit in the arrangements or in the diary opens its tab.
  const wanted = useSearchUi((s) => s.summaryTab);
  const [tab, setTab] = useState<'open' | 'logistics' | 'diary'>(wanted ?? 'open');
  useEffect(() => {
    if (!wanted) return;
    setTab(wanted);
    useSearchUi.setState({ summaryTab: null });
  }, [wanted]);
  const [exporting, setExporting] = useState(false);
  const tabs = [
    { id: 'open' as const, label: 'סקירה' },
    { id: 'logistics' as const, label: `לוגיסטיקה${trip.logistics.length ? ` · ${trip.logistics.length}` : ''}` },
    { id: 'diary' as const, label: 'יומן מסע' },
  ];

  return (
    <Panel
      title="סיכום"
      hint={items.length === 1 ? 'נשאר דבר אחד פתוח' : items.length ? `נשארו ${items.length} דברים פתוחים` : 'הכול סגור'}
      actions={
        <>
          <ToolButton icon={FileInput} onClick={() => useImportUi.getState().show()}>ייבוא הזמנות</ToolButton>
          {trip.days.length > 0 && (
            <>
              <ToolButton icon={CalendarRange} onClick={() => useWeekUi.getState().show()}>לוח שבועי</ToolButton>
              <ToolButton icon={FileDown} onClick={() => setExporting(true)}>ייצוא ל-PDF</ToolButton>
              <span title={trip.startDate ? 'קובץ לוח שנה (ICS) שנפתח ב-Google Calendar, ב-Apple וב-Outlook: טיסות, לינות, הימים וזמני שבת' : 'כדי לייצא ללוח השנה צריך תאריך מדויק לטיול'}>
                <ToolButton icon={CalendarPlus} disabled={!trip.startDate} onClick={() => saveCalendar(trip)}>ללוח השנה</ToolButton>
              </span>
            </>
          )}
          {items.length > 0 && <AskButton onClick={() => closeOpen()}>עזור לי לסגור</AskButton>}
        </>
      }
    >
      <div className="mb-2 flex gap-1" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-full px-3 py-1 text-[13px] font-semibold transition ${tab === t.id ? 'bg-brand-600 text-white' : 'bg-white text-ink-600 ring-1 ring-sand-200 hover:ring-ink-300'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'logistics' && <LogisticsPanel />}
      {tab === 'diary' && <DiaryPanel />}
      {tab === 'open' && <BudgetButton />}
      {tab === 'open' && <SummaryOverview items={items} />}
      {tab === 'open' && cost.totals.length > 0 && (
        <button
          onClick={() => goToStage('lodging')}
          className="mb-2 flex w-full items-center gap-3 rounded-2xl bg-white px-4 py-2.5 text-start shadow-card ring-1 ring-sand-200 transition hover:ring-ink-300"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: STAY_TINT, color: STAY_COLOR }}>
            <BedDouble className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] leading-tight font-semibold text-ink-400">עלות הלינה שנסגרה</span>
            <span className="block text-[15px] leading-tight font-bold text-ink-900">
              {cost.totals.length ? cost.totals.map((t) => formatPrice(t.amount, t.currency)).join(' + ') : 'עוד לא נרשם מחיר'}
            </span>
            {total && rates && (
              <span className="mt-0.5 block text-[12px] leading-tight text-ink-500">
                בערך {formatPrice(total.amount, total.currency)} בסך הכול · לפי שער יציג מ-{ltr(rates.date.split('-').reverse().join('.'))}
              </span>
            )}
          </span>
          {cost.unpriced > 0 && cost.totals.length > 0 && (
            <span className="shrink-0 text-xs text-coral-600">
              {cost.unpriced === 1 ? 'מקום אחד בלי מחיר' : `${cost.unpriced} מקומות בלי מחיר`}
            </span>
          )}
        </button>
      )}
      {exporting && (
        <Suspense fallback={null}>
          <PdfExport onClose={() => setExporting(false)} />
        </Suspense>
      )}
    </Panel>
  );
}
