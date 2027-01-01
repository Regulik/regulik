// The documentation served as a Regulik app: every file lives in the bundle.
// Apps have no filesystem or outbound network, so nothing is fetched at runtime.

// [base64 of the stored bytes, 1 when they are Brotli-compressed, content hash]
export type Asset = readonly [string, 0 | 1, string];

const types: Record<string, string> = {
  css: "text/css; charset=utf-8",
  html: "text/html; charset=utf-8",
  jpg: "image/jpeg",
  js: "text/javascript; charset=utf-8",
  json: "application/json",
  md: "text/markdown; charset=utf-8",
  png: "image/png",
  svg: "image/svg+xml",
  txt: "text/plain; charset=utf-8",
  webp: "image/webp",
  woff2: "font/woff2",
  xml: "application/xml",
};

function decode(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  return bytes;
}

export function createSite(assets: Record<string, Asset>): {
  fetch(request: Request): Response;
} {
  const find = (path: string): Asset | undefined =>
    Object.hasOwn(assets, path) ? assets[path] : undefined;

  function reply(
    request: Request,
    path: string,
    [data, compressed, hash]: Asset,
    status = 200,
  ): Response {
    const etag = `W/"${hash}"`;
    const headers = new Headers({
      "cache-control": path.startsWith("_astro/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
      "content-type": types[path.slice(path.lastIndexOf(".") + 1)] ??
        "application/octet-stream",
      "etag": etag,
      "referrer-policy": "strict-origin-when-cross-origin",
      "vary": "accept, accept-encoding",
      "x-content-type-options": "nosniff",
    });

    if (status === 200 && request.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers });
    }

    const head = request.method === "HEAD";
    const accepts = /\bbr\b(?!\s*;\s*q=0(?![.\d]))/.test(
      request.headers.get("accept-encoding") ?? "",
    );

    if (compressed && accepts) {
      headers.set("content-encoding", "br");

      // workerd would otherwise compress the stored bytes a second time.
      return new Response(
        head ? null : decode(data),
        { status, headers, encodeBody: "manual" } as ResponseInit,
      );
    }

    if (head) return new Response(null, { status, headers });

    const bytes = decode(data);
    const body = compressed
      ? new Blob([bytes]).stream().pipeThrough(
        // Supported by workerd, missing from the DOM types.
        new DecompressionStream("brotli" as CompressionFormat),
      )
      : bytes;

    return new Response(body, { status, headers });
  }

  return {
    fetch(request) {
      const url = new URL(request.url);

      if (url.pathname === "/_platform/health") {
        return new Response("OK", { headers: { "cache-control": "no-store" } });
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", {
          status: 405,
          headers: { allow: "GET, HEAD" },
        });
      }

      const path = url.pathname.slice(1);
      const directory = path === "" || path.endsWith("/");

      // Agents may ask for Markdown on the normal page URL.
      if (
        directory &&
        request.headers.get("accept")?.includes("text/markdown")
      ) {
        const markdown = (path.slice(0, -1) || "index") + ".md";
        const asset = find(markdown);
        if (asset) return reply(request, markdown, asset);
      }

      const file = directory ? path + "index.html" : path;
      const asset = find(file);
      if (asset) return reply(request, file, asset);

      if (find(path + "/index.html")) {
        return new Response(null, {
          status: 308,
          headers: { location: url.pathname + "/" + url.search },
        });
      }

      const missing = find("404.html");

      return missing
        ? reply(request, "404.html", missing, 404)
        : new Response("Not found", { status: 404 });
    },
  };
}
