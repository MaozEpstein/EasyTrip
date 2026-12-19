import type { Map as MapLibre } from 'maplibre-gl';

/** Names on the map: Hebrew when there is one, then Latin script, then the local name. */
export function hebrewLabels(map: MapLibre) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol') continue;
    const field = JSON.stringify(layer.layout?.['text-field'] ?? '');
    if (!field.includes('name')) continue;
    map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:he'], ['get', 'name:latin'], ['get', 'name']]);
  }
}

/**
 * The regular map paints main roads in yellow and orange, which competes with the routes of the days.
 * Water, parks and names keep their colours; the roads step back.
 */
export function quietRoads(map: MapLibre) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'line' || !/motorway|trunk|primary|secondary|link/.test(layer.id)) continue;
    map.setPaintProperty(layer.id, 'line-color', layer.id.endsWith('casing') ? '#d9d2c4' : '#fffdf8');
  }
}
