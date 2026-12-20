import { Suspense, lazy } from 'react';

// The map library is the heaviest part of the app: it loads when a board is opened, not on the welcome page.
const Map = lazy(() => import('./MapView').then((m) => ({ default: m.MapView })));

export function MapView() {
  return (
    <Suspense fallback={<div className="grid h-full w-full place-items-center rounded-3xl bg-sand-100 text-[13px] text-ink-400">טוען את המפה…</div>}>
      <Map />
    </Suspense>
  );
}
