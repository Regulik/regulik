// Only plain binding errors represent operational failures. Programming
// errors (TypeError etc.) must reach the HTTP error handler.
export function unavailable(error: unknown): "unavailable" {
  if (
    error instanceof Error &&
    (error.constructor === Error || error instanceof DOMException)
  ) return "unavailable";

  throw error;
}

// workerd 1.20261216.1 wraps module initialization errors on first fetch.
export function isStartupFailure(error: unknown): boolean {
  return error instanceof SyntaxError ||
    (error instanceof Error &&
      error.message.startsWith("Failed to start Worker:\nUncaught "));
}

export function candidateFailure(
  error: unknown,
): "invalid-artifact" | "unavailable" {
  return isStartupFailure(error) ? "invalid-artifact" : unavailable(error);
}
