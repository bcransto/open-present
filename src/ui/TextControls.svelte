<script lang="ts">
  import type { TextAlign } from '../format';
  import { LARGEST_TEXT_SIZE, SMALLEST_TEXT_SIZE, TEXT_SIZE_STEP, textSizeFrom } from '../model';
  import ColourPicker from './ColourPicker.svelte';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  const style = $derived(session.textStyle);

  const alignments: Array<{ value: TextAlign; name: string; lines: string }> = [
    { value: 'left', name: 'Align left', lines: 'M4 5h12M4 8.5h7M4 12h12M4 15.5h7' },
    { value: 'center', name: 'Align centre', lines: 'M4 5h12M6.5 8.5h7M4 12h12M6.5 15.5h7' },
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

  // Enter applies the size and lets go of the field, so the tool and page keys
  // work again straight away.
  function leaveOnEnter(event: KeyboardEvent): void {
    if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
  }

  // A press on one of these buttons must not take the caret out of a text box
  // that is being typed in.
  function keepCaret(event: MouseEvent): void {
    event.preventDefault();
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
    <div class="group" role="group" aria-labelledby="text-style-label">
      <button
        type="button"
        class="toggle"
        aria-label="Bold"
        aria-pressed={style.bold}
        title="Bold"
        onmousedown={keepCaret}
        onclick={() => session.setTextStyle({ bold: !style.bold })}
      >
        <span class="glyph bold">B</span>
      </button>
      <button
        type="button"
        class="toggle"
        aria-label="Italic"
        aria-pressed={style.italic}
        title="Italic"
        onmousedown={keepCaret}
        onclick={() => session.setTextStyle({ italic: !style.italic })}
      >
        <span class="glyph italic">I</span>
      </button>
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
    <span class="label" id="text-colour-label">Colour</span>
    <ColourPicker
      value={style.color}
      labelledby="text-colour-label"
      onpick={(color) => color && session.setTextStyle({ color })}
    />
  </div>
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

  .toggle:hover {
    background: var(--chrome-hover);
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
