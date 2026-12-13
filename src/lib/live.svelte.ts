import { invalidateAll } from '$app/navigation';

/** Connection state of the live update socket, shown in the sidebar. */
export const live = $state({ connected: false, clients: 0 });

/** Connect to the live update socket; reloads page data when another browser changes something. */
export function connectLive(): () => void {
	let socket: WebSocket | null = null;
	let retry = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let pending: ReturnType<typeof setTimeout> | undefined;
	let closed = false;
	let everConnected = false;

	const open = () => {
		const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
		socket = new WebSocket(`${proto}//${location.host}/ws`);
		socket.onopen = () => {
			retry = 0;
			live.connected = true;
			// Catch up on anything missed while disconnected.
			if (everConnected) invalidateAll();
			everConnected = true;
		};
		socket.onmessage = (e) => {
			const msg = JSON.parse(e.data);
			if (msg.type === 'presence') live.clients = msg.clients;
			if (msg.type === 'changed') {
				// Several actions can land at once; reload once.
				clearTimeout(pending);
				pending = setTimeout(() => invalidateAll(), 120);
			}
		};
		socket.onclose = () => {
			live.connected = false;
			if (closed) return;
			timer = setTimeout(open, Math.min(10_000, 500 * 2 ** retry++));
		};
	};
	open();

	return () => {
		closed = true;
		clearTimeout(timer);
		clearTimeout(pending);
		socket?.close();
	};
}
