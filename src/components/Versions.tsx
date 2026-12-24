import { Check, ChevronDown, GitBranch, LoaderCircle, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { openVersion, saveAsVersion, versionsOf, type Version } from '../lib/versions';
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
    setNote('');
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
            {adding ? (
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
              <button role="menuitem" onClick={() => setAdding(true)} className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start text-[13.5px] font-semibold text-brand-700 transition hover:bg-brand-50">
                <Plus className="h-4 w-4" /> שמור כגרסה חדשה
              </button>
            )}
            {note && <p className="px-2.5 pt-1 pb-0.5 text-[12px] text-coral-600">{note}</p>}
          </div>
        </>
      )}
    </div>
  );
}
