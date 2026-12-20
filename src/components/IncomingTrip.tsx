import { Gift } from 'lucide-react';
import { useEffect, useState } from 'react';
import { clearIncomingLink, hasIncomingLink, readLink, type SharedTrip } from '../lib/share';
import { useApp } from '../store';

/** A visitor who came through a shared link is asked before the trip replaces anything. */
export function IncomingTrip() {
  const [shared, setShared] = useState<SharedTrip | 'bad' | null>(null);
  const loadExample = useApp((s) => s.loadExample);

  useEffect(() => {
    const check = () => {
      if (hasIncomingLink()) void readLink().then((t) => setShared(t ?? 'bad'));
    };
    check();
    // A link opened in a tab that already has the app open only changes the address, without a reload.
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, []);

  if (!shared) return null;
  const close = () => {
    clearIncomingLink();
    setShared(null);
  };
  const ok = shared !== 'bad';
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-ink-900/40 p-4 backdrop-blur-[2px]">
      <div role="dialog" aria-modal="true" className="animate-rise w-full max-w-[420px] rounded-[28px] bg-white p-6 text-center shadow-float ring-1 ring-sand-200">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600">
          <Gift className="h-6 w-6" />
        </span>
        {ok ? (
          <>
            <h2 className="mt-3 text-[19px] font-extrabold text-ink-900">שיתפו איתך טיול</h2>
            <p className="mt-1 text-[16px] font-bold text-brand-700">{shared.title}</p>
            <p className="mt-1 text-[13px] text-ink-500">
              {shared.trip.daysCount} ימים · {Object.keys(shared.trip.places).length} מקומות
            </p>
            <p className="mt-3 text-[13px] leading-relaxed text-ink-500">זה יהיה עותק משלכם: שינויים שתעשו לא ישפיעו על מי ששלח. אם יש לכם טיול פתוח, אפשר להחזיר אותו בביטול.</p>
            <div className="mt-5 flex justify-center gap-2">
              <button
                onClick={() => {
                  loadExample(shared.trip);
                  close();
                }}
                className="h-11 rounded-full bg-brand-500 px-6 text-[14px] font-bold text-white shadow-card hover:bg-brand-600"
              >
                פתיחת הטיול
              </button>
              <button onClick={close} className="h-11 rounded-full px-5 text-[14px] font-semibold text-ink-600 ring-1 ring-sand-300 hover:bg-sand-100">
                לא עכשיו
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="mt-3 text-[19px] font-extrabold text-ink-900">הקישור לא נפתח</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-500">נראה שהקישור נחתך בדרך או שהוא לא של EasyTrip. כדאי לבקש משולח הקישור קובץ גיבוי.</p>
            <button onClick={close} className="mt-5 h-11 rounded-full bg-brand-500 px-6 text-[14px] font-bold text-white hover:bg-brand-600">
              הבנתי
            </button>
          </>
        )}
      </div>
    </div>
  );
}
