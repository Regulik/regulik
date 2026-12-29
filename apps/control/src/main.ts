import { serve } from "@hono/node-server";
import { parseEnvironment } from "./config.ts";
import { CredentialDirectory } from "./credential-directory.ts";
import { server } from "./server.ts";
import { initializeDatabase } from "./shared/infra/persistence/database.ts";

process.umask(0o077);

const environment = parseEnvironment(process.env);
const credentials = new CredentialDirectory(environment.CREDENTIALS_DIRECTORY);

const api = await initializeDatabase(
  environment.DATABASE_PATH,
  (db) =>
    server(db, {
      secret: credentials.read("auth-secret"),
      artifactsDirectory: environment.ARTIFACTS_PATH,
      gatewayUrl: environment.GATEWAY_URL,
      bootstrap: () => ({
        email: credentials.read("admin-email"),
        password: credentials.read("admin-password"),
      }),
      initialDomains: {
        origin: credentials.readOptional("control-origin"),
        domain: credentials.readOptional("apps-domain"),
      },
    }),
);

const listener = serve({
  fetch: api.fetch,
  hostname: "127.0.0.1",
  port: environment.PORT,
});
if ("requestTimeout" in listener) listener.requestTimeout = 15000;
