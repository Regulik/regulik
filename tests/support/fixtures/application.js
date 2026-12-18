// Standalone ESM application shared by component tests and workerd.
export function createApplication() {
  let requests = 0;

  return {
    /** @param {Request} request */
    async fetch(request) {
      const url = new URL(request.url);
      requests++;

      switch (url.pathname) {
        case "/_platform/health":
          return new Response(null, {
            status: request.method === "GET" ? 204 : 405,
          });
        case "/busy":
          return new Response("busy", {
            status: 429,
            headers: { "Retry-After": "10" },
          });
        case "/count":
          return Response.json(requests);
        case "/items":
          return Response.json({
            method: request.method,
            url: request.url,
            headers: Object.fromEntries(request.headers),
            body: await request.text(),
          });
        default:
          return new Response(null, { status: 404 });
      }
    },
  };
}

export default createApplication();
