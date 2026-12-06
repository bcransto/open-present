import { pictureMediaType } from '../format';
import type { AssetMap } from '../format';

/**
 * The picture files of the lesson being shown, each as an address an `img`
 * can be pointed at. An address is made the first time a file is asked for,
 * and they are all let go when another lesson is shown.
 *
 * A picture is only ever drawn through an `img`. That is what keeps an SVG
 * harmless: in an `img` nothing inside it runs, and it can fetch nothing.
 */
export class PictureSources {
  #assets: AssetMap | null = null;
  readonly #addresses = new Map<string, string>();

  /** Says which lesson's files are being shown. Those of any other are let go. */
  use(assets: AssetMap): void {
    if (assets === this.#assets) return;
    this.clear();
    this.#assets = assets;
  }

  /**
   * An address for the file at a path in the lesson, or `null` if there is
   * nothing to draw: the file is missing, or is not a type of picture this
   * build draws.
   */
  addressOf(path: string): string | null {
    const known = this.#addresses.get(path);
    if (known !== undefined) return known;
    const bytes = this.#assets?.get(path);
    const type = pictureMediaType(path);
    if (!bytes || type === null) return null;
    const address = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
    this.#addresses.set(path, address);
    return address;
  }

  /** Lets go of every address. */
  clear(): void {
    for (const address of this.#addresses.values()) URL.revokeObjectURL(address);
    this.#addresses.clear();
    this.#assets = null;
  }
}
