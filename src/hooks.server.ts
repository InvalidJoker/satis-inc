import type { Handle } from '@sveltejs/kit/hooks';

const LIVE = Symbol.for('satis-inc.live');

/** Tell every connected browser to reload its data after a successful change. */
function notify(path: string) {
	const hub = (globalThis as Record<symbol, { broadcast(msg: object): void } | undefined>)[LIVE];
	hub?.broadcast({ type: 'changed', path, at: Date.now() });
}

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	if (event.request.method !== 'GET' && event.request.method !== 'HEAD' && response.status < 400) {
		notify(event.url.pathname);
	}
	return response;
};
