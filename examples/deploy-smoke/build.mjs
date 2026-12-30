import { mkdir, readFile, writeFile } from "node:fs/promises";

const version = process.env.APP_VERSION ?? "1";
const sourceUrl = new URL("./worker.js", import.meta.url);
const outputDir = new URL("./dist/", import.meta.url);
const outputUrl = new URL("worker.js", outputDir);
const source = await readFile(sourceUrl, "utf8");
const pattern = /const APP_VERSION = .*;/;

if (!pattern.test(source)) {
  throw new Error("APP_VERSION declaration not found in worker.js");
}

const bundle = source.replace(
  pattern,
  `const APP_VERSION = ${JSON.stringify(version)};`,
);

await mkdir(outputDir, { recursive: true });
await writeFile(outputUrl, bundle);

console.log(`Built ${outputUrl.pathname} (${Buffer.byteLength(bundle)} bytes)`);
