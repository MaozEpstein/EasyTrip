import { Check, CloudDownload, CloudOff, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useInstall } from '../lib/install';
import { clearDownload, downloadTrip, estimate, storageLeftMb, tripDays, useOffline, useOfflineMeta, type Progress } from '../lib/offline';
import { dayColor } from '../lib/meta';
import { useApp } from '../store';

const when = (t: number) => new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
const mb = (bytes: number) => Math.max(1, Math.round(bytes / 1048576));

/** Download the trip to this device, so the day screen and the map work with no signal. */
export function OfflineDialog({ onClose }: { onClose: () => void }) {
  const trip = useApp((s) => s.trip);
  const meta = useOfflineMeta();
  const install = useInstall();
  const all = useMemo(() => tripDays(trip), [trip]);
  const [days, setDays] = useState<number[]>(() => (meta ? meta.days.filter((d) => all.includes(d)) : all));
  const [progress, setProgress] = useState<Progress | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const busy = progress !== null;
  const size = useMemo(() => estimate(trip, days), [trip, days]);

  useEffect(() => {
    void storageLeftMb().then(setLeft);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !ctl.current && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const start = async () => {
    setProblem(null);
    ctl.current = new AbortController();
    setProgress({ phase: 'מתחיל', done: 0, total: 1 });
    try {
      await downloadTrip(trip, days, setProgress, ctl.current.signal);
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === 'AbortError';
      setProblem(aborted ? 'ההורדה נעצרה. מה שכבר ירד נשמר.' : e instanceof Error && e.message ? e.message : 'ההורדה לא הצליחה. אפשר לנסות שוב.');
    } finally {
      ctl.current = null;
      setProgress(null);
    }
  };

  const toggle = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort((a, b) => a - b)));
  const tight = left !== null && size.mb * 2 > left;

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-ink-900/40 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="הורדה לשימוש בלי קליטה" className="animate-rise max-h-[90vh] w-full max-w-[480px] overflow-y-auto rounded-[28px] bg-white p-6 shadow-float ring-1 ring-sand-200">
        <div className="flex items-start justify-between gap-3">
          <h2 className="flex items-center gap-2 text-[19px] font-extrabold text-ink-900">
            <CloudDownload className="h-5 w-5 text-brand-600" /> הורדה לשימוש בלי קליטה
          </h2>
          {!busy && (
            <button onClick={onClose} aria-label="סגור" className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-sand-100 hover:text-ink-900">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-600">
          שומרים במכשיר את התוכנית, את המפה סביב המקומות, את התמונות ואת מזג האוויר (כולל פירוט לפי שעות, כפי שהיה ברגע ההורדה). אחרי זה אפשר לפתוח את הטיול גם בהרים, בטיסה ובחו״ל בלי גלישה. ההורדה צריכה קליטה, כדאי לעשות אותה בבית או במלון.
        </p>

        {meta && (
          <div className="mt-4 flex items-start gap-2 rounded-2xl bg-brand-50 p-3 text-[13px] text-brand-800">
            <Check className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              הורד ב-{when(meta.at)} · כ-{mb(meta.bytes)} מ״ב · {meta.days.length === all.length ? 'כל הימים' : `ימים ${meta.days.join(', ')}`}. אם שינית את התוכנית, כדאי להוריד שוב.
            </span>
          </div>
        )}

        <h3 className="mt-5 text-[13px] font-bold text-ink-900">אילו ימים להוריד</h3>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {all.map((d) => {
            const on = days.includes(d);
            return (
              <button
                key={d}
                disabled={busy}
                aria-pressed={on}
                onClick={() => toggle(d)}
                className={`h-8 min-w-8 rounded-full px-3 text-[13px] font-bold transition disabled:opacity-60 ${on ? 'text-white' : 'bg-white text-ink-700 ring-1 ring-sand-200'}`}
                style={on ? { background: dayColor(d) } : undefined}
              >
                {d}
              </button>
            );
          })}
          <button disabled={busy} onClick={() => setDays(days.length === all.length ? [] : all)} className="h-8 rounded-full px-3 text-[12px] font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-60">
            {days.length === all.length ? 'נקה הכול' : 'כל הימים'}
          </button>
        </div>
        <p className="mt-2 text-[12px] text-ink-500">
          {days.length === 0 ? 'לא נבחרו ימים.' : `כ-${size.mb} מ״ב: מפה של ${size.tiles.toLocaleString('he-IL')} קטעים ו-${size.photos} תמונות.`}
          {tight && <span className="text-amber-700"> אין הרבה מקום פנוי במכשיר ({left} מ״ב), כדאי לבחור פחות ימים.</span>}
        </p>

        {busy && progress && (
          <div className="mt-4" role="status">
            <div className="flex justify-between text-[12px] font-semibold text-ink-700">
              <span>מוריד: {progress.phase}</span>
              <span>{Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-sand-100">
              <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${Math.min(100, (progress.done / Math.max(1, progress.total)) * 100)}%` }} />
            </div>
          </div>
        )}
        {problem && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-800">{problem}</p>}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {busy ? (
            <button onClick={() => ctl.current?.abort()} className="h-10 rounded-full px-5 text-[13px] font-bold text-ink-700 ring-1 ring-sand-200 hover:bg-sand-50">
              עצור
            </button>
          ) : (
            <button onClick={() => void start()} disabled={days.length === 0} className="flex h-10 items-center gap-2 rounded-full bg-brand-500 px-5 text-[13px] font-bold text-white transition hover:bg-brand-600 disabled:opacity-50">
              <CloudDownload className="h-4 w-4" /> {meta ? 'הורד מחדש' : 'הורד'}
            </button>
          )}
          {meta && !busy && (
            <button
              onClick={() => void clearDownload()}
              className="flex h-10 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold text-ink-600 hover:bg-sand-100"
            >
              <Trash2 className="h-4 w-4" /> מחק את ההורדה
            </button>
          )}
        </div>

        <div className="mt-5 space-y-1.5 border-t border-sand-200 pt-4 text-[12px] leading-relaxed text-ink-500">
          <p>גם בלי קליטה יעבדו: המסך של היום, המפה, התמונות, המיקום שלך על המפה והקישורים לניווט שכבר פתוחים.</p>
          <p>לא יעבדו בלי קליטה: השכבות של מה שסביבי (כשר, טבעוני, בתי מרקחת וכו׳), שעות פתיחה עדכניות ושיחה עם העוזר.</p>
          {install.kind === 'ios' && <p className="font-semibold text-ink-700">באייפון: כדאי להתקין את האפליקציה למסך הבית (שיתוף ← הוספה למסך הבית). בלי זה ספארי עלול למחוק את ההורדה אחרי שבוע שלא נכנסים.</p>}
          {install.kind === 'prompt' && <p>כדאי גם להתקין את האפליקציה מהתפריט, כך שהדפדפן לא ימחק את ההורדה.</p>}
        </div>
      </div>
    </div>
  );
}

/** A slim strip on the day screen: whether the trip is ready for no signal, and when there is none, that it still works. */
export function OfflineStrip({ onOpen }: { onOpen: () => void }) {
  const meta = useOfflineMeta();
  const off = useOffline();
  if (off) {
    return (
      <div role="status" className="mt-2 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-1.5 text-[12px] font-semibold text-amber-800">
        <CloudOff className="h-4 w-4 shrink-0" /> אין קליטה. עובד מהמכשיר{meta ? '' : ', והטיול לא הורד, אז המפה עלולה להיות ריקה'}.
      </div>
    );
  }
  return (
    <button onClick={onOpen} className={`mt-2 flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-start text-[12px] font-semibold transition ${meta ? 'bg-brand-50 text-brand-800 hover:bg-brand-100' : 'bg-sand-100 text-ink-700 hover:bg-sand-200'}`}>
      {meta ? <Check className="h-4 w-4 shrink-0" /> : <CloudDownload className="h-4 w-4 shrink-0" />}
      <span className="min-w-0 flex-1 truncate">{meta ? `הורד לשימוש בלי קליטה · ${mb(meta.bytes)} מ״ב` : 'הטיול לא הורד לשימוש בלי קליטה'}</span>
      <span className="shrink-0 underline">{meta ? 'פרטים' : 'הורד'}</span>
    </button>
  );
}
