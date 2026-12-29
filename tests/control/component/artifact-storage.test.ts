import {
  chmod,
  mkdtempDisposable,
  readdir,
  readFile,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test as base } from "vitest";
import { createArtifactService } from "../../../apps/control/src/composition.ts";
import { createArtifact } from "../../../apps/control/src/artifacts/service/artifact.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";

const bundle = createArtifact(new TextEncoder().encode("export default {}"));

const test = base.extend<{
  storage: {
    artifacts: ReturnType<typeof createArtifactService>;
    directory: string;
    file: string;
  };
}>({
  storage: async ({ task: _task }, use) => {
    await using root = await mkdtempDisposable(join(tmpdir(), "artifacts-"));
    const db = openDatabase(":memory:");
    using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
    const directory = join(root.path, "artifacts");
    await use({
      artifacts: createArtifactService(db, directory),
      directory,
      file: join(directory, "sha256", bundle.hash + ".js"),
    });
  },
});

test("save publishes the exact bytes as a read-only file", async ({ storage }) => {
  // Arrange
  const { artifacts, file } = storage;

  // Act
  const stored = await artifacts.save(bundle);

  // Assert
  expect(new Uint8Array(await readFile(file))).toEqual(bundle.bytes);
  expect((await stat(file)).mode & 0o777).toBe(0o444);
  expect(stored).toMatchObject({
    hash: bundle.hash,
    size: 17,
    storageKey: "sha256/" + bundle.hash + ".js",
  });
});

test("saving the same content again keeps the file and its record", async ({ storage }) => {
  // Arrange
  const first = await storage.artifacts.save(bundle);
  const before = await stat(storage.file);

  // Act
  const second = await storage.artifacts.save(bundle);

  // Assert
  expect((await stat(storage.file)).ino).toBe(before.ino);
  expect(second).toEqual(first);
});

test("concurrent saves of the same content leave one complete file", async ({ storage }) => {
  // Arrange
  const { artifacts, directory, file } = storage;

  // Act
  await Promise.all([artifacts.save(bundle), artifacts.save(bundle)]);

  // Assert
  expect(await readdir(join(directory, "sha256"))).toEqual([
    bundle.hash + ".js",
  ]);
  expect(new Uint8Array(await readFile(file))).toEqual(bundle.bytes);
});

test("save reports a corrupted file and does not replace it", async ({ storage }) => {
  // Arrange
  await storage.artifacts.save(bundle);
  await chmod(storage.file, 0o644);
  await writeFile(storage.file, "export default []");

  // Act
  const result = storage.artifacts.save(bundle);

  // Assert
  await expect(result).rejects.toThrow("Stored artifact is corrupted");
  expect(await readFile(storage.file, "utf8")).toBe("export default []");
});
