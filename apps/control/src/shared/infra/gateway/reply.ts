import * as v from "valibot";
import { toFailureDetail } from "../../../../../../packages/contracts/failure-detail.ts";
import {
  type RouteManifest,
  routeManifest,
} from "../../../../../../packages/contracts/route-manifest.ts";

// Longer than the health check the Gateway runs.
export const gatewayTimeoutMs = 10_000;

export type GatewayAnswer =
  | { readonly kind: "confirmed" }
  | {
    readonly kind: "refused";
    readonly code: string;
    readonly detail?: string | undefined;
  }
  // Nothing recognizable came back.
  | {
    readonly kind: "silent";
    readonly reason: string;
    // No response at all, so asking again later may help.
    readonly unreachable: boolean;
  };

export interface GatewayReply {
  // Absent when the Gateway did not respond.
  status?: number | undefined;
  data?: unknown;
  error?: unknown;
}

const publication = v.pick(routeManifest, [
  "applicationId",
  "releaseId",
  "revision",
]);

const failureBody = v.object({
  code: v.string(),
  // A malformed detail must not discard the code.
  detail: v.fallback(v.optional(v.string()), undefined),
});

// Node's fetch keeps the network reason in the cause.
export function describeTransport(error: unknown): string {
  if (!(error instanceof Error)) return String(error);

  const cause = error.cause instanceof Error ? ": " + error.cause.message : "";
  return error.name + ": " + error.message + cause;
}

export function readGatewayReply(
  manifest: RouteManifest,
  { status, data, error }: GatewayReply,
): GatewayAnswer {
  if (status === undefined) {
    return silent(
      "Gateway did not respond. " + describeTransport(error),
      true,
    );
  }

  if (status === 200) {
    const confirmed = v.safeParse(publication, data);
    const matches = confirmed.success &&
      confirmed.output.applicationId === manifest.applicationId &&
      confirmed.output.releaseId === manifest.releaseId &&
      confirmed.output.revision === manifest.revision;

    return matches
      ? { kind: "confirmed" }
      : silent("Gateway did not confirm this release.");
  }

  const failure = v.safeParse(failureBody, error);
  if (!failure.success) return silent("Gateway answered HTTP " + status);

  const { code, detail } = failure.output;
  return {
    kind: "refused",
    code,
    detail: detail === undefined ? undefined : toFailureDetail(detail),
  };
}

function silent(reason: string, unreachable = false): GatewayAnswer {
  return { kind: "silent", reason, unreachable };
}
