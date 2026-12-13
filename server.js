// Production entry: the adapter-node handler plus the live update WebSocket.
// Build first with `pnpm build`, then run `pnpm start`.
import { createServer } from 'node:http';
import { handler } from './build/handler.js';
import { attachLive } from './live-server.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';

const server = createServer(handler);
attachLive(server);
server.listen(port, host, () => console.log(`Satis Inc listening on http://${host}:${port}`));
