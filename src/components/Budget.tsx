import { Check, ChevronDown, FileDown, Info, LoaderCircle, Pencil, Plus, RotateCcw, Sparkles, Trash2, Wallet, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { KIND_COLOR, KIND_LABEL, KIND_ORDER, rowsText, type BudgetView, type CostLine } from '../../shared/budget';
import { CURRENCIES, formatPrice } from '../../shared/lodging';
import type { CostKind, Currency, Expense } from '../../shared/types';
import { ASK_PRICES, MAX_SUM, ORIGIN_LABEL, dateText, ended, saveReport, sumOf, useBudget, useBudgetUi, usualCoin } from '../lib/budget';
import { dayColor } from '../lib/meta';
import { usePhone } from '../lib/phone';
import { todayOf } from '../lib/today';
import { useApp } from '../store';

const EMOJI: Record<CostKind, string> = { flights: '✈️', lodging: '🛏️', sights: '🎟️', food: '🍽️', around: '🚗', other: '🧾' };
const uid = () => `x_${Math.random().toString(36).slice(2, 10)}`;
/** A number typed by hand: digits and one point; a decimal comma is a point. */
const typed = (s: string) => s.replace(',', '.').replace(/[^\d.]/g, '');

/** What the figure means when it is not the whole truth: some lines are out of it. */
function partialText(view: BudgetView): string {
  return `${rowsText(view.missing.length + view.unturned.length)} עוד לא בסכום`;
}

/** The summary's way into the budget: one line with the total, and the window behind it. */
export function BudgetButton() {
  const view = useBudget();
  const show = useBudgetUi((s) => s.show);
  const trip = useApp((s) => s.trip);
  if (!trip.days.length) return null;
  const over = ended(trip) && view.planned === 0;
  return (
    <button onClick={() => show('plan')} className="group mb-2 flex w-full items-center gap-3 rounded-2xl bg-white px-3.5 py-3 text-start shadow-card ring-1 ring-sand-200 transition hover:ring-ink-300">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-[20px]" aria-hidden>
        💰
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] leading-snug font-bold text-ink-900">{over ? 'כמה עלה הטיול' : 'כמה זה יעלה בערך'}</span>
        <span className="block text-[12px] leading-snug text-ink-500">
          {view.counted === 0 ? (
            view.unturned.length ? (
              'אין כרגע שערי מטבע להמרה'
            ) : (
              'טיסות, לינה, אטרקציות, אוכל והתניידות, במקום אחד'
            )
          ) : (
            <>
              {view.people > 1 && view.total > 0 && !view.unturned.length && <>{formatPrice(view.perPerson, view.currency)} לאדם · </>}
              {view.partial ? partialText(view) : 'לכל שורה יש מחיר'}
            </>
          )}
        </span>
      </span>
      {view.counted > 0 && <b className="shrink-0 text-[18px] font-extrabold text-ink-900">{formatPrice(view.total, view.currency)}</b>}
      <ChevronDown className="h-4 w-4 shrink-0 rotate-90 text-ink-300 transition group-hover:text-ink-700" />
    </button>
  );
}

/** Mounted once: the budget window. */
export function BudgetDialog() {
  const open = useBudgetUi((s) => s.open);
  return open ? <Window /> : null;
}

