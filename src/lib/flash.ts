/**
 * Brings something on the screen into view and frames it for a moment, so the eye lands on it:
 * the warning a day's mark spoke of, the stop a search found.
 */

const shown = (el: Element) => (typeof el.checkVisibility === 'function' ? el.checkVisibility({ visibilityProperty: true }) : (el as HTMLElement).offsetParent !== null);

export function flash(els: Element[], color?: string) {
  if (!els.length) return;
  els[0].scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  for (const el of els as HTMLElement[]) {
    el.classList.remove('flash');
    // Read once, so a second flash in a row starts the animation again.
    void el.offsetWidth;
    if (color) el.style.setProperty('--flash', color);
    else el.style.removeProperty('--flash');
    el.classList.add('flash');
    window.setTimeout(() => el.classList.remove('flash'), 2200);
  }
}

/** The thing may not be on the screen yet (its day is still opening): wait for it a little, then frame it. */
export function flashWhenReady(selector: string, color?: string, settle = 260) {
  let tries = 0;
  const look = () => {
    const els = [...document.querySelectorAll(selector)].filter(shown);
    if (els.length) return void window.setTimeout(() => flash([...document.querySelectorAll(selector)].filter(shown), color), settle);
    if (++tries < 25) window.setTimeout(look, 80);
  };
  look();
}
