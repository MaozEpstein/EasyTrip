import { FolderOpen, Save, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EXAMPLE_STYLES, styleLabel } from '../../shared/examples';
import { dayColor } from '../lib/meta';
import { useApp } from '../store';
import { PriorityTag } from './PriorityTag';

interface Example {
  id: string;
  title: string;
  description: string;
  countries: string[];
  styles: string[];
  days: number;
  places: number;
  outline: { day: number; title: string; stops: { name: string; priority: 'must' | 'spare' | null; note: string | null }[] }[];
}

interface Mine {
  id: string;
  title: string;
  savedAt: string;
  days: number;
  places: number;
  destination: string | null;
  outline: Example['outline'];
}

export type Tab = 'examples' | 'mine';

interface Item {
  id: string;
  title: string;
  /** Short line under the title in the list. */
  meta: string;
  description?: string;
  countries: string[];
  styles: string[];
  outline: Example['outline'];
}

/** The trips library: ready-made examples, and the user's own saved trips. One large floating window. */
export function ExamplesWindow({ initial, onClose }: { initial: Tab; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(initial);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-900/40 p-6 backdrop-blur-[2px] max-md:p-0" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="ספריית הטיולים" className="flex h-[min(780px,92vh)] w-[min(1080px,95vw)] flex-col overflow-hidden rounded-3xl bg-sand-50 shadow-float ring-1 ring-sand-200 max-md:h-dvh max-md:w-screen max-md:rounded-none">
        <header className="flex items-center gap-2.5 border-b border-sand-200 bg-white px-6 py-3.5">
          <FolderOpen className="h-5 w-5 text-brand-600" />
          <div className="flex gap-1" role="tablist">
            {([['examples', 'דוגמאות'], ['mine', 'הטיולים שלי']] as const).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`rounded-full px-4 py-1.5 text-[14px] font-bold transition ${tab === id ? 'bg-brand-600 text-white' : 'text-ink-600 hover:bg-sand-100'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-[13px] text-ink-500 max-md:hidden">פתיחה של טיול מחליפה את הנוכחי, ואפשר להחזיר אותו.</span>
          <div className="flex-1" />
          <button onClick={onClose} aria-label="סגור" className="grid h-8 w-8 place-items-center rounded-full text-ink-500 transition hover:bg-sand-100 hover:text-ink-900">
            <X className="h-4.5 w-4.5" />
          </button>
        </header>
        {tab === 'examples' ? <ExamplesTab onClose={onClose} /> : <MineTab onClose={onClose} />}
      </div>
    </div>
  );
}

function ExamplesTab({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<Example[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch('/api/examples')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((l: Example[]) => setList(l))
      .catch(() => setFailed(true));
  }, []);
  const load = async (id: string) => {
    const r = await fetch(`/api/examples/${id}`);
    if (!r.ok) return setFailed(true);
    useApp.getState().loadExample((await r.json()).trip);
    onClose();
  };
  if (failed) return <div className="p-6 text-[14px] text-coral-600">לא הצלחתי לטעון את הדוגמאות. נסו שוב בעוד רגע.</div>;
  if (!list) return <div className="p-6 text-[14px] text-ink-500">טוען…</div>;
  const items: Item[] = list.map((e) => ({ id: e.id, title: e.title, meta: `${e.days} ימים · ${e.places} מקומות${e.countries.length ? ` · ${e.countries.join(', ')}` : ''}`, description: e.description, countries: e.countries, styles: e.styles, outline: e.outline }));
  return <Browser items={items} empty="עוד אין דוגמאות." filters renderFooter={(i) => <button onClick={() => void load(i.id)} className={PRIMARY}>פתח את הטיול</button>} onClose={onClose} />;
}

const PRIMARY = 'rounded-full bg-brand-600 px-5 py-2 text-[14px] font-semibold text-white transition hover:bg-brand-700';

function MineTab({ onClose }: { onClose: () => void }) {
  const trip = useApp((s) => s.trip);
  const saved = useApp((s) => s.saved);
  const [list, setList] = useState<Mine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState(saved?.title ?? trip.title ?? trip.destination ?? '');
  const [note, setNote] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const empty = trip.daysCount === 0 && Object.keys(trip.places).length === 0;
  const reload = () =>
    fetch('/api/my-trips')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((l: Mine[]) => setList(l))
      .catch(() => setFailed(true));
  useEffect(() => void reload(), []);

  const save = async (asNew: boolean) => {
    setNote(null);
    const r = await fetch('/api/my-trips', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: asNew ? undefined : saved?.id, title: name, trip }) });
    if (!r.ok) return setNote('השמירה לא הצליחה. נסו שוב.');
    const done = (await r.json()) as Mine;
    useApp.getState().setSaved({ id: done.id, title: done.title });
    setNote(`נשמר בשם "${done.title}".`);
    void reload();
  };
  const open = async (id: string) => {
    const r = await fetch(`/api/my-trips/${id}`);
    if (!r.ok) return setFailed(true);
    const { trip: t, title } = await r.json();
    useApp.getState().openSaved(t, { id, title });
    onClose();
  };
  const remove = async (id: string) => {
    await fetch(`/api/my-trips/${id}`, { method: 'DELETE' });
    if (useApp.getState().saved?.id === id) useApp.getState().setSaved(null);
    setAsking(null);
    void reload();
  };

  const saveBox = (
    <div className="border-b border-sand-200 bg-white px-6 py-3">
      {empty ? (
        <p className="text-[13px] text-ink-500">אין עדיין טיול לשמור. כשיהיה טיול על הלוח, אפשר לשמור אותו כאן.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Save className="h-4 w-4 text-brand-600" />
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="שם לטיול" aria-label="שם לטיול" className="h-9 min-w-[200px] flex-1 rounded-xl bg-sand-50 px-3 text-[14px] text-ink-900 ring-1 ring-sand-200 outline-none focus:ring-brand-400" />
          {saved ? (
            <>
              <button onClick={() => void save(false)} className={PRIMARY}>עדכן את "{saved.title}"</button>
              <button onClick={() => void save(true)} className="rounded-full px-4 py-2 text-[14px] font-semibold text-brand-700 ring-1 ring-brand-300 transition hover:bg-brand-50">שמור כחדש</button>
            </>
          ) : (
            <button onClick={() => void save(false)} className={PRIMARY}>שמור את הטיול</button>
          )}
          {note && <span className="text-[13px] font-medium text-brand-700">{note}</span>}
        </div>
      )}
    </div>
  );

  if (failed) return <div className="p-6 text-[14px] text-coral-600">לא הצלחתי לטעון את הטיולים השמורים.</div>;
  if (!list) return <div className="p-6 text-[14px] text-ink-500">טוען…</div>;
  const items: Item[] = list.map((m) => ({ id: m.id, title: m.title, meta: `${m.days} ימים · ${m.places} מקומות · נשמר ב-${new Date(m.savedAt).toLocaleDateString('he-IL')}`, countries: [], styles: [], outline: m.outline }));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {saveBox}
      <Browser
        items={items}
        empty="עוד לא שמרתם טיולים. שמירה שומרת את הטיול כמו שהוא עכשיו, ואפשר לחזור אליו ולהמשיך."
        onClose={onClose}
        renderFooter={(i) => (
          <>
            <button onClick={() => void open(i.id)} className={PRIMARY}>פתח את הטיול</button>
            {asking === i.id ? (
              <span className="flex items-center gap-2 text-[13px] text-ink-700">
                למחוק את "{i.title}"?
                <button onClick={() => void remove(i.id)} className="rounded-full bg-coral-500 px-3.5 py-1.5 text-[13px] font-semibold text-white">מחק</button>
                <button onClick={() => setAsking(null)} className="rounded-full px-3 py-1.5 text-[13px] font-medium text-ink-600 hover:bg-sand-100">ביטול</button>
              </span>
            ) : (
              <button onClick={() => setAsking(i.id)} className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium text-ink-500 transition hover:bg-sand-100 hover:text-coral-600">
                <Trash2 className="h-3.5 w-3.5" /> מחק
              </button>
            )}
          </>
        )}
      />
    </div>
  );
}

/** A list on one side, the chosen trip day by day on the other. Search always; country and style filters for the examples. */
function Browser(props: { items: Item[]; empty: string; filters?: boolean; renderFooter: (item: Item) => React.ReactNode; onClose: () => void }) {
  const { items } = props;
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [countries, setCountries] = useState<string[]>([]);
  const [styles, setStyles] = useState<string[]>([]);
  const toggle = (set: React.Dispatch<React.SetStateAction<string[]>>, v: string) => set((a) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]));
  const allCountries = [...new Set(items.flatMap((e) => e.countries))].sort((a, b) => a.localeCompare(b, 'he'));
  const allStyles = EXAMPLE_STYLES.filter((s) => items.some((e) => e.styles.includes(s.id)));
  const q = query.trim().toLowerCase();
  // Within a group any choice fits (Austria or Hungary); across groups all must fit (family and nature).
  const shown = items.filter(
    (e) =>
      (!countries.length || e.countries.some((c) => countries.includes(c))) &&
      (!styles.length || styles.every((st) => e.styles.includes(st))) &&
      (!q || `${e.title} ${e.description ?? ''} ${e.countries.join(' ')} ${e.styles.map(styleLabel).join(' ')}`.toLowerCase().includes(q)),
  );
  const filtering = Boolean(q || countries.length || styles.length);
  const current = shown.find((e) => e.id === picked) ?? shown[0] ?? null;
  if (items.length === 0) return <div className="p-6 text-[14px] text-ink-500">{props.empty}</div>;

  return (
    <div className="flex min-h-0 flex-1 max-md:flex-col">
      <nav className="scroll-soft w-[300px] shrink-0 space-y-2 overflow-y-auto border-e border-sand-200 p-3 max-md:max-h-[34%] max-md:w-full max-md:border-e-0 max-md:border-b">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="חיפוש: יעד, סגנון, מילה"
          aria-label="חיפוש"
          className="h-9 w-full rounded-xl bg-white px-3 text-[13px] text-ink-900 ring-1 ring-sand-200 outline-none focus:ring-brand-400"
        />
        {props.filters && allCountries.length > 0 && <FilterGroup title="מדינה" options={allCountries.map((c) => ({ id: c, label: c }))} chosen={countries} onToggle={(v) => toggle(setCountries, v)} />}
        {props.filters && allStyles.length > 0 && <FilterGroup title="סגנון" options={allStyles} chosen={styles} onToggle={(v) => toggle(setStyles, v)} />}
        <div className="flex items-center gap-2 px-1 text-[12px] text-ink-500">
          <span>{filtering ? `${shown.length} מתוך ${items.length}` : (items.length === 1 ? "טיול אחד" : `${items.length} טיולים`)}</span>
          {filtering && (
            <button
              onClick={() => {
                setQuery('');
                setCountries([]);
                setStyles([]);
              }}
              className="font-semibold text-brand-700 hover:underline"
            >
              נקה סינון
            </button>
          )}
        </div>
        {shown.length === 0 && <div className="px-1 py-3 text-[13px] text-ink-500">אין טיול שמתאים לסינון הזה.</div>}
        {shown.map((e) => (
          <button
            key={e.id}
            onClick={() => setPicked(e.id)}
            className={`block w-full rounded-2xl p-3 text-start transition ${current?.id === e.id ? 'bg-white shadow-card ring-2 ring-brand-500' : 'bg-white/60 ring-1 ring-sand-200 hover:bg-white'}`}
          >
            <div className="text-[14px] leading-snug font-bold text-ink-900">{e.title}</div>
            <div className="mt-1 text-[12px] font-medium text-ink-400">{e.meta}</div>
          </button>
        ))}
      </nav>

      {current && (
        <section className="flex min-w-0 flex-1 flex-col">
          <div className="scroll-soft min-h-0 flex-1 overflow-y-auto px-7 py-5">
            <h3 className="text-[20px] leading-tight font-extrabold text-ink-900">{current.title}</h3>
            {current.description && <p className="mt-1.5 max-w-[60ch] text-[14px] leading-relaxed text-ink-600">{current.description}</p>}
            <div className="mt-4 space-y-2.5">
              {current.outline.map((d) => (
                <div key={d.day} className="flex gap-3 rounded-2xl bg-white p-3.5 shadow-card ring-1 ring-sand-200">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white" style={{ background: dayColor(d.day) }}>
                    {d.day}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold text-ink-900">{d.title || `יום ${d.day}`}</div>
                    {d.stops.length === 0 ? (
                      <div className="mt-0.5 text-[13px] text-ink-400">בלי תחנות</div>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {d.stops.map((s, i) => (
                          <li key={i} className="text-[13px] leading-snug text-ink-800">
                            <span className="font-semibold">{s.name}</span>
                            <PriorityTag priority={s.priority} className="ms-1.5" />
                            {s.note && <span className="block text-[12px] text-ink-500">{s.note}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <footer className="flex items-center gap-3 border-t border-sand-200 bg-white px-7 py-3.5">
            {props.renderFooter(current)}
            <button onClick={props.onClose} className="rounded-full px-4 py-2 text-[14px] font-medium text-ink-600 transition hover:bg-sand-100">
              סגור
            </button>
          </footer>
        </section>
      )}
    </div>
  );
}

function FilterGroup(props: { title: string; options: { id: string; label: string }[]; chosen: string[]; onToggle: (id: string) => void }) {
  return (
    <div className="px-0.5">
      <div className="mb-1 text-[12px] font-semibold text-ink-400">{props.title}</div>
      <div className="flex flex-wrap gap-1">
        {props.options.map((o) => {
          const on = props.chosen.includes(o.id);
          return (
            <button
              key={o.id}
              onClick={() => props.onToggle(o.id)}
              aria-pressed={on}
              className={`rounded-full px-2.5 py-1 text-[12px] font-medium transition ${on ? 'bg-brand-600 text-white' : 'bg-white text-ink-600 ring-1 ring-sand-200 hover:ring-ink-300'}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
