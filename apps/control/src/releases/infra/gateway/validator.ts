// @ts-types="../../../../../../packages/api/generated/gateway/index.d.ts"
import * as sdk from "../../../../../../packages/api/generated/gateway/index.js";
import { toFailureDetail } from "../../../../../../packages/contracts/failure-detail.ts";
import { gatewayErrors } from "../../../../../../packages/contracts/gateway-error.ts";
import type { RouteManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import {
  describeTransport,
  type GatewayReply,
  gatewayTimeoutMs,
  readGatewayReply,
} from "../../../shared/infra/gateway/reply.ts";
import type { ValidationOutcome } from "../../domain/release.ts";
import type { CandidateValidator } from "../../service/ports.ts";

const rejections = [
  { error: gatewayErrors["invalid-artifact"], reason: "bundle_rejected" },
  { error: gatewayErrors["artifact-too-large"], reason: "bundle_rejected" },
  { error: gatewayErrors.unhealthy, reason: "health_check_failed" },
  { error: gatewayErrors.timeout, reason: "health_check_timeout" },
] as const;

function noVerdict(reason: string): ValidationOutcome {
  return { kind: "unavailable", detail: toFailureDetail(reason) };
}

// Anything unrecognized is no verdict, so it can never fail or pass a release.
export function readValidation(
  candidate: RouteManifest,
  reply: GatewayReply,
): ValidationOutcome {
  const answer = readGatewayReply(candidate, reply);
  if (answer.kind === "confirmed") return { kind: "passed" };
  if (answer.kind === "silent") return noVerdict(answer.reason);

  const rejection = rejections.find(({ error }) => error.code === answer.code);
  if (!rejection) return noVerdict("Gateway refused: " + answer.code);

  return { kind: "rejected", reason: rejection.reason, detail: answer.detail };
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
        signal: AbortSignal.timeout(gatewayTimeoutMs),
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
