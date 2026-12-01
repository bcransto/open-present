<script lang="ts">
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();
</script>

{#if session.notice}
  <div class="notice" role="alert">
    <span>{session.notice}</span>
    <button type="button" onclick={() => session.dismissNotice()}>Dismiss</button>
  </div>
{/if}

<style>
  .notice {
    position: fixed;
    top: 56px;
    left: 50%;
    z-index: 10;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 16px;
    max-width: min(640px, calc(100vw - 32px));
    padding: 10px 10px 10px 16px;
    border-radius: 8px;
    background: var(--text);
    color: #fff;
    box-shadow: 0 6px 20px rgb(0 0 0 / 25%);
    user-select: text;
  }

  button {
    flex: none;
    padding: 4px 10px;
    border: 1px solid rgb(255 255 255 / 35%);
    border-radius: 6px;
    background: none;
    color: inherit;
    cursor: pointer;
  }

  button:hover {
    background: rgb(255 255 255 / 12%);
  }

  button:focus-visible {
    outline: 2px solid #fff;
    outline-offset: 1px;
  }
</style>
