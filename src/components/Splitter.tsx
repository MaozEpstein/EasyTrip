import { useState } from 'react';

/**
 * A thin handle between two parts of the screen. Dragging it reports the pointer's position; the caller turns that
 * into a size. A double click gives back the default size.
 */
export function Splitter({ axis, label, className = '', onDrag, onReset }: {
  axis: 'x' | 'y';
  label: string;
  className?: string;
  onDrag: (x: number, y: number) => void;
  onReset: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const across = axis === 'x';
  return (
    <div
      role="separator"
      aria-orientation={across ? 'vertical' : 'horizontal'}
      aria-label={label}
      title={`${label}: גררו כדי להגדיל או להקטין · לחיצה כפולה מחזירה לגודל הרגיל`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
      }}
      onPointerMove={(e) => dragging && onDrag(e.clientX, e.clientY)}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      onDoubleClick={onReset}
      className={`group z-20 flex shrink-0 touch-none items-center justify-center ${across ? 'w-2.5 cursor-col-resize' : 'h-2.5 cursor-row-resize'} ${className}`}
    >
      <span
        className={`rounded-full transition ${across ? 'h-12 w-1 group-hover:h-20' : 'h-1 w-12 group-hover:w-20'} ${
          dragging ? 'bg-brand-500' : 'bg-sand-300 group-hover:bg-brand-400'
        }`}
      />
    </div>
  );
}
