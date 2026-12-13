import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, type Plugin } from 'vite';
import type { Server } from 'node:http';
import { attachLive } from './live-server.js';

/** Serves the live update WebSocket on the dev and preview servers. */
const live = (): Plugin => ({
	name: 'satis-live',
	configureServer(server) {
		if (server.httpServer) attachLive(server.httpServer as Server);
	},
	configurePreviewServer(server) {
		attachLive(server.httpServer as Server);
	}
});

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter()
		}),
		live()
	]
});
