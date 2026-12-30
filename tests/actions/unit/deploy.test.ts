import { expect, test as base, vi } from "vitest";
import { confirm } from "../../../deploy/confirm.ts";

const origin = "https://deploy.example.com";
const applied = { releaseId: "release-1", revision: 2, status: "applied" };
const pending = { ...applied, status: "pending" };
const accepted = { status: 1, stdout: JSON.stringify(pending) };

const test = base.extend<
  { http: { request: ReturnType<typeof vi.fn<typeof fetch>> } }
>({
  http: async ({ task: _task }, use) => {
    const request = vi.fn<typeof fetch>();
    vi.useFakeTimers();
    vi.stubGlobal("fetch", request);
    try {
      await use({ request });
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  },
});

test("an applied release needs no status request", async ({ http: { request } }) => {
  // Arrange
  const cli = { status: 0, stdout: JSON.stringify(applied) };

  // Act
  const result = await confirm(cli, origin, "token");

  // Assert
  expect(result).toEqual(applied);
  expect(request).not.toHaveBeenCalled();
});

test("polls the same release with the token after a transient failure", async ({ http: { request } }) => {
  // Arrange
  request.mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json(pending))
    .mockResolvedValueOnce(Response.json(applied));

  // Act
  const result = confirm(accepted, origin, "token");
  await vi.advanceTimersByTimeAsync(3000);

  // Assert
  expect(await result).toEqual(applied);
  expect(request).toHaveBeenCalledTimes(3);
  expect(request).toHaveBeenLastCalledWith(
    new URL(origin + "/v1/releases/release-1"),
    expect.objectContaining({
      redirect: "error",
      headers: { Authorization: "Bearer token" },
    }),
  );
});

test.for([
  { ...applied, releaseId: "other" },
  { ...applied, revision: 3 },
  { ...applied, status: "failed" },
  { ...applied, status: "unknown" },
])(
  "rejects an unconfirmed response %j",
  async (reply, { http: { request } }) => {
    // Arrange
    request.mockResolvedValueOnce(Response.json(reply));

    // Act
    const result = expect(confirm(accepted, origin, "token")).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(1000);

    // Assert
    await result;
    expect(request).toHaveBeenCalledTimes(1);
  },
);

test("stops after three retries of transient errors", async ({ http: { request } }) => {
  // Arrange
  request.mockRejectedValue(new Error("network"));

  // Act
  const result = expect(confirm(accepted, origin, "token")).rejects.toThrow(
    "unknown",
  );
  await vi.advanceTimersByTimeAsync(4000);

  // Assert
  await result;
  expect(request).toHaveBeenCalledTimes(4);
});

test("pending cannot succeed after the 30 second deadline", async ({ http: { request } }) => {
  // Arrange
  request.mockImplementation(() => Promise.resolve(Response.json(pending)));

  // Act
  const result = expect(confirm(accepted, origin, "token")).rejects.toThrow(
    "unknown",
  );
  await vi.advanceTimersByTimeAsync(30_000);

  // Assert
  await result;
  expect(vi.getTimerCount()).toBe(0);
});

test.for(
  [
    [401, "Release status HTTP 401"],
    [200, "Invalid release status response"],
  ] as const,
)(
  "fails immediately on an invalid HTTP %i response",
  async ([status, message], { http: { request } }) => {
    // Arrange
    request.mockResolvedValueOnce(new Response("bad json", { status }));

    // Act
    const result = expect(confirm(accepted, origin, "token")).rejects.toThrow(
      message,
    );
    await vi.advanceTimersByTimeAsync(1000);

    // Assert
    await result;
    expect(request).toHaveBeenCalledTimes(1);
  },
);

test("discards a transient error body before retrying", async ({ http: { request } }) => {
  // Arrange
  const cancel = vi.fn();
  const body = new ReadableStream({ cancel });
  request.mockResolvedValueOnce(new Response(body, { status: 503 }))
    .mockResolvedValueOnce(Response.json(applied));

  // Act
  const result = confirm(accepted, origin, "token");
  await vi.advanceTimersByTimeAsync(1000);

  // Assert
  expect(cancel).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1000);
  await result;
});
