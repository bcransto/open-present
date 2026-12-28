<script lang="ts">
  import { PRINTED_AS_USUAL } from '../model';
  import type { PrintChoices } from '../model';
  import type { LessonPrinter } from './print';
  import type { Session } from './session.svelte';

  let { session, printer }: { session: Session; printer: LessonPrinter } = $props();

  let dialog: HTMLDialogElement;
  /** What is chosen. It starts from the usual each time the screen is opened, so that a lesson is never printed by a choice made for another. */
  let choices = $state<PrintChoices>({ ...PRINTED_AS_USUAL });
  /** How far the sheets have got, while they are being made ready, and `null` when they are not. */
  let making = $state<{ ready: number; of: number } | null>(null);
  /** True once the sheets could not be made ready, until it is asked again or the screen is opened again. */
  let failed = $state(false);
  /** How many times Print has been pressed. One pressed after another was stopped is not answered by the first as it ends. */
  let asked = 0;

  /** What had the keyboard when the screen was opened, which has it back once the screen is closed. */
  let before: HTMLElement | null = null;

  /**
   * Shows the screen over the window, which takes no clicks or keys until it is closed. A text box that is
   * being typed in is finished first, as it is before a save, so that it is printed with its words.
   */
  export function open(): void {
    if (dialog.open) return;
    session.finishEditing();
    choices = { ...PRINTED_AS_USUAL };
    failed = false;
    before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
  }

  /** However it was closed. Closed while the sheets were being made ready, it stops them, and nothing is printed. */
  function closed(): void {
    if (making) printer.stop();
    making = null;
    before?.focus();
    before = null;
  }

  /** Resolves once the window has been drawn again. */
  const drawn = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

  async function print(): Promise<void> {
    const mine = ++asked;
    making = { ready: 0, of: 0 };
    failed = false;
    let ready: boolean;
    try {
      ready = await printer.makeReady($state.snapshot(choices), (done, of) => (making = { ready: done, of }));
    } catch (error) {
      if (mine !== asked) return;
      // Half a lesson is not printed. What was made is taken down, and the screen says so and can be asked again.
      console.error('Could not make the lesson ready to print.', error);
      printer.stop();
      making = null;
      failed = true;
      return;
    }
    if (mine !== asked) return;
    making = null;
    // Stopped meanwhile: by Cancel or Esc, which has closed the screen, or by the browser's own Print, which leaves it to be asked again.
    if (!ready) return;
    dialog.close();
    // The browser's Print window stops the page as it opens. The screen is drawn closed first, or it would be left showing behind that window.
    await drawn();
    printer.ask();
  }

  /**
   * Command-P while the screen is open is the screen's: it is open already. Left alone, the key would reach
   * the browser, whose own Print would open over this one.
   */
  function keepPrintKey(event: KeyboardEvent): void {
    if (dialog.open && event.key.toLowerCase() === 'p' && (event.metaKey || event.ctrlKey)) event.preventDefault();
  }
</script>

<svelte:window onkeydown={keepPrintKey} />

<dialog bind:this={dialog} class="print" aria-labelledby="print-title" onclose={closed}>
  <h2 id="print-title">Print</h2>
  <p class="about">The Mac’s Print window comes next: choose a printer there, or Save as PDF. Each sheet is the shape of its own page.</p>
  <fieldset disabled={making !== null}>
    <legend>Pages</legend>
    <label><input type="radio" name="print-pages" value="all" bind:group={choices.pages} /> All pages</label>
    <label><input type="radio" name="print-pages" value="this" bind:group={choices.pages} /> This page only</label>
  </fieldset>
  <fieldset disabled={making !== null}>
    <legend>Each page</legend>
    <label><input type="radio" name="print-as" value="prepared" bind:group={choices.as} aria-describedby="print-prepared" /> As prepared</label>
    <p class="hint" id="print-prepared">As the lesson starts, with nothing drawn or moved in class.</p>
    <label><input type="radio" name="print-as" value="now" bind:group={choices.as} aria-describedby="print-now" /> As it stands now</label>
    <p class="hint" id="print-now">
      {#if session.mode === 'teach'}
        With what was drawn and moved in class, and what taps have shown or hidden.
      {:else}
        With what was drawn and moved in class. What taps have shown or hidden is kept only while teaching, so everything shows as it
        starts.
      {/if}
    </p>
    <label class="within"><input type="checkbox" bind:checked={choices.classInk} disabled={choices.as !== 'now'} /> Class ink</label>
  </fieldset>
  <fieldset disabled={making !== null}>
    <legend>Hidden objects</legend>
    <label><input type="checkbox" bind:checked={choices.showHidden} aria-describedby="print-hidden" /> Show hidden objects</label>
    <p class="hint" id="print-hidden">
      {choices.as === 'now' ? 'Everything that is not showing now is printed too.' : 'Everything that starts hidden is printed too, as for an answer key.'}
    </p>
  </fieldset>
  {#if failed}
    <p class="failed" role="alert">This lesson could not be made ready to print. Try again, or cancel.</p>
  {/if}
  <div class="end">
    <p class="making" role="status">{making && making.of > 0 ? `Getting page ${making.ready + 1} of ${making.of} ready…` : ''}</p>
    <button type="button" onclick={() => dialog.close()}>Cancel</button>
    <button type="button" class="go" disabled={making !== null} onclick={() => void print()}>Print</button>
  </div>
</dialog>

<style>
  .print {
    width: min(460px, calc(100vw - 32px));
    padding: 20px 22px 18px;
    border: 1px solid #cdd1d7;
    border-radius: 12px;
    background: #fff;
    color: #1c2530;
    box-shadow: 0 16px 48px rgb(0 0 0 / 25%);
  }

  .print::backdrop {
    background: rgb(20 28 38 / 35%);
  }

  h2 {
    margin: 0 0 4px;
    font-size: 17px;
  }

  .about {
    margin: 0 0 14px;
    color: #5b6470;
  }

  fieldset {
    display: grid;
    gap: 4px;
    margin: 0 0 12px;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 4px;
    padding: 0;
    font-weight: 600;
  }

  label {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  /* What a choice means, under it and in line with its name. */
  .hint {
    margin: 0 0 4px 24px;
    color: #5b6470;
  }

  /* A choice that is part of the one above it. */
  .within {
    margin-left: 24px;
  }

  fieldset:disabled,
  label:has(input:disabled) {
    color: #a3a9b1;
  }

  .end {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-top: 18px;
  }

  .making {
    flex: 1;
    margin: 0;
    color: #5b6470;
  }

  .failed {
    margin: 0;
    color: #a3261c;
  }

  button {
    height: 30px;
    padding: 0 12px;
    border: 1px solid #cdd1d7;
    border-radius: 6px;
    background: #f4f5f7;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: #e8eaee;
  }

  button:disabled {
    color: #a3a9b1;
    cursor: default;
  }

  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .go {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }

  .go:hover:not(:disabled) {
    background: var(--accent);
    filter: brightness(1.08);
  }

  .go:disabled {
    border-color: #cdd1d7;
    background: #f4f5f7;
  }
</style>
