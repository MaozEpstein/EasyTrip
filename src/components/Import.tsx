import { AlertTriangle, Bed, BusFront, Car, Check, FileText, Plane, Plus, ShieldPlus, Ticket, TrainFront, Upload, Utensils, X, Loader2, Ship, Briefcase } from 'lucide-react';
import { useRef, useState } from 'react';
import { create } from 'zustand';
import type { BookingItem, BookingKind, Extraction } from '../../shared/bookings';
import { planImport, type Proposal } from '../../shared/importplan';
import { dayDate } from '../../shared/shabbat';
import { toast } from '../lib/toast';
import { usePhone } from '../lib/phone';
import { useApp } from '../store';

interface ImportUi {
  open: boolean;
  show: () => void;
  close: () => void;
}
export const useImportUi = create<ImportUi>((set) => ({ open: false, show: () => set({ open: true }), close: () => set({ open: false }) }));

type Doc = { id: number; name: string; text: string };
type Result = Extraction & { removed: string[]; merged: number };

const ICON: Record<BookingKind, typeof Plane> = { flight: Plane, lodging: Bed, car: Car, train: TrainFront, bus: BusFront, ferry: Ship, transfer: Car, activity: Ticket, restaurant: Utensils, insurance: ShieldPlus, other: Briefcase };
const KIND_NAME: Record<BookingKind, string> = { flight: 'טיסה', lodging: 'לינה', car: 'רכב שכור', train: 'רכבת', bus: 'אוטובוס', ferry: 'מעבורת', transfer: 'הסעה', activity: 'פעילות', restaurant: 'מסעדה', insurance: 'ביטוח', other: 'אחר' };
const MAX_DOCS = 24;
const FILE_TYPES = '.txt,.eml,.html,.htm,.ics,.json,.md,.csv,text/*';

export function ImportDialog() {
  const open = useImportUi((s) => s.open);
  return open ? <Window /> : null;
}

