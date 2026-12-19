import { Car, Plane, PlaneLanding, PlaneTakeoff } from 'lucide-react';
import { ltr } from '../../shared/lodging';
import type { TripEnd } from '../../shared/ends';

/** 'both': the trip starts and ends in one place. */
interface Sign {
  kind: TripEnd['kind'] | 'both';
  road: boolean;
}
const iconOf = (end: Sign) => (end.road ? Car : end.kind === 'both' ? Plane : end.kind === 'arrival' ? PlaneLanding : PlaneTakeoff);

/**
 * The sign of the trip's start and end: a dark circle with a plane, or a car when the trip goes by road.
 * The days have colours and numbers; the two ends are the only dark circles, so they are told apart at a glance.
 */
export function EndBadge({ end, className = 'h-8 w-8' }: { end: Sign; className?: string }) {
  const Icon = iconOf(end);
  return (
    <span className={`grid shrink-0 place-items-center rounded-full bg-ink-900 text-white ${className}`}>
      <Icon className="h-[56%] w-[56%]" strokeWidth={2.2} />
    </span>
  );
}

/** One thin line before the first day and after the last one, its circle in the column of the days' numbers. */
export function EndRow({ end, onClick }: { end: TripEnd; onClick?: () => void }) {
  return (
    <button onClick={onClick} disabled={!onClick} title={onClick ? 'לחיצה מראה במפה' : undefined} className="flex w-full items-center gap-3 rounded-xl px-3 py-1 text-start transition enabled:hover:bg-sand-50">
      <span className="grid w-8 shrink-0 place-items-center">
        <EndBadge end={end} className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1 truncate text-[13px] text-ink-500">
        {end.label} · <b className="font-semibold text-ink-900">{end.name}</b>
      </span>
      {end.time && <span className="shrink-0 text-[12px] text-ink-500 tabular-nums">{ltr(end.time)}</span>}
    </button>
  );
}
