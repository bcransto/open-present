<script lang="ts">
  import type { ShapeKind } from '../format';
  import ColourPicker, { FILL_COLOURS } from './ColourPicker.svelte';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  const style = $derived(session.shapeStyle);
  const isLine = $derived(style.shape === 'line');
  const hasSelection = $derived(session.selectedShapes.length > 0);

  const kinds: Array<{ value: ShapeKind; name: string }> = [
    { value: 'rect', name: 'Rectangle' },
    { value: 'ellipse', name: 'Ellipse' },
    { value: 'line', name: 'Line' },
  ];

  const MAX_WIDTH = 40;

  function widthChanged(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const width = Number(input.value);
    if (input.value.trim() !== '' && Number.isFinite(width)) {
      session.setShapeStyle({ strokeWidth: Math.min(MAX_WIDTH, Math.max(0, Math.round(width * 2) / 2)) });
    }
    // Show what was applied, whatever was typed.
    input.value = String(session.shapeStyle.strokeWidth);
  }

  function labelChanged(event: Event): void {
    session.setShapeLabel((event.currentTarget as HTMLInputElement).value);
  }

  // Enter applies the value and lets go of the field, so the tool and page
  // keys work again straight away.
  function leaveOnEnter(event: KeyboardEvent): void {
    if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
  }
</script>

<section aria-label="Shape">
  <h2>Shape</h2>

  <div class="row">
    <span class="label" id="shape-kind-label">Kind</span>
    <div class="group" role="group" aria-labelledby="shape-kind-label">
      {#each kinds as kind (kind.value)}
        <button
          type="button"
          class="toggle"
          aria-label={kind.name}
          aria-pressed={style.shape === kind.value}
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
  </div>

  {#if !isLine}
    <div class="row top">
      <span class="label" id="shape-fill-label">Fill</span>
      <ColourPicker
        value={style.fill}
        colours={FILL_COLOURS}
        allowNone
        labelledby="shape-fill-label"
        onpick={(fill) => session.setShapeStyle({ fill })}
      />
    </div>
  {/if}

  <div class="row top">
    <span class="label" id="shape-outline-label">Outline</span>
    <ColourPicker
      value={style.stroke}
      allowNone
      labelledby="shape-outline-label"
      onpick={(stroke) => session.setShapeStyle({ stroke })}
    />
  </div>

  <div class="row">
    <label for="shape-width">Width</label>
    <input
      id="shape-width"
      type="number"
      inputmode="decimal"
      min="0"
      max={MAX_WIDTH}
      step="0.5"
      value={style.strokeWidth}
      onchange={widthChanged}
      onkeydown={leaveOnEnter}
    />
  </div>

  {#if hasSelection && !isLine}
    <div class="row">
      <label for="shape-label">Label</label>
      <input
        id="shape-label"
        type="text"
        autocomplete="off"
        spellcheck="false"
        value={session.shapeLabel}
        onchange={labelChanged}
        onkeydown={leaveOnEnter}
      />
    </div>
  {/if}
</section>

<style>
  section {
    padding: 0 12px 12px;
    border-top: 1px solid var(--border);
  }

  section:first-child {
    border-top: 0;
  }

  h2 {
    margin: 0;
    padding: 10px 0;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-muted);
  }

  .row {
    display: grid;
    grid-template-columns: 56px 1fr;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    margin-bottom: 6px;
  }

  .row.top {
    align-items: start;
  }

  .row.top .label {
    padding-top: 6px;
  }

  label,
  .label {
    color: var(--text-muted);
  }

  input {
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    font: inherit;
    user-select: text;
  }

  input[type='number'] {
    width: 72px;
    font-variant-numeric: tabular-nums;
  }

  input[type='text'] {
    width: 100%;
    min-width: 0;
  }

  .group {
    display: flex;
    gap: 4px;
  }

  .toggle {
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

  .toggle:hover {
    background: var(--chrome-hover);
  }

  .toggle[aria-pressed='true'] {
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

  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
