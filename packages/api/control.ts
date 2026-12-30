import * as v from "valibot";
import { signedIn, signedOut } from "../contracts/session.ts";
import { application, tokenIssued } from "../contracts/token-issued.ts";
import {
  installationView,
  updateInstallationInput,
} from "../contracts/installation.ts";
import {
  describeRoute,
  type GenerateSpecOptions,
  resolver,
} from "hono-openapi";
import { failureDetail } from "../contracts/failure-detail.ts";
import { deploymentResult, releaseStatus } from "../contracts/deployment.ts";
import { controlErrors } from "../contracts/control-error.ts";
import { failure, json } from "./response.ts";

export const documentation: GenerateSpecOptions["documentation"] = {
  info: {
    title: "Regulik Control API",
    description:
      "Operator sessions, applications and deployment credentials. Use HTTPS. Deployments are validated, published and confirmed by the Gateway.",
    version: "0.0.0",
  },
  tags: [
    { name: "Health" },
    { name: "Applications" },
    { name: "Sessions" },
    {
      name: "Tokens",
    },
    { name: "Deployments" },
    { name: "Installation" },
  ],
  components: {
    securitySchemes: {
      OperatorSession: {
        type: "apiKey",
        in: "cookie",
        name: "__Secure-better-auth.session_token",
        description:
          "Send Origin equal to the Control origin. It may be omitted only on GET and HEAD.",
      },
      DeployToken: { type: "http", scheme: "Bearer" },
    },
  },
};

const error = failure(controlErrors);
const rejection = failure(controlErrors, {
  detail: v.exactOptional(failureDetail),
});

// Every route behind the session cookie rejects a missing session or Origin.
const sessionErrors = {
  ...error("unauthorized"),
  ...error("forbidden"),
};

const credentials = v.pipe(
  v.looseObject({
    email: v.pipe(v.string(), v.email()),
    password: v.string(),
  }),
  v.metadata({ ref: "Credentials" }),
);

const rateLimited = error("rate-limited")[429];
if (!rateLimited) throw new Error("Expected HTTP 429 for rate-limited");

const rateLimitResponse = {
  429: {
    ...rateLimited,
    headers: {
      "Retry-After": {
        description: "How long to wait before retrying the request.",
        schema: resolver(v.string()),
      },
    },
  },
};

const authErrors = {
  ...error("invalid-request"),
  ...error("unauthorized"),
  ...error("forbidden"),
  ...error("endpoint-not-found"),
  ...error("payload-too-large"),
  ...error("unsupported_format"),
  ...error("invalid-auth-input"),
  ...rateLimitResponse,
  ...error("internal-error"),
  ...error("auth-unavailable"),
};

const signInErrors = {
  ...error("invalid-request"),
  ...error("unauthorized"),
  ...error("forbidden"),
  ...error("endpoint-not-found"),
  ...error("payload-too-large"),
  ...error("unsupported_format"),
  ...error(
    "invalid-auth-input",
    "applications_domain_required",
    "installation_domain_invalid",
  ),
  ...error("installation_origin_conflict"),
  ...rateLimitResponse,
  ...error("internal-error"),
  ...error("auth-unavailable"),
};

const deploymentResponses = {
  ...error("payload-too-large"),
  ...rejection(
    "invalid_bundle",
    "bundle_rejected",
    "health_check_failed",
    "health_check_timeout",
  ),
  ...error("unsupported_format"),
  ...error("internal-error"),
  200: json(deploymentResult, "The release had already been applied."),
  201: json(deploymentResult, "The release has been applied."),
  202: json(
    deploymentResult,
    "The route is published and awaits confirmation by the Gateway.",
  ),
  ...error(
    "publication_conflict",
    "publication_pending",
    "token_key_conflict",
  ),
  ...rejection("validation_unavailable"),
};

// JavaScript bundles are raw bytes outside Hono’s JSON and form validators.
const bundleBody = {
  required: true,
  content: {
    "application/javascript": {
      schema: {
        type: "string" as const,
        format: "binary",
        minLength: 1,
        description: "Raw JavaScript ESM bundle, 1 to 1,000,000 bytes.",
      },
    },
  },
};

export const getSession = describeRoute({
  operationId: "Sessions_getSession",
  summary: "Inspect the current operator session",
  tags: ["Sessions"],
  security: [{ OperatorSession: [] }],
  responses: {
    200: json(
      v.strictObject({
        user: v.strictObject({ email: v.string() }),
        session: v.strictObject({
          expiresAt: v.pipe(v.string(), v.isoTimestamp()),
        }),
      }),
    ),
    ...sessionErrors,
    ...error("internal-error"),
  },
});

export const signIn = describeRoute({
  operationId: "Sessions_signIn",
  requestBody: {
    required: true,
    content: { "application/json": { schema: resolver(credentials) } },
  },
  summary: "Sign in and obtain a secure operator cookie",
  tags: ["Sessions"],
  responses: {
    200: {
      ...json(signedIn),
      headers: {
        "Set-Cookie": { required: true, schema: resolver(v.string()) },
      },
    },
    ...signInErrors,
  },
});

export const signOut = describeRoute({
  operationId: "Sessions_signOut",
  summary: "Revoke the session and expire its cookie",
  tags: ["Sessions"],
  security: [{ OperatorSession: [] }],
  responses: {
    200: json(signedOut),
    ...authErrors,
  },
});

