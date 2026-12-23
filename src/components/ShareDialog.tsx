import { Check, Copy, Download, FolderUp, Link2, Share2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { LINK_SOFT_LIMIT, downloadBackup, fromJson, makeLink } from '../lib/share';
import { useApp } from '../store';

/** Share the trip as a link, keep it as a file, or open one from a file. */
export function ShareDialog({ onClose }: { onClose: () => void }) {
  const trip = useApp((s) => s.trip);
  const loadExample = useApp((s) => s.loadExample);
  const hasTrip = trip.daysCount > 0 || Object.keys(trip.places).length > 0;
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (hasTrip) void makeLink(trip).then(setLink).catch(() => setProblem('לא הצלחנו להכין קישור. אפשר לשמור קובץ במקום.'));
  }, [trip, hasTrip]);

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      document.querySelector<HTMLInputElement>('#share-link')?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const open = async (f: File | undefined) => {
    if (!f) return;
    const parsed = fromJson(await f.text());
    if (!parsed) return setProblem('הקובץ הזה לא נראה כמו טיול של EasyTrip.');
    loadExample(parsed.trip);
    onClose();
  };

  const long = (link?.length ?? 0) > LINK_SOFT_LIMIT;
  const card = 'rounded-2xl bg-sand-50 p-4 ring-1 ring-sand-200';
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-ink-900/40 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="שיתוף וגיבוי" className="animate-rise max-h-[90vh] w-full max-w-[520px] overflow-y-auto rounded-[28px] bg-white p-6 shadow-float ring-1 ring-sand-200">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[19px] font-extrabold text-ink-900">שיתוף וגיבוי</h2>
          <button onClick={onClose} aria-label="סגור" className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-sand-100 hover:text-ink-900">
            <X className="h-4 w-4" />
          </button>
        </div>

        {hasTrip && (
          <section className={`${card} mt-4`}>
            <h3 className="flex items-center gap-2 text-[14px] font-bold text-ink-900">
              <Link2 className="h-4 w-4 text-brand-600" /> קישור לטיול
            </h3>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-600">מי שיפתח את הקישור יראה את הטיול כמו שהוא עכשיו, ויוכל לשמור עותק ולערוך אותו. הקישור לא מכיל את הביטוח, היומן, ההוצאות והתקציב האישי שלכם.</p>
            <div className="mt-3 flex items-center gap-2">
              <input id="share-link" readOnly dir="ltr" value={link ?? 'מכין קישור…'} onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 flex-1 rounded-xl border border-sand-200 bg-white px-3 text-[12px] text-ink-700 outline-none" />
              <button onClick={() => void copy()} disabled={!link} className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-brand-500 px-4 text-[13px] font-bold text-white transition hover:bg-brand-600 disabled:opacity-50">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'הועתק' : 'העתקה'}
              </button>
              {link && 'share' in navigator && (
                <button onClick={() => void navigator.share({ title: trip.title || 'טיול ב-EasyTrip', url: link }).catch(() => undefined)} aria-label="שיתוף" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
                  <Share2 className="h-4 w-4" />
                </button>
              )}
            </div>
            {long && <p className="mt-2 text-[12px] leading-relaxed text-amber-800">הטיול גדול, והקישור ארוך ({Math.round((link?.length ?? 0) / 1000)} אלף תווים). חלק מאפליקציות הצ׳אט עלולות לחתוך אותו. במקרה כזה עדיף לשלוח קובץ גיבוי.</p>}
          </section>
        )}

        {hasTrip && (
          <section className={`${card} mt-3`}>
            <h3 className="flex items-center gap-2 text-[14px] font-bold text-ink-900">
              <Download className="h-4 w-4 text-brand-600" /> גיבוי לקובץ
            </h3>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-600">קובץ עם כל הטיול, כולל הביטוח והיומן, לשמירה אצלכם או לשליחה. הטיולים נשמרים בדפדפן בלבד, וגיבוי מגן מפני ניקוי הדפדפן.</p>
            <button onClick={() => downloadBackup(trip)} className="mt-3 flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-bold text-brand-700 ring-1 ring-brand-200 transition hover:bg-brand-50">
              <Download className="h-4 w-4" /> הורדת קובץ גיבוי
            </button>
          </section>
        )}

        <section className={`${card} mt-3`}>
          <h3 className="flex items-center gap-2 text-[14px] font-bold text-ink-900">
            <FolderUp className="h-4 w-4 text-brand-600" /> פתיחה מקובץ
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-600">{hasTrip ? 'פותח טיול מקובץ גיבוי, במקום הטיול הנוכחי. אפשר להחזיר את הנוכחי בביטול.' : 'פותח טיול מקובץ גיבוי של EasyTrip.'}</p>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => void open(e.target.files?.[0])} />
          <button onClick={() => file.current?.click()} className="mt-3 flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-bold text-brand-700 ring-1 ring-brand-200 transition hover:bg-brand-50">
            <FolderUp className="h-4 w-4" /> בחירת קובץ
          </button>
        </section>
        {problem && <p className="mt-3 text-[13px] font-medium text-coral-600">{problem}</p>}
      </div>
    </div>
  );
}