const when = (i: BookingItem) => {
  const dm = (d: string | null) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(2, 4)}` : null);
  const { start, end } = i;
  if (start.date && end.date && start.date === end.date && start.time && end.time) return `${dm(start.date)} · ${start.time}–${end.time}`;
  const a = [dm(start.date), start.time].filter(Boolean).join(' ');
  const b = [dm(end.date), end.time].filter(Boolean).join(' ');
  return a && b ? `${a} עד ${b}` : a || b || 'ללא תאריך';
};

function Window() {
  const { close } = useImportUi.getState();
  const phone = usePhone();
  const trip = useApp((s) => s.trip);
  const provider = useApp((s) => s.provider);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [draft, setDraft] = useState('');
  const [state, setState] = useState<'idle' | 'reading' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [withPrices, setWithPrices] = useState(false);
  const next = useRef(1);
  const file = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  const addText = (name: string, text: string) => {
    const t = text.trim();
    if (!t) return;
    setDocs((d) => (d.length >= MAX_DOCS ? d : [...d, { id: next.current++, name, text: t }]));
  };
  const addFiles = async (list: FileList | File[]) => {
    for (const f of Array.from(list).slice(0, MAX_DOCS)) {
      if (f.size > 2_000_000) {
        setError(`הקובץ ${f.name} גדול מדי (עד 2MB). אפשר להעתיק ממנו את הטקסט.`);
        continue;
      }
      if (/\.(pdf|docx?|png|jpe?g|heic)$/i.test(f.name)) {
        setError(`הקובץ ${f.name}: קבצי PDF, Word ותמונות עדיין לא נקראים. אפשר לפתוח אותו, לסמן את הטקסט ולהדביק כאן.`);
        continue;
      }
      addText(f.name, await f.text());
    }
  };

  const proposals: Proposal[] = result ? planImport(trip, result.items) : [];
  const read = async () => {
    const all = [...docs.map((d) => d.text), ...(draft.trim() ? [draft.trim()] : [])];
    if (!all.length) return;
    if (draft.trim()) {
      addText('הדבקה', draft);
      setDraft('');
    }
    setState('reading');
    setError(null);
    abort.current = new AbortController();
    try {
      const r = await fetch('/api/bookings/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docs: all, provider, tripFrom: trip.startDate ?? null, tripTo: trip.startDate ? dayDate(trip, trip.daysCount) : null }),
        signal: abort.current.signal,
      });
      if (!r.ok) {
        const code = ((await r.json().catch(() => ({}))) as { error?: string }).error;
        setError(code === 'no-provider' ? 'העוזר לא מחובר: צריך מפתח או התחברות כדי לקרוא הזמנות (בהגדרות).' : code === 'no-login' ? 'אין התחברות פעילה ל-Claude במחשב.' : /429|quota/i.test(code ?? '') ? 'המכסה של העוזר נגמרה לעכשיו. אפשר לנסות שוב מאוחר יותר או להחליף ספק בהגדרות.' : 'הקריאה נכשלה. אפשר לנסות שוב.');
        setState('idle');
        return;
      }
      const data = (await r.json()) as Result;
      setResult(data);
      const plan = planImport(trip, data.items);
      setPicked(Object.fromEntries(plan.map((p) => [p.id, p.on])));
      setState('done');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('אין חיבור לשרת. אפשר לנסות שוב.');
      setState('idle');
    }
  };

  const apply = () => {
    const { dispatch, undoMany } = useApp.getState();
    const before = useApp.getState().past.length;
    let n = 0;
    for (const p of proposals) {
      if (!picked[p.id]) continue;
      n++;
      for (const c of p.commands) dispatch(c);
      if (withPrices) for (const c of p.expense) dispatch(c);
    }
    const steps = useApp.getState().past.length - before;
    close();
    toast(n === 1 ? 'הזמנה אחת נוספה לטיול.' : `${n} הזמנות נוספו לטיול.`, steps > 0 ? { label: 'ביטול', run: () => undoMany(steps) } : undefined);
  };
  const chosen = proposals.filter((p) => picked[p.id]);

  return (
    <div className={`fixed inset-0 z-[80] flex bg-ink-900/45 backdrop-blur-[2px] ${phone ? 'items-end' : 'items-center justify-center p-4'}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="ייבוא מאישורי הזמנה"
        className={`animate-rise flex w-full flex-col overflow-hidden bg-sand-50 shadow-float ${phone ? 'max-h-[94dvh] rounded-t-[28px]' : 'max-h-[92vh] max-w-[720px] rounded-[28px] ring-1 ring-sand-200'}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
        }}
      >
        <div className="flex items-center gap-2 border-b border-sand-200 bg-white px-5 py-3.5">
          <h2 className="text-[17px] font-extrabold">ייבוא מאישורי הזמנה</h2>
          <button onClick={close} aria-label="סגירה" className="ms-auto grid h-9 w-9 place-items-center rounded-full text-ink-500 hover:bg-sand-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="scroll-soft min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {state !== 'done' && (
            <>
              <p className="text-[13.5px] leading-relaxed text-ink-600">מדביקים כאן מיילים של טיסות, מלונות, רכב, רכבות וכרטיסים, כמה שרוצים בבת אחת. אפשר גם לגרור קבצים (מייל שמור, HTML, יומן ICS, טקסט). העוזר קורא אותם ומציג רשימה, ושום דבר לא נכנס לטיול לפני שאישרתם.</p>
              <div className="space-y-2">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onPaste={(e) => {
                    // A paste into an empty box is a whole document: it becomes a card at once, so the next one can follow.
                    const t = e.clipboardData.getData('text');
                    if (t.length > 40 && !draft.trim()) {
                      e.preventDefault();
                      addText('הדבקה', t);
                    }
                  }}
                  rows={4}
                  placeholder="הדביקו כאן אישור הזמנה. כל הדבקה נוספת כמסמך נפרד."
                  aria-label="הדבקת אישור הזמנה"
                  className="w-full resize-y rounded-2xl bg-white p-3 text-[14px] leading-relaxed ring-1 ring-sand-300 focus:ring-2 focus:ring-brand-400 focus:outline-none"
                />
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => { addText('הדבקה', draft); setDraft(''); }} disabled={!draft.trim()} className="flex h-10 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-bold text-ink-700 ring-1 ring-sand-300 hover:bg-white disabled:opacity-40">
                    <Plus className="h-4 w-4" /> הוספה כמסמך
                  </button>
                  <button onClick={() => file.current?.click()} className="flex h-10 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-bold text-ink-700 ring-1 ring-sand-300 hover:bg-white">
                    <Upload className="h-4 w-4" /> בחירת קבצים
                  </button>
                  <input ref={file} type="file" multiple accept={FILE_TYPES} className="hidden" aria-label="בחירת קבצים" onChange={(e) => e.target.files && void addFiles(e.target.files).then(() => (e.target.value = ''))} />
                </div>
              </div>
              {docs.length > 0 && (
                <ul className="space-y-1.5" aria-label="מסמכים שנוספו">
                  {docs.map((d, i) => (
                    <li key={d.id} className="flex items-center gap-2.5 rounded-xl bg-white px-3 py-2 text-[13px] ring-1 ring-sand-200">
                      <FileText className="h-4 w-4 shrink-0 text-ink-400" />
                      <span className="min-w-0 flex-1 truncate">
                        <b>מסמך {i + 1}</b> · {d.name} · {d.text.length.toLocaleString('he-IL')} תווים
                        <span className="ms-2 text-ink-400">{d.text.replace(/\s+/g, ' ').slice(0, 60)}</span>
                      </span>
                      <button onClick={() => setDocs((l) => l.filter((x) => x.id !== d.id))} aria-label={`הסרת מסמך ${i + 1}`} className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-500 hover:bg-sand-100">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-700">{error}</p>}
            </>
          )}
          {state === 'done' && result && (
            <div className="space-y-4">
              {result.warnings.length > 0 && (
                <ul className="space-y-1 rounded-2xl bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900 ring-1 ring-amber-200">
                  {result.warnings.map((w, i) => (
                    <li key={i} className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}</li>
                  ))}
                </ul>
              )}
              {result.removed.length > 0 && (
                <details className="text-[12.5px] text-ink-500">
                  <summary className="cursor-pointer font-semibold">פרטים שלא נמצאו במסמך ולכן לא נשמרו ({result.removed.length})</summary>
                  <ul className="mt-1 list-disc ps-5">{result.removed.map((w, i) => <li key={i}>{w}</li>)}</ul>
                </details>
              )}
              {proposals.length === 0 ? (
                <p className="rounded-2xl bg-white px-4 py-6 text-center text-[14px] text-ink-600 ring-1 ring-sand-200">לא נמצאו בהודעות הזמנות. אם זה אישור אמיתי, כדאי להדביק אותו שוב בשלמותו.</p>
              ) : (
                <ul className="space-y-2" aria-label="מה ייכנס לטיול">
                  {proposals.map((p) => {
                    const Icon = ICON[p.item.kind];
                    const on = Boolean(picked[p.id]);
                    return (
                      <li key={p.id} className={`rounded-2xl bg-white p-3 ring-1 transition ${on ? 'ring-brand-300' : 'ring-sand-200'}`}>
                        <label className="flex cursor-pointer items-start gap-3">
                          <input type="checkbox" checked={on} onChange={(e) => setPicked((s) => ({ ...s, [p.id]: e.target.checked }))} className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-brand-500,#0e8a7d)]" aria-label={p.item.title} />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <Icon className="h-4 w-4 shrink-0 text-ink-500" />
                              <span className="text-[14.5px] font-extrabold">{p.item.title}</span>
                              <span className="rounded-full bg-sand-100 px-2 py-0.5 text-[11px] font-semibold text-ink-600">{KIND_NAME[p.item.kind]}</span>
                              {p.item.status === 'cancelled' && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700">בוטלה</span>}
                              {p.item.status === 'changed' && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">עודכנה</span>}
                              {p.known && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">כבר בטיול: תתעדכן</span>}
                            </span>
                            <span className="mt-1 block text-[13px] text-ink-600">{when(p.item)}{p.item.reference ? ` · ${p.item.reference}` : ''}{p.item.price ? ` · ${p.item.price.amount.toLocaleString('he-IL')} ${p.item.price.currency}` : ''}</span>
                            <span className="mt-0.5 block text-[12.5px] font-semibold text-brand-700">{p.where}</span>
                            {p.warnings.map((w, i) => (
                              <span key={i} className="mt-1 block text-[12.5px] leading-snug text-amber-800">{w}</span>
                            ))}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              {proposals.some((p) => p.expense.length) && (
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-3 text-[13.5px] ring-1 ring-sand-200">
                  <input type="checkbox" checked={withPrices} onChange={(e) => setWithPrices(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
                  <span><b>להוסיף את המחירים לתקציב כהוצאות ששולמו.</b><br /><span className="text-ink-500">כדאי לסמן רק מה ששולם בפועל, ולא להוסיף מחיר שכבר רשום בתקציב.</span></span>
                </label>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-sand-200 bg-white px-5 py-3">
          {state !== 'done' ? (
            <>
              <button onClick={() => void read()} disabled={state === 'reading' || (!docs.length && !draft.trim())} className="flex h-11 items-center gap-2 rounded-full bg-brand-500 px-6 text-[14px] font-bold text-white shadow-card hover:bg-brand-600 disabled:opacity-40">
                {state === 'reading' ? <><Loader2 className="h-4 w-4 animate-spin" /> קורא {docs.length || 1} {docs.length > 1 ? 'מסמכים' : 'מסמך'}…</> : docs.length + (draft.trim() ? 1 : 0) > 1 ? `קריאת ${docs.length + (draft.trim() ? 1 : 0)} המסמכים` : 'קריאה'}
              </button>
              {state === 'reading' && <button onClick={() => abort.current?.abort()} className="h-11 rounded-full px-4 text-[13.5px] font-semibold text-ink-700 ring-1 ring-sand-300 hover:bg-sand-50">עצירה</button>}
            </>
          ) : (
            <>
              <button onClick={apply} disabled={!chosen.length} className="flex h-11 items-center gap-2 rounded-full bg-brand-500 px-6 text-[14px] font-bold text-white shadow-card hover:bg-brand-600 disabled:opacity-40">
                <Check className="h-4 w-4" /> הוספה לטיול ({chosen.length})
              </button>
              <button onClick={() => { setState('idle'); setResult(null); }} className="h-11 rounded-full px-4 text-[13.5px] font-semibold text-ink-700 ring-1 ring-sand-300 hover:bg-sand-50">חזרה למסמכים</button>
            </>
          )}
          <button onClick={close} className="ms-auto h-11 rounded-full px-4 text-[13.5px] font-semibold text-ink-600 hover:bg-sand-100">סגירה</button>
        </div>
      </div>
    </div>
  );
}
