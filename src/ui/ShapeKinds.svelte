<script lang="ts">
  import { SHAPE_KINDS } from '../format';
  import { shapeKindName } from '../model';
  import type { Session } from './session.svelte';

  // The kinds of shape. In the controls panel they sit in a row. While
  // teaching there is no panel, so they stack in the tool strip instead.
  let { session, compact = false }: { session: Session; compact?: boolean } = $props();

  const shape = $derived(session.shapeStyle.shape);
  const kinds = SHAPE_KINDS.map((value) => ({ value, name: shapeKindName(value) }));
</script>

<div class="kinds" class:compact role="group" aria-label="Shape kind">
  {#each kinds as kind (kind.value)}
    <button
      type="button"
      aria-label={kind.name}
      aria-pressed={shape === kind.value}
      title={kind.name}
      onclick={() => session.setShapeStyle({ shape: kind.value })}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        {#if kind.value === 'rect'}
          <rect x="3.5" y="5" width="13" height="10" rx="1" />
        {:else if kind.value === 'ellipse'}
          <ellipse cx="10" cy="10" rx="6.5" ry="5.5" />
        {:else}
          <path d="M4.5 15.5 15.5 4.5" />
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
