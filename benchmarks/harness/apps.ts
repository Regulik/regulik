import { createHash } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import { maxBundleBytes } from "../../packages/contracts/bundle.ts";

export const profiles = ["minimal", "hono", "large"] as const;
export type Profile = typeof profiles[number];

// Every target runs the very same file: a module with `export default { fetch }`.
const placeholder = "__APP_ID__";

const minimal =
  `export default{fetch(){return new Response("${placeholder}")}};\n`;

const honoSource = `
import { Hono } from "hono";
const app = new Hono();
const items = Array.from({ length: 50 }, (_, i) => ({ id: i, name: "item " + i }));
app.get("/", (c) => c.html("<!doctype html><title>" + "${placeholder}" + "</title><ul>" +
  items.map((item) => "<li>" + item.name + "</li>").join("") + "</ul>"));
app.get("/api/items", (c) => c.json({ app: "${placeholder}", items }));
app.get("/api/items/:id", (c) => c.json(items[Number(c.req.param("id"))] ?? null));
export default app;
`;

async function bundle(source: string): Promise<string> {
  const result = await build({
    stdin: { contents: source, resolveDir: process.cwd(), loader: "js" },
    bundle: true,
    format: "esm",
    write: false,
  });
  const text = result.outputFiles[0]?.text;
  if (!text) throw new Error("esbuild produced no output");

  return text;
}

// Distinct functions up to the bundle limit, standing in for library code.
// A request runs 100 of them, so most of the code stays lazily compiled.
function large(base: string): string {
  const functions: string[] = [];
  let size = base.length;

  for (let i = 0;; i++) {
    const code = `function f${i}(a){const o={id:${i},label:"entry-${i}",` +
      `value:a+${i}};return o.value>${i}?o.label+":"+o.value:String(o.id)}\n`;
    // The function and its entry in the table below.
    const added = code.length + `f${i},`.length;
    if (size + added > maxBundleBytes - 2_000) break;

    functions.push(code);
    size += added;
  }

  const names = functions.map((_, i) => "f" + i).join(",");
  const exported = /export \{\s*(\w+) as default\s*\};/;
  if (!exported.test(base)) throw new Error("Unexpected bundle exports");

  return functions.join("") + `const table=[${names}];\n` +
    base.replace(
      exported,
      (_, name) =>
        `const wrapped={fetch(r){let s=0;` +
        `for(let i=0;i<100;i++)s+=table[(i*97)%table.length](i).length;` +
        `return s?${name}.fetch(r):new Response("")}};\n` +
        `export{wrapped as default};\n`,
    );
}

export async function templates(): Promise<Record<Profile, string>> {
  const hono = await bundle(honoSource);

  return { minimal, hono, large: large(hono) };
}

export interface Directories {
  readonly routes: string;
  readonly artifacts: string;
}

export function hostname(index: number): string {
  return `app${index}.apps.example.com`;
}

export async function prepare(root: string): Promise<Directories> {
  const routes = join(root, "routes");
  const artifacts = join(root, "artifacts");
  await mkdir(routes, { recursive: true });
  await mkdir(join(artifacts, "sha256"), { recursive: true });
  await writeFile(join(artifacts, "package.json"), '{"type":"module"}');

  return { routes, artifacts };
}

// Writes the bundle and the route the same way Control does: atomically.
export async function publish(
  { routes, artifacts }: Directories,
  template: string,
  index: number,
  revision = 1,
): Promise<string> {
  const source = template.replaceAll(placeholder, `app${index}r${revision}`);
  const size = Buffer.byteLength(source);
  if (size > maxBundleBytes) throw new Error("Bundle too large: " + size);

  const artifactHash = createHash("sha256").update(source).digest("hex");
  const artifact = join(artifacts, "sha256", artifactHash + ".js");
  await writeFile(artifact, source);

  const route = join(routes, hostname(index) + ".json");
  await writeFile(
    route + ".tmp",
    JSON.stringify({
      schemaVersion: 1,
      applicationId: "app_" + index,
      releaseId: "rel_" + revision,
      hostname: hostname(index),
      artifactHash,
      compatibilityDate: "2026-12-01",
      compatibilityFlags: [],
      revision,
    }),
  );
  await rename(route + ".tmp", route);

  return artifact;
}
