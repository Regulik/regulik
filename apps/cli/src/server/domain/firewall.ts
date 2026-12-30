export const webPorts = [80, 443] as const;
export type WebPort = typeof webPorts[number];

export type FirewallPlan =
  | { error: string }
  | { missing: WebPort[] };

// Recognize direct, unrestricted rules in the C locale. Leave custom
// policies and explicit blocks to the operator.
export function inspectUfw(status: string): FirewallPlan {
  const [header, ...lines] = status.split(/\r?\n/);
  if (header === "Status: inactive") return { missing: [] };
  if (header !== "Status: active") {
    return { error: "Cannot determine UFW status" };
  }

  const allowed = new Set<string>();
  for (const line of lines) {
    const rule =
      /^(80|443)(?:\/tcp)?(?: \(v6\))?\s+(ALLOW|DENY|REJECT|LIMIT)\s+(?:IN\s+)?Anywhere( \(v6\))?\s*(?:#.*)?$/
        .exec(line.trim());
    if (!rule) continue;
    if (rule[2] !== "ALLOW") {
      return {
        error: "Existing UFW restriction on TCP " + rule[1] +
          ". Review the rule before installing",
      };
    }
    if (!rule[3] && !line.includes("(v6)")) allowed.add(String(rule[1]));
  }

  return { missing: webPorts.filter((port) => !allowed.has(String(port))) };
}
