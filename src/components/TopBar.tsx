import { FileInput, CalendarDays, Flame, FolderOpen, House, Library, Menu, Download, Monitor, RotateCcw, Route, Save, Smartphone, CloudDownload, Settings as Gear, MapPinned, Share2, Undo2, Redo2, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatTravelers, formatWhen } from '../lib/meta';
import { useInstall } from '../lib/install';
import { usePhone } from '../lib/phone';
import { WeatherButton } from './Weather';
import { SearchButton } from './Search';
import { useApp } from '../store';
import { ExamplesWindow, type Tab } from './Examples';
import { SettingsPanel } from './Settings';
import { ShareDialog } from './ShareDialog';
import { OfflineDialog } from './OfflineDialog';
import { stepName } from '../store';
import { todayOf } from '../lib/today';
import { Stepper } from './Stepper';
import { VersionChip } from './Versions';
import { useImportUi } from './Import';

/** One line: which trip this is, where in the plan we are, and one menu for everything else. */
export function TopBar() {
  const phone = usePhone();
  if (phone)
    return (
      <header className="@container px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1">
        <div className="flex items-center gap-1">
          <HomeButton />
          <div className="min-w-0 flex-1">
            <TripName compact />
            <VersionChip className="ms-1.5 -mt-0.5 w-fit max-w-full" />
          </div>
          <UndoRedo />
          <MainMenu />
        </div>
        <div className="mt-1 flex items-center gap-1">
          <Stepper />
          {/* The top row is the name's: the magnifier stands at the end of the steps. */}
          <SearchButton className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-ink-700 ring-1 ring-sand-200" />
        </div>
      </header>
    );
  return (
    <header className="flex items-center gap-4 px-5 py-3 @max-[1100px]:gap-2 @max-[1100px]:px-4">
      <HomeButton />
      <div className="flex min-w-0 shrink-[99] flex-col items-start">
        <TripName />
        <VersionChip className="ms-1 -mt-0.5" />
      </div>
      <Stepper />
      <UndoRedo />
      <MainMenu />
    </header>
  );
}

