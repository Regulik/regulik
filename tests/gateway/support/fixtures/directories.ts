import { mkdir, mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";

export interface Directories {
  routes: string;
  artifacts: string;
}

export const withDirectories = test.extend<{ directories: Directories }>({
  directories: async ({ task: _task }, use) => {
    await using root = await mkdtempDisposable(join(tmpdir(), "regulik-"));
    const routes = join(root.path, "routes");
    const artifacts = join(root.path, "artifacts");

    await mkdir(routes);
    await mkdir(join(artifacts, "sha256"), { recursive: true });

    await use({ routes, artifacts });
  },
});
