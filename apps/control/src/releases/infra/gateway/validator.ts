import * as v from "valibot";
// @ts-types="../../../../../../packages/api/generated/gateway/index.d.ts"
import * as sdk from "../../../../../../packages/api/generated/gateway/index.js";
import { toFailureDetail } from "../../../../../../packages/contracts/failure-detail.ts";
import { gatewayErrors } from "../../../../../../packages/contracts/gateway-error.ts";
import {
  type RouteManifest,
  routeManifest,
} from "../../../../../../packages/contracts/route-manifest.ts";
import type { ValidationOutcome } from "../../domain/release.ts";
import type { CandidateValidator } from "../../service/ports.ts";

// Longer than the health check the Gateway runs.
const requestTimeoutMs = 10_000;

const publication = v.pick(routeManifest, [
  "applicationId",
  "releaseId",
  "revision",
]);

const rejections = [
  { error: gatewayErrors["invalid-artifact"], reason: "bundle_rejected" },
  { error: gatewayErrors["artifact-too-large"], reason: "bundle_rejected" },
  { error: gatewayErrors.unhealthy, reason: "health_check_failed" },
  { error: gatewayErrors.timeout, reason: "health_check_timeout" },
] as const;

const failureBody = v.object({
  code: v.string(),
  // A malformed detail must not discard the verdict.
  detail: v.fallback(v.optional(v.string()), undefined),
});

function noVerdict(reason: string): ValidationOutcome {
  return { kind: "unavailable", detail: toFailureDetail(reason) };
}

// Node's fetch keeps the network reason in the cause.
function describeTransport(error: unknown): string {
  if (!(error instanceof Error)) return String(error);

  const cause = error.cause instanceof Error ? ": " + error.cause.message : "";
  return error.name + ": " + error.message + cause;
}

interface GatewayReply {
  // Absent when the Gateway did not respond.
  status?: number | undefined;
  data?: unknown;
  error?: unknown;
}

// Anything unrecognized is no verdict, so it can never fail or pass a release.
export function readValidation(
  candidate: RouteManifest,
  { status, data, error }: GatewayReply,
): ValidationOutcome {
  if (status === undefined) {
    return noVerdict("Gateway did not respond. " + describeTransport(error));
  }

  if (status === 200) {
    const confirmed = v.safeParse(publication, data);
    const matches = confirmed.success &&
      confirmed.output.applicationId === candidate.applicationId &&
      confirmed.output.releaseId === candidate.releaseId &&
      confirmed.output.revision === candidate.revision;

    return matches
      ? { kind: "passed" }
      : noVerdict("Gateway did not confirm this release.");
  }

  const failure = v.safeParse(failureBody, error);
  if (!failure.success) return noVerdict("Gateway answered HTTP " + status);

  const { code, detail } = failure.output;
  const rejection = rejections.find(({ error }) => error.code === code);
  if (!rejection) {
    return noVerdict("Gateway answered HTTP " + status + " " + code);
  }

  return {
    kind: "rejected",
    reason: rejection.reason,
    detail: detail === undefined ? undefined : toFailureDetail(detail),
  };
}

export class GatewayValidator implements CandidateValidator {
  readonly #baseUrl: string;

  constructor(baseUrl: string) {
    this.#baseUrl = baseUrl;
  }

  async validate(candidate: RouteManifest): Promise<ValidationOutcome> {
    const outcome = await this.#request(candidate);
    if (outcome.kind === "unavailable") {
      console.error("No validation verdict:", outcome.detail);
    }

    return outcome;
  }

  async #request(candidate: RouteManifest): Promise<ValidationOutcome> {
    try {
      const { response, data, error } = await sdk.releasesValidate({
        baseUrl: this.#baseUrl,
        body: candidate,
        redirect: "error",
        signal: AbortSignal.timeout(requestTimeoutMs),
      });

      return readValidation(candidate, {
        status: response?.status,
        data,
        error,
      });
    } catch (error) {
      return noVerdict("Gateway request failed. " + describeTransport(error));
    }
  }
}
