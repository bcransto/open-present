<script lang="ts">
  import { onMount } from 'svelte';
  import { objectName } from '../model';
  import type { LibraryEntry } from '../storage/library';
  import { followPointer } from '../tools/follow';
  import type { PageView } from '../view/page-view';
  import ItemPicture from './ItemPicture.svelte';
  import type { Library } from './library.svelte';
  import type { Session } from './session.svelte';

  interface Props {
    session: Session;
    library: Library;
    /** Gives the page area, which says where on the page an item is dropped. */
    view: () => PageView | null;
  }

  let { session, library, view }: Props = $props();

  const now = $derived(library.state);

  // Nothing tells the window when the folder changes, in Finder or in another
  // window. So it is looked at when this panel opens, and again whenever the
  // window is come back to, which is when a file could have been put there.
  onMount(() => {
    const look = (): void => void library.refresh();
    look();
    window.addEventListener('focus', look);
    return () => window.removeEventListener('focus', look);
  });

  // ---- Saving what is selected ----

  /** The name being typed for a new item, while one is being named. */
  let naming = $state<string | null>(null);

  function startNaming(): void {
    // Named after the first thing in it, to be typed over.
    const [first] = session.selectedObjects;
    naming = first ? objectName(first) : '';
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (naming !== null && (await library.saveSelection(naming))) naming = null;
  }

  // ---- Renaming ----

  /** The item being renamed, by its file, and the name being typed for it. */
  let renaming = $state<{ fileName: string; name: string } | null>(null);

  async function rename(event: SubmitEvent, entry: LibraryEntry): Promise<void> {
    event.preventDefault();
    if (renaming && (await library.rename(entry, renaming.name))) renaming = null;
  }

  /** Esc in a name field gives up the name, and does nothing else: it does not also let go of the selection. */
  function escapes(event: KeyboardEvent, giveUp: () => void): void {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    giveUp();
  }

  /** Puts the caret in a name field as it appears, with the name selected to be typed over. */
  function typedOver(field: HTMLInputElement): void {
    field.focus();
    field.select();
  }

  // ---- Placing an item ----
  //
  // A click puts an item on the page where a paste would. A drag onto the
  // page puts it where it is let go. The drag is followed with the pointer,
  // so it works the same with a mouse, a finger or the pen, and Esc drops it.

  /** How far the pointer must travel before a press on an item becomes a drag, in pixels. */
  const DRAG_THRESHOLD = 4;
  /** How big the outline of a dragged item is before it reaches the page, as a part of its size. */
  const OFF_PAGE_SCALE = 0.5;

  /** The item pressed, where it was pressed, and how big what it holds is, in points. */
  let pressed: { entry: LibraryEntry; x: number; y: number; size: readonly [number, number] } | null = null;
  /** Drops the press being followed, if one is. */
  let dropPress: (() => void) | null = null;
  /** The item being dragged, where the pointer has it, and how big what it holds would be on the page, in screen pixels. */
  let carried = $state.raw<{ entry: LibraryEntry; x: number; y: number; width: number; height: number } | null>(null);
  /**
   * True once the press now under way, or the last one, has become a drag.
   * The click the browser makes of that press is then no click to place by,
   * whether the drag was let go or dropped with Esc. A press starts it false.
   */
  let becameADrag = false;

  /** The page area, if a point on screen is over it. */
  function pageAreaAt(clientX: number, clientY: number): PageView | null {
    const stage = view();
    if (!stage) return null;
    const area = stage.viewport.getBoundingClientRect();
    const over = clientX >= area.left && clientX <= area.right && clientY >= area.top && clientY <= area.bottom;
    return over ? stage : null;
  }

  function itemPressed(event: PointerEvent, entry: LibraryEntry): void {
    if (event.button !== 0 || !entry.read.ok) return;
    pressed = { entry, x: event.clientX, y: event.clientY, size: session.sizeOfItem(entry.read.item) };
    becameADrag = false;
    dropPress = followPointer(event.pointerId, { move: dragMoved, up: dragEnded, cancel: dragCancelled });
  }

  // A drag is for the page that was in view when it began. If the page is
  // turned or changed under it, by a key pressed part-way, or the mode is
  // changed, it is dropped, as a drag on the page is: see `PageStage`. Placing
  // an item changes the page too, but only after its own drag has ended.
  const page = $derived(session.page);
  const mode = $derived(session.mode);
  $effect(() => {
    void page;
    void mode;
    return () => dropPress?.();
  });

  function dragMoved(event: PointerEvent): void {
    if (!pressed) return;
    if (!carried && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < DRAG_THRESHOLD) return;
    becameADrag = true;
    const [width, height] = pressed.size;
    const scale = pageAreaAt(event.clientX, event.clientY)?.scale ?? OFF_PAGE_SCALE;
    carried = { entry: pressed.entry, x: event.clientX, y: event.clientY, width: width * scale, height: height * scale };
  }

  function dragEnded(event: PointerEvent): void {
    const dropped = carried && pressed;
    dragCancelled();
    if (!dropped) return;
    // Let go anywhere but over the page area, it is not placed. The grey beside the page is part of that
    // area, as it is for a picture file dropped there: the item is then moved onto the page.
    const stage = pageAreaAt(event.clientX, event.clientY);
    if (!stage) return;
    // Its middle goes under the pointer, as the outline showed it.
    const [x, y] = stage.pagePoint(event.clientX, event.clientY);
    const [width, height] = dropped.size;
    library.place(dropped.entry, [x - width / 2, y - height / 2]);
  }

  function dragCancelled(): void {
    dropPress = null;
    pressed = null;
    carried = null;
  }

  function itemClicked(event: MouseEvent, entry: LibraryEntry): void {
    // A click made with the keyboard comes of no press, and counts none: whatever the last press became is not its concern.
    const ofAPress = event.detail > 0;
    if (ofAPress && becameADrag) return;
    library.place(entry, null);
  }
