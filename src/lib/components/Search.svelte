<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Search } from '@lucide/svelte';
	import { KIND_LABEL } from '#lib/entities.ts';
	import { inspect } from '#lib/inspector.svelte.ts';
	import type { LayoutData } from '../../routes/$types';

	interface Result {
		label: string;
		hint: string;
		run: () => void;
	}

	let data = $derived(page.data as LayoutData);
	let open = $state(false);
	let query = $state('');
	let index = $state(0);
	let input = $state<HTMLInputElement>();

	const PAGES = [
		['Overview', '/'],
		['World', '/world'],
		['Logistics graph', '/graph'],
		['World map', '/map'],
		['Trains', '/trains'],
		['Drones', '/drones']
	];

	let results = $derived.by((): Result[] => {
		const q = query.trim().toLowerCase();
		const match = (...s: string[]) => !q || s.join(' ').toLowerCase().includes(q);
		return [
			...data.entities
				.filter((e) =>
					match(
						e.name,
						e.summary,
						e.location,
						...e.inputs.map((p) => p.item),
						...e.outputs.map((p) => p.item)
					)
				)
				// Name matches first.
				.sort(
					(a, b) =>
						Number(!a.name.toLowerCase().includes(q)) - Number(!b.name.toLowerCase().includes(q))
				)
				.map((e) => ({
					label: e.name,
					hint: KIND_LABEL[e.kind],
					run: () => inspect(e.id)
				})),
			...data.stations
				.filter((s) => match(s.name, 'station'))
				.map((s) => ({ label: s.name, hint: 'Train station', run: () => goto('/trains') })),
			...data.ports
				.filter((p) => match(p.name, 'drone port'))
				.map((p) => ({ label: p.name, hint: 'Drone port', run: () => goto('/drones') })),
			...PAGES.filter(([label]) => match(label)).map(([label, href]) => ({
				label,
				hint: 'Page',
				run: () => goto(href)
			}))
		].slice(0, 12);
	});

	function show() {
		open = true;
		query = '';
		index = 0;
		queueMicrotask(() => input?.focus());
	}

	function pick(r: Result | undefined) {
		if (!r) return;
		open = false;
		r.run();
	}

	function onkeydown(e: KeyboardEvent) {
		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			if (open) open = false;
			else show();
			return;
		}
		if (!open) return;
		if (e.key === 'Escape') open = false;
		else if (e.key === 'ArrowDown')
			(e.preventDefault(), (index = Math.min(index + 1, results.length - 1)));
		else if (e.key === 'ArrowUp') (e.preventDefault(), (index = Math.max(index - 1, 0)));
		else if (e.key === 'Enter') (e.preventDefault(), pick(results[index]));
	}

	// Render at <body> so the sidebar's stacking context doesn't hide it.
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
</script>

<svelte:window {onkeydown} />

<button class="trigger" onclick={show} title="Search">
	<Search size={16} />
	<span class="label-text">Search</span>
	<kbd class="label-text">{mac ? '⌘' : 'Ctrl'} K</kbd>
</button>

{#if open}
	<div class="bg" use:portal role="presentation" onclick={() => (open = false)}>
		<div
			class="box panel"
			role="dialog"
			aria-label="Search"
			onclick={(e) => e.stopPropagation()}
			onkeydown={() => {}}
			tabindex="-1"
		>
			<input
				bind:this={input}
				bind:value={query}
				oninput={() => (index = 0)}
				placeholder="Factories, plants, items, stations, pages"
			/>
			<ul>
				{#each results as r, i (r.hint + r.label + i)}
					<li>
						<button class:on={i === index} onmouseenter={() => (index = i)} onclick={() => pick(r)}>
							<span>{r.label}</span>
							<small>{r.hint}</small>
						</button>
					</li>
				{:else}
					<li class="none">No matches</li>
				{/each}
			</ul>
		</div>
	</div>
{/if}

<style>
	.trigger {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin: 0.6rem 0.8rem 0.2rem;
		padding: 0.45rem 0.6rem;
		background: var(--bg);
		border: 1px solid var(--line);
		color: var(--muted);
		font: inherit;
		font-size: 0.9rem;
		cursor: pointer;
	}
	.trigger:hover {
		color: var(--text);
		border-color: var(--orange);
	}
	kbd {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 0.7rem;
		border: 1px solid var(--line);
		padding: 0 4px;
	}
	.bg {
		position: fixed;
		inset: 0;
		z-index: 2000;
		background: rgba(0, 0, 0, 0.55);
		display: flex;
		justify-content: center;
		align-items: flex-start;
		padding-top: 12vh;
	}
	.box {
		width: min(560px, 92vw);
	}
	input {
		width: 100%;
		font-size: 1.05rem;
		padding: 0.8rem 1rem;
		border: 0;
		border-bottom: 1px solid var(--line);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0.3rem 0;
		max-height: 50vh;
		overflow-y: auto;
	}
	li button {
		display: flex;
		width: 100%;
		align-items: baseline;
		gap: 0.6rem;
		padding: 0.45rem 1rem;
		background: none;
		border: 0;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	li button.on {
		background: var(--orange-glow);
		box-shadow: inset 3px 0 var(--orange);
	}
	small {
		margin-left: auto;
		color: var(--muted);
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.none {
		padding: 0.6rem 1rem;
		color: var(--muted);
	}
</style>
