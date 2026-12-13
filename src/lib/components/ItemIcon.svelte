<script lang="ts">
	import { ITEMS, RESOURCE_COLORS, itemId } from '#lib/data/game/index.ts';

	/** Item class id (Desc_OreIron_C) or display name (Iron Ore). */
	let { item, size = 20 }: { item: string; size?: number } = $props();

	let name = $derived(ITEMS[item]?.name ?? item);
	let file = $derived(name.replaceAll(' ', '_'));
	// Icons are loaded from the Satisfactory wiki at runtime; they are not bundled.
	let src = $derived(
		`https://satisfactory.wiki.gg/images/thumb/${encodeURIComponent(file)}.png/64px-${encodeURIComponent(file)}.png`
	);
	let failed = $state(false);
	$effect(() => {
		void src;
		failed = false;
	});
	let color = $derived(RESOURCE_COLORS[ITEMS[item] ? item : itemId(item)] ?? 'var(--panel-3)');
</script>

{#if failed}
	<span
		class="fallback"
		style:width="{size}px"
		style:height="{size}px"
		style:background={color}
		title={name}
	></span>
{:else}
	<img
		{src}
		alt=""
		title={name}
		width={size}
		height={size}
		loading="lazy"
		onerror={() => (failed = true)}
	/>
{/if}

<style>
	img,
	.fallback {
		display: inline-block;
		vertical-align: middle;
		flex-shrink: 0;
		object-fit: contain;
	}
	.fallback {
		border-radius: 50%;
		border: 1px solid #000;
		transform: scale(0.6);
	}
</style>
