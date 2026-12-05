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
  let workbench = $state.raw<Workbench>();

  // The page is drawn, and the tools are run, by plain DOM code. This
  // component only gives them a place to live and tells the view what to show.
  onMount(() => {
    const created = new PageView(host);
    const tools = new Workbench(session, created);
    view = created;
    workbench = tools;
    onview?.(created);
    return () => {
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

  // What a drag on the page is for: the tool, the mode and the page it is on.
  const purpose = $derived(`${session.tool} ${session.mode} ${session.page.id}`);
  // If that changes while something is being dragged or drawn, by a key
  // pressed part-way, the gesture is dropped: it was for something else.
  $effect(() => {
    void purpose;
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
