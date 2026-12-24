import { FileInput, Car, Check, ExternalLink, ShieldPlus, NotebookPen, Phone, Plane, Plus, Ticket, Truck, X, Paperclip } from 'lucide-react';
import { useImportUi } from './Import';
import { useState } from 'react';
import type { Insurance, LogisticsItem, LogisticsKind } from '../../shared/types';
import { dayColor } from '../lib/meta';
import { useApp } from '../store';

const KINDS: { id: LogisticsKind; label: string; icon: typeof Plane }[] = [
  { id: 'flight', label: 'טיסה', icon: Plane },
  { id: 'transfer', label: 'הסעה / נהג', icon: Truck },
  { id: 'car', label: 'רכב שכור', icon: Car },
  { id: 'booking', label: 'הזמנה', icon: Ticket },
  { id: 'contact', label: 'איש קשר', icon: Phone },
  { id: 'other', label: 'אחר', icon: Paperclip },
];
const kindOf = (id: LogisticsKind) => KINDS.find((k) => k.id === id) ?? KINDS[KINDS.length - 1];

const FIELD = 'h-9 rounded-lg bg-sand-50 px-2.5 text-[13px] text-ink-900 ring-1 ring-sand-200 outline-none focus:ring-brand-400';

const POLICY: { id: keyof Insurance; label: string; hint: string; dir: 'ltr' | 'auto'; max: number }[] = [
  { id: 'company', label: 'חברת הביטוח', hint: 'למשל: הראל', dir: 'auto', max: 80 },
  { id: 'policy', label: 'מספר פוליסה', hint: 'מופיע באישור', dir: 'ltr', max: 60 },
  { id: 'phone', label: 'מוקד חירום מחו״ל', hint: '+972…', dir: 'ltr', max: 60 },
  { id: 'notes', label: 'כיסויים והערות', hint: 'למשל: ספורט אתגרי, מצב רפואי קיים', dir: 'auto', max: 300 },
];

