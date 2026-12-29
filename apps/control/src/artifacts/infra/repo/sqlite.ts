import { eq } from "drizzle-orm";
import type { ArtifactHash } from "../../../../../../packages/contracts/route-manifest.ts";
import type { Database } from "../../../shared/infra/persistence/database.ts";
import type { StoredArtifact } from "../../domain/artifact.ts";
import type { ArtifactRepository } from "../../service/ports.ts";
import { toStoredArtifact } from "./rows.ts";
import { artifacts } from "./tables.ts";

export class SqliteArtifactRepository implements ArtifactRepository {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  record(hash: ArtifactHash, size: number): StoredArtifact {
    this.#db.insert(artifacts)
      .values({ hash, size, createdAt: new Date() })
      .onConflictDoNothing()
      .run();

    return toStoredArtifact(
      this.#db.select().from(artifacts).where(eq(artifacts.hash, hash)).get(),
    );
  }
}
