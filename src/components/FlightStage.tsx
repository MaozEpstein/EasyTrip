import { ArrowLeft, ExternalLink, Flame, Plane, PlaneLanding, PlaneTakeoff, Sparkles, TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { airportByCode, airportLabel, findAirports, type Airport } from '../../shared/airports';
import { AIRLINE_SITES, fmt, flightIssues, flightSites } from '../../shared/flights';
import { exactClock as clock, STAGES } from '../../shared/plan';
import type { DayBase, FlightLeg } from '../../shared/types';
import { FareScoutButton } from './FareScout';
import { useFlightWindows, type WindowRow } from '../lib/flightWindows';
import { locateBase, useApp } from '../store';

const FIELD = 'h-9 w-full rounded-lg bg-sand-50 px-2.5 text-[13px] text-ink-900 ring-1 ring-sand-200 outline-none focus:ring-brand-400';
const CARD = 'rounded-2xl bg-white p-4 shadow-card ring-1 ring-sand-200';

const baseOf = (a: Airport): DayBase => ({ name: airportLabel(a), searchArea: `${a.name} Airport`, lat: a.lat, lng: a.lng });

/** The flight stage: the two flights, what does not fit, when Shabbat gets in the way, and where to search. */
export function FlightStage() {
  const trip = useApp((s) => s.trip);
  const goToStage = useApp((s) => s.goToStage);
  const issues = flightIssues(trip);
  const { dispatch } = useApp.getState();
  const next = STAGES.find((s) => s.id === 'frame')!.label;

  return (
    <section>
      <div className="flex min-h-9 items-center gap-2.5 px-1">
        <h2 className="shrink-0 text-[15px] font-bold">טיסה</h2>
        <span className="min-w-0 truncate text-xs text-ink-500">כל מה שמולא כאן מזין את שאר התכנון: תאריך, שעות הגעה והמראה, ושבת</span>
        <div className="flex-1" />
        <FareScoutButton />
        <button onClick={() => goToStage('frame')} className="flex shrink-0 items-center gap-1.5 rounded-full bg-ink-900 px-3.5 py-1.5 text-[13px] font-semibold text-white transition hover:bg-ink-700">
          המשך ל{next} <ArrowLeft className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2 space-y-2.5">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-2.5">
          <LegCard leg="out" />
          <LegCard leg="back" />
        </div>

        {issues.map((i, k) => (
          <div key={k} className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[13px] leading-snug text-amber-900 ring-1 ring-amber-200/70">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <span className="flex-1">{i.text}</span>
            {i.fixStart && (
              <button onClick={() => dispatch({ type: 'set_trip', startDate: i.fixStart })} className="shrink-0 rounded-full bg-white px-3 py-1 text-[12px] font-semibold text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100">
                התחל ב-{fmt(i.fixStart)}
              </button>
            )}
            {i.fixDays && (
              <button onClick={() => dispatch({ type: 'set_trip', daysCount: i.fixDays })} className="shrink-0 rounded-full bg-white px-3 py-1 text-[12px] font-semibold text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100">
                התאם ל-{i.fixDays} ימים
              </button>
            )}
          </div>
        ))}

        <ShabbatWindows />
        <Search />
        <Paste />
      </div>
    </section>
  );
}

function LegCard({ leg }: { leg: 'out' | 'back' }) {
  const f = useApp((s) => s.trip.flights[leg]);
  const trip = useApp((s) => s.trip);
  const { dispatch } = useApp.getState();
  const out = leg === 'out';
  const set = (patch: Partial<FlightLeg>) => dispatch({ type: 'set_flight', leg, patch });
  const Icon = out ? PlaneTakeoff : PlaneLanding;

  // The airport of the trip itself (where it lands, or leaves from) also becomes the arrival or departure of the plan.
  const tripSide = async (text: string, code: string | null) => {
    const picked = airportByCode(code);
    const base = picked ? baseOf(picked) : text ? await locateBase(text, null) : null;
    dispatch({ type: 'set_endpoints', ...(out ? { arrival: base } : { departure: base }) });
  };
  const pickFrom = (a: Airport | null, text: string) => {
    set({ fromName: a ? airportLabel(a) : text, fromCode: a?.code ?? null });
    if (out) {
      if (!trip.origin) dispatch({ type: 'set_trip', origin: a ? a.he.split('|')[0] : text });
      // The way back ends where the way there began.
      const b = trip.flights.back;
      if (!b.toName && a) dispatch({ type: 'set_flight', leg: 'back', patch: { toName: airportLabel(a), toCode: a.code } });
    } else void tripSide(text, a?.code ?? null);
  };
  const pickTo = (a: Airport | null, text: string) => {
    set({ toName: a ? airportLabel(a) : text, toCode: a?.code ?? null });
    if (out) {
      void tripSide(text, a?.code ?? null);
      const b = trip.flights.back;
      if (!b.fromName && a) {
        dispatch({ type: 'set_flight', leg: 'back', patch: { fromName: airportLabel(a), fromCode: a.code } });
        dispatch({ type: 'set_endpoints', departure: baseOf(a) });
      }
    }
  };

  return (
    <div className={CARD}>
      <div className="mb-2.5 flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-50 text-brand-600">
          <Icon className="h-4 w-4" />
        </span>
        <h3 className="text-[14px] font-bold">{out ? 'טיסה הלוך' : 'טיסה חזור'}</h3>
        {f.unverified && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[12px] font-semibold text-amber-800" title="הפרטים נקראו מכרטיס שהודבק. כדאי לעבור עליהם. כל שינוי ידני מוריד את הסימון.">
            נקרא מהכרטיס, כדאי לוודא
          </span>
        )}
        <div className="flex-1" />
        <label className="flex cursor-pointer items-center gap-1.5 text-[13px] text-ink-600">
          <input type="checkbox" checked={f.booked} onChange={(e) => set({ booked: e.target.checked })} className="accent-brand-600" /> הוזמנה
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2 max-md:grid-cols-1">
        <Labeled label="מ">
          <AirportField name={f.fromName} onPick={pickFrom} />
        </Labeled>
        <Labeled label="אל">
          <AirportField name={f.toName} onPick={pickTo} />
        </Labeled>
        <Labeled label="תאריך המראה">
          <input type="date" value={f.date ?? ''} onChange={(e) => set({ date: e.target.value || null })} className={FIELD} />
        </Labeled>
        <div className="grid grid-cols-2 gap-2">
          <Labeled label="שעת המראה">
            <input type="time" value={f.departTime ?? ''} onChange={(e) => set({ departTime: e.target.value || null })} className={FIELD} />
          </Labeled>
          <Labeled label="שעת נחיתה">
            <input type="time" value={f.arriveTime ?? ''} onChange={(e) => set({ arriveTime: e.target.value || null })} className={FIELD} />
          </Labeled>
        </div>
        <Labeled label="הנחיתה">
          <select value={f.arriveDayOffset} onChange={(e) => set({ arriveDayOffset: Number(e.target.value) as 0 | 1 | 2 })} className={FIELD}>
            <option value={0}>באותו יום</option>
            <option value={1}>אחרי חצות (למחרת)</option>
            <option value={2}>יומיים אחרי</option>
          </select>
        </Labeled>
        <div className="grid grid-cols-2 gap-2">
          <Labeled label="חברה">
            <input value={f.airline} onChange={(e) => set({ airline: e.target.value })} maxLength={40} className={FIELD} />
          </Labeled>
          <Labeled label="מספר טיסה">
            <input value={f.number} onChange={(e) => set({ number: e.target.value })} maxLength={12} dir="ltr" placeholder="LY 123" className={FIELD} />
          </Labeled>
        </div>
      </div>
      <p className="mt-2 text-[12px] text-ink-400">השעות בשעון של שדה התעופה שבו הן קורות.{out ? ' הנחיתה היא תחילת יום 1.' : ' ההמראה היא סוף היום האחרון.'}</p>
    </div>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-0.5 block text-[12px] font-semibold text-ink-400">{label}</span>
      {children}
    </label>
  );
}

