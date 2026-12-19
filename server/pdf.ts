/**
 * A trip's pages as a PDF file. The browser that is already on the computer (Edge or Chrome) lays them out
 * without a window, so Hebrew, fonts and colours come out just as they look on the screen.
 * The page gets no scripts and may load nothing but the app's font: its pictures are already inside it.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const roots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter((r): r is string => Boolean(r));
const CANDIDATES = [
  ...roots.map((r) => path.join(r, 'Microsoft/Edge/Application/msedge.exe')),
  ...roots.map((r) => path.join(r, 'Google/Chrome/Application/chrome.exe')),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
];
const FONT = 'https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;500;600;700;800&display=swap';
const POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src data: https://fonts.gstatic.com";
/** A file takes a few seconds. Now and then the browser hangs as it starts: it is closed and started once more. */
const LIMITS_MS = [25_000, 60_000];

export class NoBrowser extends Error {}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function print(html: string, css: string, title: string, limit: number): Promise<Buffer> {
  const browser = CANDIDATES.find((c) => existsSync(c));
  if (!browser) throw new NoBrowser('no browser');
  const dir = await mkdtemp(path.join(tmpdir(), 'autoroute-pdf-'));
  try {
    const page = path.join(dir, 'trip.html');
    const out = path.join(dir, 'trip.pdf');
    await writeFile(
      page,
      `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><title>${escape(title)}</title><link rel="stylesheet" href="${FONT}"><style>${css.replace(/<\/style/gi, '')}</style></head><body>${html}</body></html>`,
    );
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--disable-extensions',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${path.join(dir, 'profile')}`,
      '--no-pdf-header-footer',
      `--print-to-pdf=${out}`,
      pathToFileURL(page).href,
    ];
    await new Promise<void>((done, fail) => {
      const child = spawn(browser, args, { stdio: 'ignore', windowsHide: true });
      const timer = setTimeout(() => {
        child.kill();
        // Finished writing but did not close by itself: the file is good.
        void readFile(out).then(
          (f) => (f.subarray(-1024).includes('%%EOF') ? done() : fail(new Error('timeout'))),
          () => fail(new Error('timeout')),
        );
      }, limit);
      child.on('error', (err) => {
        clearTimeout(timer);
        fail(err);
      });
      child.on('exit', () => {
        clearTimeout(timer);
        done();
      });
    });
    return await readFile(out);
  } finally {
    // The browser may still hold its profile for a moment after it closed.
    await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }).catch(() => undefined);
  }
}

// One at a time: each one is a whole browser.
let line: Promise<unknown> = Promise.resolve();
export function makePdf(html: string, css: string, title: string): Promise<Buffer> {
  const mine = line.then(() =>
    print(html, css, title, LIMITS_MS[0]).catch((err) => {
      if (err instanceof NoBrowser) throw err;
      console.warn('pdf: once more after', err instanceof Error ? err.message : err);
      return print(html, css, title, LIMITS_MS[1]);
    }),
  );
  line = mine.catch(() => undefined);
  return mine;
}
