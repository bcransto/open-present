import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FORMAT_VERSION, readLessonFile, writeLessonFile } from '../../../src/format';
import { minimalPdf } from '../../helpers/minimal-pdf';
import { sampleLessonFile } from '../../helpers/sample';

/**
 * One saved `.op` file per format version, kept forever, so every version this
 * app has ever written is proven to still open. Next to each is the lesson it
 * must open as, in the current format.
 *
 * A fixture is written once and never rewritten. After bumping FORMAT_VERSION,
 * add the new version's file with:
 *
 *   UPDATE_FIXTURES=1 npm test
 *
 * and update the expected JSON of the older fixtures by hand, to what the new
 * migration should turn them into.
 */
const fixturePath = (version: number, extension: string): string =>
  fileURLToPath(new URL(`../../fixtures/v${version}/energy-transfer.${extension}`, import.meta.url));

const versions = Array.from({ length: FORMAT_VERSION }, (_, i) => i + 1);

describe('fixture lessons', () => {
  it.runIf(process.env.UPDATE_FIXTURES === '1')('writes the fixture for the current version if it is missing', async () => {
    const op = fixturePath(FORMAT_VERSION, 'op');
    if (existsSync(op)) return;
    const file = await sampleLessonFile();
    mkdirSync(dirname(op), { recursive: true });
    writeFileSync(op, writeLessonFile(file));
    writeFileSync(fixturePath(FORMAT_VERSION, 'expected.json'), `${JSON.stringify(file.lesson, null, 2)}\n`);
  });

  it.each(versions)('a version %i lesson still opens', (version) => {
    const opened = readLessonFile(new Uint8Array(readFileSync(fixturePath(version, 'op'))));
    const expected = JSON.parse(readFileSync(fixturePath(version, 'expected.json'), 'utf8'));

    expect(opened.lesson).toEqual({ ...expected, formatVersion: FORMAT_VERSION });
    expect(opened.readOnly).toBe(false);
    expect(opened.warnings).toEqual([]);
    expect(opened.migratedFrom).toBe(version === FORMAT_VERSION ? null : version);

    const background = opened.lesson.pages[0]!.background!;
    expect(opened.assets.get(background.asset)).toEqual(minimalPdf());
  });
});
