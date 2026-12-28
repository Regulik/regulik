import { readFileSync, type Stats, statSync } from "node:fs";
import { join } from "node:path";

export class CredentialDirectory {
  readonly #path: string;

  constructor(path: string) {
    this.#path = path;
  }

  read(name: string): string {
    const path = join(this.#path, name);
    return this.#readFile(path, name, statSync(path));
  }

  readOptional(name: string): string | undefined {
    const path = join(this.#path, name);

    let info: Stats;
    try {
      info = statSync(path);
    } catch (error) {
      if (
        error instanceof Error && "code" in error && error.code === "ENOENT"
      ) {
        return undefined;
      }
      throw error;
    }

    return this.#readFile(path, name, info);
  }

  #readFile(path: string, name: string, info: Stats): string {
    if (!info.isFile() || (info.mode & 0o077) !== 0) {
      throw new Error("Unsafe credential file " + name);
    }

    return readFileSync(path, "utf8").replace(/\r?\n$/, "");
  }
}
