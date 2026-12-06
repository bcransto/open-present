import { crc32, deflateSync } from 'node:zlib';

/**
 * Small picture files made here, so that no test leans on a file from
 * somewhere else: a PNG painted pixel by pixel, and an SVG written out.
 */

function chunk(name: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(name, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/**
 * The bytes of a PNG of the given size, with eight bits each of red, green,
 * blue and how solid, as `paint` gives them for each pixel.
 */
export function pngOf(width: number, height: number, paint: (x: number, y: number) => readonly [r: number, g: number, b: number, a: number]): Uint8Array {
  const rows = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 4);
    // Each row starts with how it is filtered: not at all.
    rows[row] = 0;
    for (let x = 0; x < width; x++) rows.set(paint(x, y), row + 1 + x * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Uint8Array(Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', new Uint8Array())]));
}

/** A PNG 40 pixels by 30: four flat quarters, red, green, blue and yellow, so that which way up it is can be seen. */
export function quartersPng(): Uint8Array {
  return pngOf(40, 30, (x, y) => {
    if (y < 15) return x < 20 ? [192, 57, 43, 255] : [30, 123, 52, 255];
    return x < 20 ? [11, 110, 143, 255] : [242, 194, 48, 255];
  });
}

/** A PNG of one flat colour, of any size. */
export function flatPng(width: number, height: number, colour: readonly [number, number, number, number] = [11, 110, 143, 255]): Uint8Array {
  return pngOf(width, height, () => colour);
}

/**
 * An SVG 120 by 80: a pale card with a dark ring and a bar across it. It
 * names its size, so it has a natural size like any other picture.
 */
export function ringSvg(): Uint8Array {
  const text =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80">' +
    '<rect width="120" height="80" fill="#fdf0c4"/>' +
    '<circle cx="60" cy="40" r="26" fill="none" stroke="#1c2530" stroke-width="6"/>' +
    '<rect x="14" y="36" width="92" height="8" fill="#c0392b"/>' +
    '</svg>\n';
  return new TextEncoder().encode(text);
}

/** A PNG 48 pixels square: a purple disc on nothing, so that what is behind it shows round it. */
export function discPng(): Uint8Array {
  return pngOf(48, 48, (x, y) => (Math.hypot(x - 23.5, y - 23.5) <= 22 ? [107, 63, 160, 255] : [0, 0, 0, 0]));
}
