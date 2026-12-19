import { Check, ChevronLeft, FileDown, LoaderCircle, RefreshCw, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { coverChoices, loadCover, loadPhotos, printPages, savePdf, shotsOf, takeShots, type MapPicture, type Photo } from '../lib/tripPdf';
import { loadNearby, type Nearby } from '../lib/nearby';
import { useApp } from '../store';
import { InsuranceForm } from './Logbook';
import { CHAPTERS, blocksFor, tripName, type Block, type ChapterId } from './PdfChapters';

const MM = 96 / 25.4;
const PAGE_WIDTH = 210 * MM;
/** What a page holds between its margins (see .pdf-body). */
const ROOM = (297 - 14 - 17) * MM - 1;
const KEPT = 'autoroute-pdf-chapters';
/** The chapters on offer back when only the chosen ones were kept. */
const FIRST_CHAPTERS = ['cover', 'overview', 'flights', 'lodging', 'logistics', 'schedule', 'maps', 'photos', 'hours', 'ideas', 'packing', 'notes'];

const firstChoice = (): ChapterId[] => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as { on?: unknown; known?: unknown } | unknown[] | null;
    const [on, known] = Array.isArray(kept) ? [kept, FIRST_CHAPTERS] : [kept?.on, kept?.known];
    // A chapter that came to the app since then follows its own default, not a choice that was never made.
    if (Array.isArray(on) && Array.isArray(known)) return CHAPTERS.filter((c) => (known.includes(c.id) ? on.includes(c.id) : c.on)).map((c) => c.id);
  } catch {
    /* the usual chapters */
  }
  return CHAPTERS.filter((c) => c.on).map((c) => c.id);
};

/** Puts the blocks on pages: a chapter may ask for a new page, and a day is not cut in two when it can be helped. */
function paginate(blocks: Block[], heights: Record<string, number>): Block[][] {
  const pages: Block[][] = [];
  let page: Block[] = [];
  let used = 0;
  const turn = () => {
    if (page.length) pages.push(page);
    page = [];
    used = 0;
  };
  const tall = (list: Block[]) => list.reduce((sum, b) => sum + (heights[b.key] ?? 0), 0);
  blocks.forEach((b, i) => {
    if (b.full) {
      turn();
      pages.push([b]);
      return;
    }
    if (b.newPage && used > ROOM * 0.35) turn();
    // Everything that has to come along: the blocks tied to this one, and the group it opens.
    let end = i + 1;
    while (blocks[end - 1].keepNext && blocks[end]) end++;
    let need = tall(blocks.slice(i, end));
    const opens = blocks.slice(i, end).find((x) => x.group)?.group;
    if (opens && blocks[i - 1]?.group !== opens) {
      let close = end;
      while (blocks[close]?.group === opens) close++;
      const whole = tall(blocks.slice(i, close));
      // Moving a whole day leaves an empty space behind it: worth it only when the page is already well filled.
      // Photos part easily between their rows, so they move only from the end of a page.
      if (whole <= ROOM && used > ROOM * (b.chapter === 'photos' ? 0.7 : 0.45)) need = whole;
    }
    if (used + need > ROOM) turn();
    page.push(b);
    used += heights[b.key] ?? 0;
  });
  turn();
  return pages;
}

