import * as v from "valibot";

export const routeFileSuffix = ".json";

// Both hostname and suffix are ASCII, so each character uses one byte.
const maxHostnameLength = 255 - routeFileSuffix.length;

function isCanonicalDnsName(host: string): boolean {
  // URL parsers can interpret a numeric final label as an IPv4 address.
  if (/\.(?:[0-9]+|0x[0-9a-f]*)$/.test(host)) return false;

  try {
    // Node 26 skips Punycode validation on ASCII-only input. An equivalent
    // IDNA dot triggers Unicode processing and normalizes back to ".".
    const input = host.includes("xn--") ? host.replace(".", "\u3002") : host;

    return new URL("https://" + input).hostname === host;
  } catch {
    return false;
  }
}

export const hostname = v.pipe(
  v.string(),
  v.maxLength(maxHostnameLength),
  v.regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/,
  ),
  v.check(isCanonicalDnsName),
);

const id = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,128}$/));

export const routeManifest = v.strictObject({
  schemaVersion: v.literal(1),
  applicationId: v.pipe(id, v.brand("ApplicationId")),
  hostname,
  releaseId: v.pipe(id, v.brand("ReleaseId")),
  artifactHash: v.pipe(
    v.string(),
    v.regex(/^[0-9a-f]{64}$/),
    v.brand("ArtifactHash"),
  ),
  compatibilityDate: v.pipe(
    v.string(),
    v.isoDate(),
    v.minValue("2021-11-01"),
    v.maxValue("2026-12-16"),
    v.check((date) => new Date(date).toJSON()?.slice(0, 10) === date),
  ),
  compatibilityFlags: v.pipe(v.array(v.string()), v.empty()),
  revision: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
});

export type RouteManifest = v.InferOutput<typeof routeManifest>;
