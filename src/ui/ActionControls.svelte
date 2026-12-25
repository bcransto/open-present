<script lang="ts">
  import { LAYERS } from '../format';
  import { canHaveTapAction, isClassInk, objectKind, objectName, stackOf, tapTargets } from '../model';
  import KindIcon from './KindIcon.svelte';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  // The layers from the top one down, which is how the layers panel lists them.
  const layers = [...LAYERS].reverse();

  // What the panel shows for the one selected object. An object that changes
  // is replaced by a fresh copy, so this is worked out again when it does.
  const view = $derived.by(() => {
    const selected = session.onlySelected;
    if (!selected) return null;
    const targets = new Set(tapTargets(selected));
    // Everything else on the page, in the order the layers panel lists it.
    // Class ink is cleared for the next class, a stroke at a time is never
    // picked out, and a page can hold thousands, so it is not offered.
    const others = layers
      .flatMap((layer) => stackOf(session.page.objects, layer))
      .filter((object) => object.id !== selected.id && !isClassInk(object))
      .map((object) => ({
        id: object.id,
        name: objectName(object),
        kind: objectKind(object),
        chosen: targets.has(object.id),
      }));
    return {
      id: selected.id,
      startsHidden: selected.hidden === true,
      // Ink never takes a tap, so a stroke cannot be a button. It can still be shown and hidden.
      canBeButton: canHaveTapAction(selected),
      others,
    };
  });

  // Pointing at a name in the list outlines that object on the page, until the
  // pointer leaves the name. But the list can go away from under the pointer,
  // when the selection is dropped or changed from the keyboard, and then the
  // pointer never leaves. So the outline also goes whenever the list is no
  // longer this object's.
  $effect(() => {
    void view?.id;
    return () => session.highlight(null);
  });
</script>

{#if view}
  <section aria-label="Action">
    <h2>Action</h2>

    <label class="check">
      <input
        type="checkbox"
        checked={view.startsHidden}
        onchange={(event) => session.setStartsHidden(view.id, event.currentTarget.checked)}
      />
      Hidden when the lesson starts
    </label>

    {#if view.canBeButton}
      <p id="action-targets-label">When tapped while teaching, show or hide:</p>
      {#if view.others.length > 0}
        <ul aria-labelledby="action-targets-label">
          {#each view.others as other (other.id)}
            <li>
              <!-- Pointing at a name points the object out on the page, since several can share a name. -->
              <label
                class="check"
                onpointerenter={() => session.highlight(other.id)}
                onpointerleave={() => session.highlight(null)}
              >
                <input
                  type="checkbox"
                  checked={other.chosen}
                  onchange={(event) => session.setTapTarget(other.id, event.currentTarget.checked)}
                />
                <svg viewBox="0 0 20 20" aria-hidden="true"><KindIcon kind={other.kind} /></svg>
                <span class="name">{other.name}</span>
              </label>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="hint">Add another object to this page, and it can be chosen here.</p>
      {/if}
    {/if}
  </section>
{/if}

<style>
  section {
    padding: 0 12px 12px;
    border-top: 1px solid var(--border);
  }

  section:first-child {
    border-top: 0;
  }

  h2 {
    margin: 0;
    padding: 10px 0;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-muted);
  }

  p {
    margin: 8px 0 4px;
    color: var(--text-muted);
  }

  .hint {
    font-size: 0.8125rem;
  }

  ul {
    max-height: 190px;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
    padding: 0 4px;
    border-radius: 6px;
    color: var(--text);
  }

  li .check:hover {
    background: var(--chrome-hover);
  }

  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  svg {
    flex: none;
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    color: var(--text-muted);
  }

  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
