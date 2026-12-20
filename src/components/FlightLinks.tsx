import { ExternalLink, Plane, Search, X } from 'lucide-react';
import { useEffect } from 'react';
import { AIRLINE_SITES, EXPLORE_SITES, MORE_AIRLINES, MORE_FINDERS, flightSites } from '../../shared/flights';
import { useApp } from '../store';

const NOTES: Record<string, string> = {
  google: 'השוואה מהירה, עם לוח מחירים לפי יום',
  skyscanner: 'השוואה רחבה, כולל חברות לואו־קוסט',
  kayak: 'מראה אם המחיר נמוך או גבוה ביחס לרגיל',
  momondo: 'לפעמים מחירים שונים מהאתרים האחרים',
};

/** One window with every place to look for a flight. Where the trip already has a route and dates, the links open with the search filled in. */
export function FlightLinksWindow({ onClose }: { onClose: () => void }) {
  const trip = useApp((s) => s.trip);
  const compare = flightSites(trip);
  const filled = compare.some((s) => s.filled);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-900/40 p-4 backdrop-blur-[2px] max-md:p-0" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="חיפוש טיסות" className="flex h-[min(780px,94vh)] w-[min(920px,96vw)] flex-col overflow-hidden rounded-3xl bg-sand-50 shadow-float ring-1 ring-sand-200 max-md:h-dvh max-md:w-screen max-md:rounded-none">
        <header className="flex items-center gap-2.5 border-b border-sand-200 bg-white px-6 py-3.5">
          <Search className="h-5 w-5 text-brand-600" />
          <h2 className="text-[17px] font-extrabold">חיפוש טיסות</h2>
          <span className="text-[13px] text-ink-500 max-sm:hidden">כל המקומות לחפש בהם, במקום אחד</span>
          <div className="flex-1" />
          <button onClick={onClose} aria-label="סגירה" className="grid h-9 w-9 place-items-center rounded-full text-ink-500 transition hover:bg-sand-100 hover:text-ink-900">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="scroll-soft flex-1 space-y-7 overflow-y-auto px-6 py-5">
          <p className="rounded-2xl bg-white px-4 py-3 text-[14px] leading-relaxed text-ink-700 ring-1 ring-sand-200">
            {filled
              ? 'לטיול הפתוח כבר יש מסלול ותאריכים, אז האתרים הראשונים נפתחים עם החיפוש מלא.'
              : 'האתרים נפתחים בעמוד הראשי שלהם. כשיש יעד ותאריכים בטיול, הקישורים הראשונים ייפתחו עם החיפוש מלא.'}{' '}
            הקישורים נקיים: בלי קוד מעקב ובלי עמלה, ולא מעבירים לאתר מאיפה הגעתם.
          </p>

          <Section title="השוואת מחירים" hint={filled ? 'נפתחים עם המסלול והתאריכים שלכם' : undefined}>
            {compare.map((s) => (
              <Card key={s.id} href={s.url} label={s.label} note={NOTES[s.id]} badge={s.filled ? 'מלא' : undefined} />
            ))}
            {MORE_FINDERS.map((s) => (
              <Card key={s.url} href={s.url} label={s.label} note={s.note} />
            ))}
          </Section>

          <Section title="עוד לא יודעים לאן? מגלים לפי מחיר">
            {EXPLORE_SITES.map((s) => (
              <Card key={s.url} href={s.url} label={s.label} note={s.note} />
            ))}
          </Section>

          <Section title="חברות תעופה" hint="הקנייה ישירות מהחברה, לפעמים עם כבודה ושינויים בתנאים טובים יותר">
            {[...AIRLINE_SITES, ...MORE_AIRLINES].map((s) => (
              <Card key={s.url} href={s.url} label={s.label} icon={<Plane className="h-4 w-4 text-ink-400" />} />
            ))}
          </Section>

          <p className="text-[12.5px] leading-relaxed text-ink-500">מחירים משתנים מהר, ולכן כדאי להשוות בין כמה אתרים ולבדוק מה כלול (כבודה, מושבים) לפני התשלום.</p>
        </div>
      </div>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3">
        <h3 className="text-[15px] font-bold text-ink-900">{title}</h3>
        {hint && <span className="text-[13px] text-ink-500">{hint}</span>}
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </section>
  );
}

function Card({ href, label, note, badge, icon }: { href: string; label: string; note?: string; badge?: string; icon?: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      referrerPolicy="no-referrer"
      className="group flex items-start gap-2.5 rounded-2xl bg-white px-4 py-3 shadow-card ring-1 ring-sand-200 transition hover:ring-brand-400"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[15px] font-bold text-ink-900">
          {icon}
          <bdi className="truncate">{label}</bdi>
          {badge && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">{badge}</span>}
        </span>
        {note && <span className="mt-0.5 block text-[13px] leading-snug text-ink-500">{note}</span>}
      </span>
      <ExternalLink className="mt-1 h-4 w-4 shrink-0 text-ink-300 transition group-hover:text-brand-600" />
    </a>
  );
}
