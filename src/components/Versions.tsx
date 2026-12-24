import { Check, ChevronDown, FileText, GitBranch, LoaderCircle, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { compareVersions } from '../../shared/compare';
import { saveComparison } from '../lib/compare';
import { useRates } from '../lib/rates';
import { openVersion, saveAsVersion, tripOfVersion, versionsOf, type Version } from '../lib/versions';
import { useApp } from '../store';

/** The versions of this trip, under its name: switch to another one, or keep this one and branch a new one off it. */
export function VersionChip({ className = '' }: { className?: string }) {
  const trip = useApp((s) => s.trip);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Version[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [comparing, setComparing] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const rates = useRates(comparing);
  const family = trip.family ?? null;
  const empty = trip.daysCount === 0 && Object.keys(trip.places).length === 0;
  useEffect(() => {
    if (!open) return;
    setList(null);
    if (family) void versionsOf(family.id).then(setList);
    else setList([]);
  }, [open, family?.id]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open]);
  if (empty) return null;
  const close = () => {
    setOpen(false);
    setAdding(false);
    setComparing(false);
    setNote('');
  };
  // The versions that can be compared: the saved ones and the examples, and the one open now (it may hold changes not saved yet).
  const entries = family && list ? [...list.filter((v) => v.label !== family.label).map((v) => ({ key: `${v.kind}:${v.id}`, label: v.label, version: v as Version | null })), { key: 'live', label: family.label, version: null }] : [];
  const compare = async () => {
    setBusy(true);
    setNote('');
    const picked = entries.filter((e) => chosen.includes(e.key));
    const trips = await Promise.all(picked.map(async (e) => ({ label: e.label, trip: e.version ? await tripOfVersion(e.version) : useApp.getState().trip })));
    if (trips.some((t) => !t.trip)) {
      setBusy(false);
      return setNote('לא הצלחתי לטעון אחת הגרסאות.');
    }
    const c = compareVersions(trips as { label: string; trip: typeof trip }[], rates?.rates ?? null, trip.budget.currency);
    const r = await saveComparison(c, family!.name);
    setBusy(false);
    setNote(r === 'failed' ? 'הקובץ לא נוצר. נסו שוב בעוד רגע.' : r === 'printed' ? 'נפתח חלון הדפסה: שם בוחרים "שמירה כ-PDF".' : 'הקובץ נשמר.');
  };
  const go = async (v: Version) => {
    setBusy(true);
    const ok = await openVersion(v);
    setBusy(false);
    if (ok) close();
    else setNote('לא הצלחתי לפתוח את הגרסה הזו.');
  };
  const save = async () => {
    setBusy(true);
    const r = await saveAsVersion(label);
    setBusy(false);
    if (r === 'ok') {
      setLabel('');
      close();
    } else setNote(r === 'full' ? 'אין עוד מקום בדפדפן. אפשר למחוק טיול שמור.' : 'השמירה לא הצליחה. נסו שוב.');
  };
  return (
    <div className={`relative ${className}`}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={family ? `גרסאות של "${family.name}"` : 'לשמור גרסה נוספת של הטיול'}
        className={`flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold transition ${family ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100' : 'text-ink-500 ring-1 ring-sand-200 hover:bg-white hover:text-ink-800'}`}
      >
        <GitBranch className="h-3 w-3 shrink-0" />
        <span className="truncate">{family ? family.label : 'גרסאות'}</span>
        <ChevronDown className="h-3 w-3 shrink-0" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={close} />
          <div role="menu" dir="rtl" className="animate-rise absolute start-0 top-full z-50 mt-1.5 w-[290px] max-w-[88vw] rounded-2xl bg-white p-2 shadow-float ring-1 ring-sand-200">
            {family && (
              <>
                <div className="px-2 pt-1 pb-1.5 text-[12px] font-semibold text-ink-500">גרסאות של "{family.name}"</div>
                {list === null && <div className="px-2 py-2 text-[13px] text-ink-500">טוען…</div>}
                {list?.map((v) => {
                  const here = v.label === family.label;
                  return (
                    <button key={`${v.kind}:${v.id}`} role="menuitem" disabled={busy || here} onClick={() => void go(v)} className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start text-[13.5px] transition ${here ? 'bg-brand-50 font-bold text-brand-800' : 'font-medium text-ink-800 hover:bg-sand-100'}`}>
                      {here ? <Check className="h-4 w-4 shrink-0" /> : <span className="h-4 w-4 shrink-0" />}
                      <span className="min-w-0 flex-1 truncate">{v.label}</span>
                      <span className="shrink-0 text-[11px] font-medium text-ink-400">{v.kind === 'example' ? 'דוגמה' : 'שמור'}</span>
                    </button>
                  );
                })}
                {list && list.every((v) => v.label !== family.label) && (
                  <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-2.5 py-2 text-[13.5px] font-bold text-brand-800">
                    <Check className="h-4 w-4 shrink-0" /> <span className="min-w-0 flex-1 truncate">{family.label}</span>
                    <span className="shrink-0 text-[11px] font-medium text-brand-700/70">פתוחה עכשיו</span>
                  </div>
                )}
                <div className="my-1.5 border-t border-sand-200" />
              </>
            )}
            {comparing ? (
              <div className="space-y-2 p-1.5">
                <div className="text-[12.5px] font-semibold text-ink-700">אילו גרסאות להשוות? (עד 6)</div>
                {entries.map((e) => (
                  <label key={e.key} className="flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-[13.5px] hover:bg-sand-100">
                    <input type="checkbox" checked={chosen.includes(e.key)} disabled={!chosen.includes(e.key) && chosen.length >= 6} onChange={() => setChosen((c) => (c.includes(e.key) ? c.filter((k) => k !== e.key) : [...c, e.key]))} />
                    <span className="min-w-0 flex-1 truncate">{e.label}</span>
                    {e.key === 'live' && <span className="shrink-0 text-[11px] text-ink-400">פתוחה עכשיו</span>}
                  </label>
                ))}
                <p className="text-[12px] leading-snug text-ink-500">נוצר קובץ PDF: מספרים זה לצד זה, מה שונה בתחנות, ויום אחרי יום.</p>
                <div className="flex items-center gap-2">
                  <button onClick={() => void compare()} disabled={busy || chosen.length < 2} className="flex items-center gap-1.5 rounded-full bg-brand-600 px-4 py-1.5 text-[13px] font-bold text-white disabled:opacity-50">
                    {busy && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />} הפק קובץ השוואה
                  </button>
                  <button onClick={() => setComparing(false)} className="rounded-full px-3 py-1.5 text-[13px] font-medium text-ink-600 hover:bg-sand-100">
                    חזרה
                  </button>
                </div>
              </div>
            ) : adding ? (
              <div className="space-y-2 p-1.5">
                <label className="block text-[12.5px] font-semibold text-ink-700">
                  איך לקרוא לגרסה החדשה?
                  <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && void save()} maxLength={60} placeholder="למשל: בלי רכב, עם עוד יום" className="mt-1 h-9 w-full rounded-xl bg-sand-50 px-3 text-[14px] font-normal ring-1 ring-sand-200 outline-none focus:ring-brand-400" />
                </label>
                <p className="text-[12px] leading-snug text-ink-500">הטיול כמו שהוא עכשיו נשמר, וגרסה חדשה נפתחת כהעתק שלו. שינויים בה לא ישנו את הקודמת.</p>
                <div className="flex items-center gap-2">
                  <button onClick={() => void save()} disabled={busy} className="flex items-center gap-1.5 rounded-full bg-brand-600 px-4 py-1.5 text-[13px] font-bold text-white disabled:opacity-60">
                    {busy && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />} שמור גרסה
                  </button>
                  <button onClick={() => setAdding(false)} className="rounded-full px-3 py-1.5 text-[13px] font-medium text-ink-600 hover:bg-sand-100">
                    ביטול
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button role="menuitem" onClick={() => setAdding(true)} className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start text-[13.5px] font-semibold text-brand-700 transition hover:bg-brand-50">
                  <Plus className="h-4 w-4" /> שמור כגרסה חדשה
                </button>
                {family && entries.length >= 2 && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      setChosen(entries.slice(0, 6).map((e) => e.key));
                      setComparing(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start text-[13.5px] font-semibold text-brand-700 transition hover:bg-brand-50"
                  >
                    <FileText className="h-4 w-4" /> השוואה בין הגרסאות
                  </button>
                )}
              </>
            )}
            {note && <p className="px-2.5 pt-1 pb-0.5 text-[12px] text-coral-600">{note}</p>}
          </div>
        </>
      )}
    </div>
  );
}
