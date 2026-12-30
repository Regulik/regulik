const APP_VERSION = "1";

let requests = 0;

/** @param {unknown} body */
function json(body, status = 200, extraHeaders = {}) {
  return Response.json(body, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-app-version": APP_VERSION,
      ...extraHeaders,
    },
  });
}

export default {
  /** @param {Request} request */
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/_platform/health") {
      return new Response("OK", {
        status: 200,
        headers: {
          "cache-control": "no-store",
          "content-type": "text/plain; charset=utf-8",
        },
      });
    }

    requests += 1;

    if (url.pathname === "/") {
      return json({
        ok: true,
        app: "deploy-smoke",
        version: APP_VERSION,
        requests,
        time: new Date().toISOString(),
        hostname: url.hostname,
      });
    }

    if (url.pathname === "/echo") {
      return json({
        version: APP_VERSION,
        method: request.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        headers: Object.fromEntries(request.headers),
        body: await request.text(),
      });
    }

    if (url.pathname === "/count") {
      if (request.method === "POST") requests += 1;

      return json({ count: requests });
    }

    if (url.pathname === "/status") {
      const code = Number(url.searchParams.get("code") ?? "418");
      const valid = Number.isInteger(code) && code >= 200 && code <= 599;

      return new Response(valid ? `Status ${code}` : "Expected 200..599", {
        status: valid ? code : 400,
        headers: { "x-app-version": APP_VERSION },
      });
    }

    return json({ error: "not_found", path: url.pathname }, 404);
  },
};
