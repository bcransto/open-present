import { describe, expect, it } from 'vitest';
import { pictureMediaType, pictureTypeOf } from '../../../src/format';
import { quartersPng, ringSvg } from '../../helpers/picture-files';

const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);
const text = (words: string): Uint8Array => new TextEncoder().encode(words);
const ascii = (words: string): number[] => [...words].map((letter) => letter.charCodeAt(0));

describe('the type of a picture file, judged by what is in it', () => {
  it('is PNG, JPEG, GIF or WebP by the bytes such a file starts with', () => {
    expect(pictureTypeOf(quartersPng())).toBe('png');
    expect(pictureTypeOf(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16, ...ascii('JFIF')))).toBe('jpg');
    expect(pictureTypeOf(bytes(0xff, 0xd8, 0xff, 0xe1, 0, 16, ...ascii('Exif')))).toBe('jpg');
    expect(pictureTypeOf(bytes(...ascii('GIF89a'), 1, 0, 1, 0))).toBe('gif');
    expect(pictureTypeOf(bytes(...ascii('GIF87a'), 1, 0, 1, 0))).toBe('gif');
    expect(pictureTypeOf(bytes(...ascii('RIFF'), 36, 0, 0, 0, ...ascii('WEBPVP8 ')))).toBe('webp');
  });

  it('is SVG when the first thing in it is an svg element, after whatever may come before one', () => {
    expect(pictureTypeOf(ringSvg())).toBe('svg');
    expect(pictureTypeOf(text('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('svg');
    expect(pictureTypeOf(text('﻿  \n<svg>\n</svg>'))).toBe('svg');
    expect(pictureTypeOf(text('<?xml version="1.0"?>\n<!-- Made by hand -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg width="4" height="4"></svg>'))).toBe('svg');
    expect(pictureTypeOf(text('<SVG></SVG>'))).toBe('svg');
  });

  it('is none of them for anything else, whatever the file is called', () => {
    const others: Array<[what: string, file: Uint8Array]> = [
      ['an empty file', bytes()],
      ['words', text('These are my notes.')],
      ['a PDF', text('%PDF-1.7\n')],
      ['a web page with a drawing in it', text('<!DOCTYPE html><html><body><svg></svg></body></html>')],
      ['some other XML', text('<?xml version="1.0"?><note><svg/></note>')],
      ['a word that only starts like svg', text('<svgs></svgs>')],
      ['a zip, as a lesson is', bytes(0x50, 0x4b, 3, 4, 20, 0)],
      ['a BMP', bytes(0x42, 0x4d, 70, 0, 0, 0)],
      ['a TIFF', bytes(0x49, 0x49, 42, 0, 8, 0)],
      ['a sound in a RIFF wrapper', bytes(...ascii('RIFF'), 36, 0, 0, 0, ...ascii('WAVEfmt '))],
      ['the start of a PNG and no more', bytes(137, 80, 78, 71)],
      ['a file that only starts like a GIF', bytes(...ascii('GIF90a'), 1, 0)],
    ];
    for (const [what, file] of others) expect(pictureTypeOf(file), what).toBeNull();
  });
});

describe('what a browser calls the type of a picture’s file', () => {
  it('goes by the extension the file was given when it was taken in', () => {
    expect(['png', 'jpg', 'webp', 'gif', 'svg'].map((extension) => pictureMediaType(`assets/0a1b2c.${extension}`))).toEqual([
      'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml',
    ]);
  });

  it('is nothing for a file that is not a type a picture can be', () => {
    for (const path of ['assets/0a1b2c.pdf', 'assets/0a1b2c.tiff', 'assets/0a1b2c', 'assets/0a1b2c.constructor']) {
      expect(pictureMediaType(path), path).toBeNull();
    }
  });
});
