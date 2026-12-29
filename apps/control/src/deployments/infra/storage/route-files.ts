import { randomUUIDv7 } from "node:crypto";
import {
  chmodSync,
  closeSync,
  fchmodSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  routeFileSuffix,
  type RouteManifest,
} from "../../../../../../packages/contracts/route-manifest.ts";
import type { RouteStorage } from "../../service/ports.ts";

// The Gateway may run as another user. Manifests hold no secrets.
const directoryMode = 0o755;
const fileMode = 0o644;

// Synchronous, because the caller holds the database write lock meanwhile.
export class FileRouteStorage implements RouteStorage {
  readonly #root: string;

  constructor(root: string) {
    this.#root = root;
  }

  write(manifest: RouteManifest): void {
    this.#prepare();

    const target = join(this.#root, manifest.hostname + routeFileSuffix);
    const temporary = join(this.#root, "." + randomUUIDv7() + ".tmp");

    try {
      writeDurably(temporary, JSON.stringify(manifest));

      // Readers see either the previous manifest or the new one.
      renameSync(temporary, target);
    } finally {
      rmSync(temporary, { force: true });
    }

    sync(this.#root);
  }

  // Sets the mode explicitly because the process umask hides new entries.
  #prepare(): void {
    const created = mkdirSync(this.#root, { recursive: true });
    if (created === undefined) return;

    chmodSync(this.#root, directoryMode);
    sync(dirname(this.#root));
  }
}

function writeDurably(path: string, contents: string): void {
  const file = openSync(path, "wx");

  try {
    writeFileSync(file, contents);
    fchmodSync(file, fileMode);
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
}

function sync(directory: string): void {
  const handle = openSync(directory, "r");

  try {
    fsyncSync(handle);
  } finally {
    closeSync(handle);
  }
}
