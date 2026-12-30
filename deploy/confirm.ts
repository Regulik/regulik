const transient = new Set([408, 429, 500, 502, 503, 504]);

interface Release {
  releaseId: string;
  revision: number;
  status: string;
}

function isRelease(value: unknown): value is Release {
  return typeof value === "object" && value !== null &&
    "releaseId" in value && typeof value.releaseId === "string" &&
    /^[A-Za-z0-9_-]{1,128}$/.test(value.releaseId) &&
    "revision" in value && typeof value.revision === "number" &&
    Number.isSafeInteger(value.revision) && value.revision > 0 &&
    "status" in value && typeof value.status === "string";
}

function readDeployment(stdout: string): Release {
  let result: unknown;
  try {
    result = JSON.parse(stdout);
  } catch {
    throw new Error("Invalid ruli response");
  }

  if (!isRelease(result)) {
    throw new Error("Deployment did not return a release");
  }
  return result;
}

export async function confirm(
  cli: { status: number | null; stdout: string },
  base: string,
  token: string,
): Promise<Release> {
  const result = readDeployment(cli.stdout);
  if (cli.status === 0 && result.status === "applied") return result;

  // Only a validated HTTP 202 is eligible for polling after a nonzero exit.
  if (cli.status !== 1 || result.status !== "pending") {
    throw new Error("Deployment failed");
  }

  const url = new URL("/v1/releases/" + result.releaseId, base);
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), 30_000);
  try {
    return await poll(url, token, result, deadline.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function poll(
  url: URL,
  token: string,
  expected: Release,
  signal: AbortSignal,
): Promise<Release> {
  let retries = 3;
  while (!signal.aborted) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (signal.aborted) break;

    let response;
    try {
      response = await fetch(url, {
        signal,
        redirect: "error",
        headers: { Authorization: "Bearer " + token },
      });
    } catch {
      if (signal.aborted || retries-- === 0) break;
      continue;
    }

    if (transient.has(response.status) && retries-- > 0) {
      await response.body?.cancel();
      continue;
    }
    if (response.status !== 200) {
      throw new Error("Release status HTTP " + response.status);
    }

    const current: unknown = await response.json().catch(() => {
      throw new Error("Invalid release status response");
    });
    if (
      !isRelease(current) || current.releaseId !== expected.releaseId ||
      current.revision !== expected.revision
    ) {
      throw new Error("Unexpected release or revision");
    }

    if (current.status === "applied") return current;
    if (current.status !== "pending") {
      throw new Error("Release was not applied");
    }
  }
  throw new Error("Release status unknown");
}
