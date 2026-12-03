<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    /** Names the menu on the page. Each menu needs its own. */
    id: string;
    /** The word on the button that opens it. */
    label: string;
    /** What is in the menu. It is handed a way to close the menu, to call when an item is chosen. */
    children: Snippet<[close: () => void]>;
  }

  let { id, label, children }: Props = $props();

  let menu: HTMLDivElement;
</script>

<!-- A menu in the top bar: a word that opens a list of things to do, hung below it. -->
<button type="button" class="opener" popovertarget={id} aria-haspopup="menu" style:anchor-name="--{id}">
  {label}
  <svg viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3" /></svg>
</button>

<div bind:this={menu} {id} class="menu" popover role="menu" aria-label={label} style:position-anchor="--{id}">
  {@render children(() => menu.hidePopover())}
</div>

<style>
  .opener {
    display: flex;
    align-items: center;
    gap: 3px;
    height: 30px;
    padding: 0 6px 0 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text);
    cursor: pointer;
  }

  .opener:hover,
  .opener:has(+ .menu:popover-open) {
    background: var(--chrome-hover);
  }

  .opener svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .menu {
    top: calc(anchor(bottom) + 4px);
    left: anchor(left);
    margin: 0;
    min-width: 210px;
    padding: 5px;
    border: 1px solid #cdd1d7;
    border-radius: 9px;
    background: #fff;
    color: #1c2530;
    box-shadow: 0 8px 28px rgb(0 0 0 / 18%);
  }

  /* The items are written by whoever uses the menu, so they are styled from here. */
  .menu :global(button) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    width: 100%;
    height: 30px;
    padding: 0 10px;
    border: 0;
    border-radius: 5px;
    background: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }

  .menu :global(button:hover:not(:disabled)),
  .menu :global(button:focus-visible) {
    background: var(--accent);
    color: #fff;
    outline: none;
  }

  .menu :global(button:disabled) {
    color: #a3a9b1;
    cursor: default;
  }

  .menu :global(kbd) {
    font: inherit;
    opacity: 0.6;
  }

  .menu :global(hr) {
    height: 1px;
    margin: 5px 0;
    border: 0;
    background: #cdd1d7;
  }

  .opener:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
</style>
