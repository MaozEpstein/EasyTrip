import { BedDouble, ClipboardList, CornerDownLeft, MapPinPlus, NotebookPen, Search as SearchIcon, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { clock } from '../../shared/plan';
import { FILTERS, grouped, marked, searchTrip, type Hit, type SearchFilter } from '../../shared/search';
import { dayDate } from '../../shared/shabbat';
import { fmt } from '../../shared/flights';
import { STAY_COLOR, dayColor } from '../lib/meta';
import { usePhone } from '../lib/phone';
import { addFromSearch, goToHit, useSearchUi } from '../lib/search';
import { useApp } from '../store';
import { PlaceImage } from './PlaceImage';

const weekday = new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: 'UTC' });
const PER_GROUP = 8;

/** The magnifier of the top bar. Ctrl+K opens the same window. */
export function SearchButton({ className = '' }: { className?: string }) {
  const show = useSearchUi((s) => s.show);
  return (
    <button onClick={show} title="חיפוש בתוך הטיול (Ctrl+K)" aria-label="חיפוש בטיול" className={className}>
      <SearchIcon className="h-4 w-4" /> <span className="@max-[1300px]:hidden">חיפוש</span>
    </button>
  );
}

/** During the trip: a row above the day's list that opens the search over all the days. */
export function SearchRow() {
  const show = useSearchUi((s) => s.show);
  return (
    <button onClick={show} className="flex h-10 w-full items-center gap-2 rounded-2xl bg-white px-3.5 text-[14px] text-ink-400 shadow-card ring-1 ring-sand-200 transition hover:ring-ink-300">
      <SearchIcon className="h-4 w-4 text-ink-500" /> חיפוש בכל ימי הטיול
    </button>
  );
}

/** Mounted once: listens for Ctrl+K, and shows the window when asked. */
export function SearchDialog() {
  const open = useSearchUi((s) => s.open);
  const hasTrip = useApp((s) => s.trip.days.length > 0 || Object.keys(s.trip.places).length > 0);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const ui = useSearchUi.getState();
        if (ui.open) ui.close();
        else if (hasTrip) ui.show();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [hasTrip]);
  return open ? <Window /> : null;
}

