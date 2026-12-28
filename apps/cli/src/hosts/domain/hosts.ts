import * as v from "valibot";
import { isOrigin } from "../../shared/domain/origin.ts";

const hostName = /^[a-z0-9][a-z0-9-]{0,62}$/;

export const hostsSchema = v.object({
  // v.record drops valid profile names such as "constructor" and "prototype".
  hosts: v.custom<Readonly<Record<string, string>>>((hosts) =>
    typeof hosts === "object" && hosts !== null && !Array.isArray(hosts) &&
    Object.entries(hosts).every(([name, url]) =>
      hostName.test(name) && typeof url === "string"
    )
  ),
  active: v.optional(v.string()),
});

export type Hosts = Readonly<v.InferOutput<typeof hostsSchema>>;
type Host = { name: string; url: string };
export type HostError =
  | "invalid_name"
  | "missing_selection"
  | "unknown_host"
  | "duplicate_host"
  | "invalid_origin"
  | "invalid_command";

type Decision =
  | { error: HostError }
  | { kind: "unchanged"; output: Host }
  | { kind: "list"; output: (Host & { active: boolean })[] }
  | { kind: "save"; next: Hosts; output: Host };

export function selectHost(
  state: Hosts,
  name = state.active,
): Host | { error: HostError } {
  if (!name || !hostName.test(name)) return { error: "missing_selection" };

  const url = state.hosts[name];
  if (!Object.hasOwn(state.hosts, name) || !url) {
    return { error: "unknown_host" };
  }
  if (!isOrigin(url)) return { error: "invalid_origin" };

  return { name, url };
}

export function manageHosts(
  state: Hosts,
  action: string,
  name?: string,
  url?: string,
): Decision {
  if (action === "list" && !name) {
    const output = Object.entries(state.hosts).map(([name, url]) => ({
      name,
      url,
      active: name === state.active,
    }));
    return { kind: "list", output };
  }

  if (!name || !hostName.test(name)) return { error: "invalid_name" };

  if (action === "add" && url) {
    if (!isOrigin(url)) return { error: "invalid_origin" };
    if (Object.hasOwn(state.hosts, name)) {
      return state.hosts[name] === url
        ? { kind: "unchanged", output: { name, url } }
        : { error: "duplicate_host" };
    }

    const next = {
      hosts: { ...state.hosts, [name]: url },
      active: state.active ?? name,
    };
    return { kind: "save", next, output: { name, url } };
  }

  if (action === "use") {
    const selected = selectHost(state, name);
    if ("error" in selected) return selected;

    if (state.active === name) return { kind: "unchanged", output: selected };

    return { kind: "save", next: { ...state, active: name }, output: selected };
  }

  return { error: "invalid_command" };
}
