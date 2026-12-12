import type { LibraryFile, LibraryFolder } from '../../src/storage/library';

/**
 * A folder that is only in memory, standing in for the library folder on
 * disk: as much of one as the library uses. A test can put files in it,
 * look at what is there, and make it fail as a real folder can.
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

  #check(): void {
    if (this.gone) throw new DOMException('A requested file or directory could not be found.', 'NotFoundError');
  }

  async *values(): AsyncGenerator<{ kind: 'file' | 'directory'; name: string }> {
    this.#check();
    for (const [name, held] of [...this.files]) yield { kind: held === 'folder' ? 'directory' : 'file', name };
  }

  async getFileHandle(name: string, options: { create?: boolean } = {}): Promise<LibraryFile> {
    this.#check();
    if (!this.files.has(name)) {
      if (!options.create) throw new DOMException('A requested file or directory could not be found.', 'NotFoundError');
      this.put(name, new Uint8Array());
    }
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

  async removeEntry(name: string): Promise<void> {
    this.#check();
    if (!this.files.delete(name)) throw new DOMException('A requested file or directory could not be found.', 'NotFoundError');
  }
}
