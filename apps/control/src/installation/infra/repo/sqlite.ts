import type { Database } from "../../../shared/infra/persistence/database.ts";
import type { Installation } from "../../domain/installation.ts";
import type {
  InstallationRepository,
  InstallationTransaction,
} from "../../service/repository.ts";
import {
  readInstallation,
  SqliteInstallationTransaction,
} from "./transaction.ts";

export class SqliteInstallationRepository implements InstallationRepository {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  current(): Installation | undefined {
    return readInstallation(this.#db);
  }

  transaction<T>(apply: (tx: InstallationTransaction) => T): T {
    return this.#db.transaction(
      (tx) => apply(new SqliteInstallationTransaction(tx)),
      { behavior: "immediate" },
    );
  }
}
