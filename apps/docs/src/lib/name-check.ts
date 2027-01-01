import * as v from "valibot";
import {
  applicationName,
  reservedApplicationNames,
} from "../../../../packages/contracts/application.ts";

export function checkName(name: string): { ok: boolean; message: string } {
  if (v.is(applicationName, name)) {
    return { ok: true, message: `✓ "${name}" is a valid application name.` };
  }

  return {
    ok: false,
    message: reservedApplicationNames.has(name)
      ? `✗ "${name}" is reserved by the platform.`
      : "✗ Use 1–63 lowercase letters, digits and inner hyphens.",
  };
}
