import type { ReleaseStatus } from "../../../../../packages/contracts/deployment.ts";
import * as v from "valibot";
import {
  type Revision,
  type RouteManifest,
  routeManifest,
} from "../../../../../packages/contracts/route-manifest.ts";
import type { OperationKey } from "../../../../../packages/contracts/application.ts";
import type { UnitOfWork } from "../../shared/service/unit-of-work.ts";
import {
  type Confirmation,
  decideIntent,
  type Deployment,
  type Operation,
  sameRequest,
  settle,
} from "../domain/deployment.ts";
import type {
  ActivationTarget,
  DeploymentRepository,
  RouteConfirmer,
  RouteStorage,
} from "./ports.ts";

export interface PublicationRequest {
  readonly applicationId: RouteManifest["applicationId"];
  readonly hostname: RouteManifest["hostname"];
  readonly applicationRevision: Revision;
  readonly releaseId: RouteManifest["releaseId"];
  readonly artifactHash: RouteManifest["artifactHash"];
  readonly compatibilityDate: string;
  readonly compatibilityFlags: readonly string[];
}

export type PublicationResult =
  // changed is false when it had been applied before.
  | {
    readonly kind: "applied";
    readonly manifest: RouteManifest;
    readonly changed: boolean;
  }
  | {
    readonly kind: "pending";
    readonly manifest: RouteManifest;
    readonly detail?: string | undefined;
    readonly gatewayUnreachable: boolean;
  }
  | { readonly kind: "rejected"; readonly detail?: string | undefined }
  | { readonly kind: "superseded" }
  | { readonly kind: "blocked" };

export type Started =
  | { readonly kind: "started" }
  // The key already identifies a different request.
  | { readonly kind: "key_reused" };

interface PublicationPorts {
  readonly unitOfWork: UnitOfWork;
  readonly deployments: DeploymentRepository;
  readonly routes: RouteStorage;
  readonly confirmer: RouteConfirmer;
  readonly applications: ActivationTarget;
}

export class PublicationService {
  readonly #ports: PublicationPorts;

  constructor(ports: PublicationPorts) {
    this.#ports = ports;
  }

  status(
    applicationId: RouteManifest["applicationId"],
    releaseId: RouteManifest["releaseId"],
  ): ReleaseStatus | undefined {
    const deployment = this.#ports.deployments.forRelease(
      applicationId,
      releaseId,
    );
    if (!deployment) return undefined;