</script>

<aside class="panel" aria-label="Library">
  <h2>Library</h2>

  {#if now.is === 'looking'}
    <!-- Before the folder has been read for the first time, which on a big folder takes a moment. -->
    <p class="looking" role="status">Looking in the folder…</p>
  {:else if now.is === 'unchosen'}
    <section class="note">
      <p>The library keeps objects to use again in any lesson. Each is a file in a folder on this Mac, which you choose once.</p>
      <button type="button" class="plain" onclick={() => library.choose()}>Choose Folder…</button>
    </section>
  {:else if now.is === 'unallowed'}
    <section class="note">
      <p>Chrome has to be allowed to use the folder “{now.folder}” again. It asks each time it is restarted, unless you tell it to allow this every time.</p>
      <button type="button" class="plain" onclick={() => library.allow()}>Allow “{now.folder}”</button>
      <button type="button" class="plain" onclick={() => library.choose()}>Choose Another Folder…</button>
    </section>
  {:else if now.is === 'unreadable'}
    <section class="note">
      <p role="alert">{now.why}</p>
      <button type="button" class="plain" onclick={() => library.refresh()}>Look Again</button>
      <button type="button" class="plain" onclick={() => library.choose()}>Choose Another Folder…</button>
    </section>
  {:else if now.is === 'open'}
    <section class="saving">
      {#if naming === null}
        <button
          type="button"
          class="plain"
          disabled={!session.canSaveSelection}
          title={session.canSaveSelection ? 'Saves what is selected on the page as an item of the library' : 'Select something on the page to save it'}
          onclick={startNaming}
        >
          Save Selection…
        </button>
      {:else}
        <form onsubmit={save}>
          <input
            type="text"
            aria-label="Name of the new item"
            bind:value={naming}
            onkeydown={(event) => escapes(event, () => (naming = null))}
            {@attach typedOver}
          />
          <div class="buttons">
            <button type="submit" class="plain" disabled={!session.canSaveSelection}>Save</button>
            <button type="button" class="plain" onclick={() => (naming = null)}>Cancel</button>
          </div>
        </form>
      {/if}
    </section>

    <ul class="items">
      {#each now.entries as entry (entry)}
        {#if entry.read.ok}
          <li class="item" class:carried={carried?.entry === entry}>
            <button
              type="button"
              class="place"
              aria-label={entry.name}
              title="Click to put it on the page, or drag it to where it goes"
              onpointerdown={(event) => itemPressed(event, entry)}
              onclick={(event) => itemClicked(event, entry)}
            >
              <ItemPicture item={entry.read.item} width={92} height={64} />
            </button>
            {#if renaming?.fileName === entry.fileName}
              <form onsubmit={(event) => rename(event, entry)}>
                <input
                  type="text"
                  aria-label="New name for {entry.name}"
                  bind:value={renaming.name}
                  onkeydown={(event) => escapes(event, () => (renaming = null))}
                  onblur={() => (renaming = null)}
                  {@attach typedOver}
                />
              </form>
            {:else}
              <div class="foot">
                <span class="name" title={entry.name}>{entry.name}</span>
                <button
                  type="button"
                  class="mini"
                  aria-label="Rename {entry.name}"
                  title="Rename"
                  onclick={() => (renaming = { fileName: entry.fileName, name: entry.name })}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16l1-4 8.500-8.500 3 3L8 15zM11.500 5.500l3 3" /></svg>
                </button>
                <button type="button" class="mini" aria-label="Remove {entry.name}" title="Remove from the library" onclick={() => library.remove(entry)}>
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.500 6h11M8 6V4h4v2M6 6l.700 10h6.600L14 6" /></svg>
                </button>
              </div>
            {/if}
          </li>
        {:else}
          <!-- A lesson file in the folder that is no item. It is shown, so that a file seen in Finder is not missing here without a word. -->
          <li class="item unreadable">
            <div class="place" title={entry.read.why}>?</div>
            <div class="foot"><span class="name" title={entry.name}>{entry.name}</span></div>
            <p class="why">{entry.read.why}</p>
          </li>
        {/if}
      {:else}
        <li class="empty">Nothing here yet. Select something on the page and save it, or put a lesson of one page in the folder.</li>
      {/each}
    </ul>

    <section class="folder">
      <span class="name" title="The folder the library is kept in">{now.folder}</span>
      <button type="button" class="plain" onclick={() => library.choose()}>Change…</button>
    </section>
  {/if}

  <!-- The item being dragged: an outline of the size it would be on the page, with its middle under the pointer. -->
  {#if carried}
    <div
      class="carried-outline"
      style:left="{carried.x - carried.width / 2}px"
      style:top="{carried.y - carried.height / 2}px"
      style:width="{carried.width}px"
      style:height="{carried.height}px"
    ></div>
  {/if}
</aside>

<style>
  .panel {
    grid-area: layers;
    min-width: 0;
    overflow-y: auto;
    padding-bottom: 12px;
    background: var(--chrome);
    border-right: 1px solid var(--border);
  }

  h2 {
    margin: 0;
    padding: 10px 12px;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-muted);
  }

  .note,
  .saving,
  .folder {
    padding: 0 12px 10px;
  }

  .looking {
    margin: 0;
    padding: 0 12px 10px;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .note p {
    margin: 0 0 10px;
    font-size: 0.8125rem;
  }

  .note .plain {
    display: block;
    margin-bottom: 6px;
  }

  .plain {
    min-height: 28px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    cursor: pointer;
  }

  .plain:disabled {
    background: none;
    color: var(--text-disabled);
    cursor: default;
  }

  input[type='text'] {
    width: 100%;
    min-width: 0;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    font: inherit;
    user-select: text;
  }

  .buttons {
    display: flex;
    gap: 6px;
    margin-top: 6px;
  }

  .items {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin: 0;
    padding: 0 12px 10px;
    list-style: none;
  }

  .item {
    min-width: 0;
  }

  .item.carried {
    opacity: 0.45;
  }

  .place {
    display: grid;
    place-items: center;
    width: 100%;
    height: 76px;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text-disabled);
    cursor: grab;
    /* A drag on an item carries it to the page, even by touch, instead of scrolling the list. */
    touch-action: none;
  }

  button.place:hover {
    border-color: var(--accent);
  }

  .unreadable .place {
    background: none;
    font-size: 1.5rem;
    cursor: default;
  }

  .foot {
    display: flex;
    align-items: start;
    min-height: 24px;
    padding-top: 2px;
  }

  /* A name has two lines to itself before it is cut short: there is not much room beside the two buttons. */
  .name {
    display: -webkit-box;
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 0.8125rem;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .folder .name {
    display: block;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .unreadable .name {
    color: var(--text-muted);
  }

  .why {
    margin: 0;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .mini {
    display: grid;
    flex: none;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: none;
    color: var(--text-muted);
    cursor: pointer;
  }

  .mini:hover {
    background: var(--chrome-hover);
    color: var(--text);
  }

  .mini svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .empty {
    grid-column: 1 / -1;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .folder {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
  }

  .carried-outline {
    position: fixed;
    z-index: 20;
    box-sizing: border-box;
    border: 1.5px dashed var(--accent);
    background: rgb(11 110 143 / 10%);
    pointer-events: none;
  }

  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
</style>