function Window() {
  const tab = useBudgetUi((s) => s.open)!;
  const { show, close } = useBudgetUi.getState();
  const view = useBudget();
  const trip = useApp((s) => s.trip);
  const busy = useApp((s) => s.busy);
  const onTrip = useApp((s) => s.tripMode !== null);
  const phone = usePhone();
  const dispatch = useApp((s) => s.dispatch);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  // Escape closes the window wherever the focus is.
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && useBudgetUi.getState().close();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  const shown = KIND_ORDER.filter((k) => view.byKind[k].lines.length || view.byKind[k].paid);
  const over = ended(trip) && view.planned === 0;
  const report = async () => {
    setSaving(true);
    setNote('');
    const r = await saveReport(trip, view);
    setSaving(false);
    setNote(r === 'failed' ? 'הקובץ לא נוצר. נסו שוב בעוד רגע.' : r === 'printed' ? 'נפתח חלון הדפסה: שם בוחרים "שמירה כ-PDF".' : '');
  };
  // What the assistant may fill in one pass, and what only the traveller can write.
  const fillable = view.missing.filter((l) => l.kind === 'sights' || l.id === 'food' || l.id === 'around');
  const theirs = view.missing.length - fillable.length;
  const money = (n: number) => formatPrice(n, view.currency);

  return (
    <div className={`fixed inset-0 z-[80] flex bg-ink-900/45 backdrop-blur-[2px] ${phone ? 'items-end' : 'items-center justify-center p-4'}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div dir="rtl" role="dialog" aria-modal="true" aria-label="תקציב הטיול" className={`animate-rise flex w-full flex-col overflow-hidden bg-sand-50 shadow-float ${phone ? 'max-h-[94dvh] rounded-t-[28px]' : 'max-h-[92vh] max-w-[680px] rounded-[28px] ring-1 ring-sand-200'}`}>
        <div data-budget-scroll className="scrollbar-none min-h-0 flex-1 overflow-y-auto">
          {/* The total, and what it is made of. */}
          <div className="relative bg-gradient-to-bl from-[#e7f6f1] via-[#f4f1e6] to-[#fdf0dc] px-5 pt-5 pb-4">
            <button onClick={close} aria-label="סגור" title="סגור" className="absolute top-3.5 left-3.5 grid h-9 w-9 place-items-center rounded-full bg-white/70 text-ink-700 transition hover:bg-white">
              <X className="h-4.5 w-4.5" />
            </button>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-ink-600">
              <span aria-hidden>💰</span> {over ? 'כמה עלה הטיול' : 'כמה זה יעלה בערך'}
            </div>
            <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1">
              {view.counted > 0 ? <b className="text-[40px] leading-none font-extrabold tracking-tight text-ink-900">{money(view.total)}</b> : <b className="text-[24px] leading-tight font-extrabold text-ink-900">{view.unturned.length ? 'אין כרגע שערי מטבע להמרה' : 'עוד לא נכתבו מחירים'}</b>}
              {view.people > 1 && view.total > 0 && !view.unturned.length && (
                <span className="pb-1 text-[14px] font-semibold text-ink-600">
                  {money(view.perPerson)} לאדם · {view.people} אנשים
                </span>
              )}
            </div>
            {view.spent.total > 0 && view.planned > 0 && (
              <div className="mt-1 text-[12.5px] font-medium text-ink-600">
                מזה שולם {money(view.spent.total)} · עוד מתוכנן {money(view.planned)}
              </div>
            )}
            {view.total > 0 && (
              <>
                <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-white/70" role="img" aria-label="חלוקת העלות לפי חלקים">
                  {shown.map((k) => view.byKind[k].amount > 0 && <span key={k} title={`${KIND_LABEL[k]}: ${money(view.byKind[k].amount)}`} style={{ width: `${(view.byKind[k].amount / view.total) * 100}%`, background: KIND_COLOR[k] }} className="border-e-2 border-white last:border-0" />)}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[12px] font-medium text-ink-700">
                  {shown.map((k) => {
                    if (!(view.byKind[k].amount > 0)) return null;
                    const share = (view.byKind[k].amount / view.total) * 100;
                    return (
                      <span key={k} className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: KIND_COLOR[k] }} />
                        {KIND_LABEL[k]} {share < 1 ? '<1' : Math.round(share)}%
                      </span>
                    );
                  })}
                </div>
              </>
            )}

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <Ceiling view={view} />
              <label className="flex items-center gap-1.5 rounded-full bg-white/80 py-1 ps-3 pe-1.5 text-[12px] font-semibold text-ink-700">
                מוצג ב
                <select value={view.currency} onChange={(e) => dispatch({ type: 'set_budget', currency: e.target.value as Currency })} aria-label="המטבע שבו מוצג התקציב" className="rounded-full bg-white px-1.5 py-0.5 text-[13px] font-bold outline-none">
                  {CURRENCIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.sign} {c.id}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <CeilingStrip view={view} />
          </div>

          <div className="flex gap-1 px-4 pt-3" role="tablist">
            {(['plan', 'spent'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => show(t)} className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition ${tab === t ? 'bg-ink-900 text-white' : 'bg-white text-ink-700 ring-1 ring-sand-200 hover:ring-ink-300'}`}>
                {t === 'plan' ? (over ? 'מה תוכנן' : 'ההערכה') : `שולם בפועל${view.spent.list.length ? ` · ${money(view.spent.total)}` : ''}`}
              </button>
            ))}
          </div>

          {tab === 'plan' ? (
            <div className="space-y-3 px-4 pt-3 pb-4">
              {(fillable.length > 0 || busy) && (
                <div className="flex flex-wrap items-center gap-2.5 rounded-2xl bg-white p-3 shadow-card ring-1 ring-sand-200">
                  <span className="min-w-0 flex-1 basis-[220px] text-[13px] leading-snug text-ink-700">
                    <b className="font-bold text-ink-900">{rowsText(fillable.length)} עוד בלי מחיר</b> ולא בסכום. אפשר לכתוב מחיר בכל שורה, או לבקש מהעוזר להעריך אטרקציות, אוכל והתניידות בפעם אחת.
                  </span>
                  <button disabled={busy} onClick={() => void useApp.getState().send(ASK_PRICES)} className="flex shrink-0 items-center gap-1.5 rounded-full bg-brand-500 px-3.5 py-2 text-[13px] font-bold text-white transition hover:bg-brand-600 disabled:opacity-60">
                    {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {busy ? 'העוזר עובד…' : 'הערך לי את מה שחסר'}
                  </button>
                </div>
              )}
              {theirs > 0 && <p className="rounded-2xl bg-white px-3 py-2 text-[12.5px] leading-snug text-ink-600 ring-1 ring-sand-200">{rowsText(theirs)} עוד בלי מחיר (טיסות או לינה): את המחיר שלהן כותבים אתם, בשורה עצמה, כי העוזר לא מעריך אותן.</p>}
              {view.unturned.length > 0 && (
                <p className="rounded-2xl bg-amber-50 px-3 py-2 text-[12px] leading-snug text-amber-900 ring-1 ring-amber-200/70">
                  {view.ratesDate ? 'אין שער לחלק מהמטבעות' : 'אין כרגע שערי מטבע'}, ולכן {view.unturned.length === 1 ? 'שורה אחת במטבע אחר לא נכנסה' : `${view.unturned.length} שורות במטבע אחר לא נכנסו`} לסכום.
                </p>
              )}
              {shown.map((k) => (
                <Part key={k} kind={k} view={view} />
              ))}
              {adding ? (
                <ExpenseForm paid={false} onDone={() => setAdding(false)} />
              ) : (
                <button onClick={() => setAdding(true)} className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-sand-300 py-2.5 text-[13px] font-semibold text-ink-700 transition hover:border-ink-300 hover:bg-white">
                  <Plus className="h-4 w-4" /> הוסף הוצאה מתוכננת
                </button>
              )}
              <p className="px-1 text-[12px] leading-relaxed text-ink-500">
                הערכה בלבד. מחיר שכתבתם בעצמכם נשאר קבוע, והעוזר לא מחליף אותו. מחירי כניסה ואוכל מחושבים לכל הנוסעים, מבוגרים וילדים כאחד (לפי מחיר מבוגר).
                {view.ratesDate && <> שערי המטבע מ-{dateText(view.ratesDate)}.</>}
              </p>
            </div>
          ) : (
            <Spent view={view} onTrip={onTrip} />
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2 border-t border-sand-200 bg-white px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <span className="min-w-0 flex-1 text-[12px] leading-snug text-ink-500">{note || 'הדוח כולל את ההערכה, כל שורה שלה, ומה ששולם בפועל.'}</span>
          <button onClick={() => void report()} disabled={saving} className="flex shrink-0 items-center gap-1.5 rounded-full bg-ink-900 px-3.5 py-2 text-[13px] font-bold text-white transition hover:bg-ink-700 disabled:opacity-60">
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />} דוח PDF
          </button>
        </div>
      </div>
    </div>
  );
}

