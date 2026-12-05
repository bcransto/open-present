<script lang="ts">
  import ColourPicker, { FILL_COLOURS } from './ColourPicker.svelte';
  import ShapeKinds from './ShapeKinds.svelte';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  const style = $derived(session.shapeStyle);
  const isLine = $derived(style.shape === 'line');
  const hasSelection = $derived(session.selectedShapes.length > 0);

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
    <span class="label">Kind</span>
    <ShapeKinds {session} />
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

  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
