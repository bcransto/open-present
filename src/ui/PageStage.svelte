<script lang="ts">
  import { onMount } from 'svelte';
  import { Workbench } from '../tools/workbench';
  import { PageView } from '../view/page-view';
  import type { Session } from './session.svelte';

  interface Props {
    session: Session;
    /** Told when the page view is made, and with `null` when it goes. */
    onview?: (view: PageView | null) => void;
  }

  let { session, onview }: Props = $props();

  let host: HTMLDivElement;
  let view = $state.raw<PageView>();

  // The page is drawn, and the tools are run, by plain DOM code. This
  // component only gives them a place to live and tells the view what to show.
  onMount(() => {
    const created = new PageView(host);
    const workbench = new Workbench(session, created);
    view = created;
    onview?.(created);
    return () => {
      onview?.(null);
      workbench.destroy();
      created.destroy();
    };
  });

  // Runs again whenever the page in view is a different one or a changed copy
  // of itself, or anything else read here changes.
  $effect(() => {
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