/** What the ceiling says about the total: never a green tick over a sum that leaves lines out. */
function CeilingStrip({ view }: { view: BudgetView }) {
  const money = (n: number) => formatPrice(n, view.currency);
  if (view.ceilingUnturned) return <div className="mt-2.5 rounded-2xl bg-amber-50 px-3 py-2 text-[13px] font-semibold text-amber-900">אין כרגע שער מטבע להשוואה עם התקציב שלכם.</div>;
  if (view.ceiling === null || view.left === null) return null;
  const left = view.left;
  const open = view.partial ? ` · ${partialText(view)}` : '';
  if (left < 0) return <div className="mt-2.5 rounded-2xl bg-amber-100 px-3 py-2 text-[13px] font-semibold text-amber-900">⚠️ {view.partial ? 'הסכום עד כה' : 'ההערכה'} גבוה מהתקציב שלכם ב-{money(-left)}{view.partial && <span className="font-normal">{open}</span>}</div>;
  if (view.partial) return <div className="mt-2.5 rounded-2xl bg-white/80 px-3 py-2 text-[13px] font-semibold text-ink-800">עד כה {money(view.total)} מתוך {money(view.ceiling)}<span className="font-normal">{open}</span></div>;
  return <div className="mt-2.5 rounded-2xl bg-white/80 px-3 py-2 text-[13px] font-semibold text-brand-800">{left === 0 ? '✅ בדיוק בתקציב' : `✅ נשארו ${money(left)} מתוך ${money(view.ceiling)}`}</div>;
}

/** "My budget": a number to compare with, in the money it was written in. Empty: no comparison. */
function Ceiling({ view }: { view: BudgetView }) {
  const dispatch = useApp((s) => s.dispatch);
  const own = view.ceilingOwn;
  const [text, setText] = useState(own ? String(own.amount) : '');
  const [bad, setBad] = useState(false);
  // The stored ceiling can change under the field (undo, the assistant): the field follows.
  useEffect(() => {
    setText(own ? String(own.amount) : '');
    setBad(false);
  }, [own?.amount, own?.currency]);
  const coin = own?.currency ?? view.currency;
  const commit = () => {
    if (!text.trim()) {
      if (own) dispatch({ type: 'set_budget', ceiling: null });
      setBad(false);
      return;
    }
    const n = Number(text);
    if (!(n >= 1 && n <= MAX_SUM)) {
      setBad(true);
      setText(own ? String(own.amount) : '');
      return;
    }
    setBad(false);
    if (!own || n !== own.amount) dispatch({ type: 'set_budget', ceiling: n, ceilingCurrency: coin });
  };
  return (
    <label className="flex items-center gap-1.5 rounded-full bg-white/80 py-1 ps-3 pe-2.5 text-[12px] font-semibold text-ink-700" title="לא חובה. רק להשוואה: האפליקציה לא מגבילה לפיו שום דבר.">
      התקציב שלי
      <input
        value={text}
        onChange={(e) => setText(typed(e.target.value))}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        inputMode="decimal"
        placeholder="לא חובה"
        aria-label="התקציב שלי לטיול"
        className="w-[84px] rounded-full bg-white px-2.5 py-0.5 text-[13px] font-bold outline-none placeholder:font-normal placeholder:text-ink-400 focus:ring-2 focus:ring-brand-400"
      />
      {CURRENCIES.find((c) => c.id === coin)!.sign}
      {bad && <span className="font-normal text-amber-800">מ-1 עד {MAX_SUM.toLocaleString('en-US')}</span>}
    </label>
  );
}

