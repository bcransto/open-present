<script lang="ts">
  import { onMount } from 'svelte';
  import ControlsPanel from './ui/ControlsPanel.svelte';
  import LayersPanel from './ui/LayersPanel.svelte';
  import Notice from './ui/Notice.svelte';
  import PageStage from './ui/PageStage.svelte';
  import TopBar from './ui/TopBar.svelte';
  import { Session } from './ui/session.svelte';
  import { listenForShortcuts } from './ui/shortcuts';

  const session = new Session();

  onMount(() =>
    listenForShortcuts({
      'page.previous': () => session.previous(),
      'page.next': () => session.next(),
    }),
  );
</script>

<!-- Pixelmator Pro's arrangement: layers on the left, the page in the centre,
     controls for the active tool on the right. -->
<div class="window">
  <TopBar {session} />
  <LayersPanel />
  <PageStage {session} />
  <ControlsPanel />
  <Notice {session} />
</div>

<style>
  .window {
    height: 100%;
    display: grid;
    grid-template:
      'bar bar bar' 44px
      'layers stage controls' minmax(0, 1fr)
      / 240px minmax(0, 1fr) 260px;
    user-select: none;
  }
</style>
