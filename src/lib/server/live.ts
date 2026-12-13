const enc = new TextEncoder();

// On globalThis so dev HMR keeps open connections.
const g = globalThis as { [k: symbol]: Set<ReadableStreamDefaultController> };
const clients = (g[Symbol.for('satis-inc.live')] ??= new Set());

function send(c: ReadableStreamDefaultController, chunk: string) {
	try {
		c.enqueue(enc.encode(chunk));
	} catch {
		clients.delete(c);
	}
}

export function broadcast(msg: object) {
	const chunk = `data: ${JSON.stringify(msg)}\n\n`;
	for (const c of clients) send(c, chunk);
}

const presence = () => broadcast({ type: 'presence', clients: clients.size });

/** SSE stream; removed from the set when the client disconnects. */
export function subscribe(): ReadableStream {
	let ctrl: ReadableStreamDefaultController;
	let ping: ReturnType<typeof setInterval>;
	return new ReadableStream({
		start(c) {
			ctrl = c;
			clients.add(c);
			presence();
			// Keeps proxies from closing idle connections.
			ping = setInterval(() => send(c, ': ping\n\n'), 30_000);
		},
		cancel() {
			clearInterval(ping);
			clients.delete(ctrl);
			presence();
		}
	});
}
