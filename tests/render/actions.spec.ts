import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readLessonFile } from '../../src/format';
import { fakeDisk, readDiskFile, setDisk } from './helpers/disk';
import { addText, drag, layers, prep, sheet, tapChoice, teach, undoButton, viewport, wordsOf, whenTapped } from './helpers/page';

const action = (page: Page) => page.getByRole('region', { name: 'Action' });
/** A shape, found by its label. */
const button = (page: Page, label: string) =>
  page.locator('.op-shape').filter({ has: page.locator('.op-shape-label', { hasText: label }) });
/** A text box, found by its text. */
const text = (page: Page, words: string) => page.locator('.op-text').filter({ hasText: words });
/** The tick box for one object in the list of things the selected object shows or hides. */
const target = (page: Page, name: string) => action(page).getByRole('list').getByLabel(name);

async function addButton(page: Page, label: string, from: [number, number], to: [number, number]): Promise<void> {
  await page.keyboard.press('u');
  await drag(page, from, to);
  await page.keyboard.press('v');
  await page.getByLabel('Label').fill(label);
  await page.getByLabel('Label').press('Enter');
  await expect(button(page, label)).toHaveCount(1);
}

/** Selects an object by its row in the layers panel. */
async function selectRow(page: Page, name: string): Promise<void> {
  await layers(page).locator('.row').filter({ has: page.locator('.name', { hasText: name }) }).locator('.pick').click();
}

/**
 * The lesson from the brief's check: a "Reveal" button, and a text box that
 * starts hidden and that the button shows. Ends in prep with nothing selected.
 */
