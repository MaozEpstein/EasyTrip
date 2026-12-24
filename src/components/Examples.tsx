import { Check, ChevronLeft, FolderOpen, MapPin, Route, Save, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EXAMPLE_STYLES, styleLabel } from '../../shared/examples';
import type { TripFamily } from '../../shared/types';
import { dayColor } from '../lib/meta';
import { useApp } from '../store';
import { PriorityTag } from './PriorityTag';

interface Example {
  id: string;
  family?: TripFamily | null;
  title: string;
  description: string;
  countries: string[];
  styles: string[];
  days: number;
  places: number;
  outline: { day: number; title: string; stops: { name: string; priority: 'must' | 'spare' | null; note: string | null; image?: string | null }[] }[];
}

interface Mine {
  id: string;
  family?: TripFamily | null;
  title: string;
  savedAt: string;
  days: number;
  places: number;
  destination: string | null;
  outline: Example['outline'];
  /** Kept in this browser, not on a server. */
  local?: boolean;
}

export type Tab = 'examples' | 'mine';

interface Item {
  id: string;
  family?: TripFamily | null;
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
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-900/45 p-5 backdrop-blur-[3px] max-md:p-0" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="ספריית הטיולים" className="animate-rise flex h-[min(840px,94vh)] w-[min(1200px,96vw)] flex-col overflow-hidden rounded-[28px] bg-sand-50 shadow-float ring-1 ring-sand-200 max-md:h-dvh max-md:w-screen max-md:rounded-none">
        <header className="flex items-center gap-3 border-b border-sand-200 bg-white px-6 py-3 max-md:px-4">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <FolderOpen className="h-[18px] w-[18px]" />
          </span>
          <div className="flex gap-1 rounded-full bg-sand-100 p-1" role="tablist">
            {([['examples', 'דוגמאות'], ['mine', 'הטיולים שלי']] as const).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`rounded-full px-4 py-1.5 text-[14px] font-bold transition ${tab === id ? 'bg-white text-brand-700 shadow-card' : 'text-ink-600 hover:text-ink-900'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-[13px] text-ink-500 max-lg:hidden">פתיחה של טיול מחליפה את הנוכחי, ואפשר להחזיר אותו.</span>
          <div className="flex-1" />
          <button onClick={onClose} aria-label="סגור" className="grid h-9 w-9 place-items-center rounded-full text-ink-500 transition hover:bg-sand-100 hover:text-ink-900">
            <X className="h-5 w-5" />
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
  const items: Item[] = list.map((e) => ({ id: e.id, family: e.family, title: e.title, meta: `${e.days} ימים · ${e.places} מקומות${e.countries.length ? ` · ${e.countries.join(', ')}` : ''}`, description: e.description, countries: e.countries, styles: e.styles, outline: e.outline }));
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
    if (!r.ok) return setNote(r.status === 507 ? 'אין עוד מקום בדפדפן. אפשר למחוק טיול שמור, או לשמור קובץ גיבוי.' : 'השמירה לא הצליחה. נסו שוב.');
    const done = (await r.json()) as Mine;
    useApp.getState().setSaved({ id: done.id, title: done.title });
    setNote(done.local ? `נשמר בשם "${done.title}", במכשיר הזה בלבד. לגיבוי ולשיתוף: התפריט, "שיתוף וגיבוי".` : `נשמר בשם "${done.title}".`);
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
  const items: Item[] = list.map((m) => ({ id: m.id, family: m.family, title: m.title, meta: `${m.days} ימים · ${m.places} מקומות · נשמר ב-${new Date(m.savedAt).toLocaleDateString('he-IL')}`, countries: [], styles: [], outline: m.outline }));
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
  // On a phone the filters fold away: they would take the whole screen and push the trips out of sight.
  const [showFilters, setShowFilters] = useState(false);
  const chosenCard = useRef<HTMLButtonElement>(null);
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
  // Versions of one trip share a card: it stands for the first of them, and the details show the rest as tabs.
  const cards = shown.filter((e, i) => !e.family || shown.findIndex((x) => x.family?.id === e.family!.id) === i);
  const versions = current?.family ? items.filter((x) => x.family?.id === current.family!.id) : [];
  // The chosen trip stays in view: in the phone's strip it slides to the middle.
  // (Before the early return below: the list can go from empty to one trip, and hooks must be the same on every render.)
  useEffect(() => {
    chosenCard.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [current?.id]);
  if (items.length === 0) return <div className="p-6 text-[14px] text-ink-500">{props.empty}</div>;
  const imgs = current ? imagesOf(current.outline) : [];
  const totalStops = current ? current.outline.reduce((n, d) => n + d.stops.length, 0) : 0;

  return (
    <div className="flex min-h-0 flex-1 max-md:flex-col">
      <nav className="scroll-soft w-[340px] shrink-0 space-y-2.5 overflow-y-auto border-e border-sand-200 bg-sand-100/50 p-3.5 max-md:w-full max-md:space-y-2 max-md:overflow-visible max-md:border-e-0 max-md:border-b max-md:p-3">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-ink-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="חיפוש: יעד, סגנון, מילה"
              aria-label="חיפוש"
              className="h-10 w-full rounded-xl bg-white ps-9 pe-3 text-[14px] text-ink-900 ring-1 ring-sand-200 outline-none focus:ring-2 focus:ring-brand-400"
            />
          </div>
          {props.filters && (
            <button
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className={`flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold ring-1 transition md:hidden ${showFilters || countries.length + styles.length ? 'bg-brand-50 text-brand-700 ring-brand-300' : 'bg-white text-ink-700 ring-sand-200'}`}
            >
              <SlidersHorizontal className="h-4 w-4" /> סינון{countries.length + styles.length > 0 && ` · ${countries.length + styles.length}`}
            </button>
          )}
        </div>
        <div className={`space-y-2.5 ${showFilters ? '' : 'max-md:hidden'}`}>
          {props.filters && allCountries.length > 0 && <FilterGroup title="מדינה" options={allCountries.map((c) => ({ id: c, label: c }))} chosen={countries} onToggle={(v) => toggle(setCountries, v)} />}
          {props.filters && allStyles.length > 0 && <FilterGroup title="סגנון" options={allStyles} chosen={styles} onToggle={(v) => toggle(setStyles, v)} />}
        </div>
        <div className="flex items-center gap-2 px-1 text-[12px] text-ink-500">
          <span>{filtering ? `${shown.length} מתוך ${items.length}` : items.length === 1 ? 'טיול אחד' : `${items.length} טיולים`}</span>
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
        <div className="space-y-2.5 max-md:-mx-3 max-md:flex max-md:gap-2 max-md:space-y-0 max-md:overflow-x-auto max-md:px-3 max-md:pb-1">
        {cards.map((e) => {
          const group = e.family ? shown.filter((x) => x.family?.id === e.family!.id) : [];
          const on = group.length ? group.some((x) => x.id === current?.id) : current?.id === e.id;
          return (
            <button
              key={e.id}
              ref={on ? chosenCard : undefined}
              onClick={() => setPicked(on && group.length ? current!.id : e.id)}
              aria-current={on}
              className={`flex w-full items-center gap-3 rounded-2xl p-2.5 text-start transition max-md:w-[270px] max-md:shrink-0 ${on ? 'bg-brand-50 shadow-card ring-2 ring-brand-500' : 'bg-white/70 ring-1 ring-sand-200 hover:bg-white hover:shadow-card'}`}
            >
              <span className="relative shrink-0">
                <Thumb src={imagesOf(e.outline)[0]} className={`h-[72px] w-[72px] rounded-xl transition ${on ? '' : 'opacity-80 saturate-[.8]'}`} />
                {on && (
                  <span className="absolute -start-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-brand-600 text-white ring-2 ring-brand-50">
                    <Check className="h-3 w-3" strokeWidth={3.2} />
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`line-clamp-2 block text-[14.5px] leading-snug ${on ? 'font-extrabold text-brand-700' : 'font-bold text-ink-900'}`}>{e.family ? e.family.name : e.title}</span>
                <span className={`mt-1 block truncate text-[12px] font-medium ${on ? 'text-brand-700/80' : 'text-ink-500'}`}>{e.family ? `${group.length} גרסאות של אותו טיול` : e.meta}</span>
              </span>
              {/* Points at the details it opened. */}
              {on && <ChevronLeft className="h-5 w-5 shrink-0 text-brand-600 max-md:hidden" strokeWidth={2.6} />}
            </button>
          );
        })}
        </div>
      </nav>

      {current && (
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="scroll-soft min-h-0 flex-1 overflow-y-auto px-7 py-6 max-md:px-4">
            <Collage images={spread(imgs, 3)} />
            {versions.length > 1 && (
              <div className="mt-4 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="גרסאות של הטיול">
                <span className="text-[12.5px] font-semibold text-ink-500">גרסאות:</span>
                {versions.map((v) => (
                  <button key={v.id} role="tab" aria-selected={v.id === current.id} onClick={() => setPicked(v.id)} className={`rounded-full px-3 py-1 text-[13px] font-semibold transition ${v.id === current.id ? 'bg-brand-600 text-white' : 'bg-white text-ink-700 ring-1 ring-sand-200 hover:ring-ink-300'}`}>
                    {v.family!.label}
                  </button>
                ))}
              </div>
            )}
            <h3 className="mt-5 text-[26px] leading-tight font-extrabold text-ink-900 max-md:text-[22px]">{current.title}</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              <Pill strong>{current.outline.length} ימים</Pill>
              <Pill strong>{totalStops} תחנות</Pill>
              {current.countries.map((c) => (
                <Pill key={c}>
                  <MapPin className="h-3.5 w-3.5 text-brand-600" /> {c}
                </Pill>
              ))}
              {current.styles.map((st) => (
                <Pill key={st}>{styleLabel(st)}</Pill>
              ))}
            </div>
            {current.description && <p className="mt-4 max-w-[64ch] text-[15px] leading-relaxed text-ink-600">{current.description}</p>}
            <h4 className="mt-7 mb-3 text-[15px] font-bold text-ink-900">התוכנית יום אחרי יום</h4>
            <div className="space-y-3">
              {current.outline.map((d) => (
                <div key={d.day} className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-sand-200">
                  <div className="flex items-center gap-3 px-4 py-2.5" style={{ background: `${dayColor(d.day)}14` }}>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white" style={{ background: dayColor(d.day) }}>
                      {d.day}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-ink-900">{d.title || `יום ${d.day}`}</span>
                    <span className="shrink-0 text-[12px] font-medium text-ink-500">{d.stops.length === 0 ? 'בלי תחנות' : d.stops.length === 1 ? 'תחנה אחת' : `${d.stops.length} תחנות`}</span>
                  </div>
                  {d.stops.length > 0 && (
                    <ul className="grid gap-2 p-3 sm:grid-cols-2">
                      {d.stops.map((s, i) => (
                        <li key={i} className="flex items-center gap-2.5 rounded-xl bg-sand-50 p-2 ring-1 ring-sand-200/70">
                          <Thumb src={s.image} plain className="h-12 w-12 rounded-lg" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-[13.5px] font-semibold text-ink-900">{s.name}</span>
                              <PriorityTag priority={s.priority} className="shrink-0" />
                            </span>
                            {s.note && <span className="line-clamp-1 block text-[12px] text-ink-500">{s.note}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
          <footer className="flex items-center gap-3 border-t border-sand-200 bg-white px-7 py-3.5 max-md:px-4">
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

const imagesOf = (outline: Example['outline']) => outline.flatMap((d) => d.stops.flatMap((s) => (s.image ? [s.image] : [])));
/** Up to n photos from across the whole trip, not all from its first day. */
const spread = (images: string[], n: number) => [...new Set(Array.from({ length: Math.min(n, images.length) }, (_, i) => images[Math.floor((i * images.length) / Math.min(n, images.length))]))];

/** A photo, or a quiet block with an icon where there is none. */
function Thumb({ src, plain, className = '' }: { src?: string | null; plain?: boolean; className?: string }) {
  return (
    <span className={`relative block shrink-0 overflow-hidden ${plain ? 'bg-sand-200' : 'bg-gradient-to-br from-brand-500 to-ink-800'} ${className}`}>
      {src ? (
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />
      ) : plain ? (
        <MapPin className="absolute inset-0 m-auto h-4 w-4 text-ink-400" />
      ) : (
        <Route className="absolute inset-0 m-auto h-6 w-6 text-white/70" />
      )}
    </span>
  );
}

/** The trip in photos: one big and up to two beside it. */
function Collage({ images }: { images: string[] }) {
  const [a, b, c] = images;
  if (!a) return <Thumb className="h-[140px] w-full rounded-3xl" />;
  if (!b) return <Thumb src={a} className="h-[220px] w-full rounded-3xl max-md:h-[170px]" />;
  return (
    <div className="grid h-[230px] grid-cols-3 grid-rows-2 gap-1.5 overflow-hidden rounded-3xl max-md:h-[170px]">
      <Thumb src={a} className="col-span-2 row-span-2" />
      <Thumb src={b} className={c ? '' : 'row-span-2'} />
      {c && <Thumb src={c} />}
    </div>
  );
}

function Pill({ strong, children }: { strong?: boolean; children: React.ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-semibold ${strong ? 'bg-brand-50 text-brand-700' : 'bg-white text-ink-700 ring-1 ring-sand-200'}`}>{children}</span>;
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
              className={`rounded-full px-3 py-1 text-[12.5px] font-medium transition ${on ? 'bg-brand-600 text-white' : 'bg-white text-ink-600 ring-1 ring-sand-200 hover:ring-ink-300'}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
