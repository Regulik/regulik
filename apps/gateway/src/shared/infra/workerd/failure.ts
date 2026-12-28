// Only plain binding errors represent operational failures. Programming
// errors (TypeError etc.) must reach the HTTP error handler.
export function unavailable(error: unknown): "unavailable" {
  if (
    error instanceof Error &&
    (error.constructor === Error || error instanceof DOMException)
  ) return "unavailable";

  throw error;
}

export function candidateFailure(
  error: unknown,
): "invalid-artifact" | "unavailable" {
  // workerd 1.20261216.1 wraps module initialization errors on first fetch.
  if (
    error instanceof SyntaxError ||
    (error instanceof Error &&
      error.message.startsWith("Failed to start Worker:\nUncaught "))
  ) {
    return "invalid-artifact";
  }

  return unavailable(error);
}
