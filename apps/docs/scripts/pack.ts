// Packs the static site into one Regulik app bundle: dist/worker.js at the
// repository root, where the deploy action looks for it.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync } from "node:zlib";
import { build } from "esbuild";
import { maxBundleBytes } from "../../../packages/contracts/bundle.ts";
import type { Asset } from "../worker/site.ts";
import { cleanMarkdown, pageIndex, type PageLink } from "./agent-files.ts";

const docs = fileURLToPath(new URL("..", import.meta.url));
const site = join(docs, "dist");
const output = join(docs, "../../dist/worker.js");

// Pagefind also emits its own UIs and a fallback engine. Starlight uses neither.
const unused =
  /^pagefind\/(pagefind-(ui|modular-ui|component-ui|highlight|worker)\b|wasm\.unknown)/;

const files = new Map<string, Buffer>();
for (
  const entry of await readdir(site, { recursive: true, withFileTypes: true })
) {
  if (!entry.isFile()) continue;

  const file = join(entry.parentPath, entry.name);
  const path = relative(site, file).split(sep).join("/");
  if (!unused.test(path)) files.set(path, await readFile(file));
}

// Astro also emits the originals of optimized images. Drop what nothing names.
const text = [...files]
  .filter(([path]) => /\.(html|css|js)$/.test(path))
  .map(([, bytes]) => bytes.toString())
  .join("\n");
for (const path of files.keys()) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (path.startsWith("_astro/") && !text.includes(name)) files.delete(path);
}

const pages: PageLink[] = [];
for (const [path, bytes] of files) {
  if (!path.endsWith(".md")) continue;

  const markdown = cleanMarkdown(bytes.toString());
  files.set(path, Buffer.from(markdown));

  const html = files.get(
    path === "index.md" ? "index.html" : path.slice(0, -3) + "/index.html",
  )?.toString();
  pages.push({
    path: "/" + path,
    title: markdown.match(/^# (.+)$/m)?.[1] ?? path,
    description: html?.match(/<meta name="description" content="([^"]*)"/)?.[1]
      ?.replaceAll("&#39;", "'").replaceAll("&#x27;", "'") ?? "",
  });
}

const index = files.get("llms.txt");
if (!index) throw new Error("llms.txt was not generated");
files.set(
  "llms.txt",
  Buffer.from(
    index.toString() +
      pageIndex(process.env.DOCS_SITE_URL || "http://localhost:4321", pages),
  ),
);

const assets: Record<string, Asset> = {};
const sizes = new Map<string, number>();
for (const [path, bytes] of files) {
  // Images and fonts are compressed formats already. Stored as they are, they
  // go out with a Content-Length, which some link preview crawlers expect.
  // Brotli quality 11 is the default and the smallest.
  const compressed = /\.(jpg|png|webp|woff2)$/.test(path)
    ? bytes
    : brotliCompressSync(bytes);
  const smaller = compressed.length < bytes.length;
  const data = (smaller ? compressed : bytes).toString("base64");

  assets[path] = [
    data,
    smaller ? 1 : 0,
    createHash("sha256").update(bytes).digest("base64url").slice(0, 16),
  ];

  const group = path.startsWith("pagefind/")
    ? "search"
    : path.slice(path.lastIndexOf(".") + 1);
  sizes.set(group, (sizes.get(group) ?? 0) + data.length);
}

const result = await build({
  stdin: {
    contents: 'import { createSite } from "./worker/site.ts";\n' +
      "export default createSite(" + JSON.stringify(assets) + ");",
    resolveDir: docs,
    loader: "js",
  },
  bundle: true,
  format: "esm",
  minify: true,
  write: false,
});
const bundle = result.outputFiles[0]?.contents;
if (!bundle) throw new Error("esbuild produced no bundle");

console.table(Object.fromEntries([...sizes].sort((a, b) => b[1] - a[1])));
console.log(
  `${
    Object.keys(assets).length
  } files, ${bundle.length} of ${maxBundleBytes} bytes`,
);
if (bundle.length > maxBundleBytes) {
  throw new Error("The documentation does not fit into one Regulik bundle");
}

await mkdir(dirname(output), { recursive: true });
await writeFile(output, bundle);
