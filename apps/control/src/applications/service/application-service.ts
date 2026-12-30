import type { ReleaseStatus } from "../../../../../packages/contracts/deployment.ts";
import type { SessionCheck } from "../../shared/service/session.ts";
import { timingSafeEqual } from "node:crypto";
import type {
  ApplicationName,
  ApplicationView,
  DeployToken,
  OperationKey,
  TokenGeneration,
} from "../../../../../packages/contracts/application.ts";
import { describe } from "../domain/application.ts";
import { createToken } from "./create-token.ts";
import { deploy } from "./deploy.ts";
import { deployWithToken } from "./deploy-with-token.ts";
import { reconcile } from "./reconcile.ts";
import type { Pipeline, Upload } from "./submit-release.ts";
import type { ApplicationsDomainSource } from "./registration.ts";
import type { ApplicationRepository } from "./repository.ts";
import { rotateToken } from "./rotate-token.ts";
import { digest } from "./token.ts";

export class ApplicationService {
  readonly #repository: ApplicationRepository;
  readonly #domains: ApplicationsDomainSource;
  readonly #pipeline: Pipeline;

  constructor(
    repository: ApplicationRepository,
    domains: ApplicationsDomainSource,
    pipeline: Pipeline,
  ) {
    this.#repository = repository;
    this.#domains = domains;
    this.#pipeline = pipeline;
  }

  get(name: ApplicationName): ApplicationView | undefined {
    const application = this.#repository.get(name);
    return application && describe(application);
  }

  list(): ApplicationView[] {
    return this.#repository.list().map(describe);
  }

  authenticate(token: DeployToken): ApplicationView | undefined {
    const hash = digest(token);
    const match = this.#repository.findCredential(hash);

    if (
      !match ||
      !timingSafeEqual(Buffer.from(hash), Buffer.from(match.tokenHash))
    ) return undefined;

    return describe(match.application);
  }

  deploy(
    name: ApplicationName,
    allowCreate: boolean,
    session: SessionCheck,
    upload: Upload,
  ): ReturnType<typeof deploy> {
    return deploy(
      this.#repository,
      this.#domains,
      this.#pipeline,
      name,
      allowCreate,
      session,
      upload,
    );
  }

  releaseStatus(
    application: ApplicationView,
    releaseId: ReleaseStatus["releaseId"],
  ): ReleaseStatus | undefined {
    return this.#pipeline.publication.status(application.id, releaseId);
  }

  deployWithToken(
    application: ApplicationView,
    credential: SessionCheck,
    upload: Upload,
  ): ReturnType<typeof deployWithToken> {
    return deployWithToken(
      this.#pipeline,
      application,
      credential,
      upload,
    );
  }

  reconcile(
    name: ApplicationName,
    key: OperationKey,
  ): ReturnType<typeof reconcile> {
    return reconcile(this.#repository, this.#pipeline.publication, name, key);
  }

  createToken(
    name: ApplicationName,
    allowCreate: boolean,
    operationKey: OperationKey,
  ): ReturnType<typeof createToken> {
    return createToken(
      this.#repository,
      this.#domains,
      name,
      allowCreate,
      operationKey,
    );
  }

  rotateToken(
    name: ApplicationName,
    expectedGeneration: TokenGeneration,
    operationKey: OperationKey,
  ): ReturnType<typeof rotateToken> {
    return rotateToken(
      this.#repository,
      name,
      expectedGeneration,
      operationKey,
    );
  }
}
