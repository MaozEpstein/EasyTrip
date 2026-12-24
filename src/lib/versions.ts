// Versions of one trip: saved trips and examples that share a family id. Switching opens a sibling; saving makes a copy.
import type { Trip, TripFamily } from '../../shared/types';
import { useApp } from '../store';

export interface Version {
  /** 'example' ids are file names; 'mine' ids are saved-trip ids. */
  kind: 'example' | 'mine';
  id: string;
  label: string;
  title: string;
}

const getList = async (url: string): Promise<{ id: string; title: string; family?: TripFamily | null }[]> => {
  try {
    const r = await fetch(url);
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
};

/** Every version of this family: the user's own saved ones first, then examples. */
export async function versionsOf(familyId: string): Promise<Version[]> {
  const [mine, examples] = await Promise.all([getList('/api/my-trips'), getList('/api/examples')]);
  const pick = (kind: Version['kind'], list: typeof mine): Version[] => list.filter((t) => t.family?.id === familyId).map((t) => ({ kind, id: t.id, label: t.family!.label, title: t.title }));
  return [...pick('mine', mine), ...pick('example', examples)];
}

/** Opens a version, replacing the trip on the board (the undo button brings the old one back). */
export async function openVersion(v: Version): Promise<boolean> {
  if (v.kind === 'example') {
    const r = await fetch(`/api/examples/${v.id}`);
    if (!r.ok) return false;
    useApp.getState().loadExample((await r.json()).trip);
    return true;
  }
  const r = await fetch(`/api/my-trips/${v.id}`);
  if (!r.ok) return false;
  const { trip, title } = await r.json();
  useApp.getState().openSaved(trip, { id: v.id, title });
  return true;
}

const put = async (id: string | undefined, title: string, trip: Trip) => {
  const r = await fetch('/api/my-trips', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, title, trip }) });
  if (!r.ok) throw new Error(r.status === 507 ? 'full' : 'failed');
  return (await r.json()) as { id: string; title: string };
};

/**
 * Keeps the trip as it is now and makes a copy of it as a new version, which then opens.
 * A trip that was not yet one of several becomes the first of them, under the label "הגרסה המקורית".
 */
export async function saveAsVersion(label: string): Promise<'ok' | 'full' | 'failed'> {
  const app = useApp.getState();
  const current = app.trip;
  const family: TripFamily = current.family ?? { id: `f-${Math.random().toString(36).slice(2, 10)}`, name: (current.title || current.destination || 'טיול').slice(0, 80), label: 'הגרסה המקורית' };
  try {
    const first: Trip = { ...current, family };
    const kept = await put(app.saved?.id, app.saved?.title ?? `${family.name} · ${family.label}`, first);
    const copy: Trip = { ...first, family: { ...family, label: label.trim().slice(0, 60) || 'גרסה חדשה' } };
    const made = await put(undefined, `${family.name} · ${copy.family!.label}`, copy);
    useApp.getState().setSaved({ id: kept.id, title: kept.title });
    useApp.getState().dispatch({ type: 'set_family', family });
    useApp.getState().openSaved(copy, { id: made.id, title: made.title });
    return 'ok';
  } catch (e) {
    return e instanceof Error && e.message === 'full' ? 'full' : 'failed';
  }
}

/** The trip of a version without opening it. */
export async function tripOfVersion(v: Version): Promise<Trip | null> {
  try {
    const r = await fetch(v.kind === 'example' ? `/api/examples/${v.id}` : `/api/my-trips/${v.id}`);
    return r.ok ? ((await r.json()).trip as Trip) : null;
  } catch {
    return null;
  }
}
