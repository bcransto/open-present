<script lang="ts">
  import { isTextObject } from '../format';
  import type { LayerName } from '../format';
  import { withKey } from '../keymap';
  import { angleOf, canBeFlipped, frameOf, isLocked } from '../model';
  import type { Alignment, Axis, FrameField, StackShift } from '../model';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  const count = $derived(session.selection.length);
  /** How many of the selected objects a lock does not hold: those that centring on the page would move. */
  const free = $derived(session.selectedObjects.filter((object) => !isLocked(object, session.locks)).length);

  // An object that changes is replaced by a fresh copy, so this follows it.
  const only = $derived(session.onlySelected);
  /** The place and size of the one selected object, when it is of a kind that has them to type. */
  const placed = $derived.by(() => {
    const frame = only && frameOf(only);
    if (!only || !frame) return null;
    // Only a text box can be told to fit its width to its words. `null` for anything else.
    // A locked object can be selected by its row, but its place and size cannot be typed.
    return { ...frame, fitsWidth: isTextObject(only) ? only.autoWidth === true : null, locked: isLocked(only, session.locks) };
  });
  /**
   * How the one selected object is turned and flipped from here. Its angle
   * can be typed if it shows one: ink does not. It is offered a flip only if
   * flipping it shows: a line, a stroke of ink, a polygon or a picture. A locked object, selected
   * by its row, is not turned or flipped.
   */
  const turning = $derived.by(() => {
    if (!only) return null;
    const angle = angleOf(only);
    const flips = canBeFlipped(only);
    return angle === null && !flips ? null : { angle, flips, locked: isLocked(only, session.locks) };
  });
  const layer = $derived(session.selectionLayer);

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

  const centrings: Array<{ value: Axis; name: string; icon: string }> = [
    { value: 'horizontal', name: 'Centre on the page horizontally', icon: 'M3 2h14v16H3zM10 2v5M10 13v5M6 7h8v6H6z' },
    { value: 'vertical', name: 'Centre on the page vertically', icon: 'M3 2h14v16H3zM3 10h4M13 10h4M7 6h6v8H7z' },
  ];

  const flips: Array<{ value: Axis; name: string; icon: string }> = [
    { value: 'horizontal', name: 'Flip left to right', icon: 'M10 3v14M7 6 3 10l4 4zM13 6l4 4-4 4z' },
    { value: 'vertical', name: 'Flip top to bottom', icon: 'M3 10h14M6 7l4-4 4 4zM6 13l4 4 4-4z' },
  ];

  const spreads: Array<{ value: Axis; name: string; icon: string }> = [
    { value: 'horizontal', name: 'Distribute horizontally', icon: 'M3 3v14M17 3v14M6 7h2.5v6H6zM11.5 7H14v6h-2.5z' },
    { value: 'vertical', name: 'Distribute vertically', icon: 'M3 3h14M3 17h14M7 6h6v2.5H7zM7 11.5h6V14H7z' },
  ];

  /** Shown to one decimal place, which is finer than anyone places things by hand. */
  const shown = (value: number): string => String(Math.round(value * 10) / 10);

  function numberChanged(event: Event, field: FrameField): void {
    const input = event.currentTarget as HTMLInputElement;
    const value = Number(input.value);
    // What typing a number does to each kind of object is the model's to say.
    if (input.value.trim() !== '' && Number.isFinite(value)) session.setFrameField(field, value);
    // Show what was applied, or put back what was there if the change was refused.
    const now = session.onlySelected && frameOf(session.onlySelected)?.[field];
    if (typeof now === 'number') input.value = shown(now);
  }

  function angleChanged(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const value = Number(input.value);
    // What an angle does to each kind of object, and what it is saved as, is the model's to say.
    if (input.value.trim() !== '' && Number.isFinite(value)) session.setAngle(value);
    // Show what was applied, or put back what was there if the change was refused.
    const now = session.onlySelected && angleOf(session.onlySelected);
    if (typeof now === 'number') input.value = shown(now);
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
        <input type="number" step="1" value={shown(placed.x)} disabled={placed.locked} onchange={(e) => numberChanged(e, 'x')} onkeydown={leaveOnEnter} />
      </label>
      <label>
        <span>Y</span>
        <input type="number" step="1" value={shown(placed.y)} disabled={placed.locked} onchange={(e) => numberChanged(e, 'y')} onkeydown={leaveOnEnter} />
      </label>
      <label>
        <span>W</span>
        <input
          type="number"
          step="1"
          value={shown(placed.width)}
          disabled={placed.locked}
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
            disabled={placed.locked}
            onchange={(e) => numberChanged(e, 'height')}
            onkeydown={leaveOnEnter}
          />
        </label>
      {/if}
    </div>
    {#if placed.fitsWidth !== null}
      <label class="check">
        <input
          type="checkbox"
          checked={placed.fitsWidth}
          onchange={(event) => session.setFitsWidth(event.currentTarget.checked)}
        />
        Fit width to text
      </label>
    {/if}
  {/if}

  {#if turning}
    {#if turning.angle !== null}
      <label class="row">
        <span class="label">Angle</span>
        <input
          type="number"
          step="15"
          aria-label="Angle"
          title="Degrees clockwise"
          value={shown(turning.angle)}
          disabled={turning.locked}
          onchange={angleChanged}
          onkeydown={leaveOnEnter}
        />
      </label>
    {/if}
    {#if turning.flips}
      <div class="row">
        <span class="label" id="arrange-flip-label">Flip</span>
        <div class="group" role="group" aria-labelledby="arrange-flip-label">
          {#each flips as flip (flip.value)}
            <button
              type="button"
              class="toggle"
              aria-label={flip.name}
              title={flip.name}
              disabled={turning.locked}
              onclick={() => session.flipSelection(flip.value)}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d={flip.icon} /></svg>
            </button>
          {/each}
        </div>
      </div>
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

  <div class="row">
    <span class="label" id="arrange-group-label">Group</span>
    <div class="group segmented" role="group" aria-labelledby="arrange-group-label">
      <button
        type="button"
        class="text-toggle"
        title={session.canGroup ? withKey('Group', 'selection.group') : 'Select two or more objects to group them'}
        disabled={!session.canGroup}
        onclick={() => session.groupSelection()}
      >
        Group
      </button>
      <button
        type="button"
        class="text-toggle"
        title={session.canUngroup ? withKey('Ungroup', 'selection.ungroup') : 'Select an object that is in a group to ungroup it'}
        disabled={!session.canUngroup}
        onclick={() => session.ungroupSelection()}
      >
        Ungroup
      </button>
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
    <span class="label" id="arrange-centre-label">On page</span>
    <div class="group" role="group" aria-labelledby="arrange-centre-label">
      {#each centrings as centring (centring.value)}
        <button
          type="button"
          class="toggle"
          aria-label={centring.name}
          title={free < 1 ? 'What is selected is locked, so it stays where it is' : centring.name}
          disabled={free < 1}
          onclick={() => session.centreSelection(centring.value)}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d={centring.icon} /></svg>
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
          disabled={count < 3}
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

  input[type='number']:disabled {
    background: none;
    color: var(--text-disabled);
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
  .text-toggle:hover:not(:disabled) {
    background: var(--chrome-hover);
  }

  .toggle:disabled,
  .text-toggle:disabled {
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
