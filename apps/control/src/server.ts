import * as docs from "../../../packages/api/control.ts";
import { Hono } from "hono";
import * as v from "valibot";
import { applicationRoutes } from "./applications/infra/route/applications.ts";
import { ApplicationService } from "./applications/service/application-service.ts";
import {
  createApplicationRepository,
  createArtifactService,
  createPublicationService,
  createReleaseService,
} from "./composition.ts";
import { SqliteInstallationRepository } from "./installation/infra/repo/sqlite.ts";
import { installationRoutes } from "./installation/infra/route/installation.ts";
import { requireInitialSetup } from "./installation/infra/startup.ts";
import type { InstallationSeed } from "./installation/domain/installation.ts";
import { InstallationService } from "./installation/service/installation.ts";
import { authSecret } from "./operator/domain/auth.ts";
import { OperatorAuthProvider } from "./operator/infra/auth/auth-by-origin.ts";
import { bootstrapOperator } from "./operator/infra/auth/better-auth.ts";
import { ControlSessionGuard } from "./operator/infra/auth/control-session-guard.ts";
import { OperatorSessions } from "./operator/infra/route/operator-sessions.ts";
import { sessionRoutes } from "./operator/infra/route/session.ts";
import { controlOrigin } from "./shared/domain/origin.ts";
import type { Database } from "./shared/infra/persistence/database.ts";
import {
  errorResponse,
  unexpectedError,
} from "./shared/infra/route/error-response.ts";

interface Config {
  secret: string;
  artifactsDirectory: string;
  gatewayUrl: string;
  routesDirectory: string;
  bootstrap: () => { email: string; password: string };
  initialDomains?: InstallationSeed;
}

async function server(db: Database, config: Config) {
  // v.parse would attach the rejected secret to the thrown error.
  const secret = v.safeParse(authSecret, config.secret);
  if (!secret.success) throw new Error("Invalid control configuration");

  const auth = new OperatorAuthProvider(db, secret.output);
  const applicationRepository = createApplicationRepository(db);
  const installation = new InstallationService(
    new SqliteInstallationRepository(db),
    applicationRepository,
    auth,
  );

  requireInitialSetup(installation, config.initialDomains ?? {});

  // Before the first login there is no Control origin to bind auth to.
  const startupAuth = auth.forOrigin(
    installation.current()?.controlOrigin ??
      v.parse(controlOrigin, "localhost"),
  );
  await bootstrapOperator(db, startupAuth, config.bootstrap);

  const guard = new ControlSessionGuard(installation, auth);
  const apps = new ApplicationService(
    applicationRepository,
    installation,
    {
      artifacts: createArtifactService(db, config.artifactsDirectory),
      releases: createReleaseService(db, config.gatewayUrl),
      publication: createPublicationService(
        db,
        config.routesDirectory,
        config.gatewayUrl,
      ),
    },
  );
  const sessions = new OperatorSessions(auth, installation, startupAuth);

  const api = new Hono();

  api.get("/health", docs.health, (c) => c.json({ status: "ok" }));
  applicationRoutes(api, apps, guard);
  installationRoutes(api, guard, installation);
  sessionRoutes(api, sessions, guard);

  api.notFound(() => errorResponse("endpoint-not-found"));
  api.onError(unexpectedError);

  return api;
}

export { server };