/** Step back (and forward) through changes to the trip: ones made by hand, and a whole assistant turn as one. */
function UndoRedo() {
  const [menu, setMenu] = useState(false);
  const past = useApp((s) => s.past);
  const undoMany = useApp((s) => s.undoMany);
  const undo = useApp((s) => s.undoEdit);
  const redo = useApp((s) => s.redoEdit);
  const canUndo = useApp((s) => s.past.length > 0 && !s.busy);
  const canRedo = useApp((s) => s.future.length > 0 && !s.busy);
  const cls = 'grid h-10 w-10 shrink-0 place-items-center rounded-xl text-ink-700 ring-1 ring-sand-200 transition enabled:hover:bg-white enabled:hover:text-ink-900 enabled:hover:ring-ink-300 disabled:opacity-35';
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button onClick={undo} disabled={!canUndo} aria-label="ביטול השינוי האחרון" title="ביטול השינוי האחרון (Ctrl+Z)" className={cls}>
        <Undo2 className="h-[18px] w-[18px]" />
      </button>
      {canUndo && past.length > 1 && (
        <div className="relative">
          <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="היסטוריית שינויים" title="לחזור כמה שינויים אחורה בבת אחת" className="grid h-10 min-w-8 place-items-center rounded-xl px-1.5 text-[12px] font-bold text-ink-600 ring-1 ring-sand-200 transition hover:bg-white hover:text-ink-900">
            {Math.min(past.length, 40)}
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
              <div role="menu" className="absolute end-0 top-12 z-50 max-h-[60vh] w-64 overflow-y-auto rounded-2xl bg-white p-1.5 shadow-float ring-1 ring-sand-200">
                <div className="px-3 pt-1.5 pb-1 text-[12px] font-semibold text-ink-500">לחזור אחורה עד לפני:</div>
                {[...past].reverse().slice(0, 15).map((state, i) => (
                  <button
                    key={past.length - i}
                    role="menuitem"
                    onClick={() => {
                      undoMany(i + 1);
                      setMenu(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-[13px] text-ink-800 hover:bg-sand-100"
                  >
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-sand-200 px-1 text-[11px] font-bold">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{stepName(state)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {canRedo && (
        <button onClick={redo} aria-label="החזרת השינוי" title="החזרת השינוי (Ctrl+Shift+Z)" className={cls}>
          <Redo2 className="h-[18px] w-[18px]" />
        </button>
      )}
    </div>
  );
}

/** Back to the welcome page. The trip is not touched: the page offers a way back into it. */
function HomeButton() {
  const goHome = useApp((s) => s.goHome);
  return (
    <button
      onClick={goHome}
      aria-label="עמוד הפתיחה"
      title="חזרה לעמוד הפתיחה. הטיול נשאר כמו שהוא, ואפשר לחזור אליו משם"
      className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-ink-700 ring-1 ring-sand-200 transition hover:bg-white hover:text-ink-900 hover:ring-ink-300"
    >
      <House className="h-[18px] w-[18px]" />
    </button>
  );
}

/** The trip, when it is and who goes. All of it is edited in one place: the frame stage. */
export function TripName({ compact = false }: { compact?: boolean }) {
  const trip = useApp((s) => s.trip);
  const goToStage = useApp((s) => s.goToStage);
  const when = formatWhen(trip);
  const { adults, children } = trip.travelers;
  return (
    <button
      onClick={() => goToStage('frame')}
      title={`${[trip.title, trip.destination].filter(Boolean).join(' · ') || 'טיול חדש'} · ${formatTravelers(trip.travelers)}${when ? ` · ${when}` : ''}. לחצו כדי לשנות במסגרת הטיול`}
      // The name takes the room it needs, and is the first to give room back when the bar gets tight.
      className={`flex items-center rounded-2xl py-1 text-start transition hover:bg-white ${
        compact ? 'max-w-full min-w-0 gap-2 px-1.5' : '-ms-1 max-w-[460px] min-w-[200px] shrink-[99] gap-3 ps-1 pe-3 @max-[1100px]:gap-2 @max-[1100px]:pe-1.5'
      }`}
    >
      {/* On a phone the mark gives its place to the name, which may take a second line. */}
      {!compact && (
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink-900 text-white @max-[1300px]:hidden">
          <Route className="h-5 w-5" strokeWidth={2.2} />
        </span>
      )}
      <span className="min-w-0">
        <span className={`line-clamp-2 leading-tight font-extrabold ${compact ? 'text-[14.5px]' : 'text-[15px]'}`}>{trip.title || trip.destination || 'טיול חדש'}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[13px] leading-tight whitespace-nowrap text-ink-500">
          <CalendarDays className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{when ?? 'מתי נוסעים?'}</span>
          <Users className="ms-1 h-3.5 w-3.5 shrink-0" />
          {adults + children}
        </span>
      </span>
    </button>
  );
}

export function MainMenu() {
  const [open, setOpen] = useState<'menu' | 'settings' | null>(null);
  const [library, setLibrary] = useState<Tab | null>(null);
  const [sharing, setSharing] = useState(false);
  const [offline, setOffline] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const busy = useApp((s) => s.busy);
  const saved = useApp((s) => s.saved);
  const rest = useApp((s) => s.trip.observance.shabbat || s.trip.observance.holidays);
  const hasTrip = useApp((s) => s.trip.daysCount > 0 || Object.keys(s.trip.places).length > 0);
  const hasContent = useApp(
    (s) => s.started || s.chat.length > 0 || Object.keys(s.trip.places).length > 0 || Boolean(s.trip.destination) || s.trip.daysCount > 0,
  );
  const canUndo = useApp((s) => s.undo !== null);
  const { resetAll, undoReset, goHome } = useApp.getState();
  const startTrip = () => {
    const { trip, enterTripMode } = useApp.getState();
    enterTripMode(todayOf(trip) ?? 1);
  };
  const install = useInstall();
  const viewMode = useApp((s) => s.viewMode);
  const setViewMode = useApp((s) => s.setViewMode);
  const phone = usePhone();

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(null);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const openLibrary = (tab: Tab) => {
    setOpen(null);
    setLibrary(tab);
  };
  const pill = 'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition disabled:opacity-40 @max-[1100px]:px-2.5';

  return (
    <div ref={box} className="relative flex shrink-0 items-center gap-1">
      {canUndo && !hasTrip && (
        <button onClick={undoReset} title="להחזיר את הטיול והשיחה שנמחקו" className={`${pill} bg-white text-brand-700 shadow-sm ring-1 ring-sand-200 hover:ring-brand-400`}>
          <Undo2 className="h-3.5 w-3.5" /> <span className="@max-[1100px]:hidden">שחזר את הטיול הקודם</span>
        </button>
      )}
      {hasTrip && !phone && <SearchButton className={`${pill} text-ink-700 hover:bg-white hover:text-ink-900`} />}
      {hasTrip && <WeatherButton className={`${pill} text-ink-700 hover:bg-white hover:text-ink-900`} />}
      {hasTrip && (
        <button
          onClick={() => openLibrary('mine')}
          title={saved ? `נשמר בשם: ${saved.title}` : 'שמירת הטיול הזה בהטיולים שלי'}
          aria-label="שמור"
          className={`${pill} text-ink-700 hover:bg-white hover:text-ink-900`}
        >
          <Save className="h-4 w-4" /> <span className="@max-[1100px]:hidden">שמור</span>
        </button>
      )}
      <button
        onClick={() => setOpen(open ? null : 'menu')}
        aria-expanded={open !== null}
        aria-label="תפריט"
        className={`${pill} ${open ? 'bg-white text-ink-900' : 'text-ink-700 hover:bg-white hover:text-ink-900'}`}
      >
        <Menu className="h-4 w-4" /> <span className="@max-[1100px]:hidden">תפריט</span>
      </button>

      {open === 'menu' && (
        <div role="menu" className="animate-rise absolute end-0 top-full z-50 mt-2 w-[236px] rounded-2xl bg-white p-1.5 shadow-float ring-1 ring-sand-200">
          {hasTrip && (
            <Row
              icon={House}
              onClick={() => {
                setOpen(null);
                goHome();
              }}
            >
              עמוד הפתיחה
            </Row>
          )}
          {hasTrip && (
            <Row
              icon={MapPinned}
              onClick={() => {
                setOpen(null);
                startTrip();
              }}
            >
              אני בטיול
            </Row>
          )}
          <Row icon={FolderOpen} onClick={() => openLibrary('mine')}>
            הטיולים שלי
          </Row>
          <Row
            icon={Share2}
            onClick={() => {
              setOpen(null);
              setSharing(true);
            }}
          >
            שיתוף וגיבוי
          </Row>
          {hasTrip && (
            <Row
              icon={CloudDownload}
              onClick={() => {
                setOpen(null);
                setOffline(true);
              }}
            >
              הורדה לשימוש בלי קליטה
            </Row>
          )}
          <Row icon={Library} onClick={() => openLibrary('examples')} disabled={busy}>
            טיולים לדוגמה
          </Row>
          <Row icon={Gear} onClick={() => setOpen('settings')}>
            הגדרות שבת וחגים {rest && <Flame className="h-3.5 w-3.5 text-amber-500" aria-label="פעיל" />}
          </Row>
          {install.kind === 'prompt' && (
            <Row
              icon={Download}
              onClick={() => {
                setOpen(null);
                install.install();
              }}
            >
              התקנה כאפליקציה
            </Row>
          )}
          {install.kind === 'ios' && (
            <p className="mx-1 my-1 rounded-xl bg-sand-100 px-3 py-2.5 text-[13px] leading-snug text-ink-700">
              להתקנה כאפליקציה: בספארי לחצו על <b>שיתוף</b> ואז על <b>הוספה למסך הבית</b>.
            </p>
          )}
          {(phone || viewMode === 'desktop') && (
            <Row
              icon={phone ? Monitor : Smartphone}
              onClick={() => {
                setOpen(null);
                setViewMode(phone ? 'desktop' : 'auto');
              }}
            >
              {phone ? 'תצוגת מחשב' : 'חזרה לתצוגת טלפון'}
            </Row>
          )}
          {hasContent && (
            <>
              <div className="mx-2 my-1 h-px bg-sand-200" />
              <Row
                icon={RotateCcw}
                disabled={busy}
                onClick={() => {
                  setOpen(null);
                  resetAll();
                }}
              >
                טיול חדש
              </Row>
            </>
          )}
        </div>
      )}
      {open === 'settings' && <SettingsPanel onClose={() => setOpen(null)} />}
      {library && <ExamplesWindow initial={library} onClose={() => setLibrary(null)} />}
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
      {offline && <OfflineDialog onClose={() => setOffline(false)} />}
    </div>
  );
}

function Row({ icon: Icon, onClick, disabled, children }: { icon: typeof Gear; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-[14px] font-medium text-ink-900 transition hover:bg-sand-100 disabled:opacity-40"
    >
      <Icon className="h-4 w-4 text-ink-400" /> {children}
    </button>
  );
}
