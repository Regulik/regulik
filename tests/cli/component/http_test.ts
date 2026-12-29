import {
  issued,
  issuedAt,
  mismatchedDomain,
} from "../support/fixtures/token-issued.ts";
import { generate as uuidv7 } from "jsr:@std/uuid@1.1.2/v7";
import { strict as assert } from "node:assert";
import { once } from "node:events";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { bytes } from "node:stream/consumers";
import { requestWithRetry } from "../../../apps/cli/src/commands/infra/control-api/request.ts";
import * as v from "valibot";
import { controlClient } from "../../../apps/cli/src/commands/infra/control-api/client.ts";
import {
  applicationName,
  operationKey,
  tokenGeneration,
} from "../../../packages/contracts/application.ts";

const date = "2026-12-01";
const deployKey = v.parse(operationKey, uuidv7());

interface Received {
  url: string | undefined;
  headers: IncomingHttpHeaders;
  body: Uint8Array;
}

async function startControl(response = issued) {
  const requests: Received[] = [];
  const server = createServer(async (req, res) => {
    requests.push({
      url: req.url,
      headers: req.headers,
      body: await bytes(req),
    });

    if (req.url?.endsWith("/rotate") && requests.length === 1) {
      req.socket.destroy();
      return;
    }

    if (req.url?.endsWith("/token") && requests.length === 1) {
      res.writeHead(200, { "Content-Type": "application/json" }).end(
        JSON.stringify({
          ...mismatchedDomain,
          application: { ...mismatchedDomain.application, tokenGeneration: 1 },
        }),
      );
      return;
    }

    if (req.url === "/api/auth/sign-out") {
      res.writeHead(503, { "Retry-After": "1" }).end();
      return;
    }

    if (req.url === "/v1/apps") {
      res.writeHead(500).end();
      return;
    }

    res.writeHead(200, { "Content-Type": "application/json" }).end(
      JSON.stringify(response),
    );
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing port");

  return {
    origin: "http://127.0.0.1:" + address.port,
    requests,
    [Symbol.asyncDispose]: () => server[Symbol.asyncDispose](),
  };
}

Deno.test("token deploy retries an invalid answer with the same key, bytes and credential", async () => {
  // Arrange
  await using control = await startControl();
  const bundle = new Uint8Array([0, 10, 13, 128, 255]);
  const client = controlClient(control.origin, {
    Authorization: "Bearer test-only",
  });

  // Act
  await assert.rejects(
    client.deployWithToken(date, bundle, deployKey),
    /Unexpected deployment response/,
  );

  // Assert
  assert.deepEqual(
    control.requests.map((req) => req.headers["idempotency-key"]),
    [deployKey, deployKey],
  );
  assert.partialDeepStrictEqual(control.requests[0], {
    url: "/v1/deploy",
    headers: {
      authorization: "Bearer test-only",
      "content-type": "application/javascript",
      "x-compatibility-date": date,
    },
    body: bundle,
  });
});

Deno.test("operator deploy preserves the registration flag, cookie and bundle", async () => {
  // Arrange
  await using control = await startControl();
  const bundle = new TextEncoder().encode("export default {};");
  const name = v.parse(applicationName, "demo");
  const client = controlClient(control.origin, {
    Cookie: "session=test",
    Origin: control.origin,
  });

  // Act
  await assert.rejects(
    client.deploy(name, true, date, bundle, deployKey),
    /Unexpected deployment response/,
  );

  // Assert
  assert.partialDeepStrictEqual(control.requests[0], {
    url: "/v1/apps/demo/deploy?create=true",
    headers: {
      cookie: "session=test",
      origin: control.origin,
      "content-type": "application/javascript",
      "x-compatibility-date": date,
    },
    body: bundle,
  });
});

Deno.test("rotation retries a lost response with the same key and generation", async () => {
  // Arrange
  await using control = await startControl(issuedAt(8));
  const client = controlClient(control.origin, { Cookie: "session=test" });
  const name = v.parse(applicationName, "demo");
  const generation = v.parse(tokenGeneration, 7);
  const key = v.parse(operationKey, uuidv7());

  // Act
  const { kind, reply } = await client.rotateToken(name, generation, key);

  // Assert
  assert.equal(kind, "after-uncertain-attempt");
  assert.deepEqual(reply.data, issuedAt(8));
  assert.equal(control.requests.length, 2);
  for (const request of control.requests) {
    assert.partialDeepStrictEqual(request.headers, {
      cookie: "session=test",
      "idempotency-key": key,
      "x-token-generation": "7",
    });
  }
});

Deno.test("rotation rejects generation 3 after requesting rotation of generation 7", async () => {
  // Arrange
  await using control = await startControl(issuedAt(3));
  const client = controlClient(control.origin);
  const name = v.parse(applicationName, "demo");
  const generation = v.parse(tokenGeneration, 7);
  const key = v.parse(operationKey, uuidv7());

  // Act
  const result = client.rotateToken(name, generation, key);

  // Assert
  await assert.rejects(result, /Token response does not match the request/);
});

Deno.test("logout respects Retry-After on a server error", async () => {
  // Arrange
  await using control = await startControl();
  const client = controlClient(control.origin);

  // Act
  const reply = await client.logout();

  // Assert
  assert.equal(reply.response.status, 503);
  assert.equal(control.requests.length, 1);
});

Deno.test("token creation retries a mismatched domain with the same key and returns only the second secret", async () => {
  // Arrange
  await using control = await startControl(issuedAt(1));
  const client = controlClient(control.origin);
  const name = v.parse(applicationName, "demo");
  const key = v.parse(operationKey, uuidv7());

  // Act
  const { kind, reply } = await client.createToken(name, false, key);

  // Assert
  assert.equal(kind, "after-uncertain-attempt");
  assert.deepEqual(reply.data, issuedAt(1));
  assert.deepEqual(
    control.requests.map((req) => req.headers["idempotency-key"]),
    [key, key],
  );
});

for (
  const [reason, response] of [
    ["another application", issuedAt(1, "other")],
    ["a later generation", issuedAt(2)],
  ] as const
) {
  Deno.test(`token creation rejects a token for ${reason}`, async () => {
    // Arrange
    await using control = await startControl(response);
    const client = controlClient(control.origin);
    const name = v.parse(applicationName, "demo");
    const key = v.parse(operationKey, uuidv7());

    // Act
    const result = client.createToken(name, false, key);

    // Assert
    await assert.rejects(result, /Token response does not match the request/);
  });
}

Deno.test("listing applications does not retry server errors", async () => {
  // Arrange
  await using control = await startControl();
  const client = controlClient(control.origin);

  // Act
  const reply = await client.list();

  // Assert
  assert.equal(reply.response.status, 500);
  assert.equal(control.requests.length, 1);
});

Deno.test("the second 5xx is returned with its error body", async () => {
  // Arrange
  const signals: AbortSignal[] = [];

  // Act
  const reply = await requestWithRetry((signal) => {
    signals.push(signal);
    return Promise.resolve({
      response: new Response(null, { status: 503 }),
      error: {
        code: signals.length === 1
          ? "AUTH_UNAVAILABLE"
          : "VALIDATION_UNAVAILABLE",
      },
    });
  });

  // Assert
  assert.equal(signals.length, 2);
  assert.notEqual(signals[0], signals[1]);
  assert.equal(reply.response.status, 503);
  assert.deepEqual(reply.error, { code: "VALIDATION_UNAVAILABLE" });
});

Deno.test("an exhausted timeout reports the timeout without sensitive details", async () => {
  // Arrange
  const error = new DOMException("private header", "TimeoutError");

  // Act
  const result = requestWithRetry(() => Promise.resolve({ error }));

  // Assert
  await assert.rejects(result, { message: "Request timed out" });
});

Deno.test("a network error after a 5xx is sanitized", async () => {
  // Arrange
  let attempts = 0;

  // Act
  const result = requestWithRetry(() => {
    if (++attempts === 1) {
      return Promise.resolve({ response: new Response(null, { status: 500 }) });
    }
    return Promise.reject(new Error("private header"));
  });

  // Assert
  await assert.rejects(result, { message: "Request failed" });
  assert.equal(attempts, 2);
});
