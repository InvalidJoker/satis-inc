import { subscribe } from '#lib/server/live.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () =>
	new Response(subscribe(), {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-cache',
			'x-accel-buffering': 'no'
		}
	});
