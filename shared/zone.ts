import tzlookup from 'tz-lookup';

/** The border from the Gulf of Eilat up to the Sea of Galilee, as [lat, lng]: west of it the clock is Israel's. */
const BORDER: [number, number][] = [[29.45, 34.97], [29.55, 34.978], [29.75, 35.02], [29.9, 35.08], [30.1, 35.13], [30.35, 35.17], [30.6, 35.21], [30.8, 35.29], [31, 35.42], [31.5, 35.48], [31.8, 35.55], [32.3, 35.57], [32.72, 35.65]];

/**
 * The time zone of a point. The lookup table is coarse, and along the Arava it answers with the clock of the
 * wrong side (Jordan's in Eilat, Israel's in Petra), an hour off in winter: there the border itself decides.
 */
export function zoneOf(lat: number, lng: number): string {
  const zone = tzlookup(lat, lng);
  if (zone === 'Asia/Amman' || zone === 'Asia/Jerusalem') {
    const i = BORDER.findIndex((p) => p[0] >= lat);
    if (i > 0) {
      const [a, b] = [BORDER[i - 1], BORDER[i]];
      const line = a[1] + ((b[1] - a[1]) * (lat - a[0])) / (b[0] - a[0]);
      // A little over the line still counts: the places asked about may be rounded.
      if (zone === 'Asia/Amman' && lng <= line + 0.02) return 'Asia/Jerusalem';
      if (zone === 'Asia/Jerusalem' && lng > line + 0.05) return 'Asia/Amman';
    }
  }
  return zone;
}
