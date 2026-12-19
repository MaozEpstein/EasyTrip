import { ExternalLink, LoaderCircle, Play, Plane, Search, TriangleAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BAGGAGE, DEFAULT_FARE_SETTINGS, MAX_RANGE_ROWS, fareRoute, fareRows, rangePairs, type FareHint, type FareScoutResult, type FareSettings } from '../../shared/fares';
import { addDaysISO } from '../../shared/flights';
import { useApp } from '../store';

const KEY = 'autoroute-fare-settings';
const load = (): FareSettings => {
  try {
    return { ...DEFAULT_FARE_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULT_FARE_SETTINGS;
  }
};
const day = (iso: string) => iso.split('-').reverse().slice(0, 2).join('.');

/** The button in the flight stage, and the big window it opens. */
export function FareScoutButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex shrink-0 items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-[13px] font-semibold text-white transition hover:bg-brand-700">
        <Search className="h-3.5 w-3.5" /> טיסות זולות
      </button>
      {open && <FareScoutWindow onClose={() => setOpen(false)} />}
    </>
  );
}

function FareScoutWindow({ onClose }: { onClose: () => void }) {
  const trip = useApp((s) => s.trip);
  const route = fareRoute(trip);
  const [settings, setSettings] = useState<FareSettings>(load);
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'failed' | 'nologin'>('idle');
  const [result, setResult] = useState<FareScoutResult | null>(null);
  const [ran, setRan] = useState(false);
  const set = (patch: Partial<FareSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  const run = async () => {
    if (!route) return;
    setRan(true);
    setState('running');
    setResult(null);
    try {
      const res = await fetch('/api/fare-scout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ route, settings }) });
      if (res.status === 401) return setState('nologin');
      if (!res.ok) return setState('failed');
      setResult((await res.json()) as FareScoutResult);
      setState('done');
    } catch {
      setState('failed');
    }
  };

  const rows = route ? fareRows(route, settings) : [];
  const baggage = BAGGAGE.find((b) => b.id === settings.baggage)!;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-900/40 p-4 backdrop-blur-[2px] max-md:p-0" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="טיסות זולות" className="flex h-[min(900px,95vh)] w-[min(1320px,97vw)] flex-col overflow-hidden rounded-3xl bg-sand-50 shadow-float ring-1 ring-sand-200 max-md:h-dvh max-md:w-screen max-md:rounded-none">
        <header className="flex items-center gap-2.5 border-b border-sand-200 bg-white px-6 py-3.5">
          <Plane className="h-5 w-5 text-brand-600" />
          <h2 className="text-[16px] font-bold">טיסות זולות</h2>
          {route && (
            <span className="text-[13px] text-ink-500">
              {route.from} ⇄ {route.to} · {route.out ? day(route.out) : 'בלי תאריך'}
              {route.out && route.back ? ` – ${day(route.back)}` : ''} · {route.adults} מבוגרים{route.children ? ` ו-${route.children} ילדים` : ''}
            </span>
          )}
          <div className="flex-1" />
          <button onClick={onClose} aria-label="סגור" className="grid h-8 w-8 place-items-center rounded-full text-ink-500 transition hover:bg-sand-100 hover:text-ink-900">
            <X className="h-4.5 w-4.5" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 max-md:flex-col max-md:overflow-y-auto">
          <aside className="w-[300px] shrink-0 space-y-5 overflow-y-auto border-e border-sand-200 bg-white p-5 max-md:w-full max-md:overflow-visible max-md:border-e-0 max-md:border-b">
            <div>
              <div className="mb-2 text-[13px] font-bold">מה כלול במחיר</div>
              <div className="grid gap-1.5">
                {BAGGAGE.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => set({ baggage: b.id })}
                    aria-pressed={settings.baggage === b.id}
                    className={`rounded-xl px-3 py-2 text-start transition ring-1 ${settings.baggage === b.id ? 'bg-brand-50 ring-brand-500' : 'bg-white ring-sand-200 hover:bg-sand-50'}`}
                  >
                    <div className="text-[14px] font-bold">{b.label}</div>
                    <div className="text-[12px] text-ink-500">{b.hint}</div>
                  </button>
                ))}
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2.5 text-[14px] font-semibold">
              <input type="checkbox" checked={settings.directOnly} onChange={(e) => set({ directOnly: e.target.checked })} className="h-4 w-4 accent-brand-600" />
              טיסות ישירות בלבד
            </label>
            <div>
              <div className="mb-2 text-[13px] font-bold">איך לבחור תאריכים</div>
              <div className="flex gap-1.5">
                {([false, true] as const).map((v) => (
                  <button
                    key={String(v)}
                    onClick={() => (v && !settings.rangeFrom && route ? set({ useRange: true, rangeFrom: route.out ?? addDaysISO(new Date().toISOString().slice(0, 10), 30), rangeTo: addDaysISO(route.back ?? route.out ?? addDaysISO(new Date().toISOString().slice(0, 10), 30), 14) }) : set({ useRange: v }))}
                    aria-pressed={settings.useRange === v}
                    className={`h-8 flex-1 rounded-full text-[13px] font-bold transition ${settings.useRange === v ? 'bg-brand-600 text-white' : 'bg-sand-100 text-ink-700 hover:bg-sand-200'}`}
                  >
                    {v ? 'טווח ימים' : 'תאריכים קבועים'}
                  </button>
                ))}
              </div>
            </div>
            {settings.useRange && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[12px] font-semibold text-ink-500">
                    מתאריך
                    <input type="date" value={settings.rangeFrom ?? ''} onChange={(e) => set({ rangeFrom: e.target.value || null })} className="mt-1 w-full rounded-lg bg-white px-2 py-1.5 text-[13px] text-ink-900 ring-1 ring-sand-200" />
                  </label>
                  <label className="text-[12px] font-semibold text-ink-500">
                    עד תאריך
                    <input type="date" value={settings.rangeTo ?? ''} onChange={(e) => set({ rangeTo: e.target.value || null })} className="mt-1 w-full rounded-lg bg-white px-2 py-1.5 text-[13px] text-ink-900 ring-1 ring-sand-200" />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[12px] font-semibold text-ink-500">
                    לפחות ימים
                    <input type="number" min={1} max={60} value={settings.minDays} onChange={(e) => { const n = Math.max(1, Number(e.target.value) || 1); set({ minDays: n, maxDays: Math.max(n, settings.maxDays) }); }} className="mt-1 w-full rounded-lg bg-white px-2 py-1.5 text-[13px] text-ink-900 ring-1 ring-sand-200" />
                  </label>
                  <label className="text-[12px] font-semibold text-ink-500">
                    לכל היותר
                    <input type="number" min={1} max={60} value={settings.maxDays} onChange={(e) => { const n = Math.max(1, Number(e.target.value) || 1); set({ maxDays: n, minDays: Math.min(n, settings.minDays) }); }} className="mt-1 w-full rounded-lg bg-white px-2 py-1.5 text-[13px] text-ink-900 ring-1 ring-sand-200" />
                  </label>
                </div>
                <div className="text-[12px] text-ink-500">
                  {rangePairs(settings) === 0
                    ? 'בחרו טווח תאריכים תקין: ההמראה והחזרה חייבות להיכנס בתוכו.'
                    : `נמצאו ${rangePairs(settings)} זוגות תאריכים${rangePairs(settings) > MAX_RANGE_ROWS ? `. מוצגים הראשונים (${MAX_RANGE_ROWS}), כדאי לצמצם` : ''}.`}
                </div>
              </div>
            )}
            <div className={settings.useRange ? 'hidden' : ''}>
              <div className="mb-2 text-[13px] font-bold">גמישות בתאריכים</div>
              <div className="flex gap-1.5">
                {[0, 1, 2, 3].map((n) => (
                  <button key={n} onClick={() => set({ flexDays: n })} aria-pressed={settings.flexDays === n} className={`h-8 flex-1 rounded-full text-[13px] font-bold transition ${settings.flexDays === n ? 'bg-brand-600 text-white' : 'bg-sand-100 text-ink-700 hover:bg-sand-200'}`}>
                    {n === 0 ? 'מדויק' : `±${n}`}
                  </button>
                ))}
              </div>
              <div className="mt-1 text-[12px] text-ink-500">ימים לפני ואחרי התאריכים שנבחרו, לכיוון הלוך וחזור יחד.</div>
            </div>
            <button
              onClick={run}
              disabled={!route || state === 'running' || (settings.useRange && rangePairs(settings) === 0)}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-ink-900 px-4 py-2.5 text-[14px] font-bold text-white transition hover:bg-ink-700 disabled:opacity-40"
            >
              {state === 'running' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} {state === 'running' ? 'מחפש…' : 'הרצה'}
            </button>
            {!route && <p className="text-[13px] text-amber-600">בחרו יעד בשלב המסגרת, ואז אפשר להריץ. תאריכים ושדות תעופה אינם חובה.</p>}
            <p className="text-[12px] leading-relaxed text-ink-400">ההרצה שולחת רק את המסלול, התאריכים ומגבלת התיק לחיפוש ברשת של Claude. שום פרט אישי לא נשלח.</p>
          </aside>

          <main className="min-w-0 flex-1 overflow-y-auto p-6">
            <h3 className="mb-2 text-[15px] font-bold">מה נמצא ברשת</h3>
            {!ran && <p className="mb-5 text-[13px] text-ink-500">לחצו ״הרצה״ כדי לחפש אינדיקציות למחירים. התוצאות הן הערכות בלבד, ולא הצעה שאפשר להזמין. את המחיר האמיתי רואים באתר, בלשונית שנפתחת מהקישורים למטה.</p>}
            {state === 'running' && <p className="mb-5 flex items-center gap-2 text-[13px] text-ink-600"><LoaderCircle className="h-4 w-4 animate-spin" /> מחפש באתרי הטיסות… זה לוקח כחצי דקה עד שתיים.</p>}
            {state === 'nologin' && <Notice>לא נמצאה התחברות של Claude Code במחשב, ולכן אי אפשר להריץ את החיפוש. הקישורים למטה עובדים גם בלי זה.</Notice>}
            {state === 'failed' && <Notice>החיפוש לא הצליח הפעם. אפשר לנסות שוב, והקישורים למטה עובדים גם בלי זה.</Notice>}
            {state === 'done' && result && (
              <div className="mb-6">
                {result.summary && <p className="mb-3 text-[14px] text-ink-700">{result.summary}</p>}
                {result.hints.length === 0 ? (
                  <Notice>לא נמצאו מחירים שאפשר להסתמך עליהם. נסו את הקישורים למטה.</Notice>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                    {result.hints.map((h, i) => (
                      <Hint key={i} h={h} />
                    ))}
                  </div>
                )}
                <p className="mt-3 flex items-start gap-1.5 text-[12px] text-ink-500">
                  <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" /> הערכות מדפי חיפוש, ללא אימות. מחיר ״החל מ״ כולל לרוב תיק קטן בלבד. בדקו תמיד באתר לפי התאריכים והתיק שלכם.
                </p>
              </div>
            )}

            <h3 className="mt-2 mb-1 text-[15px] font-bold">חיפוש באתרים · {baggage.label}{settings.directOnly ? ' · ישירות' : ''}</h3>
            <p className="mb-3 text-[13px] text-ink-500">כל שורה היא זוג תאריכים. הקישורים נפתחים כשהמסלול והתאריכים כבר מלאים. בדקו באתר שסינון ״ישירות״ התקבל, ובחרו שם את התיק. הקישורים בלי חשבון ובלי מזהה מעקב.</p>
            {rows.length === 0 ? (
              <Notice>בחרו יעד כדי להציג קישורים.</Notice>
            ) : (
              <div className="space-y-2">
                {rows.map((r) => (
                  <div key={`${r.out}-${r.back}`} className={`flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-2.5 shadow-card ring-1 ${!settings.useRange && r.shift === 0 ? 'ring-brand-500' : 'ring-sand-200'}`}>
                    <div className="w-[170px] shrink-0 text-[14px] font-bold">
                      {r.out ? day(r.out) : 'בלי תאריך'}
                      {r.out && r.back ? ` – ${day(r.back)}` : ''}
                      <span className="ms-2 block text-[12px] font-medium text-ink-400">{!r.out ? 'הקישורים נפתחים בלי תאריך, למלא באתר' : settings.useRange ? `${r.shift} ימים` : r.shift === 0 ? 'התאריכים שלכם' : r.shift > 0 ? `+${r.shift} ימים` : `${r.shift} ימים`}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {r.links.map((l) => (
                        <Anchor key={l.id} href={l.url}>
                          {l.label}
                        </Anchor>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <div className="mb-4 rounded-xl bg-amber-50 px-4 py-2.5 text-[13px] text-ink-700 ring-1 ring-amber-200">{children}</div>;
}

function Anchor({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer" className="flex items-center gap-1.5 rounded-full bg-sand-100 px-3 py-1.5 text-[13px] font-semibold text-ink-900 transition hover:bg-sand-200">
      {children} <ExternalLink className="h-3 w-3 opacity-70" />
    </a>
  );
}

function Hint({ h }: { h: FareHint }) {
  return (
    <div className="rounded-2xl bg-white p-3.5 shadow-card ring-1 ring-sand-200">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[17px] font-bold">{h.price}</span>
        {h.estimate && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-semibold text-amber-600 ring-1 ring-amber-200">הערכה בלבד</span>}
      </div>
      <div className="mt-1 text-[13px] text-ink-700">{h.airline || 'חברה לא צוינה'}</div>
      <div className="text-[12px] text-ink-500">{h.dates || 'תאריכים לא צוינו'}</div>
      <div className="mt-2 flex items-center gap-2 text-[12px] text-ink-400">
        <span className="min-w-0 flex-1 truncate">{h.source}</span>
        {h.url && (
          <a href={h.url} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer" className="flex shrink-0 items-center gap-1 font-semibold text-brand-600 hover:underline">
            לדף <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}
