<script lang="ts">
  import { keyFor } from '../keymap';
  import type { PanelSide } from '../panels';

  interface Props {
    /** Which side's panel this hides and shows. */
    side: PanelSide;
    /** True while that panel shows. */
    shown: boolean;
    /** Told when the button is pressed. */
    ontoggle: () => void;
  }

  let { side, shown, ontoggle }: Props = $props();

  // The arrow points the way the panel's edge will go: toward the window's edge to hide it, toward the page to show it.
  const pointsLeft = $derived((side === 'left') === shown);
</script>

<!-- The button at a panel's edge, on the side of it that the page is. While the panel shows it is a small tab
     over the panel's top corner. While the panel is hidden it is a narrow strip, which is all that is left of
     the panel. Either way it is beside the page area and never over it, so the page area's own width, and its
     scrollbar, are never under it. -->
<button
  type="button"
  class="edge"
  data-side={side}
  aria-label={side === 'left' ? 'Left panel' : 'Right panel'}
  aria-expanded={shown}
  title="{shown ? 'Hide' : 'Show'} this panel. {keyFor('panels.toggle')} hides or shows both."
  onclick={ontoggle}
>
  <svg viewBox="0 0 12 20" aria-hidden="true"><path d={pointsLeft ? 'M8 5 4 10l4 5' : 'M4 5l4 5-4 5'} /></svg>
</button>

<style>
  .edge {
    /* Positioned, which is what draws it over its panel's corner, as it comes after the panel. It is given no
       stacking order: with one, Chrome drew the page beside it a hair differently, and the kept pictures of
       a page no longer matched. */
    position: relative;
    display: grid;
    align-self: start;
    place-items: start center;
    /* Narrower than the room a panel leaves clear down its side, so it stands clear of what is in the panel. */
    width: 10px;
    height: 32px;
    margin-top: 4px;
    padding: 6px 0 0;
    border: 1px solid var(--border);
    background: #fff;
    color: var(--text-muted);
    cursor: pointer;
  }

  .edge[data-side='left'] {
    grid-area: layers;
    justify-self: end;
    border-right: 0;
    border-radius: 6px 0 0 6px;
  }

  .edge[data-side='right'] {
    grid-area: controls;
    justify-self: start;
    border-left: 0;
    border-radius: 0 6px 6px 0;
  }

  /* All that is left of a hidden panel: the whole strip is the button. */
  .edge[aria-expanded='false'] {
    align-self: stretch;
    justify-self: stretch;
    width: auto;
    height: auto;
    margin: 0;
    padding-top: 10px;
    border-width: 0;
    border-radius: 0;
    background: var(--chrome);
  }

  .edge[aria-expanded='false'][data-side='left'] {
    border-right: 1px solid var(--border);
  }

  .edge[aria-expanded='false'][data-side='right'] {
    border-left: 1px solid var(--border);
  }

  .edge:hover {
    background: var(--chrome-hover);
    color: var(--text);
  }

  .edge:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  svg {
    width: 8px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
