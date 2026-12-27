<script lang="ts">
  import { LAYERS } from '../format';
  import type { LessonObject, PreparedLayer } from '../format';
  import { CLASS_LAYER, isClassInk, movedInClassOn, objectKind, objectName, rowsOn, tapActionOf, unlockedOn } from '../model';
  import type { TapKind } from '../model';
  import { followPointer } from '../tools/follow';
  import KindIcon from './KindIcon.svelte';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  /**
   * The small sign a row carries for what its object does when tapped while
   * teaching, one for each kind, since nothing on the page says: a hand for
   * showing and hiding, an arrow onto a page for going to one, and a chain
   * link for opening a web address.
   */
  const TAP_SIGNS: Record<TapKind, { label: string; title: string; path: string }> = {
    toggle: {
      label: 'Has a tap action',
      title: 'Shows or hides something when tapped',
      path: 'M9 9.500V4.800a1.300 1.300 0 0 1 2.600 0v4.700l3.400.9c.8.200 1.300 1 1.200 1.800l-.5 3.100a2.500 2.500 0 0 1-2.500 2.200H10.500a2.500 2.500 0 0 1-2-1l-2.900-3.900a1.200 1.200 0 0 1 1.800-1.600z',
    },
    jump: {
      label: 'Goes to a page',
      title: 'Goes to a page when tapped',
      path: 'M9 3.500h6.500v13H9M3 10h8.500M8.500 7l3 3-3 3',
    },
    link: {
      label: 'Opens a web link',
      title: 'Opens a web link when tapped',
      path: 'M8.500 11.500a3 3 0 0 0 4.200 0l3-3a3 3 0 0 0-4.200-4.200l-1 1M11.500 8.500a3 3 0 0 0-4.200 0l-3 3a3 3 0 0 0 4.200 4.200l1-1',
    },
  };

  // The prepared layers, top to bottom, the way they are stacked on the page.
  // The class layer is above them all, and is set out on its own below.
  const groups: Array<{ layer: PreparedLayer; name: string }> = [
    { layer: 'upper', name: 'Upper' },
    { layer: 'middle', name: 'Middle' },
    { layer: 'base', name: 'Base' },
  ];

  // The objects in each layer, top first, in the order the model gives their rows. An object that
  // changes is replaced by a fresh copy, so each row below follows its own object and no other.
  // A page can hold thousands of strokes, so the rows are put in order once for all the layers.
  const stacks = $derived.by(() => {
    const rows = rowsOn(session.page);
    return new Map(LAYERS.map((layer) => [layer, rows.filter((object) => object.layer === layer)]));
  });
  // A page can hold thousands of strokes of class ink, so they are one row,
  // dragged and cleared together. Everything else made in class has a row of its own.
  const classInk = $derived(session.page.objects.filter(isClassInk).map((stroke) => stroke.id));
  const madeInClass = $derived(stacks.get(CLASS_LAYER) ?? []);
  const background = $derived(session.page.background);
  // What was dragged while teaching. It is drawn here where it was prepared,
  // and somewhere else while teaching, so the panel says so: otherwise the
  // page jumps when the mode changes and nothing says why.
  const moved = $derived(new Set(movedInClassOn(session.page).map((object) => object.id)));

  // ---- Dragging rows ----
  //
  // Rows are dragged with the pointer, so it works the same with a mouse, a
  // finger or the pen. Nothing changes until the row is dropped.

  /** How far the pointer must travel before a press on a row becomes a drag, in pixels. */
  const DRAG_THRESHOLD = 4;

  interface Drop {
    ids: string[];
    layer: PreparedLayer;
    /** Where the rows would land in that layer, counted from the top among the rows not being dragged. */
    index: number;
    /** Where to draw the line that shows it, in pixels from the top of the panel's contents. */
    y: number;
  }

  let panel: HTMLElement;
  let drop = $state.raw<Drop | null>(null);
  let pressed: { ids: string[]; x: number; y: number } | null = null;
  /** True just after a drop, so the click that ends the drag does not also select. */
  let justDropped = false;

  /**
   * What a drag from an object's row takes: every selected row, if it is one
   * of them, else that row alone. A locked object's row stays where it is, as
   * the object does on the page, so it is not among them.
   */
  function draggedWith(id: string): string[] {
    const selected = session.selection;
    return unlockedOn(session.page, selected.includes(id) ? selected : [id], session.locks).map((object) => object.id);
  }

  function rowPressed(event: PointerEvent, ids: string[]): void {
    // A press on a row with nothing to drag is still a click, which selects it.
    if (event.button !== 0 || ids.length === 0) return;
    pressed = { ids, x: event.clientX, y: event.clientY };
    // Followed the same way as a drag on the page: this pointer only, and Esc drops it.
    followPointer(event.pointerId, { move: dragMoved, up: dragEnded, cancel: dragCancelled });
  }

  function dragMoved(event: PointerEvent): void {
    if (!pressed) return;
    if (!drop && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < DRAG_THRESHOLD) return;
    drop = { ids: pressed.ids, ...dropTarget(event.clientY, pressed.ids) };
  }

  function dragEnded(): void {
    const dropped = drop;
    dragCancelled();
    if (!dropped) return;
    justDropped = true;
    setTimeout(() => (justDropped = false));
    session.restack(dropped.ids, dropped.layer, dropped.index);
  }

  function dragCancelled(): void {
    pressed = null;
    drop = null;
  }

  /**
   * The layer and place under the pointer, ignoring the rows being dragged.
   * Nothing is dropped onto the class layer, so a row dragged over it goes to
   * the top of Upper.
   */
  function dropTarget(clientY: number, ids: readonly string[]): Omit<Drop, 'ids'> {
    const sections = [...panel.querySelectorAll<HTMLElement>('[data-layer]')].filter((section) => section.dataset.layer !== CLASS_LAYER);
    let nearest = sections[0]!;
    let nearestDistance = Infinity;
    for (const section of sections) {
      const box = section.getBoundingClientRect();
      const distance = clientY < box.top ? box.top - clientY : clientY > box.bottom ? clientY - box.bottom : 0;
      if (distance < nearestDistance) {
        nearest = section;
        nearestDistance = distance;
      }
    }

    const dragged = new Set(ids);
    const rows = [...nearest.querySelectorAll<HTMLElement>('[data-row-id]')].filter((row) => !dragged.has(row.dataset.rowId!));
    const boxes = rows.map((row) => row.getBoundingClientRect());
    const index = boxes.filter((box) => clientY > box.top + box.height / 2).length;

    const list = nearest.querySelector('ul')!.getBoundingClientRect();
    const lineAt = boxes[index]?.top ?? boxes.at(-1)?.bottom ?? list.top;
    return {
      layer: nearest.dataset.layer as PreparedLayer,
      index,
      y: lineAt - panel.getBoundingClientRect().top + panel.scrollTop,
    };
  }

  /**
   * A click on a row selects its object alone. With Command it adds the object to the selection, or
   * takes it out. With Shift it selects every row from the one the range runs from to this one: which
   * row that is, is the model's to say, in `rowRange`.
   */
  function rowClicked(event: MouseEvent, id: string): void {
    if (justDropped) return;
    session.selectRow(id, event.shiftKey ? 'range' : event.metaKey ? 'toggle' : 'only');
  }
