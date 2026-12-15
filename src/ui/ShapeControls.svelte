<script lang="ts">
  import { isShapeObject } from '../format';
  import { FILL_COLOURS, NARROWEST_OUTLINE, OUTLINE_WIDTH_STEP, WIDEST_OUTLINE, outlineWidthFrom } from '../model';
  import ColourPicker from './ColourPicker.svelte';
  import PolygonSides from './PolygonSides.svelte';
  import ShapeKinds from './ShapeKinds.svelte';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  // The fill and outline are those of whatever is selected that has them, a
  // shape or a polygon, else of the next one drawn.
  const paint = $derived(session.paint);
  // A kind is chosen for the next thing drawn, or for a selected shape to become.
  const showsKind = $derived(session.tool === 'shape' || session.selectedShapes.length > 0);
  // The number of sides is for a polygon about to be drawn.
  const showsSides = $derived(session.tool === 'shape' && session.shapeToDraw === 'polygon');
  // A line has nothing to fill. It is the first of what is selected that counts, as it is
  // for the colours shown, and with nothing selected, what is about to be drawn.
  const firstPainted = $derived(session.selectedPainted[0]);
  const isLine = $derived(firstPainted ? isShapeObject(firstPainted) && firstPainted.shape === 'line' : session.shapeToDraw === 'line');
  const hasShape = $derived(session.selectedShapes.length > 0);

  function widthChanged(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const typed = Number(input.value);
    // What width a typed number comes to is the model's to say.
    if (input.value.trim() !== '' && Number.isFinite(typed)) session.setPaint({ strokeWidth: outlineWidthFrom(typed) });
    // Show what was applied, whatever was typed.
    input.value = String(session.paint.strokeWidth);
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

  {#if showsKind}
    <div class="row">
      <span class="label">Kind</span>
      <ShapeKinds {session} />
    </div>
  {/if}

  {#if showsSides}
    <div class="row">
      <span class="label">Sides</span>
      <PolygonSides {session} />
    </div>
  {/if}

  {#if !isLine}
    <div class="row top">
      <span class="label" id="shape-fill-label">Fill</span>
      <ColourPicker
        value={paint.fill}
        colours={FILL_COLOURS}
        allowNone
        labelledby="shape-fill-label"
        onpick={(fill) => session.setPaint({ fill })}
      />
    </div>
  {/if}

  <div class="row top">
    <span class="label" id="shape-outline-label">Outline</span>
    <ColourPicker
      value={paint.stroke}
      allowNone
      labelledby="shape-outline-label"
      onpick={(stroke) => session.setPaint({ stroke })}
    />
  </div>

  <div class="row">
    <label for="shape-width">Width</label>
    <input
      id="shape-width"
      type="number"
      inputmode="decimal"
      min={NARROWEST_OUTLINE}
      max={WIDEST_OUTLINE}
      step={OUTLINE_WIDTH_STEP}
      value={paint.strokeWidth}
      onchange={widthChanged}
      onkeydown={leaveOnEnter}
    />
  </div>

  {#if hasShape && !isLine}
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