async function revealLesson(page: Page): Promise<void> {
  await addButton(page, 'Reveal', [80, 100], [200, 150]);
  await addText(page, 90, 240, 'Kinetic energy');
  await action(page).getByLabel('Hidden when the lesson starts').check();
  await selectRow(page, 'Reveal');
  await whenTapped(page, 'Show or hide objects');
  await target(page, 'Kinetic energy').check();
  await page.keyboard.press('Escape');
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('setting up an action, while preparing', () => {
  test('the Action controls show for one selected object, and not for none or several', async ({ page }) => {
    await expect(action(page)).toHaveCount(0);
    await addButton(page, 'Reveal', [80, 100], [200, 150]);
    await expect(action(page)).toBeVisible();

    await addText(page, 90, 240, 'Kinetic energy');
    await page.keyboard.press('Meta+a');
    await expect(action(page)).toHaveCount(0);
  });

  test('list every other object on the page as something to show or hide', async ({ page }) => {
    await addButton(page, 'Reveal', [80, 100], [200, 150]);
    await whenTapped(page, 'Show or hide objects');
    await expect(action(page)).toContainText('Add another object to this page');

    await addText(page, 90, 240, 'Kinetic energy');
    await page.keyboard.press('b');
    await drag(page, [300, 300], [400, 320]);
    await selectRow(page, 'Reveal');
    // The list is there once showing and hiding is what was chosen. Nothing is in the lesson until something is ticked.
    await expect(action(page).getByRole('list')).toHaveCount(0);
    await whenTapped(page, 'Show or hide objects');

    await expect(action(page).getByRole('listitem')).toHaveText(['Ink', 'Kinetic energy']);
    await expect(target(page, 'Kinetic energy')).not.toBeChecked();
  });

  test('ticking a target gives the object an action, which shows in the layers panel and can be undone', async ({ page }) => {
    await addButton(page, 'Reveal', [80, 100], [200, 150]);
    await addText(page, 90, 240, 'Kinetic energy');
    await selectRow(page, 'Reveal');
    const row = layers(page).locator('.row').filter({ has: page.locator('.name', { hasText: 'Reveal' }) });
    await expect(row.getByRole('img', { name: 'Has a tap action' })).toHaveCount(0);

    await whenTapped(page, 'Show or hide objects');
    await target(page, 'Kinetic energy').check();

    await expect(row.getByRole('img', { name: 'Has a tap action' })).toBeVisible();
    await expect(undoButton(page)).toHaveAttribute('title', /Undo Change Action/);

    await undoButton(page).click();
    await expect(target(page, 'Kinetic energy')).not.toBeChecked();
    await expect(row.getByRole('img', { name: 'Has a tap action' })).toHaveCount(0);
  });

  test('unticking the only target leaves the list there, so that another can be ticked in its place', async ({ page }) => {
    await revealLesson(page);
    await addText(page, 90, 320, 'Potential energy');
    await selectRow(page, 'Reveal');
    const row = layers(page).locator('.row').filter({ has: page.locator('.name', { hasText: 'Reveal' }) });

    await target(page, 'Kinetic energy').uncheck();
    // Showing and hiding is still what is chosen, with nothing ticked. The lesson holds no action that does nothing.
    await expect(tapChoice(page)).toHaveValue('toggle');
    await expect(target(page, 'Kinetic energy')).not.toBeChecked();
    await expect(row.getByRole('img', { name: 'Has a tap action' })).toHaveCount(0);

    await target(page, 'Potential energy').check();
    await expect(row.getByRole('img', { name: 'Has a tap action' })).toBeVisible();
    await expect(target(page, 'Potential energy')).toBeChecked();

    // Selected afresh with nothing ticked, it is an object that does nothing.
    await target(page, 'Potential energy').uncheck();
    await selectRow(page, 'Potential energy');
    await selectRow(page, 'Reveal');
    await expect(tapChoice(page)).toHaveValue('nothing');
  });

  test('pointing at a target in the list points it out on the page', async ({ page }) => {
    await addButton(page, 'Reveal', [80, 100], [200, 150]);
    await addText(page, 90, 240, 'Kinetic energy');
    await selectRow(page, 'Reveal');
    await whenTapped(page, 'Show or hide objects');

    await action(page).getByRole('listitem').filter({ hasText: 'Kinetic energy' }).hover();
    await expect(text(page, 'Kinetic energy')).toContainClass('is-highlighted');

    await action(page).getByRole('heading').hover();
    await expect(text(page, 'Kinetic energy')).not.toContainClass('is-highlighted');
  });

  test('a target stops being pointed out when the list goes away from under the pointer', async ({ page }) => {
    await addButton(page, 'Reveal', [80, 100], [200, 150]);
    await addText(page, 90, 240, 'Kinetic energy');
    await addText(page, 90, 300, 'Potential energy');
    const pointAt = async (name: string): Promise<void> => {
      await action(page).getByRole('listitem').filter({ hasText: name }).hover();
      await expect(text(page, name)).toContainClass('is-highlighted');
    };

    // Esc lets go of the selection, which closes the panel while the pointer is still on the name.
    await selectRow(page, 'Reveal');
    await whenTapped(page, 'Show or hide objects');
    await pointAt('Kinetic energy');
    await page.keyboard.press('Escape');
    await expect(action(page)).toHaveCount(0);
    await expect(text(page, 'Kinetic energy')).not.toContainClass('is-highlighted');

    // So does choosing another object with the keyboard still where it was: the list is now that object's.
    await selectRow(page, 'Reveal');
    await whenTapped(page, 'Show or hide objects');
    await pointAt('Potential energy');
    await page.keyboard.press('Meta+a');
    await expect(text(page, 'Potential energy')).not.toContainClass('is-highlighted');
  });

  test('the starting visibility tick box and the eye in the layers panel are the same setting', async ({ page }) => {
    await addText(page, 90, 240, 'Kinetic energy');
    const eye = layers(page).getByRole('button', { name: 'Starts hidden' });

    await action(page).getByLabel('Hidden when the lesson starts').check();
    await expect(eye).toHaveAttribute('aria-pressed', 'true');
    await expect(text(page, 'Kinetic energy')).toContainClass('starts-hidden');

    await eye.click();
    await expect(action(page).getByLabel('Hidden when the lesson starts')).not.toBeChecked();
  });

  test('a deleted target is taken off the button, and comes back with undo', async ({ page }) => {
    await revealLesson(page);
    await selectRow(page, 'Kinetic energy');
    await page.keyboard.press('Delete');

    await selectRow(page, 'Reveal');
    await expect(action(page).getByRole('listitem')).toHaveCount(0);
    const row = layers(page).locator('.row').filter({ has: page.locator('.name', { hasText: 'Reveal' }) });
    await expect(row.getByRole('img', { name: 'Has a tap action' })).toHaveCount(0);

    await undoButton(page).click();
    await selectRow(page, 'Reveal');
    await expect(target(page, 'Kinetic energy')).toBeChecked();
  });

  test('ink can be shown and hidden, but is not offered an action of its own', async ({ page }) => {
    await page.keyboard.press('b');
    await drag(page, [300, 300], [400, 320]);
    await selectRow(page, 'Ink');

    await expect(action(page).getByLabel('Hidden when the lesson starts')).toBeVisible();
    await expect(action(page)).not.toContainText('When tapped');
  });
});

test.describe('the brief’s check', () => {
  test.beforeEach(async ({ page }) => {
    await revealLesson(page);
  });

  test('in teach, tapping the labelled shape reveals the hidden text box', async ({ page }) => {
    await teach(page);
    await expect(text(page, 'Kinetic energy')).toBeHidden();

    await button(page, 'Reveal').click();

    await expect(text(page, 'Kinetic energy')).toBeVisible();
    await expect(page.locator('.is-selected')).toHaveCount(0);
  });

  test('in prep, the same tap selects the shape', async ({ page }) => {
    await button(page, 'Reveal').click();

    await expect(button(page, 'Reveal')).toContainClass('is-selected');
    // The text box is still only faintly there, as an object that starts hidden.
    await expect(text(page, 'Kinetic energy')).toBeVisible();
    await expect(text(page, 'Kinetic energy')).toContainClass('starts-hidden');
  });
});

test.describe('tapping, while teaching', () => {
  test.beforeEach(async ({ page }) => {
    await revealLesson(page);
    await teach(page);
  });

  test('a second tap hides the text box again', async ({ page }) => {
    await button(page, 'Reveal').click();
    await expect(text(page, 'Kinetic energy')).toBeVisible();
    await button(page, 'Reveal').click();
    await expect(text(page, 'Kinetic energy')).toBeHidden();
  });

  test('the revealed text is shown plainly, not faintly', async ({ page }) => {
    await button(page, 'Reveal').click();
    await expect(text(page, 'Kinetic energy')).toHaveCSS('opacity', '1');
  });

  test('changes nothing in the lesson: nothing to undo, and it starts hidden again next time', async ({ page }) => {
    const before = await undoButton(page).getAttribute('title');
    await button(page, 'Reveal').click();
    await expect(text(page, 'Kinetic energy')).toBeVisible();
    expect(await undoButton(page).getAttribute('title')).toBe(before);

    await prep(page);
    await expect(layers(page).locator('.row').filter({ hasText: 'Kinetic energy' }).getByRole('button', { name: 'Starts hidden' })).toHaveAttribute('aria-pressed', 'true');

    await teach(page);
    await expect(text(page, 'Kinetic energy')).toBeHidden();
  });

  test('what has been revealed stays revealed through a page turn', async ({ page }) => {
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await page.keyboard.press('ArrowLeft');
    await button(page, 'Reveal').click();
    await expect(text(page, 'Kinetic energy')).toBeVisible();

    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.op-text')).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');

    await expect(text(page, 'Kinetic energy')).toBeVisible();
  });

  test('a press that is dragged away is not a tap', async ({ page }) => {
    const box = (await button(page, 'Reveal').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 80, box.y + 60, { steps: 5 });
    await page.mouse.up();

    await expect(text(page, 'Kinetic energy')).toBeHidden();
  });

  test('a tap on the empty page does nothing', async ({ page }) => {
    await sheet(page).click({ position: { x: 500, y: 400 } });
    await expect(text(page, 'Kinetic energy')).toBeHidden();
  });

  test('only the Select tool taps: the pen draws over a button instead', async ({ page }) => {
    await page.keyboard.press('b');
    await button(page, 'Reveal').click();

    await expect(text(page, 'Kinetic energy')).toBeHidden();
    await expect(page.locator('.op-class-ink path')).toHaveCount(1);
  });

  test('a tap goes through class ink drawn over the button', async ({ page }) => {
    const box = (await button(page, 'Reveal').boundingBox())!;
    await page.keyboard.press('b');
    await page.locator('.strip').getByRole('button', { name: 'Marker' }).click();
    await page.mouse.move(box.x + 10, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 10, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('.op-class-ink path')).toHaveCount(1);

    await page.keyboard.press('v');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    await expect(text(page, 'Kinetic energy')).toBeVisible();
  });
});

