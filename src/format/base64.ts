/**
 * Bytes as text, for where a file has to travel inside text: a picture's file
 * on the clipboard, inside a clip.
 */

/** True if the text is base64: what `toBase64` writes, and nothing else. */
export function isBase64(text: string): boolean {
  return text.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(text);
}

export function toBase64(bytes: Uint8Array): string {
  let letters = '';
  // A few thousand at a time: a whole file at once is more than a function can be handed.
  for (let start = 0; start < bytes.length; start += 0x8000) letters += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(letters);
}

/** The bytes that base64 text stands for. The text must be base64: see `isBase64`. */
export function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
}
