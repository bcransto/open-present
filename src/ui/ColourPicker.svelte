<script lang="ts" module>
  export interface NamedColour {
    value: string;
    name: string;
  }

  /** Strong colours, for text and outlines. */
  export const STRONG_COLOURS: NamedColour[] = [
    { value: '#1c2530', name: 'Ink' },
    { value: '#c0392b', name: 'Red' },
    { value: '#b35c00', name: 'Orange' },
    { value: '#1e7b34', name: 'Green' },
    { value: '#0b6e8f', name: 'Blue' },
    { value: '#6b3fa0', name: 'Purple' },
    { value: '#7a8490', name: 'Grey' },
    { value: '#ffffff', name: 'White' },
  ];

  /** Pale colours, for filling a shape that has a label or sits over print. */
  export const FILL_COLOURS: NamedColour[] = [
    { value: '#d6ecf3', name: 'Pale blue' },
    { value: '#dff2e1', name: 'Pale green' },
    { value: '#fdf0c4', name: 'Pale yellow' },
    { value: '#fde2de', name: 'Pale red' },
    { value: '#e9e2f5', name: 'Pale purple' },
    { value: '#ffffff', name: 'White' },
    { value: '#7a8490', name: 'Grey' },
    { value: '#1c2530', name: 'Ink' },
  ];
</script>

<script lang="ts">
  interface Props {
    /** The colour in use, as a hex string, or `null` for none. */
    value: string | null;
    colours?: NamedColour[];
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
