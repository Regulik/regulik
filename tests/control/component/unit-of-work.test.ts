import { expect, test } from "vitest";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";
import { SqliteUnitOfWork } from "../../../apps/control/src/shared/infra/persistence/unit-of-work.ts";

function setup() {
  const db = openDatabase(":memory:");

  return {
    unitOfWork: new SqliteUnitOfWork(db),
    insert: () =>
      db.$client.exec(
        "INSERT INTO applications (id, name) VALUES ('app_demo', 'demo')",
      ),
    stored: () => db.$client.prepare("SELECT id FROM applications").all(),
    [Symbol.dispose]() {
      db.$client.close();
    },
  };
}

test("a thrown error rolls back the writes made in the block", () => {
  // Arrange
  using store = setup();

  // Act
  const run = () =>
    store.unitOfWork.execute(() => {
      store.insert();
      throw new Error("interrupted");
    });

  // Assert
  expect(run).toThrow("interrupted");
  expect(store.stored()).toEqual([]);
});

test("an async block does not type check and commits nothing", () => {
  // Arrange
  using store = setup();

  // Act
  const run = () =>
    // @ts-expect-error The block must be synchronous.
    store.unitOfWork.execute(() => {
      store.insert();
      return Promise.resolve();
    });

  // Assert
  expect(run).toThrow("Transaction function cannot return a promise");
  expect(store.stored()).toEqual([]);
});
