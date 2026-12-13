// Live update hub shared by the Vite dev/preview server and the production server.
// Plain JS so both vite.config.ts and server.js can import it. The instance lives on
// globalThis so SvelteKit server code can broadcast without importing `ws`.
import { WebSocketServer } from 'ws';

export const LIVE_PATH = '/ws';
const KEY = Symbol.for('satis-inc.live');

/** @returns {{ wss: WebSocketServer, broadcast: (msg: object) => void }} */
function getHub() {
	const g = /** @type {any} */ (globalThis);
	if (g[KEY]) return g[KEY];

	const wss = new WebSocketServer({ noServer: true });

	/** @param {object} msg */
	const broadcast = (msg) => {
		const data = JSON.stringify(msg);
		for (const client of wss.clients) {
			if (client.readyState === client.OPEN) client.send(data);
		}
	};

	const presence = () => broadcast({ type: 'presence', clients: wss.clients.size });

	wss.on('connection', (socket) => {
		presence();
		socket.on('close', presence);
		socket.on('error', () => socket.terminate());
	});

	// Drop dead connections so the presence count stays accurate.
	const alive = new WeakSet();
	wss.on('connection', (socket) => {
		alive.add(socket);
		socket.on('pong', () => alive.add(socket));
	});
	setInterval(() => {
		for (const socket of wss.clients) {
			if (!alive.has(socket)) socket.terminate();
			else {
				alive.delete(socket);
				socket.ping();
			}
		}
	}, 30_000).unref();

	return (g[KEY] = { wss, broadcast });
}

/**
 * Handle WebSocket upgrades on LIVE_PATH; other upgrades (e.g. Vite HMR) are left alone.
 * @param {import('node:http').Server} httpServer
 */
export function attachLive(httpServer) {
	const { wss } = getHub();
	httpServer.on('upgrade', (req, socket, head) => {
		const { pathname } = new URL(req.url ?? '/', 'http://localhost');
		if (pathname !== LIVE_PATH) return;
		wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
	});
}

/** @param {object} msg */
export function broadcast(msg) {
	getHub().broadcast(msg);
}
