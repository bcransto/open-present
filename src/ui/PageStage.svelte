<script lang="ts">
  import { onMount } from 'svelte';
  import { Workbench } from '../tools/workbench';
  import { PageView } from '../view/page-view';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  let host: HTMLDivElement;
  let view = $state.raw<PageView>();

  // The page is drawn, and the tools are run, by plain DOM code. This
  // component only gives them a place to live and tells the view what to show.
  onMount(() => {
    const created = new PageView(host);
    const workbench = new Workbench(session, created);
    session.setMeasurer((id) => created.boundsOf(id));
    view = created;
    return () => {
      session.setMeasurer(() => null);
      workbench.destroy();
      created.destroy();
    };
  });

  $effect(() => {
    void session.revision;
    view?.show(session.page, session.assets, {
      tool: session.tool,
      selection: session.selection,
      editingId: session.editingObjectId,
      teaching: session.mode === 'teach',
      hidden: session.hiddenNow,
      highlightId: session.highlightId,
    });
  });
</script>

<div class="stage" bind:this={host}></div>

<style>
  .stage {
    grid-area: stage;
    min-width: 0;
    min-height: 0;
  }
</style>
