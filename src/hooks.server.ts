import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { broadcast } from '#lib/server/live.ts';

// Old list pages now live in /world.
const MOVED: Record<string, string> = {
	'/factories': '/world?kind=factory',
	'/power': '/world?kind=power'
};

export const handle: Handle = async ({ event, resolve }) => {
	// One nuclear plant now: old /nuclear/<id> links go to /nuclear.
	const moved =
		MOVED[event.url.pathname] ?? (event.url.pathname.startsWith('/nuclear/') ? '/nuclear' : null);
	if (moved && event.request.method === 'GET') redirect(308, moved);
	const response = await resolve(event);
	const { method } = event.request;
	if (method !== 'GET' && method !== 'HEAD' && response.status < 400) {
		broadcast({ type: 'changed' });
	}
	return response;
};
