import { Check, FileDown, LoaderCircle, X } from 'lucide-react';
import { Suspense, lazy, useEffect, useState } from 'react';
import type { Comparison } from '../../shared/compare';
import { ROUGH_NOTE, VERSION_COLORS, chartsOf, saveComparison, useCompareUi } from '../lib/compare';
import { dayColor } from '../lib/meta';
import { usePhone } from '../lib/phone';

// A column is as wide as its text needs, never stretched across the window: two versions stay close together.
// The map library is heavy: it loads only when a comparison is opened.
const CompareMap = lazy(() => import('./CompareMap').then((m) => ({ default: m.CompareMap })));
const COL = 'minmax(130px,210px)';

/** Mounted once: the comparison of versions, in a window. The file is one button away. */
export function CompareDialog() {
  const open = useCompareUi((s) => s.open);
  return open ? <Window data={open.data} title={open.title} /> : null;
}

function Window({ data: c, title }: { data: Comparison; title: string }) {
  const close = useCompareUi((s) => s.close);
  const phone = usePhone();
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const [allStops, setAllStops] = useState(false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [close]);
  const n = c.labels.length;
  const color = (i: number) => VERSION_COLORS[i % VERSION_COLORS.length];
  const grid = { gridTemplateColumns: `130px repeat(${n}, ${COL})`, minWidth: 130 + n * 130, justifyContent: 'center' } as const;
  const dayGrid = { gridTemplateColumns: `44px repeat(${n}, ${COL})`, minWidth: 44 + n * 130, justifyContent: 'center' } as const;
  const charts = chartsOf(c, '150px');
  const kpi = (id: string) => c.metrics.find((m) => m.id === id)!.values;
  const stops = allStops ? c.stops : c.stops.slice(0, 14);
  const save = async () => {
    setSaving(true);
    setNote('');
    const r = await saveComparison(c, title);
    setSaving(false);
    setNote(r === 'failed' ? 'הקובץ לא נוצר. נסו שוב בעוד רגע.' : r === 'printed' ? 'נפתח חלון הדפסה: שם בוחרים "שמירה כ-PDF".' : 'הקובץ נשמר.');
  };
  // The version names at the head of a table: coloured like their cards.
  const heads = (first: string) => (
    <>
      <div className="sticky start-0 z-10 flex items-end bg-sand-50 px-2 pb-1.5 text-[12px] font-semibold text-ink-500">{first}</div>
      {c.labels.map((l, i) => (
        <div key={l + i} dir="auto" className="rounded-t-lg px-2.5 pt-2 pb-1.5 text-center text-[13px] leading-tight font-extrabold break-words" style={{ color: color(i), background: `${color(i)}12`, borderTop: `3px solid ${color(i)}` }}>
          {l}
        </div>
      ))}
    </>
  );

  return (
    <div className={`fixed inset-0 z-[80] flex bg-ink-900/45 backdrop-blur-[2px] ${phone ? 'items-end' : 'items-center justify-center p-4'}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div dir="rtl" role="dialog" aria-modal="true" aria-label="השוואה בין גרסאות" className={`animate-rise flex w-full flex-col overflow-hidden bg-sand-50 shadow-float ${phone ? 'max-h-[95dvh] rounded-t-[28px]' : 'max-h-[92vh] max-w-[1080px] rounded-[28px] ring-1 ring-sand-200'}`}>
        <div className="relative shrink-0 bg-gradient-to-bl from-[#e7f6f1] via-[#f4f1e6] to-[#fdf0dc] px-5 pt-4 pb-4 max-md:px-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 text-center">
              <div className="text-[12.5px] font-semibold text-ink-600">השוואה בין {n} גרסאות</div>
              <h2 dir="auto" className="text-[26px] leading-tight font-extrabold break-words text-ink-900 max-md:text-[22px]">{title}</h2>
            </div>
            <button onClick={() => void save()} disabled={saving} className="flex shrink-0 items-center gap-1.5 rounded-full bg-ink-900 px-4 py-2 text-[13px] font-bold text-white transition hover:bg-ink-700 disabled:opacity-60">
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />} <span className="max-sm:hidden">הורד </span>PDF
            </button>
            <button onClick={close} aria-label="סגור" title="סגור" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/70 text-ink-700 transition hover:bg-white">
              <X className="h-[18px] w-[18px]" />
            </button>
          </div>
          {note && <p className="mt-2 text-[12.5px] font-medium text-ink-700">{note}</p>}
        </div>

        <div className="scroll-soft min-h-0 flex-1 overflow-y-auto">
          <div className="bg-gradient-to-b from-[#fdf0dc]/70 to-transparent px-5 pt-1 pb-3 max-md:px-3">
          <div className="scrollbar-none -mx-1 flex justify-center gap-2.5 overflow-x-auto px-1 pb-1">
            {c.labels.map((l, i) => (
              <div key={l + i} className="max-w-[230px] min-w-[170px] flex-1 rounded-2xl bg-white p-3 text-center shadow-card ring-1 ring-sand-200" style={{ borderTop: `4px solid ${color(i)}` }}>
                <div dir="auto" className="text-[14px] leading-tight font-extrabold break-words" style={{ color: color(i) }}>{l}</div>
                <div className="mt-1.5 text-[12.5px] text-ink-600">
                  {kpi('days')[i]} ימים · {kpi('stops')[i]} תחנות
                </div>
                <div className="text-[12.5px] text-ink-600">נסיעה: {kpi('drive')[i]}</div>
                <div className="mt-1 text-[15px] font-extrabold text-ink-900">{kpi('cost')[i]}</div>
              </div>
            ))}
          </div>
          </div>
          <div className="mx-auto w-full max-w-[860px] space-y-6 px-5 pt-2 pb-6 max-md:px-3">
          {c.highlights.length > 0 && (
            <section className="rounded-2xl bg-[#f1faf7] px-4 py-3 ring-1 ring-[#cfe9e3]">
              <h3 className="mb-1 text-center text-[14px] font-extrabold text-[#0e7a6d]">במבט אחד</h3>
              <ul className="space-y-0.5 text-center text-[13.5px] leading-snug text-ink-800">
                {c.highlights.map((h) => (
                  <li key={h} dir="auto">
                    {h}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <H title="המסלולים על המפה" />
            <Suspense fallback={<div className="grid h-[300px] place-items-center rounded-2xl bg-sand-100 text-[13px] text-ink-400">טוען את המפה…</div>}>
              <CompareMap c={c} />
            </Suspense>
          </section>

          <section>
            <H title="במספרים" hint="מה שנמוך יותר מסומן ירוק, כשאפשר להשוות." />
            <div className="scroll-soft overflow-x-auto rounded-2xl bg-white p-2 shadow-card ring-1 ring-sand-200">
              <div className="grid gap-x-1.5 gap-y-0.5" style={grid}>
                {heads('')}
                {c.metrics.map((m, k) => (
                  <Row key={m.id} label={m.title} odd={k % 2 === 1}>
                    {m.values.map((v, i) => {
                      const best = m.best?.includes(i);
                      return (
                        <div key={i} dir="auto" className={`px-2.5 py-2 text-center text-[13.5px] ${best ? 'font-extrabold text-[#0e7a6d]' : 'text-ink-800'} ${k % 2 ? 'bg-sand-50/70' : ''}`}>
                          {v}
                          {best && <span className="ms-1.5 rounded-full bg-[#dff3ee] px-1.5 py-px text-[10.5px] font-bold">הנמוך</span>}
                        </div>
                      );
                    })}
                  </Row>
                ))}
              </div>
            </div>
          </section>

          {c.rough.some(Boolean) && <p className="-mt-3 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-center text-[12.5px] leading-snug text-amber-900 ring-1 ring-amber-200/70">{ROUGH_NOTE}</p>}

          {charts.map((ch) => (
            <section key={ch.title}>
              <H title={ch.title} hint={ch.hint} />
              <div className="rounded-2xl bg-white px-4 py-4 text-[14px] shadow-card ring-1 ring-sand-200" dangerouslySetInnerHTML={{ __html: ch.html }} />
            </section>
          ))}

          {c.bases.some((b) => b.length) && (
            <section>
              <H title="איפה ישנים" />
              <div className="scroll-soft overflow-x-auto rounded-2xl bg-white p-2 shadow-card ring-1 ring-sand-200">
                <div className="grid gap-x-1.5" style={{ gridTemplateColumns: `repeat(${n}, ${COL})`, minWidth: n * 130, justifyContent: 'center' }}>
                  {c.bases.map((b, i) => (
                    <div key={i} className="space-y-1.5 p-2">
                      <div dir="auto" className="text-center text-[12px] font-extrabold" style={{ color: color(i) }}>{c.labels[i]}</div>
                      {b.length === 0 && <div className="text-[13px] text-ink-400">—</div>}
                      {b.map((x, j) => (
                        <div key={j} dir="auto" className="rounded-xl px-2.5 py-1.5 text-center text-[13px] font-medium text-ink-800" style={{ background: `${color(i)}12` }}>
                          {x}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          <section>
            <H title="מה שונה בין הגרסאות" hint={c.stops.length ? 'תחנות שלא נמצאות בכל הגרסאות. עיגול צבעוני: יש בגרסה.' : undefined} />
            {c.stops.length === 0 ? (
              <p className="rounded-2xl bg-white p-4 text-[13.5px] text-ink-600 ring-1 ring-sand-200">כל התחנות זהות בכל הגרסאות ({c.stopsInAll}).</p>
            ) : (
              <div className="scroll-soft overflow-x-auto rounded-2xl bg-white p-2 shadow-card ring-1 ring-sand-200">
                <div className="grid gap-x-1.5" style={{ ...grid, gridTemplateColumns: `minmax(170px,280px) repeat(${n}, minmax(100px,150px))`, minWidth: 170 + n * 100 }}>
                  {heads('תחנה')}
                  {stops.map((s, k) => (
                    <Row key={s.name} label={s.name} odd={k % 2 === 1} wide>
                      {s.in.map((x, i) => (
                        <div key={i} className={`grid place-items-center py-1.5 ${k % 2 ? 'bg-sand-50/70' : ''}`}>
                          {x ? (
                            <span className="grid h-5 w-5 place-items-center rounded-full text-white" style={{ background: color(i) }}>
                              <Check className="h-3 w-3" strokeWidth={3.4} />
                            </span>
                          ) : (
                            <span className="text-ink-300">·</span>
                          )}
                        </div>
                      ))}
                    </Row>
                  ))}
                </div>
                {c.stops.length > 14 && (
                  <button onClick={() => setAllStops(!allStops)} className="mt-1 w-full rounded-xl py-2 text-[13px] font-semibold text-brand-700 hover:bg-brand-50">
                    {allStops ? 'הצג פחות' : `הצג את כל ${c.stops.length} התחנות`}
                  </button>
                )}
                <p className="px-2 pt-1 pb-1.5 text-[12px] text-ink-500">{c.stopsInAll === 0 ? 'אין אף תחנה שמשותפת לכל הגרסאות.' : c.stopsInAll === 1 ? 'תחנה אחת משותפת לכל הגרסאות, והיא לא ברשימה.' : `${c.stopsInAll} תחנות משותפות לכל הגרסאות, והן לא ברשימה.`}</p>
              </div>
            )}
          </section>

          <section>
            <H title="יום אחרי יום" />
            <div className="scroll-soft overflow-x-auto rounded-2xl bg-white p-2 shadow-card ring-1 ring-sand-200">
              <div className="grid gap-x-1.5 gap-y-0.5" style={dayGrid}>
                {heads('יום')}
                {c.days.map((d, k) => (
                  <div key={d.day} className="contents">
                    <div className={`sticky start-0 z-10 flex items-start justify-center px-1 py-2 ${k % 2 ? 'bg-sand-50' : 'bg-white'}`}>
                      <span className="grid h-6 w-6 place-items-center rounded-full text-[11.5px] font-bold text-white" style={{ background: dayColor(d.day) }}>{d.day}</span>
                    </div>
                    {d.cells.map((x, i) => (
                      <div key={i} dir="auto" className={`px-2.5 py-2 text-center text-[13px] leading-snug ${k % 2 ? 'bg-sand-50/70' : ''}`}>
                        {x ? (
                          <>
                            <div className="font-semibold text-ink-900">{x.title || 'בלי כותרת'}</div>
                            <div className="mt-0.5 text-[12px] text-ink-500">
                              {x.stops === 0 ? 'בלי תחנות' : x.stops === 1 ? 'תחנה אחת' : `${x.stops} תחנות`}
                              {x.base ? ` · ${x.base}` : ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-ink-300">—</span>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function H({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-2 px-1 text-center">
      <h3 className="text-[16px] font-extrabold text-ink-900">{title}</h3>
      {hint && <p className="text-[12px] text-ink-500">{hint}</p>}
    </div>
  );
}

/** One line of a table: its name stuck to the side while the versions scroll, then a cell for each version. */
function Row({ label, odd, wide, children }: { label: string; odd: boolean; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className="contents">
      <div dir="auto" className={`sticky start-0 z-10 px-2 py-2 ${wide ? 'text-[13.5px] font-semibold text-ink-900' : 'text-[12.5px] font-semibold text-ink-500'} ${odd ? 'bg-sand-50' : 'bg-white'}`}>
        {label}
      </div>
      {children}
    </div>
  );
}
