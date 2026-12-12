import type { LibraryFile, LibraryFolder } from '../../src/storage/library';

/**
 * A folder that is only in memory, standing in for the library folder on
 * disk: as much of one as the library uses. A test can put files in it,
 * look at what is there, and make it fail as a real folder can.
 *
 * Asked for a file by name, it answers as Chrome's folder does: a folder
 * inside it is not a file, and is refused as a mismatch. And it can be told
 * to keep names as a Mac's disk does, with `asAMac`.
 */
export class MemoryFolder implements LibraryFolder {
  readonly name: string;
  /** What is in the folder, by file name. A folder inside it is `'folder'`. */
  readonly files = new Map<string, Uint8Array | 'folder'>();
  /** True once the folder has been deleted or moved away: everything asked of it then fails. */
  gone = false;
  /** The names of files that cannot be written. */
  readonly unwritable = new Set<string>();
  /** The names of files that cannot be read. */
  readonly unreadable = new Set<string>();
  /** Names the folder will not have for a file at all, as Chrome refuses some names in a folder on disk. */
  readonly refused = new Set<string>();
  /** The names of files that the folder lists and will not open at all. */
  readonly locked = new Set<string>();
  /**
   * True makes two names one file when a Mac's disk would: whatever their
   * capitals, and however their accented letters were typed. It also takes a
   * long s for an s, which stands for whatever else a disk folds together
   * that the app has not thought of.
   */
  asAMac = false;
  /** How many times a file's contents have been read. */
  reads = 0;
  #clock = 1;
  readonly #changed = new Map<string, number>();

  constructor(name = 'OpenPresent Library') {
    this.name = name;
  }

  /** Puts a file in the folder, as saving one from another app would. */
  put(name: string, bytes: Uint8Array): void {
    this.files.set(name, bytes);
    this.#changed.set(name, this.#clock++);
  }

  get names(): string[] {
    return [...this.files.keys()];
  }

  /** The name an entry is kept under, if there is one that this name finds. */
  #kept(name: string): string | undefined {
    if (this.files.has(name)) return name;
    if (!this.asAMac) return undefined;
    const folded = (each: string): string => each.normalize('NFD').toLowerCase().replaceAll('ſ', 's');
    return this.names.find((each) => folded(each) === folded(name));
  }

  #check(): void {
    if (this.gone) throw new DOMException('A requested file or directory could not be found.', 'NotFoundError');
  }

  async *values(): AsyncGenerator<{ kind: 'file' | 'directory'; name: string }> {
    this.#check();
    for (const [name, held] of [...this.files]) yield { kind: held === 'folder' ? 'directory' : 'file', name };
  }

  async getFileHandle(asked: string, options: { create?: boolean } = {}): Promise<LibraryFile> {
    this.#check();
    if (this.refused.has(asked)) throw new TypeError('Name is not allowed.');
    const kept = this.#kept(asked);
    if (kept === undefined) {
      if (!options.create) throw new DOMException('A requested file or directory could not be found.', 'NotFoundError');
      this.put(asked, new Uint8Array());
    }
    const name = kept ?? asked;
    if (this.files.get(name) === 'folder') throw new DOMException('The path supplied exists, but was not an entry of requested type.', 'TypeMismatchError');
    if (this.locked.has(name)) throw new DOMException('The request is not allowed.', 'NotAllowedError');
    return {
      getFile: async () => {
        this.#check();
        const bytes = this.files.get(name);
        if (!(bytes instanceof Uint8Array)) throw new DOMException('A requested file or directory could not be found.', 'NotFoundError');
        return {
          lastModified: this.#changed.get(name)!,
          size: bytes.byteLength,
          arrayBuffer: async () => {
            if (this.unreadable.has(name)) throw new DOMException('The file could not be read.', 'NotReadableError');
            this.reads += 1;
            return bytes.slice().buffer;
          },
        };
      },
      createWritable: async () => {
        this.#check();
        let written: Uint8Array | null = null;
        return {
          write: async (data) => {
            if (this.unwritable.has(name)) throw new DOMException('The disk is full.', 'QuotaExceededError');
            written = data.slice();
          },
          // As on disk: the new contents take the file's place only when the write is closed.
          close: async () => {
            if (written) this.put(name, written);
          },
          abort: async () => {},
        };
      },
    };
  }

  async removeEntry(asked: string): Promise<void> {
    this.#check();
    if (!this.files.delete(this.#kept(asked) ?? asked)) throw new DOMException('A requested file or directory could not be found.', 'NotFoundError');
  }
}
