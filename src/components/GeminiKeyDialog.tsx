import { Check, ExternalLink, KeyRound, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { setGeminiKey, useGeminiKey } from '../lib/geminiKey';

/** Where a visitor pastes their own (free) Gemini key, so the chat works without anyone else's key. */
export function GeminiKeyDialog({ onClose }: { onClose: () => void }) {
  const saved = useGeminiKey();
  const [draft, setDraft] = useState(saved);
  const [state, setState] = useState<{ kind: 'idle' | 'checking' | 'ok' | 'bad'; message?: string }>({ kind: 'idle' });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async () => {
    const key = draft.trim();
    setGeminiKey(key);
    if (!key) {
      onClose();
      return;
    }
    setState({ kind: 'checking' });
    const r = await fetch('/api/gemini/check')
      .then((x) => x.json() as Promise<{ ok: boolean; message?: string }>)
      .catch(() => ({ ok: false, message: 'לא הצלחנו להתחבר לשרת.' }));
    if (r.ok) {
      setState({ kind: 'ok', message: r.message ?? 'המפתח עובד.' });
      window.setTimeout(onClose, 1100);
    } else setState({ kind: 'bad', message: r.message });
  };

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-ink-900/40 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="מפתח Gemini" className="animate-rise w-full max-w-[460px] rounded-[28px] bg-white p-6 shadow-float ring-1 ring-sand-200">
        <div className="flex items-start justify-between gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-50 text-brand-600">
            <KeyRound className="h-5 w-5" />
          </span>
          <button onClick={onClose} aria-label="סגור" className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-sand-100 hover:text-ink-900">
            <X className="h-4 w-4" />
          </button>
        </div>
        <h2 className="mt-3 text-[19px] font-extrabold text-ink-900">מפתח Gemini משלכם</h2>
        <p className="mt-1.5 text-[14px] leading-relaxed text-ink-600">
          הצ׳אט של EasyTrip עובד עם Gemini של Google. כדי להשתמש בו מקבלים מפתח אישי, חינמי, בדקה: נכנסים עם חשבון Google ולוחצים &quot;Create API key&quot;.
        </p>
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-700 underline-offset-2 hover:underline">
          <ExternalLink className="h-3.5 w-3.5" /> לקבלת מפתח ב-Google AI Studio
        </a>

        <input
          dir="ltr"
          autoFocus
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setState({ kind: 'idle' });
          }}
          onKeyDown={(e) => e.key === 'Enter' && void save()}
          placeholder="AIza..."
          aria-label="מפתח Gemini"
          className="mt-4 h-11 w-full rounded-2xl border border-sand-200 bg-sand-50 px-3.5 text-[14px] text-ink-900 outline-none transition focus:border-brand-400 focus:bg-white"
        />

        {state.kind !== 'idle' && (
          <p className={`mt-2 flex items-center gap-1.5 text-[13px] font-medium ${state.kind === 'bad' ? 'text-coral-600' : state.kind === 'ok' ? 'text-brand-700' : 'text-ink-500'}`}>
            {state.kind === 'ok' && <Check className="h-4 w-4" />}
            {state.kind === 'checking' ? 'בודק את המפתח…' : state.message}
          </p>
        )}

        <p className="mt-3 flex gap-2 rounded-2xl bg-sand-50 px-3 py-2.5 text-[12px] leading-relaxed text-ink-500">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
          <span>המפתח נשמר רק בדפדפן הזה, אצלכם. הוא נשלח עם כל בקשה לצ׳אט כדי שהשרת יפנה ל-Gemini בשמכם, ולא נשמר בשרת ולא נכנס לטיול או לקבצים שאתם משתפים.</span>
        </p>

        <div className="mt-5 flex items-center justify-between gap-3">
          {saved ? (
            <button
              onClick={() => {
                setGeminiKey('');
                onClose();
              }}
              className="text-[13px] font-semibold text-coral-600 hover:underline"
            >
              הסר את המפתח
            </button>
          ) : (
            <span />
          )}
          <button onClick={() => void save()} disabled={state.kind === 'checking'} className="h-11 rounded-full bg-brand-500 px-6 text-[14px] font-bold text-white shadow-card transition hover:bg-brand-600 disabled:opacity-60">
            שמירה ובדיקה
          </button>
        </div>
      </div>
    </div>
  );
}
