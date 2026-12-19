import { BedDouble, Minus, Plus, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { BUDGETS, NEEDS } from '../../shared/lodging';
import { lodgingSlots } from '../../shared/plan';
import { dayRestOf } from '../../shared/shabbat';
import type { BudgetId, LodgingBrief, StayNeed, StayStyle } from '../../shared/types';
import { STAY_COLOR, STAY_STYLE, STAY_TINT, formatNights } from '../lib/meta';
import { useApp } from '../store';

const LOCATIONS: { id: LodgingBrief['location']; label: string }[] = [
  { id: 'central', label: 'במרכז, הכול בהליכה' },
  { id: 'quiet', label: 'שקט, מחוץ למרכז' },
  { id: 'any', label: 'לא משנה לי' },
];

const DEFAULT_ASK = 'מילאתי את העדפות הלינה. המלץ לי על אזורים לחפש בהם לינה, לפי ההעדפות והמסלול.';

/**
 * The structured questions that come before any lodging suggestion. Everything is
 * tap-to-answer with a sensible default, so it can be sent as is in one tap.
 */
export function LodgingForm({ followUp, night }: { followUp: string | null; night?: number }) {
  const trip = useApp((s) => s.trip);
  const { dispatch, send, closeLodgingForm } = useApp.getState();
  // For one slot: start from its own preferences, or from the trip's as a base to change.
  const slot = night !== undefined ? (lodgingSlots(trip).find((s) => s.id === night) ?? null) : null;
  const own = slot ? trip.slotBriefs[slot.id] : undefined;
  const saved = own ?? trip.lodgingBrief;
  const first = slot ? 1 : 3;

  const [adults, setAdults] = useState(trip.travelers.adults);
  const [children, setChildren] = useState(trip.travelers.children);
  const [startDate, setStartDate] = useState(trip.startDate ?? '');
  const [budget, setBudget] = useState<BudgetId | null>(saved?.budget ?? null);
  const [styles, setStyles] = useState<StayStyle[]>(saved?.styles ?? []);
  const [needs, setNeeds] = useState<StayNeed[]>(saved?.needs ?? []);
  const [customNeeds, setCustomNeeds] = useState<string[]>(saved?.customNeeds ?? []);
  const [custom, setCustom] = useState('');

  const addCustom = () => {
    const text = custom.trim().slice(0, 40);
    if (text && !customNeeds.includes(text) && customNeeds.length < 6) setCustomNeeds([...customNeeds, text]);
    setCustom('');
  };
  // A night that falls on Shabbat or a holiday: what usually matters for it is offered as one tap each.
  const nights = slot ? slot.nights : Array.from({ length: Math.max(0, trip.daysCount - 1) }, (_, i) => i + 1);
  const shabbat = trip.observance.shabbat && nights.some((n) => dayRestOf(trip, n)?.eve || dayRestOf(trip, n + 1)?.resting);
  const SHABBAT_NEEDS = [
    { text: 'קרוב לבית כנסת', note: `עד ${trip.observance.walkKm} ק״מ בהליכה` },
    { text: 'פלטה או מטבח', note: 'לחימום אוכל' },
    { text: 'מפתח רגיל, לא כרטיס', note: 'בלי מפתח אלקטרוני' },
    { text: 'קומה נמוכה או מעלית שבת', note: 'ללא כפתורים' },
  ];
  const [location, setLocation] = useState<LodgingBrief['location']>(saved?.location ?? 'any');

  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  const submit = () => {
    if (!budget) return;
    if (!slot) dispatch({ type: 'set_trip', travelers: { adults, children }, startDate: startDate || null });
    // Whatever is still typed in the box counts too.
    const typed = custom.trim().slice(0, 40);
    const allCustom = typed && !customNeeds.includes(typed) ? [...customNeeds, typed] : customNeeds;
    const brief = { budget, styles, needs, customNeeds: allCustom, location };
    dispatch(slot ? { type: 'set_slot_brief', night: slot.id, brief } : { type: 'set_lodging_brief', brief });
    closeLodgingForm();
    // An empty follow-up means the form was opened only to set filters: nothing is asked.
    if (followUp !== '') void send(followUp ?? DEFAULT_ASK);
  };

  return (
    <div className="animate-rise overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-sand-200">
      <header className="flex items-center gap-2.5 px-4 py-3" style={{ background: STAY_TINT }}>
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-white" style={{ color: STAY_COLOR }}>
          <BedDouble className="h-4 w-4" strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm leading-tight font-bold">{slot ? `העדפות ל${formatNights(slot.nights)} בלבד` : 'כמה שאלות על הלינה'}</div>
          <div className="text-[12px] text-ink-500">
            {slot ? `${slot.base?.name ?? ''} · שאר הלילות נשארים עם ההעדפות הכלליות` : 'חצי דקה, וההצעות יתאימו בדיוק לכם'}
          </div>
        </div>
        <button
          onClick={closeLodgingForm}
          aria-label="סגור את הטופס"
          title="סגור"
          className="grid h-7 w-7 place-items-center rounded-full text-ink-500 transition hover:bg-white hover:text-ink-900"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="space-y-4 p-4">
        {!slot && <Question n={1} title="מי ישן?">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Count label="מבוגרים" value={adults} min={1} onChange={setAdults} />
            <Count label="ילדים" value={children} min={0} onChange={setChildren} />
          </div>
        </Question>}

        {!slot && <Question n={2} title="מתי מתחיל הטיול?" note="לא חובה. עם תאריך רואים מחירים אמיתיים">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="היום הראשון של הטיול"
            className="block w-full rounded-xl bg-sand-100 px-3 py-2 text-sm font-medium text-ink-900 outline-none focus:ring-2 focus:ring-brand-400"
          />
        </Question>}

        <Question n={first} title="תקציב ללילה, לחדר" required={!budget}>
          <div className="grid grid-cols-2 gap-1.5">
            {BUDGETS.map((b) => (
              <button
                key={b.id}
                onClick={() => setBudget(b.id)}
                aria-pressed={budget === b.id}
                className={`rounded-xl px-3 py-2 text-start transition ${b.id === 'any' ? 'col-span-2' : ''} ${
                  budget === b.id ? 'text-white shadow-sm' : 'bg-sand-100 text-ink-900 hover:bg-sand-200'
                }`}
                style={budget === b.id ? { background: STAY_COLOR } : undefined}
              >
                <span className="block text-[13px] leading-tight font-bold">{b.label}</span>
                <span className={`block text-[12px] ${budget === b.id ? 'text-white/80' : 'text-ink-500'}`}>{b.hint}</span>
              </button>
            ))}
          </div>
        </Question>

        <Question n={first + 1} title="איזה סגנון?" note="אפשר לבחור כמה">
          <div className="flex flex-wrap gap-1.5">
            <Pill on={styles.length === 0} onClick={() => setStyles([])}>
              <Sparkles className="h-3 w-3" /> תמליץ לי
            </Pill>
            {(Object.keys(STAY_STYLE) as StayStyle[]).map((id) => {
              const Icon = STAY_STYLE[id].icon;
              return (
                <Pill key={id} on={styles.includes(id)} onClick={() => setStyles(toggle(styles, id))}>
                  <Icon className="h-3 w-3" /> {STAY_STYLE[id].label}
                </Pill>
              );
            })}
          </div>
        </Question>

        <Question n={first + 2} title="מה חייב להיות?" note="לא חובה">
          <div className="flex flex-wrap gap-1.5">
            {NEEDS.map((need) => (
              <Pill key={need.id} on={needs.includes(need.id)} onClick={() => setNeeds(toggle(needs, need.id))}>
                {need.label}
              </Pill>
            ))}
            {customNeeds.filter((text) => !(shabbat && SHABBAT_NEEDS.some((n) => n.text === text))).map((text) => (
              <Pill key={text} on onClick={() => setCustomNeeds(customNeeds.filter((c) => c !== text))}>
                {text} <X className="h-3 w-3" />
              </Pill>
            ))}
          </div>
          {shabbat && (
            <div className="mt-2.5 rounded-xl bg-sand-50 p-2.5 ring-1 ring-sand-200">
              <div className="mb-1.5 text-[12px] font-semibold text-ink-700">יש שבת בלילות האלה. לרוב חשוב:</div>
              <div className="flex flex-wrap gap-1.5">
                {SHABBAT_NEEDS.map((n) => (
                  <Pill key={n.text} on={customNeeds.includes(n.text)} onClick={() => setCustomNeeds(toggle(customNeeds, n.text).slice(0, 6))}>
                    {n.text} <span className="text-[12px] opacity-60">{n.note}</span>
                  </Pill>
                ))}
              </div>
              <div className="mt-1 text-[12px] text-ink-400">המלצות בלבד. הבחירה שלכם, וגם אפשר להשאיר הכול ריק.</div>
            </div>
          )}
          <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-sand-100 py-1 ps-3 pe-1 focus-within:ring-2 focus-within:ring-brand-400">
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustom();
                }
              }}
              maxLength={40}
              placeholder="משהו אחר? למשל: אח, קרוב לים, מיטת תינוק"
              aria-label="דרישה אחרת ללינה"
              className="min-w-0 flex-1 bg-transparent py-1 text-xs text-ink-900 outline-none placeholder:text-ink-400"
            />
            <button
              onClick={addCustom}
              disabled={!custom.trim()}
              className="flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[12px] font-semibold text-ink-700 transition hover:text-ink-900 disabled:opacity-40"
            >
              <Plus className="h-3 w-3" /> הוסף
            </button>
          </div>
        </Question>

        <Question n={first + 3} title="איפה נעים לכם לישון?">
          <div className="flex flex-wrap gap-1.5">
            {LOCATIONS.map((l) => (
              <Pill key={l.id} on={location === l.id} onClick={() => setLocation(l.id)}>
                {l.label}
              </Pill>
            ))}
          </div>
        </Question>

        <button
          onClick={submit}
          disabled={!budget}
          className="flex w-full items-center justify-center gap-2 rounded-2xl py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-40"
          style={{ background: STAY_COLOR }}
        >
          <BedDouble className="h-4 w-4" strokeWidth={2.3} />
          {!budget ? 'בחרו תקציב כדי להמשיך' : slot ? 'שמור ללילות האלה' : followUp === '' ? 'שמור העדפות' : 'שמור והמלץ לי על אזורים'}
        </button>
        {slot && own && (
          <button
            onClick={() => {
              dispatch({ type: 'set_slot_brief', night: slot.id, brief: null });
              closeLodgingForm();
            }}
            className="w-full rounded-2xl py-2 text-xs font-semibold text-ink-500 transition hover:bg-sand-100 hover:text-ink-900"
          >
            חזרה להעדפות הכלליות של הטיול
          </button>
        )}
      </div>
    </div>
  );
}

