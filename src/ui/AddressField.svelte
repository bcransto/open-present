<script lang="ts">
  /**
   * The field a web address is typed into, with the button that opens it:
   * for the link an object opens when tapped, and for the link on words of
   * a text box. It knows neither. It is given the address there is and
   * hands what is typed to `take`, which says why it was refused if it was.
   *
   * What was typed is handed over when the field is left or Enter is
   * pressed, and also at a press anywhere outside the field, before that
   * press is acted on: the address was typed for what was selected before
   * it, and a button may be about to change that.
   */
  import { keepCaret } from './fields';

  let {
    id,
    label,
    address,
    take,
    onopen,
    onremove,
    canRemove = false,
    onentered,
    disabled = false,
    placeholder = 'example.com',
  }: {
    id: string;
    label: string;
    /** The address there is now, or `null` if there is none. */
    address: string | null;
    /** Takes what was typed. Returns why it cannot be a web address, in words for the teacher, or `null` if it was taken. */
    take: (typed: string) => string | null;
    onopen: () => void;
    /** Takes the link away, where there is a button for that. */
    onremove?: () => void;
    canRemove?: boolean;
    /** Called after Enter, unless what was typed was refused: where the keyboard goes next is the caller's to say. */
    onentered?: () => void;
    disabled?: boolean;
    placeholder?: string;
  } = $props();

  let field: HTMLInputElement;
  /** The field with its buttons. */
  let whole: HTMLElement;
  /** Why what was last typed was refused. It stays in the field to be put right. */
  let refused = $state<string | null>(null);

  /**
   * Hands over what the field holds, if that is not the address there is.
   * A field that shows the address, or nothing where there is none, has
   * had nothing typed in it, or had it taken out again: nothing is handed
   * over, and nothing is said of it any longer.
   */
  function give(): void {
    refused = field.value === (address ?? '') ? null : take(field.value);
    // What is kept may be more than was typed: a bare address is given https://.
    if (refused === null) field.value = address ?? '';
  }

  /**
   * A press anywhere outside the field and its buttons, before it is acted
   * on. A press on the page makes the field let go by itself. This is for
   * a press that does not: on a button that leaves the keyboard where it
   * is, which would otherwise do its work before the address was on what
   * it was typed for. A press in the field is to put the caret in what is
   * typed there. The field's own buttons say below what becomes of it, and
   * say it at their click, not here: a field that takes an address may be
   * begun afresh by whoever shows it, and a button replaced between its
   * press and its release is never clicked.
   */
  function pressedOutside(event: PointerEvent): void {
    if (!(event.target instanceof Node && whole.contains(event.target))) give();
  }

  /**
   * Open opens what the field shows. So an address still being typed is
   * handed over first, as Enter would, and if it is refused nothing opens:
   * the address there was is not the one the teacher is looking at.
   */
  function open(): void {
    give();
    if (refused === null) onopen();
  }

  /**
   * Remove takes the link away, and what was being typed for one with it.
   * The field is emptied first because taking a link away has this field
   * begun afresh, and a field taken away with the keyboard in it is still
   * told it has changed: what it held would be handed over after all.
   */
  function remove(): void {
    field.value = '';
    onremove?.();
  }

  // For as long as the field is there, and no longer: one taken away with the keyboard in it is never told it has
  // left, and what was being typed in it is for nothing that is pressed afterwards.
  $effect(() => {
    document.addEventListener('pointerdown', pressedOutside, true);
    return () => document.removeEventListener('pointerdown', pressedOutside, true);
  });

  function keyed(event: KeyboardEvent): void {
    if (event.key !== 'Enter') return;
    // The key is used up here. Left to go on, it would be typed into whatever the keyboard is handed to below.
    event.preventDefault();
    give();
    // Enter lets go of the field, so the tool and page keys work again straight away.
    field.blur();
    if (refused === null) onentered?.();
  }
</script>

<div bind:this={whole} class="address" class:two-rows={onremove !== undefined}>
  <div class="field">
    <!-- Named by a label beside it, not around it, so that its name is those words alone. -->
    <label for={id}>{label}</label>
    <input
      bind:this={field}
      {id}
      type="text"
      inputmode="url"
      autocapitalize="off"
      autocomplete="off"
      spellcheck="false"
      {placeholder}
      {disabled}
      value={address ?? ''}
      aria-invalid={refused !== null}
      aria-describedby={refused === null ? undefined : `${id}-refused`}
      onchange={give}
      onkeydown={keyed}
    />
  </div>
  <button type="button" disabled={address === null} title="Open the web address in a new tab" onmousedown={keepCaret} onclick={open}>Open</button>
  {#if onremove}
    <button type="button" aria-label="Remove link" disabled={!canRemove} title="Take the web link off these words" onmousedown={keepCaret} onclick={remove}>Remove</button>
  {/if}
</div>
{#if refused !== null}
  <p id={`${id}-refused`} class="refused" aria-live="polite">{refused}</p>
{/if}

<style>
  .address {
    display: flex;
    align-items: end;
    gap: 6px;
  }

  /* With a second button there is no room beside them for an address to be read, so the field has a row to itself. */
  .two-rows {
    flex-wrap: wrap;
  }

  .two-rows .field {
    flex-basis: 100%;
  }

  .field {
    display: grid;
    flex: 1;
    gap: 4px;
    min-width: 0;
    margin-top: 8px;
    color: var(--text-muted);
  }

  input,
  button {
    height: 30px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    font: inherit;
  }

  input {
    width: 100%;
    min-width: 0;
    padding: 0 8px;
    user-select: text;
  }

  input:disabled {
    background: none;
  }

  button {
    flex: none;
    padding: 0 10px;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--chrome-hover);
  }

  button:disabled {
    background: none;
    color: var(--text-disabled);
    cursor: default;
  }

  .refused {
    margin: 8px 0 4px;
    font-size: 0.8125rem;
    color: #a4262c;
  }

  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
