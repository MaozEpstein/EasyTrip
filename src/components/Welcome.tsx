import { ArrowRight, ArrowUp, ClipboardList, FolderOpen, Plane, Route, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { dayColor } from '../lib/meta';
import { locateDestination, useApp } from '../store';
import { ExamplesWindow, type Tab } from './Examples';
import { FlightLinksWindow } from './FlightLinks';
import { MainMenu } from './TopBar';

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
}

/** Before there is a trip, one question on the whole screen. Every way to answer it leads to the same board. */
export function Welcome() {
  const [text, setText] = useState('');
  const [examples, setExamples] = useState<Example[]>([]);
  const [library, setLibrary] = useState<Tab | null>(null);
  const [flights, setFlights] = useState(false);
  const [mine, setMine] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const home = useApp((s) => s.home);
  const openTitle = useApp((s) => s.trip.title || s.trip.destination || '');
  const { send, dispatch, goToStage, loadExample, setChatMode, resetAll, leaveHome } = useApp.getState();
  // Back here from a trip, the trip is still open: starting something else replaces it, so the user is asked first.
  const REPLACE = 'להתחיל טיול חדש? הטיול הפתוח יוחלף, וייעלם אם לא שמרתם אותו בתפריט "הטיולים שלי". להמשיך?';
  const startNew = () => {
    if (!home) return true;
    if (!window.confirm(REPLACE)) return false;
    resetAll();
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

  const ask = (words: string) => {
    if (!words.trim()) return input.current?.focus();
    if (!startNew()) return;
    // The answer comes in the chat: it opens with it, even if it was folded away last time.
    if (useApp.getState().chatMode === 'collapsed') setChatMode('normal');
    void send(words);
  };
  const pick = (name: string) => {
    if (!startNew()) return;
    dispatch({ type: 'set_trip', destination: name });
    goToStage('frame');
    void locateDestination(name).then((spots) => {
      if (useApp.getState().trip.destination === name) dispatch({ type: 'set_trip', destinationSpots: spots });
    });
  };
  const openExample = async (id: string) => {
    // An example replaces the open trip but keeps it for undo, so it only needs the question.
    if (home && !window.confirm(REPLACE)) return;
    const r = await fetch(`/api/examples/${id}`).catch(() => null);
    if (r?.ok) loadExample((await r.json()).trip);
  };

  return (
    <div className="scroll-soft h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-[1120px] flex-col px-6 pb-6">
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
          {home && (
            <button
              onClick={leaveHome}
              className="flex max-w-[60%] items-center gap-2 rounded-full bg-brand-500 px-4 py-2 text-[14px] font-bold text-white shadow-card transition hover:bg-brand-600"
            >
              <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2.5} />
              <span className="truncate">חזרה לטיול{openTitle && <span className="max-sm:hidden">: {openTitle}</span>}</span>
            </button>
          )}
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
                placeholder="למשל: 5 ימים בליסבון באביב, עם חוף ואוכל טוב"
                aria-label="לאן נוסעים?"
                className="h-11 min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-ink-400"
              />
              <button aria-label="קדימה" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-500 text-white transition hover:bg-brand-600">
                <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
              </button>
            </form>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {IDEAS.map((idea) => (
                <button key={idea} onClick={() => ask(idea)} className="rounded-full px-3.5 py-1.5 text-[14px] font-medium text-ink-700 ring-1 ring-sand-300 transition hover:bg-white hover:ring-ink-400">
                  {idea}
                </button>
              ))}
            </div>
          </section>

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
              <div className="mb-2.5 flex items-baseline gap-3">
                <h2 className="text-[17px] font-bold">או מתחילים מטיול מוכן</h2>
                {examples.length > 3 && (
                  <button onClick={() => setLibrary('examples')} className="text-[14px] font-semibold text-brand-700 hover:underline">
                    כל הדוגמאות
                  </button>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {examples.slice(0, 3).map((e) => (
                  <button key={e.id} onClick={() => void openExample(e.id)} className="rounded-2xl bg-white p-4 text-start shadow-card ring-1 ring-sand-200 transition hover:ring-ink-300">
                    <span className="block truncate text-[15px] font-bold text-ink-900">{e.title}</span>
                    <span className="mt-0.5 block truncate text-[13px] text-ink-500">
                      {e.days} ימים · {e.places} מקומות
                    </span>
                    <span className="mt-3 flex gap-1" aria-hidden>
                      {Array.from({ length: Math.min(e.days, 14) }, (_, i) => (
                        <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: dayColor(i + 1) }} />
                      ))}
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
            <Way icon={Search} onClick={() => setFlights(true)}>
              חפש טיסה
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
