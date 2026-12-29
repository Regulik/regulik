import { randomUUIDv7 } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import * as v from "valibot";
import { routeManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import type { Database } from "../../../shared/infra/persistence/database.ts";
import type {
  Release,
  ReleaseId,
  ReleaseIdentity,
  ValidationState,
} from "../../domain/release.ts";
import type { ReleaseRepository } from "../../service/ports.ts";
import { toRelease } from "./rows.ts";
import { releases } from "./tables.ts";

export class SqliteReleaseRepository implements ReleaseRepository {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  findOrCreate(identity: ReleaseIdentity): Release {
    this.#db.insert(releases)
      .values({
        ...identity,
        id: v.parse(routeManifest.entries.releaseId, randomUUIDv7()),
        validationStatus: "uploaded",
        createdAt: new Date(),
      })
      .onConflictDoNothing()
      .run();

    return toRelease(
      this.#db.select().from(releases).where(and(
        eq(releases.applicationId, identity.applicationId),
        eq(releases.artifactHash, identity.artifactHash),
        eq(releases.compatibilityDate, identity.compatibilityDate),
        eq(releases.compatibilityFlags, identity.compatibilityFlags),
      )).get(),
    );
  }

  saveValidation(id: ReleaseId, state: ValidationState): Release {
    this.#db.update(releases)
      .set({
        validationStatus: state.status,
        validatedAt: state.status === "validated" ? state.validatedAt : null,
        validationError: state.status === "failed" ? state.error : null,
        validationDetail: state.status === "failed"
          ? state.detail ?? null
          : null,
      })
      // A late result must not take back a passed validation.
      .where(and(
        eq(releases.id, id),
        ne(releases.validationStatus, "validated"),
      ))
      .run();

    return toRelease(
      this.#db.select().from(releases).where(eq(releases.id, id)).get(),
    );
  }
}
