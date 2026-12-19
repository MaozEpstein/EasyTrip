import { CalendarDays, LayoutList, Map as MapIcon, MessageCircle } from 'lucide-react';
import { useEffect } from 'react';
import { STAGES } from '../../shared/plan';
import { useApp } from '../store';
import { ChatPanel } from './ChatPanel';
import { Itinerary } from './Itinerary';
import { MapView } from './MapView';
import { StagePanel } from './StagePanel';
import { TopBar } from './TopBar';

type Tab = 'chat' | 'stage' | 'map' | 'days';

/**
 * The phone's screen: one part at a time, a bar at the bottom to move between them. All parts stay mounted (the map
 * is loaded once; the chat keeps what was typed), the ones not shown are only hidden.
 */
export function PhoneShell({ beside }: { beside: boolean }) {
  const stage = useApp((s) => s.trip.stage);
  const hasTrip = useApp((s) => Object.keys(s.trip.places).length > 0);
  const busy = useApp((s) => s.busy);
  const selectedId = useApp((s) => s.selectedId);
  const stored = useApp((s) => s.phoneTab);
  const setTab = useApp((s) => s.setPhoneTab);
  // The day list exists only where the panel is not already showing the days (the summary).
  const tab: Tab = stored === 'days' && beside ? 'stage' : stored;

  // Someone who opens a trip they already have came to read it, not to talk.
  useEffect(() => {
    if (hasTrip && useApp.getState().phoneTab === 'chat') setTab('stage');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Tapping a place in a list shows it on the map.
  useEffect(() => {
    if (selectedId && (tab === 'stage' || tab === 'days')) setTab('map');
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The preference forms are opened in the chat: take the person there.
  const formOpen = useApp((s) => Boolean(s.lodgingForm || s.attractionsForm));
  useEffect(() => {
    if (formOpen) setTab('chat');
  }, [formOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const stageLabel = STAGES.find((s) => s.id === stage)?.label ?? 'השלב';
  const tabs: { id: Tab; label: string; icon: typeof MapIcon }[] = [
    { id: 'chat', label: 'צ׳אט', icon: MessageCircle },
    { id: 'stage', label: stageLabel, icon: LayoutList },
    { id: 'map', label: 'מפה', icon: MapIcon },
    ...(beside ? [] : [{ id: 'days' as const, label: 'הימים', icon: CalendarDays }]),
  ];
  const pane = (id: Tab) => `absolute inset-0 ${tab === id ? '' : 'pointer-events-none invisible [&_*]:!invisible'}`;

  return (
    // A container, so the layouts that tighten on a narrow screen (the @max rules) tighten here too.
    <div className="@container flex h-dvh flex-col bg-sand-100">
      <TopBar />
      <div className="relative min-h-0 flex-1">
        <div className={pane('chat')} inert={tab !== 'chat'}>
          <ChatPanel />
        </div>
        <div key={stage} className={`${pane('stage')} scroll-soft overflow-y-auto px-3 pt-1 pb-3`} inert={tab !== 'stage'}>
          <StagePanel />
        </div>
        <div className={`${pane('map')} px-2 pb-2`} inert={tab !== 'map'}>
          <MapView />
        </div>
        {!beside && (
          <div className={`${pane('days')} p-2`} inert={tab !== 'days'}>
            <Itinerary />
          </div>
        )}
      </div>
      <nav aria-label="חלקי האפליקציה" className="flex border-t border-sand-200 bg-white pb-[env(safe-area-inset-bottom)]">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            aria-current={tab === id ? 'page' : undefined}
            className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold transition ${tab === id ? 'text-brand-700' : 'text-ink-500'}`}
          >
            <span className={`relative grid h-7 w-12 place-items-center rounded-full transition ${tab === id ? 'bg-brand-100' : ''}`}>
              <Icon className="h-[20px] w-[20px]" strokeWidth={tab === id ? 2.4 : 2} />
              {id === 'chat' && busy && tab !== 'chat' && <span className="absolute top-0 right-2 h-2.5 w-2.5 animate-pulse rounded-full bg-coral-500 ring-2 ring-white" />}
            </span>
            <span className="max-w-full truncate px-1">{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
