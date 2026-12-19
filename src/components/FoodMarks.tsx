import { Check, ChevronDown, CircleHelp, ExternalLink, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { DIETS, foodMarks, foodNeed, wantsKosher, type FoodMarkKind } from '../../shared/food';
import { fmt } from '../../shared/flights';
import { KOSHER_HINT, claimsKosher, kosherListing } from '../../shared/kosher';
import { ltr } from '../../shared/lodging';
import type { Place } from '../../shared/types';
import { useApp } from '../store';

const KOSHER = '#1d56c4';
const VEGAN = '#2f9e3f';
type SealKind = 'kosher' | 'vegan' | 'options';
const isSeal = (k: FoodMarkKind): k is SealKind => k === 'kosher' || k === 'vegan' || k === 'options';
const QUIET: Record<'unknown' | 'none' | 'unchecked', { icon: LucideIcon; color: string }> = {
  unknown: { icon: CircleHelp, color: '#6b7480' },
  none: { icon: CircleHelp, color: '#6b7480' },
  unchecked: { icon: TriangleAlert, color: '#92400e' },
};

/**
 * The sign itself, always on a white circle: a green leaf for vegan, a blue kaf for kosher. Some vegan dishes is only the
 * outline of the leaf in a dashed ring, so it never passes for a vegan kitchen. Our own drawing, not a certifier's stamp.
 */
export function FoodSeal({ kind, unsure, className = 'h-5 w-5' }: { kind: SealKind; unsure?: boolean; className?: string }) {
  const id = useId();
  const part = kind === 'options';
  const color = kind === 'kosher' ? KOSHER : VEGAN;
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden>
      <defs>
        <linearGradient id={id} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#74d04f" />
          <stop offset="1" stopColor="#23893a" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="11" fill="#fff" stroke={color} strokeWidth={part ? 1.4 : 1.9} strokeDasharray={part ? '3 2.1' : undefined} />
      {kind === 'kosher' ? (
        <path d="M8 7.2h4.4c2.9 0 4.4 1.8 4.4 4.8s-1.5 4.8-4.4 4.8H8" fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <>
          <path d="M19 5c.6 6.9-1.5 12.3-7.2 12.5-3.5.1-5.4-2.1-5.2-5C6.9 7.8 12 5.7 19 5Z" fill={part ? '#fff' : `url(#${id})`} stroke={part ? color : 'none'} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M7.6 16.400c1.7-3.2 3.9-5.6 7.4-7.5" fill="none" stroke={part ? color : '#fff'} strokeWidth="1.2" strokeLinecap="round" />
          <path d="M5.6 19.400c.5-1.2 1.1-2.2 2-3.2" fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
        </>
      )}
      {unsure && (
        <>
          <circle cx="18.6" cy="18.4" r="5.2" fill="#f59e0b" stroke="#fff" strokeWidth="1.2" />
          <path d="M17 17.200c0-2.200 3.300-2.100 3.300-.1 0 1.200-1.600 1.200-1.600 2.300M18.700 21.100v.1" fill="none" stroke="#fff" strokeWidth="1.300" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

const useMarks = (place: Place) => foodMarks(place, useApp((s) => foodNeed(s.trip)));

/** Just the signs, for a picture's corner or a pin on the map. */
export function FoodSeals({ place, className = '', size = 'h-5 w-5' }: { place: Place; className?: string; size?: string }) {
  const seals = useMarks(place).filter((m) => isSeal(m.kind));
  if (!seals.length) return null;
  return (
    <span className={`flex gap-0.5 ${className}`}>
      {seals.map((m) => (
        <span key={m.kind} title={`${m.label}. ${m.why}`} className="rounded-full bg-white p-[1.5px] shadow-[0_1px_4px_rgb(27_36_48/0.35)]">
          <FoodSeal kind={m.kind as SealKind} unsure={m.unsure} className={size} />
        </span>
      ))}
    </span>
  );
}

/** Can these travellers eat here: kosher, vegan, some vegan dishes, or not known. Nothing for who eats everything. */
export function FoodMarks({ place, className = '' }: { place: Place; className?: string }) {
  return useMarks(place).map((m) => {
    if (isSeal(m.kind)) {
      const color = m.kind === 'kosher' ? KOSHER : VEGAN;
      return (
        <span
          key={m.kind}
          title={m.why}
          className={`inline-flex items-center gap-1 rounded-full py-px ps-px pe-2 text-[12px] leading-none font-bold whitespace-nowrap ${className}`}
          style={{ background: m.kind === 'options' ? '#fff' : m.kind === 'kosher' ? '#e4eefe' : '#e3f6e0', color, boxShadow: m.kind === 'options' ? 'inset 0 0 0 1px #b9dfb4' : undefined }}
        >
          <FoodSeal kind={m.kind} unsure={m.unsure} className="h-[1.5em] w-[1.5em]" /> {m.label}
        </span>
      );
    }
    const { icon: Icon, color } = QUIET[m.kind as keyof typeof QUIET];
    return (
      <span key={m.kind} title={m.why} className={`inline-flex items-center gap-1 py-0.5 text-[12px] leading-none font-medium whitespace-nowrap ${className}`} style={{ color }}>
        <Icon className="h-[0.9em] w-[0.9em] shrink-0" strokeWidth={2.4} /> {m.label}
      </span>
    );
  });
}

/** "What do we eat", in sight above the cards: it decides the signs and what the assistant offers. */
export function DietPicker() {
  const need = useApp((s) => foodNeed(s.trip));
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => (window.removeEventListener('pointerdown', away), window.removeEventListener('keydown', esc));
  }, [open]);
  const signs = (id: typeof need) => (
    <span className="flex -space-x-1 space-x-reverse">
      {id !== 'vegan' && <FoodSeal kind="kosher" className="h-[18px] w-[18px]" />}
      {id !== 'kosher' && <FoodSeal kind="vegan" className="h-[18px] w-[18px]" />}
    </span>
  );
  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="listbox"
        title="מה אוכלים בטיול. לפי זה מסומנים מקומות האוכל, והעוזר מציע"
        className={`flex items-center gap-1.5 rounded-full py-1 ps-1.5 pe-2 text-[13px] font-semibold transition ${need === 'any' ? 'bg-white text-ink-700 ring-1 ring-sand-200 hover:ring-ink-300' : 'bg-white text-ink-900 ring-1 ring-ink-300'}`}
      >
        {signs(need)}
        {need === 'any' ? 'מה אוכלים?' : DIETS.find((d) => d.id === need)!.label}
        <ChevronDown className={`h-3.5 w-3.5 text-ink-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div role="listbox" aria-label="מה אוכלים" className="animate-rise absolute top-full start-0 z-50 mt-1.5 w-[190px] rounded-2xl bg-white p-1.5 shadow-float ring-1 ring-sand-200">
          {DIETS.map((d) => (
            <button
              key={d.id}
              role="option"
              aria-selected={need === d.id}
              onClick={() => {
                useApp.getState().dispatch({ type: 'set_trip', preferences: { diet: d.id } });
                setOpen(false);
              }}
              className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start text-[13px] font-semibold text-ink-900 transition hover:bg-sand-100 ${need === d.id ? 'bg-sand-100' : ''}`}
            >
              <span className="flex w-9 justify-center">{d.id !== 'any' && signs(d.id)}</span>
              <span className="flex-1">{d.label}</span>
              {need === d.id && <Check className="h-4 w-4 text-brand-600" strokeWidth={2.6} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const YEAR_MS = 365 * 24 * 3600 * 1000;

/** On the place's own card: who says so, when it was read, and a way to mark what the travellers checked themselves. */
export function FoodFacts({ place }: { place: Place }) {
  const need = useApp((s) => foodNeed(s.trip));
  const { dispatch } = useApp.getState();
  if (place.category !== 'food' && !place.custom) return null;
  const listed = need === 'vegan' ? null : kosherListing(place);
  const marks = foodMarks(place, need).filter((m) => m.kind !== 'unchecked' && !(m.kind === 'kosher' && listed));
  const set = (eats: Place['eats']) => dispatch({ type: 'update_place', placeId: place.id, patch: { eats } });
  // Who eats everything gets the facts, without being asked to check anything.
  if (need === 'any' && !listed && !marks.length) return claimsKosher(place) && !place.eats?.kosher ? <Unchecked /> : null;
  const pill = (on: boolean, color: string) => ({ className: `rounded-full px-2.5 py-1 text-xs font-semibold transition ${on ? 'text-white' : 'bg-white text-ink-700 ring-1 ring-sand-300 hover:ring-ink-300'}`, style: on ? { background: color } : undefined, 'aria-pressed': on });
  const vegan = place.eats?.vegan;
  const claimed = need === 'any' && marks.some((m) => m.unsure);
  return (
    <div className="mt-2.5 rounded-xl bg-sand-50 px-3 py-2.5 text-xs leading-relaxed text-ink-700 ring-1 ring-sand-200">
      {listed && (
        <div>
          <b className="mb-1 flex items-center gap-1.5 text-[13px] font-bold" style={{ color: KOSHER }}><FoodSeal kind="kosher" className="h-6 w-6" /> כשר · {listed.entry.kind}</b>
          <div>השגחה: {listed.entry.supervision}</div>
          <div>כתובת: <bdi>{listed.entry.address}</bdi></div>
          <a href={listed.entry.page} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="mt-0.5 inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline">
            <ExternalLink className="h-3 w-3" /> לפי {listed.list.source}, נקרא ב-{ltr(`${fmt(listed.list.read)}.${listed.list.read.slice(0, 4)}`)}
          </a>
          <div className="text-ink-500">{Date.now() - Date.parse(listed.list.read) > YEAR_MS ? 'עברה יותר משנה מהבדיקה: לוודא שוב שהתעודה בתוקף.' : 'השגחה ושעות משתנות: לוודא לפני שמגיעים.'}</div>
        </div>
      )}
      {marks.map((m) => (
        <div key={m.kind} className="flex items-start gap-1.5">
          {isSeal(m.kind) && <FoodSeal kind={m.kind} unsure={m.unsure} className="h-6 w-6" />}
          <span className="min-w-0 flex-1"><b className="font-semibold">{m.label}.</b> {m.why}</span>
        </div>
      ))}
      {!listed && claimsKosher(place) && !place.eats?.kosher && need !== 'vegan' && <Unchecked />}
      {(need !== 'any' || claimed || (need === 'any' && vegan)) && !(need === 'kosher' && listed) && <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-ink-500">בדקתם בעצמכם?</span>
        {wantsKosher(need) && !listed && (
          <button {...pill(Boolean(place.eats?.kosher), KOSHER)} onClick={() => set({ ...place.eats, kosher: !place.eats?.kosher })}>כשר</button>
        )}
        {need !== 'kosher' && (
          <>
            <button {...pill(vegan === 'only', VEGAN)} onClick={() => set({ ...place.eats, vegan: vegan === 'only' ? undefined : 'only' })}>טבעוני</button>
            <button {...pill(vegan === 'options', VEGAN)} onClick={() => set({ ...place.eats, vegan: vegan === 'options' ? undefined : 'options' })}>יש מנות טבעוניות</button>
          </>
        )}
      </div>}
    </div>
  );
}

function Unchecked() {
  return (
    <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 ring-1 ring-amber-200/70">
      <b className="font-semibold">כשרות לא אומתה.</b> {KOSHER_HINT}
    </p>
  );
}
