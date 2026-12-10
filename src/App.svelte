<script lang="ts">
  import { flushSync, onMount } from 'svelte';
  import { CLIP_TYPE } from './format';
  import ControlsPanel from './ui/ControlsPanel.svelte';
  import LayersPanel from './ui/LayersPanel.svelte';
  import Notice from './ui/Notice.svelte';
  import PageStage from './ui/PageStage.svelte';
  import ToolStrip from './ui/ToolStrip.svelte';
  import TopBar from './ui/TopBar.svelte';
  import { EpsonPens } from './input/epson-pens';
  import type { Connected } from './input/epson-pens';
  import { pensAsLeft, rememberPens, rememberRevealer, revealerWasOn } from './storage/remembered';
  import { Autosaver } from './ui/autosaver';
  import { Files } from './ui/files';
  import { Pictures } from './ui/pictures';
  import { Session } from './ui/session.svelte';
  import { listenForShortcuts } from './ui/shortcuts';
  import type { ToolId } from './tools/types';
  import type { PageView } from './view/page-view';

  // Only the page area can say how big text is drawn, and it is made after
  // the session. So the session is given a way to ask it once it is there.
  let pageView: PageView | null = null;
  // The page area, which moves the selection with the arrow keys.
  let stage: ReturnType<typeof PageStage>;
  const session = new Session({
    measureText(text, pageWidth) {
      if (!pageView) throw new Error('Text was measured before there was a page to draw it on.');
      return pageView.measureText(text, pageWidth);
    },
    // The revealer is on or off for the whole app, as it was last left on this Mac.
    revealer: revealerWasOn(() => localStorage),
    // So is what each pen draws with.
    pens: pensAsLeft(() => localStorage),
  });
  const files = new Files(session);
  const pictures = new Pictures(session);
  const autosaver = new Autosaver(session);
  // An Epson projector's pens, which on a second display reach the app only
  // this way. Each draws in its own colour, so the session is told which one
  // is about to press.
  // The button on a pen's side: held while the pen is swept over the page it
  // rubs out, a click of it undoes, and a long press swaps the pen for the
  // arrow and back.
  let toolBeforeErasing: ToolId | null = null;
  const epsonPens = new EpsonPens({
    press: (pen) => session.setPenHolder(pen === 1 ? 'epson-1' : 'epson-2'),
    erasing: (on) => {
      if (on) {
        toolBeforeErasing = session.tool;
        session.setTool('eraser');
        // A change of tool drops whatever press is under way on the page, a
        // moment later. That must be over before this pen's press begins,
        // or it would be the one dropped.
        flushSync();
      } else if (toolBeforeErasing) {
        session.setTool(toolBeforeErasing);
        toolBeforeErasing = null;
      }
    },
    button: (did) => {
      if (did === 'click') session.undo();
      else session.setTool(session.tool === 'pen' ? 'select' : 'pen');
    },
  });

  const CONNECTED: Record<Connected, string> = {
    both: 'Both Epson pens are connected.',
    one: 'Only one Epson pen is connected. Choose Connect Epson Pens again, and pick every EPSON entry in Chrome’s list.',
    none: 'No Epson pen was connected. Choose Connect Epson Pens again, and pick every EPSON entry in Chrome’s list.',
    'no-displays':
      'The Epson pens are connected, but Chrome was not allowed to see where the displays are, so the pens cannot be placed. Choose Connect Epson Pens again, and allow it.',
  };
  /** Asks Chrome for the projector's pens. Left out where the browser cannot read them. */
  const connectPens = EpsonPens.possible ? async (): Promise<void> => session.showNotice(CONNECTED[await epsonPens.connect()]) : undefined;

  /** Puts a clip on the clipboard. With nothing to put there, the clipboard keeps what it had. */
  function putOn(clipboard: DataTransfer, clip: string | null): void {
    if (clip !== null) clipboard.setData(CLIP_TYPE, clip);
  }

  onMount(() => {
    void autosaver.start();
    void epsonPens.start();

    // A press of the real mouse, trackpad or a finger is the hand's, and draws
    // in the hand's colour. The pens' presses are made by the app and say so themselves.
    const handPressed = (event: PointerEvent): void => {
      if (event.isTrusted) session.setPenHolder('hand');
    };
    window.addEventListener('pointerdown', handPressed, true);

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
        'tool.pen': () => session.setTool('pen'),
        'tool.eraser': () => session.setTool('eraser'),
        'tool.hand': () => session.setTool('hand'),
        'ink.clear': () => session.clearClassInk(),
        'revealer.toggle': () => session.toggleRevealer(),
        escape: () => session.escape(),
        'selection.all': () => session.selectAll(),
        'selection.delete': () => session.deleteSelection(),
        'selection.duplicate': () => session.duplicateSelection(),
        'selection.group': () => session.groupSelection(),
        'selection.ungroup': () => session.ungroupSelection(),
        // What is copied goes on the Mac's clipboard under a type of the app's
        // own, so that it reaches another window and nothing else mistakes it.
        'clipboard.copy': (clipboard) => putOn(clipboard, session.copySelection()),
        'clipboard.cut': (clipboard) => putOn(clipboard, session.cutSelection()),
        // What was copied here is pasted as objects. Failing that, a picture
        // copied somewhere else is added to the page.
        'clipboard.paste': (clipboard) => {
          const clip = clipboard.getData(CLIP_TYPE);
          if (clip !== '') session.paste(clip);
          else pictures.paste(clipboard);
        },
        'edit.undo': () => session.undo(),
        'edit.redo': () => session.redo(),
        'page.previous': () => session.previous(),
        'page.next': () => session.next(),
        // A point at a time, or ten with Shift.
        'nudge.left': () => stage.nudge(-1, 0),
        'nudge.right': () => stage.nudge(1, 0),
        'nudge.up': () => stage.nudge(0, -1),
        'nudge.down': () => stage.nudge(0, 1),
        'nudge.farLeft': () => stage.nudge(-10, 0),
        'nudge.farRight': () => stage.nudge(10, 0),
        'nudge.farUp': () => stage.nudge(0, -10),
        'nudge.farDown': () => stage.nudge(0, 10),
      },
      () => ({ typing: session.isEditing, teaching: session.mode === 'teach', selected: session.selection.length > 0 }),
      () => stage.finishNudge(),
    );

    // A file dropped anywhere but on the page area is not taken. Left to
    // itself, Chrome would open it in place of the app.
    const refuseDrop = (event: DragEvent): void => {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', refuseDrop);
    window.addEventListener('drop', refuseDrop);

    return () => {
      stopShortcuts();
      window.removeEventListener('pointerdown', handPressed, true);
      window.removeEventListener('dragover', refuseDrop);
      window.removeEventListener('drop', refuseDrop);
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
    void session.mode;
    autosaver.schedule();
  });

  // Whether the revealer is on is remembered on this Mac, apart from any lesson.
  $effect(() => rememberRevealer(session.revealer, () => localStorage));
  $effect(() => rememberPens(session.pens, () => localStorage));

  // The window's title, which Chrome shows in the app window's title bar.
  $effect(() => {
    const state = session.readOnly ? ' — Read-only' : session.isDirty ? ' — Edited' : '';
    document.title = `${session.name}${state} — OpenPresent`;
  });
</script>

<!-- Pixelmator Pro's arrangement: layers on the left, the page in the centre,
     then the controls for the active tool, with the tools down the right edge.
     While teaching, both panels go, and the page has the room. -->
<div class="window" data-mode={session.mode}>
  <TopBar {session} {files} {connectPens} />
  {#if session.mode === 'prep'}
    <LayersPanel {session} />
  {/if}
  <PageStage bind:this={stage} {session} onview={(view) => (pageView = view)} ondropfile={(file, at) => void pictures.add(file, at)} />
  {#if session.mode === 'prep'}
    <ControlsPanel {session} />
  {/if}
  <ToolStrip {session} {pictures} />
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

  .window[data-mode='teach'] {
    grid-template-columns: 0 minmax(0, 1fr) 0 48px;
  }
</style>