test.describe('other kinds of button', () => {
  test('a tap goes through permanent ink, and through a plain text box lying over the button', async ({ page }) => {
    await revealLesson(page);
    // Ink across the left of the button, and a label over its right.
    await page.keyboard.press('b');
    await page.getByRole('region', { name: 'Pen' }).getByRole('button', { name: 'Marker' }).click();
    await drag(page, [85, 125], [130, 125]);
    await addText(page, 150, 125, 'tap');
    await page.keyboard.press('Escape');
    await teach(page);
    const box = (await button(page, 'Reveal').boundingBox())!;
    const scale = box.width / 120;

    // On the ink.
    await page.mouse.click(box.x + 25 * scale, box.y + 25 * scale);
    await expect(text(page, 'Kinetic energy')).toBeVisible();

    // On the label.
    const label = (await wordsOf(text(page, 'tap')).boundingBox())!;
    await page.mouse.click(label.x + label.width / 2, label.y + label.height / 2);
    await expect(text(page, 'Kinetic energy')).toBeHidden();
  });

  test('a text box can be a button, and a button can hide what is showing', async ({ page }) => {
    await addButton(page, 'Diagram', [80, 100], [240, 200]);
    await addText(page, 90, 300, 'Hide the diagram');
    await whenTapped(page, 'Show or hide objects');
    await target(page, 'Diagram').check();
    await page.keyboard.press('Escape');
    await teach(page);
    await expect(button(page, 'Diagram')).toBeVisible();

    await wordsOf(text(page, 'Hide the diagram')).click();
    await expect(button(page, 'Diagram')).toBeHidden();
    await wordsOf(text(page, 'Hide the diagram')).click();
    await expect(button(page, 'Diagram')).toBeVisible();
  });

  test('one button can show some things and hide others in the same tap', async ({ page }) => {
    await addButton(page, 'Swap', [80, 100], [200, 150]);
    await addText(page, 90, 240, 'Question');
    await addText(page, 90, 320, 'Answer');
    await action(page).getByLabel('Hidden when the lesson starts').check();
    await selectRow(page, 'Swap');
    await whenTapped(page, 'Show or hide objects');
    await target(page, 'Question').check();
    await target(page, 'Answer').check();
    await page.keyboard.press('Escape');
    await teach(page);

    await button(page, 'Swap').click();
    await expect(text(page, 'Question')).toBeHidden();
    await expect(text(page, 'Answer')).toBeVisible();

    await button(page, 'Swap').click();
    await expect(text(page, 'Question')).toBeVisible();
    await expect(text(page, 'Answer')).toBeHidden();
  });

  test('a button that starts hidden cannot be tapped until something reveals it', async ({ page }) => {
    await addButton(page, 'First', [80, 100], [200, 150]);
    await addButton(page, 'Second', [80, 200], [200, 250]);
    await action(page).getByLabel('Hidden when the lesson starts').check();
    await addText(page, 90, 340, 'The end');
    await action(page).getByLabel('Hidden when the lesson starts').check();
    await selectRow(page, 'First');
    await whenTapped(page, 'Show or hide objects');
    await target(page, 'Second').check();
    await selectRow(page, 'Second');
    await whenTapped(page, 'Show or hide objects');
    await target(page, 'The end').check();
    await page.keyboard.press('Escape');
    await teach(page);

    await expect(button(page, 'Second')).toBeHidden();
    await expect(text(page, 'The end')).toBeHidden();

    await button(page, 'First').click();
    await expect(button(page, 'Second')).toBeVisible();
    await button(page, 'Second').click();
    await expect(text(page, 'The end')).toBeVisible();
  });
});

