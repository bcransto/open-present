<script lang="ts">
  import { isShapeObject, isTextObject } from '../format';
  import type { LayerName } from '../format';
  import type { Alignment, Axis, StackShift } from '../model';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  const count = $derived(session.selection.length);

  // The lesson's objects are changed in place, which Svelte cannot see. So
  // the numbers shown are copied out of the object whenever the lesson changes.
  /** The place and size of the one selected object, when it is a text box or a shape. */
  const placed = $derived.by(() => {
    void session.revision;
    const only = session.onlySelected;
    if (only && isTextObject(only)) {
      return { kind: 'text' as const, x: only.x, y: only.y, width: only.width, height: null, autoWidth: only.autoWidth === true };
    }
    if (only && isShapeObject(only)) {
      return { kind: 'shape' as const, x: only.x, y: only.y, width: only.width, height: only.height, autoWidth: false };
    }
    return null;
  });
  const layer = $derived.by(() => {
    void session.revision;
    return session.selectionLayer;
  });

  const layers: Array<{ value: LayerName; name: string }> = [
    { value: 'base', name: 'Base' },
    { value: 'middle', name: 'Middle' },
    { value: 'upper', name: 'Upper' },
  ];

  const shifts: Array<{ value: StackShift; name: string; icon: string }> = [
    { value: 'front', name: 'Bring to front', icon: 'M10 15V5m0 0L6 9m4-4 4 4M4.5 3h11' },
    { value: 'forward', name: 'Bring forward', icon: 'M10 16V5m0 0L6 9m4-4 4 4' },
    { value: 'backward', name: 'Send backward', icon: 'M10 4v11m0 0-4-4m4 4 4-4' },
    { value: 'back', name: 'Send to back', icon: 'M10 5v10m0 0-4-4m4 4 4-4M4.5 17h11' },
  ];

  const alignments: Array<{ value: Alignment; name: string; icon: string }> = [
    { value: 'left', name: 'Align left edges', icon: 'M4 3v14M7 6h9v3H7zM7 11h5v3H7z' },
    { value: 'center', name: 'Align horizontal centres', icon: 'M10 3v14M5 6h10v3H5zM7 11h6v3H7z' },
    { value: 'right', name: 'Align right edges', icon: 'M16 3v14M4 6h9v3H4zM8 11h5v3H8z' },
    { value: 'top', name: 'Align top edges', icon: 'M3 4h14M6 7h3v9H6zM11 7h3v5h-3z' },
    { value: 'middle', name: 'Align vertical centres', icon: 'M3 10h14M6 5h3v10H6zM11 7h3v6h-3z' },
    { value: 'bottom', name: 'Align bottom edges', icon: 'M3 16h14M6 4h3v9H6zM11 8h3v5h-3z' },
  ];

  const spreads: Array<{ value: Axis; name: string; icon: string }> = [
    { value: 'horizontal', name: 'Distribute horizontally', icon: 'M3 3v14M17 3v14M6 7h2.5v6H6zM11.5 7H14v6h-2.5z' },
    { value: 'vertical', name: 'Distribute vertically', icon: 'M3 3h14M3 17h14M7 6h6v2.5H7zM7 11.5h6V14H7z' },
  ];

  /** Shown to one decimal place, which is finer than anyone places things by hand. */
  const shown = (value: number): string => String(Math.round(value * 10) / 10);

  type Field = 'x' | 'y' | 'width' | 'height';
  const fieldNames: Record<Field, string> = { x: 'Move', y: 'Move', width: 'Resize', height: 'Resize' };

  function numberChanged(event: Event, field: Field): void {
    const input = event.currentTarget as HTMLInputElement;
    const value = Number(input.value);
    if (placed && input.value.trim() !== '' && Number.isFinite(value)) {
      // Typing a width for a text box makes it wrap at that width from then on.
      const patch =
        placed.kind === 'text' && field === 'width' ? { width: Math.max(10, value), autoWidth: false } : { [field]: value };
      session.changeSelected(patch, fieldNames[field]);
    }
    // Show what was applied, or put back what was there if the change was refused.
    const now = session.onlySelected as Record<Field, number> | null;
    if (now) input.value = shown(now[field]);
  }

  // Enter applies the value and lets go of the field, so the tool and page
  // keys work again straight away.
  function leaveOnEnter(event: KeyboardEvent): void {
    if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
  }
</script>

