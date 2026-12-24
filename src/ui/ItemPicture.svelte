<script lang="ts">
  import { onMount } from 'svelte';
  import type { LessonFile } from '../format';
  import { ObjectLayer } from '../view/object-layer';
  import { createTextRuler } from '../view/text-box';

  interface Props {
    /** A library item: a lesson of one page. */
    item: LessonFile;
    /** The room the picture has, in screen pixels. */
    width: number;
    height: number;
  }

  let { item, width, height }: Props = $props();

  let surface: HTMLDivElement;
  const page = $derived(item.lesson.pages[0]!);
  // Brought down to fit the room, and never drawn bigger than a pixel to the point.
  const scale = $derived(Math.min(1, width / page.size[0], height / page.size[1]));

  // The item is drawn by what draws the objects of a page, as it would be
  // while preparing, with nothing selected: so what starts hidden shows faintly.
  onMount(() => {
    // Text is measured beside the surface, which is not scaled, as a page's is beside its own.
    const layer = new ObjectLayer(surface, createTextRuler(surface.parentElement!).measureText);
    layer.render(page, item.assets, { selection: [], editingId: null, teaching: false, hidden: new Set(), highlightId: null, locks: 'kept' });
    // These are no objects of the page in view. Nothing that looks for one by its id must find them.
    for (const drawn of surface.querySelectorAll<HTMLElement>('[data-object-id]')) delete drawn.dataset.objectId;
    return () => layer.destroy();
  });
</script>

<!-- A picture of an item, small. It is for looking at: a press goes to whatever holds it. -->
<div class="picture" aria-hidden="true" style:width="{page.size[0] * scale}px" style:height="{page.size[1] * scale}px">
  <div
    class="surface"
    bind:this={surface}
    style:width="{page.size[0]}px"
    style:height="{page.size[1]}px"
    style:transform="scale({scale})"
    style:--op-scale={scale}
  ></div>
</div>

<style>
  .picture {
    position: relative;
    flex: none;
    /* The picture is of the item's page and no more: what hangs off the page is cut at its edge, as while teaching. */
    overflow: hidden;
    pointer-events: none;
  }

  /* The item's own page, a pixel to the point, brought down to the picture's size as a page's surface is to its sheet. */
  .surface {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
  }
</style>
