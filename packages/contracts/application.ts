import type { Hostname, Revision, RouteManifest } from "./route-manifest.ts";
import * as v from "valibot";

const reserved = new Set([
  "admin",
  "api",
  "apps",
  "auth",
  "control",
  "deploy",
  "gateway",
  "health",
  "internal",
  "localhost",
  "ruli",
  "status",
  "www",
]);

export const applicationName = v.pipe(
  v.string(),
  v.regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/),
  v.check((name) => !reserved.has(name)),
  v.brand("ApplicationName"),
);

export type ApplicationName = v.InferOutput<typeof applicationName>;

export const operationKey = v.pipe(
  v.string(),
  v.regex(
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-7[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/,
  ),
  v.toLowerCase(),
  v.brand("OperationKey"),
);

export type OperationKey = v.InferOutput<typeof operationKey>;

export const tokenGeneration = v.pipe(
  v.number(),
  v.safeInteger(),
  v.maxValue(Number.MAX_SAFE_INTEGER),
  v.minValue(0),
  v.brand("TokenGeneration"),
);

export type TokenGeneration = v.InferOutput<typeof tokenGeneration>;

export const initialTokenGeneration = v.parse(tokenGeneration, 0);

export const deployToken = v.pipe(
  v.string(),
  v.regex(/^[A-Za-z0-9_-]{86}$/),
  v.brand("DeployToken"),
);

export type DeployToken = v.InferOutput<typeof deployToken>;

export const domainState = v.picklist(["pending", "verified", "active"]);

export type DomainState = v.InferOutput<typeof domainState>;

// The application's main address, as recorded by its primary domain binding.
export interface PrimaryDomain {
  readonly hostname: Hostname;
  readonly state: DomainState;
}

export interface Application {
  readonly tokenGeneration: TokenGeneration;
  readonly id: RouteManifest["applicationId"];
  readonly name: ApplicationName;
  readonly domain: PrimaryDomain;
  readonly activeReleaseId: RouteManifest["releaseId"] | null;
  readonly revision: Revision;
  readonly createdAt: Date;
}

export type ApplicationView = Application & {
  // Computed from the primary domain. It does not imply that DNS or TLS work.
  url: string;
  // Release readiness only; the address reports its own state in `domain`.
  status: "registered" | "ready";
};

export type ApplicationFailure = {
  readonly error:
    | "invalid_hostname"
    | "not_found"
    | "token_exists"
    | "token_missing"
    | "invalid_token_key"
    | "token_key_conflict"
    | "creation_completed"
    | "rotation_completed"
    | "generation_required"
    | "generation_conflict";
};

export type PublicationFailure = {
  readonly kind: "publication_unavailable";
  readonly application: ApplicationView;
};
