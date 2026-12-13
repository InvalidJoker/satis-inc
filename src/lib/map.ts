/** World bounds (Unreal cm) covered by the map image. */
export interface MapBounds {
	xMin: number;
	xMax: number;
	yMin: number;
	yMax: number;
}

/** Extent of the wiki world map. */
export const MAP_BOUNDS: MapBounds = {
	xMin: -324698.832031,
	xMax: 425301.832031,
	yMin: -375000,
	yMax: 375000
};

/** Wiki world map (4096×4096), proxied by `/map/world.webp`. */
export const WIKI_MAP_URL = 'https://satisfactory.wiki.gg/images/World_map_v1.2.webp';

/** World units per map unit. */
export const MAP_SCALE = 1000;

/** World (x east, y south) to Leaflet [lat, lng] in CRS.Simple. */
export const toLatLng = (x: number, y: number): [number, number] => [-y / MAP_SCALE, x / MAP_SCALE];
export const fromLatLng = (lat: number, lng: number) => ({
	x: lng * MAP_SCALE,
	y: -lat * MAP_SCALE
});
