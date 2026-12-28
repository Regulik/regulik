import { maxBundleBytes } from "../../../../../packages/contracts/bundle.ts";

export type BundleFailure =
  | { error: "missing_root" }
  | {
    error: "not_found" | "not_file" | "unreadable" | "empty" | "too_large";
    path: string;
  };

export type ReadBundle = (
  file?: string,
) => Uint8Array<ArrayBuffer> | BundleFailure;

export function bundleSizeError(
  size: number,
): "empty" | "too_large" | undefined {
  if (size === 0) return "empty";
  if (size > maxBundleBytes) return "too_large";
  return undefined;
}
