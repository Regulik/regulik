import * as v from "valibot";
import {
  type ApplicationName,
  applicationName,
} from "../../../../../packages/contracts/application.ts";

export function parseApplicationName(
  value: string | undefined,
): ApplicationName | undefined {
  const parsed = v.safeParse(applicationName, value);

  return parsed.success ? parsed.output : undefined;
}
