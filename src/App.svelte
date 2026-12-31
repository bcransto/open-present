<script lang="ts">
  import { onMount } from 'svelte';
  import { CLIP_TYPE } from './format';
  import ControlsPanel from './ui/ControlsPanel.svelte';
  import LayersPanel from './ui/LayersPanel.svelte';
  import LibraryPanel from './ui/LibraryPanel.svelte';
  import Notice from './ui/Notice.svelte';
  import SettingsDialog from './ui/SettingsDialog.svelte';
  import PanelEdge from './ui/PanelEdge.svelte';
  import PrintDialog from './ui/PrintDialog.svelte';
  import PageStage from './ui/PageStage.svelte';
  import ToolStrip from './ui/ToolStrip.svelte';
  import TopBar from './ui/TopBar.svelte';
  import { lessonsTakenUp, startAddons } from './addons';
  import type { MenuItem } from './addons';
  import { withBothPanelsToggled, withPanelToggled } from './panels';
  import {
    inkStylesAsLeft,
    panelsAsLeft,
    rememberInkStyles,
    rememberPanels,
    rememberRevealer,
    revealerWasOn,
  } from './storage/remembered';
  import { CORE_SETTINGS } from './settings/core';
  import { FilesOnThisMac } from './storage/disk';
  import { keepStorage } from './storage/persist';
  import type { StorageKept } from './storage/persist';
  import { asksForNewLesson, withoutNewLesson } from './ui/address';
  import { Autosaver } from './ui/autosaver';
  import { Files } from './ui/files';
  import { Library } from './ui/library.svelte';
  import { Pictures } from './ui/pictures';
  import { LessonPrinter } from './ui/print';
  import { closeMenusOutside, onPage } from './ui/screen';
  import { Session } from './ui/session.svelte';
  import { Settings } from './ui/settings.svelte';
  import { SettingsElsewhere } from './ui/settings-elsewhere.svelte';
  import { listenForShortcuts } from './ui/shortcuts';
  import type { PageView } from './view/page-view';
  import { FITTED } from './view/zoom';

  // Only the page area can say how big text is drawn, and it is made after
  // the session. So the session is given a way to ask it once it is there.
  let pageView: PageView | null = null;
  // The page area, which moves the selection with the arrow keys.
  let stage: ReturnType<typeof PageStage>;
  // The settings are about this Mac and the teacher's hands, and not about any lesson. Each change is kept at once.
  const settings = new Settings(CORE_SETTINGS, () => localStorage);
  // And kept in a second place too, such as Google Drive, where an add-on offers one and the teacher turns it on.
  const elsewhere = new SettingsElsewhere(settings, () => localStorage);
  let settingsDialog: ReturnType<typeof SettingsDialog>;
  /** Whether the browser agreed to keep what is kept on this Mac, which the Settings screen says: null until it answers. */
  let storageKept = $state<StorageKept | null>(null);
  const session = new Session({
    measureText(text, pageWidth) {
      if (!pageView) throw new Error('Text was measured before there was a page to draw it on.');
      return pageView.measureText(text, pageWidth);
    },
    // The revealer is on or off for the whole app, as it was last left on this Mac.
    revealer: revealerWasOn(() => localStorage),
    // So is what the pen and the highlighter draw with, for each who draws.
    inkStyles: inkStylesAsLeft(() => localStorage),
    settings,
  });
  // The one way this window comes by a file on this Mac, for whatever opens a lesson from one or brings one back with it.
  const disk = new FilesOnThisMac();
  const files = new Files(session, disk);
  const pictures = new Pictures(session);
  const autosaver = new Autosaver(session, disk);
  // A save is not done until what the browser stores of the lesson says so too. It is not left to the usual short wait.
  session.whenSaved(() => void autosaver.flush());
  // What the window holds is stored before the browser's Print window opens, which stops the page until it is closed.
  const printer = new LessonPrinter(session, () => autosaver.flush());
  let printDialog: ReturnType<typeof PrintDialog>;
  const library = new Library(session);
  // The library takes the place of the layers while it is open, so that neither crowds the other.
  let libraryOpen = $state(false);
  // Which of the two panels beside the page show while preparing, as they were last left on this Mac.
  let panels = $state.raw(panelsAsLeft(() => localStorage));

  /**
   * What the Library button does: shows the library, or the layers again if the library is showing.
   * Either is asked to be seen, so the left panel is shown if it was hidden.
   */
  function toggleLibrary(): void {
    libraryOpen = !(libraryOpen && panels.left);
    panels = { ...panels, left: true };
  }
  // What the File menu has for add-ons: an item to turn each on or off, and whatever those that are on have put there.
  let fileMenuExtras = $state.raw<readonly MenuItem[]>([]);

  /** Puts a clip on the clipboard. With nothing to put there, the clipboard keeps what it had. */
  function putOn(clipboard: DataTransfer, clip: string | null): void {
    if (clip !== null) clipboard.setData(CLIP_TYPE, clip);
  }

  onMount(() => {
    // Add-ons are extras for one setup or another, each off until it is turned on. The app is whole without them.
    // They start once this window's lesson is back, so that bringing it back does not undo what one of them did,
    // such as a lesson it opened or a notice it showed.
    // What another window changes in the settings is what this one shows and does too.
    const stopFollowing = settings.follow();
    const stopMatching = elsewhere.follow((listener) => {
      const changed = (event: StorageEvent): void => listener(event.key);
      window.addEventListener('storage', changed);
      return () => window.removeEventListener('storage', changed);
    });
    // So that the browser does not clear what is kept on this Mac by itself. Opening never waits on the answer.
    void keepStorage(navigator.storage).then((answer) => (storageKept = answer));
    let stopAddons = (): void => {};
    let closed = false;
    // A page opened to begin a new lesson, by the app's own address or by an add-on's, begins it in this one way.
    const openedForNew = { leave: () => autosaver.leave(), openPlainly: () => location.reload() };
    const wantsNew = asksForNewLesson(location.search);
    // A window opened for a lesson of its own, as by a link, shows that lesson. Of what other windows left, it
    // takes up only that very lesson, and one opened to begin a new lesson takes up none.
    void autosaver.start(wantsNew ? () => false : lessonsTakenUp()).finally(async () => {
      if (closed) return;
      if (wantsNew) {
        // Asked once: neither a reload nor Back asks for another.
        history.replaceState(history.state, '', location.pathname + withoutNewLesson(location.search) + location.hash);
        await files.beginNewLesson(openedForNew);
        if (closed) return;
      }
      stopAddons = startAddons({
        session,
        screen: { onPage, closeMenusOutside },
        showFileMenuItems: (items) => (fileMenuExtras = items),
        storage: () => localStorage,
        keepLesson: () => autosaver.keep(),
        beginNewLesson: (where) => files.beginNewLesson(openedForNew, where),
        settings: { add: (list) => settings.add(list), value: (setting) => settings.value(setting), offerPlace: (place) => elsewhere.offer(place) },
      });
    });

    // Store the copy at once when the window is hidden or closed, because the
    // usual short wait might never finish.
    const flush = (): void => void autosaver.flush();
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);

    const stopPrinting = printer.listen();
    const stopShortcuts = listenForShortcuts(
      {
        'file.open': () => void files.open(),
        'file.save': () => void files.save(),
        'file.saveAs': () => void files.saveAs(),
        'file.print': () => printDialog.open(),
        'tool.select': () => session.setTool('select'),
        'tool.text': () => session.setTool('text'),
        'tool.shape': () => session.setTool('shape'),
        'tool.pen': () => session.setTool('pen'),
        'tool.highlighter': () => session.setTool('highlighter'),
        'tool.eraser': () => session.setTool('eraser'),
        'tool.hand': () => session.setTool('hand'),
        'ink.clear': () => session.clearClassInk(),
        'revealer.toggle': () => session.toggleRevealer(),
        'panels.toggle': () => (panels = withBothPanelsToggled(panels)),
        'zoom.in': () => session.zoomBy(1),
        'zoom.out': () => session.zoomBy(-1),
        'zoom.fit': () => session.setZoom(FITTED),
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
        'text.undo': () => session.undoTyping(),
        'text.redo': () => session.redoTyping(),
        'text.bold': () => session.toggleTextMark('bold'),
        'text.italic': () => session.toggleTextMark('italic'),
        'text.underline': () => session.toggleTextMark('underline'),
        'text.subscript': () => session.toggleTextMark('sub'),
        'text.superscript': () => session.toggleTextMark('super'),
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
        'page.hold': (held) => stage.holdPage(held),
      },
      () => ({ editing: session.isEditing, teaching: session.mode === 'teach', selected: session.selection.length > 0, overPage: stage.pointerIsOver() }),
      // A shortcut pressed while a picture is cropped is for the lesson with the crop kept: to undo it, to copy the picture, to turn the page.
      () => session.keepCrop(),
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
      stopFollowing();
      stopMatching();
      stopShortcuts();
      stopPrinting();
      closed = true;
      stopAddons();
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
  $effect(() => rememberInkStyles(session.inkStyles, () => localStorage));
  $effect(() => rememberPanels(panels, () => localStorage));

  // The window's title, which Chrome shows in the app window's title bar.
  $effect(() => {
    const state = session.readOnly ? ' — Read-only' : session.isDirty ? ' — Edited' : '';
    document.title = `${session.name}${state} — OpenPresent`;
  });
</script>

<!-- Pixelmator Pro's arrangement: layers on the left, the page in the centre,
     then the controls for the active tool, with the tools down the right edge.
     Either panel can be hidden, which leaves a narrow strip to show it again by.
     While teaching, both panels go, and the page has the room. -->
<div class="window" data-mode={session.mode} data-left={panels.left ? 'shown' : 'hidden'} data-right={panels.right ? 'shown' : 'hidden'}>
  <TopBar {session} {files} {fileMenuExtras} libraryOpen={libraryOpen && panels.left} ontogglelibrary={toggleLibrary} onopensettings={() => settingsDialog.open()} onprint={() => printDialog.open()} />
  {#if session.mode === 'prep'}
    {#if panels.left}
      {#if libraryOpen}
        <LibraryPanel {session} {library} view={() => pageView} />
      {:else}
        <LayersPanel {session} />
      {/if}
    {/if}
    <PanelEdge side="left" shown={panels.left} ontoggle={() => (panels = withPanelToggled(panels, 'left'))} />
  {/if}
  <PageStage bind:this={stage} {session} onview={(view) => (pageView = view)} ondropfile={(file, at) => void pictures.add(file, at)} />
  {#if session.mode === 'prep'}
    {#if panels.right}
      <ControlsPanel {session} />
    {/if}
    <!-- Each edge comes after its panel, so that it is drawn over that panel's corner with no stacking order. -->
    <PanelEdge side="right" shown={panels.right} ontoggle={() => (panels = withPanelToggled(panels, 'right'))} />
  {/if}
  <ToolStrip {session} {pictures} />
  <Notice {session} />
  <SettingsDialog bind:this={settingsDialog} {settings} {elsewhere} {storageKept} />
  <PrintDialog bind:this={printDialog} {session} {printer} />
</div>

<style>
  .window {
    /* How wide each panel's column is: the panel, or the strip that is left of it while it is hidden. */
    --left: 240px;
    --right: 260px;

    height: 100%;
    display: grid;
    grid-template:
      'bar bar bar bar' 44px
      'layers stage controls tools' minmax(0, 1fr)
      / var(--left) minmax(0, 1fr) var(--right) 48px;
    user-select: none;
  }

  .window[data-left='hidden'] {
    --left: 14px;
  }

  .window[data-right='hidden'] {
    --right: 14px;
  }

  .window[data-mode='teach'] {
    --left: 0;
    --right: 0;
  }
</style>
