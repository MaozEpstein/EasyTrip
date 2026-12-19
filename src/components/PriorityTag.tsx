import { CircleDashed, Flag } from 'lucide-react';
import type { Place } from '../../shared/types';
import { PRIORITY } from '../lib/meta';

/** "Must" in full green, "if we manage" in a dashed blue: told apart by colour, by shape and by sign, everywhere the same. */
export function PriorityTag({ priority, title, className = '' }: { priority: Place['priority'] | null; title?: string; className?: string }) {
  if (!priority) return null;
  const { label, color, tint, line } = PRIORITY[priority];
  const must = priority === 'must';
  const Icon = must ? Flag : CircleDashed;
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[12px] leading-none font-semibold whitespace-nowrap ${className}`}
      style={must ? { background: color, color: '#fff', border: `1px solid ${color}` } : { background: tint, color, border: `1px dashed ${line}` }}
    >
      <Icon className="h-[0.85em] w-[0.85em] shrink-0" strokeWidth={2.4} /> {label}
    </span>
  );
}