/** A box that suggests airports as one types (a city, a name, a code) and also keeps text that is not in the list. */
function AirportField({ name, onPick }: { name: string; onPick: (a: Airport | null, text: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const shown = text ?? name;
  const options = open && text !== null ? findAirports(text) : [];
  const done = useRef(false);
  return (
    <div className="relative">
      <input
        value={shown}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          done.current = false;
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // The list is clicked before the box loses focus is handled: give that click its turn.
          window.setTimeout(() => {
            setOpen(false);
            if (!done.current && text !== null && text.trim() !== name) onPick(null, text.trim());
            setText(null);
          }, 150);
        }}
        placeholder="עיר, שדה או קוד"
        maxLength={80}
        className={FIELD}
      />
      {options.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl bg-white py-1 shadow-float ring-1 ring-sand-200">
          {options.map((a) => (
            <li key={a.code}>
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  done.current = true;
                  onPick(a, airportLabel(a));
                  setText(null);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 px-2.5 py-1.5 text-start text-[13px] hover:bg-sand-50"
              >
                <Plane className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                <span className="truncate font-medium">{a.he.split('|')[0]}</span>
                <span className="truncate text-[12px] text-ink-400" dir="ltr">
                  {a.name} · {a.code}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });

function ShabbatWindows() {
  const trip = useApp((s) => s.trip);
  const { rows, state } = useFlightWindows(trip);
  if (state === 'off') return null;
  const note = (t: string) => <p className="text-[13px] text-ink-500">{t}</p>;
  return (
    <div className={CARD}>
      <h3 className="mb-1.5 flex items-center gap-2 text-[14px] font-bold">
        <Flame className="h-4 w-4 text-amber-500" /> שבת והטיסות
      </h3>
      {state === 'nodate' && note('בלי תאריך אי אפשר לדעת איפה נופלת שבת. מלאו תאריך המראה (או תאריך לטיול בשלב המסגרת).')}
      {state === 'noplace' && note('חסר שדה תעופה ביעד, כדי לדעת את שעות השבת שם.')}
      {state === 'loading' && note('בודק את שעות השבת בשני הקצוות…')}
      {state === 'failed' && note('לא הצלחתי להביא את שעות השבת עכשיו. נסו שוב בעוד רגע.')}
      {state === 'ready' && rows.length === 0 && note('לא נמצאה שבת או חג קרוב לתאריכי הטיסות.')}
      {state === 'ready' && (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <Row key={i} r={r} />
          ))}
          <p className="text-[12px] text-ink-400">כל שעה בשעון של המקום שלה. טיסה שמתחילה או נוחתת בין הכניסה ליציאה נופלת בשבת. מקור: Hebcal.</p>
        </div>
      )}
    </div>
  );
}

function Row({ r }: { r: WindowRow }) {
  const out = r.leg === 'out';
  const who = r.dest.name ?? 'שבת';
  const span = (s: { fromDate: string; fromMin: number; toDate: string; toMin: number }) => `${dayLabel(s.fromDate)} ${clock(s.fromMin)} – ${dayLabel(s.toDate)} ${clock(s.toMin)}`;
  // The take-off is at one end and the landing at the other.
  const takeoff = out ? r.origin : r.dest;
  const landing = out ? r.dest : r.origin;
  const avoid = (s: typeof r.dest | null, place: string) => (s ? `${place}: לפני ${clock(s.fromMin)} או אחרי ${clock(s.toMin)}` : null);
  const advice = [avoid(takeoff, 'להמריא'), avoid(landing, 'לנחות')].filter(Boolean).join(' · ');
  return (
    <div className="rounded-xl bg-sand-50 px-3 py-2 text-[13px] leading-snug ring-1 ring-sand-200">
      <div className="flex flex-wrap items-center gap-x-2 font-semibold text-ink-900">
        <span className="rounded-full bg-white px-2 py-0.5 text-[12px] text-ink-600 ring-1 ring-sand-200">{out ? 'סביב ההלוך' : 'סביב החזור'}</span>
        {who}
      </div>
      <div className="mt-1 text-ink-600">
        ביעד: {span(r.dest)}
        {r.origin && <> · במוצא: {span(r.origin)}</>}
      </div>
      {advice && <div className="mt-0.5 font-medium text-brand-700">כדאי: {advice}</div>}
      {!r.origin && <div className="mt-0.5 text-[12px] text-ink-400">הוסיפו שדה מוצא כדי לראות גם את הצד שלו.</div>}
    </div>
  );
}

function Search() {
  const trip = useApp((s) => s.trip);
  const sites = flightSites(trip);
  const filled = sites[0]?.filled;
  return (
    <div className={CARD}>
      <h3 className="mb-1.5 text-[14px] font-bold">איפה לחפש</h3>
      <p className="mb-2 text-[13px] text-ink-500">{filled ? 'החיפוש נפתח כבר עם המסלול והתאריכים שמילאתם.' : 'כדי שהחיפוש ייפתח מלא, בחרו שדות תעופה ותאריך המראה.'} הקישורים בלי חשבון ובלי מזהה מעקב.</p>
      <div className="flex flex-wrap gap-1.5">
        {sites.map((s) => (
          <Link key={s.id} href={s.url} primary={s.filled}>
            {s.label}
          </Link>
        ))}
      </div>
      <div className="mt-2.5 mb-1 text-[12px] font-semibold text-ink-400">אתרי חברות</div>
      <div className="flex flex-wrap gap-1.5">
        {AIRLINE_SITES.map((s) => (
          <Link key={s.label} href={s.url}>
            {s.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

function Link({ href, primary, children }: { href: string; primary?: boolean; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      referrerPolicy="no-referrer"
      className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition ${primary ? 'bg-brand-600 text-white hover:bg-brand-700' : 'bg-sand-100 text-ink-900 hover:bg-sand-200'}`}
    >
      {children} <ExternalLink className="h-3.5 w-3.5 opacity-70" />
    </a>
  );
}

function Paste() {
  const busy = useApp((s) => s.busy);
  const [text, setText] = useState('');
  const { send } = useApp.getState();
  return (
    <div className={CARD}>
      <h3 className="mb-1 flex items-center gap-2 text-[14px] font-bold">
        <Sparkles className="h-4 w-4 text-brand-600" /> יש כרטיס? הדביקו אותו
      </h3>
      <p className="mb-2 text-[13px] text-ink-500">הדביקו את הטקסט של הכרטיס או של מייל האישור. EasyTrip קורא ממנו את הטיסות וממלא את הכרטיסים למעלה, ומסמן אותם "נקרא מהכרטיס" כדי שתעברו עליהם. הטקסט נשלח לצ׳אט כמו כל הודעה, ולא נשמר.</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={6000}
        placeholder="הדביקו כאן את פרטי הטיסה"
        className="w-full resize-y rounded-lg bg-sand-50 px-2.5 py-2 text-[13px] text-ink-900 ring-1 ring-sand-200 outline-none focus:ring-brand-400"
      />
      <button
        disabled={busy || text.trim().length < 15}
        onClick={() => {
          void send(`קרא את פרטי הטיסה מהטקסט הבא ושמור אותם בטיול. כתוב רק מה שכתוב בו.\n\n${text.trim()}`);
          setText('');
        }}
        className="mt-2 rounded-full bg-brand-600 px-4 py-1.5 text-[13px] font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40"
      >
        קרא את הכרטיס
      </button>
    </div>
  );
}
