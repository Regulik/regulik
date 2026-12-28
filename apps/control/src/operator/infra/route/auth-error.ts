import { errorResponse } from "../../../shared/infra/route/error-response.ts";

function authFailure(status: number) {
  switch (status) {
    case 400:
      return errorResponse("invalid-request");
    case 401:
      return errorResponse("unauthorized");
    case 403:
      return errorResponse("forbidden");
    case 404:
      return errorResponse("endpoint-not-found");
    case 413:
      return errorResponse("payload-too-large");
    case 415:
      return errorResponse("unsupported_format");
    case 422:
      return errorResponse("invalid-auth-input");
    case 429:
      return errorResponse("rate-limited");
    case 503:
      return errorResponse("auth-unavailable");
    default:
      throw new Error("Unexpected Better Auth status: " + status);
  }
}

export async function authError(response: Response): Promise<Response> {
  await response.body?.cancel();
  const result = authFailure(response.status);

  const retry = response.headers.get("Retry-After") ??
    response.headers.get("X-Retry-After");
  if (retry !== null) result.headers.set("Retry-After", retry);

  for (const cookie of response.headers.getSetCookie()) {
    result.headers.append("Set-Cookie", cookie);
  }
  return result;
}
