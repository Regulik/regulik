import { SqliteArtifactRepository } from "./artifacts/infra/repo/sqlite.ts";
import { FileArtifactStorage } from "./artifacts/infra/storage/files.ts";
import { ArtifactService } from "./artifacts/service/artifact-service.ts";
import { SqliteApplicationRepository } from "./applications/infra/repo/sqlite.ts";
import { SqliteDomainBindingRepository } from "./domains/infra/repo/sqlite.ts";
import { SqlitePrimaryBindingTransaction } from "./domains/infra/repo/transaction.ts";
import { DomainBindings } from "./domains/service/domain-bindings.ts";
import type { Database } from "./shared/infra/persistence/database.ts";

// Adapters from different slices are wired at the application root.
export function createApplicationRepository(
  db: Database,
): SqliteApplicationRepository {
  const bindings = new DomainBindings(new SqliteDomainBindingRepository(db));

  return new SqliteApplicationRepository(
    db,
    bindings,
    (tx) => new SqlitePrimaryBindingTransaction(tx),
  );
}

export function createArtifactService(
  db: Database,
  directory: string,
): ArtifactService {
  return new ArtifactService(
    new FileArtifactStorage(directory),
    new SqliteArtifactRepository(db),
  );
}
