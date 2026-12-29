import { and, eq, lt } from "drizzle-orm";
import * as v from "valibot";
import type {
  Application,
  ApplicationName,
  PrimaryDomain,
} from "../../../../../../packages/contracts/application.ts";
import { hostname } from "../../../../../../packages/contracts/route-manifest.ts";
import type {
  Database,
  Transaction,
} from "../../../shared/infra/persistence/database.ts";
import { type TokenHash, tokenHash } from "../../domain/credential.ts";
import type {
  ApplicationRepository,
  ApplicationTransaction,
  PrimaryBindings,
  PrimaryBindingTransaction,
} from "../../service/repository.ts";
import { toApplication } from "./rows.ts";
import { applications, credentials } from "./tables.ts";
import { SqliteApplicationTransaction } from "./transaction.ts";

export type PrimaryBindingTransactionFactory = (
  tx: Transaction,
) => PrimaryBindingTransaction;

export class SqliteApplicationRepository implements ApplicationRepository {
  readonly #db: Database;
  readonly #bindings: PrimaryBindings;
  readonly #bindingTransaction: PrimaryBindingTransactionFactory;

  constructor(
    db: Database,
    bindings: PrimaryBindings,
    bindingTransaction: PrimaryBindingTransactionFactory,
  ) {
    this.#db = db;
    this.#bindings = bindings;
    this.#bindingTransaction = bindingTransaction;
  }

  get(name: ApplicationName): Application | undefined {
    const row = this.#db.select()
      .from(applications)
      .where(eq(applications.name, name))
      .get();

    return row && toApplication(row, this.#primaryDomain(row.id));
  }

  list(): Application[] {
    const rows = this.#db.select()
      .from(applications)
      .orderBy(applications.name)
      .all();
    const domains = this.#bindings.primaryDomains(
      rows.map((row) => row.id),
    );

    return rows.map((row) => {
      const domain = domains.get(row.id);
      if (!domain) throw missingPrimaryBinding();

      return toApplication(row, domain);
    });
  }

  hasHostname(name: string): boolean {
    // Stored hostnames are all valid, so an invalid name cannot match one.
    const parsed = v.safeParse(hostname, name);
    if (!parsed.success) return false;

    return this.#bindings.applicationIdFor(parsed.output) !== undefined;
  }

  findCredential(
    hash: TokenHash,
  ): { application: Application; tokenHash: TokenHash } | undefined {
    const row = this.#db.select({
      application: applications,
      tokenHash: credentials.tokenHash,
    })
      .from(credentials)
      .innerJoin(applications, eq(applications.id, credentials.applicationId))
      .where(eq(credentials.tokenHash, hash))
      .get();

    return row && {
      application: toApplication(
        row.application,
        this.#primaryDomain(row.application.id),
      ),
      tokenHash: v.parse(tokenHash, row.tokenHash),
    };
  }

  // A late confirmation of an older revision must not win.
  activate(
    applicationId: Application["id"],
    releaseId: NonNullable<Application["activeReleaseId"]>,
    revision: Application["revision"],
  ): void {
    this.#db.update(applications)
      .set({ activeReleaseId: releaseId, revision })
      .where(and(
        eq(applications.id, applicationId),
        lt(applications.revision, revision),
      ))
      .run();
  }

  transaction<T>(
    name: ApplicationName,
    apply: (tx: ApplicationTransaction) => T,
  ): T {
    return this.#db.transaction(
      (tx) =>
        apply(
          new SqliteApplicationTransaction(
            tx,
            name,
            this.#bindingTransaction(tx),
          ),
        ),
      { behavior: "immediate" },
    );
  }

  #primaryDomain(applicationId: Application["id"]): PrimaryDomain {
    const domain = this.#bindings.primaryDomain(applicationId);
    if (!domain) throw missingPrimaryBinding();

    return domain;
  }
}

function missingPrimaryBinding(): Error {
  return new Error("Application has no primary domain binding");
}
