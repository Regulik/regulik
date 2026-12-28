import { and, eq, sql } from "drizzle-orm";
import type { InstallationRevision } from "../../../../../../packages/contracts/installation.ts";
import type { Transaction } from "../../../shared/infra/persistence/database.ts";
import type {
  InitialDomains,
  Installation,
} from "../../domain/installation.ts";
import type { InstallationTransaction } from "../../service/repository.ts";
import { toInstallation } from "./rows.ts";
import { installation } from "./tables.ts";

const selection = {
  controlOrigin: installation.controlOrigin,
  applicationsDomain: installation.applicationsDomain,
  revision: installation.revision,
};

export function readInstallation(
  db: Pick<Transaction, "select">,
): Installation | undefined {
  const row = db.select(selection)
    .from(installation)
    .where(eq(installation.id, 1))
    .get();

  return row && toInstallation(row);
}

export class SqliteInstallationTransaction implements InstallationTransaction {
  readonly current: Installation | undefined;
  readonly #tx: Transaction;

  constructor(tx: Transaction) {
    this.#tx = tx;
    this.current = readInstallation(tx);
  }

  insert(values: InitialDomains): Installation {
    this.#tx.insert(installation).values({ id: 1, ...values }).run();

    const row = readInstallation(this.#tx);
    if (!row) throw new Error("Installation insert did not persist settings");

    return row;
  }

  update(
    values: InitialDomains,
    expectedRevision: InstallationRevision,
  ): Installation | undefined {
    const row = this.#tx.update(installation)
      .set({
        controlOrigin: values.controlOrigin,
        applicationsDomain: values.applicationsDomain,
        revision: sql`${installation.revision} + 1`,
      })
      .where(and(
        eq(installation.id, 1),
        eq(installation.revision, expectedRevision),
      ))
      .returning(selection)
      .get();

    return row && toInstallation(row);
  }
}