function Part({ kind, view }: { kind: CostKind; view: BudgetView }) {
  const part = view.byKind[kind];
  // A long list is folded to its priciest lines and to the ones still waiting for a price, in the order of the days.
  const long = part.lines.length > 6;
  const [all, setAll] = useState(false);
  const keep = new Set([...part.lines.filter((l) => !l.cost), ...[...part.lines].sort((a, b) => (b.inMain ?? -1) - (a.inMain ?? -1)).slice(0, 4)].map((l) => l.id));
  const lines = long && !all ? part.lines.filter((l) => keep.has(l.id)) : part.lines;
  const counted = part.lines.some((l) => l.inMain !== null) || part.paid > 0;
  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-sand-200">
      <h3 className="flex items-center gap-2 px-3.5 pt-3 pb-1.5">
        <span className="text-[17px] leading-none" aria-hidden>
          {EMOJI[kind]}
        </span>
        <span className="text-[14px] font-extrabold text-ink-900">{KIND_LABEL[kind]}</span>
        {part.missing > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11.5px] font-semibold text-amber-800 ring-1 ring-amber-200/70">{part.missing} בלי מחיר</span>}
        <b className="ms-auto text-[15px] font-extrabold" style={{ color: KIND_COLOR[kind] }}>
          {counted ? formatPrice(part.amount, view.currency) : '—'}
        </b>
      </h3>
      <ul className="divide-y divide-sand-200/70">
        {lines.map((l) => (
          <Line key={l.id} line={l} view={view} />
        ))}
      </ul>
      {long && (
        <button onClick={() => setAll(!all)} className="flex w-full items-center justify-center gap-1 border-t border-sand-200/70 py-2 text-[12px] font-semibold text-brand-700 hover:bg-brand-50">
          {all ? 'הצג פחות' : `כל ${part.lines.length} השורות`} <ChevronDown className={`h-3.5 w-3.5 transition ${all ? 'rotate-180' : ''}`} />
        </button>
      )}
    </section>
  );
}


/** The working of one line, in plain steps: shown only when the traveller taps the info mark. */
function howSteps(line: CostLine, view: BudgetView & { ratesDate?: string | null }, days: number): string[] {
  const out: string[] = [];
  const u = line.unit;
  const money = (n: number, c: Currency) => formatPrice(n, c);
  const people = view.people;
  if (!line.cost) {
    out.push(line.edit ? 'עוד אין כאן מחיר, ולכן השורה לא נכנסת לסכום. אפשר לכתוב מחיר בעצמכם.' : 'עוד אין כאן מחיר, ולכן השורה לא נכנסת לסכום.');
    return out;
  }
  if (line.id === 'food' && u) out.push(`${money(u.amount, u.currency)} לאדם ליום × ${people} ${people === 1 ? 'אדם' : 'אנשים'} × ${days} ${days === 1 ? 'יום' : 'ימים'} = ${money(line.cost.amount, line.cost.currency)}`);
  else if (line.id === 'around' && u) out.push(`${money(u.amount, u.currency)} לכל הטיול, לכל הנוסעים יחד: הערכה אחת, לא לפי יום.`);
  else if (line.id.startsWith('lodging-open')) out.push(`${line.sub}.`, `בערך ${money(line.cost.amount, line.cost.currency)} לכל הלילות האלה יחד. הלילות נסגרים באמת בשלב הלינה, ואז כאן יופיע המחיר של המקום עצמו.`);
  else if (line.edit && 'place' in line.edit && u) out.push(u.label === 'לכולם יחד' ? `${money(u.amount, u.currency)} מחיר אחד לכל החבורה.` : `${money(u.amount, u.currency)} לאדם × ${people} ${people === 1 ? 'אדם' : 'אנשים'} = ${money(line.cost.amount, line.cost.currency)}. ילדים מחושבים באותו מחיר, כי המחיר הוא של מבוגר.`);
  else out.push(line.sub);
  const why: Record<CostLine['origin'], string> = { booked: 'המחיר בא מההזמנה שסגרתם.', user: 'את המחיר כתבתם בעצמכם, והוא נשאר קבוע: שום הערכה לא תחליף אותו.', assistant: 'את המחיר הערכנו בעזרת העוזר.', app: 'האפליקציה חישבה את זה לפי הטווח שבחרתם, בלי מחיר אמיתי.', none: '' };
  if (why[line.origin]) out.push(why[line.origin]);
  if (line.source) out.push(`מקור: ${line.source.replace(/^הערכת העוזר,?\s*/, '').trim() || 'הערכת העוזר'}${line.checked ? `, נכון ל-${dateText(line.checked)}` : '. לא נבדק מול אתר, לכן כדאי לוודא לפני שמזמינים'}.`);
  if (line.inMain !== null && line.cost.currency !== view.currency && line.cost.amount !== 0) out.push(`הומר מ-${line.cost.currency} ל-${view.currency}: ${money(line.cost.amount, line.cost.currency)} = ${money(line.inMain, view.currency)}${view.ratesDate ? ` (שערי ${dateText(view.ratesDate)})` : ''}.`);
  if (line.inMain === null) out.push('אין כרגע שער מטבע להמרה, ולכן השורה לא נכנסת לסכום.');
  return out;
}

