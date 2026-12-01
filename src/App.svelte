<script lang="ts">
  import { onMount } from 'svelte';
  import ControlsPanel from './ui/ControlsPanel.svelte';
  import LayersPanel from './ui/LayersPanel.svelte';
  import Notice from './ui/Notice.svelte';
  import PageStage from './ui/PageStage.svelte';
  import ToolStrip from './ui/ToolStrip.svelte';
  import TopBar from './ui/TopBar.svelte';
  import { Autosaver } from './ui/autosaver';
  import { Files } from './ui/files';
  import { Session } from './ui/session.svelte';
  import { listenForShortcuts } from './ui/shortcuts';

  const session = new Session();
  const files = new Files(session);
  const autosaver = new Autosaver(session);

  onMount(() => {
    void autosaver.start();

    // Store the copy at once when the window is hidden or closed, because the
    // usual short wait might never finish.
    const flush = (): void => void autosaver.flush();
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);

    const stopShortcuts = listenForShortcuts(
      {
        'file.open': () => void files.open(),
        'file.save': () => void files.save(),
        'file.saveAs': () => void files.saveAs(),
        'tool.select': () => session.setTool('select'),
        'tool.text': () => session.setTool('text'),
        'tool.shape': () => session.setTool('shape'),
        escape: () => session.escape(),
        'selection.all': () => session.selectAll(),
        'selection.delete': () => session.deleteSelection(),
        'edit.undo': () => session.undo(),
        'edit.redo': () => session.redo(),
        'page.previous': () => session.previous(),
        'page.next': () => session.next(),
      },
      () => session.isEditing,
    );

    return () => {
      stopShortcuts();
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  });

  // Anything that would be lost goes into the stored copy: the lesson itself,
  // the page in view, and which file it belongs to.
  $effect(() => {
    void session.revision;
    void session.pageIndex;
    void session.file;
    void session.isDirty;
    autosaver.schedule();
  });

  // The window's title, which Chrome shows in the app window's title bar.
  $effect(() => {
    const state = session.readOnly ? ' — Read-only' : session.isDirty ? ' — Edited' : '';
    document.title = `${session.name}${state} — OpenPresent`;
  });
</script>

<!-- Pixelmator Pro's arrangement: layers on the left, the page in the centre,
     then the controls for the active tool, with the tools down the right edge. -->
<div class="window">
  <TopBar {session} {files} />
  <LayersPanel {session} />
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
