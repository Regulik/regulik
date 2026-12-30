import type { RouteManifest } from "../../../../../packages/contracts/route-manifest.ts";
import type { OperationKey } from "../../../../../packages/contracts/application.ts";
import type {
  Confirmation,
  Deployment,
  Operation,
} from "../domain/deployment.ts";

export interface DeploymentRepository {
  forRelease(
    applicationId: RouteManifest["applicationId"],
    releaseId: RouteManifest["releaseId"],
  ): Deployment | undefined;
  latest(
    applicationId: RouteManifest["applicationId"],
  ): Deployment | undefined;
  create(manifest: RouteManifest): Deployment;
  find(id: string): Deployment | undefined;
  operation(key: OperationKey): Operation | undefined;
  recordOperation(operation: Operation): void;
  linkOperation(key: OperationKey, deploymentId: string): void;
  save(id: string, status: Deployment["status"], error?: string): void;
  // Applications whose latest deployment still awaits confirmation.
  pendingApplications(): RouteManifest["applicationId"][];
}

export interface RouteStorage {
  // Replaces the manifest of its hostname atomically and durably.
  write(manifest: RouteManifest): void;
}

export interface RouteConfirmer {
  confirm(manifest: RouteManifest): Promise<Confirmation>;
}

export interface ActivationTarget {
  // Records the confirmed release. An older revision changes nothing.
  activate(
    applicationId: RouteManifest["applicationId"],
    releaseId: RouteManifest["releaseId"],
    revision: RouteManifest["revision"],
  ): void;
}
