<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { connectLive, live } from '#lib/live.svelte.ts';
	import { ITEMS, fmt } from '#lib/data/items.ts';
	import {
		ChevronsLeft,
		ChevronsRight,
		LayoutDashboard,
		List,
		Map as MapIcon,
		Network,
		TrainFront,
		Drone,
		Settings
	} from '@lucide/svelte';
	import Inspector from '#lib/components/Inspector.svelte';
	import Search from '#lib/components/Search.svelte';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const nav = [
		{ href: '/', label: 'Overview', icon: LayoutDashboard },
		{ href: '/world', label: 'World', icon: List },
		{ href: '/graph', label: 'Logistics graph', icon: Network },
		{ href: '/map', label: 'World map', icon: MapIcon },
		{ href: '/trains', label: 'Trains', icon: TrainFront },
		{ href: '/drones', label: 'Drones', icon: Drone },
		{ href: '/settings', label: 'Settings', icon: Settings }
	];

	// Editor pages belong to the World list.
	const active = (href: string) => {
		const path = page.url.pathname;
		if (href === '/') return path === '/';
		if (href === '/world') return /^\/(world|factories|power|nuclear)\b/.test(path);
		return path.startsWith(href);
	};

	onMount(connectLive);

	// Full-bleed pages.
	let full = $derived(['/map', '/graph'].some((p) => page.url.pathname.startsWith(p)));

	// Remembered per browser.
	let collapsed = $state(false);
	onMount(() => {
		collapsed = localStorage.getItem('satis-inc.sidebar') === 'collapsed';
	});
	function toggleSidebar() {
		collapsed = !collapsed;
		localStorage.setItem('satis-inc.sidebar', collapsed ? 'collapsed' : 'open');
	}

	let net = $derived(data.power.generated - data.power.consumed);
	let load = $derived(data.power.generated > 0 ? data.power.consumed / data.power.generated : 0);
</script>

<svelte:head>
	<link rel="icon" href="/favicon.svg" />
	<title>Satis Inc</title>
</svelte:head>

<datalist id="items">
	{#each ITEMS as item (item)}<option value={item}></option>{/each}
</datalist>

<div class="shell" class:collapsed>
	<aside>
		<a class="brand" href="/">
			<img class="logo" src="/favicon.svg" alt="" width="44" height="44" />
			<span>
				<strong>Satis Inc</strong>
				<small>World management terminal</small>
			</span>
		</a>
		<button
			class="collapse"
			onclick={toggleSidebar}
			title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
			aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
		>
			{#if collapsed}<ChevronsRight size={18} />{:else}<ChevronsLeft size={18} />{/if}
		</button>
		<Search />
		<nav>
			{#each nav as n (n.href)}
				<a href={n.href} class:active={active(n.href)} title={collapsed ? n.label : undefined}>
					<n.icon class="ico" size={18} strokeWidth={2} />
					<span class="label-text">{n.label}</span>
				</a>
			{/each}
		</nav>
		<div class="grid-power" title="Power grid: {fmt(net, 0)} MW headroom">
			<div class="label">Power grid</div>
			<div class="row between">
				<span class="muted">Produced</span><span class="num">
					{fmt(data.power.generated, 0)} MW
				</span>
			</div>
			<div class="row between">
				<span class="muted">Consumed</span><span class="num">{fmt(data.power.consumed, 0)} MW</span>
			</div>
			<div class="bar">
				<span style:width="{Math.min(100, load * 100)}%" class:over={load > 1}></span>
			</div>
			<div class="row between">
				<span class="muted">Headroom</span>
				<span class="num" class:good={net >= 0} class:bad={net < 0}>{fmt(net, 0)} MW</span>
			</div>
		</div>
		<div class="live" class:on={live.connected} title="Live sync between browsers">
			<span class="pulse"></span>
			{#if collapsed}{''}{:else if live.connected}
				Live · {live.clients} {live.clients === 1 ? 'terminal' : 'terminals'} online
			{:else}
				Offline · reconnecting
			{/if}
		</div>
		<div class="hazard"></div>
	</aside>
	<main class:full>
		{@render children()}
	</main>
</div>

<Inspector />

<style>
	.shell {
		display: grid;
		grid-template-columns: 250px 1fr;
		min-height: 100vh;
	}
	.shell.collapsed {
		grid-template-columns: 56px 1fr;
	}
	.collapse {
		background: none;
		border: none;
		border-bottom: 1px solid var(--line);
		color: var(--muted);
		cursor: pointer;
		padding: 0.3rem;
		font-size: 1rem;
		text-align: right;
		padding-right: 1rem;
	}
	.collapse:hover {
		color: var(--orange);
	}
	.collapsed .collapse {
		text-align: center;
		padding-right: 0.3rem;
	}
	.collapsed .brand {
		padding: 0.8rem 0.4rem;
		justify-content: center;
	}
	.collapsed .brand .logo {
		width: 36px;
		height: 36px;
	}
	.collapsed .brand > span,
	.collapsed :global(.label-text),
	.collapsed .grid-power,
	.collapsed .hazard {
		display: none;
	}
	.collapsed nav a {
		justify-content: center;
		padding: 0.7rem 0;
		font-size: 1.1rem;
	}
	.collapsed .live {
		justify-content: center;
		margin: 0 0 0.8rem;
	}
	aside {
		background: linear-gradient(180deg, #202226, #191a1d);
		border-right: 1px solid var(--line);
		display: flex;
		flex-direction: column;
		position: sticky;
		top: 0;
		height: 100vh;
	}
	.brand {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		padding: 1.2rem 1rem;
		color: var(--text);
		border-bottom: 1px solid var(--line);
		text-decoration: none;
	}
	.logo {
		display: block;
		filter: drop-shadow(0 2px 6px rgba(249, 157, 59, 0.25));
	}
	.live {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0 0.8rem 0.8rem;
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		font-size: 0.75rem;
		color: var(--bad);
	}
	.live.on {
		color: var(--good);
	}
	.pulse {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: currentColor;
	}
	.live.on .pulse {
		animation: pulse 2s ease-in-out infinite;
	}
	@keyframes pulse {
		50% {
			box-shadow: 0 0 0 5px transparent;
			opacity: 0.5;
		}
	}
	.brand strong {
		display: block;
		font-family: var(--font-head);
		font-size: 1.35rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
	}
	.brand small {
		color: var(--muted);
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.1em;
	}
	nav {
		display: flex;
		flex-direction: column;
		padding: 0.75rem 0;
		flex: 1;
	}
	nav a {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		padding: 0.65rem 1.2rem;
		color: var(--text);
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.1em;
		font-size: 1rem;
		border-left: 3px solid transparent;
		text-decoration: none;
	}
	nav a:hover {
		background: rgba(255, 255, 255, 0.03);
	}
	nav a.active {
		border-left-color: var(--orange);
		background: linear-gradient(90deg, var(--orange-glow), transparent);
		color: var(--orange);
	}
	:global(.ico) {
		flex-shrink: 0;
	}
	.grid-power {
		margin: 0 0.8rem 0.8rem;
		padding: 0.8rem;
		background: var(--panel);
		border: 1px solid var(--line);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.85rem;
	}
	.grid-power .label {
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.12em;
		color: var(--orange);
	}
	.between {
		justify-content: space-between;
	}
	.bar span.over {
		background: var(--bad);
	}
	main {
		padding: 1.5rem 2rem 3rem;
		min-width: 0;
	}
	main.full {
		padding: 0;
		height: 100vh;
		overflow: hidden;
	}
</style>
