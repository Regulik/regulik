import { HTTPException } from "hono/http-exception";
import {
  type ControlError,
  type ControlErrorResponse,
  controlErrors,
} from "../../../../../../packages/contracts/control-error.ts";
import { httpStatus } from "../../../../../../packages/contracts/http-status.ts";

function assertNever(_kind: never): never {
  throw new Error("Unhandled control plane error");
}

function errorBody(error: ControlError): ControlErrorResponse {
  if (typeof error === "string") return controlErrors[error];

  const { kind } = error;
  switch (kind) {
    case "publication_unavailable":
      return { ...controlErrors[kind], application: error.application };
    case "bundle_rejected":
    case "health_check_failed":
    case "health_check_timeout":
    case "validation_unavailable":
      return { ...controlErrors[kind], detail: error.detail };
    default:
      return assertNever(kind);
  }
}

export function errorResponse(error: ControlError): Response {
  const body = errorBody(error);

  return Response.json(body, {
    status: httpStatus[body.statusCode],
    headers: { "Cache-Control": "no-store" },
  });
}

export function unexpectedError(error: unknown): Response {
  if (error instanceof HTTPException && error.status === 400) {
    return errorResponse("invalid-request");
  }
  if (error instanceof HTTPException) return error.getResponse();

  console.error("Unexpected control plane error", error);

  return errorResponse("internal-error");
}
