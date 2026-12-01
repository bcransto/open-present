<script lang="ts">
  import type { ToolId } from '../tools/types';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  // Every tool has a button here as well as its key in src/keymap.ts.
  const tools: Array<{ id: ToolId; name: string; key: string }> = [
    { id: 'select', name: 'Select', key: 'V' },
    { id: 'text', name: 'Text', key: 'T' },
    { id: 'shape', name: 'Shape', key: 'U' },
  ];
</script>

<div class="strip" role="toolbar" aria-label="Tools" aria-orientation="vertical">
  {#each tools as tool (tool.id)}
    <button
      type="button"
      aria-label={tool.name}
      aria-pressed={session.tool === tool.id}
      title="{tool.name} ({tool.key})"
      onclick={() => session.setTool(tool.id)}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        {#if tool.id === 'select'}
          <path class="solid" d="M5 2.5v13l3.4-3.1 2.2 5 2-.9-2.2-4.9 4.6-.3z" />
        {:else if tool.id === 'text'}
          <path d="M4.5 6V4.5h11V6M10 4.5v11M7.5 15.5h5" />
        {:else}
          <rect x="3" y="3" width="9.5" height="9.5" rx="1" />
          <circle cx="12.5" cy="12.5" r="4.75" />
        {/if}
      </svg>
    </button>
  {/each}
</div>

<style>
  .strip {
    grid-area: tools;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 8px 0;
    background: var(--chrome);
    border-left: 1px solid var(--border);
  }

  button {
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

  button:hover {
    background: var(--chrome-hover);
  }

  button[aria-pressed='true'] {
    background: var(--accent);
    color: #fff;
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
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .solid {
    fill: currentColor;
    stroke-width: 1;
  }
</style>
