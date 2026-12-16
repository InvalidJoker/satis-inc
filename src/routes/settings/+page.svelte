<script lang="ts">
	import { enhance } from '$app/forms';
	import { itemName, type GameRecipe } from '#lib/data/game/index.ts';
	import ItemLabel from '#lib/components/ItemLabel.svelte';
	import ItemIcon from '#lib/components/ItemIcon.svelte';
	import { fmt } from '#lib/data/items.ts';
	import { PLATFORM_WIDTH_M } from '#lib/rail.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let unlocked = $derived(new Set(data.unlocked));
	let groups = $derived(
		[...data.groups].sort((a, b) => itemName(a.item).localeCompare(itemName(b.item)))
	);
	let count = $derived(
		groups.reduce((t, g) => t + g.alternates.filter((r) => unlocked.has(r.id)).length, 0)
	);
	const perMin = (r: GameRecipe, n: number) => fmt((n * 60) / r.time);
</script>

<svelte:head><title>Settings · Satis Inc</title></svelte:head>

<div class="page-head">
	<div class="grow">
		<div class="kicker">Settings</div>
		<h1>Alternate recipes</h1>
	</div>
</div>

<p class="muted intro">
	Tick the alternates you have unlocked. Only items in your current nuclear and fuel production
	chains are listed. Build plans use, per item, the recipe that needs the fewest raw resources
	(water counts as free) among the standard recipe and your unlocked alternates.
</p>

<div class="panel">
	<header>
		<h2>Unlocked</h2>
		<span class="muted">{count} of {groups.reduce((t, g) => t + g.alternates.length, 0)}</span>
	</header>
	{#if groups.length === 0}
		<div class="empty">Nothing planned that has alternate recipes.</div>
	{:else}
		<div class="groups">
			{#each groups as g (g.item)}
				{@const used = data.recipes[g.item]}
				<section>
					<h3><ItemLabel item={g.item} size={20} /></h3>
					<div class="recipe muted" class:used={!used}>
						<span>Standard: {g.standard ?? 'none'}</span>
						{#if !used}<span class="tag">in use</span>{/if}
					</div>
					{#each g.alternates as r (r.id)}
						<form
							method="POST"
							action="?/toggle"
							use:enhance
							class="recipe"
							class:used={used === r.id}
						>
							<input type="hidden" name="id" value={r.id} />
							<label class="check">
								<input
									type="checkbox"
									name="on"
									checked={unlocked.has(r.id)}
									onchange={(e) => e.currentTarget.form?.requestSubmit()}
								/>
								{r.name}
							</label>
							{#if used === r.id}<span class="tag">in use</span>{/if}
							<div class="io muted">
								{#each r.in as [item, n] (item)}
									<span title={itemName(item)}><ItemIcon {item} size={16} />{perMin(r, n)}</span>
								{/each}
								→
								{#each r.out as [item, n] (item)}
									<span title={itemName(item)}><ItemIcon {item} size={16} />{perMin(r, n)}</span>
								{/each}
							</div>
						</form>
					{/each}
				</section>
			{/each}
		</div>
	{/if}
</div>

<form
	class="panel map-settings"
	method="POST"
	action="?/map"
	use:enhance={() =>
		({ update }) =>
			update({ reset: false })}
>
	<header><h2>Map</h2></header>
	<div class="body form-row">
		<label class="narrow">
			Track width (platforms)
			<input
				name="trackWidth"
				type="number"
				min="0.1"
				max="10"
				step="0.1"
				value={data.map.trackWidth}
			/>
		</label>
		<span class="muted">
			Drawn tracks are {fmt(data.map.trackWidth * PLATFORM_WIDTH_M, 0)} m wide (one platform is {PLATFORM_WIDTH_M}
			m).
		</span>
		<button class="btn ghost">Save</button>
	</div>
</form>

<style>
	.map-settings {
		margin-top: 1.2rem;
	}
	.map-settings .form-row {
		align-items: end;
	}
	.groups {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
		gap: 1px;
		background: var(--line);
	}
	section {
		background: var(--panel);
		padding: 0.8rem 1rem;
	}
	h3 {
		margin: 0 0 0.4rem;
		font-size: 0.95rem;
	}
	.recipe {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.2rem 0.5rem;
		padding: 0.3rem 0.4rem;
		border-left: 2px solid transparent;
		font-size: 0.88rem;
	}
	.recipe.used {
		border-left-color: var(--orange);
		background: var(--panel-2);
	}
	.check {
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: 0.4rem;
		cursor: pointer;
		text-transform: none;
		letter-spacing: 0;
		font-size: 0.88rem;
		color: var(--text);
	}
	.check input {
		width: auto;
		margin: 0;
	}
	.tag {
		margin-left: auto;
		color: var(--orange);
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.io {
		flex-basis: 100%;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.15rem 0.5rem;
		padding-left: 1.6rem;
		font-family: var(--font-mono);
		font-size: 0.75rem;
	}
	.io span {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
	}
</style>