    return {
      releaseId,
      revision: deployment.manifest.revision,
      status: deployment.status,
    };
  }

  // Remembers the state the operation started from. A retry keeps that state.
  begin(
    requested: Pick<Operation, "key" | "applicationId" | "request">,
  ): Started {
    const { unitOfWork, deployments } = this.#ports;

    return unitOfWork.execute<Started>(() => {
      const stored = deployments.operation(requested.key);
      if (stored) {
        return sameRequest(stored, requested)
          ? { kind: "started" }
          : { kind: "key_reused" };
      }

      const latest = deployments.latest(requested.applicationId);
      deployments.recordOperation({
        ...requested,
        baseRevision: latest?.manifest.revision ?? 0,
      });

      return { kind: "started" };
    });
  }

  // Requires begin with the same key.
  async publish(
    key: OperationKey,
    request: PublicationRequest,
  ): Promise<PublicationResult> {
    const intent = this.#recordIntent(key, request);
    if (intent.kind === "conflict") return { kind: "superseded" };
    if (intent.kind === "blocked") return intent;

    const { deployment, repeated } = intent;

    // An applied release is not activated again. Reconcile repairs its route.
    if (repeated && deployment.status === "applied") {
      return {
        kind: "applied",
        manifest: deployment.manifest,
        changed: false,
      };
    }
    // A retry of a rejected operation reports the same result.
    if (deployment.status === "failed") {
      return { kind: "rejected", detail: deployment.error };
    }

    return await this.#apply(deployment);
  }

  // Publishes the saved intent again and confirms it. Creates nothing new.
  async reconcile(
    key: OperationKey,
    applicationId: RouteManifest["applicationId"],
  ): Promise<
    | PublicationResult
    | { readonly kind: "none" }
    | { readonly kind: "key_reused" }
  > {
    const { unitOfWork, deployments } = this.#ports;
    const target = unitOfWork.execute(() => {
      const request = { kind: "reconcile" } as const;
      const stored = deployments.operation(key);
      if (stored && !sameRequest(stored, { applicationId, request })) {
        return { kind: "key_reused" } as const;
      }
      if (stored?.deploymentId) {
        return deployments.find(stored.deploymentId) ??
          { kind: "none" } as const;
      }

      const latest = deployments.latest(applicationId);
      if (!latest) return { kind: "none" } as const;

      deployments.recordOperation({
        key,
        applicationId,
        request,
        baseRevision: latest.manifest.revision,
        deploymentId: latest.id,
      });

      return latest;
    });
    if ("kind" in target) return target;

    return await this.#apply(target);
  }

  // One pass over the pending publications. It stops early when the Gateway
  // does not answer, because the rest would fail the same way.
  async recover(): Promise<{ gatewayUnreachable: boolean }> {
    for (const id of this.#ports.deployments.pendingApplications()) {
      const latest = this.#ports.deployments.latest(id);
      if (!latest) continue;

      const result = await this.#apply(latest);
      if (result.kind === "pending" && result.gatewayUnreachable) {
        return { gatewayUnreachable: true };
      }
    }

    return { gatewayUnreachable: false };
  }

  // The intent is committed before the file changes.
  #recordIntent(
    key: OperationKey,
    request: PublicationRequest,
  ):
    | { kind: "recorded"; deployment: Deployment; repeated: boolean }
    | { kind: "conflict" }
    | { kind: "blocked" } {
    const { unitOfWork, deployments } = this.#ports;

    return unitOfWork.execute(() => {
      const operation = deployments.operation(key);
      if (!operation) throw new Error("Publication was not started");

      // A retry returns to its own deployment, whatever came after it.
      if (operation.deploymentId) {
        const deployment = deployments.find(operation.deploymentId);
        if (!deployment) throw new Error("Operation lost its deployment");

        return { kind: "recorded", deployment, repeated: true } as const;
      }

      const intent = decideIntent(
        deployments.latest(request.applicationId),
        request.releaseId,
        request.applicationRevision,
        operation.baseRevision,
      );
      if (intent.kind === "conflict" || intent.kind === "blocked") {
        return intent;
      }

      const deployment = intent.kind === "reuse"
        ? intent.deployment
        : deployments.create(
          v.parse(routeManifest, {
            schemaVersion: 1,
            applicationId: request.applicationId,
            hostname: request.hostname,
            releaseId: request.releaseId,
            artifactHash: request.artifactHash,
            compatibilityDate: request.compatibilityDate,
            compatibilityFlags: [...request.compatibilityFlags],
            revision: intent.revision,
          }),
        );
      deployments.linkOperation(key, deployment.id);

      return {
        kind: "recorded",
        deployment,
        repeated: intent.kind === "reuse",
      } as const;
    });
  }

  async #apply(deployment: Deployment): Promise<PublicationResult> {
    const { unitOfWork, deployments, routes, confirmer } = this.#ports;
    const { manifest } = deployment;

    // The write lock keeps newer intents out until the file is replaced.
    const written = unitOfWork.execute(() => {
      const latest = deployments.latest(manifest.applicationId);
      if (latest?.id !== deployment.id) return false;

      routes.write(manifest);
      return true;
    });
    if (!written) return { kind: "superseded" };

    // No lock is held while the Gateway answers, so the state is read again.
    const confirmation = await confirmer.confirm(manifest);

    return this.#settle(deployment, confirmation);
  }

  #settle(
    deployment: Deployment,
    confirmation: Confirmation,
  ): PublicationResult {
    const { unitOfWork, deployments, applications } = this.#ports;
    const { manifest } = deployment;
    const gatewayUnreachable = confirmation.kind === "unconfirmed" &&
      confirmation.unreachable === true;

    return unitOfWork.execute<PublicationResult>(() => {
      const latest = deployments.latest(manifest.applicationId);
      const decision = settle(deployment, latest, confirmation);

      switch (decision.kind) {
        case "apply":
          deployments.save(deployment.id, "applied");
          applications.activate(
            manifest.applicationId,
            manifest.releaseId,
            manifest.revision,
          );
          return {
            kind: "applied",
            manifest,
            changed: deployment.status !== "applied",
          };
        case "superseded":
          return { kind: "superseded" };
        case "keep":
          return {
            kind: "pending",
            manifest,
            detail: decision.detail,
            gatewayUnreachable,
          };
        case "fail":
          deployments.save(deployment.id, "failed", decision.detail);
          return { kind: "rejected", detail: decision.detail };
        case "wait":
          deployments.save(deployment.id, "pending", decision.detail);
          return {
            kind: "pending",
            manifest,
            detail: decision.detail,
            gatewayUnreachable,
          };
      }
    });
  }
}
