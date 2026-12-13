import type { Handle } from '@sveltejs/kit/hooks';
import { broadcast } from '#lib/server/live.ts';

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	const { method } = event.request;
	if (method !== 'GET' && method !== 'HEAD' && response.status < 400) {
		broadcast({ type: 'changed' });
	}
	return response;
};
