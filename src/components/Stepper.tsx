import { AlertTriangle, Check } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { STAGES, stageProgress, type Progress } from '../../shared/plan';
import { usePhone } from '../lib/phone';
import { useApp } from '../store';

const HINT: Record<Progress, string> = {
  empty: 'עוד לא התחלנו',
  partial: 'בתהליך',
  done: 'סגור',
  review: 'דורש בדיקה',
  later: 'ייבנה בהמשך',
};

/** The building blocks of the plan. Any of them can be opened at any time. */
export function Stepper() {
  const trip = useApp((s) => s.trip);
  const goToStage = useApp((s) => s.goToStage);
  const progress = stageProgress(trip);
  const phone = usePhone();
  // On a narrow bar the steps scroll; the open one is always brought into view.
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [trip.stage]);

  return (
    <nav aria-label="שלבי התכנון" className="scroll-soft flex min-w-0 flex-auto items-center gap-1 overflow-x-auto [justify-content:safe_center] @max-[1100px]:gap-0">
      {STAGES.map((stage, i) => {
        const state = progress[stage.id];
        const active = trip.stage === stage.id;
        return (
          <div key={stage.id} className="flex shrink-0 items-center gap-0.5">
            {i > 0 && <span className="h-px w-3 bg-sand-300 @max-[1180px]:hidden" />}
            <button
              ref={active ? activeRef : undefined}
              onClick={() => {
                goToStage(stage.id);
                if (phone) useApp.getState().setPhoneTab('stage');
              }}
              aria-current={active ? 'step' : undefined}
              title={`${stage.label} · ${HINT[state]}`}
              className={`flex items-center gap-1.5 rounded-full py-1 ps-1 pe-3 text-[13px] font-semibold transition @max-[1100px]:gap-1 @max-[1100px]:pe-2 ${
                active ? 'bg-ink-900 text-white shadow-sm' : 'text-ink-500 hover:bg-white hover:text-ink-900'
              }`}
            >
              <span
                className={`grid h-[22px] w-[22px] place-items-center rounded-full text-[12px] font-bold ${
                  state === 'done'
                    ? 'bg-brand-500 text-white'
                    : state === 'review'
                      ? 'bg-coral-500 text-white'
                      : state === 'partial'
                        ? 'bg-brand-100 text-brand-700 ring-1 ring-brand-400'
                        : active
                          ? 'bg-white/20 text-white'
                          : 'bg-sand-200 text-ink-500'
                }`}
              >
                {state === 'done' ? (
                  <Check className="h-3 w-3" strokeWidth={3} />
                ) : state === 'review' ? (
                  <AlertTriangle className="h-3 w-3" strokeWidth={2.5} />
                ) : (
                  i + 1
                )}
              </span>
              {stage.label}
            </button>
          </div>
        );
      })}
    </nav>
  );
}
