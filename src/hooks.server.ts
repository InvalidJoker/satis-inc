import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { broadcast } from '#lib/server/live.ts';

// Old list pages now live in /world.
const MOVED: Record<string, string> = {
	'/factories': '/world?kind=factory',
	'/power': '/world?kind=power',
	'/nuclear': '/world?kind=nuclear'
};

export const handle: Handle = async ({ event, resolve }) => {
	const moved = MOVED[event.url.pathname];
	if (moved && event.request.method === 'GET') redirect(308, moved);
	const response = await resolve(event);
	const { method } = event.request;
	if (method !== 'GET' && method !== 'HEAD' && response.status < 400) {
		broadcast({ type: 'changed' });
	}
	return response;
};