</script>

{#snippet objectRow(item: LessonObject)}
  {@const selected = session.selection.includes(item.id)}
  {@const name = objectName(item)}
  {@const startsHidden = item.hidden === true}
  {@const locked = item.locked === true}
  {@const action = tapActionOf(item)}
  {@const sign = action && TAP_SIGNS[action.kind]}
  <li class="row" class:selected class:dragging={drop?.ids.includes(item.id)} data-row-id={item.id}>
    <button
      type="button"
      class="pick"
      aria-pressed={selected}
      title={name}
      onpointerdown={(event) => rowPressed(event, draggedWith(item.id))}
      onclick={(event) => rowClicked(event, item.id)}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true"><KindIcon kind={objectKind(item)} /></svg>
      <span class="name">{name}</span>
      <!-- It was dragged in class, and is drawn there, not here, while teaching. -->
      {#if moved.has(item.id)}
        <svg class="moved-mark" viewBox="0 0 20 20" role="img" aria-label="Moved in class">
          <title>Moved in class: while teaching it shows where it was dragged to</title>
          <path d="M4 16 14 6M9 6h5v5" />
        </svg>
      {/if}
      <!-- Tapping it while teaching does something, and the sign says what kind of thing. -->
      {#if sign}
        <svg class="tap" viewBox="0 0 20 20" role="img" aria-label={sign.label}>
          <title>{sign.title}</title>
          <path d={sign.path} />
        </svg>
      {/if}
    </button>
    <button
      type="button"
      class="eye"
      aria-label="Starts hidden"
      aria-pressed={startsHidden}
      title={startsHidden ? 'Hidden when the lesson starts' : 'Shown when the lesson starts'}
      onclick={() => session.setStartsHidden(item.id, !startsHidden)}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5Z" />
        <circle cx="10" cy="10" r="2.2" />
        {#if startsHidden}<path d="m4 16 12-12" />{/if}
      </svg>
    </button>
    <!-- What the padlock shows is the lock itself, which Ignore Locks leaves as it is. -->
    <button
      type="button"
      class="lock"
      aria-label="Locked"
      aria-pressed={locked}
      title={locked ? 'Locked: it stays where it is on the page' : 'Not locked'}
      onclick={() => session.setLocked(item.id, !locked)}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="5" y="9" width="10" height="7" rx="1.2" />
        {#if locked}
          <path d="M7.2 9V6.8a2.8 2.8 0 0 1 5.6 0V9" />
        {:else}
          <path d="M7.2 9V6.8a2.8 2.8 0 0 1 5.4-1" />
        {/if}
      </svg>
    </button>
  </li>
{/snippet}

<aside class="panel" aria-label="Layers" bind:this={panel}>
  <h2>Layers</h2>

  <!-- Only when the page carries moves from a class. Reset Page is in the
       page's menu too, but nothing there says that there is anything to reset. -->
  {#if moved.size > 0}
    <section class="moved" role="note" aria-label="Moved in class">
      <p>
        {moved.size === 1 ? '1 object on this page was' : `${moved.size} objects on this page were`} moved in class. While teaching,
        {moved.size === 1 ? 'it shows where it was' : 'they show where they were'} dragged to, not where
        {moved.size === 1 ? 'it is' : 'they are'} here.
      </p>
      <button
        type="button"
        class="clear"
        title="Puts back what was moved while teaching, and empties the class layer"
        onclick={() => session.resetPage()}
      >
        Reset Page
      </button>
    </section>
  {/if}

  <!-- What was made while teaching. Its rows are dragged down to keep what
       they stand for, and nothing is dragged up into it. -->
  <section data-layer={CLASS_LAYER} aria-label="Class layer">
    <h3>Class</h3>
    <ul>
      {#if classInk.length > 0}
        <li class="row" class:dragging={drop?.ids.includes(classInk[0]!)}>
          <button
            type="button"
            class="pick"
            title="Drag down to a layer to keep this ink"
            onpointerdown={(event) => rowPressed(event, classInk)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><KindIcon kind="ink" /></svg>
            <span class="name">Class ink</span>
            <span class="detail">{classInk.length === 1 ? '1 stroke' : `${classInk.length} strokes`}</span>
          </button>
          <!-- Named in full, so that it is not taken for another Clear button. -->
          <button type="button" class="clear" aria-label="Clear class ink" onclick={() => session.clearClassInk()}>Clear</button>
        </li>
      {/if}
      {#each madeInClass as item (item.id)}
        {@render objectRow(item)}
      {/each}
      {#if classInk.length === 0 && madeInClass.length === 0}
        <li class="empty">Nothing here</li>
      {/if}
    </ul>
  </section>

  {#each groups as group (group.layer)}
    <section data-layer={group.layer} aria-label="{group.name} layer">
      <h3>{group.name}</h3>
      <ul>
        {#each stacks.get(group.layer) ?? [] as item (item.id)}
          {@render objectRow(item)}
        {:else}
          <li class="empty">Nothing here</li>
        {/each}
      </ul>
    </section>
  {/each}

  <div class="fixed-row background">
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <rect x="5" y="9" width="10" height="7" rx="1.2" />
      <path d="M7.2 9V6.8a2.8 2.8 0 0 1 5.6 0V9" />
    </svg>
    <span class="name">Background</span>
    <span class="detail">{background ? `PDF page ${background.pdfPage}` : 'Blank'}</span>
  </div>

  {#if drop}
    <div class="drop-line" style:top="{drop.y}px"></div>
  {/if}
</aside>

<style>
  .panel {
    position: relative;
    grid-area: layers;
    min-width: 0;
    overflow-y: auto;
    padding-bottom: 12px;
    background: var(--chrome);
    border-right: 1px solid var(--border);
  }

  h2,
  h3 {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-muted);
  }

  h2 {
    padding: 10px 12px;
  }

  h3 {
    padding: 10px 12px 4px;
    font-size: 0.75rem;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  ul {
    margin: 0;
    padding: 0 6px;
    list-style: none;
  }

  .row,
  .fixed-row {
    display: flex;
    align-items: center;
    min-height: 30px;
    border-radius: 6px;
  }

  .fixed-row {
    gap: 8px;
    margin: 0 6px;
    padding: 0 6px;
    color: var(--text-muted);
  }

  .fixed-row.background {
    margin-top: 10px;
  }

  .row:hover {
    background: var(--chrome-hover);
  }

  .row.selected {
    background: var(--accent);
    color: #fff;
  }

  .row.dragging {
    opacity: 0.45;
  }

  .pick {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 8px;
    min-width: 0;
    height: 30px;
    padding: 0 6px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    text-align: left;
    cursor: default;
    /* A drag on a row reorders it, even by touch, instead of scrolling the list. */
    touch-action: none;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .detail {
    flex: none;
    font-size: 0.8125rem;
  }

  .eye,
  .lock {
    display: grid;
    flex: none;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    cursor: pointer;
    opacity: 0.55;
  }

  .eye:hover,
  .eye[aria-pressed='true'],
  .lock:hover,
  .lock[aria-pressed='true'] {
    opacity: 1;
  }

  .clear {
    flex: none;
    height: 24px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    cursor: pointer;
  }

  .clear:disabled {
    background: none;
    color: var(--text-disabled);
    cursor: default;
  }

  /* The note that the page carries moves from a class. */
  .moved {
    margin: 0 8px 6px;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    font-size: 0.8125rem;
    color: var(--text);
  }

  .moved p {
    margin: 0 0 8px;
  }

  .moved-mark {
    color: var(--accent, #0b6e8f);
  }

  .empty {
    padding: 4px 6px;
    font-size: 0.8125rem;
    color: var(--text-disabled);
  }

  svg {
    flex: none;
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .drop-line {
    position: absolute;
    right: 6px;
    left: 6px;
    height: 2px;
    margin-top: -1px;
    border-radius: 1px;
    background: var(--accent);
    pointer-events: none;
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .row.selected button:focus-visible {
    outline-color: #fff;
  }
</style>
