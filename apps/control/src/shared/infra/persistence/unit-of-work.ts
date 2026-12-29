import type { UnitOfWork } from "../../service/unit-of-work.ts";
import type { Database } from "./database.ts";

// Repositories of the same database take part without receiving the
// transaction, because better-sqlite3 has a single connection.
export class SqliteUnitOfWork implements UnitOfWork {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  execute<T>(block: () => T extends PromiseLike<unknown> ? never : T): T {
    // Immediate takes the write lock before the block reads anything.
    return this.#db.transaction(() => block(), { behavior: "immediate" });
  }
}
