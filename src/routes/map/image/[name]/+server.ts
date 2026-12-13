import { error } from '@sveltejs/kit';
import { readMapImage } from '#lib/server/map-image.ts';
import type { RequestHandler } from './$types';

/** Serve the locally stored map image. */
export const GET: RequestHandler = async ({ params }) => {
	const img = await readMapImage(params.name);
	if (!img) error(404, 'Map image not found');
	return new Response(new Uint8Array(img.body), {
		headers: { 'content-type': img.type, 'cache-control': 'public, max-age=31536000, immutable' }
	});
};
