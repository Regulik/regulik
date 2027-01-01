// Reads the documentation sources for the tests.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const repository = fileURLToPath(new URL("../../../", import.meta.url));

export function source(path: string): string {
  return readFileSync(join(repository, path), "utf8");
}

const content = "apps/docs/src/content/docs";

// The README promises the same commands, so it is checked as a page.
export const pages: string[] = [
  "README.md",
  ...readdirSync(join(repository, content), {
    recursive: true,
    encoding: "utf8",
  })
    .filter((path) => /\.mdx?$/.test(path))
    .map((path) => content + "/" + path),
].sort();

export function codeBlocks(markdown: string, language: string): string[] {
  const fence = new RegExp(
    "^(`{3,})" + language + "\\b.*\\n([\\s\\S]*?)^\\1$",
    "gm",
  );

  return [...markdown.matchAll(fence)].map((match) => match[2] ?? "");
}
