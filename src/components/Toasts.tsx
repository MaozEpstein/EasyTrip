import { X } from 'lucide-react';
import { useToast } from '../lib/toast';

/** Where the messages show: one at a time, low on the screen, above everything else. */
export function Toasts() {
  const t = useToast((s) => s.current);
  const hide = useToast((s) => s.hide);
  if (!t) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[400] flex justify-center px-3">
      <div role="status" aria-live="polite" key={t.id} className="pointer-events-auto flex max-w-[34rem] items-center gap-3 rounded-2xl bg-ink-900 py-2.5 ps-4 pe-2 text-[14px] leading-snug text-white shadow-lg">
        <span className="min-w-0 flex-1">{t.text}</span>
        {t.action && (
          <button
            onClick={() => {
              t.action!.run();
              hide(t.id);
            }}
            className="h-9 shrink-0 rounded-full bg-white/15 px-3.5 text-[13px] font-bold hover:bg-white/25"
          >
            {t.action.label}
          </button>
        )}
        <button onClick={() => hide(t.id)} aria-label="סגירה" className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-white/15">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
