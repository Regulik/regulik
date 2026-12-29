import { randomUUIDv7 } from "node:crypto";

// Each call describes a new operation.
export function releaseHeaders(): Record<string, string> {
  return {
    "Idempotency-Key": randomUUIDv7(),
    "X-Compatibility-Date": "2026-12-01",
  };
}
