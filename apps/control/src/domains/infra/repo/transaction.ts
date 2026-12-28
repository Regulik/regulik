import { randomUUIDv7 } from "node:crypto";
import { and, eq } from "drizzle-orm";
import * as v from "valibot";
import type {
  Application,
  PrimaryDomain,
} from "../../../../../../packages/contracts/application.ts";
import { initialRevision } from "../../../../../../packages/contracts/route-manifest.ts";
import type { Transaction } from "../../../shared/infra/persistence/database.ts";
import type { PrimaryBindingTransaction } from "../../../applications/service/repository.ts";
import {
  type DomainBinding,
  domainBinding,
  domainBindingId,
} from "../../domain/domain-binding.ts";
import { toPrimaryDomain } from "./rows.ts";
import { domainBindings } from "./tables.ts";

export class SqlitePrimaryBindingTransaction
  implements PrimaryBindingTransaction {
  readonly #tx: Transaction;

  constructor(tx: Transaction) {
    this.#tx = tx;
  }

  primaryDomain(applicationId: Application["id"]): PrimaryDomain | undefined {
    const row = this.#tx.select({
      hostname: domainBindings.hostname,
      state: domainBindings.state,
    })
      .from(domainBindings)
      .where(and(
        eq(domainBindings.applicationId, applicationId),
        eq(domainBindings.kind, "primary"),
      ))
      .get();

    return row && toPrimaryDomain(row);
  }

  bindPrimary(
    applicationId: Application["id"],
    domain: PrimaryDomain,
  ): DomainBinding {
    const binding = v.parse(domainBinding, {
      id: v.parse(domainBindingId, randomUUIDv7()),
      applicationId,
      hostname: domain.hostname,
      kind: "primary",
      state: domain.state,
      revision: initialRevision,
      createdAt: new Date(),
    });

    this.#tx.insert(domainBindings).values(binding).run();

    return binding;
  }
}
