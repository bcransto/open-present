<script lang="ts">
  import { SHAPE_KINDS } from '../format';
  import { shapeKindName } from '../model';
  import type { ShapeToDraw } from '../model';
  import type { Session } from './session.svelte';

  // What the Shape tool draws: the kinds of shape, and a polygon. In the
  // controls panel they sit in a row. While teaching there is no panel, so
  // they stack in the tool strip instead.
  //
  // With the Select tool they are what a selected shape can become, which is
  // a kind of shape and never a polygon. So a polygon is offered only while
  // the Shape tool is in hand, to be drawn.
  let { session, compact = false }: { session: Session; compact?: boolean } = $props();

  const shown = $derived(session.shapeKindShown);
  const drawing = $derived(session.tool === 'shape');
  const shapes: Array<{ value: ShapeToDraw; name: string }> = SHAPE_KINDS.map((value) => ({ value, name: shapeKindName(value) }));
  // The two ways to draw a polygon: with equal sides, by a drag, or corner by corner.
  const polygons: Array<{ value: ShapeToDraw; name: string }> = [
    { value: 'polygon', name: 'Polygon' },
    { value: 'freeform', name: 'Freeform' },
  ];
  const kinds = $derived(drawing ? [...shapes, ...polygons] : shapes);
</script>

<div class="kinds" class:compact role="group" aria-label="Shape kind">
  {#each kinds as kind (kind.value)}
    <button
      type="button"
      aria-label={kind.name}
      aria-pressed={shown === kind.value}
      title={kind.value === 'polygon' ? 'Polygon with equal sides' : kind.value === 'freeform' ? 'Polygon drawn corner by corner' : kind.name}
      onclick={() => session.setShapeToDraw(kind.value)}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        {#if kind.value === 'rect'}
          <rect x="3.5" y="5" width="13" height="10" rx="1" />
        {:else if kind.value === 'ellipse'}
          <ellipse cx="10" cy="10" rx="6.5" ry="5.5" />
        {:else if kind.value === 'line'}
          <path d="M4.5 15.5 15.5 4.5" />
        {:else if kind.value === 'polygon'}
          <path d="M10 3.5 16.5 8.2 14 15.8H6L3.5 8.2z" />
        {:else}
          <path d="M4 5.5 16 4l-3.5 6 4 6H5l2.5-5z" />
        {/if}
      </svg>
    </button>
  {/each}
</div>

<style>
  .kinds {
    display: flex;
    gap: 4px;
  }

  .kinds.compact {
    flex-direction: column;
    align-items: center;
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

  button:hover {
    background: var(--chrome-hover);
  }

  button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }

  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