/** The trip as a PDF: its real pages, and beside them which chapters go in. */
export function PdfExport({ onClose }: { onClose: () => void }) {
  const trip = useApp((s) => s.trip);
  const roadsTick = useApp((s) => s.roadsTick);
  // The maps and the hours both follow the roads, so they wait for them; but not for a service that does not answer.
  const roadsPending = useApp((s) => s.roadsPending > 0);
  const [patient, setPatient] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setPatient(false), 30_000);
    return () => clearTimeout(timer);
  }, []);
  const roadsWait = roadsPending && patient;
  const [chosen, setChosen] = useState<ChapterId[]>(firstChoice);
  const [photos, setPhotos] = useState<Record<string, Photo | null>>({});
  const [maps, setMaps] = useState<Record<string, MapPicture>>({});
  const [cover, setCover] = useState<Photo | null>(null);
  const [coverAt, setCoverAt] = useState(0);
  const [pending, setPending] = useState({ photos: true, maps: true, cover: true, nearby: true });
  const [nearby, setNearby] = useState<Nearby>({ hospitals: {}, addresses: {} });
  const [policyOpen, setPolicyOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const mark = (what: keyof typeof pending, waits: boolean) => setPending((p) => ({ ...p, [what]: waits }));

  // The trip object is renewed whenever a detail of a place comes in. The slow work below is tied to what it needs
  // (addresses of photos, the drawing of a map) and not to the object, so it is not started over for nothing.
  const coverKey = useMemo(() => coverChoices(trip).map((p) => p.imageUrl).join('\n'), [trip]);
  const urlsKey = useMemo(() => {
    const stops = trip.days.flatMap((d) => d.stops.map((id) => trip.places[id]?.imageUrl));
    const stays = Object.values(trip.stays).filter((s) => s.status === 'in_trip' && s.booked).map((s) => s.imageUrl);
    return [...new Set([...stops, ...stays].filter(Boolean))].join('\n');
  }, [trip]);
  const shots = useMemo(() => shotsOf(trip).map((shot) => ({ shot, key: JSON.stringify(shot) })), [trip, roadsTick]);
  const shotsKey = shots.map((s) => s.key).join();
  const gotPhotos = useRef(new Set<string>());
  const gotMaps = useRef(new Map<string, string>());

  useEffect(() => {
    const abort = new AbortController();
    mark('photos', true);
    const todo = urlsKey.split('\n').filter((u) => u && !gotPhotos.current.has(u));
    const keep = (url: string, photo: Photo | null) => {
      gotPhotos.current.add(url);
      setPhotos((all) => ({ ...all, [url]: photo }));
    };
    void loadPhotos(todo, keep, abort.signal).then(() => !abort.signal.aborted && mark('photos', false));
    return () => abort.abort();
  }, [urlsKey]);

  useEffect(() => {
    const abort = new AbortController();
    mark('maps', true);
    if (roadsWait) return;
    // A moment's wait: roads may still be coming in, and each one would start the maps over.
    const timer = setTimeout(() => {
      const todo = shots.filter((s) => gotMaps.current.get(s.shot.id) !== s.key);
      const keep = (id: string, picture: MapPicture) => {
        gotMaps.current.set(id, todo.find((s) => s.shot.id === id)!.key);
        setMaps((all) => ({ ...all, [id]: picture }));
      };
      void takeShots(todo.map((s) => s.shot), keep, abort.signal)
        .catch(() => undefined)
        .then(() => !abort.signal.aborted && mark('maps', false));
    }, 400);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [shotsKey, roadsWait]);

  const wantHospitals = chosen.includes('emergency');
  const wantAddresses = chosen.includes('lodging');
  const nearKey = useMemo(
    () => JSON.stringify([trip.days.map((d) => [d.base?.name, d.base?.lat, d.base?.lng]), Object.values(trip.stays).filter((s) => s.booked).map((s) => [s.id, s.status, s.lat, s.lng, s.address, s.url, s.approximate])]),
    [trip],
  );
  useEffect(() => {
    const abort = new AbortController();
    mark('nearby', true);
    const keep = (part: Partial<Nearby>) =>
      !abort.signal.aborted && setNearby((all) => ({ hospitals: { ...all.hospitals, ...part.hospitals }, addresses: { ...all.addresses, ...part.addresses } }));
    const done = () => !abort.signal.aborted && mark('nearby', false);
    void loadNearby(trip, { hospitals: wantHospitals, addresses: wantAddresses }, keep, abort.signal).then(done);
    // A map service that is slow today does not hold the file back: the lines stay blank, to be filled in by hand.
    const timer = setTimeout(done, 40_000);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [nearKey, wantHospitals, wantAddresses]);

  const covers = coverKey ? coverKey.split('\n') : [];
  useEffect(() => {
    let gone = false;
    mark('cover', true);
    const url = covers[coverAt % Math.max(1, covers.length)];
    void (url ? loadCover(url) : Promise.resolve(null)).then((photo) => {
      if (gone) return;
      setCover(photo);
      mark('cover', false);
    });
    return () => {
      gone = true;
    };
  }, [coverKey, coverAt]);

  const blocks = useMemo(() => blocksFor(trip, chosen, { photos, maps, cover, nearby }), [trip, roadsTick, chosen, photos, maps, cover, nearby]);

  // Every block is laid out once where nobody sees it, to know how much of a page it takes.
  const measure = useRef<HTMLDivElement>(null);
  const [fonts, setFonts] = useState(false);
  const [pages, setPages] = useState<Block[][]>([]);
  useEffect(() => void document.fonts.ready.then(() => setFonts(true)), []);
  useLayoutEffect(() => {
    const heights: Record<string, number> = {};
    measure.current?.querySelectorAll<HTMLElement>('[data-block]').forEach((el) => {
      heights[el.dataset.block!] = el.getBoundingClientRect().height;
    });
    setPages(paginate(blocks, heights));
  }, [blocks, fonts]);

  // The pages are shown as large as the window lets them.
  const view = useRef<HTMLDivElement>(null);
  const sheets = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.8);
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const fit = () => setZoom(Math.min(1, (el.clientWidth - (el.clientWidth < 640 ? 24 : 64)) / PAGE_WIDTH));
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  // From the list to the chapter itself, even in the middle of a page. A chapter that was just added is waited for.
  const [here, setHere] = useState<ChapterId | null>(null);
  const goingTo = useRef<ChapterId | null>(null);
  const headOf = (id: ChapterId) => sheets.current?.querySelector<HTMLElement>(`[data-chapter="${id}"]`) ?? null;
  const jump = (id: ChapterId) => {
    const box = view.current;
    const head = headOf(id);
    if (!box || !head) return;
    // The top of a page is shown with its edge; a chapter that opens lower down comes up to the top of the window.
    const page = head.closest('.pdf-page')!;
    const first = page.querySelector('[data-chapter]') === head;
    const top = (first ? page : head).getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 16;
    goingTo.current = id;
    setHere(id);
    box.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const follow = () => {
    const box = view.current;
    if (!box || goingTo.current) return;
    const line = box.getBoundingClientRect().top + box.clientHeight * 0.35;
    const heads = [...(sheets.current?.querySelectorAll<HTMLElement>('[data-chapter]') ?? [])].filter((el) => el.getBoundingClientRect().top <= line);
    setHere((heads.at(-1)?.dataset.chapter as ChapterId | undefined) ?? null);
  };
  const added = useRef<ChapterId | null>(null);
  useEffect(() => {
    if (added.current && headOf(added.current)) {
      jump(added.current);
      added.current = null;
    } else if (!goingTo.current) follow();
  }, [pages]);

  const toggle = (id: ChapterId) => {
    const next = CHAPTERS.map((c) => c.id).filter((c) => (c === id ? !chosen.includes(id) : chosen.includes(c)));
    setChosen(next);
    try {
      localStorage.setItem(KEPT, JSON.stringify({ on: next, known: CHAPTERS.map((c) => c.id) }));
    } catch {
      /* only not remembered */
    }
  };
  const pageOf = (id: ChapterId) => pages.findIndex((p) => p.some((b) => b.chapter === id)) + 1;
  const wants = (...ids: ChapterId[]) => ids.some((id) => chosen.includes(id));
  const waiting = [
    wants('maps', 'overview', 'schedule') && roadsWait ? 'זמני נסיעה' : null,
    wants('photos', 'lodging') && pending.photos ? 'תמונות' : null,
    wants('emergency', 'lodging') && pending.nearby ? 'כתובות ובתי חולים' : null,
    wants('cover') && pending.cover ? 'שער' : null,
    wants('maps', 'overview') && pending.maps && !roadsWait ? 'מפות' : null,
  ].filter(Boolean);
  const title = tripName(trip);

  const download = async () => {
    const html = sheets.current?.innerHTML;
    if (!html) return;
    setSaving(true);
    setNote(null);
    const result = await savePdf(html, title);
    setSaving(false);
    if (result === 'failed') setNote('הקובץ לא נוצר. נסו שוב בעוד רגע.');
    if (result === 'no-browser') {
      setNote('ליצירת קובץ ישירות צריך Edge או Chrome במחשב שמריץ את האפליקציה. במקום זה נפתח חלון הדפסה, ושם בוחרים "שמירה כ-PDF".');
      printPages(html);
    }
  };

  return createPortal(
    <div role="dialog" aria-label="ייצוא ל-PDF" className="fixed inset-0 z-50 flex flex-col bg-sand-100 md:flex-row">
      <aside className="flex max-h-[46vh] shrink-0 flex-col border-b border-sand-200 bg-white md:max-h-none md:w-[330px] md:border-e md:border-b-0">
        <header className="flex items-center gap-2 px-5 pt-4 pb-1">
          <h2 className="flex-1 text-[18px] font-bold text-ink-900">ייצוא ל-PDF</h2>
          <button onClick={onClose} aria-label="סגור" className="grid h-8 w-8 place-items-center rounded-full text-ink-500 transition hover:bg-sand-100 hover:text-ink-900">
            <X className="h-4.5 w-4.5" />
          </button>
        </header>
        <p className="px-5 pb-2 text-[13px] text-ink-500">הסימון מכניס פרק לקובץ. לחיצה על השם קופצת אליו.</p>
        <ul className="scroll-soft flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3">
          {CHAPTERS.map((c) => {
            const missing = c.missing(trip);
            const on = !missing && chosen.includes(c.id);
            const at = on ? pageOf(c.id) : 0;
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-1">
                <button
                  role="switch"
                  aria-checked={on}
                  aria-label={`${c.label} בקובץ`}
                  title={on ? 'להוציא מהקובץ' : 'להוסיף לקובץ'}
                  disabled={Boolean(missing)}
                  onClick={() => toggle(c.id)}
                  className="grid h-9 w-8 shrink-0 place-items-center rounded-xl transition enabled:hover:bg-sand-100 disabled:opacity-50"
                >
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 text-white transition" style={on ? { background: c.color, borderColor: c.color } : { borderColor: '#b4bcc9' }}>
                    {on && <Check className="h-3 w-3" strokeWidth={4} />}
                  </span>
                </button>
                <button
                  disabled={Boolean(missing)}
                  onClick={() => {
                    if (on) return jump(c.id);
                    added.current = c.id;
                    toggle(c.id);
                  }}
                  aria-current={on && here === c.id ? 'true' : undefined}
                  title={on ? 'מעבר לפרק' : 'להוסיף לקובץ ולעבור לפרק'}
                  className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-1.5 text-start transition enabled:hover:bg-sand-100 disabled:opacity-50"
                  style={on && here === c.id ? { background: `color-mix(in srgb, ${c.color} 11%, white)` } : undefined}
                >
                  <c.icon className="h-4 w-4 shrink-0" style={{ color: on ? c.color : '#6b7789' }} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[14px] leading-tight font-semibold ${on ? 'text-ink-900' : 'text-ink-600'}`}>{c.label}</span>
                    <span className="block text-[12px] leading-tight text-ink-500">{missing ?? c.hint}</span>
                  </span>
                  {at > 0 && (
                    <span className="flex shrink-0 items-center gap-0.5 text-[12px] text-ink-500 tabular-nums group-hover:text-ink-900">
                      עמ׳ {at}
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
                {c.id === 'cover' && on && covers.length > 1 && (
                  <button onClick={() => setCoverAt(coverAt + 1)} title="תמונה אחרת לשער" aria-label="תמונה אחרת לשער" className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-500 transition hover:bg-sand-100 hover:text-ink-900">
                    <RefreshCw className={`h-3.5 w-3.5 ${pending.cover ? 'animate-spin' : ''}`} />
                  </button>
                )}
                {c.id === 'emergency' && on && (
                  <div className="w-full ps-[38px] pe-2 pb-1">
                    <button onClick={() => setPolicyOpen(!policyOpen)} aria-expanded={policyOpen} className="text-[13px] font-semibold text-brand-700 hover:underline">
                      {policyOpen ? 'סגירת פרטי הביטוח' : trip.insurance ? 'עריכת פרטי הביטוח' : 'מילוי פרטי ביטוח'}
                    </button>
                    {policyOpen && <div className="mt-1.5 pb-1"><InsuranceForm narrow /></div>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <footer className="border-t border-sand-200 px-5 py-3.5">
          {note && <p className="mb-2 text-[13px] leading-snug text-coral-600">{note}</p>}
          <button
            onClick={() => void download()}
            disabled={saving || waiting.length > 0 || !pages.length}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 py-2.5 text-[15px] font-bold text-white transition hover:bg-brand-700 disabled:bg-ink-400"
          >
            {saving || waiting.length > 0 ? <LoaderCircle className="h-4.5 w-4.5 animate-spin" /> : <FileDown className="h-4.5 w-4.5" />}
            {saving ? 'יוצר את הקובץ…' : waiting.length ? `מכין ${waiting.join(', ')}…` : pages.length ? 'הורדת PDF' : 'לא נבחרו פרקים'}
          </button>
          <p className="mt-1.5 text-center text-[12px] text-ink-500">{pages.length === 1 ? 'עמוד אחד' : `${pages.length} עמודים`} בגודל A4</p>
        </footer>
      </aside>
      <div ref={view} onScroll={follow} onWheel={() => (goingTo.current = null)} onPointerDown={() => (goingTo.current = null)} onTouchMove={() => (goingTo.current = null)} className="scroll-soft min-h-0 min-w-0 flex-1 overflow-auto py-6">
        <div ref={sheets} className="mx-auto flex w-fit flex-col gap-6" style={{ zoom }}>
          {pages.map((page, i) => (
            <Sheet key={i} page={page} number={i + 1} title={title} />
          ))}
        </div>
      </div>
      <div className="pointer-events-none invisible fixed inset-0 overflow-hidden" aria-hidden>
        <div ref={measure} className="pdf-measure">
          {blocks
            .filter((b) => !b.full)
            .map((b) => (
              <div key={b.key} data-block={b.key} className="flow-root">
                {b.node}
              </div>
            ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Sheet({ page, number, title }: { page: Block[]; number: number; title: string }) {
  if (page[0].full) return <section className="pdf-page shadow-card" data-chapter={page[0].chapter}>{page[0].node}</section>;
  const { color } = CHAPTERS.find((c) => c.id === page[0].chapter)!;
  return (
    <section className="pdf-page shadow-card">
      <span className="absolute inset-x-0 top-0 h-[2.5mm]" style={{ background: color }} />
      <div className="pdf-body">
        {page.map((b) => (
          <div key={b.key} className="flow-root" data-chapter={b.opens ? b.chapter : undefined}>
            {b.node}
          </div>
        ))}
      </div>
      <footer className="absolute inset-x-[15mm] bottom-[7mm] flex items-center justify-between text-[8.5pt] text-ink-500">
        <span>{title} · הופק ב-EasyTrip</span>
        <b className="tabular-nums" style={{ color }}>{number}</b>
      </footer>
    </section>
  );
}
