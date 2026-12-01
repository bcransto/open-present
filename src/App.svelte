<script lang="ts">
  import { onMount } from 'svelte';
  import ControlsPanel from './ui/ControlsPanel.svelte';
  import LayersPanel from './ui/LayersPanel.svelte';
  import Notice from './ui/Notice.svelte';
  import PageStage from './ui/PageStage.svelte';
  import ToolStrip from './ui/ToolStrip.svelte';
  import TopBar from './ui/TopBar.svelte';
  import { Session } from './ui/session.svelte';
  import { listenForShortcuts } from './ui/shortcuts';

  const session = new Session();

  onMount(() =>
    listenForShortcuts(
      {
        'tool.select': () => session.setTool('select'),
        'tool.text': () => session.setTool('text'),
        escape: () => session.escape(),
        'selection.delete': () => session.deleteSelection(),
        'edit.undo': () => session.undo(),
        'edit.redo': () => session.redo(),
        'page.previous': () => session.previous(),
        'page.next': () => session.next(),
      },
      () => session.isEditing,
    ),
  );
</script>

<!-- Pixelmator Pro's arrangement: layers on the left, the page in the centre,
     then the controls for the active tool, with the tools down the right edge. -->
<div class="window">
  <TopBar {session} />
  <LayersPanel />
  <PageStage {session} />
  <ControlsPanel {session} />
  <ToolStrip {session} />
  <Notice {session} />
</div>

<style>
  .window {
    height: 100%;
    display: grid;
    grid-template:
      'bar bar bar bar' 44px
      'layers stage controls tools' minmax(0, 1fr)
      / 240px minmax(0, 1fr) 260px 48px;
    user-select: none;
  }
</style>
