<script lang="ts">
	import ItemIcon from './ItemIcon.svelte';
	import { ITEMS } from '#lib/data/game/index.ts';

	let { item, size = 20 }: { item: string; size?: number } = $props();
</script>

<span class="item"><ItemIcon {item} {size} />{ITEMS[item]?.name ?? item}</span>

<style>
	.item {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
</style>
