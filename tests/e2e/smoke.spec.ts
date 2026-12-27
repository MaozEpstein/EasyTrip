import { expect, test, type Page } from '@playwright/test';

/** Every error the page throws or logs, except the outside world being unreachable (map tiles, weather, photos). */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => /workers were terminated/.test(e.message) || errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    if (/Failed to load resource|net::ERR|ERR_|tile|AbortError|Failed to fetch|NetworkError/i.test(text)) return;
    errors.push(`console: ${text}`);
  });
  return errors;
}

/** Opens the app with a ready-made example trip saved as the user's own. */
async function openExample(page: Page, example: string, extra: Record<string, unknown> = {}, edit?: (t: Record<string, any>) => void) {
  await page.goto('/src/index.css');
  await page.evaluate(
    async ({ example, extra, editSrc }) => {
      const e = await (await fetch('/api/examples/' + example)).json();
      const t = e.trip;
      const start = new Date(Date.now() + 120 * 86400_000).toISOString().slice(0, 10);
      t.startDate = start;
      t.startMonth = null;
      const add = (n: number) => new Date(Date.parse(start + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
      if (t.flights) {
        t.flights.out.date = add(0);
        t.flights.back.date = add(t.daysCount - 1);
      }
      if (editSrc) new Function('t', editSrc)(t);
      localStorage.clear();
      localStorage.setItem('autoroute-v1', JSON.stringify({ state: { trip: t, started: true, ...extra }, version: 2 }));
    },
    { example, extra, editSrc: edit ? `(${edit.toString()})(t)` : null },
  );
  await page.goto('/');
}

test('a first visit shows the start screen and no error', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await expect(page.locator('body')).not.toBeEmpty();
  await expect(page.locator('#root')).toContainText(/\S/);
  expect(errors).toEqual([]);
});

test('an example trip opens in every stage without an error', async ({ page, isMobile }) => {
  const errors = watchErrors(page);
  await openExample(page, 'budapest-friends-packed');
  await expect(page.locator('#root')).toContainText('בודפשט');
  const nav = page.locator('nav[aria-label="חלקי האפליקציה"] button');
  if (isMobile) {
    const n = await nav.count();
    expect(n).toBeGreaterThan(1);
    for (let i = 0; i < n; i++) {
      await nav.nth(i).click();
      await page.waitForTimeout(400);
    }
  } else {
    // the stepper of the stages on a computer
    const steps = page.locator('header button, nav button');
    expect(await steps.count()).toBeGreaterThan(3);
  }
  expect(errors).toEqual([]);
});

test('search finds a stop by its name', async ({ page }) => {
  const errors = watchErrors(page);
  await openExample(page, 'budapest-friends-packed');
  await page.locator('button[aria-label="חיפוש בטיול"]').first().click();
  const box = page.locator('[role=dialog] input');
  await expect(box).toBeVisible();
  await box.fill('גשר');
  await expect(page.locator('[role=dialog] section button').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role=dialog]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the budget: open, write an expense, see it, remove it', async ({ page }) => {
  const errors = watchErrors(page);
  await openExample(page, 'budapest-friends-packed', {}, (t) => {
    t.stage = 'summary';
  });
  await page.getByRole('button', { name: /כמה זה יעלה בערך/ }).click();
  const win = page.locator('[role=dialog][aria-label="תקציב הטיול"]');
  await expect(win).toBeVisible();
  const info = win.getByRole('button', { name: /איך חושב/ }).first();
  await info.click();
  await expect(info).toHaveAttribute('aria-expanded', 'true');
  await expect(win.locator('ul.bg-sand-100').first()).toBeVisible();
  await info.click();
  await expect(win.locator('ul.bg-sand-100')).toHaveCount(0);
  await win.getByRole('tab', { name: /שולם בפועל/ }).click();
  await win.getByLabel('שם ההוצאה').fill('מונית מהשדה');
  await win.getByLabel('סכום').fill('28');
  await win.getByRole('button', { name: /רשום|הוסף/ }).last().click();
  await expect(win).toContainText('מונית מהשדה');
  await win.getByRole('button', { name: /מחק: מונית מהשדה/ }).click();
  await win.getByRole('button', { name: /מחיקה סופית: מונית מהשדה/ }).click();
  await expect(win).not.toContainText('מונית מהשדה');
  await page.keyboard.press('Escape');
  await expect(win).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('trip mode on the day screen shows the day and its expenses card', async ({ page }) => {
  test.skip(!test.info().project.use.isMobile, 'trip mode is the phone screen');
  const errors = watchErrors(page);
  await openExample(page, 'budapest-friends-packed', { tripMode: { day: 1, done: [] } }, (t) => {
    const today = new Date().toISOString().slice(0, 10);
    t.startDate = today;
    if (t.flights) {
      t.flights.out.date = today;
      t.flights.back.date = new Date(Date.now() + (t.daysCount - 1) * 86400_000).toISOString().slice(0, 10);
    }
  });
  await expect(page.locator('#root')).toContainText(/יום 1|היום/);
  await page.locator('.scroll-soft.overflow-y-auto').first().evaluate((el) => el.scrollTo(0, 99999));
  await expect(page.getByRole('button', { name: /כל התקציב/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a broken saved budget does not stop the app from opening', async ({ page }) => {
  const errors = watchErrors(page);
  await openExample(page, 'vienna-hungary-family', {}, (t) => {
    t.budget = { currency: 'XXX', ceiling: 'a lot', figures: { food: 'x', nonsense: 5 }, expenses: [null, { title: 7 }, { id: 'a', title: 'ok', amount: -5, currency: 'JPY', kind: '??', day: 99 }] };
    t.stage = 'summary';
  });
  await expect(page.locator('#root')).toContainText('וינה');
  await page.getByRole('button', { name: /כמה זה יעלה בערך|התקציב/ }).first().click();
  await expect(page.locator('[role=dialog]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('versions: the Georgia examples share one card, and an open version lists its siblings', async ({ page }) => {
  const errors = watchErrors(page);
  await openExample(page, 'georgia-family-bakuriani');
  const chip = page.locator('button[title^="גרסאות של"]');
  await expect(chip).toBeVisible();
  await chip.click();
  const menu = page.locator('[role=menu]').filter({ hasText: 'גרסאות של' });
  await expect(menu).toContainText('שירה גפן, טיול מלא');
  await expect(menu).toContainText('שירה גפן, שלד');
  await expect(menu.getByRole('menuitem', { name: /סיכום הטיול האמיתי/ })).toBeVisible();
  await menu.getByRole('menuitem', { name: /השוואה בין הגרסאות/ }).click();
  await expect(menu.getByRole('button', { name: /הצג את ההשוואה/ })).toBeEnabled();
  await menu.getByRole('button', { name: /חזרה/ }).click();
  await menu.getByRole('menuitem', { name: /שירה גפן, שלד/ }).click();
  await expect(chip).toContainText('שירה גפן, שלד');
  expect(errors).toEqual([]);
});

test('versions: the comparison opens on the screen, with the file one button away', async ({ page }) => {
  const errors = watchErrors(page);
  await openExample(page, 'georgia-family-bakuriani');
  await page.locator('button[title^="גרסאות של"]').click();
  await page.getByRole('menuitem', { name: /השוואה בין הגרסאות/ }).click();
  await page.getByRole('button', { name: /הצג את ההשוואה/ }).click();
  const win = page.locator('[role=dialog][aria-label="השוואה בין גרסאות"]');
  await expect(win).toBeVisible();
  await expect(win).toContainText('המסלולים על המפה');
  await expect(win).toContainText('במספרים');
  await expect(win).toContainText('יום אחרי יום');
  await expect(win.locator('button:has-text("PDF")')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(win).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('"we are late" on the trip day screen: opens, answers for a late hour, applies and undoes', async ({ page }) => {
  test.skip(!test.info().project.use.isMobile, 'trip mode is the phone screen');
  const errors = watchErrors(page);
  await openExample(page, 'budapest-friends-packed', { tripMode: { day: 2, done: [] } });
  const card = page.getByRole('button', { name: /אנחנו מאחרים/ });
  await card.scrollIntoViewIfNeeded();
  await card.click();
  const panel = page.getByRole('region', { name: 'אנחנו מאחרים' });
  await expect(panel).toBeVisible();
  await panel.locator('input[type=time]').fill('16:00');
  await expect(panel).toContainText(/לא הכול נכנס/);
  await panel.getByRole('button', { name: /להעביר|לסדר מחדש/ }).click();
  await expect(panel).toContainText('ההצעה הוחלה');
  await panel.getByRole('button', { name: 'ביטול' }).click();
  await expect(panel).not.toContainText('ההצעה הוחלה');
  expect(errors).toEqual([]);
});

test('a broken screen shows the recovery page, and "restore the trip" brings the trip back', async ({ page }) => {
  await openExample(page, 'budapest-friends-packed', { tripMode: { day: 1, done: 5 } });
  await expect(page.getByRole('alert')).toContainText('משהו השתבש');
  await page.getByRole('button', { name: 'שחזר את הטיול' }).click();
  await expect(page.locator('#root')).toContainText('בודפשט');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('importing booking confirmations: paste two, read them, tick, add, and the trip holds them', async ({ page }) => {
  const errors = watchErrors(page);
  const day = (n: number) => new Date(Date.parse('2027-06-14T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  await page.route('**/api/bookings/extract', async (route) => {
    const body = route.request().postDataJSON() as { docs: string[] };
    const blank = { status: 'confirmed', end: { date: null, time: null }, from: null, to: null, address: null, reference: null, provider: null, flight: null, travellers: null, price: null, notes: null, doc: 0 };
    await route.fulfill({
      json: {
        items: [
          { ...blank, kind: 'activity', title: 'שייט על הדנובה', start: { date: day(1), time: '20:00' }, reference: 'CR-77' },
          { ...blank, kind: 'car', title: 'Hertz, בודפשט', start: { date: day(0), time: '10:00' }, doc: 1 },
        ],
        warnings: body.docs.length === 2 ? ['בדיקה: נקראו שני מסמכים.'] : [],
        removed: [],
        merged: 0,
      },
    });
  });
  await openExample(page, 'budapest-friends-packed', {}, (t) => {
    t.startDate = '2027-06-14';
    t.stage = 'summary';
  });
  await page.getByRole('button', { name: /ייבוא (מאישורי )?הזמנות|ייבוא מאישורי הזמנה/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'ייבוא מאישורי הזמנה' });
  await expect(dialog).toBeVisible();
  const box = dialog.getByLabel('הדבקת אישור הזמנה');
  await box.fill('Confirmation one: Danube cruise 15 June 2027 20:00 ref CR-77, long enough text here');
  await dialog.getByRole('button', { name: 'הוספה כמסמך' }).click();
  await box.fill('Confirmation two: Hertz pick-up Budapest 14 June 2027 10:00, a second document');
  await dialog.getByRole('button', { name: 'הוספה כמסמך' }).click();
  await expect(dialog.getByRole('list', { name: 'מסמכים שנוספו' }).getByRole('listitem')).toHaveCount(2);
  await dialog.getByRole('button', { name: /קריאת 2 המסמכים/ }).click();
  await expect(dialog).toContainText('בדיקה: נקראו שני מסמכים.');
  const list = dialog.getByRole('list', { name: 'מה ייכנס לטיול' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await dialog.getByRole('checkbox', { name: 'Hertz, בודפשט' }).uncheck();
  await dialog.getByRole('button', { name: /הוספה לטיול \(1\)/ }).click();
  await expect(dialog).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('autoroute-v1')!).state.trip.logistics.map((l: { title: string; day: number | null }) => `${l.title}|${l.day}`));
  expect(saved).toContain('שייט על הדנובה|2');
  expect(saved.some((s: string) => s.startsWith('Hertz'))).toBe(false);
  expect(errors).toEqual([]);
});

test('the day can be shown as a timeline and back to a list (trip mode)', async ({ page }) => {
  test.skip(!test.info().project.use.isMobile, 'trip mode is the phone screen');
  const errors = watchErrors(page);
  await openExample(page, 'budapest-friends-packed', { tripMode: { day: 1, done: [] } });
  const group = page.getByRole('group', { name: 'תצוגת היום' }).first();
  await group.scrollIntoViewIfNeeded();
  await group.getByRole('button', { name: 'ציר זמן' }).click();
  await expect(page.getByTestId('day-timeline')).toBeVisible();
  await group.getByRole('button', { name: 'רשימה' }).click();
  await expect(page.getByTestId('day-timeline')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the PDF offers a weekly view chapter that draws the days side by side', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'the export window is checked on the computer screen');
  const errors = watchErrors(page);
  await openExample(page, 'budapest-friends-packed');
  await page.getByRole('button', { name: /^\d* ?סיכום$/ }).first().click();
  await page.getByRole('button', { name: 'ייצוא ל-PDF' }).click();
  const dlg = page.getByRole('dialog', { name: 'ייצוא ל-PDF' });
  await expect(dlg.getByRole('switch', { name: 'לו״ז שבועי בקובץ' })).toBeChecked();
  await expect(dlg.getByText('לו״ז שבועי').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('the weekly board: a stop is dragged to another day, its visit is lengthened, and both can be undone', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'dragging with the mouse is checked on the computer screen');
  const errors = watchErrors(page);
  await openExample(page, 'budapest-friends-packed');
  await page.getByRole('button', { name: /לוח שבועי/ }).first().click();
  const board = page.getByRole('dialog', { name: 'לוח שבועי' });
  await expect(board).toBeVisible();
  const first = board.getByTestId('week-col-1').locator('[data-testid^="week-stop-"]').first();
  const testid = (await first.getAttribute('data-testid'))!;
  const box = (await first.boundingBox())!;
  const col2 = (await board.getByTestId('week-col-2').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(col2.x + col2.width / 2, box.y + 40, { steps: 8 });
  await page.mouse.up();
  await expect(board.getByTestId('week-col-2').getByTestId(testid)).toBeVisible();
  await expect(page.getByRole('status').getByText(/יום 2, מקום/)).toBeVisible();
  await page.getByRole('status').getByRole('button', { name: 'ביטול' }).click();
  await expect(board.getByTestId('week-col-1').getByTestId(testid)).toBeVisible();
  // Lengthening a visit: the bottom edge pulled down by an hour.
  const handle = board.getByTestId(testid.replace('week-stop-', 'week-resize-'));
  const h = (await handle.boundingBox())!;
  const before = (await board.getByTestId(testid).boundingBox())!.height;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2 + 54, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await board.getByTestId(testid).boundingBox())!.height).toBeGreaterThan(before + 20);
  expect(errors).toEqual([]);
});

test('the weekly board on the phone: a long press and a pull moves a stop to another day', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch dragging is the phone screen');
  const errors = watchErrors(page);
  await openExample(page, 'budapest-friends-packed');
  await page.getByRole('button', { name: /^\d* ?אטרקציות$/ }).last().click();
  await page.getByRole('button', { name: /לוח שבועי/ }).first().click();
  const stop = page.getByTestId('week-col-1').locator('[data-testid^="week-stop-"]').first();
  const id = (await stop.getAttribute('data-testid'))!;
  await stop.scrollIntoViewIfNeeded();
  const b = (await stop.boundingBox())!;
  const c2 = (await page.getByTestId('week-col-2').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x0 = b.x + b.width / 2;
  const y0 = b.y + 14;
  const x1 = Math.min(c2.x + c2.width / 2, 380);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
  await page.waitForTimeout(450);
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y: y0 + 6 * i }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByTestId('week-col-2').getByTestId(id)).toBeVisible();
  expect(errors).toEqual([]);
});

test('the weekly board: optional places sit in their own column, marked with their day, and a card is dragged into a day', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'dragging with the mouse is checked on the computer screen');
  const errors = watchErrors(page);
  await openExample(page, 'georgia-family-bakuriani');
  await page.getByRole('button', { name: /לוח שבועי/ }).first().click();
  const optional = page.getByTestId('week-optional');
  await expect(optional).toContainText('ליום');
  const card = optional.locator('[data-testid^="week-card-"]').first();
  const id = (await card.getAttribute('data-testid'))!;
  const cb = (await card.boundingBox())!;
  const col = (await page.getByTestId('week-col-1').boundingBox())!;
  await page.mouse.move(cb.x + cb.width / 2, cb.y + 10);
  await page.mouse.down();
  await page.mouse.move(col.x + col.width / 2, col.y + 150, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByTestId('week-col-1').getByTestId(id.replace('week-card-', 'week-stop-'))).toBeVisible();
  await page.getByRole('status').getByRole('button', { name: 'ביטול' }).click();
  await expect(optional.getByTestId(id)).toBeVisible();
  expect(errors).toEqual([]);
});

test('the weekly board: a double click opens a cell with its details, and its visit can be edited there', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'a double click is checked on the computer screen');
  const errors = watchErrors(page);
  await openExample(page, 'budapest-friends-packed');
  await page.getByRole('button', { name: /לוח שבועי/ }).first().click();
  const board = page.getByRole('dialog', { name: 'לוח שבועי' });
  const first = board.getByTestId('week-col-1').locator('[data-testid^="week-stop-"]').first();
  await first.dblclick();
  const detail = page.getByTestId('week-detail');
  await expect(detail).toBeVisible();
  await expect(detail.getByText('עריכת זמנים')).toBeVisible();
  const input = detail.getByLabel('משך הביקור בדקות');
  const before = Number(await input.inputValue());
  await detail.getByRole('button', { name: 'יותר רבע שעה' }).click();
  await expect(input).toHaveValue(String(before + 15));
  await page.screenshot({ path: 'C:/Users/MaozEpstein/AppData/Local/Temp/claude/s/977735150482/scratchpad/tl/detail.png' });
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  await expect(board).toBeVisible();
  // A later start leaves free time before the stop, nothing else is needed.
  await board.getByTestId('week-col-2').locator('[data-testid^="week-stop-"]').nth(1).dblclick();
  const start = detail.getByLabel('שעת התחלה');
  const [h, m] = (await start.inputValue()).split(':').map(Number);
  const later = h * 60 + m + 30;
  await start.fill(`${String(Math.floor(later / 60)).padStart(2, '0')}:${String(later % 60).padStart(2, '0')}`);
  await start.blur();
  await expect(page.getByRole('status').getByText(/מרווח של 30 דק/)).toBeVisible();
  await expect(start).toHaveValue(`${String(Math.floor(later / 60)).padStart(2, '0')}:${String(later % 60).padStart(2, '0')}`);
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
});
