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
