import { vi } from "vitest";

export function deadline(): AsyncDisposable & { expire(): void } {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(
    controller.signal,
  );

  return {
    expire: () => controller.abort(),
    [Symbol.asyncDispose]() {
      timeout.mockRestore();
      return Promise.resolve();
    },
  };
}
