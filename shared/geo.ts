export interface LatLng {
  lat: number;
  lng: number;
}

/** Is the point inside the shape? The shape is a ring of [lng, lat] corners, open or closed. */
export function insideShape(p: LatLng, shape: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [xi, yi] = shape[i];
    const [xj, yj] = shape[j];
    if (yi > p.lat !== yj > p.lat && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The box around a shape, its middle, and how far its farthest corner is from the middle. */
export function shapeBox(shape: number[][]) {
  const lngs = shape.map((c) => c[0]);
  const lats = shape.map((c) => c[1]);
  const box = { north: Math.max(...lats), south: Math.min(...lats), east: Math.max(...lngs), west: Math.min(...lngs) };
  const mid = { lat: (box.north + box.south) / 2, lng: (box.east + box.west) / 2 };
  return { ...box, mid, radiusKm: Math.max(...shape.map(([lng, lat]) => haversineKm(mid, { lat, lng }))) };
}

/** Straight-line distance in km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
