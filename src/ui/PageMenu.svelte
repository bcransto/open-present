<script lang="ts">
  import { LARGEST_PAGE_SIDE, PAGE_SIZES, SMALLEST_PAGE_SIDE } from '../model';
  import Menu from './Menu.svelte';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  // A changed page is a fresh copy, so this follows the page in view.
  const size = $derived(session.page.size);
  const resizable = $derived(session.canResizePage);

  /** Shown to one decimal place, as the numbers that place an object are. */
  const shown = (value: number): string => String(Math.round(value * 10) / 10);

  function sideChanged(event: Event, side: 0 | 1): void {
    const input = event.currentTarget as HTMLInputElement;
    const value = Number(input.value);
    if (input.value.trim() !== '' && Number.isFinite(value)) {
      session.setPageSize(side === 0 ? [value, size[1]] : [size[0], value]);
    }
    // Show what was applied, or put back what was there if the size was refused.
    input.value = shown(session.page.size[side]);
  }

  // Enter applies the value and lets go of the field, so the tool and page
  // keys work again straight away.
  function leaveOnEnter(event: KeyboardEvent): void {
    if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
  }
</script>

<!-- What can be done to the page in view, and to its place among the pages. -->
<Menu id="page-menu" label="Page">
  {#snippet children(close)}
    {@const choose = (action: () => void): void => {
      close();
      action();
    }}
    <button type="button" role="menuitem" onclick={() => choose(() => session.duplicatePage())}>Duplicate Page</button>
    <button type="button" role="menuitem" disabled={!session.canDeletePage} onclick={() => choose(() => session.deletePage())}>
      Delete Page
    </button>
    <hr />
    <button type="button" role="menuitem" disabled={!session.hasPrevious} onclick={() => choose(() => session.movePage(-1))}>
      Move Earlier
    </button>
    <button type="button" role="menuitem" disabled={!session.hasNext} onclick={() => choose(() => session.movePage(1))}>
      Move Later
    </button>
    <hr />
    <button type="button" role="menuitem" disabled={!session.canLockPage} onclick={() => choose(() => session.lockPage(true))}>
      Lock Everything on This Page
    </button>
    <button type="button" role="menuitem" disabled={!session.canUnlockPage} onclick={() => choose(() => session.lockPage(false))}>
      Unlock Everything on This Page
    </button>
    <hr />
    <!-- Where a page is put back for the next class before teaching starts.
         The layers panel says when there is something moved to put back. -->
    <button type="button" role="menuitem" disabled={!session.canResetPage} onclick={() => choose(() => session.resetPage())}>
      Reset Page for the Next Class
    </button>
    <hr />
    <!-- Named in full, because the text controls have a Size of their own. -->
    <div class="size" role="group" aria-label="Page size">
      <span class="label">Size</span>
      {#each PAGE_SIZES as preset (preset.name)}
        <button
          type="button"
          role="menuitemradio"
          aria-checked={preset.size[0] === size[0] && preset.size[1] === size[1]}
          disabled={!resizable}
          onclick={() => choose(() => session.setPageSize(preset.size))}
        >
          {preset.name}
          <svg class="tick" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" /></svg>
        </button>
      {/each}
      <div class="sides">
        <label>
          <span>W</span>
          <input
            type="number"
            step="1"
            min={SMALLEST_PAGE_SIDE}
            max={LARGEST_PAGE_SIDE}
            aria-label="Page width"
            value={shown(size[0])}
            disabled={!resizable}
            onchange={(event) => sideChanged(event, 0)}
            onkeydown={leaveOnEnter}
          />
        </label>
        <label>
          <span>H</span>
          <input
            type="number"
            step="1"
            min={SMALLEST_PAGE_SIDE}
            max={LARGEST_PAGE_SIDE}
            aria-label="Page height"
            value={shown(size[1])}
            disabled={!resizable}
            onchange={(event) => sideChanged(event, 1)}
            onkeydown={leaveOnEnter}
          />
        </label>
        <span class="unit">points</span>
      </div>
      {#if !resizable}
        <p class="note">A page from a PDF keeps the size of the PDF page.</p>
      {/if}
    </div>
  {/snippet}
</Menu>

<style>
  .label {
    display: block;
    padding: 4px 10px 2px;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: #6b7280;
  }

  .tick {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linecap: round;
    stroke-linejoin: round;
    visibility: hidden;
  }

  [aria-checked='true'] .tick {
    visibility: visible;
  }

  .sides {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px 4px;
  }

  .sides label {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .sides input {
    width: 62px;
    height: 26px;
    padding: 0 6px;
    border: 1px solid #cdd1d7;
    border-radius: 5px;
    background: #fff;
    color: inherit;
    font: inherit;
    font-variant-numeric: tabular-nums;
  }

  .sides input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }

  .sides input:disabled {
    background: #f1f2f4;
    color: #a3a9b1;
  }

  .sides span,
  .unit {
    font-size: 0.8125rem;
    color: #6b7280;
  }

  .note {
    max-width: 200px;
    margin: 2px 10px 6px;
    font-size: 0.8125rem;
    color: #6b7280;
  }
</style>
