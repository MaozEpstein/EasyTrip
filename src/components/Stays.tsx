import { ArrowLeft, BedDouble, Camera, Check, Copy, ExternalLink, Pencil, Search, Trash2, X, Move } from 'lucide-react';
import { useRef, useState } from 'react';
import { CURRENCIES, bookedNote, formatPrice, linkIn, stayDates, stayLinks } from '../../shared/lodging';
import { nightsOf } from '../../shared/reducer';
import { blurred } from '../lib/nearby';
import { searchBox } from '../lib/outline';
import { travelBetween } from '../../shared/plan';
import { storePhoto } from '../lib/photos';
import type { Currency, DayBase, Stay } from '../../shared/types';
import { STAY_BUDGET, STAY_COLOR, STAY_STYLE, STAY_TINT, formatDateRange, formatNights, formatTravelers } from '../lib/meta';
import { findLodging } from '../lib/resolve';
import { useApp } from '../store';

/** A photo of the area when one was found; a calm lodging tile otherwise. */
export function StayImage({ stay, className = '' }: { stay: Stay; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (stay.imageUrl && !failed) {
    return (
      <img
        src={stay.imageUrl}
        alt={stay.name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`object-cover ${className}`}
      />
    );
  }
  return (
    <div
      className={`relative grid place-items-center overflow-hidden ${className}`}
      style={{ background: `radial-gradient(120% 90% at 100% 0%, rgb(255 255 255 / 0.28), transparent 60%), linear-gradient(160deg, color-mix(in srgb, ${STAY_COLOR} 72%, white), ${STAY_COLOR})` }}
      aria-hidden
    >
      <BedDouble className="absolute -bottom-[12%] -left-[6%] h-[95%] w-auto text-white opacity-15" strokeWidth={1.2} />
      <BedDouble className="h-[38%] max-h-9 min-h-4 w-auto text-white" strokeWidth={1.8} />
    </div>
  );
}

/** A photo the user brings is shrunk before it is kept. */
async function toDataUrl(file: Blob): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 720 / bmp.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return null;
  }
}

const imageLoads = (url: string) =>
  new Promise<boolean>((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img.naturalWidth > 1);
    img.onerror = () => resolve(false);
    img.src = url;
  });

