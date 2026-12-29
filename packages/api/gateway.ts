import * as v from "valibot";
import { routeManifest } from "../contracts/route-manifest.ts";
import {
  describeRoute,
  type GenerateSpecOptions,
  resolver,
} from "hono-openapi";
import { failureDetail } from "../contracts/failure-detail.ts";
import { gatewayErrors } from "../contracts/gateway-error.ts";
import { failure, json } from "./response.ts";

export const documentation: GenerateSpecOptions["documentation"] = {
  info: {
    title: "Regulik Gateway Internal API",
    description:
      "Loopback only. Never expose this service through a public proxy.",
    version: "0.0.0",
  },
  tags: [{ name: "Health" }, { name: "Releases" }],
  servers: [{
    url: "http://127.0.0.1:8081",
    description: "Internal listener",
    variables: {},
  }],
};

const error = failure(gatewayErrors);
const rejection = failure(gatewayErrors, {
  detail: v.exactOptional(failureDetail),
});

const publication = v.pipe(
  v.pick(routeManifest, ["applicationId", "releaseId", "revision"]),
  v.metadata({ ref: "Publication" }),
);

export const confirm = describeRoute({
  operationId: "Releases_confirm",
  summary: "Verify the published manifest and probe its active release",
  parameters: [],
  tags: ["Releases"],

  responses: {
    200: json(publication),
    ...error("invalid-request", "invalid-route-input"),
    ...error("payload-too-large"),
    ...error("conflict"),
    ...rejection("invalid-artifact", "artifact-too-large", "unhealthy"),
    ...error("internal-error"),
    ...error(
      "artifact-unavailable",
      "unavailable",
      "invalid-manifest",
      "hostname-mismatch",
      "storage-unavailable",
    ),
    ...error("timeout"),
  },
});

export const health = describeRoute({
  operationId: "health",
  summary: "Check Gateway availability",
  parameters: [],
  tags: ["Health"],
  responses: {
    200: {
      description: "The request has succeeded.",
      content: { "text/plain": { schema: resolver(v.literal("OK")) } },
    },
    ...error("internal-error"),
  },
});

export const validate = describeRoute({
  operationId: "Releases_validate",
  summary: "Probe a candidate without publishing",
  parameters: [],
  tags: ["Releases"],

  responses: {
    200: json(publication),
    ...error("invalid-request", "invalid-route-input"),
    ...error("payload-too-large"),
    ...rejection("invalid-artifact", "artifact-too-large", "unhealthy"),
    ...error("internal-error"),
    ...error("artifact-unavailable", "unavailable"),
    ...error("timeout"),
  },
});