/** The policy, once for the whole trip. What is written here is printed in the emergency page; what is not stays a line to fill in. */
export function InsuranceForm({ narrow = false }: { narrow?: boolean }) {
  const insurance = useApp((s) => s.trip.insurance);
  const dispatch = useApp((s) => s.dispatch);
  return (
    <div className={`grid gap-2 ${narrow ? '' : 'sm:grid-cols-2'}`}>
      {POLICY.map((f) => (
        <label key={f.id} className="flex min-w-0 flex-col gap-0.5 text-[12px] font-semibold text-ink-600">
          {f.label}
          <input
            key={insurance?.[f.id] ?? ''}
            defaultValue={insurance?.[f.id] ?? ''}
            onBlur={(e) => e.target.value.trim() !== (insurance?.[f.id] ?? '') && dispatch({ type: 'set_insurance', patch: { [f.id]: e.target.value } })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            placeholder={f.hint}
            dir={f.dir}
            maxLength={f.max}
            className={`${FIELD} w-full font-normal ${f.dir === 'ltr' ? 'text-right' : ''}`}
          />
        </label>
      ))}
    </div>
  );
}

function InsuranceCard() {
  const insurance = useApp((s) => s.trip.insurance);
  return (
    <section className="rounded-2xl bg-white p-3 shadow-card ring-1 ring-sand-200">
      <div className="mb-2 flex items-center gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600">
          <ShieldPlus className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[14px] font-semibold text-ink-900">ביטוח נסיעות</div>
          <div className="text-[12px] text-ink-500">מודפס בדף החירום. נשמר עם הטיול ולא נשלח לעוזר.</div>
        </div>
        {insurance && <Check className="h-4 w-4 shrink-0 text-brand-600" strokeWidth={2.6} />}
      </div>
      <InsuranceForm />
    </section>
  );
}

/** The arrangements around the trip, kept in one list: flights, drivers, the car, bookings, phone numbers. */
export function LogisticsPanel() {
  const trip = useApp((s) => s.trip);
  const dispatch = useApp((s) => s.dispatch);
  const [kind, setKind] = useState<LogisticsKind>('transfer');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [link, setLink] = useState('');
  const [day, setDay] = useState('');
  const add = () => {
    if (!title.trim()) return;
    dispatch({ type: 'set_logistics', item: { id: crypto.randomUUID(), kind, title, detail, link: link.trim() || null, day: day ? Number(day) : null } });
    setTitle('');
    setDetail('');
    setLink('');
    setDay('');
  };
  const items = [...trip.logistics].sort((a, b) => (a.day ?? 0) - (b.day ?? 0));

  return (
    <div className="space-y-2">
      {items.length === 0 && <p className="px-1 text-[13px] text-ink-500">כאן שמים הכול מסביב לטיול: טיסות, נהגים והסעות, הרכב השכור, הזמנות ומספרי טלפון. אפשר גם לבקש מהצ׳אט: ״תוסיף ללוגיסטיקה נהג מהשדה, מספר ...״.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {items.map((l) => (
          <Item key={l.id} item={l} />
        ))}
      </div>
      <div className="@container rounded-2xl bg-white p-2.5 shadow-card ring-1 ring-sand-200">
        <div className="grid grid-cols-2 gap-1.5 @lg:grid-cols-[auto_1fr_1fr_auto]">
        <select value={kind} onChange={(e) => setKind(e.target.value as LogisticsKind)} aria-label="סוג" className={FIELD}>
          {KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
        <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="כותרת (למשל: נהג מהשדה)" maxLength={120} className={`${FIELD} min-w-0`} />
        <input value={detail} onChange={(e) => setDetail(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="פרטים: שעה, טלפון, מספר הזמנה" maxLength={600} className={`${FIELD} col-span-2 min-w-0 @lg:order-1 @lg:col-span-3`} />
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="קישור (לא חובה)" dir={link ? 'ltr' : 'rtl'} className={`${FIELD} min-w-0`} />
        {trip.daysCount > 0 && (
          <select value={day} onChange={(e) => setDay(e.target.value)} aria-label="יום" className={FIELD}>
            <option value="">כל הטיול</option>
            {Array.from({ length: trip.daysCount }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                יום {d}
              </option>
            ))}
          </select>
        )}
        <button onClick={add} disabled={!title.trim()} className="col-span-2 flex h-9 items-center justify-center gap-1 rounded-lg bg-brand-600 px-4 text-[13px] @lg:order-2 @lg:col-span-1 font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40">
          <Plus className="h-4 w-4" /> הוסף
        </button>
        </div>
      </div>
      <InsuranceCard />
    </div>
  );
}

function Item({ item }: { item: LogisticsItem }) {
  const dispatch = useApp((s) => s.dispatch);
  const k = kindOf(item.kind);
  const Icon = k.icon;
  return (
    <div data-logistics={item.id} className="group flex items-start gap-2.5 rounded-2xl bg-white p-3 shadow-card ring-1 ring-sand-200">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-400">
          {k.label}
          {item.day && (
            <span className="rounded-full px-1.5 py-0.5 text-white" style={{ background: dayColor(item.day) }}>
              יום {item.day}
            </span>
          )}
        </div>
        <div className="text-[14px] leading-snug font-semibold text-ink-900">{item.title}</div>
        {item.detail && <div className="mt-0.5 text-[13px] leading-snug whitespace-pre-line text-ink-600">{item.detail}</div>}
        {item.link && (
          <a href={item.link} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer" className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-brand-700 hover:underline">
            <ExternalLink className="h-3 w-3" /> פתח קישור
          </a>
        )}
      </div>
      <button onClick={() => dispatch({ type: 'remove_logistics', id: item.id })} title="הסר" aria-label="הסר" className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-300 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-sand-100 hover:text-ink-700">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** What really happened, one free-text note per day. Next to the plan, so the two can be compared. */
export function DiaryPanel() {
  const trip = useApp((s) => s.trip);
  const dispatch = useApp((s) => s.dispatch);
  if (trip.daysCount === 0) return <p className="px-1 text-[13px] text-ink-500">היומן נפתח אחרי שיש ימים בטיול.</p>;
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 px-1 text-[13px] text-ink-500">
        <NotebookPen className="h-3.5 w-3.5" /> מה קרה בפועל בכל יום. התכנון של היום מוצג לידו.
      </p>
      {trip.days.map((d) => {
        const planned = d.stops.map((id) => trip.places[id]?.name).filter(Boolean);
        return (
          <div key={d.number} data-diary={d.number} className="flex gap-3 rounded-2xl bg-white p-3 shadow-card ring-1 ring-sand-200">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white" style={{ background: dayColor(d.number) }}>
              {d.number}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[12px] leading-snug text-ink-500">
                <b className="font-semibold text-ink-700">{d.title || d.base?.name || `יום ${d.number}`}</b>
                {planned.length > 0 && <> · תוכנן: {planned.join(', ')}</>}
              </div>
              <textarea
                key={`${d.number}:${trip.diary[String(d.number)] ?? ''}`}
                defaultValue={trip.diary[String(d.number)] ?? ''}
                onBlur={(e) => e.target.value.trim() !== (trip.diary[String(d.number)] ?? '') && dispatch({ type: 'set_diary', day: d.number, text: e.target.value })}
                rows={2}
                maxLength={4000}
                placeholder="מה עשיתם בפועל, מה הפתיע, מה שווה לזכור"
                className="mt-1.5 w-full resize-y rounded-lg bg-sand-50 px-2.5 py-2 text-[13px] leading-snug text-ink-900 ring-1 ring-sand-200 outline-none focus:ring-brand-400"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}


