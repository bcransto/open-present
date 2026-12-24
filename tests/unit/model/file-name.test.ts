import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LESSON_EXTENSION, fileNameFor, isLessonFileName, withoutLessonExtension } from '../../../src/model';

describe('a lesson file, by its name', () => {
  it('ends in .op, in capitals or not, and is not told by anything else in its name', () => {
    expect(LESSON_EXTENSION).toBe('.op');
    for (const name of ['Energy.op', 'Energy.OP', 'Chapter 1.2.op', '.op']) expect(isLessonFileName(name), name).toBe(true);
    for (const name of ['Energy', 'Energy.txt', 'Energy.op.txt', 'op', 'Energy.opx', '']) expect(isLessonFileName(name), name).toBe(false);
  });

  it('loses that ending, in capitals or not, when it is asked for without it, and any other name is left as it is', () => {
    expect(withoutLessonExtension('Energy.op')).toBe('Energy');
    expect(withoutLessonExtension('Energy.OP')).toBe('Energy');
    expect(withoutLessonExtension('Chapter 1.2.op')).toBe('Chapter 1.2');
    expect(withoutLessonExtension('Energy.op.op')).toBe('Energy.op');
    expect(withoutLessonExtension('.op')).toBe('');
    for (const name of ['Energy', 'Energy.txt', 'Energy.op.txt', 'op', 'Energy.opx', '']) expect(withoutLessonExtension(name), name).toBe(name);
  });
});

describe('a name made fit for a file', () => {
  it('has a dash for each character that cannot be seen or that turns the text around, so that no name can pass for another', () => {
    const unseen = {
      'zero-width space': '\u200b',
      'word joiner': '\u2060',
      'invisible times': '\u2062',
      'soft hyphen': '\u00ad',
      'Mongolian vowel separator': '\u180e',
      'byte order mark': '\ufeff',
      'left-to-right mark': '\u200e',
      'right-to-left mark': '\u200f',
      'Arabic letter mark': '\u061c',
      'left-to-right embedding': '\u202a',
      'right-to-left embedding': '\u202b',
      'pop directional formatting': '\u202c',
      'left-to-right override': '\u202d',
      'right-to-left override': '\u202e',
      'left-to-right isolate': '\u2066',
      'right-to-left isolate': '\u2067',
      'first strong isolate': '\u2068',
      'pop directional isolate': '\u2069',
      'line separator': '\u2028',
      'paragraph separator': '\u2029',
      'a control character': '\u0007',
      'inhibit symmetric swapping': '\u206a',
      'nominal digit shapes': '\u206f',
      'interlinear annotation anchor': '\ufff9',
      'interlinear annotation terminator': '\ufffb',
      'Hangul filler': '\u3164',
      'Hangul choseong filler': '\u115f',
      'Hangul jungseong filler': '\u1160',
      'halfwidth Hangul filler': '\uffa0',
      'a tag, outside a flag': '\u{e0041}',
      'the cancel tag, outside a flag': '\u{e007f}',
      'the language tag': '\u{e0001}',
    };
    for (const [what, character] of Object.entries(unseen)) expect(fileNameFor(`Energy${character}Transfer`), what).toBe('Energy-Transfer.op');
  });

  it('keeps letters, accents, other scripts and pictures as they are', () => {
    for (const title of ['Énergie cinétique', 'Ενέργεια', 'エネルギー', 'Energy 😀 Transfer', 'Chapter 1.2']) expect(fileNameFor(title)).toBe(`${title}.op`);
  });

  // The joiners and the tag characters cannot be seen either, but are how these are written: without
  // them a picture comes apart into the pictures it is made of, and a word into letters that are not it.
  it('keeps whole a picture made of others, a flag, and a word written with a joiner', () => {
    const whole = {
      'a teacher': '\u{1f469}\u200d\u{1f3eb} Lesson plan',
      'a family': '\u{1f468}\u200d\u{1f469}\u200d\u{1f467} Families',
      'the rainbow flag': '\u{1f3f3}\ufe0f\u200d\u{1f308} Pride',
      'the flag of Scotland': '\u{1f3f4}\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f} Scotland',
      'the flag of Wales': '\u{1f3f4}\u{e0067}\u{e0062}\u{e0077}\u{e006c}\u{e0073}\u{e007f} Wales',
      'the flag of England': '\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f} England',
      'Persian, with a non-joiner': 'می\u200cخواهم',
      'Devanagari, with a joiner': 'क\u094d\u200dष',
    };
    for (const [what, title] of Object.entries(whole)) expect(fileNameFor(title), what).toBe(`${title}.op`);
  });

  // Tags write text nobody sees, which a name could carry to whoever reads it, a model among them.
  it('keeps tags only where they make a flag', () => {
    const scotland = '\u{1f3f4}\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}';
    const hidden = '\u{e0069}\u{e0067}\u{e006e}\u{e006f}\u{e0072}\u{e0065}';
    expect(fileNameFor(`Energy${hidden}`)).toBe('Energy------.op');
    expect(fileNameFor(`${scotland} Energy${hidden}`)).toBe(`${scotland} Energy------.op`);
    // A flag left open, with no cancel tag to end it, is no flag.
    expect(fileNameFor('\u{1f3f4}\u{e0067}\u{e0062} Energy')).toBe('\u{1f3f4}-- Energy.op');
  });
});

describe('the source of the rule', () => {
  // A rule about characters nobody can see is not to be written in them: it could not be read or
  // reviewed, an editor could drop them, and those that turn text around would reorder the line itself.
  // So each is written as an escape, and these files hold nothing but printable ASCII and line ends.
  const printable = (code: number): boolean => code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 126);
  const files = ['src/model/file-name.ts', ...readdirSync('mcp').filter((name) => name.endsWith('.ts')).map((name) => `mcp/${name}`)];

  it.each(files)('%s is written in printable ASCII alone', (file) => {
    const text = readFileSync(file, 'utf8');
    const lines = text.split(String.fromCharCode(10));
    const found = lines.flatMap((line, index) => ([...line].some((character) => !printable(character.codePointAt(0)!)) ? [index + 1] : []));
    expect(found, `lines with a character outside printable ASCII in ${file}`).toEqual([]);
  });
});
