import { randomUUIDv7 } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { OperationKey } from "../../../../../../packages/contracts/application.ts";
import type { RouteManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import type { Database } from "../../../shared/infra/persistence/database.ts";
import type { Deployment, Operation } from "../../domain/deployment.ts";
import type { DeploymentRepository } from "../../service/ports.ts";
import { toDeployment, toOperation } from "./rows.ts";
import { deploymentOperations, deployments } from "./tables.ts";

export class SqliteDeploymentRepository implements DeploymentRepository {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  forRelease(
    applicationId: RouteManifest["applicationId"],
    releaseId: RouteManifest["releaseId"],
  ): Deployment | undefined {
    const row = this.#db.select().from(deployments)
      .where(and(
        eq(deployments.applicationId, applicationId),
        eq(deployments.releaseId, releaseId),
      ))
      .orderBy(desc(deployments.revision))
      .limit(1)
      .get();

    return row && toDeployment(row);
  }

  latest(
    applicationId: RouteManifest["applicationId"],
  ): Deployment | undefined {
    const row = this.#db.select().from(deployments)
      .where(eq(deployments.applicationId, applicationId))
      .orderBy(desc(deployments.revision))
      .limit(1)
      .get();

    return row && toDeployment(row);
  }

  create(manifest: RouteManifest): Deployment {
    const deployment: Deployment = {
      id: randomUUIDv7(),
      manifest,
      status: "pending",
      createdAt: new Date(),
    };
    const { applicationId, releaseId, revision } = manifest;
    this.#db.insert(deployments)
      .values({ ...deployment, applicationId, releaseId, revision })
      .run();

    return deployment;
  }

  find(id: string): Deployment | undefined {
    const row = this.#db.select().from(deployments)
      .where(eq(deployments.id, id))
      .get();

    return row && toDeployment(row);
  }

  operation(key: OperationKey): Operation | undefined {
    const row = this.#db.select().from(deploymentOperations)
      .where(eq(deploymentOperations.key, key))
      .get();

    return row && toOperation(row);
  }

  recordOperation({ request, ...operation }: Operation): void {
    this.#db.insert(deploymentOperations)
      .values({ ...operation, ...request })
      .run();
  }

  linkOperation(key: OperationKey, deploymentId: string): void {
    this.#db.update(deploymentOperations)
      .set({ deploymentId })
      .where(eq(deploymentOperations.key, key))
      .run();
  }

  save(id: string, status: Deployment["status"], error?: string): void {
    this.#db.update(deployments)
      .set({ status, error: error ?? null })
      .where(eq(deployments.id, id))
      .run();
  }

  pendingApplications(): RouteManifest["applicationId"][] {
    const ids = this.#db
      .selectDistinct({ id: deployments.applicationId })
      .from(deployments)
      .where(eq(deployments.status, "pending"))
      .all();

    return ids.map(({ id }) => id)
      .filter((id) => this.latest(id)?.status === "pending");
  }
}
