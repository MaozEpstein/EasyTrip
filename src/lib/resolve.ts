/** What the server could make of a link, an address or a name of a place to sleep in. */
export interface FoundLodging {
  name: string | null;
  url: string | null;
  lat: number | null;
  lng: number | null;
  streetLevel?: boolean;
  imageUrl: string | null;
  /** The address the page of the place gives. */
  address?: string | null;
  kind: 'apartment' | null;
}

/** null = the lookup itself failed (no answer), which is different from "not found on the map". */
export async function findLodging(q: string, near: string | null, anchor: { lat: number | null; lng: number | null } | null): Promise<FoundLodging | null> {
  const query = new URLSearchParams({ q });
  if (near) query.set('near', near);
  if (anchor?.lat != null && anchor.lng != null) {
    query.set('lat', String(anchor.lat));
    query.set('lng', String(anchor.lng));
  }
  try {
    const res = await fetch(`/api/lodging/resolve?${query}`);
    return res.ok ? ((await res.json()) as FoundLodging) : null;
  } catch {
    return null;
  }
}