<section aria-label="Arrange">
  <h2>Arrange</h2>

  {#if placed}
    <div class="numbers">
      <label>
        <span>X</span>
        <input type="number" step="1" value={shown(placed.x)} onchange={(e) => numberChanged(e, 'x')} onkeydown={leaveOnEnter} />
      </label>
      <label>
        <span>Y</span>
        <input type="number" step="1" value={shown(placed.y)} onchange={(e) => numberChanged(e, 'y')} onkeydown={leaveOnEnter} />
      </label>
      <label>
        <span>W</span>
        <input
          type="number"
          step="1"
          value={shown(placed.width)}
          onchange={(e) => numberChanged(e, 'width')}
          onkeydown={leaveOnEnter}
        />
      </label>
      {#if placed.height !== null}
        <label>
          <span>H</span>
          <input
            type="number"
            step="1"
            value={shown(placed.height)}
            onchange={(e) => numberChanged(e, 'height')}
            onkeydown={leaveOnEnter}
          />
        </label>
      {/if}
    </div>
    {#if placed.kind === 'text'}
      <label class="check">
        <input
          type="checkbox"
          checked={placed.autoWidth}
          onchange={(event) =>
            session.changeSelected({ autoWidth: event.currentTarget.checked ? true : undefined }, 'Change Width')}
        />
        Fit width to text
      </label>
    {/if}
  {/if}

  <div class="row">
    <span class="label" id="arrange-layer-label">Layer</span>
    <div class="group segmented" role="group" aria-labelledby="arrange-layer-label">
      {#each layers as option (option.value)}
        <button
          type="button"
          class="text-toggle"
          aria-pressed={layer === option.value}
          onclick={() => session.moveSelectionToLayer(option.value)}
        >
          {option.name}
        </button>
      {/each}
    </div>
  </div>

  <div class="row">
    <span class="label" id="arrange-order-label">Order</span>
    <div class="group" role="group" aria-labelledby="arrange-order-label">
      {#each shifts as shift (shift.value)}
        <button type="button" class="toggle" aria-label={shift.name} title={shift.name} onclick={() => session.shiftSelection(shift.value)}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d={shift.icon} /></svg>
        </button>
      {/each}
    </div>
  </div>

  <div class="row top">
    <span class="label" id="arrange-align-label">Align</span>
    <div class="group wrap" role="group" aria-labelledby="arrange-align-label">
      {#each alignments as alignment (alignment.value)}
        <button
          type="button"
          class="toggle"
          aria-label={alignment.name}
          title={count < 2 ? 'Select two or more objects to align them' : alignment.name}
          disabled={count < 2}
          onclick={() => session.alignSelection(alignment.value)}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d={alignment.icon} /></svg>
        </button>
      {/each}
    </div>
  </div>

  <div class="row">
    <span class="label" id="arrange-spread-label">Spread</span>
    <div class="group" role="group" aria-labelledby="arrange-spread-label">
      {#each spreads as spread (spread.value)}
        <button
          type="button"
          class="toggle"
          aria-label={spread.name}
          title={count < 3 ? 'Select three or more objects to space them evenly' : spread.name}
          disabled={count < 2}
          onclick={() => session.distributeSelection(spread.value)}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d={spread.icon} /></svg>
        </button>
      {/each}
    </div>
  </div>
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

  .numbers {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px 10px;
    margin-bottom: 8px;
  }

  .numbers label {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--text-muted);
  }

  .numbers span {
    width: 14px;
  }

  input[type='number'] {
    width: 100%;
    min-width: 0;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    font: inherit;
    font-variant-numeric: tabular-nums;
    user-select: text;
  }

  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
    margin-bottom: 6px;
    color: var(--text);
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

  .label {
    color: var(--text-muted);
  }

  .group {
    display: flex;
    gap: 4px;
  }

  .group.wrap {
    flex-wrap: wrap;
    max-width: 112px;
  }

  .toggle,
  .text-toggle {
    display: grid;
    place-items: center;
    height: 30px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    cursor: pointer;
  }

  .toggle {
    width: 34px;
  }

  /* The three layer buttons share the row's width, so they still fit when the
     panel is narrowed by a scrollbar. */
  .group.segmented {
    min-width: 0;
  }

  .text-toggle {
    flex: 1;
    min-width: 0;
    padding: 0 4px;
  }

  .toggle:hover:not(:disabled),
  .text-toggle:hover {
    background: var(--chrome-hover);
  }

  .toggle:disabled {
    background: none;
    color: var(--text-disabled);
    cursor: default;
  }

  .text-toggle[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }

  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
