/** Map calibration: world bounds (Unreal cm) covered by the map image. */
export interface MapBounds {
	xMin: number;
	xMax: number;
	yMin: number;
	yMax: number;
}

/** Full map extent used by common in-game map extractions. */
export const DEFAULT_BOUNDS: MapBounds = {
	xMin: -324698.832031,
	xMax: 425301.832031,
	yMin: -375000,
	yMax: 375000
};

/** Top-down 1.0 world map (4096×4096), loaded from the Satisfactory wiki at runtime, not bundled. */
export const WIKI_MAP_URL = 'https://satisfactory.wiki.gg/images/World_map_v1.2.webp';

export interface MapSettings {
	image: string | null;
	bounds: MapBounds;
}

export const DEFAULT_MAP: MapSettings = { image: null, bounds: DEFAULT_BOUNDS };

/** World units per map unit; keeps Leaflet coordinates in a comfortable range. */
export const MAP_SCALE = 1000;

/** World (x east, y south) to Leaflet [lat, lng] in CRS.Simple. */
export const toLatLng = (x: number, y: number): [number, number] => [-y / MAP_SCALE, x / MAP_SCALE];
export const fromLatLng = (lat: number, lng: number) => ({
	x: lng * MAP_SCALE,
	y: -lat * MAP_SCALE
});
