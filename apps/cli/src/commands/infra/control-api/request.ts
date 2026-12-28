import { retry, RetryError } from "jsr:@std/async@1.5.1/retry";
import { type Failure, readFailure } from "./responses.ts";

export interface FailedReply {
  ok: false;
  response: Response;
  error: Failure;
  data?: never;
}

export type Reply<T = unknown> = FailedReply | {
  ok: true;
  response: Response;
  data: T;
  error?: never;
};

type Send = (
  signal: AbortSignal,
) => Promise<
  { response?: Response | undefined; data?: unknown; error?: unknown }
>;
type Decode<T> = (data: unknown, response: Response) => T;

async function transport(send: Send) {
  try {
    const { response, data, error } = await send(AbortSignal.timeout(30_000));
    // Hey API can return a transport or decoding error instead of throwing.
    if (!response || (response.ok && error !== undefined)) throw error;

    return { response, data, error };
  } catch (error) {
    // Fetch errors can include private headers.
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new Error("Request timed out");
    }

    throw new Error("Request failed");
  }
}

export async function request<T>(
  send: Send,
  decode: Decode<T>,
): Promise<Reply<T>> {
  const { response, data, error } = await transport(send);

  if (!response.ok) {
    return { ok: false, response, error: readFailure(error, response.status) };
  }

  return { ok: true, response, data: decode(data, response) };
}

export async function requestWithRetry(send: Send): Promise<Reply> {
  return (await requestWithRetryResult(send, (data) => data)).reply;
}

export type RetryResult<T = unknown> =
  | { kind: "first-attempt"; reply: Reply<T> }
  | { kind: "after-uncertain-attempt"; reply: Reply<T> };

export async function requestWithRetryResult<T>(
  send: Send,
  decode: Decode<T>,
): Promise<RetryResult<T>> {
  const maxAttempts = 2;
  let attempt = 0;

  try {
    return await retry(async () => {
      attempt++;
      const reply = await request(send, decode);
      const { status, headers } = reply.response;

      // Preserve the final server response for the caller.
      if (
        attempt < maxAttempts && status >= 500 && !headers.has("Retry-After")
      ) {
        throw new Error("Temporary server error");
      }

      // A transport failure, invalid success or 5xx may follow a committed write.
      return attempt === 1
        ? { kind: "first-attempt", reply }
        : { kind: "after-uncertain-attempt", reply };
    }, { maxAttempts, minTimeout: 100, jitter: 1 });
  } catch (error) {
    if (error instanceof RetryError) throw error.cause;
    throw error;
  }
}
