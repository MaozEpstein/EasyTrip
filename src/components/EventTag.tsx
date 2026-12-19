import { Ticket } from 'lucide-react';
import type { Place } from '../../shared/types';

const KIND: Record<NonNullable<Place['event']>['kind'], string> = { concert: 'הופעה', sport: 'משחק', show: 'מופע', festival: 'פסטיבל', other: 'אירוע' };

/** "21:00 · הופעה": an event has its own hour, and the chip says it wherever the place is shown. */
export function EventTag({ event, className = '' }: { event: Place['event']; className?: string }) {
  if (!event) return null;
  const short = (d: string) => d.split('-').reverse().slice(0, 2).join('.');
  const date = event.date ? (event.endDate ? `${short(event.date)}–${short(event.endDate)}` : short(event.date)) : null;
  return (
    <span
      title={`${KIND[event.kind]}${date ? ` ב-${date}` : ', התאריך השנה לא ידוע'}${event.start ? ` בשעה ${event.start}` : ''}. מקור: ${event.source}`}
      className={`inline-flex items-center gap-1 rounded-full bg-violet-50 px-1.5 py-0.5 text-[12px] leading-none font-semibold whitespace-nowrap text-violet-700 ring-1 ring-violet-200 ${className}`}
    >
      <Ticket className="h-[0.85em] w-[0.85em] shrink-0" strokeWidth={2.4} /> {KIND[event.kind]}
      {date ? ` ${date}` : ''}
      {event.start ? ` · ${event.start}` : ''}
    </span>
  );
}