export const getInstallation = describeRoute({
  operationId: "Installation_getInstallation",
  summary: "Get installation addresses, domain readiness and revision",
  tags: ["Installation"],
  security: [{ OperatorSession: [] }],
  responses: {
    200: json(installationView),
    ...sessionErrors,
    ...error("internal-error"),
  },
});

export const updateInstallation = describeRoute({
  operationId: "Installation_updateInstallation",
  summary:
    "Change the control origin or applications domain with optimistic locking",
  tags: ["Installation"],
  security: [{ OperatorSession: [] }],
  requestBody: {
    required: true,
    content: {
      "application/json": { schema: resolver(updateInstallationInput) },
    },
  },
  responses: {
    200: json(installationView),
    ...error("invalid-request"),
    ...sessionErrors,
    ...error("payload-too-large"),
    ...error("installation_revision_conflict", "installation_origin_conflict"),
    ...error("installation_domain_invalid"),
    ...error("internal-error"),
  },
});

export const health = describeRoute({
  operationId: "health",
  summary: "Check Control availability",
  tags: ["Health"],
  responses: {
    200: json(v.strictObject({ status: v.literal("ok") })),
    ...error("internal-error"),
  },
});

export const listApplications = describeRoute({
  operationId: "Applications_listApplications",
  summary: "List applications",
  tags: ["Applications"],
  security: [{ OperatorSession: [] }],
  responses: {
    200: json(v.array(application)),
    ...sessionErrors,
    ...error("internal-error"),
  },
});

export const getApplication = describeRoute({
  operationId: "Applications_getApplication",
  summary: "Get application status",
  tags: ["Applications"],
  security: [{ OperatorSession: [] }],
  responses: {
    200: json(application),
    ...error("invalid_name"),
    ...sessionErrors,
    ...error("not_found"),
    ...error("internal-error"),
  },
});

export const deployApplication = describeRoute({
  operationId: "Deployments_deployApplication",
  summary: "Submit an ESM bundle as an operator",
  tags: ["Deployments"],
  requestBody: bundleBody,
  security: [{ OperatorSession: [] }],
  responses: {
    ...error(
      "invalid_name",
      "invalid_hostname",
      "invalid-request",
      "invalid_token_key",
      "invalid_compatibility_date",
      "unsupported_compatibility_flags",
    ),
    ...sessionErrors,
    ...error("not_found"),
    ...deploymentResponses,
  },
});

export const reconcile = describeRoute({
  operationId: "Deployments_reconcile",
  summary: "Publish the saved deployment again and confirm it",
  tags: ["Deployments"],
  security: [{ OperatorSession: [] }],
  responses: {
    200: json(deploymentResult, "The release is applied."),
    202: json(deploymentResult, "The Gateway has not confirmed it yet."),
    ...error("invalid_name", "invalid-request", "invalid_token_key"),
    ...sessionErrors,
    ...error("not_found"),
    ...error(
      "nothing_to_reconcile",
      "publication_conflict",
      "publication_pending",
      "token_key_conflict",
    ),
    ...rejection("health_check_failed"),
    ...error("internal-error"),
  },
});

export const createToken = describeRoute({
  operationId: "Tokens_createToken",
  summary: "Issue the first deploy token",
  tags: ["Tokens"],
  security: [{ OperatorSession: [] }],
  responses: {
    201: json(
      tokenIssued,
      "The request has succeeded and a new resource has been created as a result.",
    ),
    ...error(
      "invalid_name",
      "invalid_hostname",
      "invalid-request",
      "invalid_token_key",
    ),
    ...sessionErrors,
    ...error("not_found"),
    ...error("token_exists", "creation_completed", "token_key_conflict"),
    ...error("internal-error"),
  },
});

export const rotateToken = describeRoute({
  operationId: "Tokens_rotateToken",
  summary: "Replace the token and revoke the previous credential",
  tags: ["Tokens"],
  security: [{ OperatorSession: [] }],
  responses: {
    200: json(tokenIssued),
    ...error("invalid_name", "invalid_token_key", "generation_required"),
    ...sessionErrors,
    ...error("not_found"),
    ...error(
      "token_missing",
      "rotation_completed",
      "generation_conflict",
      "token_key_conflict",
    ),
    ...error("internal-error"),
  },
});

export const deployWithToken = describeRoute({
  operationId: "Deployments_deployWithToken",
  summary: "Submit an ESM bundle for the token's application",
  tags: ["Deployments"],
  requestBody: bundleBody,
  security: [{ DeployToken: [] }],
  responses: {
    ...error(
      "unexpected_parameters",
      "invalid-request",
      "invalid_token_key",
      "invalid_compatibility_date",
      "unsupported_compatibility_flags",
    ),
    ...error("unauthorized"),
    ...deploymentResponses,
  },
});

export const releaseStatusRoute = describeRoute({
  operationId: "Deployments_releaseStatus",
  summary:
    "Read the latest deployment of a release owned by the token's application",
  tags: ["Deployments"],
  security: [{ DeployToken: [] }],
  responses: {
    200: json(releaseStatus, "Deployment status for this release."),
    ...error("unexpected_parameters", "invalid-request"),
    ...error("unauthorized"),
    ...error("release_not_found"),
    ...error("internal-error"),
  },
});
