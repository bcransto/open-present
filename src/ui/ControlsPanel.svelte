<script lang="ts">
  import ActionControls from './ActionControls.svelte';
  import ArrangeControls from './ArrangeControls.svelte';
  import InkControls from './InkControls.svelte';
  import ShapeControls from './ShapeControls.svelte';
  import TextControls from './TextControls.svelte';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();
</script>

<!-- Controls for the active tool, or for what is selected. -->
<aside class="panel" aria-label="Tool controls">
  {#if session.showsTextControls}
    <TextControls {session} />
  {/if}
  {#if session.showsShapeControls}
    <ShapeControls {session} />
  {/if}
  <InkControls {session} />
  {#if session.selection.length > 0}
    <ArrangeControls {session} />
  {/if}
  {#if session.selection.length === 1}
    <ActionControls {session} />
  {/if}
</aside>

<style>
  .panel {
    grid-area: controls;
    min-width: 0;
    overflow-y: auto;
    background: var(--chrome);
    border-left: 1px solid var(--border);
  }
</style>
