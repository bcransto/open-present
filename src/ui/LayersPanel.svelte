<script lang="ts">
  import type { LayerName } from '../format';
  import { hasAction, objectKind, objectName, stackOf } from '../model';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  // Top to bottom, the way the layers are stacked on the page.
  const groups: Array<{ layer: LayerName; name: string }> = [
    { layer: 'upper', name: 'Upper' },
    { layer: 'middle', name: 'Middle' },
    { layer: 'base', name: 'Base' },
  ];

  /** What one row shows. */
  interface Row {
    id: string;
    name: string;
    kind: ReturnType<typeof objectKind>;
    hidden: boolean;
    /** True if tapping it while teaching shows or hides something. */
    button: boolean;
  }

  // The lesson's objects are changed in place, which Svelte cannot see. So
  // each row is built fresh from its object whenever the lesson changes.
  const stacks = $derived.by(() => {
    void session.revision;
    const objects = session.page.objects;
    return new Map(
      groups.map(({ layer }) => [
        layer,
        stackOf(objects, layer).map(
          (object): Row => ({
            id: object.id,
            name: objectName(object),
            kind: objectKind(object),
            hidden: object.hidden === true,
            button: hasAction(object),
          }),
        ),
      ]),
    );
  });
  const classInk = $derived.by(() => {
    void session.revision;
    return session.page.classInk.length;
  });
  const background = $derived(session.page.background);

  // ---- Dragging rows ----
  //
  // Rows are dragged with the pointer, so it works the same with a mouse, a
  // finger or the pen. Nothing changes until the row is dropped.

  /** How far the pointer must travel before a press on a row becomes a drag, in pixels. */
  const DRAG_THRESHOLD = 4;

  interface Drop {
    ids: string[];
    layer: LayerName;
    /** Where the rows would land in that layer, counted from the top among the rows not being dragged. */
    index: number;
    /** Where to draw the line that shows it, in pixels from the top of the panel's contents. */
    y: number;
  }

  let panel: HTMLElement;
  let drop = $state.raw<Drop | null>(null);
  let pressed: { id: string; x: number; y: number } | null = null;
  /** True just after a drop, so the click that ends the drag does not also select. */
  let justDropped = false;

  function rowPressed(event: PointerEvent, id: string): void {
    if (event.button !== 0) return;
    pressed = { id, x: event.clientX, y: event.clientY };
    window.addEventListener('pointermove', dragMoved);
    window.addEventListener('pointerup', dragEnded);
    window.addEventListener('pointercancel', dragCancelled);
  }

  function dragMoved(event: PointerEvent): void {
    if (!pressed) return;
    if (!drop && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < DRAG_THRESHOLD) return;
    // Dragging one of several selected rows takes them all.
    const selected = session.selection;
    const ids = selected.includes(pressed.id) ? [...selected] : [pressed.id];
    drop = { ids, ...dropTarget(event.clientY, ids) };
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
    window.removeEventListener('pointermove', dragMoved);
    window.removeEventListener('pointerup', dragEnded);
    window.removeEventListener('pointercancel', dragCancelled);
  }

  /** The layer and place under the pointer, ignoring the rows being dragged. */
  function dropTarget(clientY: number, ids: readonly string[]): Omit<Drop, 'ids'> {
    const sections = [...panel.querySelectorAll<HTMLElement>('[data-layer]')];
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

    const rows = [...nearest.querySelectorAll<HTMLElement>('[data-row-id]')].filter(
      (row) => !ids.includes(row.dataset.rowId!),
    );
    const boxes = rows.map((row) => row.getBoundingClientRect());
    const index = boxes.filter((box) => clientY > box.top + box.height / 2).length;

    const list = nearest.querySelector('ul')!.getBoundingClientRect();
    const lineAt = boxes[index]?.top ?? boxes.at(-1)?.bottom ?? list.top;
    return {
      layer: nearest.dataset.layer as LayerName,
      index,
      y: lineAt - panel.getBoundingClientRect().top + panel.scrollTop,
    };
  }

  function rowClicked(event: MouseEvent, id: string): void {
    if (justDropped) return;
    session.selectRow(id, event.shiftKey || event.metaKey);
  }
</script>

<aside class="panel" aria-label="Layers" bind:this={panel}>
  <h2>Layers</h2>

  <div class="fixed-row">
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 13c2-6 4 4 6-2s3 3 4-1 2 1 4-2" /></svg>
    <span class="name">Class ink</span>
    <button type="button" class="clear" disabled={classInk === 0} onclick={() => session.clearClassInk()}>
      Clear
    </button>
  </div>

  {#each groups as group (group.layer)}
    {@const rows = stacks.get(group.layer) ?? []}
    <section data-layer={group.layer} aria-label="{group.name} layer">
      <h3>{group.name}</h3>
      <ul>
        {#each rows as item (item.id)}
          {@const selected = session.selection.includes(item.id)}
          <li class="row" class:selected class:dragging={drop?.ids.includes(item.id)} data-row-id={item.id}>
            <button
              type="button"
              class="pick"
              aria-pressed={selected}
              title={item.name}
              onpointerdown={(event) => rowPressed(event, item.id)}
              onclick={(event) => rowClicked(event, item.id)}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                {#if item.kind === 'text'}
                  <path d="M5 6.5V5h10v1.5M10 5v10M8 15h4" />
                {:else if item.kind === 'shape'}
                  <rect x="4" y="5.5" width="12" height="9" rx="1" />
                {:else if item.kind === 'ink'}
                  <path d="M3 13c2-6 4 4 6-2s3 3 4-1 2 1 4-2" />
                {:else}
                  <circle cx="10" cy="10" r="5.5" />
                {/if}
              </svg>
              <span class="name">{item.name}</span>
              {#if item.button}
                <svg class="tap" viewBox="0 0 20 20" role="img" aria-label="Has a tap action">
                  <title>Shows or hides something when tapped</title>
                  <path d="M9 9.500V4.800a1.300 1.300 0 0 1 2.600 0v4.700l3.400.9c.8.200 1.300 1 1.200 1.800l-.5 3.100a2.500 2.500 0 0 1-2.500 2.200H10.500a2.500 2.500 0 0 1-2-1l-2.900-3.900a1.200 1.200 0 0 1 1.800-1.600z" />
                </svg>
              {/if}
            </button>
            <button
              type="button"
              class="eye"
              aria-label="Starts hidden"
              aria-pressed={item.hidden}
              title={item.hidden ? 'Hidden when the lesson starts' : 'Shown when the lesson starts'}
              onclick={() => session.setStartsHidden(item.id, !item.hidden)}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5Z" />
                <circle cx="10" cy="10" r="2.2" />
                {#if item.hidden}<path d="m4 16 12-12" />{/if}
              </svg>
            </button>
          </li>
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

  .eye {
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
  .eye[aria-pressed='true'] {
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
