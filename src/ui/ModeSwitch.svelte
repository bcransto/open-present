<script lang="ts">
  import type { Mode } from '../tools/types';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  const modes: Array<{ value: Mode; name: string; hint: string }> = [
    { value: 'prep', name: 'Prep', hint: 'Build the lesson: the pen draws permanent ink, and objects can be moved and edited' },
    { value: 'teach', name: 'Teach', hint: 'Give the lesson: draw and write on the class layer, and drag what is not locked' },
  ];
</script>

<!-- One switch, always in view. The whole top bar also changes colour while teaching. -->
<div class="switch" role="group" aria-label="Mode">
  {#each modes as mode (mode.value)}
    <button
      type="button"
      aria-pressed={session.mode === mode.value}
      title={mode.hint}
      onclick={() => session.setMode(mode.value)}
    >
      {mode.name}
    </button>
  {/each}
</div>

<style>
  .switch {
    display: flex;
    flex: none;
    padding: 2px;
    border-radius: 8px;
    background: var(--chrome-active);
  }

  button {
    height: 26px;
    padding: 0 12px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text-muted);
    font-weight: 600;
    cursor: pointer;
  }

  button[aria-pressed='true'] {
    background: #fff;
    color: var(--text);
    box-shadow: 0 1px 2px rgb(0 0 0 / 18%);
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  /* While teaching, the bar is dark and the switch is lit. */
  :global(.bar[data-mode='teach']) .switch {
    background: rgb(255 255 255 / 16%);
  }

  :global(.bar[data-mode='teach']) button {
    color: rgb(255 255 255 / 75%);
  }

  :global(.bar[data-mode='teach']) button[aria-pressed='true'] {
    background: #f2c230;
    color: #1c2530;
  }
</style>
