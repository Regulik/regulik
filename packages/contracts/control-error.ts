import type { ApplicationFailure } from "./application.ts";
import type { ErrorDefinition } from "./http-status.ts";

type StaticControlErrorKind =
  | ApplicationFailure["error"]
  | "release_not_found"
  | "unexpected_parameters"
  | "invalid_name"
  | "invalid_bundle"
  | "publication_conflict"
  | "publication_pending"
  | "nothing_to_reconcile"
  | "invalid_compatibility_date"
  | "unsupported_compatibility_flags"
  | "unauthorized"
  | "forbidden"
  | "endpoint-not-found"
  | "unsupported_format"
  | "invalid-request"
  | "payload-too-large"
  | "invalid-auth-input"
  | "auth-unavailable"
  | "rate-limited"
  | "applications_domain_required"
  | "installation_origin_conflict"
  | "installation_domain_invalid"
  | "installation_revision_conflict"
  | "internal-error";

export type ValidationFailure = {
  readonly kind:
    | "bundle_rejected"
    | "health_check_failed"
    | "health_check_timeout"
    | "validation_unavailable";
  readonly detail?: string | undefined;
};

export type ControlError =
  | StaticControlErrorKind
  | ValidationFailure;

export type ControlErrorKind =
  | StaticControlErrorKind
  | ValidationFailure["kind"];

