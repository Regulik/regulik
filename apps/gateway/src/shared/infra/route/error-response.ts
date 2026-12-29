import {
  type GatewayErrorKind,
  gatewayErrors,
  httpStatus,
} from "../../../../../../packages/contracts/gateway-error.ts";

export function errorResponse(
  kind: GatewayErrorKind,
  detail?: string,
): Response {
  const body = gatewayErrors[kind];

  return Response.json({ ...body, detail }, {
    status: httpStatus[body.statusCode],
    headers: { "Cache-Control": "no-store" },
  });
}

export function unexpectedError(error: unknown): Response {
  console.error("Unexpected gateway error", error);

  return errorResponse("internal-error");
}