function Line({ line, view }: { line: CostLine; view: BudgetView }) {
  const dispatch = useApp((s) => s.dispatch);
  const expenses = useApp((s) => s.trip.budget.expenses);
  const [editing, setEditing] = useState(false);
  const [how, setHow] = useState(false);
  const days = useApp((s) => s.trip.daysCount);
  const mine = line.origin === 'user';
  const tone = line.origin === 'none' ? 'bg-amber-50 text-amber-800 ring-amber-200/70' : mine || line.origin === 'booked' ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-sand-100 text-ink-600 ring-sand-200';
  const source = line.source?.replace(/^הערכת העוזר,?\s*/, '').trim();
  const outOfSum = Boolean(line.cost) && line.inMain === null && line.cost!.amount !== 0;
  const expense = line.edit && 'expense' in line.edit ? expenses.find((e) => e.id === (line.edit as { expense: string }).expense) : undefined;
  const clear = () => {
    if (!line.edit) return;
    if ('figure' in line.edit) dispatch({ type: 'set_budget_figure', key: line.edit.figure, slot: line.edit.slot, figure: null });
    else if ('place' in line.edit) dispatch({ type: 'set_place_price', placeId: line.edit.place, price: null });
    else if ('stay' in line.edit) dispatch({ type: 'update_stay', stayId: line.edit.stay, patch: { price: null } });
    setEditing(false);
  };
  return (
    <li className="px-3.5 py-2" data-line={line.id}>
      <div className="flex items-start gap-2.5">
        {line.day ? (
          <span className="mt-0.5 grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1 text-[11px] font-bold text-white" style={{ background: dayColor(line.day) }} title={`יום ${line.day}`}>
            {line.day}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <div dir="auto" className="line-clamp-2 text-[13.5px] leading-snug font-semibold break-words text-ink-900" title={line.title}>
            {line.title}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] leading-snug text-ink-500">
            <span>{line.sub}</span>
            <span className={`rounded-full px-1.5 py-px text-[11.5px] font-semibold ring-1 ${tone}`}>{ORIGIN_LABEL[line.origin]}</span>
            {outOfSum && <span className="rounded-full bg-amber-50 px-1.5 py-px text-[11.5px] font-semibold text-amber-800 ring-1 ring-amber-200/70">לא בסכום</span>}
            {source && <span dir="auto" className="min-w-0 break-words text-ink-400">{source}</span>}
            {line.checked && <span className="shrink-0 text-ink-400">נכון ל-{dateText(line.checked)}</span>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {line.cost && (
            <span className="text-end">
              <b className="block text-[14px] leading-snug font-bold text-ink-900">{line.inMain !== null ? formatPrice(line.inMain, view.currency) : formatPrice(line.cost.amount, line.cost.currency)}</b>
              {line.inMain !== null && line.cost.currency !== view.currency && line.cost.amount !== 0 && <span className="block text-[11.5px] leading-none text-ink-400">{formatPrice(line.cost.amount, line.cost.currency)}</span>}
            </span>
          )}
          <button onClick={() => setHow(!how)} aria-expanded={how} title="איך חושב המספר" aria-label={`איך חושב: ${line.title}`} className={`grid h-8 w-8 shrink-0 place-items-center rounded-full transition ${how ? 'bg-sand-200 text-ink-900' : 'text-ink-300 hover:bg-sand-100 hover:text-ink-900'}`}>
            <Info className="h-3.5 w-3.5" />
          </button>
          {line.edit && (
            <button
              onClick={() => setEditing(!editing)}
              title={line.cost ? 'שינוי המחיר' : 'כתיבת מחיר'}
              aria-label={`${line.cost ? 'שינוי המחיר' : 'כתיבת מחיר'}: ${line.title}`}
              className={`grid h-8 shrink-0 place-items-center rounded-full transition ${line.cost ? 'w-8 text-ink-400 hover:bg-sand-100 hover:text-ink-900' : 'bg-sand-100 px-3 text-[12px] font-semibold text-ink-700 hover:bg-sand-200'}`}
            >
              {line.cost ? <Pencil className="h-3.5 w-3.5" /> : 'כתבו מחיר'}
            </button>
          )}
        </div>
      </div>
      {how && (
        <ul className="mt-2 space-y-1 rounded-xl bg-sand-100 px-3 py-2 text-[12.5px] leading-snug text-ink-700">
          {howSteps(line, view, days).map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
      {editing && expense && <ExpenseForm initial={expense} paid={false} onDone={() => setEditing(false)} />}
      {editing && line.edit && !('expense' in line.edit) && <PriceForm line={line} fallback={view.currency} onClear={line.cost && (mine || line.origin === 'assistant' || line.origin === 'booked') ? clear : undefined} clearLabel={'stay' in line.edit ? 'מחק את המחיר' : mine && 'figure' in line.edit && line.edit.figure === 'lodging' ? 'חזרה להערכה' : 'מחק את המחיר'} onDone={() => setEditing(false)} />}
    </li>
  );
}

/** Writing a figure by hand. What is written here stays: no estimate replaces it. */
function PriceForm({ line, fallback, onDone, onClear, clearLabel }: { line: CostLine; fallback: Currency; onDone: () => void; onClear?: () => void; clearLabel: string }) {
  const dispatch = useApp((s) => s.dispatch);
  const place = line.edit && 'place' in line.edit ? line.edit.place : null;
  const [amount, setAmount] = useState(line.unit ? String(Math.round(line.unit.amount * 100) / 100) : '');
  const [currency, setCurrency] = useState<Currency>(line.unit?.currency ?? fallback);
  const [per, setPer] = useState<'person' | 'all'>(line.unit?.label === 'לכולם יחד' ? 'all' : 'person');
  // A stay of several nights can be priced by the night or for the whole stay; what is kept is the whole.
  const stayNights = useApp((s) => (line.edit && 'stay' in line.edit ? new Set(s.trip.stays[line.edit.stay]?.nights ?? []).size : 0));
  const [nightly, setNightly] = useState(false);
  const label = !line.edit ? '' : 'stay' in line.edit ? 'לכל השהות' : 'figure' in line.edit ? { flights: 'לכל הנוסעים יחד', food: 'לאדם אחד ליום', around: 'לכל הטיול', lodging: 'לחדר ללילה' }[line.edit.figure] : '';
  const n = Number(amount);
  const ok = amount.trim() !== '' && n >= 0 && n <= MAX_SUM;
  const save = () => {
    if (!line.edit || !ok) return;
    if ('figure' in line.edit) dispatch({ type: 'set_budget_figure', key: line.edit.figure, slot: line.edit.slot, figure: { amount: n, currency } });
    else if ('place' in line.edit) dispatch({ type: 'set_place_price', placeId: line.edit.place, price: { amount: n, currency, per } });
    else if ('stay' in line.edit) dispatch({ type: 'update_stay', stayId: line.edit.stay, patch: { price: { amount: nightly && stayNights > 1 ? Math.round(n * stayNights * 100) / 100 : n, currency } } });
    onDone();
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl bg-sand-100 p-2">
      <input autoFocus value={amount} onChange={(e) => setAmount(typed(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && save()} inputMode="decimal" placeholder="מחיר" aria-label="מחיר" className="w-[92px] rounded-lg bg-white px-2.5 py-1.5 text-[14px] font-bold outline-none focus:ring-2 focus:ring-brand-400" />
      <Coin value={currency} onChange={setCurrency} />
      {stayNights > 1 && (
        <select value={nightly ? 'night' : 'all'} onChange={(e) => setNightly(e.target.value === 'night')} aria-label="המחיר הוא" className="rounded-lg bg-white px-2 py-1.5 text-[13px] font-medium outline-none">
          <option value="all">לכל השהות ({stayNights} לילות)</option>
          <option value="night">ללילה (× {stayNights})</option>
        </select>
      )}
      {place ? (
        <select value={per} onChange={(e) => setPer(e.target.value as 'person' | 'all')} aria-label="המחיר הוא" className="rounded-lg bg-white px-2 py-1.5 text-[13px] font-medium outline-none">
          <option value="person">לאדם</option>
          <option value="all">לכולם יחד</option>
        </select>
      ) : (
        label && !(stayNights > 1) && <span className="text-[12px] text-ink-500">{label}</span>
      )}
      {place && (
        <button
          onClick={() => {
            dispatch({ type: 'set_place_price', placeId: place, price: { amount: 0, currency, per: 'person' } });
            onDone();
          }}
          className="rounded-lg bg-white px-2.5 py-1.5 text-[12px] font-semibold text-ink-700 ring-1 ring-sand-200 hover:ring-ink-300"
        >
          חינם
        </button>
      )}
      {amount.trim() !== '' && !ok && <span className="text-[12px] text-amber-800">מספר מ-0 עד {MAX_SUM.toLocaleString('en-US')}</span>}
      <span className="flex-1" />
      {onClear && (
        <button onClick={onClear} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-semibold text-ink-500 hover:bg-white hover:text-ink-900">
          <RotateCcw className="h-3.5 w-3.5" /> {clearLabel}
        </button>
      )}
      <button onClick={save} disabled={!ok} className="flex items-center gap-1 rounded-lg bg-ink-900 px-3 py-1.5 text-[13px] font-bold text-white hover:bg-ink-700 disabled:opacity-40">
        <Check className="h-3.5 w-3.5" /> שמור
      </button>
    </div>
  );
}

function Coin({ value, onChange }: { value: Currency; onChange: (c: Currency) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as Currency)} aria-label="מטבע" className="rounded-lg bg-white px-1.5 py-1.5 text-[13px] font-bold outline-none">
      {CURRENCIES.map((c) => (
        <option key={c.id} value={c.id}>
          {c.sign}
        </option>
      ))}
    </select>
  );
}

/** An expense, new or being changed: a name, a sum, a kind, a day, and whether it was already paid. */
export function ExpenseForm({ paid, initial, day = null, onDone }: { paid: boolean; initial?: Expense; day?: number | null; onDone?: () => void }) {
  const dispatch = useApp((s) => s.dispatch);
  const trip = useApp((s) => s.trip);
  const days = trip.daysCount;
  const [title, setTitle] = useState(initial?.title ?? '');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [currency, setCurrency] = useState<Currency>(initial?.currency ?? usualCoin(trip));
  const [kind, setKind] = useState<CostKind>(initial?.kind ?? (paid ? 'food' : 'other'));
  const [onDay, setOnDay] = useState<number | null>(initial ? initial.day : day);
  const [isPaid, setIsPaid] = useState(initial?.paid ?? paid);
  const [full, setFull] = useState(false);
  const n = Number(amount);
  const sumOk = amount.trim() !== '' && n >= 0 && n <= MAX_SUM;
  const ready = Boolean(title.trim()) && sumOk;
  const save = () => {
    if (!ready) return;
    if (!initial && trip.budget.expenses.length >= 500) return setFull(true);
    dispatch({ type: 'set_expense', expense: { id: initial?.id ?? uid(), title: title.trim(), amount: n, currency, kind, day: onDay, paid: isPaid } });
    setTitle('');
    setAmount('');
    onDone?.();
  };
  return (
    <div className="mt-2 rounded-2xl bg-white p-3 shadow-card ring-1 ring-sand-200">
      <div className="flex flex-wrap items-center gap-1.5">
        <input autoFocus={!paid || Boolean(initial)} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} maxLength={80} dir="auto" placeholder={isPaid ? 'על מה שילמתם?' : 'שם ההוצאה'} aria-label="שם ההוצאה" className="min-w-0 flex-1 basis-[150px] rounded-xl bg-sand-100 px-3 py-2 text-[14px] outline-none placeholder:text-ink-400 focus:ring-2 focus:ring-brand-400" />
        <input value={amount} onChange={(e) => setAmount(typed(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && save()} inputMode="decimal" placeholder="כמה" aria-label="סכום" className="w-[84px] rounded-xl bg-sand-100 px-3 py-2 text-[14px] font-bold outline-none placeholder:font-normal placeholder:text-ink-400 focus:ring-2 focus:ring-brand-400" />
        <span className="rounded-xl bg-sand-100 p-0.5">
          <Coin value={currency} onChange={setCurrency} />
        </span>
      </div>
      {amount.trim() !== '' && !sumOk && <p className="mt-1 text-[12px] text-amber-800">הסכום צריך להיות מספר מ-0 עד {MAX_SUM.toLocaleString('en-US')}.</p>}
      {full && <p className="mt-1 text-[12px] text-amber-800">אפשר לשמור עד 500 הוצאות. מחקו כמה ישנות כדי להוסיף.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {KIND_ORDER.map((k) => (
          <button key={k} onClick={() => setKind(k)} aria-pressed={kind === k} className={`rounded-full px-2.5 py-1 text-[12px] font-semibold transition ${kind === k ? 'bg-ink-900 text-white' : 'bg-sand-100 text-ink-700 hover:bg-sand-200'}`}>
            {EMOJI[k]} {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button onClick={() => setIsPaid(!isPaid)} aria-pressed={isPaid} className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold transition ${isPaid ? 'bg-brand-500 text-white' : 'bg-sand-100 text-ink-700 hover:bg-sand-200'}`}>
          <Check className="h-3.5 w-3.5" /> כבר שולם
        </button>
        {days > 0 && (day === null || initial) ? (
          <select value={onDay ?? ''} onChange={(e) => setOnDay(e.target.value ? Number(e.target.value) : null)} aria-label="לאיזה יום" className="rounded-full bg-sand-100 px-2.5 py-1 text-[12px] font-semibold outline-none">
            <option value="">לכל הטיול</option>
            {Array.from({ length: days }, (_, i) => (
              <option key={i} value={i + 1}>
                יום {i + 1}
              </option>
            ))}
          </select>
        ) : (
          day !== null && <span className="text-[12px] text-ink-500">נרשם ליום {day}</span>
        )}
        <span className="flex-1" />
        {onDone && (
          <button onClick={onDone} className="rounded-full px-2.5 py-1.5 text-[12px] font-semibold text-ink-500 hover:text-ink-900">
            ביטול
          </button>
        )}
        <button onClick={save} disabled={!ready} className="flex items-center gap-1 rounded-full bg-brand-500 px-3.5 py-1.5 text-[13px] font-bold text-white transition hover:bg-brand-600 disabled:opacity-40">
          {initial ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />} {initial ? 'שמור' : isPaid ? 'רשום' : 'הוסף'}
        </button>
      </div>
    </div>
  );
}

function ExpenseRow({ e, currency }: { e: Expense & { inMain: number | null }; currency: Currency }) {
  const dispatch = useApp((s) => s.dispatch);
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);
  // One tap asks, a second deletes: a paid expense is not easy to write again.
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 3500);
    return () => clearTimeout(t);
  }, [sure]);
  return (
    <li className="px-3.5 py-2">
      <div className="flex items-center gap-2.5">
        <span className="text-[16px] leading-none" title={KIND_LABEL[e.kind]} aria-label={KIND_LABEL[e.kind]}>
          {EMOJI[e.kind]}
        </span>
        <span dir="auto" className="line-clamp-2 min-w-0 flex-1 text-[13.5px] font-semibold break-words text-ink-900">
          {e.title}
        </span>
        <span className="shrink-0 text-end">
          <b className="block text-[14px] leading-snug font-bold">{e.inMain !== null ? formatPrice(e.inMain, currency) : formatPrice(e.amount, e.currency)}</b>
          {e.inMain !== null && e.currency !== currency && e.amount !== 0 && <span className="block text-[11.5px] leading-none text-ink-400">{formatPrice(e.amount, e.currency)}</span>}
        </span>
        <button onClick={() => setEditing(!editing)} title="שינוי" aria-label={`שינוי: ${e.title}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-300 transition hover:bg-sand-100 hover:text-ink-900">
          <Pencil className="h-3.5 w-3.5" />
        </button>
        {sure ? (
          <button onClick={() => dispatch({ type: 'remove_expense', id: e.id })} aria-label={`מחיקה סופית: ${e.title}`} className="h-8 shrink-0 rounded-full bg-red-600 px-2.5 text-[12px] font-bold text-white">
            למחוק?
          </button>
        ) : (
          <button onClick={() => setSure(true)} title="מחק" aria-label={`מחק: ${e.title}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-300 transition hover:bg-sand-100 hover:text-ink-900">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {editing && <ExpenseForm initial={e} paid={e.paid} onDone={() => setEditing(false)} />}
    </li>
  );
}

/** What was really paid, day by day, beside what is still planned. */
function Spent({ view, onTrip }: { view: BudgetView; onTrip: boolean }) {
  const trip = useApp((s) => s.trip);
  const mode = useApp((s) => s.tripMode);
  const day = mode ? Math.min(Math.max(mode.day, 1), Math.max(trip.daysCount, 1)) : null;
  // On the road the day in hand comes first.
  const days = [...new Set(view.spent.list.map((e) => e.day ?? 0))].sort((a, b) => (day !== null ? Number(b === day) - Number(a === day) : 0) || a - b);
  return (
    <div className="space-y-3 px-4 pt-3 pb-4">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-white p-3 shadow-card ring-1 ring-sand-200">
          <div className="text-[12px] font-semibold text-ink-500">שולם עד עכשיו</div>
          <b className="text-[24px] leading-tight font-extrabold text-ink-900">{formatPrice(view.spent.total, view.currency)}</b>
        </div>
        <div className="rounded-2xl bg-white p-3 shadow-card ring-1 ring-sand-200">
          <div className="text-[12px] font-semibold text-ink-500">עוד מתוכנן</div>
          <b className="text-[24px] leading-tight font-extrabold text-ink-500">{view.planned > 0 || !view.partial ? formatPrice(view.planned, view.currency) : '—'}</b>
        </div>
      </div>
      <ExpenseForm paid day={day} />
      {!view.spent.list.length && <p className="px-1 text-[13px] leading-relaxed text-ink-500">{onTrip ? `עוד לא נרשמה הוצאה. כותבים על מה שילמתם וכמה, וזה נשמר ביום ${day}.` : 'כאן נרשם מה ששולם בפועל. בזמן הטיול, במסך "טיול שלי", רושמים הוצאה בשתי הקשות.'}</p>}
      {days.map((d) => {
        const sum = view.spent.byDay[String(d)] ?? 0;
        const rows = view.spent.list.filter((e) => (e.day ?? 0) === d);
        return (
          <section key={d} className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-sand-200">
            <h3 className="flex items-center gap-2 px-3.5 pt-3 pb-1.5 text-[14px] font-extrabold">
              {d ? (
                <span className="grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold text-white" style={{ background: dayColor(d) }}>
                  {d}
                </span>
              ) : null}
              {d ? `יום ${d}` : 'כל הטיול'}
              <b className="ms-auto">{sum === 0 && rows.some((e) => e.inMain === null) ? '—' : formatPrice(sum, view.currency)}</b>
            </h3>
            <ul className="divide-y divide-sand-200/70">
              {rows.map((e) => (
                <ExpenseRow key={e.id} e={e} currency={view.currency} />
              ))}
            </ul>
          </section>
        );
      })}
      {view.spent.unturned > 0 && <p className="px-1 text-[12px] text-amber-800">אין כרגע שערי מטבע: {view.spent.unturned} הוצאות במטבע אחר לא נכנסו לסכום.</p>}
    </div>
  );
}

/** During the trip: what was paid today, and a quick way to write down one more. */
export function ExpensesCard({ day }: { day: number }) {
  const view = useBudget();
  const trip = useApp((s) => s.trip);
  const dispatch = useApp((s) => s.dispatch);
  const show = useBudgetUi((s) => s.show);
  const [open, setOpen] = useState(false);
  const isToday = todayOf(trip) === day;
  const today = view.spent.list.filter((e) => e.day === day);
  // Planned costs of this day: one tap says they were paid.
  const planned = trip.budget.expenses.filter((e) => !e.paid && e.day === day);
  // Stops of today with a known entry price: one tap writes it down as paid.
  const ready = (trip.days[day - 1]?.stops ?? []).map((id) => trip.places[id]).filter((p) => p && p.category !== 'food' && p.price && p.price.amount > 0 && !trip.budget.expenses.some((e) => e.id === `paid:${p.id}`));
  const sum = (p: (typeof ready)[number]) => sumOf(p, view.people);
  return (
    <div className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-sand-200">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Wallet className="h-4.5 w-4.5 text-brand-600" />
        <h3 className="text-[14px] font-extrabold">הוצאות</h3>
        <span className="text-[12px] text-ink-500">
          {isToday ? 'היום' : `יום ${day}`} {view.spent.byDay[String(day)] === undefined && view.spent.unturned > 0 ? '—' : formatPrice(view.spent.byDay[String(day)] ?? 0, view.currency)} · עד עכשיו {formatPrice(view.spent.total, view.currency)}
        </span>
        <button onClick={() => show('spent')} className="ms-auto rounded-full px-2.5 py-1 text-[12px] font-semibold text-brand-700 hover:bg-brand-50">
          כל התקציב
        </button>
      </div>
      {view.spent.unturned > 0 && <p className="mt-1 text-[11.5px] text-amber-800">{view.spent.unturned} הוצאות במטבע אחר לא נכנסו לסכום: אין כרגע שערי מטבע.</p>}
      {(ready.length > 0 || planned.length > 0) && (
        <div className="scrollbar-none -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1">
          {planned.map((e) => (
            <button key={e.id} onClick={() => dispatch({ type: 'set_expense', expense: { ...e, paid: true } })} title="שולם: עובר להוצאות ששולמו" className="flex shrink-0 items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-[12px] font-semibold text-brand-800 ring-1 ring-brand-200 transition hover:bg-brand-100">
              <Check className="h-3.5 w-3.5" /> <span dir="auto" className="max-w-[130px] truncate">{e.title}</span> {formatPrice(e.amount, e.currency)}
            </button>
          ))}
          {ready.map((p) => (
            <button
              key={p.id}
              onClick={() => dispatch({ type: 'set_expense', expense: { id: `paid:${p.id}`, title: `כניסה: ${p.name}`, amount: Math.round(sum(p) * 100) / 100, currency: p.price!.currency, kind: 'sights', day, paid: true } })}
              title="רישום מחיר הכניסה כהוצאה ששולמה"
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-sand-100 px-3 py-1.5 text-[12px] font-semibold text-ink-700 transition hover:bg-sand-200"
            >
              <Plus className="h-3.5 w-3.5" /> <span dir="auto" className="max-w-[130px] truncate">{p.name}</span> {formatPrice(sum(p), p.price!.currency)}
            </button>
          ))}
        </div>
      )}
      {open ? (
        <div className="mt-2 [&>div]:p-0 [&>div]:shadow-none [&>div]:ring-0">
          <ExpenseForm paid day={day} onDone={() => setOpen(false)} />
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl bg-brand-50 text-[13px] font-bold text-brand-800 transition hover:bg-brand-100">
          <Plus className="h-4 w-4" /> רישום הוצאה
        </button>
      )}
      {today.length > 0 && (
        <ul className="-mx-3.5 mt-2 divide-y divide-sand-200/70">
          {today.map((e) => (
            <ExpenseRow key={e.id} e={e} currency={view.currency} />
          ))}
        </ul>
      )}
    </div>
  );
}
