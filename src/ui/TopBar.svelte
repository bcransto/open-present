<script lang="ts">
  import { newLessonFromPdf } from './import-pdf';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  const pageNumber = $derived(session.pageIndex + 1);

  let pdfPicker: HTMLInputElement;
  let opening = $state(false);

  async function pdfPicked(): Promise<void> {
    const file = pdfPicker.files?.[0];
    // Empty the picker, so choosing the same file again still counts as a change.
    pdfPicker.value = '';
    if (!file) return;
    opening = true;
    try {
      await newLessonFromPdf(session, file);
    } finally {
      opening = false;
    }
  }
</script>

<header class="bar">
  <div class="start">
    <div class="title" title={session.lesson.title}>{session.lesson.title}</div>
    <button
      type="button"
      class="icon-button"
      aria-label="Undo"
      title={session.undoLabel ? `Undo ${session.undoLabel} (⌘Z)` : 'Undo (⌘Z)'}
      disabled={!session.canUndo}
      onclick={() => session.undo()}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4 4 7.5 7.5 11M4 7.5h7.5a4.5 4.5 0 0 1 0 9H8" /></svg>
    </button>
    <button
      type="button"
      class="icon-button"
      aria-label="Redo"
      title={session.redoLabel ? `Redo ${session.redoLabel} (⇧⌘Z)` : 'Redo (⇧⌘Z)'}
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
      title="Previous page (←)"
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
      title="Next page (→)"
      disabled={!session.hasNext}
      onclick={() => session.next()}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
    </button>
  </nav>

  <div class="actions">
    <button
      type="button"
      class="text-button"
      title="Start a new lesson from a PDF, one page for each PDF page"
      disabled={opening}
      onclick={() => pdfPicker.click()}
    >
      {opening ? 'Opening…' : 'New from PDF'}
    </button>
    <input
      bind:this={pdfPicker}
      type="file"
      accept="application/pdf,.pdf"
      aria-label="PDF to start a new lesson from"
      hidden
      onchange={pdfPicked}
    />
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
    padding: 0 12px;
    background: var(--chrome);
    border-bottom: 1px solid var(--border);
  }

  .title {
    min-width: 0;
    margin-right: 8px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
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

  .actions {
    justify-content: flex-end;
  }

  .count {
    min-width: 4.5em;
    text-align: center;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  button {
    height: 30px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text);
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--chrome-hover);
  }

  button:active:not(:disabled) {
    background: var(--chrome-active);
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  button:disabled {
    color: var(--text-disabled);
    cursor: default;
  }

  .icon-button {
    display: grid;
    place-items: center;
    width: 30px;
    padding: 0;
  }

  .text-button {
    padding: 0 10px;
    white-space: nowrap;
  }

  .divider {
    width: 1px;
    height: 18px;
    margin: 0 4px;
    background: var(--border);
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
</style>
