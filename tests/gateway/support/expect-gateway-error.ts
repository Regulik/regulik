import { expect } from "vitest";
import type { GatewayErrorResponse } from "../../../packages/contracts/gateway-error.ts";

export async function expectGatewayError(
  response: Response,
  status: number,
  code: GatewayErrorResponse["code"],
): Promise<void> {
  const statusNames: Record<number, string> = {
    400: "BAD_REQUEST",
    404: "NOT_FOUND",
    409: "CONFLICT",
    413: "PAYLOAD_TOO_LARGE",
    422: "UNPROCESSABLE_ENTITY",
    500: "INTERNAL_SERVER_ERROR",
    503: "SERVICE_UNAVAILABLE",
    504: "GATEWAY_TIMEOUT",
  };

  expect(response.status).toBe(status);
  expect(response.headers.get("content-type")).toContain("application/json");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    code,
    statusCode: statusNames[status],
    message: expect.stringMatching(/\S/),
  });
}
