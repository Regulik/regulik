import { randomUUIDv7 } from "node:crypto";
import {
  chmod,
  link,
  lstat,
  mkdir,
  open,
  readFile,
  rm,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { storageKey } from "../../domain/artifact.ts";
import { type Artifact, createArtifact } from "../../service/artifact.ts";
import type { ArtifactFiles } from "../../service/ports.ts";

// The Gateway may run as another user. Bundles hold no secrets.
const directoryMode = 0o755;
const fileMode = 0o444;

export class FileArtifactStorage implements ArtifactFiles {
  readonly #root: string;

  constructor(root: string) {
    this.#root = root;
  }

  async write(artifact: Artifact): Promise<void> {
    const target = join(this.#root, storageKey(artifact.hash));
    const directory = dirname(target);
    await this.#prepare(directory);

    const temporary = join(directory, "." + randomUUIDv7() + ".tmp");

    try {
      await writeDurably(temporary, artifact.bytes);

      // Unlike rename, link fails instead of replacing an existing file.
      await link(temporary, target).catch(async (error: unknown) => {
        if (!isExisting(error)) throw error;
        await verify(target, artifact);
      });
    } finally {
      await rm(temporary, { force: true });
    }

    // Also for an existing file: its writer may have stopped before this.
    await sync(directory);
  }

  // Sets modes explicitly because the process umask hides new entries.
  async #prepare(directory: string): Promise<void> {
    const createdRoot = await mkdir(this.#root, { recursive: true });
    if (createdRoot !== undefined) await chmod(this.#root, directoryMode);

    await mkdir(directory, { recursive: true });
    await chmod(directory, directoryMode);

    await sync(this.#root);
    await sync(dirname(this.#root));
  }
}

async function writeDurably(path: string, bytes: Uint8Array): Promise<void> {
  await using file = await open(path, "wx");

  await file.writeFile(bytes);
  await file.chmod(fileMode);
  await file.sync();
}

async function sync(directory: string): Promise<void> {
  await using handle = await open(directory, "r");

  await handle.sync();
}

async function verify(path: string, expected: Artifact): Promise<void> {
  const info = await lstat(path);
  const intact = info.isFile() && info.size === expected.bytes.byteLength &&
    createArtifact(new Uint8Array(await readFile(path))).hash === expected.hash;

  // Never repaired in place: an operator has to inspect the storage.
  if (!intact) throw new Error("Stored artifact is corrupted: " + path);
}

function isExisting(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "EEXIST";
}
