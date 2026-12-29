import { serve } from "@hono/node-server";
import { parseEnvironment } from "./config.ts";
import { CredentialDirectory } from "./credential-directory.ts";
import { createPublicationService } from "./composition.ts";
import { recoverPublications } from "./deployments/infra/recovery.ts";
import { server } from "./server.ts";
import { initializeDatabase } from "./shared/infra/persistence/database.ts";

process.umask(0o077);

const environment = parseEnvironment(process.env);
const credentials = new CredentialDirectory(environment.CREDENTIALS_DIRECTORY);

const { api, publication } = await initializeDatabase(
  environment.DATABASE_PATH,
  async (db) => ({
    api: await server(db, {
      secret: credentials.read("auth-secret"),
      artifactsDirectory: environment.ARTIFACTS_PATH,
      gatewayUrl: environment.GATEWAY_URL,
      routesDirectory: environment.ROUTES_PATH,
      bootstrap: () => ({
        email: credentials.read("admin-email"),
        password: credentials.read("admin-password"),
      }),
      initialDomains: {
        origin: credentials.readOptional("control-origin"),
        domain: credentials.readOptional("apps-domain"),
      },
    }),
    publication: createPublicationService(
      db,
      environment.ROUTES_PATH,
      environment.GATEWAY_URL,
    ),
  }),
);

const listener = serve({
  fetch: api.fetch,
  hostname: "127.0.0.1",
  port: environment.PORT,
});
if ("requestTimeout" in listener) listener.requestTimeout = 15000;

// Finishes publications interrupted earlier. Readiness does not wait for it.
recoverPublications(publication).catch((error: unknown) => {
  console.error("Publication recovery failed", error);
});
