import { CalendarRange, Check, ChevronDown, Clock, Loader2, MapPin, Plus, SlidersHorizontal, Sparkles, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchUi } from '../lib/search';
import { fitReasons } from '../../shared/fit';
import { usePhone } from '../lib/phone';
import type { Place } from '../../shared/types';
import { dayColor, formatDuration } from '../lib/meta';
import { DRAG_TYPE, baseGroups, baseOfPlace, daysLabel, findPlace, type BaseGroup } from '../lib/places';
import { useApp } from '../store';
import { chapterOfDays } from '../../shared/chapters';
import { DayPicker } from './DayPicker';
import { DietPicker, FoodMarks, FoodSeals } from './FoodMarks';
import { CategoryTag, PlaceImage } from './PlaceImage';
import { useWeekUi } from './WeekBoard';

const ASK = 'הצע לי מקומות לימים שעוד ריקים, כל יום סביב הבסיס שלו.';
const ASK_MORE = 'הימים כבר מלאים ואני רוצה עוד אפשרויות לבחור מהן: הצע לי על הלוח 6 עד 8 מקומות שונים שעוד לא הצעת, כחלופות למה שיש. רק כרטיסים לבחירה, בלי לשבץ לימים ובלי להוציא כלום.';

/** The attractions stage: places to choose from, by base, and a way to add a place of your own. */
export function DiscoveryTray() {
  const trip = useApp((s) => s.trip);
  const busy = useApp((s) => s.busy);
  const open = useApp((s) => s.trayOpen);
  const { send, dispatch, setTrayOpen, openAttractionsForm } = useApp.getState();
  const phone = usePhone();
  const [filter, setFilter] = useState<number | null>(null);
  const [own, setOwn] = useState(false);
  // From the search: a name that was not found opens the own-place card, and a found card must not be filtered out.
  const addName = useSearchUi((s) => s.addName);
  const reveal = useSearchUi((s) => s.reveal);
  useEffect(() => {
    if (!reveal) return;
    setFilter(null);
    useSearchUi.setState({ reveal: null });
  }, [reveal]);
  const all = Object.values(trip.places);
  const suggestions = all.filter((p) => p.status === 'suggested' && !p.backupDay);
  const dismissed = all.filter((p) => p.status === 'rejected').length;
  // With a chapter of a long trip open, the tray holds that chapter's bases and places only.
  const shownDays = useApp((s) => s.shownDays);
  const chapter = shownDays ? chapterOfDays(trip, shownDays) : null;
  const everyGroup = baseGroups(trip);
  const groups = chapter ? everyGroup.filter((g) => g.days.some((d) => chapter.days.includes(d))) : everyGroup;
  // The filter is the first day of a base; a base that left the skeleton clears it.
  const chosen = groups.find((g) => g.days[0] === filter) ?? null;
  const inChapter = chapter ? suggestions.filter((p) => groups.includes(baseOfPlace(everyGroup, p)?.group as BaseGroup)) : suggestions;
  const shown = chosen ? inChapter.filter((p) => baseOfPlace(everyGroup, p)?.group === chosen) : inChapter;
  // The answer to the last request comes first; what was waiting before it stands after a divider.
  const last = all.reduce((n, p) => Math.max(n, p.batch ?? 0), 0);
  const fresh = last ? shown.filter((p) => p.batch === last) : [];
  const older = fresh.length ? shown.filter((p) => p.batch !== last) : shown;
  // The structured questions come before the first suggestions.
  const full = trip.days.length > 0 && trip.days.every((d) => d.stops.length);
  const ask = () => (trip.attractionsBrief ? void send(full ? ASK_MORE : ASK) : openAttractionsForm(full ? ASK_MORE : ASK));

  return (
    <section>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-1">
        <button
          onClick={() => setTrayOpen(!open)}
          aria-expanded={open}
          className="group flex items-center gap-2 rounded-full py-1 pe-1 transition"
          title={open ? 'כווץ את ההצעות' : 'הצג את ההצעות'}
        >
          <h2 className="text-[15px] font-bold">מקומות לבחירה</h2>
          <span className="rounded-full bg-sand-200 px-2 py-0.5 text-[12px] font-semibold text-ink-700">{inChapter.length}</span>
          <ChevronDown className={`h-4 w-4 text-ink-400 transition group-hover:text-ink-900 ${open ? '' : 'rotate-180'}`} />
        </button>

        <DietPicker />

        {groups.length > 1 && inChapter.length > 0 && (
          <div className="scroll-soft flex items-center gap-1 overflow-x-auto @max-[1100px]:order-last @max-[1100px]:basis-full" role="group" aria-label="סינון לפי בסיס">
            <FilterChip on={!chosen} onClick={() => setFilter(null)}>
              הכול
            </FilterChip>
            {groups.map((g) => (
              <FilterChip key={g.days[0]} on={chosen === g} onClick={() => setFilter(g.days[0])} color={dayColor(g.days[0])}>
                {g.base.name}
              </FilterChip>
            ))}
          </div>
        )}

        <div className="flex-1" />
        {dismissed > 0 && (
          <button
            onClick={() => dispatch({ type: 'restore' })}
            className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[13px] font-medium text-ink-500 transition hover:bg-white hover:text-ink-900"
            title="החזר את ההצעות שדחית"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span className="@max-[1280px]:hidden">החזר</span> {dismissed} שנדחו
          </button>
        )}
        {suggestions.length > 0 && (
          <button
            onClick={() => {
              setOwn(!own);
              setTrayOpen(true);
            }}
            aria-pressed={own}
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[13px] font-medium transition ${own ? 'bg-white text-ink-900' : 'text-ink-500 hover:bg-white hover:text-ink-900'}`}
            title="מקום שאתם כבר מכירים: כותבים שם, והוא נכנס למפה"
          >
            <Plus className="h-3.5 w-3.5" /> מקום משלי
          </button>
        )}
        {trip.days.some((d) => d.stops.length > 0) && (
          <button
            onClick={() => useWeekUi.getState().show()}
            className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[13px] font-medium text-ink-500 transition hover:bg-white hover:text-ink-900"
            title="כל הימים זה לצד זה, וגוררים תחנות כדי לשנות יום, סדר ומשך"
            aria-label="לוח שבועי"
          >
            <CalendarRange className="h-3.5 w-3.5" />
            <span className="@max-[1280px]:hidden max-md:!inline">לוח שבועי</span>
          </button>
        )}
        <button
          onClick={() => openAttractionsForm('')}
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[13px] font-medium text-ink-500 transition hover:bg-white hover:text-ink-900"
          title="כמה תחנות ביום, כמה רחוק, הליכה, אוכל ומקומות חובה"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span className="@max-[1280px]:hidden max-md:!inline">העדפות</span>
        </button>
        {suggestions.length > 0 && (
          <button
            disabled={busy}
            onClick={() => void send('שבץ בבקשה את כל ההצעות שעל הלוח לימים, לפי היגיון גאוגרפי, ומלא כל יום עד הקיבולת שלו.')}
            className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[13px] font-semibold text-brand-700 transition hover:bg-brand-50 disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" />
            שבץ לי הכול
          </button>
        )}
        <button
          disabled={busy}
          onClick={ask}
          className="flex shrink-0 items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-[13px] font-semibold text-brand-700 transition hover:bg-brand-100 disabled:opacity-40"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {all.length ? 'עוד הצעות' : 'הצע לי מקומות'}
        </button>
      </div>

      {open && (
        <div data-tray className={phone ? 'mt-2 flex flex-col gap-2 pb-2 [&>div]:!w-auto' : 'scroll-soft -mx-1 mt-2 flex gap-2.5 overflow-x-auto px-1 pt-1 pb-2'}>
          {(own || addName !== null || suggestions.length === 0) && <OwnPlaceCard key={addName ?? ''} initial={addName ?? ''} near={chosen ?? groups[0] ?? null} destination={trip.destination} />}
          {fresh.map((p) => (
            <SuggestionCard key={p.id} place={p} groups={groups} row={phone} />
          ))}
          {fresh.length > 0 && older.length > 0 && (
            <div className={`flex shrink-0 items-center justify-center gap-2 rounded-2xl border border-dashed border-sand-300 px-2 text-center text-[12px] leading-snug text-ink-500 ${phone ? 'py-2' : 'w-[104px] flex-col'}`}>
              <span>
                <b className="block text-[13px] font-bold text-ink-700">הצעות קודמות</b>
                {older.length === 1 ? 'אחת, מלפני הבקשה האחרונה' : `${older.length}, מלפני הבקשה האחרונה`}
              </span>
              <button
                onClick={() => dispatch({ type: 'dismiss', placeIds: older.map((p) => p.id) })}
                title='מוריד אותן מהלוח. אפשר להחזיר ב"החזר שנדחו"'
                className="rounded-full bg-white px-2.5 py-1 font-semibold text-ink-700 ring-1 ring-sand-300 transition hover:ring-ink-300"
              >
                פנו מהלוח
              </button>
            </div>
          )}
          {older.map((p) => (
            <SuggestionCard key={p.id} place={p} groups={groups} row={phone} />
          ))}
          {shown.length === 0 && (
            <div className="flex min-h-[150px] flex-1 items-center rounded-2xl border border-dashed border-sand-300 px-5 text-sm leading-relaxed text-ink-500">
              {all.length === 0
                ? 'כאן יופיעו מקומות לבחירה, עם תמונה, זמן ביקור והבסיס שלידו. גוררים כרטיס ליום במסלול, או לוחצים "הוסף לטיול".'
                : chosen
                  ? `אין כרגע הצעות פתוחות ליד ${chosen.base.name}.`
                  : 'אין כרגע הצעות פתוחות. אפשר לבקש עוד, או להוסיף מקום משלכם.'}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function FilterChip({ on, onClick, color, children }: { on: boolean; onClick: () => void; color?: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold transition ${on ? 'bg-ink-900 text-white' : 'bg-white text-ink-700 ring-1 ring-sand-200 hover:ring-ink-300'}`}
    >
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  );
}

/** "A place of my own": a name becomes a card with a point on the map, without going through the AI. */
function OwnPlaceCard({ near, destination, initial = '' }: { near: BaseGroup | null; destination: string | null; initial?: string }) {
  const { dispatch, setSelected } = useApp.getState();
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const add = async () => {
    const name = text.trim().slice(0, 120);
    if (!name || busy) return;
    setBusy(true);
    setNote('');
    const area = near?.base.searchArea ?? destination ?? '';
    const hit = await findPlace(name, area || null);
    setBusy(false);
    // Not on the map: it still gets a card, standing on the base, and says so.
    const at = hit ?? (near ? { lat: near.base.lat!, lng: near.base.lng!, imageUrl: null, sourceUrl: null } : null);
    if (!at) return setNote('לא מצאתי את המקום במפה. נסו שם מדויק יותר, או הוסיפו עיר.');
    const place: Place = {
      id: `u_${Math.random().toString(36).slice(2, 10)}`,
      name,
      area,
      category: 'city',
      description: hit ? 'מקום שהוספתם בעצמכם.' : 'מקום שהוספתם בעצמכם. לא אותר במפה, ולכן מסומן על הבסיס.',
      durationMinutes: null,
      ...at,
      status: 'suggested',
      batch: Date.now(),
      custom: true,
      ...(!hit && { approximate: true }),
    };
    dispatch({ type: 'show_suggestions', places: [place], replace: false });
    dispatch({ type: 'focus_map', points: [{ lat: place.lat, lng: place.lng }] });
    setSelected(place.id);
    setText('');
    useSearchUi.setState({ addName: null });
    if (!hit) setNote('נוסף, אבל לא אותר במפה: הוא מסומן על הבסיס.');
  };

  return (
    <div data-own-place className="flex w-[204px] shrink-0 flex-col rounded-2xl border border-dashed border-sand-300 bg-white/60 p-3 max-md:w-full">
      <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink-900">
        <Plus className="h-4 w-4 text-brand-600" strokeWidth={2.5} /> מקום משלי
      </div>
      <p className="mt-1 text-[12px] leading-snug text-ink-500">
        אטרקציה, מסעדה או נקודת תצפית שאתם כבר מכירים{near ? `, באזור ${near.base.name}` : ''}.
      </p>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && void add()}
        maxLength={120}
        placeholder="שם המקום"
        autoFocus={Boolean(initial)}
        aria-label="שם של מקום להוספה"
        className="mt-2 w-full rounded-xl bg-sand-100 px-3 py-2 text-[13px] outline-none placeholder:text-ink-400 focus:ring-2 focus:ring-brand-400"
      />
      <button
        onClick={() => void add()}
        disabled={!text.trim() || busy}
        className="mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-ink-900 py-2 text-[13px] font-semibold text-white transition hover:bg-ink-700 disabled:opacity-40"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
        {busy ? 'מאתר במפה…' : 'הוסף למפה'}
      </button>
      {note && <p className="mt-1.5 text-[12px] leading-snug text-coral-600">{note}</p>}
    </div>
  );
}

