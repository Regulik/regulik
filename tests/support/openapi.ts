import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse } from "yaml";
import { expect } from "vitest";

interface Operation {
  responses: Record<string, {
    headers?: Record<string, { required?: boolean }>;
    content: Record<string, { schema: object }>;
  }>;
  requestBody?: { content: Record<string, { schema: object }> };
}

interface Document {
  paths: Record<string, Record<string, Operation>>;
  components: object;
}

function contract(service: "control" | "gateway") {
  const path = "packages/api/generated/" + service + ".openapi.yaml";
  const document: Document = parse(readFileSync(path, "utf8"));
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats.default(ajv);

  function matches(schema: object | undefined, value: unknown) {
    if (!schema) throw new Error("Missing media type or schema in " + path);
    const validate = ajv.compile({
      components: document.components,
      ...schema,
    });
    expect(validate(value), ajv.errorsText(validate.errors)).toBe(true);
  }

  function routes(registered: readonly { method: string; path: string }[]) {
    const actual = [
      ...new Set(
        registered.filter((r) => r.method !== "ALL")
          .map((r) => r.method + " " + r.path.replace(/:(\w+)/g, "{$1}")),
      ),
    ];
    const expected = Object.entries(document.paths).flatMap(([url, methods]) =>
      Object.keys(methods).map((method) => method.toUpperCase() + " " + url)
    );
    expect(actual.sort()).toEqual(expected.sort());
  }

  function body(url: string, value: unknown) {
    matches(
      document.paths[url]?.post?.requestBody?.content["application/json"]
        ?.schema,
      value,
    );
  }

  async function response(method: string, url: string, reply: Response) {
    const spec = document.paths[url]?.[method]?.responses[reply.status];
    if (!spec) {
      throw new Error(`Undocumented ${method} ${url} response ${reply.status}`);
    }

    for (const [key, header] of Object.entries(spec.headers ?? {})) {
      if (header.required) expect(reply.headers.has(key), key).toBe(true);
    }

    const type = reply.headers.get("Content-Type")?.split(";")[0];
    if (!type) throw new Error("Missing response content type");
    const value: unknown = type === "application/json"
      ? await reply.json()
      : await reply.text();
    matches(spec.content[type]?.schema, value);
  }

  return { routes, body, response };
}

export { contract };
