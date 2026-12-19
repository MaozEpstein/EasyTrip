import { Check, Flame, X } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_OBSERVANCE } from '../../shared/shabbat';
import type { Observance } from '../../shared/types';
import { useApp } from '../store';

/** Trip settings: choices that shape the whole plan. Shabbat and holidays first; food rules come next to them. */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const o = useApp((s) => s.trip.observance);
  const dispatch = useApp((s) => s.dispatch);
  const saved = useApp((s) => s.observanceDefault);
  const save = useApp((s) => s.saveObservanceDefault);
  const [justSaved, setJustSaved] = useState(false);
  const set = (patch: Partial<Observance>) => dispatch({ type: 'set_observance', patch });
  const same = (Object.keys(o) as (keyof Observance)[]).every((k) => o[k] === saved[k]);
  const hasDate = useApp((s) => Boolean(s.trip.startDate));
  const off = !o.shabbat && !o.holidays;
  return (
    <div role="dialog" aria-label="הגדרות הטיול" className="animate-rise absolute end-0 top-full z-50 mt-2 w-[360px] max-w-[88vw] rounded-3xl bg-white p-4 text-start shadow-float ring-1 ring-sand-200">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[15px] font-bold">הגדרות הטיול</span>
        <button onClick={onClose} aria-label="סגור" className="grid h-7 w-7 place-items-center rounded-full text-ink-400 hover:bg-sand-100 hover:text-ink-900">
          <X className="h-4 w-4" />
        </button>
      </div>

      <section>
        <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-ink-900">
          <Flame className="h-3.5 w-3.5 text-amber-500" /> שבת וחגים
        </h3>
        <p className="mt-0.5 text-[12px] leading-snug text-ink-500">בלי נסיעות מכניסת השבת עד צאתה, וכל מה שסביב זה מתוכנן בהתאם. אלה הערות וסימונים: ההחלטה נשארת שלכם.</p>
        <div className="mt-2.5 flex flex-col gap-2">
          <Toggle checked={o.shabbat} onChange={(shabbat) => set({ shabbat })} label="שומרים שבת" />
          <Toggle checked={o.holidays} onChange={(holidays) => set({ holidays })} label="גם חגים (אותם כללים)" />
        </div>
        <div className={`mt-3 flex flex-col gap-2.5 transition ${off ? 'pointer-events-none opacity-40' : ''}`}>
          <NumberRow label="להיות בלינה לפני כניסת השבת" unit="שעות" value={o.arriveHoursBefore} step={0.5} min={0} max={8} onChange={(arriveHoursBefore) => set({ arriveHoursBefore })} />
          <NumberRow label="יציאת שבת, אחרי השקיעה" unit="דקות" value={o.outMinutes} step={5} min={0} max={120} onChange={(outMinutes) => set({ outMinutes })} />
          <NumberRow label="הליכה בשבת, עד מהלינה" unit="ק״מ" value={o.walkKm} step={0.5} min={0.5} max={15} onChange={(walkKm) => set({ walkKm })} />
        </div>
        {/* For a trip without a date, or a place the calendar does not cover: the traveller says it. */}
        <div className={`mt-3 flex flex-col gap-2.5 border-t border-sand-100 pt-3 transition ${off ? 'pointer-events-none opacity-40' : ''}`}>
          {!hasDate && (
            <label className="flex items-center justify-between gap-3 text-[13px] text-ink-700">
              <span>היום הראשון של הטיול, בשבוע</span>
              <select
                value={o.startWeekday ?? ''}
                onChange={(e) => set({ startWeekday: e.target.value === '' ? null : Number(e.target.value) })}
                aria-label="היום בשבוע של היום הראשון"
                className="h-8 w-[110px] cursor-pointer rounded-xl bg-sand-100 px-2 text-[13px] font-semibold text-ink-900 outline-none focus:ring-2 focus:ring-brand-300"
              >
                <option value="">לא ידוע</option>
                {WEEKDAYS.map((w, i) => (
                  <option key={w} value={i}>
                    {w}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex items-center justify-between gap-3 text-[13px] text-ink-700">
            <span>זמנים ידניים</span>
            <span className="flex items-center gap-1.5">
              <TimeBox label="כניסה" value={o.manualCandle} onChange={(manualCandle) => set({ manualCandle })} />
              <TimeBox label="יציאה" value={o.manualEnds} onChange={(manualEnds) => set({ manualEnds })} />
            </span>
          </div>
        </div>
        <p className="mt-2 text-[12px] leading-snug text-ink-400">
          {hasDate ? 'הזמנים הידניים משמשים רק כשהלוח לא מצליח להביא זמנים למקום (למשל קרוב לקוטב). ' : 'בלי תאריך אין זמנים אוטומטיים: כדאי להזין שעות, או לתת תאריך. '}
          הזמנים נלקחים לפי המקום והתאריך של הטיול (Hebcal), ולכן נדרש תאריך התחלה. בכניסה מחשבים 18 דקות לפני השקיעה.
        </p>
      </section>

      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-sand-200 pt-3">
        <button
          onClick={() => {
            save();
            setJustSaved(true);
            window.setTimeout(() => setJustSaved(false), 2200);
          }}
          disabled={same && !justSaved}
          className="flex items-center gap-1.5 rounded-full bg-brand-500 px-3.5 py-1.5 text-[13px] font-semibold text-white transition hover:bg-brand-600 disabled:bg-sand-200 disabled:text-ink-400"
        >
          {justSaved ? (
            <>
              <Check className="h-3.5 w-3.5" /> נשמר
            </>
          ) : (
            'שמור כברירת מחדל לטיולים חדשים'
          )}
        </button>
        <button onClick={() => set(DEFAULT_OBSERVANCE)} className="text-[12px] font-medium text-ink-500 hover:text-ink-900 hover:underline">
          איפוס
        </button>
      </div>
    </div>
  );
}

const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

function TimeBox({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <label className="flex flex-col items-center gap-0.5">
      <span className="text-[12px] font-medium text-ink-400">{label}</span>
      <input
        type="time"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        aria-label={label}
        className="h-8 w-[88px] rounded-xl bg-sand-100 px-1.5 text-center text-[13px] font-semibold text-ink-900 outline-none focus:ring-2 focus:ring-brand-300"
      />
    </label>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-[13px] font-medium text-ink-700">
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-10 shrink-0 rounded-full transition ${checked ? 'bg-brand-500' : 'bg-sand-300'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'start-[18px]' : 'start-0.5'}`} />
      </button>
    </label>
  );
}

function NumberRow({ label, unit, value, step, min, max, onChange }: { label: string; unit: string; value: number; step: number; min: number; max: number; onChange: (v: number) => void }) {
  const bump = (d: number) => onChange(Math.max(min, Math.min(max, Math.round((value + d) / step) * step)));
  return (
    <div className="flex items-center justify-between gap-3 text-[13px] text-ink-700">
      <span>{label}</span>
      <span className="flex shrink-0 items-center gap-1">
        <button type="button" onClick={() => bump(-step)} aria-label="פחות" className="grid h-7 w-7 place-items-center rounded-full bg-sand-100 font-bold hover:bg-sand-200">
          −
        </button>
        <span className="w-[62px] text-center font-semibold tabular-nums">
          {value} <span className="text-[12px] font-medium text-ink-400">{unit}</span>
        </span>
        <button type="button" onClick={() => bump(step)} aria-label="יותר" className="grid h-7 w-7 place-items-center rounded-full bg-sand-100 font-bold hover:bg-sand-200">
          +
        </button>
      </span>
    </div>
  );
}
