import { randomUUIDv7 } from "node:crypto";
import { and, eq } from "drizzle-orm";
import * as v from "valibot";
import {
  type Application,
  type ApplicationName,
  type OperationKey,
  type PrimaryDomain,
  tokenGeneration,
} from "../../../../../../packages/contracts/application.ts";
import { routeManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import type { Transaction } from "../../../shared/infra/persistence/database.ts";
import type { TokenHash } from "../../domain/credential.ts";
import type { CurrentApplication, TokenOperation } from "../../domain/token.ts";
import type {
  ApplicationTransaction,
  PrimaryBindingTransaction,
} from "../../service/repository.ts";
import { toApplication, toTokenOperation } from "./rows.ts";
import { applications, credentials, tokenOperations } from "./tables.ts";

export class SqliteApplicationTransaction implements ApplicationTransaction {
  readonly current: CurrentApplication | undefined;
  readonly #tx: Transaction;
  readonly #name: ApplicationName;
  readonly #bindings: PrimaryBindingTransaction;

  constructor(
    tx: Transaction,
    name: ApplicationName,
    bindings: PrimaryBindingTransaction,
  ) {
    this.#tx = tx;
    this.#name = name;
    this.#bindings = bindings;
    this.current = this.#loadCurrent();
  }

  tokenOperation(key: OperationKey): TokenOperation | undefined {
    const row = this.#tx.select()
      .from(tokenOperations)
      .where(eq(tokenOperations.operationKey, key))
      .get();

    return row && toTokenOperation(row);
  }

  recordTokenOperation(
    operationKey: OperationKey,
    receipt: TokenOperation,
  ): void {
    this.#tx.insert(tokenOperations)
      .values({ operationKey, ...receipt })
      .run();
  }

  register(domain: PrimaryDomain): Application {
    const row = this.#tx.insert(applications)
      .values({
        id: v.parse(routeManifest.entries.applicationId, randomUUIDv7()),
        name: this.#name,
        createdAt: new Date(),
      })
      .returning()
      .get();

    this.#bindings.bindPrimary(row.id, domain);

    return toApplication(row, domain);
  }

  saveToken(application: Application, tokenHash: TokenHash): Application {
    const updated = this.#incrementTokenGeneration(application);

    this.#upsertCredential(application.id, tokenHash);

    return updated;
  }

  #loadCurrent(): CurrentApplication | undefined {
    const row = this.#tx.select({
      application: applications,
      credentialId: credentials.applicationId,
    })
      .from(applications)
      .leftJoin(credentials, eq(credentials.applicationId, applications.id))
      .where(eq(applications.name, this.#name))
      .get();

    if (!row) return undefined;

    const domain = this.#bindings.primaryDomain(row.application.id);
    if (!domain) {
      throw new Error("Application has no primary domain binding");
    }

    return {
      application: toApplication(row.application, domain),
      hasToken: row.credentialId !== null,
    };
  }

  #incrementTokenGeneration(application: Application): Application {
    const { id, tokenGeneration: current } = application;
    const next = v.parse(tokenGeneration, current + 1);

    const updated = this.#tx.update(applications)
      .set({ tokenGeneration: next })
      .where(and(
        eq(applications.id, id),
        eq(applications.tokenGeneration, current),
      ))
      .returning()
      .get();

    // The IMMEDIATE transaction owns the write lock since the domain check.
    if (!updated) {
      throw new Error("Application changed inside write transaction");
    }

    return toApplication(updated, application.domain);
  }

  #upsertCredential(
    applicationId: Application["id"],
    tokenHash: TokenHash,
  ): void {
    const values = { tokenHash, createdAt: new Date() };

    this.#tx.insert(credentials)
      .values({ applicationId, ...values })
      .onConflictDoUpdate({
        target: credentials.applicationId,
        set: values,
      })
      .run();
  }
}
