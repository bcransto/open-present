<script lang="ts">
  import { INK_TOOLS } from '../model';
  import type { InkTool } from '../model';
  import type { Session } from './session.svelte';

  // The colours and widths of the pen, or of the highlighter. In the controls
  // panel they sit in rows. While teaching there is no panel, so they stack
  // in the tool strip instead.
  let { session, tool, compact = false }: { session: Session; tool: InkTool; compact?: boolean } = $props();

  const pen = $derived(session.inkStyle(tool));
  const presets = $derived(INK_TOOLS[tool]);
  /** Its name as a group of controls is called by: Pen colour, Highlighter width. */
  const named = $derived(tool === 'pen' ? 'Pen' : 'Highlighter');
  /** How many pixels across the dot for a width is drawn: wider for a wider line, and no wider than its button has room for. */
  const dot = (width: number): number => Math.min(22, Math.max(3, Math.round(Math.sqrt(width) * 4.2)));
</script>

<div class="presets" class:compact>
  <div class="set" role="group" aria-label="{named} colour">
    {#each presets.colours as colour (colour.value)}
      <button
        type="button"
        class="colour"
        style:--swatch={colour.value}
        aria-label={colour.name}
        aria-pressed={pen.color === colour.value}
        title={colour.name}
        onclick={() => session.setInkStyle(tool, { color: colour.value })}
      ></button>
    {/each}
  </div>

  <div class="set" role="group" aria-label="{named} width">
    {#each presets.widths as width (width.value)}
      <button
        type="button"
        class="width"
        aria-label={width.name}
        aria-pressed={pen.width === width.value}
        title={width.name}
        onclick={() => session.setInkStyle(tool, { width: width.value })}
      >
        <span style:width="{dot(width.value)}px" style:height="{dot(width.value)}px"></span>
      </button>
    {/each}
  </div>
</div>

<style>
  .presets {
    display: grid;
    gap: 10px;
  }

  .set {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .presets.compact {
    justify-items: center;
  }

  .presets.compact .set {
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

  .colour::before {
    content: '';
    width: 18px;
    height: 18px;
    border: 1px solid rgb(0 0 0 / 22%);
    border-radius: 50%;
    background: var(--swatch);
  }

  .width span {
    border-radius: 50%;
    background: var(--text);
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
