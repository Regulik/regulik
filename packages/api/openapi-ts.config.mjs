import { defineConfig } from "@hey-api/openapi-ts";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { documentationApp } from "./docs.ts";

const output = process.env.API_OUTPUT ?? "packages/api/generated";
mkdirSync(output, { recursive: true });
const docs = await documentationApp();

export default defineConfig(
  await Promise.all(["control", "gateway"].map(async (service) => {
    const response = await docs.request("/" + service + "/openapi");
    if (!response.ok) {
      throw new Error("OpenAPI generation failed for " + service);
    }

    const input = await response.json();
    writeFileSync(
      join(output, service + ".openapi.yaml"),
      stringify(input, { aliasDuplicateObjects: false, lineWidth: 0 }),
    );

    return {
      input,
      output: {
        path: join("dist/api", service),
        postProcess: [{
          command: "tsdown",
          args: [
            "{{path}}/index.ts",
            "--platform",
            "neutral",
            "--target",
            "es2023",
            "--dts",
            "--out-dir",
            join(output, service),
          ],
        }],
      },
      plugins: ["@hey-api/typescript", "@hey-api/client-fetch", "@hey-api/sdk"],
    };
  })),
);
