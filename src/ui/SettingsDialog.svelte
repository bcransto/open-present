<script lang="ts">
  import type { Setting } from '../settings';
  import type { Settings } from './settings.svelte';

  let { settings }: { settings: Settings } = $props();

  let dialog: HTMLDialogElement;

  /** Shows the screen over the window, which takes no clicks or keys until it is closed. */
  export function open(): void {
    dialog.showModal();
  }

  /** Where a setting's value is among its choices, which is what its list holds: a value may be a number or a word. */
  const chosenIndex = (setting: Setting): number => setting.choices.findIndex((choice) => choice.value === settings.value(setting));
  const defaultOf = (setting: Setting): string => setting.choices.find((choice) => choice.value === setting.default)!.label;
</script>

<!-- Drawn from the list of settings in force, one row for each, so that a setting is never written here by hand. -->
<dialog bind:this={dialog} class="settings" aria-labelledby="settings-title">
  <h2 id="settings-title">Settings</h2>
  <p class="about">These are kept on this Mac, for every lesson, and are not saved in any lesson.</p>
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
        onclick={() => settings.reset(setting)}
      >
        Use Default
      </button>
    {/each}
  </div>
  <div class="end">
    <button type="button" class="done" onclick={() => dialog.close()}>Done</button>
  </div>
</dialog>

<style>
  .settings {
    width: min(560px, calc(100vw - 32px));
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

  .rows {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 10px 12px;
    align-items: center;
  }

  select,
  button {
    height: 30px;
    font: inherit;
  }

  select {
    min-width: 0;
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
    justify-content: flex-end;
    gap: 8px;
    margin-top: 20px;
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