export const controlErrors = {
  unexpected_parameters: {
    code: "UNEXPECTED_PARAMETERS",
    message:
      "Token deployments cannot specify an application or query parameters.",
    statusCode: "BAD_REQUEST",
  },
  invalid_bundle: {
    code: "INVALID_BUNDLE",
    message: "The deployment bundle must not be empty.",
    statusCode: "UNPROCESSABLE_ENTITY",
  },
  invalid_compatibility_date: {
    code: "INVALID_COMPATIBILITY_DATE",
    message:
      "Supply a supported date in X-Compatibility-Date. Update ruli if necessary.",
    statusCode: "BAD_REQUEST",
  },
  unsupported_compatibility_flags: {
    code: "UNSUPPORTED_COMPATIBILITY_FLAGS",
    message: "Compatibility flags are not supported.",
    statusCode: "BAD_REQUEST",
  },
  bundle_rejected: {
    code: "BUNDLE_REJECTED",
    message:
      "Error in your bundle: it cannot be started. Fix the code and deploy again.",
    statusCode: "UNPROCESSABLE_ENTITY",
  },
  health_check_failed: {
    code: "HEALTH_CHECK_FAILED",
    message:
      "Error in your bundle: /_platform/health did not return a 2xx response. Fix the code and deploy again.",
    statusCode: "UNPROCESSABLE_ENTITY",
  },
  health_check_timeout: {
    code: "HEALTH_CHECK_TIMEOUT",
    message:
      "Error in your bundle: /_platform/health did not respond in time. Fix the code and deploy again.",
    statusCode: "UNPROCESSABLE_ENTITY",
  },
  validation_unavailable: {
    code: "VALIDATION_UNAVAILABLE",
    message: "The release could not be validated. Retry the deployment.",
    statusCode: "SERVICE_UNAVAILABLE",
  },
  nothing_to_reconcile: {
    code: "NOTHING_TO_RECONCILE",
    message: "This application has no deployment yet.",
    statusCode: "CONFLICT",
  },
  publication_pending: {
    code: "PUBLICATION_PENDING",
    message:
      "The previous deployment is not confirmed yet. Finish it with ruli app reconcile.",
    statusCode: "CONFLICT",
  },
  publication_conflict: {
    code: "PUBLICATION_CONFLICT",
    message: "Another deployment of this application was published meanwhile.",
    statusCode: "CONFLICT",
  },
  invalid_name: {
    code: "INVALID_APPLICATION_NAME",
    message: "The application name is invalid or reserved.",
    statusCode: "BAD_REQUEST",
  },
  invalid_hostname: {
    code: "INVALID_HOSTNAME",
    message:
      "The application name and domain do not form a valid route hostname.",
    statusCode: "BAD_REQUEST",
  },
  unauthorized: {
    code: "UNAUTHORIZED",
    message: "Authentication is missing or invalid.",
    statusCode: "UNAUTHORIZED",
  },
  forbidden: {
    code: "FORBIDDEN",
    message: "Access is denied.",
    statusCode: "FORBIDDEN",
  },
  release_not_found: {
    code: "RELEASE_NOT_FOUND",
    message: "No deployment was found for this release.",
    statusCode: "NOT_FOUND",
  },
  not_found: {
    code: "APPLICATION_NOT_FOUND",
    message: "No application is registered with this name.",
    statusCode: "NOT_FOUND",
  },
  "endpoint-not-found": {
    code: "ENDPOINT_NOT_FOUND",
    message: "No endpoint matches this HTTP method and path.",
    statusCode: "NOT_FOUND",
  },
  invalid_token_key: {
    code: "INVALID_IDEMPOTENCY_KEY",
    message: "Supply a UUID v7 Idempotency-Key. Update ruli if necessary.",
    statusCode: "BAD_REQUEST",
  },
  token_key_conflict: {
    code: "IDEMPOTENCY_KEY_CONFLICT",
    message: "This key was used for another request.",
    statusCode: "CONFLICT",
  },
  creation_completed: {
    code: "TOKEN_ALREADY_CREATED",
    message:
      "This request already created a token. The secret cannot be recovered. Rotate it if a new token is needed.",
    statusCode: "CONFLICT",
  },
  rotation_completed: {
    code: "TOKEN_ALREADY_ROTATED",
    message:
      "This rotation already completed. The secret cannot be recovered. Rotate again only if a new token is needed.",
    statusCode: "CONFLICT",
  },
  generation_required: {
    code: "TOKEN_GENERATION_REQUIRED",
    message:
      "Supply X-Token-Generation from app status. Update ruli if necessary.",
    statusCode: "BAD_REQUEST",
  },
  generation_conflict: {
    code: "TOKEN_GENERATION_CONFLICT",
    message:
      "Token generation changed. Check app status before rotating again.",
    statusCode: "CONFLICT",
  },
  token_missing: {
    code: "TOKEN_MISSING",
    message: "Create the first deploy token before rotation.",
    statusCode: "CONFLICT",
  },
  token_exists: {
    code: "TOKEN_EXISTS",
    message: "A deploy token already exists. Rotate it to issue a new one.",
    statusCode: "CONFLICT",
  },
  unsupported_format: {
    code: "UNSUPPORTED_MEDIA_TYPE",
    message: "The request uses an unsupported content type.",
    statusCode: "UNSUPPORTED_MEDIA_TYPE",
  },
  "invalid-request": {
    code: "INVALID_REQUEST",
    message: "The request is invalid.",
    statusCode: "BAD_REQUEST",
  },
  "payload-too-large": {
    code: "PAYLOAD_TOO_LARGE",
    message: "The request body is too large.",
    statusCode: "PAYLOAD_TOO_LARGE",
  },
  "invalid-auth-input": {
    code: "INVALID_AUTH_INPUT",
    message: "The authentication request could not be processed.",
    statusCode: "UNPROCESSABLE_ENTITY",
  },
  "auth-unavailable": {
    code: "AUTH_UNAVAILABLE",
    message: "Authentication is temporarily unavailable.",
    statusCode: "SERVICE_UNAVAILABLE",
  },
  "rate-limited": {
    code: "TOO_MANY_REQUESTS",
    message: "Too many requests. Try again later.",
    statusCode: "TOO_MANY_REQUESTS",
  },
  applications_domain_required: {
    code: "APPLICATIONS_DOMAIN_REQUIRED",
    message:
      "Applications domain cannot be derived automatically. Provide an explicit apps-domain credential file.",
    statusCode: "UNPROCESSABLE_ENTITY",
  },
  installation_origin_conflict: {
    code: "INSTALLATION_ORIGIN_CONFLICT",
    message: "Control origin conflicts with the fixed installation origin.",
    statusCode: "CONFLICT",
  },
  installation_domain_invalid: {
    code: "INSTALLATION_DOMAIN_INVALID",
    message: "Applications domain is invalid or overlaps the control hostname.",
    statusCode: "UNPROCESSABLE_ENTITY",
  },
  installation_revision_conflict: {
    code: "INSTALLATION_REVISION_CONFLICT",
    message: "Installation settings changed. Reload them and retry.",
    statusCode: "CONFLICT",
  },
  "internal-error": {
    code: "INTERNAL_ERROR",
    message: "An unexpected control plane error occurred.",
    statusCode: "INTERNAL_SERVER_ERROR",
  },
} as const satisfies Record<ControlErrorKind, ErrorDefinition>;

export type ControlErrorResponse =
  | (typeof controlErrors)[StaticControlErrorKind]
  | (
    & (typeof controlErrors)[ValidationFailure["kind"]]
    & Pick<ValidationFailure, "detail">
  );
