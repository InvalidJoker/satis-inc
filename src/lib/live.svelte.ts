import { invalidateAll } from '$app/navigation';

export const live = $state({ connected: false, clients: 0 });

/** Reloads page data when any browser changes something. EventSource reconnects on its own. */
export function connectLive(): () => void {
	const source = new EventSource('/live');
	let pending: ReturnType<typeof setTimeout> | undefined;
	let opened = false;

	source.onopen = () => {
		live.connected = true;
		// Catch up after a reconnect.
		if (opened) invalidateAll();
		opened = true;
	};
	source.onerror = () => (live.connected = false);
	source.onmessage = (e) => {
		const msg = JSON.parse(e.data);
		if (msg.type === 'presence') live.clients = msg.clients;
		if (msg.type === 'changed') {
			// Debounce bursts of changes.
			clearTimeout(pending);
			pending = setTimeout(() => invalidateAll(), 120);
		}
	};

	return () => {
		clearTimeout(pending);
		source.close();
	};
}
