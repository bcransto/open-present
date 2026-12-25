<script lang="ts">
  import { onMount } from 'svelte';
  import { Workbench } from '../tools/workbench';
  import { PageView } from '../view/page-view';
  import { FITTED, zoomPinched } from '../view/zoom';
  import ZoomControl from './ZoomControl.svelte';
  import type { Session } from './session.svelte';

  interface Props {
    session: Session;
    /** Told when the page view is made, and with `null` when it goes. */
    onview?: (view: PageView | null) => void;
    /** Told when a file is dropped on the page area while preparing, with the point of the page it was dropped at, in points. */
    ondropfile?: (file: File, at: [x: number, y: number]) => void;
  }

  let { session, onview, ondropfile }: Props = $props();

  let host: HTMLDivElement;
  let view = $state.raw<PageView>();
  let workbench = $state.raw<Workbench>();

  // The page is drawn, and the tools are run, by plain DOM code. This
  // component only gives them a place to live and tells the view what to show.
  onMount(() => {
    const created = new PageView(host);
    const tools = new Workbench(session, created);
    view = created;
    workbench = tools;
    onview?.(created);

    // A file dragged in from Finder. It is taken only while preparing: while
    // teaching the pointer shows that it will not be. Saying so on the way
    // over is also what lets it be dropped here at all.
    const carriesFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') ?? false;
    const onDragOver = (event: DragEvent): void => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = session.mode === 'prep' ? 'copy' : 'none';
    };
    const onDrop = (event: DragEvent): void => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      const file = event.dataTransfer!.files[0];
      if (file && session.mode === 'prep') ondropfile?.(file, created.pagePoint(event.clientX, event.clientY));
    };
    created.viewport.addEventListener('dragover', onDragOver);
    created.viewport.addEventListener('drop', onDrop);

    // Two fingers pinching on the trackpad reach the window as a wheel turned
    // with Control held. Over the page area while preparing, that zooms the
    // page about the pointer. Left to itself the browser would magnify the
    // whole window, so it is never left to, wherever in the window the
    // pointer is: over a panel or the top bar, and while teaching, where the
    // page stays fitted, it does nothing at all.
    //
    // A slow pinch comes in turns too small to take the page off fitted, each
    // of which reads 100% and so is fitted still. They are kept until
    // together they are enough. What is kept is always less than half a
    // percent of zoom, and is dropped by a pinch anywhere it zooms nothing,
    // so nothing clears it when the mode changes or a button zooms the page:
    // the most it can do is start the next pinch from fitted that little sooner.
    let owed = 0;
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const overPage = event.target instanceof Node && created.viewport.contains(event.target);
      if (session.mode !== 'prep' || !overPage) return void (owed = 0);
      const zoom = zoomPinched(session.zoom, owed + event.deltaY);
      owed = zoom === session.zoom && zoom === FITTED ? owed + event.deltaY : 0;
      if (zoom === session.zoom) return;
      created.zoomAbout(event.clientX, event.clientY);
      session.setZoom(zoom);
    };
    // Said not to be passive, which is what lets it stop the browser's own zoom.
    window.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      created.viewport.removeEventListener('dragover', onDragOver);
      created.viewport.removeEventListener('drop', onDrop);
      window.removeEventListener('wheel', onWheel);
      onview?.(null);
      tools.destroy();
      created.destroy();
    };
  });

  /** Moves the selection a step with the arrow keys. See `Workbench.nudge`. */
  export function nudge(dx: number, dy: number): void {
    workbench?.nudge(dx, dy);
  }

  /** Saves the move made with the arrow keys, if one is under way. */
  export function finishNudge(): void {
    workbench?.finishNudge();
  }

  /** Holds the page, to be moved by a drag, or lets it go. See `Workbench.holdPage`. */
  export function holdPage(held: boolean): void {
    workbench?.holdPage(held);
  }

  /** True while the pointer is over the page area. */
  export function pointerIsOver(): boolean {
    return workbench?.pointerIsOver ?? false;
  }

  // What a drag on the page is for: the tool, the mode, and the page as it
  // was when the drag began. A gesture works everything out from that page,
  // and changes the lesson only once, when it ends. The same goes for a
  // drawing made over several presses, which is dropped along with it.
  //
  // If any of those changes while something is being dragged or drawn, by a
  // key pressed part-way, such as Delete or Undo, or by a second finger on a
  // button, the gesture is dropped: it was for something that is no longer
  // so. A gesture's own change comes after it has ended, so it never drops
  // itself.
  //
  // Each is held as a value of its own, so that only a different tool, mode
  // or page counts. The page is a new object each time anything on it
  // changes, and the same one otherwise: saving the lesson, or a change to
  // another page, is told to everything that reads the lesson, and leaves
  // this page, and a drag on it, as they were.
  const tool = $derived(session.tool);
  const mode = $derived(session.mode);
  const page = $derived(session.page);
  // Turning the revealer on or off counts too: a cover has come down over
  // whatever was being done, or the cover being dragged has gone.
  const revealer = $derived(session.revealer);
  // And so does choosing another kind of thing for the Shape tool to draw. A
  // polygon drawn corner by corner is under way between its presses, when a
  // button can be pressed, and its next press must not go on with it once the
  // tool is set to draw something else.
  const drawn = $derived(session.shapeToDraw);
  $effect(() => {
    void tool;
    void mode;
    void page;
    void revealer;
    void drawn;
    return () => workbench?.cancelGesture();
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
      locks: session.locks,
      cover: session.cover,
      zoom: session.zoom,
    });
  });
</script>

<!-- While preparing, the zoom control has a strip of its own along the bottom, the grey of the page area, so
     that it is in the page area's corner and over no part of the page, however the page is scrolled. -->
<div class="stage">
  <div class="area" bind:this={host}></div>
  {#if session.mode === 'prep'}
    <div class="foot"><ZoomControl {session} /></div>
  {/if}
</div>

<style>
  .stage {
    grid-area: stage;
    display: grid;
    /* The page area is as big as the stage has room for, whatever is in it: a zoomed page is far bigger than its area. */
    grid-template: minmax(0, 1fr) auto / minmax(0, 1fr);
    min-width: 0;
    min-height: 0;
  }

  .area {
    min-width: 0;
    min-height: 0;
  }

  .foot {
    display: flex;
    justify-content: flex-end;
    /* Clear of the strips the side panels leave, and of the page area's scrollbar above it. */
    padding: 4px 16px 6px;
    background: var(--stage);
  }
</style>
