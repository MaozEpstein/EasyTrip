import { ChatPanel } from './components/ChatPanel';
import { Itinerary } from './components/Itinerary';
import { MapView } from './components/LazyMap';
import { Splitter } from './components/Splitter';
import { StagePanel } from './components/StagePanel';
import { TopBar } from './components/TopBar';
import { Welcome } from './components/Welcome';
import { TodayView } from './components/TodayView';
import { useDetails } from './lib/details';
import { usePhotoMove } from './lib/photos';
import { useRest } from './lib/rest';
import { useRoads } from './lib/roads';
import { useWeather } from './lib/weather';
import { WeatherDialog } from './components/Weather';
import { SearchDialog } from './components/Search';
import { BudgetDialog } from './components/Budget';
import { CompareDialog } from './components/Compare';
import { WeekBoardDialog } from './components/WeekBoard';
import { ImportDialog } from './components/Import';
import { useEffect, useRef } from 'react';
import { usePhone, useViewport } from './lib/phone';
import { PhoneShell } from './components/PhoneShell';
import { useApp } from './store';

export default function App() {
  const trip = useApp((s) => s.trip);
  useViewport();
  const phone = usePhone();
  useRoads(trip);
  useRest(trip);
  useWeather(trip);
  useDetails(trip);
  usePhotoMove(trip);
  const home = useApp((s) => s.home);
  const onTrip = useApp((s) => s.tripMode !== null);
  // Ctrl+Z / Ctrl+Shift+Z (Cmd on a Mac), except while typing: there the browser undoes the text.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== 'z' && k !== 'y') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName))) return;
      e.preventDefault();
      const { undoEdit, redoEdit } = useApp.getState();
      if (k === 'y' || e.shiftKey) redoEdit();
      else undoEdit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const fresh = useApp((s) => !s.started && !s.chat.length && !s.trip.destination && !s.trip.daysCount && !Object.keys(s.trip.places).length);
  // Each stage gets the room it needs. Filling in details and reading the summary are done in the panel, with the
  // map beside it; placing things on days is done on the map, with the days beside it.
  const beside = trip.stage === 'flight' || trip.stage === 'frame' || trip.stage === 'summary';

  const sizes = useApp((s) => s.sizes);
  const setSize = useApp((s) => s.setSize);
  const mainRef = useRef<HTMLElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  // The map sits on the left beside the panel, and on top above it; the day list is the leftmost column.
  const dragMap = (x: number, y: number) => {
    const r = mainRef.current?.getBoundingClientRect();
    if (!r) return;
    if (beside) setSize('mapSide', +clamp((x - r.left) / r.width, 0.2, 0.75).toFixed(3));
    else setSize('mapStack', +clamp((y - r.top) / r.height, 0.2, 0.85).toFixed(3));
  };
  const dragDays = (x: number) => {
    const r = rowRef.current?.getBoundingClientRect();
    if (r) setSize('days', Math.round(clamp(x - r.left - 16, 260, Math.min(640, r.width * 0.5))));
  };
  const share = beside ? sizes.mapSide : sizes.mapStack;

  if (fresh || home) return <Welcome />;
  if (onTrip) return <><TodayView /><WeatherDialog /><SearchDialog /><BudgetDialog /><CompareDialog /><WeekBoardDialog /><ImportDialog /></>;
  if (phone) return <><PhoneShell beside={beside} /><WeatherDialog /><SearchDialog /><BudgetDialog /><CompareDialog /><WeekBoardDialog /><ImportDialog /></>;
  return (
    <div className="flex h-full">
      <WeatherDialog />
      <SearchDialog />
      <BudgetDialog />
      <CompareDialog /><WeekBoardDialog /><ImportDialog />
      {/* RTL: the first child sits on the right — the chat. */}
      <ChatPanel />
      {/* A container, so the top bar can tighten when the chat is wide or the window narrow. */}
      <div className="@container flex min-w-0 flex-1 flex-col">
        <TopBar />
        <div ref={rowRef} className="flex min-h-0 flex-1 gap-4 px-4 pb-4">
          {/* One map for all stages: only the direction changes, so it is never loaded again. */}
          <main ref={mainRef} className={`flex min-w-0 flex-1 gap-3 ${beside ? 'flex-row-reverse' : 'flex-col'}`}>
            <div
              className={share !== null ? 'min-h-0 min-w-0 shrink-0' : beside ? 'min-w-0 flex-[2]' : 'min-h-[40%] flex-1'}
              style={share !== null ? { flexBasis: `calc(${share * 100}% - 6px)` } : undefined}
            >
              <MapView />
            </div>
            <Splitter
              axis={beside ? 'x' : 'y'}
              label="גודל המפה"
              className={beside ? '-mx-[11px]' : '-my-[11px]'}
              onDrag={dragMap}
              onReset={() => setSize(beside ? 'mapSide' : 'mapStack', null)}
            />
            {/* The panel gives way before the map does: on a short screen it scrolls inside its share. */}
            <div key={trip.stage} className={`animate-stage scroll-soft -mx-1 overflow-y-auto px-1 ${beside ? 'min-w-0 flex-[3]' : share !== null ? 'min-h-0 flex-1' : 'min-h-0 shrink'}`}>
              <StagePanel />
            </div>
          </main>
          {!beside && <Splitter axis="x" label="רוחב רשימת הימים" className="-mx-[13px]" onDrag={dragDays} onReset={() => setSize('days', null)} />}
          {!beside && <Itinerary />}
        </div>
      </div>
    </div>
  );
}
