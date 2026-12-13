import { error } from '@sveltejs/kit';
import { WIKI_MAP_URL } from '#lib/map.ts';
import type { RequestHandler } from './$types';

// Fetched from the wiki once per server start.
let cached: Promise<ArrayBuffer> | null = null;

async function load() {
	const res = await fetch(WIKI_MAP_URL);
	if (!res.ok) throw new Error(`Wiki map: ${res.status}`);
	return res.arrayBuffer();
}

export const GET: RequestHandler = async () => {
	cached ??= load().catch((e) => {
		cached = null;
		throw e;
	});
	try {
		return new Response(await cached, {
			headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=86400' }
		});
	} catch {
		error(502, 'World map unavailable');
	}
};