function Window() {
  const trip = useApp((s) => s.trip);
  const onTrip = useApp((s) => s.tripMode !== null);
  const phone = usePhone();
  const close = useSearchUi((s) => s.close);
  const [text, setText] = useState('');
  const [filters, setFilters] = useState<SearchFilter[]>([]);
  const [at, setAt] = useState(0);
  const [more, setMore] = useState<string[]>([]);
  const list = useRef<HTMLDivElement>(null);

  const hits = useMemo(() => searchTrip(trip, text, filters), [trip, text, filters]);
  const groups = useMemo(() => grouped(hits).map((g) => ({ ...g, all: g.hits.length, hits: more.includes(g.id) ? g.hits : g.hits.slice(0, PER_GROUP) })), [hits, more]);
  const flat = groups.flatMap((g) => g.hits);
  const typed = text.trim();
  // The last row offers to add what was typed as a new place; the arrows reach it too.
  const canAdd = typed.length >= 2;
  const rows = flat.length + (canAdd ? 1 : 0);
  useEffect(() => setAt(0), [text, filters]);
  useEffect(() => {
    list.current?.querySelector('[data-on="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return close();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows) setAt((n) => (n + (e.key === 'ArrowDown' ? 1 : rows - 1)) % rows);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (at < flat.length) goToHit(flat[at]);
      else if (canAdd) addFromSearch(typed);
    }
  };

  let n = -1;
  return (
    <div className={`fixed inset-0 z-[85] flex bg-ink-900/45 backdrop-blur-[2px] ${phone ? 'items-start' : 'items-start justify-center px-4 pt-[11vh]'}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="חיפוש בטיול"
        onKeyDown={key}
        className={`animate-rise flex w-full flex-col overflow-hidden bg-sand-50 shadow-float ${phone ? 'max-h-[88dvh] rounded-b-[26px] pt-[env(safe-area-inset-top)]' : 'max-h-[72vh] max-w-[600px] rounded-[26px] ring-1 ring-sand-200'}`}
      >
        <div className="flex items-center gap-2.5 border-b border-sand-200 bg-white px-4 py-3">
          <SearchIcon className="h-5 w-5 shrink-0 text-ink-400" />
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={80}
            placeholder={onTrip ? 'חיפוש בכל ימי הטיול' : 'חיפוש בטיול: מקום, לינה, הערה'}
            aria-label="מה לחפש בטיול"
            className="min-w-0 flex-1 bg-transparent text-[16px] font-medium outline-none placeholder:font-normal placeholder:text-ink-400"
          />
          {text && (
            <button onClick={() => setText('')} aria-label="נקה" title="נקה" className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-sand-100 hover:text-ink-900">
              <X className="h-4 w-4" />
            </button>
          )}
          <button onClick={close} className="shrink-0 rounded-lg px-2 py-1 text-[12px] font-semibold text-ink-500 ring-1 ring-sand-200 hover:bg-sand-100">
            {phone ? 'סגור' : 'Esc'}
          </button>
        </div>

        <div className="scrollbar-none flex shrink-0 gap-1.5 overflow-x-auto px-4 py-2.5" role="group" aria-label="סינון מהיר">
          {FILTERS.map((f) => {
            const on = filters.includes(f.id);
            return (
              <button
                key={f.id}
                onClick={() => setFilters((now) => (on ? now.filter((x) => x !== f.id) : [...now, f.id]))}
                aria-pressed={on}
                className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-semibold transition ${on ? 'bg-ink-900 text-white' : 'bg-white text-ink-700 ring-1 ring-sand-200 hover:ring-ink-300'}`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div ref={list} className="scroll-soft min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {!typed && !filters.length && <p className="px-3 py-6 text-center text-[13px] leading-relaxed text-ink-500">מחפש בכל מה שיש בטיול: תחנות, מקומות "אם נספיק" וגיבויים, הצעות שעוד מחכות, לינה, סידורים, הערות והיומן.</p>}
          {(typed || filters.length > 0) && !flat.length && <p className="px-3 py-5 text-center text-[13px] text-ink-500">{typed ? `לא מצאתי "${typed}" בטיול.` : 'אין בטיול מקומות שמתאימים לסינון הזה.'}</p>}
          {groups.map((g) => (
            <section key={g.id} aria-label={g.label}>
              <h3 className="flex items-center gap-2 px-3 pt-2.5 pb-1 text-[12px] font-bold text-ink-500">
                {g.label} <span className="font-medium text-ink-400">{g.all}</span>
              </h3>
              {g.hits.map((h) => {
                n += 1;
                const mine = n;
                return <Row key={`${h.kind}:${h.id}`} hit={h} query={text} on={at === mine} onHover={() => setAt(mine)} />;
              })}
              {g.all > g.hits.length && (
                <button onClick={() => setMore((m) => [...m, g.id])} className="mx-3 my-1 rounded-full px-2.5 py-1 text-[12px] font-semibold text-brand-700 hover:bg-brand-50">
                  עוד {g.all - g.hits.length}
                </button>
              )}
            </section>
          ))}
          {canAdd && (
            <button
              data-on={at === flat.length}
              onMouseEnter={() => setAt(flat.length)}
              onClick={() => addFromSearch(typed)}
              className={`mt-2 flex w-full items-center gap-3 rounded-2xl border border-dashed px-3 py-2.5 text-start text-[13px] transition ${at === flat.length ? 'border-brand-400 bg-brand-50' : 'border-sand-300'}`}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-700">
                <MapPinPlus className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-ink-500">{flat.length ? 'לא זה? ' : 'לא מצאת? '}</span>
                <b className="block truncate font-bold text-ink-900">הוסף את "{typed}" כמקום חדש</b>
              </span>
            </button>
          )}
        </div>

        {!phone && (
          <div className="flex shrink-0 items-center gap-4 border-t border-sand-200 bg-white px-4 py-2 text-[12px] text-ink-500">
            <span>↑ ↓ מעבר בין התוצאות</span>
            <span className="flex items-center gap-1">
              <CornerDownLeft className="h-3 w-3" /> פתיחה
            </span>
            <span className="ms-auto">Ctrl+K</span>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ hit, query, on, onHover }: { hit: Hit; query: string; on: boolean; onHover: () => void }) {
  const trip = useApp((s) => s.trip);
  const color = hit.kind === 'stay' ? STAY_COLOR : hit.day ? dayColor(hit.day) : '#8b95a1';
  const date = hit.day && trip.startDate ? dayDate(trip, hit.day) : null;
  const facts = [
    hit.kind === 'stay'
      ? hit.nights?.length
        ? hit.nights.length === 1
          ? `לילה ${hit.nights[0]}`
          : `לילות ${hit.nights[0]}–${hit.nights[hit.nights.length - 1]}`
        : null
      : hit.day
        ? `יום ${hit.day}`
        : hit.kind === 'logistics'
          ? 'לכל הטיול'
          : 'עוד לא שובץ',
    date ? `${weekday.format(new Date(`${date}T00:00:00Z`))} ${fmt(date)}` : null,
    hit.at !== undefined ? `בערך ${clock(hit.at)}` : null,
  ].filter(Boolean);
  const tag = hit.kind === 'backup' ? 'גיבוי' : hit.priority === 'must' ? 'חובה' : hit.priority === 'spare' ? 'אם נספיק' : hit.kind === 'note' ? 'בהערה' : null;
  return (
    <button
      data-on={on}
      onMouseEnter={onHover}
      onClick={() => goToHit(hit)}
      className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-start transition ${on ? 'bg-white shadow-card ring-1 ring-sand-200' : ''}`}
    >
      <span
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold ${hit.day && hit.kind !== 'stay' && hit.kind !== 'backup' ? 'text-white' : 'bg-white'}`}
        style={hit.day && hit.kind !== 'stay' && hit.kind !== 'backup' ? { background: color } : { color, boxShadow: `inset 0 0 0 2px ${color}`, ...(hit.kind === 'backup' || hit.kind === 'suggestion' ? { borderStyle: 'dashed' } : {}) }}
        aria-hidden
      >
        {hit.kind === 'stay' ? <BedDouble className="h-4 w-4" /> : hit.kind === 'logistics' && !hit.day ? <ClipboardList className="h-4 w-4" /> : hit.kind === 'diary' ? <NotebookPen className="h-4 w-4" /> : (hit.day ?? '+')}
      </span>
      {hit.place && <PlaceImage place={hit.place} className="h-9 w-9 shrink-0 rounded-lg" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] leading-snug text-ink-900">
          {marked(hit.title, query).map(([piece, found], i) => (found ? <b key={i} className="font-extrabold">{piece}</b> : <span key={i} className="font-medium">{piece}</span>))}
        </span>
        <span className="block truncate text-[12px] leading-snug text-ink-500">
          {facts.join(' · ')}
          {hit.snippet && (
            <>
              {facts.length > 0 && ' · '}
              {marked(hit.snippet, query).map(([piece, found], i) => (found ? <b key={i} className="font-bold text-ink-900">{piece}</b> : <span key={i}>{piece}</span>))}
            </>
          )}
        </span>
      </span>
      {tag && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${tag === 'חובה' ? 'bg-brand-50 text-brand-700' : tag === 'אם נספיק' ? 'bg-blue-50 text-blue-700' : 'bg-sand-200 text-ink-700'}`}>{tag}</span>}
    </button>
  );
}
