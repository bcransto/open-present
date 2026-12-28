<script lang="ts">
  import { withKey } from '../keymap';
  import { isClassInk } from '../model';
  import { TOOLS_IN } from '../tools/types';
  import type { ToolId } from '../tools/types';
  import EraserSizes from './EraserSizes.svelte';
  import PenPresets from './PenPresets.svelte';
  import PolygonSides from './PolygonSides.svelte';
  import ShapeKinds from './ShapeKinds.svelte';
  import type { Pictures } from './pictures';
  import type { Session } from './session.svelte';

  let { session, pictures }: { session: Session; pictures: Pictures } = $props();

  let picturePicker: HTMLInputElement;

  async function picturePicked(): Promise<void> {
    const file = picturePicker.files?.[0];
    // Empty the picker, so choosing the same file again still counts as a change.
    picturePicker.value = '';
    if (file) await pictures.add(file);
  }

  // Every tool has a button here as well as a key. The keys are in
  // src/keymap.ts, and the tooltips read them from there.
  const names: Record<ToolId, string> = {
    select: 'Select',
    text: 'Text',
    shape: 'Shape',
    pen: 'Pen',
    highlighter: 'Highlighter',
    eraser: 'Eraser',
    hand: 'Hand',
  };

  // Text is for building a lesson, so it is not offered while teaching.
  const tools = $derived(
    TOOLS_IN[session.mode].map((id) => ({ id, name: names[id], hint: withKey(names[id], `tool.${id}`) })),
  );
  const teaching = $derived(session.mode === 'teach');
  const hasClassInk = $derived(session.page.objects.some(isClassInk));
</script>

<div class="strip">
  <div class="tools" role="toolbar" aria-label="Tools" aria-orientation="vertical">
    {#each tools as tool (tool.id)}
      <button
        type="button"
        class="tool"
        aria-label={tool.name}
        aria-pressed={session.tool === tool.id}
        title={tool.hint}
        onclick={() => session.setTool(tool.id)}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          {#if tool.id === 'select'}
            <path class="solid" d="M5 2.5v13l3.4-3.1 2.2 5 2-.9-2.2-4.9 4.6-.3z" />
          {:else if tool.id === 'text'}
            <path d="M4.5 6V4.5h11V6M10 4.5v11M7.5 15.5h5" />
          {:else if tool.id === 'shape'}
            <rect x="3" y="3" width="9.5" height="9.5" rx="1" />
            <circle cx="12.5" cy="12.5" r="4.75" />
          {:else if tool.id === 'pen'}
            <path d="m4 16 1-4L13.5 3.5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L8 15zM12 5l3 3" />
          {:else if tool.id === 'highlighter'}
            <path d="m6.5 13.5-2 2.5h4l1-1M8 9l5.5-5.5a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L11.5 12.5zM8 9l-1.5 4.5 5-1M3 17.5h14" />
          {:else if tool.id === 'eraser'}
            <path d="m8.5 16.5-4.8-4.8a1.2 1.2 0 0 1 0-1.7l6.6-6.6a1.2 1.2 0 0 1 1.7 0l4.3 4.3a1.2 1.2 0 0 1 0 1.7l-7 7.1zM7 7.5l5.5 5.5M8.5 16.5h8" />
          {:else}
            <path d="M7 10V4.8a1.2 1.2 0 0 1 2.4 0V9m0-.5V3.7a1.2 1.2 0 0 1 2.4 0V9m0-4.2a1.2 1.2 0 0 1 2.4 0V10m0-2.5a1.2 1.2 0 0 1 2.3 0V12c0 3.3-2 5.5-5 5.5-2.300 0-3.500-1-4.700-2.700L4 11.200a1.300 1.300 0 0 1 2.100-1.500L7 11" />
          {/if}
        </svg>
      </button>
    {/each}
  </div>

  <!-- While teaching there is no controls panel, so what the pen, the
       highlighter, the shape tool and the eraser need sits here, under the tools. So does resetting
       the page, whatever the tool, since what it puts back was done with more
       than one. -->
  <!-- A picture is added while preparing. It is not a tool: there is nothing
       to do on the page with it, so the button opens the file chooser and
       leaves the tool as it was until a picture has been added. -->
  {#if !teaching}
    <div class="extras">
      <button type="button" class="tool" aria-label="Add picture" title="Add a picture to this page" onclick={() => picturePicker.click()}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="2.5" y="4" width="15" height="12" rx="1.5" />
          <path d="m2.5 13.5 4-4 3.5 3.5 2.5-2.5 5 5M13 7.5h.01" />
        </svg>
      </button>
    </div>
  {/if}

  {#if teaching}
    <div class="extras">
      <!-- The revealer is not a tool: it is on or off whatever tool is in
           hand. It comes first, so that it stays where it is as the tools'
           own controls come and go beneath it. -->
      <button
        type="button"
        class="tool"
        aria-label="Revealer"
        aria-pressed={session.revealer}
        title={withKey('Revealer: cover the page, and pull the cover down to show it from the top', 'revealer.toggle')}
        onclick={() => session.toggleRevealer()}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="3.5" y="2.5" width="13" height="15" rx="1.5" />
          <path class="solid" d="M3.5 9h13v7a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3.5 16z" />
        </svg>
      </button>
      {#if session.tool === 'pen'}
        <PenPresets {session} tool="pen" compact />
      {:else if session.tool === 'highlighter'}
        <PenPresets {session} tool="highlighter" compact />
      {:else if session.tool === 'shape'}
        <ShapeKinds {session} compact />
        {#if session.shapeToDraw === 'polygon'}
          <PolygonSides {session} compact />
        {/if}
      {:else if session.tool === 'eraser'}
        <EraserSizes {session} compact />
        <button
          type="button"
          class="clear"
          aria-label="Clear class ink on this page"
          title={withKey('Clear class ink on this page', 'ink.clear')}
          disabled={!hasClassInk}
          onclick={() => session.clearClassInk()}
        >
          Clear
        </button>
      {/if}
      <!-- Named in full, so that it is not taken for the Clear button. -->
      <button
        type="button"
        class="clear"
        aria-label="Reset page for the next class"
        title="Reset page for the next class: put back what was moved and what taps showed or hid, and clear what was drawn in class"
        disabled={!session.canResetPage}
        onclick={() => session.resetPage()}
      >
        Reset
      </button>
    </div>
  {/if}
</div>

<input
  bind:this={picturePicker}
  type="file"
  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.png,.jpg,.jpeg,.webp,.gif,.svg"
  aria-label="Picture to add to the page"
  hidden
  onchange={picturePicked}
/>

<style>
  .strip {
    grid-area: tools;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 8px 0;
    overflow-y: auto;
    background: var(--chrome);
    border-left: 1px solid var(--border);
  }

  .tools {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }

  .extras {
    display: grid;
    justify-items: center;
    gap: 10px;
    width: 100%;
    padding-top: 10px;
    border-top: 1px solid var(--border);
  }

  .tool {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: none;
    color: var(--text);
    cursor: pointer;
  }

  .tool:hover {
    background: var(--chrome-hover);
  }

  .tool[aria-pressed='true'] {
    background: var(--accent);
    color: #fff;
  }

  .clear {
    width: 40px;
    height: 30px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    font-size: 0.8125rem;
    cursor: pointer;
  }

  .clear:disabled {
    background: none;
    color: var(--text-disabled);
    cursor: default;
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .solid {
    fill: currentColor;
    stroke-width: 1;
  }
</style>
