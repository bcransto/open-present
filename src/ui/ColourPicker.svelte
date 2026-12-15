<script lang="ts">
  import { STRONG_COLOURS } from '../model';
  import type { NamedColour } from '../model';

  interface Props {
    /** The colour in use, as a hex string, or `null` for none. */
    value: string | null;
    colours?: readonly NamedColour[];
    /** Offers "None" as a choice. */
    allowNone?: boolean;
    /** The id of the element that names this group, such as its row label. */
    labelledby: string;
    onpick: (colour: string | null) => void;
  }

  let { value, colours = STRONG_COLOURS, allowNone = false, labelledby, onpick }: Props = $props();

  const current = $derived(value?.toLowerCase() ?? null);

  // A press on a swatch must not take the caret out of a text box that is
  // being typed in.
  function keepCaret(event: MouseEvent): void {
    event.preventDefault();
  }
</script>

<div class="swatches" role="group" aria-labelledby={labelledby}>
  {#if allowNone}
    <button
      type="button"
      class="swatch none"
      aria-label="None"
      aria-pressed={current === null}
      title="None"
      onmousedown={keepCaret}
      onclick={() => onpick(null)}
    ></button>
  {/if}
  {#each colours as colour (colour.value)}
    <button
      type="button"
      class="swatch"
      style:--swatch={colour.value}
      aria-label={colour.name}
      aria-pressed={current === colour.value}
      title={colour.name}
      onmousedown={keepCaret}
      onclick={() => onpick(colour.value)}
    ></button>
  {/each}
  <input
    type="color"
    class="custom"
    aria-label="Another colour"
    title="Another colour"
    value={(value ?? '#ffffff').slice(0, 7)}
    onchange={(event) => onpick(event.currentTarget.value)}
  />
</div>

<style>
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .swatch {
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid rgb(0 0 0 / 22%);
    border-radius: 50%;
    background: var(--swatch);
    cursor: pointer;
  }

  /* No colour: white with a red stroke through it. */
  .swatch.none {
    background:
      linear-gradient(to top right, transparent 46%, #c0392b 46%, #c0392b 54%, transparent 54%),
      #fff;
  }

  .swatch[aria-pressed='true'] {
    box-shadow:
      0 0 0 2px var(--chrome),
      0 0 0 4px var(--accent);
  }

  .custom {
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: none;
    cursor: pointer;
  }

  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
