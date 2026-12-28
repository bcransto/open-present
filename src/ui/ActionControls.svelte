<script lang="ts">
  import { JUMP_PLACES, LAYERS } from '../format';
  import type { Jump } from '../format';
  import { canHaveTapAction, isClassInk, objectKind, objectName, stackOf, tapActionOf, tapTargets } from '../model';
  import type { TapKind } from '../model';
  import { leaveOnEnter } from './fields';
  import KindIcon from './KindIcon.svelte';
  import type { Session } from './session.svelte';

  let { session }: { session: Session } = $props();

  // The layers from the top one down, which is how the layers panel lists them.
  const layers = [...LAYERS].reverse();

  /** What a tap can be chosen to do, as the choice words it. An object does one of them at a time. */
  const KINDS: ReadonlyArray<{ kind: TapKind | 'nothing'; name: string }> = [
    { kind: 'nothing', name: 'Do nothing' },
    { kind: 'toggle', name: 'Show or hide objects' },
    { kind: 'jump', name: 'Go to a page' },
    { kind: 'link', name: 'Open a web link' },
  ];

  /** The places among the pages a tap can go to, as the list words them. A chosen page comes after them, by its number. */
  const PLACES: Record<(typeof JUMP_PLACES)[number], string> = {
    first: 'The first page',
    previous: 'The previous page',
    next: 'The next page',
    last: 'The last page',
    back: 'Back to where I was',
  };

  /**
   * The kind of action the teacher has chosen in this panel for the selected
   * object, while the lesson does not hold it: showing and hiding with
   * nothing ticked, or a web link with no address yet. The lesson never holds
   * an action that does nothing, so this is the panel's alone. It keeps the
   * list there when the only target is unticked, so that another can be
   * ticked in its place; and it leaves the lesson as it was until a new kind
   * is given what it needs, so that the old action gives way to the new one
   * in a single step, which one Undo takes back.
   *
   * `over` is the kind the lesson held when it was chosen, which it is to
   * take the place of. The choice holds while the lesson has no action, or
   * that one, or the one chosen. Anything else is the lesson changed from
   * elsewhere, as by Undo, and the panel then shows what the lesson holds.
   * It is let go when another object is selected.
   */
  let pending = $state.raw<{ id: string; kind: 'toggle' | 'link'; over: TapKind | null } | null>(null);
  /** Why what was last typed for an address was refused, for the object it was typed for. */
  let refused = $state.raw<{ id: string; why: string } | null>(null);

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
    const action = tapActionOf(selected);
    const holds = pending?.id === selected.id && (action === null || action.kind === pending.kind || action.kind === pending.over);
    const waiting = holds ? pending!.kind : null;
    const { pages } = session.lesson;
    const jump = action?.kind === 'jump' ? action.jump : null;
    return {
      id: selected.id,
      startsHidden: selected.hidden === true,
      // Ink never takes a tap, so a stroke cannot be a button. It can still be shown and hidden.
      canBeButton: canHaveTapAction(selected),
      others,
      /** What the choice shows: what was just chosen, if it is still waiting for what it needs, else what the lesson holds. */
      kind: waiting ?? action?.kind ?? ('nothing' as const),
      /** True while what was chosen is not in the lesson yet, and the tap still does something else. */
      replaces: waiting !== null && action !== null && action.kind !== waiting,
      jump: jump === null ? null : jump.to === 'page' ? `page:${jump.page}` : jump.to,
      /**
       * Why a jump to a chosen page goes nowhere, if it does: its page is no longer in the lesson, or is the
       * page the object is now on, as when it is cut and pasted there. Neither is offered, so the list
       * has an entry of its own for it, and the panel says what a tap will do.
       */
      goesNowhere: jump?.to !== 'page' ? null : jump.page === session.page.id ? ('here' as const) : pages.some((page) => page.id === jump.page) ? null : ('gone' as const),
      // Every page but the one the object is on, where a jump would go nowhere.
      pages: pages.map((page, index) => ({ id: page.id, number: index + 1 })).filter((page) => page.id !== session.page.id),
      link: action?.kind === 'link' ? action.address : null,
      refused: refused?.id === selected.id ? refused.why : null,
    };
  });

  /** Has the tap do the kind of thing chosen. Going to a page starts as the next page, which is the commonest; the others wait to be told what. */
  function kindChosen(kind: string): void {
    if (!view) return;
    pending = null;
    refused = null;
    if (kind === 'nothing') session.clearTapAction();
    else if (kind === 'jump') session.setJump({ to: 'next' });
    else if ((kind === 'toggle' || kind === 'link') && kind !== view.kind) pending = { id: view.id, kind, over: view.kind === 'nothing' ? null : view.kind };
  }

  function placeChosen(value: string): void {
    const jump: Jump = value.startsWith('page:') ? { to: 'page', page: value.slice('page:'.length) } : { to: value as (typeof JUMP_PLACES)[number] };
    session.setJump(jump);
  }

  /** Takes what was typed for an address, or says why it cannot be one and leaves it in the box to be put right. */
  function addressTyped(event: Event & { currentTarget: HTMLInputElement }): void {
    if (!view) return;
    const why = session.setLink(event.currentTarget.value);
    refused = why === null ? null : { id: view.id, why };
    if (why !== null) return;
    pending = null;
    // What is kept may be more than was typed: a bare address is given https://.
    event.currentTarget.value = session.onlySelected?.link ?? '';
  }

  function targetTicked(id: string, included: boolean): void {
    if (!view) return;
    // Showing and hiding stays chosen, though this may untick the last of them. It takes the place of nothing now.
    pending = { id: view.id, kind: 'toggle', over: null };
    session.setTapTarget(id, included);
  }

  // Pointing at a name in the list outlines that object on the page, until the
  // pointer leaves the name. But the list can go away from under the pointer,
  // when the selection is dropped or changed from the keyboard, and then the
  // pointer never leaves. So the outline also goes whenever the list is no
  // longer this object's.
  $effect(() => {
    void view?.id;
    return () => session.highlight(null);
  });

  // What was chosen and not finished, and what was said of an address, are
  // of one object. They are let go when another is selected, and only then:
  // the panel is worked out afresh at every change, with the same object.
  const selectedId = $derived(session.onlySelected?.id ?? null);
  $effect(() => {
    void selectedId;
    return () => {
      pending = null;
      refused = null;
    };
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
      <!-- Each field is named by a label beside it, not around it, so that its name is those words alone and not its choices too. -->
      <div class="choice">
        <label for="action-kind">When tapped while teaching</label>
        <select id="action-kind" value={view.kind} onchange={(event) => kindChosen(event.currentTarget.value)}>
          {#each KINDS as each (each.kind)}
            <option value={each.kind}>{each.name}</option>
          {/each}
        </select>
      </div>
      {#if view.replaces}
        <p class="hint">Until then, a tap does what it did before.</p>
      {/if}

      {#if view.kind === 'toggle'}
        <p id="action-targets-label">Show or hide:</p>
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
                    onchange={(event) => targetTicked(other.id, event.currentTarget.checked)}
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
      {:else if view.kind === 'jump'}
        <div class="choice">
          <label for="action-place">Go to</label>
          <select id="action-place" value={view.jump} onchange={(event) => placeChosen(event.currentTarget.value)}>
            {#each JUMP_PLACES as place (place)}
              <option value={place}>{PLACES[place]}</option>
            {/each}
            {#each view.pages as page (page.id)}
              <option value={`page:${page.id}`}>Page {page.number}</option>
            {/each}
            {#if view.goesNowhere !== null}
              <option value={view.jump} disabled>{view.goesNowhere === 'here' ? 'This page' : 'A page no longer in the lesson'}</option>
            {/if}
          </select>
        </div>
        {#if view.goesNowhere === 'here'}
          <p class="hint">It is on the page it goes to, so a tap does nothing. Choose another.</p>
        {:else if view.goesNowhere === 'gone'}
          <p class="hint">The page it went to is gone, so a tap does nothing. Choose another.</p>
        {/if}
      {:else if view.kind === 'link'}
        <div class="address">
          <div class="choice">
            <label for="action-address">Web address</label>
            <!-- Keyed by the object, so that what was typed for one is never left in the box for another. -->
            {#key view.id}
              <input
                id="action-address"
                type="text"
                inputmode="url"
                autocapitalize="off"
                autocomplete="off"
                spellcheck="false"
                placeholder="example.com"
                value={view.link ?? ''}
                aria-invalid={view.refused !== null}
                aria-describedby={view.refused === null ? undefined : 'action-address-refused'}
                onchange={addressTyped}
                onkeydown={leaveOnEnter}
              />
            {/key}
          </div>
          <button type="button" disabled={view.link === null} title="Open the web address in a new tab" onclick={() => session.openLink()}>Open</button>
        </div>
        {#if view.refused !== null}
          <p id="action-address-refused" class="refused" aria-live="polite">{view.refused}</p>
        {/if}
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

  .refused {
    font-size: 0.8125rem;
    color: #a4262c;
  }

  .choice {
    display: grid;
    gap: 4px;
    min-width: 0;
    margin-top: 8px;
    color: var(--text-muted);
  }

  .address {
    display: flex;
    align-items: end;
    gap: 6px;
  }

  .address .choice {
    flex: 1;
  }

  select,
  input[type='text'],
  button {
    height: 30px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--text);
    font: inherit;
  }

  select,
  input[type='text'] {
    width: 100%;
    min-width: 0;
    padding: 0 8px;
  }

  input[type='text'] {
    user-select: text;
  }

  button {
    flex: none;
    padding: 0 10px;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--chrome-hover);
  }

  button:disabled {
    background: none;
    color: var(--text-disabled);
    cursor: default;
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

  select:focus-visible,
  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
