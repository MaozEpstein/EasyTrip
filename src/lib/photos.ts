import { useEffect } from 'react';
import type { Trip } from '../../shared/types';
import { useApp } from '../store';

/** Hands a photo to the server for keeping. null when the server is not there: the photo then stays in this browser. */
export async function storePhoto(dataUrl: string): Promise<string | null> {
  try {
    const res = await fetch('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }) });
    const url = res.ok ? ((await res.json()) as { url?: string | null }).url : null;
    return typeof url === 'string' ? url : null;
  } catch {
    return null;
  }
}

const moving = new Set<string>();

/** Photos added before the server kept them live inside the browser's saved trip: move them over, once. */
export function usePhotoMove(trip: Trip) {
  const local = Object.values(trip.stays).filter((s) => s.imageUrl?.startsWith('data:image/jpeg'));
  const key = local.map((s) => s.id).join();
  useEffect(() => {
    for (const stay of local) {
      if (moving.has(stay.id)) continue;
      moving.add(stay.id);
      const before = stay.imageUrl!;
      void storePhoto(before).then((url) => {
        // Only if the photo was not replaced in the meantime.
        if (url && useApp.getState().trip.stays[stay.id]?.imageUrl === before) {
          useApp.getState().dispatch({ type: 'update_stay', stayId: stay.id, patch: { imageUrl: url } }, true);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
