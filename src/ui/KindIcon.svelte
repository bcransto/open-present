<svelte:options namespace="svg" />

<script lang="ts">
  import type { ObjectKind } from '../model';

  /**
   * The small picture that stands for a kind of object beside its name. It
   * draws only the mark, inside the caller's own 20 by 20 `svg`, so it takes
   * that svg's size, colour and line width.
   */
  let { kind }: { kind: ObjectKind } = $props();

  type Mark =
    | { tag: 'path'; d: string }
    | { tag: 'rect'; x: number; y: number; width: number; height: number; rx: number }
    | { tag: 'circle'; cx: number; cy: number; r: number };

  /** Each kind of object has its mark here. A new kind does not compile until it has one. */
  const MARKS: Record<ObjectKind, Mark> = {
    text: { tag: 'path', d: 'M5 6.5V5h10v1.5M10 5v10M8 15h4' },
    shape: { tag: 'rect', x: 4, y: 5.5, width: 12, height: 9, rx: 1 },
    ink: { tag: 'path', d: 'M3 13c2-6 4 4 6-2s3 3 4-1 2 1 4-2' },
    // A framed view: hills, and the sun over them.
    image: { tag: 'path', d: 'M3.5 4.5h13v11h-13zM3.5 13l3.5-3.5 3 3 2.5-2.5 4 4M12.5 7.5h.01' },
    // Five sides.
    polygon: { tag: 'path', d: 'M10 3.5 16.5 8.2 14 15.8H6L3.5 8.2z' },
    // A kind from a newer build.
    other: { tag: 'circle', cx: 10, cy: 10, r: 5.5 },
  };

  const mark = $derived(MARKS[kind]);
</script>

{#if mark.tag === 'path'}
  <path d={mark.d} />
{:else if mark.tag === 'rect'}
  <rect x={mark.x} y={mark.y} width={mark.width} height={mark.height} rx={mark.rx} />
{:else}
  <circle cx={mark.cx} cy={mark.cy} r={mark.r} />
{/if}
