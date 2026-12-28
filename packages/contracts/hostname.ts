import * as v from "valibot";

const label = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";

function isCanonicalDnsName(name: string): boolean {
  // URL parsers can interpret a numeric final label as an IPv4 address.
  if (/(?:^|\.)(?:[0-9]+|0x[0-9a-f]*)$/.test(name)) return false;

  try {
    // Node 26 skips Punycode validation on ASCII-only input. A Unicode
    // root dot forces IDNA processing even for a single label.
    if (name.includes("xn--")) {
      return new URL("https://" + name + "\u3002").hostname === name + ".";
    }

    return new URL("https://" + name).hostname === name;
  } catch {
    return false;
  }
}

function dnsNameSchema(pattern: RegExp) {
  return v.pipe(
    v.string(),
    v.maxLength(253),
    v.regex(pattern),
    v.check(isCanonicalDnsName),
  );
}

export const dnsName = dnsNameSchema(new RegExp(`^(?:${label}\\.)*${label}$`));
export const multiLabelDnsName = dnsNameSchema(
  new RegExp(`^(?:${label}\\.)+${label}$`),
);
