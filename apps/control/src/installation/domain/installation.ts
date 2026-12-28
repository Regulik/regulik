import * as v from "valibot";
import type {
  InstallationRevision,
  InstallationView,
} from "../../../../../packages/contracts/installation.ts";
import { hostname } from "../../../../../packages/contracts/route-manifest.ts";
import {
  type ControlOrigin,
  controlOrigin,
  type OriginUrl,
  originUrl,
} from "../../shared/domain/origin.ts";

export { type ControlOrigin, controlOrigin, type OriginUrl, originUrl };

export const applicationsDomain = v.pipe(
  hostname,
  // Every application adds a label, so the domain must leave room for one.
  v.check((value) => v.is(hostname, "app." + value)),
  v.brand("ApplicationsDomain"),
);

export type ApplicationsDomain = v.InferOutput<typeof applicationsDomain>;

export interface InitialDomains {
  readonly controlOrigin: ControlOrigin;
  readonly applicationsDomain: ApplicationsDomain;
}

export interface Installation extends InitialDomains {
  readonly revision: InstallationRevision;
}

export function installationViewOf(
  installation: Installation,
): InstallationView {
  return {
    controlOrigin: originUrl(installation.controlOrigin),
    applicationsDomain: installation.applicationsDomain,
    exampleApplicationUrl: "https://app." + installation.applicationsDomain,
    dnsStatus: "unverified",
    tlsStatus: "unverified",
    revision: installation.revision,
  };
}

export function parseControlOrigin(value: string): ControlOrigin | undefined {
  const parsed = v.safeParse(controlOrigin, value);
  return parsed.success ? parsed.output : undefined;
}

export interface InstallationSeed {
  readonly origin?: string | undefined;
  readonly domain?: string | undefined;
}

export type InstallationSeedDecision =
  | { seed: InitialDomains | undefined }
  | { error: "incomplete" | "invalid_origin" | "invalid_domain" };

export function parseInstallationSeed(
  input: InstallationSeed,
): InstallationSeedDecision {
  const parsed = parseDomains(input.origin, input.domain);
  if ("error" in parsed) return parsed;

  const { controlOrigin, applicationsDomain } = parsed;
  if (controlOrigin && applicationsDomain) {
    return { seed: { controlOrigin, applicationsDomain } };
  }
  if (controlOrigin || applicationsDomain) return { error: "incomplete" };

  return { seed: undefined };
}

export interface InstallationChange {
  readonly controlOrigin?: ControlOrigin | undefined;
  readonly applicationsDomain?: ApplicationsDomain | undefined;
  readonly revision: InstallationRevision;
}

function parseDomains(
  origin: string | undefined,
  domain: string | undefined,
):
  | {
    controlOrigin: ControlOrigin | undefined;
    applicationsDomain: ApplicationsDomain | undefined;
  }
  | { error: "invalid_origin" | "invalid_domain" } {
  const controlOrigin = origin === undefined
    ? undefined
    : parseControlOrigin(origin);
  if (origin !== undefined && !controlOrigin) {
    return { error: "invalid_origin" };
  }

  const applicationsDomain = domain === undefined
    ? undefined
    : parseApplicationsDomain(domain);
  if (domain !== undefined && !applicationsDomain) {
    return { error: "invalid_domain" };
  }

  return { controlOrigin, applicationsDomain };
}

export function parseApplicationsDomain(
  value: string,
): ApplicationsDomain | undefined {
  const parsed = v.safeParse(applicationsDomain, value);
  return parsed.success ? parsed.output : undefined;
}

export function controlHostname(origin: ControlOrigin): string {
  return new URL(originUrl(origin)).hostname.replace(/\.$/, "");
}

export function domainsOverlap(
  origin: ControlOrigin,
  domain: ApplicationsDomain,
): boolean {
  const hostname = controlHostname(origin);
  return hostname === domain || hostname.endsWith("." + domain);
}

export function deriveApplicationsDomain(
  origin: ControlOrigin,
): ApplicationsDomain | undefined {
  const host = controlHostname(origin);
  if (host === "localhost" || host.endsWith(".localhost")) return undefined;
  return parseApplicationsDomain("apps." + host);
}

export type ProxyOriginInput = {
  readonly host: string | null | undefined;
  readonly forwardedProto: string | null | undefined;
  readonly originHeader: string | null | undefined;
};

export type ProxyOriginDecision =
  | { kind: "origin"; origin: ControlOrigin }
  | { error: "invalid_origin" | "origin_mismatch" };

export function originFromTrustedProxy(
  input: ProxyOriginInput,
): ProxyOriginDecision {
  if (input.forwardedProto !== "https") {
    return { error: "invalid_origin" };
  }

  const host = input.host;
  if (
    !host || host.trim() !== host ||
    /[\s,/\\@?#]/u.test(host) || host.includes(",")
  ) {
    return { error: "invalid_origin" };
  }

  let url: URL;
  try {
    url = new URL("https://" + host);
  } catch {
    return { error: "invalid_origin" };
  }

  if (url.username || url.password) return { error: "invalid_origin" };
  const origin = parseControlOrigin(url.host);
  if (!origin) return { error: "invalid_origin" };
  if (input.originHeader !== originUrl(origin)) {
    return { error: "origin_mismatch" };
  }

  return { kind: "origin", origin };
}

export function decideSignInOrigin(
  current: Installation | undefined,
  input: ProxyOriginInput,
): ProxyOriginDecision {
  if (!current) return originFromTrustedProxy(input);
  if (input.originHeader !== originUrl(current.controlOrigin)) {
    return { error: "origin_mismatch" };
  }

  return { kind: "origin", origin: current.controlOrigin };
}

export type LoginInstallationDecision =
  | { kind: "reuse"; installation: Installation }
  | { kind: "initialize"; installation: InitialDomains }
  | { error: "origin_required" | "domain_required" | "origin_conflict" };

export function decideLoginInstallation(
  current: Installation | undefined,
  candidateOrigin: ControlOrigin | undefined,
): LoginInstallationDecision {
  if (current) {
    if (candidateOrigin && candidateOrigin !== current.controlOrigin) {
      return { error: "origin_conflict" };
    }
    return { kind: "reuse", installation: current };
  }

  if (!candidateOrigin) return { error: "origin_required" };
  const domain = deriveApplicationsDomain(candidateOrigin);
  if (!domain) return { error: "domain_required" };

  return {
    kind: "initialize",
    installation: {
      controlOrigin: candidateOrigin,
      applicationsDomain: domain,
    },
  };
}
