<script lang="ts">
  import type { TextAlign } from '../format';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  const style = $derived(session.textStyle);

  const alignments: Array<{ value: TextAlign; name: string; lines: string }> = [
    { value: 'left', name: 'Align left', lines: 'M4 5h12M4 8.5h7M4 12h12M4 15.5h7' },
    { value: 'center', name: 'Align centre', lines: 'M4 5h12M6.5 8.5h7M4 12h12M6.5 15.5h7' },
    { value: 'right', name: 'Align right', lines: 'M4 5h12M9 8.5h7M4 12h12M9 15.5h7' },
  ];

  const colours: Array<{ value: string; name: string }> = [
    { value: '#1c2530', name: 'Ink' },
    { value: '#c0392b', name: 'Red' },
    { value: '#b35c00', name: 'Orange' },
    { value: '#1e7b34', name: 'Green' },
    { value: '#0b6e8f', name: 'Blue' },
    { value: '#6b3fa0', name: 'Purple' },
    { value: '#7a8490', name: 'Grey' },
    { value: '#ffffff', name: 'White' },
  ];

  const MIN_SIZE = 4;
  const MAX_SIZE = 400;

  function sizeChanged(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const size = Math.round(Number(input.value));
    if (input.value.trim() !== '' && Number.isFinite(size)) {
      session.setTextStyle({ fontSize: Math.min(MAX_SIZE, Math.max(MIN_SIZE, size)) });
    }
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
      min={MIN_SIZE}
      max={MAX_SIZE}
      step="1"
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
    <div class="swatches" role="group" aria-labelledby="text-colour-label">
      {#each colours as colour (colour.value)}
        <button
          type="button"
          class="swatch"
          style:--swatch={colour.value}
          aria-label={colour.name}
          aria-pressed={style.color.toLowerCase() === colour.value}
          title={colour.name}
          onmousedown={keepCaret}
          onclick={() => session.setTextStyle({ color: colour.value })}
        ></button>
      {/each}
      <input
        type="color"
        class="custom"
        aria-label="Another colour"
        title="Another colour"
        value={style.color.slice(0, 7)}
        onchange={(event) => session.setTextStyle({ color: event.currentTarget.value })}
      />
    </div>
  </div>
</section>

<style>
  section {
    padding: 0 12px 12px;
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

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .swatch {
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid rgb(0 0 0 / 22%);
    border-radius: 50%;
    background: var(--swatch);
    cursor: pointer;
  }

  .swatch[aria-pressed='true'] {
    box-shadow:
      0 0 0 2px var(--chrome),
      0 0 0 4px var(--accent);
  }

  .custom {
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: none;
    cursor: pointer;
  }

  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
