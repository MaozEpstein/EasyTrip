import { ArrowLeft, ArrowRight, ArrowUp, CalendarDays, ChevronDown, ClipboardList, FolderOpen, KeyRound, LayoutGrid, MapPinned, Plane, Route, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGeminiKey } from '../lib/geminiKey';
import { dayColor, formatWhen } from '../lib/meta';
import { usePhone } from '../lib/phone';
import { customWhen, whenChips } from '../lib/when';
import { locateDestination, useApp } from '../store';
import { ExamplesWindow, type Tab } from './Examples';
import { FlightLinksWindow } from './FlightLinks';
import { GeminiKeyDialog } from './GeminiKeyDialog';
import { MainMenu } from './TopBar';
import { todayOf } from '../lib/today';
import { toast } from '../lib/toast';

/** Photos from Wikimedia Commons, kept in public/welcome. Each licence asks for the name of its author. */
const DESTINATIONS = [
  { id: 'prague', name: 'פראג', line: 'סמטאות, גשרים ובירה', author: 'A.Savin', licence: 'FAL', page: 'Prague_07-2016_view_from_Lesser_Town_Tower_of_Charles_Bridge_img3.jpg' },
  { id: 'lisbon', name: 'ליסבון', line: 'גבעות, אוקיינוס ופאדו', author: 'Arne Müseler', licence: 'CC BY-SA 3.0 de', page: 'Lisbon_alfalma.jpg' },
  { id: 'rome', name: 'רומא', line: 'היסטוריה בכל פינה', author: 'FeaturedPics', licence: 'CC BY-SA 4.0', page: 'Colosseo_2020.jpg' },
  { id: 'santorini', name: 'סנטוריני', line: 'שקיעות וים כחול', author: 'TomasEE', licence: 'CC BY 3.0', page: 'Oia_sunset_-_panoramio_(2).jpg' },
  { id: 'dolomites', name: 'הדולומיטים', line: 'פסגות, אגמים ומסלולים', author: 'Tiia Monto', licence: 'CC BY-SA 3.0', page: '2019_Tre_Cime.jpg' },
  { id: 'barcelona', name: 'ברצלונה', line: 'גאודי, חוף ולילה', author: 'ProtoplasmaKid', licence: 'CC BY 4.0', page: 'Fachada_de_la_Sagrada_Familia_-_2026_-_a.jpg' },
  { id: 'budapest', name: 'בודפשט', line: 'דנובה, מרחצאות וברים', author: 'Kilyann Le Hen', licence: 'CC BY 4.0', page: 'Hungarian_Parliament_Building_from_across_the_Danube,_2025-01-11.jpg' },
  { id: 'bled', name: 'אגם בלד', line: 'טבע רגוע, נסיעה קצרה', author: 'Canadianhockey91', licence: 'CC BY-SA 3.0', page: 'Lake_Bled_from_the_Mountain.jpg' },
];

const IDEAS = ['סופ״ש עירוני לזוג', 'שבוע של טבע עם רכב', 'עיר עם חיי לילה טובים', 'המלץ לי על יעד'];

interface Example {
  id: string;
  title: string;
  days: number;
  places: number;
  countries: string[];
  cover: string | null;
  highlights: string[];
}

