import { Footprints, MapPinned, Plus, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { DIETS } from '../../shared/food';
import { dayCapacity } from '../../shared/plan';
import type { AttractionsBrief, FoodNeed } from '../../shared/types';
import { useApp } from '../store';

const COLOR = '#0e8a7d';
const TINT = '#e3f4f1';

const STOPS: { id: AttractionsBrief['stopsPerDay']; label: string; hint: string }[] = [
  { id: 2, label: '2', hint: 'רגוע מאוד' },
  { id: 3, label: '3', hint: 'רגוע' },
  { id: 4, label: '4', hint: 'מלא' },
  { id: 5, label: '5+', hint: 'אינטנסיבי' },
];
const REACH: { id: AttractionsBrief['reach']; label: string }[] = [
  { id: 30, label: 'עד חצי שעה' },
  { id: 60, label: 'עד שעה' },
  { id: 90, label: 'עד שעה וחצי' },
  { id: null, label: 'לא משנה לי' },
];
const WALKING: { id: AttractionsBrief['walking']; label: string }[] = [
  { id: 'light', label: 'מעט, בלי מאמץ' },
  { id: 'moderate', label: 'הליכות קלות' },
  { id: 'active', label: 'מסלולים של ממש' },
];

const DIET_HINT: Partial<Record<FoodNeed, string>> = {
  kosher: 'כל מקום אוכל יסומן: ברשימה כשרה בדוקה, או לא ידוע. רשימה בדוקה יש כרגע לבודפשט בלבד.',
  vegan: 'כל מקום אוכל יסומן: טבעוני, מנות טבעוניות או לא ידוע. המידע מ-OpenStreetMap.',
  either: 'מתאים גם מקום עם תעודת כשרות וגם מקום שכולו טבעוני. כל אחד מסומן בנפרד.',
};

const DEFAULT_ASK = 'מילאתי את ההעדפות לאטרקציות. הצע לי מקומות לימים שעוד ריקים, כל יום סביב הבסיס שלו.';

/**
 * The structured questions that come before any place is suggested. Everything is
 * tap-to-answer with a sensible default, so it can be sent as is in one tap.
 */
export function AttractionsForm({ followUp }: { followUp: string | null }) {
  const trip = useApp((s) => s.trip);
  const { dispatch, send, closeAttractionsForm } = useApp.getState();
  const saved = trip.attractionsBrief;
  const fromPace = Math.min(5, Math.max(2, dayCapacity({ ...trip, attractionsBrief: null }).stops)) as AttractionsBrief['stopsPerDay'];

  const [stopsPerDay, setStops] = useState<AttractionsBrief['stopsPerDay']>(saved?.stopsPerDay ?? fromPace);
  const [reach, setReach] = useState<AttractionsBrief['reach']>(saved ? saved.reach : 60);
  const [walking, setWalking] = useState<AttractionsBrief['walking']>(saved?.walking ?? 'moderate');
  const [food, setFood] = useState(saved?.food ?? true);
  const [diet, setDiet] = useState<FoodNeed>(trip.preferences.diet);
  const [mustSee, setMustSee] = useState<string[]>(saved?.mustSee ?? []);
  const [typed, setTyped] = useState('');
  const [notes, setNotes] = useState(saved?.notes ?? '');

  const addMust = () => {
    const text = typed.trim().slice(0, 60);
    if (text && !mustSee.includes(text) && mustSee.length < 8) setMustSee([...mustSee, text]);
    setTyped('');
  };

  const submit = () => {
    // Whatever is still typed in the box counts too.
    const last = typed.trim().slice(0, 60);
    const all = last && !mustSee.includes(last) ? [...mustSee, last] : mustSee;
    dispatch({ type: 'set_attractions_brief', brief: { stopsPerDay, reach, walking, food, mustSee: all, notes: notes.trim() } });
    dispatch({ type: 'set_trip', preferences: { diet } });
    closeAttractionsForm();
    // An empty follow-up means the form was opened only to change preferences: nothing is asked.
    if (followUp !== '') void send(followUp ?? DEFAULT_ASK);
  };

  return (
    <div className="animate-rise overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-sand-200">
      <header className="flex items-center gap-2.5 px-4 py-3" style={{ background: TINT }}>
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-white" style={{ color: COLOR }}>
          <MapPinned className="h-4 w-4" strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm leading-tight font-bold">כמה שאלות על הימים עצמם</div>
          <div className="text-[12px] text-ink-500">חצי דקה, וההצעות יתאימו בדיוק לכם</div>
        </div>
        <button
          onClick={closeAttractionsForm}
          aria-label="סגור את הטופס"
          title="סגור"
          className="grid h-7 w-7 place-items-center rounded-full text-ink-500 transition hover:bg-white hover:text-ink-900"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="space-y-4 p-4">
        <Question n={1} title="כמה עמוס היום? בערך כמה תחנות" note={saved ? undefined : 'לפי הקצב שבחרתם'}>
          <p className="mb-1.5 text-[12px] leading-snug text-ink-500">זה רק כיוון. תחנה ארוכה (אגם, מסלול הליכה) ממלאת יום כמו כמה תחנות קצרות, והיום נבנה לפי שעות.</p>
          <div className="grid grid-cols-4 gap-1.5">
            {STOPS.map((s) => (
              <button
                key={s.id}
                onClick={() => setStops(s.id)}
                aria-pressed={stopsPerDay === s.id}
                className={`rounded-xl px-2 py-2 text-center transition ${stopsPerDay === s.id ? 'text-white shadow-sm' : 'bg-sand-100 text-ink-900 hover:bg-sand-200'}`}
                style={stopsPerDay === s.id ? { background: COLOR } : undefined}
              >
                <span className="block text-[15px] leading-tight font-bold">{s.label}</span>
                <span className={`block text-[12px] ${stopsPerDay === s.id ? 'text-white/80' : 'text-ink-500'}`}>{s.hint}</span>
              </button>
            ))}
          </div>
        </Question>

        <Question n={2} title="כמה רחוק מהבסיס שווה לנסוע?" note="לכל כיוון">
          <div className="flex flex-wrap gap-1.5">
            {REACH.map((r) => (
              <Pill key={String(r.id)} on={reach === r.id} onClick={() => setReach(r.id)}>
                {r.label}
              </Pill>
            ))}
          </div>
        </Question>

        <Question n={3} title="כמה הליכה?">
          <div className="flex flex-wrap gap-1.5">
            {WALKING.map((w) => (
              <Pill key={w.id} on={walking === w.id} onClick={() => setWalking(w.id)}>
                <Footprints className="h-3 w-3" /> {w.label}
              </Pill>
            ))}
          </div>
        </Question>

        <Question n={4} title="להציע גם מסעדות, שווקים ומקומות אוכל?">
          <div className="flex flex-wrap gap-1.5">
            <Pill on={food} onClick={() => setFood(true)}>
              כן
            </Pill>
            <Pill on={!food} onClick={() => setFood(false)}>
              לא, נסתדר לבד עם האוכל
            </Pill>
          </div>
        </Question>

        <Question n={5} title="מה אוכלים?">
          <div className="flex flex-wrap gap-1.5">
            {DIETS.map((d) => (
              <Pill key={d.id} on={diet === d.id} onClick={() => setDiet(d.id)}>
                {d.label}
              </Pill>
            ))}
          </div>
          {DIET_HINT[diet] && <p className="mt-1.5 text-[12px] leading-snug text-ink-500">{DIET_HINT[diet]}</p>}
        </Question>

        <Question n={6} title="יש מקומות שחייבים לראות?" note="לא חובה">
          {mustSee.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {mustSee.map((text) => (
                <Pill key={text} on onClick={() => setMustSee(mustSee.filter((m) => m !== text))}>
                  {text} <X className="h-3 w-3" />
                </Pill>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1.5 rounded-xl bg-sand-100 py-1 ps-3 pe-1 focus-within:ring-2 focus-within:ring-brand-400">
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addMust();
                }
              }}
              maxLength={60}
              placeholder="למשל: הסעודה האחרונה, שיט באגם"
              aria-label="מקום שחייבים לראות"
              className="min-w-0 flex-1 bg-transparent py-1 text-xs text-ink-900 outline-none placeholder:text-ink-400"
            />
            <button
              onClick={addMust}
              disabled={!typed.trim()}
              className="flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[12px] font-semibold text-ink-700 transition hover:text-ink-900 disabled:opacity-40"
            >
              <Plus className="h-3 w-3" /> הוסף
            </button>
          </div>
        </Question>

        <Question n={7} title="משהו שכדאי לדעת?" note="לא חובה">
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={200}
            placeholder="למשל: בלי מוזיאונים, עם עגלה, פחד גבהים"
            aria-label="הערות לאטרקציות"
            className="block w-full rounded-xl bg-sand-100 px-3 py-2 text-xs text-ink-900 outline-none placeholder:text-ink-400 focus:ring-2 focus:ring-brand-400"
          />
        </Question>

        <button
          onClick={submit}
          className="flex w-full items-center justify-center gap-2 rounded-2xl py-2.5 text-sm font-bold text-white transition hover:brightness-110"
          style={{ background: COLOR }}
        >
          <Sparkles className="h-4 w-4" strokeWidth={2.3} />
          {followUp === '' ? 'שמור העדפות' : 'שמור והצע לי מקומות'}
        </button>
      </div>
    </div>
  );
}

function Question(props: { n: number; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline gap-2">
        <span className="grid h-5 w-5 shrink-0 translate-y-[3px] place-items-center rounded-full text-[12px] font-bold" style={{ background: TINT, color: COLOR }}>
          {props.n}
        </span>
        <h3 className="text-[13px] font-bold text-ink-900">{props.title}</h3>
        {props.note && <span className="text-[12px] text-ink-400">{props.note}</span>}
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
      className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${on ? 'text-white shadow-sm' : 'bg-sand-100 text-ink-700 hover:bg-sand-200'}`}
      style={on ? { background: COLOR } : undefined}
    >
      {children}
    </button>
  );
}
