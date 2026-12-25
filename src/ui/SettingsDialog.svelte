<script lang="ts">
  import type { Setting } from '../settings';
  import type { StorageKept } from '../storage/persist';
  import type { SettingsElsewhere } from './settings-elsewhere.svelte';
  import type { Settings } from './settings.svelte';

  /** `storageKept` is null until the browser has answered whether it keeps what is kept on this Mac. */
  let { settings, elsewhere, storageKept }: { settings: Settings; elsewhere: SettingsElsewhere; storageKept: StorageKept | null } = $props();

  /** Whether the browser keeps them, in a teacher's words. */
  const KEPT_SAID: Record<StorageKept, string> = {
    kept: 'This browser has agreed to keep them, and only clearing its data by hand takes them away.',
    'not kept': 'This browser has not agreed to keep them, and may clear them by itself if this Mac runs short of space. Export keeps a copy.',
    'cannot ask': 'This browser cannot be asked to keep them, and may clear them by itself if this Mac runs short of space. Export keeps a copy.',
  };

  /** The name an exported settings file is given, which says what it is wherever it ends up. */
  const FILE_NAME = 'OpenPresent Settings.json';

  let dialog: HTMLDialogElement;
  let importer: HTMLInputElement;
  /** What the last import came to, in words. It goes when the screen is closed. */
  let said = $state('');

  /** What had the keyboard when the screen was opened, which has it back once the screen is closed. */
  let before: HTMLElement | null = null;

  /** Shows the screen over the window, which takes no clicks or keys until it is closed. */
  export function open(): void {
    said = '';
    before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
  }

  function closed(): void {
    before?.focus();
    before = null;
  }

  /** Puts a setting back to its default, and gives the keyboard to its list, as its button is of no use now. */
  function useDefault(setting: Setting): void {
    settings.reset(setting);
    document.getElementById(`setting-${setting.name}`)?.focus();
  }

  /** Hands this Mac's settings to the browser as a file, which it saves where it saves what is downloaded. */
  function exportFile(): void {
    const url = URL.createObjectURL(new Blob([settings.file], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = FILE_NAME;
    link.click();
    // Not at once: Chrome may still be reading it.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function imported(): Promise<void> {
    const file = importer.files?.[0];
    // Empty the picker, so choosing the same file again still counts as a change.
    importer.value = '';
    if (!file) return;
    const read = await settings.import(file);
    if ('refused' in read) {
      said = `“${file.name}” was not imported. ${read.refused} Nothing was changed.`;
      return;
    }
    const notTaken = read.notTaken.map((setting) => setting.label);
    said =
      (settings.keptOnThisMac
        ? `The settings in “${file.name}” are this Mac’s now`
        : `The settings in “${file.name}” are in force in this window, but could not be kept on this Mac, so they go when it is closed`) +
      (notTaken.length === 0
        ? '.'
        : `, but for ${notTaken.join(', ')}, which it gives ${notTaken.length === 1 ? 'a value it cannot have: that is' : 'values they cannot have: those are'} back to ${notTaken.length === 1 ? 'its default' : 'their defaults'}.`) +
      (read.unknown.length === 0
        ? ''
        : ` ${read.unknown.length} more in it ${read.unknown.length === 1 ? 'is' : 'are'} for nothing on this Mac now, such as an add-on that is off, and ${read.unknown.length === 1 ? 'is' : 'are'} kept as ${read.unknown.length === 1 ? 'it is' : 'they are'}.`);
  }

  /** Where a setting's value is among its choices, which is what its list holds: a value may be a number or a word. */
  const chosenIndex = (setting: Setting): number => setting.choices.findIndex((choice) => choice.value === settings.value(setting));
  const defaultOf = (setting: Setting): string => setting.choices.find((choice) => choice.value === setting.default)!.label;
</script>

<!-- Drawn from the list of settings in force, one row for each, so that a setting is never written here by hand. -->
<dialog bind:this={dialog} class="settings" aria-labelledby="settings-title" onclose={closed}>
  <h2 id="settings-title">Settings</h2>
  <p class="about">These are kept on this Mac, for every lesson, and are not saved in any lesson.</p>
  {#if storageKept}
    <p class="about">{KEPT_SAID[storageKept]}</p>
  {/if}
  <div class="rows">
    {#each settings.list as setting (setting.name)}
      {@const index = chosenIndex(setting)}
      <label for="setting-{setting.name}">{setting.label}</label>
      <select
        id="setting-{setting.name}"
        value={String(index)}
        onchange={(event) => settings.set(setting, setting.choices[Number(event.currentTarget.value)]!.value)}
      >
        {#each setting.choices as choice, at (at)}
          <option value={String(at)}>{choice.label}</option>
        {/each}
      </select>
      <button
        type="button"
        aria-label="Use the default for {setting.label}"
        title="Use the default: {defaultOf(setting)}"
        disabled={setting.choices[index]?.value === setting.default}
        onclick={() => useDefault(setting)}
      >
        Use Default
      </button>
    {/each}
  </div>
  <div class="end">
    <button type="button" onclick={exportFile}>Export</button>
    <button type="button" onclick={() => importer.click()}>Import…</button>
    <span class="gap"></span>
    <button type="button" class="done" onclick={() => dialog.close()}>Done</button>
  </div>
  <p class="about">
    Export saves these to a file, to import on another Mac so that the two match. Import makes this Mac’s settings those in the
    file. A setting the file leaves out, or gives a value it cannot have, goes back to its default.
  </p>
  {#if elsewhere.place}
    {@const label = elsewhere.place.label}
    <!-- Drawn for whatever place an add-on offers, by what it is called and where in it they are kept. -->
    <section class="elsewhere" aria-label="Kept in {label}">
      {#if elsewhere.on}
        <p class="about">
          These are kept in {label} too, {elsewhere.place.about} They are matched with it while this window is signed in, a few
          seconds after each change, and with Match Now: whichever were changed last, here or there, are taken by the other.
        </p>
        <p class="matched" aria-live="polite">{elsewhere.matching ? `Matching with ${label}…` : (elsewhere.last ?? `Not matched with ${label} yet.`)}</p>
        <div class="end">
          <button type="button" disabled={elsewhere.matching} onclick={() => void elsewhere.matchByHand()}>
            {elsewhere.signedIn ? 'Match Now' : 'Sign In and Match Now'}
          </button>
          <span class="gap"></span>
          <button type="button" onclick={() => elsewhere.turnOff()}>Stop Keeping in {label}</button>
        </div>
      {:else}
        <p class="about">
          These can be kept in {label} too, {elsewhere.place.about} Then they outlast this browser being cleared, and follow you to
          any Mac where this is turned on. Nothing is put in {label} until it is.
        </p>
        {#if elsewhere.foundOff}
          <p class="matched" aria-live="polite">
            They are no longer kept in {label} on this Mac: that was turned off in another window, or this browser’s data was
            cleared. Keep in {label} turns it on again.
          </p>
        {:else if elsewhere.turnedOff}
          <p class="matched" aria-live="polite">
            They are no longer matched with {label} on this Mac. The file there is left as it is, for any other Mac that matches with
            it: put it in the trash there if none does.
          </p>
        {/if}
        <div class="end">
          <button type="button" onclick={() => void elsewhere.turnOn()}>Keep in {label}</button>
        </div>
      {/if}
      {#if !elsewhere.keptOnThisMac}
        <p class="unkept">This Mac’s storage would not keep whether they are kept in {label}, so that holds in this window until it is closed.</p>
      {/if}
    </section>
  {/if}
  {#if !settings.keptOnThisMac}
    <p class="unkept">These settings could not be kept on this Mac. They hold in this window until it is closed.</p>
  {/if}
  <p class="said" role="status">{said}</p>
  <input bind:this={importer} type="file" accept=".json,application/json" aria-label="Settings file to import" hidden onchange={imported} />
</dialog>

<style>
  .settings {
    width: min(660px, calc(100vw - 32px));
    padding: 20px 22px 18px;
    border: 1px solid #cdd1d7;
    border-radius: 12px;
    background: #fff;
    color: #1c2530;
    box-shadow: 0 16px 48px rgb(0 0 0 / 25%);
  }

  .settings::backdrop {
    background: rgb(20 28 38 / 35%);
  }

  h2 {
    margin: 0 0 4px;
    font-size: 17px;
  }

  .about {
    margin: 0 0 16px;
    color: #5b6470;
  }

  /*
   * Each list is as wide as the longest of its choices, so what is chosen always shows whole, and the names take
   * what room is left and go to a second line where that is too little: nothing is cut short, however long a
   * setting's name or its choices, as an add-on's may be.
   */
  .rows {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 10px 12px;
    align-items: center;
  }

  /* In a window so narrow that a name's room is less than one of its words, as it is sooner where the screen's
     scrollbar takes up room, the word goes on to the next line part way through and none of it is lost. */
  label {
    overflow-wrap: anywhere;
  }

  select,
  button {
    height: 30px;
    font: inherit;
  }

  select {
    padding: 0 6px;
    border: 1px solid #cdd1d7;
    border-radius: 6px;
    background: #fff;
    color: inherit;
  }

  button {
    padding: 0 12px;
    border: 1px solid #cdd1d7;
    border-radius: 6px;
    background: #f4f5f7;
    color: inherit;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: #e8eaee;
  }

  button:disabled {
    color: #a3a9b1;
    cursor: default;
  }

  select:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .end {
    display: flex;
    gap: 8px;
    margin: 20px 0 12px;
  }

  .gap {
    flex: 1;
  }

  .unkept {
    margin: 12px 0 0;
    padding: 8px 10px;
    border-radius: 6px;
    background: #fdecea;
    color: #8a1c13;
  }

  .said:empty {
    display: none;
  }

  .said {
    margin: 12px 0 0;
    padding: 8px 10px;
    border-radius: 6px;
    background: #f4f5f7;
  }

  .elsewhere {
    margin-top: 16px;
    padding-top: 14px;
    border-top: 1px solid #e3e6ea;
  }

  .elsewhere .about {
    margin-bottom: 10px;
  }

  .matched {
    margin: 0;
    padding: 8px 10px;
    border-radius: 6px;
    background: #f4f5f7;
  }

  .elsewhere .end {
    margin: 12px 0 0;
  }

  .done {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }

  .done:hover:not(:disabled) {
    background: var(--accent);
    filter: brightness(1.08);
  }
</style>
