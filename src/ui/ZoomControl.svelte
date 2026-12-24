<script lang="ts">
  import { withKey } from '../keymap';
  import { FITTED, LARGEST_ZOOM, SMALLEST_ZOOM, percentOf } from '../view/zoom';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();
</script>

<!-- In the corner of the page area while a lesson is prepared: how big the page is drawn, as a percent of
     its fitted size, with a button either side to step it, and one to fit it again. -->
<div class="zoom" role="group" aria-label="Zoom">
  <button type="button" aria-label="Zoom out" title={withKey('Zoom out', 'zoom.out')} disabled={session.zoom <= SMALLEST_ZOOM} onclick={() => session.zoomBy(-1)}>
    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8" /></svg>
  </button>
  <!-- Plain words, and no status to be read out: the page counter is the window's one status. -->
  <span class="percent">{percentOf(session.zoom)}%</span>
  <button type="button" aria-label="Zoom in" title={withKey('Zoom in', 'zoom.in')} disabled={session.zoom >= LARGEST_ZOOM} onclick={() => session.zoomBy(1)}>
    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8M6 2v8" /></svg>
  </button>
  <button type="button" class="fit" title={withKey('Fit the page to its area', 'zoom.fit')} disabled={session.zoom === FITTED} onclick={() => session.setZoom(FITTED)}>Fit</button>
</div>

<style>
  .zoom {
    position: absolute;
    /* Clear of the page area's scrollbars, where scrollbars take up room. */
    right: 24px;
    bottom: 24px;
    display: flex;
    align-items: center;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: #fff;
    box-shadow: 0 1px 3px rgb(0 0 0 / 14%);
  }

  button {
    display: grid;
    place-items: center;
    min-width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text);
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--chrome-hover);
  }

  button:disabled {
    color: var(--text-disabled);
    cursor: default;
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .fit {
    margin-left: 2px;
    padding: 0 8px;
    font-size: 12px;
    font-weight: 600;
  }

  .percent {
    min-width: 44px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: center;
    color: var(--text-muted);
  }

  svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
  }
</style>
