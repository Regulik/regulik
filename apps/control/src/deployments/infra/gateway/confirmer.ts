// @ts-types="../../../../../../packages/api/generated/gateway/index.d.ts"
import * as sdk from "../../../../../../packages/api/generated/gateway/index.js";
import { toFailureDetail } from "../../../../../../packages/contracts/failure-detail.ts";
import { gatewayErrors } from "../../../../../../packages/contracts/gateway-error.ts";
import type { RouteManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import {
  describeTransport,
  type GatewayAnswer,
  gatewayTimeoutMs,
  readGatewayReply,
} from "../../../shared/infra/gateway/reply.ts";
import type { Confirmation } from "../../domain/deployment.ts";
import type { RouteConfirmer } from "../../service/ports.ts";

// Only a failing health check is a verdict. Everything else may pass later.
export function readConfirmation(answer: GatewayAnswer): Confirmation {
  if (answer.kind === "confirmed") return { kind: "confirmed" };
  if (answer.kind === "silent") {
    return unconfirmed(answer.reason, answer.unreachable);
  }
  if (answer.code === gatewayErrors.unhealthy.code) {
    return { kind: "unhealthy", detail: answer.detail };
  }

  return unconfirmed("Gateway refused: " + answer.code);
}

function unconfirmed(reason: string, unreachable = false): Confirmation {
  return { kind: "unconfirmed", detail: toFailureDetail(reason), unreachable };
}

export class GatewayConfirmer implements RouteConfirmer {
  readonly #baseUrl: string;

  constructor(baseUrl: string) {
    this.#baseUrl = baseUrl;
  }

  async confirm(manifest: RouteManifest): Promise<Confirmation> {
    const confirmation = await this.#request(manifest);
    if (confirmation.kind !== "confirmed") {
      console.error("Publication not confirmed:", confirmation.detail);
    }

    return confirmation;
  }

  async #request(manifest: RouteManifest): Promise<Confirmation> {
    try {
      const { response, data, error } = await sdk.releasesConfirm({
        baseUrl: this.#baseUrl,
        body: manifest,
        redirect: "error",
        signal: AbortSignal.timeout(gatewayTimeoutMs),
      });

      return readConfirmation(
        readGatewayReply(manifest, {
          status: response?.status,
          data,
          error,
        }),
      );
    } catch (error) {
      return unconfirmed(
        "Gateway request failed. " + describeTransport(error),
        true,
      );
    }
  }
}
