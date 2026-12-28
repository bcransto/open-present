<script lang="ts">
  import { keyFor } from '../keymap';
  import Menu from './Menu.svelte';
  import type { MenuItem } from '../addons';
  import type { Files } from './files';
  import type { Session } from './session.svelte';

  interface Props {
    session: Session;
    files: Files;
    /** The items for add-ons. They come last. */
    extras?: readonly MenuItem[];
    /** Told when Settings is chosen. */
    onopensettings: () => void;
    /** Told when Print is chosen. */
    onprint: () => void;
  }

  let { session, files, extras = [], onopensettings, onprint }: Props = $props();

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

  function resetLesson(): void {
    // Asked first, because it changes pages that are not in view. One Undo still brings back what it took out of the lesson.
    const question = `Reset every page of “${session.name}” for the next class?\n\nEverything drawn in class is removed, everything moved in class goes back where it was prepared, and everything a tap showed or hid is as it starts.`;
    if (window.confirm(question)) session.resetLesson();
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
    <hr />
    <button type="button" role="menuitem" onclick={() => choose(onprint)}>
      Print… <kbd>{keyFor('file.print')}</kbd>
    </button>
    <hr />
    <button type="button" role="menuitem" disabled={!session.canResetLesson} onclick={() => choose(resetLesson)}>Reset Lesson for the Next Class…</button>
    <hr />
    <button type="button" role="menuitem" onclick={() => choose(onopensettings)}>Settings…</button>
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
