<script lang="ts">
  import { keyFor } from '../keymap';
  import { isClassInk } from '../model';
  import EraserSizes from './EraserSizes.svelte';
  import PenPresets from './PenPresets.svelte';
  import type { Session } from './session.svelte';

  // The controls for the Pen, the Highlighter and the Eraser, as shown in the right panel while preparing.
  let { session }: { session: Session } = $props();

  const hasClassInk = $derived(session.page.objects.some(isClassInk));
</script>

{#if session.tool === 'pen'}
  <section aria-label="Pen">
    <h2>Pen</h2>
    <PenPresets {session} tool="pen" />
    <p>While preparing, the pen draws permanent ink on the Upper layer.</p>
  </section>
{:else if session.tool === 'highlighter'}
  <section aria-label="Highlighter">
    <h2>Highlighter</h2>
    <PenPresets {session} tool="highlighter" />
    <p>While preparing, the highlighter draws permanent ink on the Upper layer, see-through, for going over print.</p>
  </section>
{:else if session.tool === 'eraser'}
  <section aria-label="Eraser">
    <h2>Eraser</h2>
    <EraserSizes {session} />
    <button type="button" class="clear" disabled={!hasClassInk} onclick={() => session.clearClassInk()}>
      Clear class ink on this page
    </button>
    <p>Drag over ink to rub out what the eraser touches. The {keyFor('ink.clear')} key clears the class ink from any tool.</p>
  </section>
{/if}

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

  p {
    margin: 10px 0 0;
    font-size: 0.8125rem;
    line-height: 1.35;
    color: var(--text-muted);
  }

  .clear {
    width: 100%;
    height: 32px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    cursor: pointer;
  }

  .clear:hover:not(:disabled) {
    background: var(--chrome-hover);
  }

  .clear:disabled {
    background: none;
    color: var(--text-disabled);
    cursor: default;
  }

  .clear:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
