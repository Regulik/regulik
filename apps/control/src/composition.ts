import { SqliteArtifactRepository } from "./artifacts/infra/repo/sqlite.ts";
import { FileArtifactStorage } from "./artifacts/infra/storage/files.ts";
import { ArtifactService } from "./artifacts/service/artifact-service.ts";
import { SqliteApplicationRepository } from "./applications/infra/repo/sqlite.ts";
import { SqliteDeploymentRepository } from "./deployments/infra/repo/sqlite.ts";
import { GatewayConfirmer } from "./deployments/infra/gateway/confirmer.ts";
import { FileRouteStorage } from "./deployments/infra/storage/route-files.ts";
import { PublicationService } from "./deployments/service/publication-service.ts";
import { GatewayValidator } from "./releases/infra/gateway/validator.ts";
import { SqliteReleaseRepository } from "./releases/infra/repo/sqlite.ts";
import { ReleaseService } from "./releases/service/release-service.ts";
import { SqliteDomainBindingRepository } from "./domains/infra/repo/sqlite.ts";
import { SqlitePrimaryBindingTransaction } from "./domains/infra/repo/transaction.ts";
import { DomainBindings } from "./domains/service/domain-bindings.ts";
import { SqliteUnitOfWork } from "./shared/infra/persistence/unit-of-work.ts";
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

export function createReleaseService(
  db: Database,
  gatewayUrl: string,
): ReleaseService {
  return new ReleaseService(
    new SqliteReleaseRepository(db),
    new GatewayValidator(gatewayUrl),
  );
}

export function createPublicationService(
  db: Database,
  directory: string,
  gatewayUrl: string,
): PublicationService {
  return new PublicationService({
    unitOfWork: new SqliteUnitOfWork(db),
    deployments: new SqliteDeploymentRepository(db),
    routes: new FileRouteStorage(directory),
    confirmer: new GatewayConfirmer(gatewayUrl),
    applications: createApplicationRepository(db),
  });
}
