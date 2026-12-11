<script lang="ts">
  import { keyFor } from '../keymap';
  import Menu from './Menu.svelte';
  import type { MenuItem } from '../addons';
  import type { Files } from './files';

  // `extras` are the items that add-ons have put in this menu. They come last.
  let { files, extras = [] }: { files: Files; extras?: readonly MenuItem[] } = $props();

  let pdfPicker: HTMLInputElement;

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

<Menu id="file-menu" label="File">
  {#snippet children(close)}
    <!-- Closes the menu, then does what the item says. -->
    {@const choose = (action: () => void | Promise<void>): void => {
      close();
      void action();
    }}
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
    {#if extras.length > 0}
      <hr />
      {#each extras as item (item.label)}
        <button type="button" role="menuitem" onclick={() => choose(item.run)}>{item.label}</button>
      {/each}
    {/if}
  {/snippet}
</Menu>

<input
  bind:this={pdfPicker}
  type="file"
  accept="application/pdf,.pdf"
  aria-label="PDF to start a new lesson from"
  hidden
  onchange={pdfPicked}
/>
