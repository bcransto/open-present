<script lang="ts">
  import { keyFor } from '../keymap';
  import type { Files } from './files';

  let { files }: { files: Files } = $props();

  let menu: HTMLDivElement;
  let pdfPicker: HTMLInputElement;

  /** Closes the menu, then does what the item says. */
  function choose(action: () => void | Promise<void>): void {
    menu.hidePopover();
    void action();
  }

  function newFromPdf(): void {
    // Ask about unsaved changes before the picker opens, not after a file is chosen.
    if (files.mayReplaceLesson()) pdfPicker.click();
  }

  async function pdfPicked(): Promise<void> {
    const file = pdfPicker.files?.[0];
    // Empty the picker, so choosing the same file again still counts as a change.
    pdfPicker.value = '';
    if (file) await files.newFromPdf(file);
  }
</script>

<button type="button" class="opener" popovertarget="file-menu" aria-haspopup="menu">
  File
  <svg viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3" /></svg>
</button>

<div bind:this={menu} id="file-menu" class="menu" popover role="menu" aria-label="File">
  <button type="button" role="menuitem" onclick={() => choose(() => files.newLesson())}>New Lesson</button>
  <button type="button" role="menuitem" onclick={() => choose(newFromPdf)}>New from PDF…</button>
  <hr />
  <button type="button" role="menuitem" onclick={() => choose(() => files.open())}>
    Open… <kbd>{keyFor('file.open')}</kbd>
  </button>
  <hr />
  <button type="button" role="menuitem" onclick={() => choose(() => files.save())}>
    Save <kbd>{keyFor('file.save')}</kbd>
  </button>
  <button type="button" role="menuitem" onclick={() => choose(() => files.saveAs())}>
    Save As… <kbd>{keyFor('file.saveAs')}</kbd>
  </button>
</div>

<input
  bind:this={pdfPicker}
  type="file"
  accept="application/pdf,.pdf"
  aria-label="PDF to start a new lesson from"
  hidden
  onchange={pdfPicked}
/>

<style>
  .opener {
    display: flex;
    align-items: center;
    gap: 3px;
    height: 30px;
    padding: 0 6px 0 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text);
    cursor: pointer;
    anchor-name: --file-menu;
  }

  .opener:hover,
  .opener:has(+ .menu:popover-open) {
    background: var(--chrome-hover);
  }

  .opener svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .menu {
    position-anchor: --file-menu;
    top: calc(anchor(bottom) + 4px);
    left: anchor(left);
    margin: 0;
    min-width: 210px;
    padding: 5px;
    border: 1px solid #cdd1d7;
    border-radius: 9px;
    background: #fff;
    color: #1c2530;
    box-shadow: 0 8px 28px rgb(0 0 0 / 18%);
  }

  .menu button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    width: 100%;
    height: 30px;
    padding: 0 10px;
    border: 0;
    border-radius: 5px;
    background: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }

  .menu button:hover,
  .menu button:focus-visible {
    background: var(--accent);
    color: #fff;
    outline: none;
  }

  kbd {
    font: inherit;
    opacity: 0.6;
  }

  hr {
    height: 1px;
    margin: 5px 0;
    border: 0;
    background: #cdd1d7;
  }

  .opener:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
</style>
