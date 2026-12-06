<script lang="ts">
  import { FEWEST_SIDES, MOST_SIDES } from '../model';
  import type { Session } from './session.svelte';

  // How many sides the next polygon is drawn with. Two buttons and not a
  // field to type in, so that it works the same in the tool strip while
  // teaching, where a finger on the panel is all there is.
  let { session, compact = false }: { session: Session; compact?: boolean } = $props();

  const sides = $derived(session.polygonSides);
</script>

<div class="sides" class:compact role="group" aria-label="Polygon sides">
  <button
    type="button"
    aria-label="Fewer sides"
    title="Fewer sides"
    disabled={sides <= FEWEST_SIDES}
    onclick={() => session.setPolygonSides(sides - 1)}
  >
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 10h9" /></svg>
  </button>
  <span class="count" role="status" title="Sides">{sides}</span>
  <button
    type="button"
    aria-label="More sides"
    title="More sides"
    disabled={sides >= MOST_SIDES}
    onclick={() => session.setPolygonSides(sides + 1)}
  >
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 10h9M10 5.5v9" /></svg>
  </button>
</div>

<style>
  .sides {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .sides.compact {
    flex-direction: column;
  }

  button {
    display: grid;
    place-items: center;
    width: 34px;
    height: 30px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--chrome-hover);
  }

  button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .count {
    min-width: 26px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
