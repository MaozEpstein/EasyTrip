// Static demo build (GitHub Pages): there is no server, so the app's calls to /api are answered here, in the browser.
// The ready-made trips are real (built into demo/*.json by scripts/build-pages.ts); everything that needs a server
// (the AI chat, saving, live lookups) answers "not available", which the app already knows how to handle.
const BASE = import.meta.env.BASE_URL;
const NOTE = 'זו גרסת הדגמה: אפשר לפתוח את הטיולים המוכנים, לעבור בין השלבים ולהסתכל על המפה. הצ׳אט והשמירה זמינים בגרסה המלאה, כשמריצים את EasyTrip במחשב.';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function installDemo() {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return real(input, init);
    const route = url.pathname.slice('/api/'.length);
    const method = (init?.method ?? 'GET').toUpperCase();

    if (route === 'examples') return real(`${BASE}demo/examples.json`);
    if (route.startsWith('examples/')) return real(`${BASE}demo/examples/${encodeURIComponent(route.slice('examples/'.length))}.json`);
    if (route === 'health') return json({ ok: true, demo: true, providers: { gemini: true } });
    if (route === 'my-trips' && method === 'GET') return json([]);
    if (route === 'rates') return json(null);
    if (route === 'chat') return new Response(JSON.stringify({ type: 'error', message: NOTE }) + '\n', { headers: { 'content-type': 'application/x-ndjson' } });
    if (route === 'roads') {
      const pairs = (() => {
        try {
          return JSON.parse(String(init?.body ?? '{}')).pairs ?? [];
        } catch {
          return [];
        }
      })() as unknown[];
      return json({ roads: pairs.map(() => null) });
    }
    if (route === 'place/photos') return json({ found: {}, complete: false });
    if (route === 'place/photo') return json({ answered: false, imageUrl: null });
    if (route === 'place/details') return json({ details: null });
    if (route === 'place/resolve' || route === 'geocode') return json({ hit: null });
    if (route === 'area/outline') return json({ geometry: null });
    if (route === 'shabbat') return json({ spans: null });
    if (route === 'lodging/resolve') return json(null);
    if (route === 'fare-scout') return json({ error: 'no-login' }, 401);
    return json({ error: 'demo' }, route === 'my-trips' || route === 'photos' || route === 'pdf' ? 501 : 503);
  };

  // A small, closable note so nobody takes the demo for the whole app.
  const note = document.createElement('div');
  note.dir = 'rtl';
  note.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:99999;max-width:270px;background:#1b2333;color:#fff;font:500 12.5px/1.45 Heebo,system-ui,sans-serif;padding:8px 12px;border-radius:12px;box-shadow:0 4px 18px rgba(0,0,0,.25);display:flex;gap:10px;align-items:flex-start';
  const style = document.createElement('style');
  style.textContent = '@media (max-width:767px){#demo-note{bottom:84px!important}}';
  note.id = 'demo-note';
  note.innerHTML = '<span>גרסת הדגמה · הצ׳אט והשמירה זמינים בגרסה המלאה. <a href="https://github.com/MaozEpstein/EasyTrip" style="color:#7be0cf" target="_blank" rel="noopener">לקוד ולהרצה</a></span>';
  const close = document.createElement('button');
  close.textContent = '×';
  close.setAttribute('aria-label', 'סגירה');
  close.style.cssText = 'all:unset;cursor:pointer;font-size:16px;line-height:1;opacity:.7';
  close.onclick = () => note.remove();
  note.append(close);
  document.head.append(style);
  document.body.append(note);
}