function Question(props: { n: number; title: string; note?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline gap-2">
        <span
          className="grid h-5 w-5 shrink-0 translate-y-[3px] place-items-center rounded-full text-[12px] font-bold"
          style={{ background: STAY_TINT, color: STAY_COLOR }}
        >
          {props.n}
        </span>
        <h3 className="text-[13px] font-bold text-ink-900">{props.title}</h3>
        {props.required ? (
          <span className="text-[12px] font-medium text-coral-600">צריך לבחור</span>
        ) : (
          props.note && <span className="text-[12px] text-ink-400">{props.note}</span>
        )}
      </div>
      {props.children}
    </section>
  );
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
        on ? 'text-white shadow-sm' : 'bg-sand-100 text-ink-700 hover:bg-sand-200'
      }`}
      style={on ? { background: STAY_COLOR } : undefined}
    >
      {children}
    </button>
  );
}

function Count(props: { label: string; value: number; min: number; onChange: (n: number) => void }) {
  const btn =
    'grid h-7 w-7 place-items-center rounded-full bg-sand-100 text-ink-700 transition hover:bg-sand-200 disabled:opacity-30';
  return (
    <div className="flex items-center gap-2 text-xs font-semibold text-ink-700">
      {props.label}
      <button className={btn} disabled={props.value <= props.min} onClick={() => props.onChange(props.value - 1)} aria-label={`פחות ${props.label}`}>
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="w-4 text-center text-sm font-bold text-ink-900">{props.value}</span>
      <button className={btn} disabled={props.value >= 20} onClick={() => props.onChange(props.value + 1)} aria-label={`עוד ${props.label}`}>
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