/** Adds or replaces the photo of a place the user closed: a copied image, a file, or an image link. */
export function PhotoEditor({ hasPhoto, onSave, onClose }: { hasPhoto: boolean; onSave: (imageUrl: string | null) => void; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const save = (imageUrl: string | null) => {
    onSave(imageUrl);
    onClose();
  };
  const takeFile = async (file: Blob | null | undefined) => {
    if (!file) return;
    setBusy(true);
    const data = await toDataUrl(file);
    // Kept on the server; in this browser only when the server cannot take it.
    const url = data && ((await storePhoto(data)) ?? data);
    setBusy(false);
    if (url) save(url);
    else setNote('לא הצלחתי לקרוא את התמונה הזו.');
  };
  const takeLink = async (text: string) => {
    const url = text.trim();
    if (!/^https:\/\//i.test(url)) return setNote('הדביקו תמונה שהעתקתם, או קישור לתמונה שמתחיל ב-https.');
    setBusy(true);
    const ok = await imageLoads(url);
    setBusy(false);
    if (ok) save(url);
    else setNote('הקישור הזה אינו תמונה. באתר: לחיצה ימנית על התמונה ← "העתק תמונה", ואז הדביקו כאן.');
  };

  return (
    <div
      className="absolute inset-x-0 top-0 z-10 rounded-2xl bg-white p-3 shadow-float ring-1 ring-sand-200"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void takeFile(e.dataTransfer.files[0]);
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-bold text-ink-900">תמונה למקום</span>
        <button onClick={onClose} aria-label="סגור" className="grid h-6 w-6 place-items-center rounded-full text-ink-500 hover:bg-sand-100">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="mt-1 text-[12px] leading-snug text-ink-500">
        בכל אתר: לחיצה ימנית על תמונה ← "העתק תמונה". אחר כך הדביקו כאן. אפשר גם לגרור לכאן קובץ.
      </p>
      <input
        autoFocus
        disabled={busy}
        placeholder={busy ? 'טוען…' : 'הדביקו כאן (Ctrl+V)'}
        aria-label="הדבקת תמונה או קישור לתמונה"
        onPaste={(e) => {
          const image = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
          const text = e.clipboardData.getData('text');
          if (!image && !text) return;
          e.preventDefault();
          if (image) void takeFile(image);
          else void takeLink(text);
        }}
        onKeyDown={(e) => e.key === 'Enter' && void takeLink(e.currentTarget.value)}
        className="mt-2 w-full rounded-xl bg-sand-100 px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-[#7d55cc]/40"
      />
      <div className="mt-2 flex items-center gap-2">
        <button onClick={() => picker.current?.click()} className="rounded-full bg-sand-100 px-3 py-1.5 text-xs font-semibold text-ink-900 hover:bg-sand-200">
          בחירת קובץ
        </button>
        {hasPhoto && (
          <button onClick={() => save(null)} className="rounded-full px-3 py-1.5 text-xs font-medium text-ink-500 hover:bg-coral-50 hover:text-coral-600">
            הסר תמונה
          </button>
        )}
        <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => void takeFile(e.target.files?.[0])} />
      </div>
      {note && <p className="mt-1.5 text-[12px] leading-snug text-coral-600">{note}</p>}
    </div>
  );
}

const FIELD = 'w-full rounded-xl bg-sand-100 px-3 py-1.5 text-[13px] text-ink-900 outline-none placeholder:text-ink-400 focus:ring-2 focus:ring-[#7d55cc]/40';

/** Price of a whole stay: an amount and its currency. */
export function PriceField(props: { amount: string; currency: Currency; onAmount: (v: string) => void; onCurrency: (c: Currency) => void }) {
  return (
    <div className="flex gap-1.5">
      <input
        value={props.amount}
        onChange={(e) => props.onAmount(e.target.value.replace(/[^\d]/g, '').slice(0, 7))}
        inputMode="numeric"
        placeholder="מחיר לכל השהות"
        aria-label="מחיר לכל השהות"
        className={`${FIELD} min-w-0 flex-1`}
      />
      <select
        value={props.currency}
        onChange={(e) => props.onCurrency(e.target.value as Currency)}
        aria-label="מטבע"
        className="shrink-0 cursor-pointer rounded-xl bg-sand-100 px-2 text-[13px] font-semibold text-ink-900 outline-none"
      >
        {CURRENCIES.map((c) => (
          <option key={c.id} value={c.id}>
            {c.sign}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Corrects a place the user closed: its name, price, link and where it sits on the map. */
export function StayEditor({ stay, onClose }: { stay: Stay; onClose: () => void }) {
  const dispatch = useApp((s) => s.dispatch);
  const [name, setName] = useState(stay.name);
  const [amount, setAmount] = useState(stay.price ? String(stay.price.amount) : '');
  const [currency, setCurrency] = useState<Currency>(stay.price?.currency ?? 'EUR');
  const [link, setLink] = useState(stay.url ?? '');
  const [address, setAddress] = useState(stay.address ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const patch: Partial<Stay> = { price: Number(amount) > 0 ? { amount: Number(amount), currency } : null };
    if (name.trim()) patch.name = name.trim();
    const anchor = { lat: stay.lat, lng: stay.lng };
    const newLink = linkIn(link) ?? link.trim();
    setBusy(true);
    if (newLink !== (stay.url ?? '')) {
      if (!newLink) patch.url = null;
      else if (!linkIn(newLink)) {
        setBusy(false);
        return setNote('זה לא נראה כמו קישור. העתיקו את הכתובת המלאה של הדף.');
      } else {
        // The server hands the link back clean, and a photo with it when the site gives one.
        const found = await findLodging(newLink, stay.searchArea, anchor);
        patch.url = found?.url ?? newLink;
        if (!stay.imageUrl && found?.imageUrl) patch.imageUrl = found.imageUrl;
      }
    }
    if (!address.trim()) patch.address = null;
    else if (address.trim() !== stay.address) {
      patch.address = address.trim();
      const found = await findLodging(address.trim(), stay.searchArea, anchor);
      if (found?.lat == null || found.lng == null) {
        dispatch({ type: 'update_stay', stayId: stay.id, patch });
        setBusy(false);
        return setNote('הפרטים נשמרו, אבל הכתובת לא אותרה במפה. נסו כתובת מלאה באנגלית, או השתמשו ב"הזז במפה".');
      }
      Object.assign(patch, { lat: found.lat, lng: found.lng, approximate: false, streetLevel: Boolean(found.streetLevel) });
    }
    dispatch({ type: 'update_stay', stayId: stay.id, patch });
    if (patch.lat != null && patch.lng != null) dispatch({ type: 'focus_map', points: [{ lat: patch.lat, lng: patch.lng }] });
    setBusy(false);
    onClose();
  };

  return (
    <div className="scroll-soft absolute inset-0 z-10 flex flex-col gap-1.5 overflow-y-auto rounded-2xl bg-white p-3">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-bold text-ink-900">עריכת המקום</span>
        <button onClick={onClose} aria-label="סגור" className="grid h-6 w-6 place-items-center rounded-full text-ink-500 hover:bg-sand-100">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="שם המקום" aria-label="שם המקום" className={FIELD} dir="auto" />
      <PriceField amount={amount} currency={currency} onAmount={setAmount} onCurrency={setCurrency} />
      <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="קישור לדף ההזמנה" aria-label="קישור לדף ההזמנה" className={FIELD} dir="ltr" />
      <input
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        placeholder="הכתובת המדויקת, מאישור ההזמנה"
        aria-label="הכתובת המדויקת"
        className={FIELD}
        dir="auto"
      />
      <p className="text-[12px] leading-snug text-ink-400">{note || 'הכתובת מתקנת את המיקום במפה ומודפסת ב-PDF. לילות משנים בלחיצה על הסיכה.'}</p>
      <button
        onClick={() => void save()}
        disabled={busy}
        className="mt-auto rounded-xl py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
        style={{ background: STAY_COLOR }}
      >
        {busy ? 'שומר…' : 'שמור'}
      </button>
    </div>
  );
}

export function StayTag({ stay, solid = false }: { stay: Stay; solid?: boolean }) {
  const meta = STAY_STYLE[stay.style];
  const Icon = meta.icon;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold"
      style={{ background: solid ? '#fff' : STAY_TINT, color: STAY_COLOR }}
    >
      <Icon className="h-3 w-3" strokeWidth={2.2} />
      {meta.label}
    </span>
  );
}

/** What the search links are filled in with: dates (or their absence) and travelers. */
export function StaySearchSummary({ stay }: { stay: Stay }) {
  const trip = useApp((s) => s.trip);
  const dates = stayDates(stay, trip);
  return (
    <div className="text-[12px] leading-relaxed text-ink-500">
      {dates ? (
        <>
          {formatDateRange(dates.checkIn, dates.checkOut)} · {dates.nights === 1 ? 'לילה אחד' : `${dates.nights} לילות`}
        </>
      ) : (
        <span className="text-coral-600">בלי תאריכים — הוסיפו תאריך בראש המסך כדי לראות מחירים</span>
      )}
      {' · '}
      {formatTravelers(trip.travelers)}
      {stay.budget && ` · ${STAY_BUDGET[stay.budget]}`}
    </div>
  );
}

/**
 * Search links to the booking sites that fit this stay. They carry no account or
 * tracking identifiers and send no referrer. A page cannot open a private window
 * itself, so each link can also be copied for pasting into one.
 */
export function StayLinks({ stay, compact = false }: { stay: Stay; compact?: boolean }) {
  const trip = useApp((s) => s.trip);
  const outline = useApp((s) => s.outlines[stay.id]);
  const links = stayLinks(stay, trip, stay.approximate ? null : searchBox(stay, outline));
  const [copied, setCopied] = useState<string | null>(null);

  // A place the user closed themselves has nothing left to search for: only its own page.
  if (stay.booked) {
    return stay.url ? (
      <a
        href={stay.url}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        className="flex items-center justify-center gap-1.5 rounded-xl bg-sand-100 px-3 py-1.5 text-[12px] font-semibold text-ink-900 transition hover:bg-sand-200"
      >
        פתח את המקום באתר <ExternalLink className="h-3.5 w-3.5 text-ink-400" />
      </a>
    ) : null;
  }

  const copy = async (site: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(site);
      window.setTimeout(() => setCopied((c) => (c === site ? null : c)), 1800);
    } catch {
      window.prompt('העתיקו את הקישור:', url);
    }
  };

  if (compact) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {links.map((l) => (
          <a
            key={l.site}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            title={`חיפוש ב-${l.site}: ${l.label}`}
            className="flex items-center gap-1 rounded-full bg-sand-100 px-2 py-1 text-[12px] font-semibold text-ink-700 transition hover:bg-sand-200"
          >
            {l.site} <ExternalLink className="h-3 w-3 text-ink-400" />
          </a>
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="space-y-1.5">
        {links.map((l, i) => (
          <div key={l.site} className="flex items-stretch gap-1.5">
            <a
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-2 transition ${
                i === 0 ? 'text-white hover:brightness-110' : 'bg-sand-100 text-ink-900 hover:bg-sand-200'
              }`}
              style={i === 0 ? { background: STAY_COLOR } : undefined}
            >
              <div className="min-w-0 flex-1">
                <div className="text-[13px] leading-tight font-bold">חפש ב-{l.site}</div>
                <div className={`truncate text-[12px] ${i === 0 ? 'text-white/80' : 'text-ink-500'}`}>{l.label}</div>
              </div>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-80" />
            </a>
            <button
              onClick={() => void copy(l.site, l.url)}
              title="העתק קישור (לפתיחה בחלון פרטי)"
              aria-label={`העתק את הקישור ל-${l.site}`}
              className="grid w-9 shrink-0 place-items-center rounded-xl bg-sand-100 text-ink-500 transition hover:bg-sand-200 hover:text-ink-900"
            >
              {copied === l.site ? <Check className="h-3.5 w-3.5 text-brand-600" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-ink-400">
        הקישורים נקיים ממזהים ומעקב. לחלון פרטי: העתיקו קישור ופתחו חלון גלישה בסתר (Ctrl+Shift+N).
      </p>
    </div>
  );
}

/** Night chips: which nights of the trip are slept at this stay. */
export function NightPicker({ picked, onChange }: { picked: number[]; onChange: (nights: number[]) => void }) {
  const trip = useApp((s) => s.trip);
  const taken = new Map<number, string>();
  for (const s of Object.values(trip.stays)) if (s.status === 'in_trip') for (const n of s.nights) taken.set(n, s.name);
  const nights = nightsOf(trip);
  if (!nights.length) return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {nights.map((n) => {
        const on = picked.includes(n);
        return (
          <button
            key={n}
            onClick={() => onChange(on ? picked.filter((x) => x !== n) : [...picked, n].sort((a, b) => a - b))}
            aria-pressed={on}
            title={`הלילה שאחרי יום ${n}${taken.has(n) && !on ? ` · כרגע: ${taken.get(n)}` : ''}`}
            className={`h-8 min-w-8 rounded-full px-2 text-xs font-bold transition ${
              on ? 'text-white shadow-sm' : 'bg-sand-100 text-ink-500 hover:bg-sand-200'
            }`}
            style={on ? { background: STAY_COLOR } : undefined}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}

/** Stay card in the lodging stage: an option to pick, or the stay already chosen for the slot. */
export function StaySuggestionCard({ stay, nights = stay.nights, base, onward }: { stay: Stay; nights?: number[]; base?: DayBase | null; onward?: { label: string; go: () => void } }) {
  const chosen = stay.status === 'in_trip';
  const trip = useApp((s) => s.trip);
  // How far the area is from the centre of the base: by road once the route is in, an estimate until then.
  useApp((s) => s.roadsTick);
  const trek = !stay.booked && !stay.approximate && base ? travelBetween({ name: '', searchArea: '', lat: stay.lat, lng: stay.lng }, base, trip, stay.nights[0]) : null;
  const active = useApp((s) => s.hoveredId === stay.id || s.selectedId === stay.id);
  const { dispatch, setHovered, setSelected } = useApp.getState();
  const [editPhoto, setEditPhoto] = useState(false);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const perNight = stay.price && stay.nights.length > 1 ? Math.round(stay.price.amount / stay.nights.length) : null;

  const showOnMap = () => {
    setSelected(stay.id);
    dispatch({ type: 'focus_map', points: [{ lat: stay.lat, lng: stay.lng }] });
  };

  return (
    <article
      data-stay={stay.id}
      onMouseEnter={() => setHovered(stay.id)}
      onMouseLeave={() => setHovered(null)}
      className={`animate-rise relative flex ${stay.booked ? 'w-[340px]' : 'w-[244px] @max-[1100px]:w-[214px]'} shrink-0 flex-col overflow-hidden rounded-2xl bg-white shadow-card transition duration-200 ${
        active || chosen ? 'ring-2' : 'ring-1 ring-sand-200'
      } ${active ? '-translate-y-1' : ''}`}
      style={active || chosen ? ({ '--tw-ring-color': STAY_COLOR } as React.CSSProperties) : undefined}
    >
      <div className="relative">
        <button onClick={showOnMap} className="block w-full" title="הצג על המפה" aria-label={`הצג את ${stay.name} על המפה`}>
          <StayImage stay={stay} className="h-28 w-full short:h-16" />
        </button>
        <div className="pointer-events-none absolute top-2 right-2">
          {stay.custom ? (
            <span className="inline-flex rounded-full bg-white px-2 py-0.5 text-[12px] font-semibold" style={{ color: STAY_COLOR }}>
              {stay.bounds ? 'סומן במפה' : 'אזור משלי'}
            </span>
          ) : (
            <StayTag stay={stay} solid />
          )}
        </div>
        {/* A closed place has no X: it reads as "close this window", and it would take the place out of the trip. */}
        {!stay.booked && (
          <button
            onClick={() => dispatch({ type: chosen ? 'unchoose_stay' : 'dismiss_stay', stayIds: [stay.id] })}
            title={chosen ? 'הסר מהטיול' : 'לא מתאים לי'}
            aria-label={chosen ? 'הסר מהטיול' : 'דחה הצעה'}
            className="absolute top-2 left-2 grid h-7 w-7 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition hover:bg-black/60"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button>
        )}
        {stay.booked && (
          <button
            onClick={() => setEditPhoto(true)}
            className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/45 px-2 py-1 text-[12px] font-semibold text-white backdrop-blur transition hover:bg-black/65"
          >
            <Camera className="h-3 w-3" /> {stay.imageUrl ? 'החלף תמונה' : 'הוסף תמונה'}
          </button>
        )}
      </div>
      {editPhoto && (
        <PhotoEditor
          hasPhoto={Boolean(stay.imageUrl)}
          onSave={(imageUrl) => dispatch({ type: 'update_stay', stayId: stay.id, patch: { imageUrl } })}
          onClose={() => setEditPhoto(false)}
        />
      )}
      {editing && <StayEditor stay={stay} onClose={() => setEditing(false)} />}

      <div className="flex flex-1 flex-col p-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="truncate text-sm font-bold" title={stay.name}>
            {stay.name}
          </h3>
          <span className="shrink-0 text-[12px] font-medium" style={{ color: STAY_COLOR }}>
            {formatNights(stay.nights)}
          </span>
        </div>
        {stay.booked && (
          <div className="mt-1 flex items-center gap-1.5 text-xs">
            {stay.price ? (
              <span className="font-bold text-ink-900">
                {formatPrice(stay.price.amount, stay.price.currency)}
                {perNight && <span className="font-medium text-ink-500"> · {formatPrice(perNight, stay.price.currency)} ללילה</span>}
              </span>
            ) : (
              <button onClick={() => setEditing(true)} className="font-semibold underline decoration-dotted underline-offset-2" style={{ color: STAY_COLOR }}>
                הוסף מחיר
              </button>
            )}
            <div className="flex-1" />
            <button
              onClick={() => setEditing(true)}
              className="flex items-center gap-1 rounded-full bg-sand-100 px-2 py-0.5 text-[12px] font-semibold text-ink-700 hover:bg-sand-200"
            >
              <Pencil className="h-3 w-3" /> עריכה
            </button>
            <button
              onClick={() => useApp.getState().startMoveStay(stay.id)}
              title="מאפשר לגרור את הסיכה של המקום הזה במפה, עד שלוחצים סיום"
              className="flex items-center gap-1 rounded-full bg-sand-100 px-2 py-0.5 text-[12px] font-semibold text-ink-700 hover:bg-sand-200"
            >
              <Move className="h-3 w-3" /> הזז במפה
            </button>
            <button
              onClick={() => setRemoving(true)}
              title="להסיר את המקום מהטיול"
              aria-label="להסיר את המקום מהטיול"
              className="grid h-6 w-6 place-items-center rounded-full bg-sand-100 text-ink-500 hover:bg-coral-50 hover:text-coral-600"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        )}
        {removing && (
          <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-coral-50 px-2.5 py-1.5 text-[12px] font-semibold text-ink-900">
            <span className="flex-1">להסיר את המקום מהטיול?</span>
            <button onClick={() => dispatch({ type: 'unchoose_stay', stayIds: [stay.id] })} className="rounded-full bg-coral-600 px-2.5 py-0.5 text-white">להסיר</button>
            <button onClick={() => setRemoving(false)} className="rounded-full bg-white px-2.5 py-0.5 ring-1 ring-sand-300">להשאיר</button>
          </div>
        )}
        <p
          className={`mt-1 text-xs leading-[1.2rem] text-ink-500 short:line-clamp-1 short:min-h-0 ${stay.booked ? 'line-clamp-2' : 'line-clamp-2 min-h-[2.4rem]'}`}
          title={stay.booked ? bookedNote(stay) : stay.description}
        >
          {stay.booked ? bookedNote(stay) : stay.description}
        </p>
        {!stay.booked && (
          <div className="mt-1 mb-2 text-[12px] font-medium" style={{ color: stay.approximate ? '#d95a34' : STAY_COLOR }}>
            {stay.approximate
              ? 'לא אותר במפה'
              : trek && base
                ? trek.km < 1
                  ? `במרכז ${base.name}`
                  : trek.km < 6
                    ? `כ-${trek.km} ק״מ ממרכז ${base.name}`
                    : `כ-${Math.max(5, Math.round(trek.minutes / 5) * 5)} דק׳ ${trek.road ? 'נסיעה' : ''} ממרכז ${base.name}${trek.road ? '' : ' (הערכה)'}`.replace('  ', ' ')
                : ''}
          </div>
        )}
        {stay.booked && (blurred(stay) || (stay.approximate && !stay.address)) && (
          <button onClick={() => setEditing(true)} title="הכתובת המדויקת מופיעה באישור ההזמנה. היא תתקן את המיקום במפה ותודפס ב-PDF." className="mt-1.5 self-start text-[12px] font-semibold underline decoration-dotted underline-offset-2" style={{ color: STAY_COLOR }}>
            להוסיף כתובת מאישור ההזמנה
          </button>
        )}
        {stay.booked && stay.url && (
          <div className="mt-2 mb-2">
            <StayLinks stay={stay} compact />
          </div>
        )}
        {chosen && stay.booked ? (
          // Saved already: said as a fact, and the one button is the way on.
          <div className="mt-auto flex items-center gap-2 pt-1">
            <span className="flex flex-1 items-center gap-1.5 text-[13px] font-semibold" style={{ color: STAY_COLOR }}>
              <Check className="h-4 w-4" strokeWidth={2.6} /> נשמר בטיול
            </span>
            {onward && (
              <button onClick={onward.go} className="flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold text-white transition hover:brightness-110" style={{ background: STAY_COLOR }}>
                {onward.label} <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ) : chosen ? (
          <button
            onClick={showOnMap}
            className="mt-auto flex items-center justify-center gap-1.5 rounded-xl py-2 text-[13px] font-semibold transition hover:brightness-95"
            style={{ background: STAY_TINT, color: STAY_COLOR }}
          >
            <Check className="h-4 w-4" strokeWidth={2.6} />
            מחפשים באזור הזה
          </button>
        ) : (
          <button
            onClick={() => {
              dispatch({ type: 'choose_stay', stayId: stay.id, nights });
              dispatch({ type: 'focus_map', points: [{ lat: stay.lat, lng: stay.lng }] });
            }}
            title="כרטיס החיפוש באתרים ייפתח על האזור הזה. אפשר לבחור כמה אזורים יחד"
            className="mt-auto flex items-center justify-center gap-1.5 rounded-xl py-2 text-[13px] font-semibold text-white transition hover:brightness-110"
            style={{ background: STAY_COLOR }}
          >
            <Search className="h-4 w-4" strokeWidth={2.3} />
            לחפש באזור הזה
          </button>
        )}
      </div>
    </article>
  );
}

/** Floating panel on the map for the stay the user clicked: nights, search links, add or remove. */
export function StayPanel({ stay, onClose }: { stay: Stay; onClose: () => void }) {
  const dispatch = useApp((s) => s.dispatch);
  const [picked, setPicked] = useState(stay.nights);
  const inTrip = stay.status === 'in_trip';
  const changed = picked.join() !== stay.nights.join();

  return (
    <div className="scroll-soft animate-rise absolute right-4 bottom-4 max-h-[calc(100%-2rem)] w-[312px] max-w-[calc(100%-2rem)] overflow-y-auto rounded-3xl bg-white shadow-float ring-1 ring-sand-200">
      <div className="relative">
        {/* Without a photo a slim strip is enough; the panel has a lot to show. */}
        <StayImage stay={stay} className={stay.imageUrl ? 'h-28 w-full short:h-11' : 'h-11 w-full'} />
        <button
          onClick={onClose}
          aria-label="סגור"
          className="absolute top-2.5 left-2.5 grid h-7 w-7 place-items-center rounded-full bg-black/40 text-white backdrop-blur transition hover:bg-black/60"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2.5} />
        </button>
        <div className="absolute top-2.5 right-2.5">
          <StayTag stay={stay} solid />
        </div>
      </div>

      <div className="p-4">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-base leading-snug font-bold">{stay.booked ? stay.name : `אזור לינה: ${stay.name}`}</div>
          {inTrip && (
            <span className="shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ background: STAY_TINT, color: STAY_COLOR }}>
              בטיול
            </span>
          )}
        </div>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-500 short:line-clamp-1">
          {stay.booked ? bookedNote(stay) : stay.description}
          {stay.booked && stay.price && <b className="font-semibold text-ink-900"> · {formatPrice(stay.price.amount, stay.price.currency)}</b>}
        </p>

        {stay.booked && (
          <button
            onClick={() => useApp.getState().startMoveStay(stay.id)}
            className="mt-2 flex items-center gap-1.5 rounded-full bg-sand-100 px-3 py-1.5 text-xs font-semibold text-ink-700 transition hover:bg-sand-200"
          >
            <Move className="h-3.5 w-3.5" /> הזז את הסיכה במפה
          </button>
        )}

        <div className="mt-3 border-t border-sand-200 pt-3">
          <div className="mb-1.5 text-xs font-medium text-ink-500">באילו לילות? (לילה 1 = אחרי יום 1)</div>
          <NightPicker picked={picked} onChange={setPicked} />
          <div className="mt-2.5 flex items-center gap-2">
            {(!inTrip || changed) && (
              <button
                disabled={!picked.length}
                onClick={() => dispatch({ type: 'choose_stay', stayId: stay.id, nights: picked })}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
                style={{ background: STAY_COLOR }}
              >
                <BedDouble className="h-4 w-4" strokeWidth={2.3} />
                {inTrip ? 'עדכן לילות' : stay.booked ? 'לנים כאן' : 'לחפש באזור הזה'}
              </button>
            )}
            {inTrip && (
              <button
                onClick={() => dispatch({ type: 'unchoose_stay', stayIds: [stay.id] })}
                className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-ink-500 transition hover:bg-coral-50 hover:text-coral-600"
              >
                <Trash2 className="h-3.5 w-3.5" /> הסר מהטיול
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 border-t border-sand-200 pt-3">
          {!stay.booked && <div className="mb-0.5 text-xs font-bold text-ink-900">חיפוש מקום לינה באזור</div>}
          {!stay.booked && <StaySearchSummary stay={{ ...stay, nights: picked.length ? picked : stay.nights }} />}
          <div className="mt-2">
            <StayLinks stay={{ ...stay, nights: picked.length ? picked : stay.nights }} />
          </div>
        </div>
      </div>
    </div>
  );
}