/** Before there is a trip, one question on the whole screen. Every way to answer it leads to the same board. */
export function Welcome() {
  const [text, setText] = useState('');
  const [examples, setExamples] = useState<Example[]>([]);
  const [library, setLibrary] = useState<Tab | null>(null);
  const [flights, setFlights] = useState(false);
  const [mine, setMine] = useState(0);
  const [when, setWhen] = useState<string | null>(null);
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null);
  const [picker, setPicker] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const [aiReady, setAiReady] = useState(true);
  const ownKey = useGeminiKey();
  const provider = useApp((s) => s.provider);
  const base = useMemo(() => whenChips(), []);
  const customChip = custom ? customWhen(custom.from, custom.to || null) : null;
  const chips = customChip ? [...base, customChip] : base;
  const today = new Date().toLocaleDateString('en-CA');
  const chosen = chips.find((c) => c.id === when);
  const phone = usePhone();
  const input = useRef<HTMLInputElement>(null);
  const home = useApp((s) => s.home);
  const { send, dispatch, goToStage, loadExample, setChatMode, resetAll } = useApp.getState();
  // Back here from a trip, the trip is still open: starting something else replaces it. No question: a message with "ביטול" brings it back.
  const bringBack = () => {
    useApp.getState().stop();
    useApp.getState().undoReset();
  };
  const startNew = () => {
    if (!home) return true;
    resetAll();
    toast('הטיול הקודם הוחלף. אם לא שמרתם אותו ב"הטיולים שלי", אפשר להחזיר אותו כאן.', { label: 'ביטול', run: bringBack });
    return true;
  };

  useEffect(() => {
    fetch('/api/examples')
      .then((r) => (r.ok ? r.json() : []))
      .then(setExamples)
      .catch(() => {});
    fetch('/api/my-trips')
      .then((r) => (r.ok ? r.json() : []))
      .then((l: unknown[]) => setMine(l.length))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setAiReady(d.providers?.[provider] !== false))
      .catch(() => {});
  }, [ownKey, provider]);

  const ask = (words: string) => {
    if (!words.trim()) return input.current?.focus();
    if (!startNew()) return;
    // The answer comes in the chat: it opens with it, even if it was folded away last time.
    if (useApp.getState().chatMode === 'collapsed') setChatMode('normal');
    // The when the user picked is said after their words, so the assistant has the dates.
    void send(chosen ? `${words.trim()} ${chosen.phrase}` : words);
  };
  const pick = (name: string) => {
    if (!startNew()) return;
    dispatch({ type: 'set_trip', destination: name, ...(chosen?.startDate && { startDate: chosen.startDate }), ...(chosen?.startMonth && { startMonth: chosen.startMonth }), ...(chosen?.days && { daysCount: chosen.days }) });
    goToStage('frame');
    void locateDestination(name).then((spots) => {
      if (useApp.getState().trip.destination === name) dispatch({ type: 'set_trip', destinationSpots: spots });
    });
  };
  const openExample = async (id: string) => {
    const r = await fetch(`/api/examples/${id}`).catch(() => null);
    if (!r?.ok) return;
    loadExample((await r.json()).trip);
    if (home) toast('הדוגמה נפתחה במקום הטיול הקודם.', { label: 'ביטול', run: bringBack });
  };

  return (
    <div className="scroll-soft relative h-full overflow-y-auto">
      <HeroBackdrop />
      <div className="relative mx-auto flex min-h-full w-full max-w-[1120px] flex-col px-6 pb-6">
        <header className="flex items-center gap-3 py-5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-ink-900 text-white">
            <Route className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <span className="text-[17px] font-extrabold">EasyTrip</span>
          <div className="flex-1" />
          <button
            onClick={() => setFlights(true)}
            className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[14px] font-semibold text-ink-900 shadow-card ring-1 ring-sand-200 transition hover:ring-brand-400"
          >
            <Search className="h-4 w-4 text-brand-600" />
            <span className="max-sm:hidden">חפש טיסה</span>
            <span className="sm:hidden">טיסה</span>
          </button>
          <MainMenu />
        </header>

        <main className="flex flex-1 flex-col justify-center gap-9 py-4 short:gap-6">
          <section className="animate-stage text-center">
            <h1 className="text-[clamp(36px,5vw,60px)] leading-[1.1] font-extrabold tracking-tight">לאן נוסעים?</h1>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(text);
              }}
              className="mx-auto mt-6 flex max-w-[680px] items-center gap-2 rounded-full bg-white py-2 ps-6 pe-2 shadow-float ring-1 ring-sand-200 transition focus-within:ring-2 focus-within:ring-brand-400"
            >
              <input
                ref={input}
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={phone ? 'תאר את הטיול שלך, ואני אתכנן אותו 😉' : 'תאר את הטיול שלך כמה שיותר מפורט - אני כבר אתכנן לך אותו 😉'}
                aria-label="לאן נוסעים?"
                className="h-11 min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-ink-400"
              />
              <button aria-label="קדימה" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-500 text-white transition hover:bg-brand-600">
                <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
              </button>
            </form>
            {!aiReady && provider === 'gemini' && (
              <button onClick={() => setKeyOpen(true)} className="mx-auto mt-3 flex items-center gap-2 rounded-full bg-amber-50 px-4 py-2 text-[13px] font-semibold text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100">
                <KeyRound className="h-4 w-4" /> כדי שאתכנן לך טיול צריך מפתח Gemini חינמי משלך. מוסיפים בדקה
              </button>
            )}
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {IDEAS.map((idea) => (
                <button key={idea} onClick={() => ask(idea)} className="rounded-full px-3.5 py-1.5 text-[14px] font-medium text-ink-700 ring-1 ring-sand-300 transition hover:bg-white hover:ring-ink-400">
                  {idea}
                </button>
              ))}
            </div>
            <div role="group" aria-label="מתי" className="scrollbar-none -mx-6 mt-3 flex items-center gap-2 overflow-x-auto px-6 sm:mx-0 sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-0">
              <button
                onClick={() => setPicker((p) => !p)}
                aria-expanded={picker}
                title="לבחור תאריכים בלוח שנה"
                className="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[13px] font-semibold text-ink-600 transition hover:bg-white hover:text-ink-900"
              >
                <CalendarDays className="h-4 w-4" /> מתי?
                <ChevronDown className={`h-3.5 w-3.5 transition ${picker ? 'rotate-180' : ''}`} />
              </button>
              {chips.map((c) => {
                const on = when === c.id;
                return (
                  <button
                    key={c.id}
                    aria-pressed={on}
                    onClick={() => setWhen(on ? null : c.id)}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-[14px] font-medium ring-1 transition ${on ? 'bg-brand-500 text-white ring-brand-500' : 'text-ink-700 ring-sand-300 hover:bg-white hover:ring-ink-400'}`}
                  >
                    {c.label} <span className={`text-[12.5px] ${on ? 'text-white/80' : 'text-ink-400'}`}>{c.hint}</span>
                  </button>
                );
              })}
            </div>
            {picker && (
              <div className="mx-auto mt-3 flex max-w-[560px] flex-wrap items-end justify-center gap-3 rounded-2xl bg-white p-4 text-start shadow-card ring-1 ring-sand-200">
                {([['from', 'מתאריך'], ['to', 'עד תאריך (לא חובה)']] as const).map(([key, label]) => (
                  <label key={key} className="flex flex-col gap-1 text-[13px] font-semibold text-ink-600">
                    {label}
                    <input
                      type="date"
                      min={key === 'from' ? today : custom?.from || today}
                      value={custom?.[key] ?? ''}
                      disabled={key === 'to' && !custom}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (key === 'from') {
                          if (!v) return void (setCustom(null), when === 'custom' && setWhen(null));
                          setCustom((c) => ({ from: v, to: c?.to && c.to >= v ? c.to : '' }));
                          setWhen('custom');
                        } else setCustom((c) => (c ? { ...c, to: v } : c));
                      }}
                      className="h-10 rounded-xl bg-sand-100 px-3 text-[15px] font-normal text-ink-900 ring-1 ring-sand-200 outline-none focus:ring-2 focus:ring-brand-400 disabled:opacity-50"
                    />
                  </label>
                ))}
                <div className="flex items-center gap-1">
                  <button onClick={() => setPicker(false)} className="h-10 rounded-full bg-brand-500 px-5 text-[14px] font-bold text-white transition hover:bg-brand-600">
                    אישור
                  </button>
                  {custom && (
                    <button
                      onClick={() => {
                        setCustom(null);
                        if (when === 'custom') setWhen(null);
                      }}
                      className="h-10 rounded-full px-3 text-[14px] font-semibold text-ink-600 transition hover:bg-sand-100"
                    >
                      נקה
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {home && <ResumeCard />}

          <section aria-label="יעדים" className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {DESTINATIONS.map((d) => (
              <button
                key={d.id}
                onClick={() => pick(d.name)}
                className="group relative h-[168px] overflow-hidden rounded-3xl text-start text-white shadow-card transition hover:shadow-float short:h-[128px]"
              >
                <img src={`${import.meta.env.BASE_URL}welcome/${d.id}.jpg`} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                <span className="absolute inset-x-4 bottom-3">
                  <span className="block text-[20px] leading-tight font-extrabold">{d.name}</span>
                  <span className="block text-[13px] leading-snug">{d.line}</span>
                </span>
              </button>
            ))}
          </section>

          {examples.length > 0 && (
            <section>
              <div className="mb-3 flex items-center gap-3">
                <h2 className="text-[19px] font-extrabold">או מתחילים מטיול מוכן</h2>
                <div className="flex-1" />
                {examples.length > 3 && (
                  <button
                    onClick={() => setLibrary('examples')}
                    className="flex shrink-0 items-center gap-2 rounded-full bg-brand-500 px-4 py-2 text-[14px] font-bold text-white shadow-card transition hover:bg-brand-600 hover:shadow-float"
                  >
                    <LayoutGrid className="h-4 w-4" />
                    <span>
                      כל <span className="max-sm:hidden">{examples.length} </span>הדוגמאות
                    </span>
                    <ArrowLeft className="h-4 w-4" strokeWidth={2.5} />
                  </button>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {examples.slice(0, 3).map((e) => (
                  <button
                    key={e.id}
                    onClick={() => void openExample(e.id)}
                    className="group relative flex h-[210px] flex-col justify-end overflow-hidden rounded-3xl bg-ink-800 text-start text-white shadow-card transition hover:shadow-float short:h-[170px]"
                  >
                    {e.cover && <img src={e.cover} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" />}
                    <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/5" />
                    <span className="relative px-4 pb-3.5">
                      <span className="line-clamp-2 block text-[17px] leading-snug font-extrabold">{e.title}</span>
                      <span className="mt-0.5 block text-[13px] text-white/85">
                        {e.days} ימים · {e.places} מקומות
                      </span>
                      {e.highlights.length > 0 && <span className="mt-1 block truncate text-[12.5px] text-white/70">{e.highlights.join(' · ')}</span>}
                      <span className="mt-2.5 flex gap-1" aria-hidden>
                        {Array.from({ length: Math.min(e.days, 14) }, (_, i) => (
                          <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: dayColor(i + 1) }} />
                        ))}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
            <Way icon={ClipboardList} onClick={() => startNew() && goToStage('frame')}>
              למלא טופס מסודר
            </Way>
            <Way icon={Plane} onClick={() => startNew() && goToStage('flight')}>
              יש לי כבר טיסות
            </Way>
            {mine > 0 && (
              <Way icon={FolderOpen} onClick={() => setLibrary('mine')}>
                הטיולים שלי · {mine}
              </Way>
            )}
          </section>
        </main>

        <footer className="text-center text-[12px] leading-relaxed text-ink-400">
          צילומים, מוויקישיתוף:{' '}
          {DESTINATIONS.map((d, i) => (
            <span key={d.id}>
              {i > 0 && ' · '}
              <a href={`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(d.page)}`} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {d.name}: <bdi>{d.author}</bdi>, <bdi>{d.licence}</bdi>
              </a>
            </span>
          ))}
        </footer>
      </div>
      {library && <ExamplesWindow initial={library} onClose={() => setLibrary(null)} />}
      {flights && <FlightLinksWindow onClose={() => setFlights(false)} />}
      {keyOpen && <GeminiKeyDialog onClose={() => setKeyOpen(false)} />}
    </div>
  );
}

function Way({ icon: Icon, onClick, children }: { icon: typeof Plane; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="flex items-center gap-2 rounded-full px-4 py-2 text-[14px] font-semibold text-ink-700 transition hover:bg-white hover:text-ink-900">
      <Icon className="h-4 w-4 text-ink-400" /> {children}
    </button>
  );
}

/** Photos of the destinations fade into one another, softly, behind the headline. Still when the system asks for less motion. */
function HeroBackdrop() {
  const [at, setAt] = useState(() => Math.floor(Math.random() * DESTINATIONS.length));
  const still = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  useEffect(() => {
    if (still) return;
    const timer = setInterval(() => setAt((i) => (i + 1) % DESTINATIONS.length), 7000);
    return () => clearInterval(timer);
  }, [still]);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[540px] overflow-hidden [-webkit-mask-image:linear-gradient(to_bottom,#000_25%,transparent)] [mask-image:linear-gradient(to_bottom,#000_25%,transparent)]">
      {DESTINATIONS.map((d, i) => (
        <img
          key={d.id}
          src={`${import.meta.env.BASE_URL}welcome/${d.id}.jpg`}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          style={{ opacity: i === at ? 0.3 : 0, transform: i === at && !still ? 'scale(1.08)' : 'scale(1)', transition: still ? 'none' : 'opacity 1.8s ease, transform 9s linear' }}
        />
      ))}
      <div className="absolute inset-0 bg-[#f5f1ea]/40" />
    </div>
  );
}

/** Back on this page with a trip still open: the way back to it, with what it is and how far off it is. */
function ResumeCard() {
  const trip = useApp((s) => s.trip);
  const leaveHome = useApp((s) => s.leaveHome);
  const stops = trip.days.flatMap((d) => d.stops.flatMap((pid) => (trip.places[pid] ? [trip.places[pid]] : [])));
  const cover = stops.find((p) => p.imageUrl)?.imageUrl ?? null;
  const title = trip.title || trip.destination || 'הטיול שלך';
  const places = Object.keys(trip.places).length;
  const meta = [formatWhen(trip), trip.daysCount ? `${trip.daysCount} ימים` : null, places ? `${places} מקומות` : null].filter(Boolean).join(' · ');
  let countdown: string | null = null;
  if (trip.startDate) {
    const now = new Date();
    const diff = Math.round((new Date(`${trip.startDate}T00:00:00`).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
    if (diff > 1) countdown = `בעוד ${diff} ימים`;
    else if (diff === 1) countdown = 'מחר';
    else if (diff === 0) countdown = 'היום';
    else if (diff + trip.daysCount > 0) countdown = 'הטיול כבר התחיל';
  }
  return (
    <section className="mx-auto w-full max-w-[760px]" aria-label="הטיול הפתוח">
      <button
        onClick={leaveHome}
        className="group flex w-full items-stretch overflow-hidden rounded-3xl bg-white text-start shadow-card ring-1 ring-sand-200 transition hover:shadow-float hover:ring-brand-400"
      >
        <span className="relative block w-[34%] min-w-[104px] shrink-0 bg-gradient-to-br from-brand-500 to-ink-800">
          {cover ? (
            <img src={cover} alt="" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" />
          ) : (
            <Route className="absolute inset-0 m-auto h-9 w-9 text-white/70" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-5 py-4">
          <span className="text-[12px] font-bold tracking-wide text-brand-700">הטיול הפתוח שלך</span>
          <span className="truncate text-[19px] leading-tight font-extrabold text-ink-900">{title}</span>
          {meta && <span className="truncate text-[13.5px] text-ink-500">{meta}</span>}
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-500 px-4 py-1.5 text-[14px] font-bold text-white transition group-hover:bg-brand-600">
              המשך לתכנן <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
            </span>
            {countdown && <span className="text-[13px] font-semibold text-ink-700">{countdown}</span>}
          </span>
        </span>
      </button>
      {trip.daysCount > 0 && (
        <button
          onClick={() => useApp.getState().enterTripMode(todayOf(trip) ?? 1)}
          className="mx-auto mt-2.5 flex items-center gap-2 rounded-full px-4 py-2 text-[14px] font-bold text-brand-700 ring-1 ring-brand-300 transition hover:bg-white"
        >
          <MapPinned className="h-4 w-4" /> אני בטיול: מה היום?
        </button>
      )}
    </section>
  );
}
