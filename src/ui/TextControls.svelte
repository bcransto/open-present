<script lang="ts">
  import type { TextAlign } from '../format';
  import { withKey } from '../keymap';
  import type { ShortcutAction } from '../keymap';
  import { LARGEST_TEXT_SIZE, SMALLEST_TEXT_SIZE, TEXT_SIZE_STEP, hasMark, textSizeFrom } from '../model';
  import type { TextMark } from '../model';
  import { keepCaret, leaveOnEnter } from './fields';
  import AddressField from './AddressField.svelte';
  import ColourPicker from './ColourPicker.svelte';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  const style = $derived(session.textStyle);
  const marks = $derived(session.textMarks);
  const wordLink = $derived(session.wordLink);
  const color = $derived(session.textColor);

  /** A color picked. The keyboard goes back to a box being typed in, which Another color, a field, took it from. */
  function pickColor(picked: string | null): void {
    if (picked === null) return;
    session.setTextColor(picked);
    session.returnToText();
  }

  /** The marks that go on words, each with the button that puts it on: its name, the keys for it, and what the button shows. */
  const markButtons: Array<{ mark: TextMark; name: string; action: ShortcutAction; glyph: string; small?: string }> = [
    { mark: 'bold', name: 'Bold', action: 'text.bold', glyph: 'B' },
    { mark: 'italic', name: 'Italic', action: 'text.italic', glyph: 'I' },
    { mark: 'underline', name: 'Underline', action: 'text.underline', glyph: 'U' },
    { mark: 'sub', name: 'Subscript', action: 'text.subscript', glyph: 'x', small: '2' },
    { mark: 'super', name: 'Superscript', action: 'text.superscript', glyph: 'x', small: '2' },
  ];

  const alignments: Array<{ value: TextAlign; name: string; lines: string }> = [
    { value: 'left', name: 'Align left', lines: 'M4 5h12M4 8.5h7M4 12h12M4 15.5h7' },
    { value: 'center', name: 'Align center', lines: 'M4 5h12M6.5 8.5h7M4 12h12M6.5 15.5h7' },
    { value: 'right', name: 'Align right', lines: 'M4 5h12M9 8.5h7M4 12h12M9 15.5h7' },
  ];

  function sizeChanged(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const typed = Number(input.value);
    // What size a typed number comes to is the model's to say.
    if (input.value.trim() !== '' && Number.isFinite(typed)) session.setTextStyle({ fontSize: textSizeFrom(typed) });
    // Show what was applied, whatever was typed.
    input.value = String(session.textStyle.fontSize);
  }
</script>

<section aria-label="Text">
  <h2>Text</h2>

  <div class="row">
    <label for="text-size">Size</label>
    <input
      id="text-size"
      type="number"
      inputmode="numeric"
      min={SMALLEST_TEXT_SIZE}
      max={LARGEST_TEXT_SIZE}
      step={TEXT_SIZE_STEP}
      value={style.fontSize}
      onchange={sizeChanged}
      onkeydown={leaveOnEnter}
    />
  </div>

  <div class="row">
    <span class="label" id="text-style-label">Style</span>
    <div class="group marks" role="group" aria-labelledby="text-style-label">
      {#each markButtons as button (button.mark)}
        <button
          type="button"
          class="toggle"
          aria-label={button.name}
          aria-pressed={hasMark(marks, button.mark)}
          title={withKey(button.name, button.action)}
          disabled={!session.canToggleTextMark(button.mark)}
          onmousedown={keepCaret}
          onclick={() => session.toggleTextMark(button.mark)}
        >
          <span class="glyph {button.mark}">{button.glyph}{#if button.small}<span class="small">{button.small}</span>{/if}</span>
        </button>
      {/each}
    </div>
  </div>

  <div class="row">
    <span class="label" id="text-align-label">Align</span>
    <div class="group" role="group" aria-labelledby="text-align-label">
      {#each alignments as alignment (alignment.value)}
        <button
          type="button"
          class="toggle"
          aria-label={alignment.name}
          aria-pressed={style.align === alignment.value}
          title={alignment.name}
          onmousedown={keepCaret}
          onclick={() => session.setTextStyle({ align: alignment.value })}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d={alignment.lines} /></svg>
        </button>
      {/each}
    </div>
  </div>

  <div class="row top">
    <span class="label" id="text-colour-label">Color</span>
    <div>
      <ColourPicker value={color.color} labelledby="text-colour-label" onpick={pickColor} />
      {#if color.mixed}
        <p class="note">More than one color</p>
      {/if}
    </div>
  </div>

  {#if wordLink}
    <!-- For words, so only while a box is typed in. Begun afresh whenever the box says something else of the link there,
         so that what was typed for one link, and what was said of it, is never left in the field for another. -->
    {#key wordLink}
      <AddressField
        id="text-word-link"
        label="Web link on words"
        address={wordLink.link?.address ?? null}
        disabled={!wordLink.canSet}
        placeholder={wordLink.canSet ? 'example.com' : 'Select words to link'}
        take={(typed) => session.setWordLink(typed)}
        onopen={() => session.openWordLink()}
        onremove={() => session.removeWordLink()}
        canRemove={wordLink.canRemove}
        onentered={() => session.returnToText()}
      />
    {/key}
  {/if}
</section>

<style>
  section {
    padding: 0 12px 12px;
    border-top: 1px solid var(--border);
  }

  section:first-child {
    border-top: 0;
  }

  h2 {
    margin: 0;
    padding: 10px 0;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-muted);
  }

  .row {
    display: grid;
    grid-template-columns: 56px 1fr;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    margin-bottom: 6px;
  }

  .row.top {
    align-items: start;
  }

  .row.top .label {
    padding-top: 6px;
  }

  label,
  .label {
    color: var(--text-muted);
  }

  .note {
    margin: 6px 0 0;
    color: var(--text-muted);
    font-size: 0.8125rem;
  }

  input[type='number'] {
    width: 72px;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    font: inherit;
    font-variant-numeric: tabular-nums;
    user-select: text;
  }

  .group {
    display: flex;
    gap: 4px;
  }

  .toggle {
    display: grid;
    place-items: center;
    width: 34px;
    height: 30px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    cursor: pointer;
  }

  /* Five in a row, where the panel has room for five only if each is a little narrower than the rest. */
  .marks .toggle {
    width: 30px;
  }

  .toggle:hover:not(:disabled) {
    background: var(--chrome-hover);
  }

  .toggle:disabled {
    color: var(--text-disabled);
    cursor: default;
  }

  .toggle[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }

  .glyph {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 1.0625rem;
    line-height: 1;
  }

  .glyph.bold {
    font-weight: 700;
  }

  .glyph.italic {
    font-style: italic;
  }

  .glyph.underline {
    text-decoration: underline;
  }

  /* The small figure of the buttons for below and above the line, set where the mark sets a letter. */
  .glyph .small {
    font-size: 0.65em;
    line-height: 0;
  }

  .glyph.sub .small {
    vertical-align: sub;
  }

  .glyph.super .small {
    vertical-align: super;
  }

  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }

  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