test.describe('shortcuts and tick boxes', () => {
  test('a tool key still works straight after ticking a box in the controls', async ({ page }) => {
    await addText(page, 90, 240, 'Kinetic energy');
    await action(page).getByLabel('Hidden when the lesson starts').check();

    await page.keyboard.press('u');
    await expect(viewport(page)).toHaveAttribute('data-tool', 'shape');
    await page.keyboard.press('v');
    await expect(viewport(page)).toHaveAttribute('data-tool', 'select');
  });
});

test.describe('actions and files', () => {
  test('a saved lesson keeps each object’s starting state and its action, whatever was tapped', async ({ page }) => {
    await revealLesson(page);
    await teach(page);
    await button(page, 'Reveal').click();
    await expect(text(page, 'Kinetic energy')).toBeVisible();

    await setDisk(page, { saveAs: 'Reveal.op' });
    await page.keyboard.press('Meta+s');
    await expect(page.locator('header .state')).toHaveCount(0);

    const [reveal, kinetic] = readLessonFile((await readDiskFile(page, 'Reveal.op'))!).lesson.pages[0]!.objects;
    expect(reveal).toMatchObject({ type: 'shape', label: 'Reveal', onTap: { toggle: [kinetic!.id] } });
    expect(reveal!.hidden).toBeUndefined();
    expect(kinetic).toMatchObject({ type: 'text', text: 'Kinetic energy', hidden: true });

    // Opened again, it works the same, starting from hidden.
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New Lesson' }).click();
    await setDisk(page, { open: 'Reveal.op' });
    await page.keyboard.press('Meta+o');
    await expect(button(page, 'Reveal')).toBeVisible();
    await expect(text(page, 'Kinetic energy')).toBeHidden();
    await button(page, 'Reveal').click();
    await expect(text(page, 'Kinetic energy')).toBeVisible();
  });
});
