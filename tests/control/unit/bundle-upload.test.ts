import { Hono } from "hono";
import { expect, test } from "vitest";
import {
  type BundleEnv,
  receiveBundle,
} from "../../../apps/control/src/applications/infra/route/middleware/bundle.ts";

test("upload preserves the bytes of a chunked body that reuses its buffer", async () => {
  // Arrange
  const api = new Hono<BundleEnv>();
  api.post("/", receiveBundle, (c) => c.body(c.get("artifact").bytes));
  const buffer = new Uint8Array(2);
  const chunks = [[0, 255], [128, 13]];
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks.shift();
      if (!next) return controller.close();

      buffer.set(next);
      controller.enqueue(buffer);
    },
  }, { highWaterMark: 0 });
  const init = { method: "POST", body, duplex: "half" as const };

  // Act
  const response = await api.request("/", init);

  // Assert
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(
    new Uint8Array([0, 255, 128, 13]),
  );
});

test("upload identifies the artifact by the SHA-256 of its content", async () => {
  // Arrange
  const api = new Hono<BundleEnv>();
  api.post("/", receiveBundle, (c) => c.text(c.get("artifact").hash));

  // Act
  const response = await api.request("/", { method: "POST", body: "abc" });

  // Assert
  expect(await response.text()).toBe(
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});
