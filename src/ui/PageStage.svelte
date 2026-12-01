<script lang="ts">
  import { onMount } from 'svelte';
  import { PageView } from '../view/page-view';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  let host: HTMLDivElement;
  let view = $state.raw<PageView>();

  // The page is drawn by plain DOM code. This component only gives it a place
  // to live and tells it which page to show.
  onMount(() => {
    const created = new PageView(host);
    view = created;
    return () => created.destroy();
  });

  $effect(() => {
    void session.revision;
    view?.show(session.page, session.assets);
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
