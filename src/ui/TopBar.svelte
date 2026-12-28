<script lang="ts">
  import { withKey } from '../keymap';
  import type { MenuItem } from '../addons';
  import FileMenu from './FileMenu.svelte';
  import ModeSwitch from './ModeSwitch.svelte';
  import PageMenu from './PageMenu.svelte';
  import type { Files } from './files';
  import type { Session } from './session.svelte';

  interface Props {
    session: Session;
    files: Files;
    fileMenuExtras?: readonly MenuItem[];
    /** True while the library has the place of the layers, beside the page. */
    libraryOpen: boolean;
    /** Told when the Library button is pressed. */
    ontogglelibrary: () => void;
    /** Told when Settings is chosen in the File menu. */
    onopensettings: () => void;
    /** Told when Print is chosen in the File menu. */
    onprint: () => void;
  }

  let { session, files, fileMenuExtras = [], libraryOpen, ontogglelibrary, onopensettings, onprint }: Props = $props();

  const pageNumber = $derived(session.pageIndex + 1);
</script>

<header class="bar" data-mode={session.mode}>
  <div class="start">
    <FileMenu {session} {files} extras={fileMenuExtras} {onopensettings} {onprint} />
    <!-- Pages are rearranged while preparing a lesson, not while giving it. -->
    {#if session.mode === 'prep'}
      <PageMenu {session} />
      <!-- The library is for building a lesson. It takes the place of the layers while it is open. -->
      <button
        type="button"
        class="library"
        aria-pressed={libraryOpen}
        title={libraryOpen ? 'Show the layers again' : 'Show the library of saved objects, in place of the layers'}
        onclick={ontogglelibrary}
      >
        Library
      </button>
    {/if}
    <div class="title" title={session.name}>
      <span class="name">{session.name}</span>
      {#if session.readOnly}
        <span class="state">Read-only</span>
      {:else if session.isDirty}
        <span class="state">Edited</span>
      {:else}
        <!-- The word's room is kept while it is not there. Whatever is under way, such as a crop or a number
             typed in a field, is saved as the mouse goes down on a button. The word then appears, and if it pushed
             Undo along, Undo would be gone from under the mouse before the mouse came up, and would not be clicked. -->
        <span class="room" aria-hidden="true">Edited</span>
      {/if}
    </div>
    <button
      type="button"
      class="icon-button"
      aria-label="Undo"
      title={withKey(session.undoLabel ? `Undo ${session.undoLabel}` : 'Undo', 'edit.undo')}
      disabled={!session.canUndo}
      onclick={() => session.undo()}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4 4 7.5 7.5 11M4 7.5h7.5a4.5 4.5 0 0 1 0 9H8" /></svg>
    </button>
    <button
      type="button"
      class="icon-button"
      aria-label="Redo"
      title={withKey(session.redoLabel ? `Redo ${session.redoLabel}` : 'Redo', 'edit.redo')}
      disabled={!session.canRedo}
      onclick={() => session.redo()}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4 16 7.5 12.5 11M16 7.5H8.5a4.5 4.5 0 0 0 0 9H12" /></svg>
    </button>
  </div>

  <nav class="pager" aria-label="Pages">
    <button
      type="button"
      class="icon-button"
      aria-label="Previous page"
      title={withKey('Previous page', 'page.previous')}
      disabled={!session.hasPrevious}
      onclick={() => session.previous()}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
    </button>
    <output class="count" aria-label="Page {pageNumber} of {session.pageCount}">
      {pageNumber} / {session.pageCount}
    </output>
    <button
      type="button"
      class="icon-button"
      aria-label="Next page"
      title={withKey('Next page', 'page.next')}
      disabled={!session.hasNext}
      onclick={() => session.next()}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
    </button>
  </nav>

  <div class="actions">
    <!-- Beside the mode, because like the mode it changes what the hand can do
         to everything on the page. It is lit while on, so it is not left on unseen. -->
    {#if session.mode === 'prep'}
      {@const ignoring = session.locks === 'ignored'}
      <button
        type="button"
        class="ignore-locks"
        aria-pressed={ignoring}
        title={ignoring ? 'Locked objects can be moved. Click to hold them again' : 'Let locked objects be moved for now, without unlocking them'}
        onclick={() => session.ignoreLocks(!ignoring)}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="5" y="9" width="10" height="7" rx="1.2" />
          <path d="M7.2 9V6.8a2.8 2.8 0 0 1 5.4-1" />
        </svg>
        Ignore Locks
      </button>
    {/if}
    <ModeSwitch {session} />
    <span class="divider" aria-hidden="true"></span>
    <button
      type="button"
      class="icon-button"
      aria-label="New portrait page"
      title="New portrait page"
      onclick={() => session.addBlankPage('portrait')}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="5.5" y="2.5" width="9" height="13" rx="1.5" />
        <path d="M10 6.5v5M7.5 9h5" />
      </svg>
    </button>
    <button
      type="button"
      class="icon-button"
      aria-label="New landscape page"
      title="New landscape page"
      onclick={() => session.addBlankPage('landscape')}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="3.5" y="4.5" width="13" height="9" rx="1.5" />
        <path d="M10 6.5v5M7.5 9h5" />
      </svg>
    </button>
  </div>
</header>

<style>
  .bar {
    grid-area: bar;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 12px;
    padding: 0 12px 0 6px;
    background: var(--chrome);
    border-bottom: 1px solid var(--border);
  }

  .start,
  .pager,
  .actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .start {
    min-width: 0;
  }

  .title {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    margin: 0 8px;
  }

  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }

  .state,
  .room {
    flex: none;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .room {
    visibility: hidden;
  }

  .actions {
    justify-content: flex-end;
  }

  .count {
    min-width: 4.5em;
    text-align: center;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  .icon-button {
    display: grid;
    place-items: center;
    flex: none;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text);
    cursor: pointer;
  }

  .icon-button:hover:not(:disabled) {
    background: var(--chrome-hover);
  }

  .divider {
    width: 1px;
    height: 18px;
    margin: 0 6px;
    background: var(--border);
  }

  /* While teaching, the bar is dark, so the mode is obvious from across the room. */
  .bar[data-mode='teach'] {
    --text: #fff;
    --text-muted: rgb(255 255 255 / 70%);
    --text-disabled: rgb(255 255 255 / 30%);
    --chrome-hover: rgb(255 255 255 / 14%);
    --chrome-active: rgb(255 255 255 / 22%);
    --border: rgb(255 255 255 / 22%);
    background: #1c2530;
    color: #fff;
    border-bottom-color: #1c2530;
  }

  .ignore-locks {
    display: flex;
    flex: none;
    align-items: center;
    gap: 5px;
    height: 30px;
    margin-right: 6px;
    padding: 0 10px 0 8px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text-muted);
    font-weight: 600;
    cursor: pointer;
  }

  .ignore-locks:hover {
    background: var(--chrome-hover);
  }

  .library {
    flex: none;
    height: 30px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text);
    cursor: pointer;
  }

  .library:hover {
    background: var(--chrome-hover);
  }

  .library[aria-pressed='true'] {
    background: var(--chrome-active);
  }

  .library:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .ignore-locks[aria-pressed='true'] {
    background: #f2c230;
    color: #1c2530;
  }

  .ignore-locks:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .ignore-locks svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .icon-button:active:not(:disabled) {
    background: var(--chrome-active);
  }

  .icon-button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .icon-button:disabled {
    color: var(--text-disabled);
    cursor: default;
  }

  .icon-button svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
