import type * as Leaflet from 'leaflet';
import { fromLatLng, type MapBounds } from '#lib/map.ts';

/**
 * Show one large image as 256 px canvas tiles cut on demand. Leaflet's ImageOverlay scales the
 * whole image during zoom (up to ~12,000 px wide), which makes zooming stutter; tiles only draw
 * what is visible at screen resolution. Works without CORS: a tainted canvas still displays.
 */
export function imageTileLayer(
	L: typeof Leaflet,
	map: Leaflet.Map,
	url: string,
	b: MapBounds,
	latLngBounds: Leaflet.LatLngBoundsExpression,
	onError: () => void
): Leaflet.GridLayer {
	const img = new Image();
	img.decoding = 'async';
	const ready = new Promise<void>((resolve, reject) => {
		img.onload = () => resolve();
		img.onerror = () => reject(new Error(`Could not load ${url}`));
	});
	img.src = url;
	ready.catch(onError);

	const Tiles: new (options: Leaflet.GridLayerOptions) => Leaflet.GridLayer = L.GridLayer.extend({
		createTile(coords: Leaflet.Coords, done: Leaflet.DoneCallback) {
			const size = (this as Leaflet.GridLayer).getTileSize();
			const tile = document.createElement('canvas');
			tile.width = size.x;
			tile.height = size.y;
			ready.then(
				() => {
					// Tile corners in world units, then in image pixels.
					const nw = map.unproject(L.point(coords.x * size.x, coords.y * size.y), coords.z);
					const se = map.unproject(
						L.point((coords.x + 1) * size.x, (coords.y + 1) * size.y),
						coords.z
					);
					const a = fromLatLng(nw.lat, nw.lng);
					const c = fromLatLng(se.lat, se.lng);
					const W = img.naturalWidth;
					const H = img.naturalHeight;
					const sx = ((a.x - b.xMin) / (b.xMax - b.xMin)) * W;
					const sy = ((a.y - b.yMin) / (b.yMax - b.yMin)) * H;
					const sw = ((c.x - a.x) / (b.xMax - b.xMin)) * W;
					const sh = ((c.y - a.y) / (b.yMax - b.yMin)) * H;
					// Clip the source rectangle to the image and scale the destination to match.
					const x0 = Math.max(0, sx);
					const y0 = Math.max(0, sy);
					const x1 = Math.min(W, sx + sw);
					const y1 = Math.min(H, sy + sh);
					if (x1 > x0 && y1 > y0) {
						const ctx = tile.getContext('2d')!;
						ctx.imageSmoothingQuality = 'high';
						ctx.drawImage(
							img,
							x0,
							y0,
							x1 - x0,
							y1 - y0,
							((x0 - sx) / sw) * size.x,
							((y0 - sy) / sh) * size.y,
							((x1 - x0) / sw) * size.x,
							((y1 - y0) / sh) * size.y
						);
					}
					done(undefined, tile);
				},
				(e: Error) => done(e, tile)
			);
			return tile;
		}
	});

	return new Tiles({
		bounds: L.latLngBounds(latLngBounds as Leaflet.LatLngBoundsLiteral),
		updateWhenZooming: false,
		keepBuffer: 4,
		noWrap: true,
		zIndex: 0
	});
}
