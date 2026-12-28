import * as v from "valibot";
import { dnsName } from "../../../../../packages/contracts/hostname.ts";

const controlHost = v.union([v.pipe(v.string(), v.ipv4()), dnsName]);

function isControlHost(hostname: string): boolean {
  // URL already validates bracketed IPv6 literals.
  return hostname.startsWith("[") ||
    v.is(controlHost, hostname.replace(/\.$/, ""));
}

// Host with an optional port, without a scheme: the authority of Control.
export const controlOrigin = v.pipe(
  v.string(),
  v.check((value) => {
    if (
      !value || value.trim() !== value || value.includes("://") ||
      /[\s,/\\@?#]/u.test(value)
    ) {
      return false;
    }

    try {
      const url = new URL("https://" + value);
      return !url.username && !url.password &&
        url.origin === "https://" + value &&
        url.port !== "0" && isControlHost(url.hostname);
    } catch {
      return false;
    }
  }),
  v.brand("ControlOrigin"),
);

export type ControlOrigin = v.InferOutput<typeof controlOrigin>;

const originUrlSchema = v.pipe(v.string(), v.url(), v.brand("OriginUrl"));

export type OriginUrl = v.InferOutput<typeof originUrlSchema>;

export function originUrl(origin: ControlOrigin): OriginUrl {
  return v.parse(originUrlSchema, "https://" + origin);
}

// Cookies are attached by browsers automatically, and applications on sibling
// subdomains are same-site, so SameSite does not keep them away from Control.
export function isOriginAllowed(
  method: string,
  origin: string | null,
  controlOriginUrl: OriginUrl,
): boolean {
  if (origin === controlOriginUrl) return true;

  // Browsers omit Origin on same-origin reads.
  return origin === null && (method === "GET" || method === "HEAD");
}
