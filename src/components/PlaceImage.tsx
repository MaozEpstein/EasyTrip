import { useState } from 'react';
import type { Place } from '../../shared/types';
import { CATEGORY } from '../lib/meta';

/** Real photo when the enrichment layer found one; a calm category tile otherwise. */
export function PlaceImage({ place, className = '' }: { place: Place; className?: string }) {
  const [failed, setFailed] = useState(false);
  const meta = CATEGORY[place.category];
  const Icon = meta.icon;

  if (place.imageUrl && !failed) {
    return (
      <img
        src={place.imageUrl}
        alt={place.name}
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
      style={{ background: `radial-gradient(120% 90% at 100% 0%, rgb(255 255 255 / 0.28), transparent 60%), linear-gradient(160deg, color-mix(in srgb, ${meta.color} 72%, white), ${meta.color})` }}
      aria-hidden
    >
      {/* The same sign twice: one large and faded as a pattern, one to read. */}
      <Icon className="absolute -bottom-[12%] -left-[6%] h-[95%] w-auto text-white opacity-15" strokeWidth={1.2} />
      <Icon className="h-[38%] max-h-9 min-h-4 w-auto text-white" strokeWidth={1.8} />
    </div>
  );
}

export function CategoryTag({ place, solid = false }: { place: Place; solid?: boolean }) {
  const meta = CATEGORY[place.category];
  const Icon = meta.icon;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold"
      style={solid ? { background: '#fff', color: meta.color } : { background: meta.tint, color: meta.color }}
    >
      <Icon className="h-3 w-3" strokeWidth={2.2} />
      {meta.label}
    </span>
  );
}
