import type {
  ProbeFailure,
  PublicationCheckFailure,
  RouteFailure,
} from "./gateway.ts";
import type { ErrorDefinition } from "./http-status.ts";

export { httpStatus } from "./http-status.ts";

export type GatewayErrorKind =
  | RouteFailure
  | PublicationCheckFailure
  | ProbeFailure
  | "invalid-request"
  | "invalid-route-input"
  | "endpoint-not-found"
  | "payload-too-large"
  | "internal-error";

export const gatewayErrors = {
  "invalid-request": {
    code: "INVALID_REQUEST",
    message: "The request body must contain valid JSON.",
    statusCode: "BAD_REQUEST",
  },
  "payload-too-large": {
    code: "PAYLOAD_TOO_LARGE",
    message: "The request body is too large.",
    statusCode: "PAYLOAD_TOO_LARGE",
  },
  "invalid-route-input": {
    code: "INVALID_ROUTE_INPUT",
    message: "The submitted manifest does not match the route schema.",
    statusCode: "BAD_REQUEST",
  },
  "not-found": {
    code: "APPLICATION_NOT_FOUND",
    message: "No application is published for this hostname.",
    statusCode: "NOT_FOUND",
  },
  "endpoint-not-found": {
    code: "ENDPOINT_NOT_FOUND",
    message: "No endpoint matches this HTTP method and path.",
    statusCode: "NOT_FOUND",
  },
  conflict: {
    code: "PUBLICATION_CONFLICT",
    message: "The requested route revision is not currently published.",
    statusCode: "CONFLICT",
  },
  "invalid-artifact": {
    code: "INVALID_ARTIFACT",
    message: "The bundle failed integrity or format validation.",
    statusCode: "UNPROCESSABLE_ENTITY",
  },
  "artifact-too-large": {
    code: "ARTIFACT_TOO_LARGE",
    message: "The bundle exceeds the 1,000,000-byte limit.",
    statusCode: "UNPROCESSABLE_ENTITY",
  },
  unhealthy: {
    code: "HEALTH_CHECK_FAILED",
    message: "The /_platform/health endpoint did not return a 2xx response.",
    statusCode: "UNPROCESSABLE_ENTITY",
  },
  "internal-error": {
    code: "INTERNAL_ERROR",
    message: "An unexpected gateway error occurred.",
    statusCode: "INTERNAL_SERVER_ERROR",
  },
  "invalid-manifest": {
    code: "INVALID_MANIFEST",
    message: "The published route manifest is invalid.",
    statusCode: "SERVICE_UNAVAILABLE",
  },
  "hostname-mismatch": {
    code: "HOSTNAME_MISMATCH",
    message:
      "The published route hostname does not match the requested hostname.",
    statusCode: "SERVICE_UNAVAILABLE",
  },
  "storage-unavailable": {
    code: "ROUTE_UNAVAILABLE",
    message: "The gateway could not read the application route.",
    statusCode: "SERVICE_UNAVAILABLE",
  },
  "artifact-unavailable": {
    code: "ARTIFACT_UNAVAILABLE",
    message: "The gateway could not read the release bundle.",
    statusCode: "SERVICE_UNAVAILABLE",
  },
  unavailable: {
    code: "RELEASE_UNAVAILABLE",
    message: "The gateway could not start the release or obtain a response.",
    statusCode: "SERVICE_UNAVAILABLE",
  },
  timeout: {
    code: "HEALTH_CHECK_TIMEOUT",
    message: "The /_platform/health endpoint did not respond within 5 seconds.",
    statusCode: "GATEWAY_TIMEOUT",
  },
} as const satisfies Record<GatewayErrorKind, ErrorDefinition>;

export type GatewayErrorResponse = (typeof gatewayErrors)[GatewayErrorKind];
