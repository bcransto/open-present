<script lang="ts">
  import { ERASER_SIZES } from '../model';
  import type { Session } from './session.svelte';

  // The eraser's sizes. In the controls panel they sit in a row. While
  // teaching there is no panel, so they stack in the tool strip instead.
  let { session, compact = false }: { session: Session; compact?: boolean } = $props();

  /** The largest size is drawn this many pixels across, and the rest in proportion to how far each reaches. */
  const ring = (size: number): number => Math.round(6 + (size / ERASER_SIZES.at(-1)!.value) * 16);
</script>

<div class="set" class:compact role="group" aria-label="Eraser size">
  {#each ERASER_SIZES as size (size.value)}
    <button
      type="button"
      aria-label={size.name}
      aria-pressed={session.eraser === size.value}
      title={size.name}
      onclick={() => session.setEraser(size.value)}
    >
      <span style:width="{ring(size.value)}px" style:height="{ring(size.value)}px"></span>
    </button>
  {/each}
</div>

<style>
  .set {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .set.compact {
    flex-direction: column;
    align-items: center;
  }

  button {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 7px;
    background: none;
    cursor: pointer;
  }

  button:hover {
    background: var(--chrome-hover);
  }

  button[aria-pressed='true'] {
    border-color: var(--accent);
    background: #fff;
  }

  /* A ring, as the eraser shows on the page, and not a dot, which is the pen's width. */
  span {
    box-sizing: border-box;
    border: 1.5px solid var(--text);
    border-radius: 50%;
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