/** What says "this one is for you": the app's own checked reasons, then the assistant's sentence when it gave one. */
function WhyLine({ place, clamp }: { place: Place; clamp: string }) {
  const trip = useApp((s) => s.trip);
  const reasons = useMemo(() => fitReasons(trip, place), [trip, place]);
  const said = place.why ?? place.description;
  return (
    <>
      {reasons.length > 0 && (
        <div className="mt-1 flex items-start gap-1 text-[12px] leading-snug font-semibold text-brand-700" title={`למה זה מתאים לכם: ${reasons.map((r) => r.text).join(' · ')}`}>
          <Check className="mt-[2px] h-3 w-3 shrink-0" strokeWidth={3} />
          <span className="line-clamp-2">{reasons.map((r) => r.text).join(' · ')}</span>
        </div>
      )}
      {said && (
        <p className={`mt-1 text-[12px] leading-[1.15rem] text-ink-500 ${clamp}`} title={place.why ? `${place.why}\n\n${place.description}` : place.description}>
          {place.why && <Sparkles className="me-1 inline h-3 w-3 -translate-y-px text-brand-500" aria-label="למה זה מתאים לכם, לפי העוזר" />}
          {said}
        </p>
      )}
    </>
  );
}

/** A card to choose from. Small on purpose: four or five stand side by side, and on a phone they are rows of a list. */
function SuggestionCard({ place, groups, row }: { place: Place; groups: BaseGroup[]; row: boolean }) {
  const active = useApp((s) => s.hoveredId === place.id || s.selectedId === place.id);
  const { dispatch, setHovered, setSelected } = useApp.getState();
  const [picking, setPicking] = useState(false);
  const duration = formatDuration(place.durationMinutes);
  const home = baseOfPlace(groups, place);

  const showOnMap = () => {
    setSelected(place.id);
    dispatch({ type: 'focus_map', points: [{ lat: place.lat, lng: place.lng }] });
  };
  const where = home && (
    <div className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold" style={{ color: place.approximate ? '#d95a34' : dayColor(home.group.days[0]) }}>
      <MapPin className="h-3 w-3 shrink-0" />
      <span className="truncate">{place.approximate ? 'לא אותר במפה' : `${home.km < 3 ? 'ב' : `${Math.round(home.km)} ק״מ מ`}${home.group.base.name} · ${daysLabel(home.group.days)}`}</span>
      {row && duration && (
        <span className="ms-auto flex shrink-0 items-center gap-0.5 font-normal text-ink-400">
          <Clock className="h-3 w-3" /> {duration}
        </span>
      )}
    </div>
  );
  const picker = (
    <div className="mt-2">
      <div className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-ink-500">
        לאיזה יום?
        <button onClick={() => setPicking(false)} className="text-ink-400 hover:text-ink-700">
          ביטול
        </button>
      </div>
      <DayPicker placeId={place.id} placeName={place.name} nearDays={home?.group.days} onDone={() => setPicking(false)} />
    </div>
  );
  const tag = place.custom ? <span className="rounded-full bg-white px-2 py-0.5 text-[12px] font-semibold text-ink-700">מקום שלי</span> : <CategoryTag place={place} solid />;
  const shared = {
    'data-card': place.id,
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(DRAG_TYPE, place.id);
      e.dataTransfer.effectAllowed = 'move';
    },
    onMouseEnter: () => setHovered(place.id),
    onMouseLeave: () => setHovered(null),
  };

  if (row)
    return (
      <article {...shared} className={`animate-rise rounded-2xl bg-white p-2 shadow-card ${active ? 'ring-2 ring-ink-700' : 'ring-1 ring-sand-200'}`}>
        <div className="flex gap-2.5">
          <button onClick={showOnMap} className="relative shrink-0 self-start" title="הצג על המפה" aria-label={`הצג את ${place.name} על המפה`}>
            <PlaceImage place={place} className="h-[76px] w-[76px] rounded-xl" />
            <FoodSeals place={place} size="h-6 w-6" className="absolute -bottom-1.5 -left-1.5" />
          </button>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[14px] leading-snug font-bold" title={place.name}>
              {place.name}
            </h3>
            {where}
            <WhyLine place={place} clamp="line-clamp-2" />
            <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
              <FoodMarks place={place} />
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-center justify-between gap-2">
            <button onClick={() => dispatch({ type: 'dismiss', placeIds: [place.id] })} title="לא מתאים לי" aria-label="דחה הצעה" className="grid h-8 w-8 place-items-center rounded-full text-ink-400 transition hover:bg-sand-100 hover:text-ink-900">
              <X className="h-4 w-4" strokeWidth={2.5} />
            </button>
            {!picking && (
              <button onClick={() => setPicking(true)} title="הוסף לטיול" aria-label={`הוסף את ${place.name} לטיול`} className="grid h-10 w-10 place-items-center rounded-full bg-brand-500 text-white transition hover:bg-brand-600">
                <Plus className="h-5 w-5" strokeWidth={2.5} />
              </button>
            )}
          </div>
        </div>
        {picking && picker}
      </article>
    );

  return (
    <article
      {...shared}
      title="אפשר לגרור אל יום במסלול"
      className={`animate-rise flex w-[172px] shrink-0 cursor-grab flex-col overflow-hidden rounded-2xl bg-white shadow-card transition duration-200 active:cursor-grabbing ${
        active ? '-translate-y-1 ring-2 ring-ink-700' : 'ring-1 ring-sand-200'
      }`}
    >
      <div className="relative">
        <button onClick={showOnMap} className="block w-full" title="הצג על המפה" aria-label={`הצג את ${place.name} על המפה`}>
          <PlaceImage place={place} className="h-[72px] w-full short:h-12" />
        </button>
        <div className="pointer-events-none absolute top-1.5 right-1.5 origin-top-right scale-90">{tag}</div>
        <button
          onClick={() => dispatch({ type: 'dismiss', placeIds: [place.id] })}
          title="לא מתאים לי"
          aria-label="דחה הצעה"
          className="absolute top-1.5 left-1.5 z-[1] grid h-6 w-6 place-items-center rounded-full bg-black/35 text-white backdrop-blur transition hover:bg-black/60"
        >
          <X className="h-3 w-3" strokeWidth={2.5} />
        </button>
        {duration && (
          <span className="pointer-events-none absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-black/50 px-1.5 py-0.5 text-[12px] leading-none font-medium text-white backdrop-blur">
            <Clock className="h-3 w-3" /> {duration}
          </span>
        )}
        <FoodSeals place={place} size="h-7 w-7" className="absolute right-2 -bottom-3" />
      </div>

      <div className="flex flex-1 flex-col p-2.5 pt-3">
        <h3 className="truncate text-[13px] leading-snug font-bold" title={place.name}>
          {place.name}
        </h3>
        {where}
        <WhyLine place={place} clamp="line-clamp-2 short:line-clamp-1" />
        <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
          <FoodMarks place={place} />
        </div>
        <div className="flex-1" />
        {picking ? (
          picker
        ) : (
          <button onClick={() => setPicking(true)} className="mt-2 flex items-center justify-center gap-1 rounded-xl bg-brand-500 py-1.5 text-[13px] font-semibold text-white transition hover:bg-brand-600">
            <Plus className="h-4 w-4" strokeWidth={2.5} />
            הוסף לטיול
          </button>
        )}
      </div>
    </article>
  );
}
