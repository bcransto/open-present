<script lang="ts">
  /**
   * The field a web address is typed into, with the button that opens it:
   * for the link an object opens when tapped, and for the link on words of
   * a text box. It knows neither. It is given the address there is and
   * hands what is typed to `take`, which says why it was refused if it was.
   *
   * What was typed is handed over when the field is left or Enter is
   * pressed, and also at a press anywhere outside the field, before that
   * press is acted on: a press on the page can change what is selected, and
   * the address was typed for what was selected before it.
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
  /** Why what was last typed was refused. It stays in the field to be put right. */
  let refused = $state<string | null>(null);
  /** True while the field holds something typed that has not been handed over. */
  let typed = false;

  function give(): void {
    if (!typed) return;
    typed = false;
    refused = take(field.value);
    // What is kept may be more than was typed: a bare address is given https://.
    if (refused === null) field.value = address ?? '';
  }

  function pressedOutside(event: PointerEvent): void {
    if (event.target !== field) give();
  }

  /** Watches for a press outside the field while the keyboard is in it. */
  function watch(on: boolean): void {
    if (on) document.addEventListener('pointerdown', pressedOutside, true);
    else document.removeEventListener('pointerdown', pressedOutside, true);
  }

  // A field taken away with the keyboard still in it is never told it has left.
  $effect(() => () => watch(false));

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

<div class="address" class:two-rows={onremove !== undefined}>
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
      oninput={() => (typed = true)}
      onchange={give}
      onkeydown={keyed}
      onfocus={() => watch(true)}
      onblur={() => watch(false)}
    />
  </div>
  <button type="button" disabled={address === null} title="Open the web address in a new tab" onmousedown={keepCaret} onclick={onopen}>Open</button>
  {#if onremove}
    <button type="button" aria-label="Remove link" disabled={!canRemove} title="Take the web link off these words" onmousedown={keepCaret} onclick={onremove}>Remove</button>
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
