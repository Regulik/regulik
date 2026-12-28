import { join } from "node:path";
import { bundleSizeError, type ReadBundle } from "../service/bundle.ts";

function defaultPath() {
  const git = new Deno.Command("git", {
    args: ["rev-parse", "--show-toplevel"],
    stdout: "piped",
    stderr: "null",
  }).outputSync();
  if (!git.success) return undefined;

  // Git appends one LF. Any preceding whitespace belongs to the directory.
  const output = new TextDecoder("utf-8", { fatal: true }).decode(git.stdout);
  return join(output.replace(/\n$/, ""), "dist", "worker.js");
}

export function bundle(file?: string): ReturnType<ReadBundle> {
  let path = file;
  try {
    path ??= defaultPath();
    if (path === undefined) return { error: "missing_root" };

    const info = Deno.statSync(path);
    if (!info.isFile) return { error: "not_file", path };

    const error = bundleSizeError(info.size);
    if (error) return { error, path };

    const bytes = Deno.readFileSync(path);
    const readError = bundleSizeError(bytes.length);
    return readError ? { error: readError, path } : bytes;
  } catch (error) {
    if (path === undefined) return { error: "missing_root" };
    return {
      error: error instanceof Deno.errors.NotFound ? "not_found" : "unreadable",
      path,
    };
  }
}
